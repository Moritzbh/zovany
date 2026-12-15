import { prisma } from "@/lib/prisma";
import {
  AI_COST_CONFIG,
  CLAUDE_DEFAULT_MODEL,
  claudeCostCents,
  knightVisionCentsPerCredit,
  type AiProvider,
  type OperationType,
  OPERATION_LABELS,
} from "@/config/ai-cost-config";
import { debitBalance } from "@/lib/balance-guard";

// In-memory cache for clientId → agencyId lookups
const agencyIdCache = new Map<string, string>();

export interface AiUsageEntry {
  clientId: string;
  agencyId?: string;
  provider: AiProvider;
  operationType: OperationType;
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  cacheReadTokens?: number; // Claude: tokens served from the prompt cache
  cacheWriteTokens?: number; // Claude: tokens written to the prompt cache
  model?: string; // Claude: exact model id, decides the price table
  imageCount?: number;
  taskCount?: number;
  creditUsage?: number | null; // Manus, KnightVision: actual credits consumed from API response
  durationMs?: number;
  success?: boolean;
  errorMessage?: string;
}

function calculateCostCents(entry: AiUsageEntry): number {
  switch (entry.provider) {
    case "gemini": {
      const inputCost = Math.ceil(((entry.inputTokens || 0) / 1000) * AI_COST_CONFIG.gemini.costPer1kInputTokens);
      const outputCost = Math.ceil(((entry.outputTokens || 0) / 1000) * AI_COST_CONFIG.gemini.costPer1kOutputTokens);
      return inputCost + outputCost;
    }
    case "manus": {
      // Use actual credit_usage from Manus API response if available
      if (entry.creditUsage && entry.creditUsage > 0) {
        return Math.ceil(entry.creditUsage * AI_COST_CONFIG.manus.costPerCredit);
      }
      // Fallback: flat rate per task (should rarely happen)
      return AI_COST_CONFIG.manus.fallbackCostPerTask;
    }
    case "nanobanana":
      return (entry.imageCount || 1) * AI_COST_CONFIG.nanobanana.costPerImage;
    case "claude":
      return claudeCostCents({
        model: entry.model || CLAUDE_DEFAULT_MODEL,
        inputTokens: entry.inputTokens || 0,
        outputTokens: entry.outputTokens || 0,
        cacheReadTokens: entry.cacheReadTokens || 0,
        cacheWriteTokens: entry.cacheWriteTokens || 0,
      });
    case "knightvision": {
      // Nur mit hinterlegtem Preis je Credit, sonst 0 (der Aufrufer bucht dann gar nicht)
      const cents = knightVisionCentsPerCredit();
      return cents && entry.creditUsage ? Math.ceil(entry.creditUsage * cents) : 0;
    }
    default:
      return 0;
  }
}

async function resolveAgencyId(clientId: string): Promise<string> {
  const cached = agencyIdCache.get(clientId);
  if (cached) return cached;

  const client = await prisma.client.findUnique({
    where: { id: clientId },
    select: { agencyId: true },
  });

  if (!client) throw new Error(`Client ${clientId} not found`);

  agencyIdCache.set(clientId, client.agencyId);
  return client.agencyId;
}

export async function trackAiUsage(entry: AiUsageEntry): Promise<void> {
    try {
      const agencyId = entry.agencyId || await resolveAgencyId(entry.clientId);
      const costCents = calculateCostCents(entry);
      const now = new Date();
      const year = now.getFullYear();
      const month = now.getMonth() + 1;

      // 1. Write raw log
      await prisma.aiUsageLog.create({
        data: {
          clientId: entry.clientId,
          agencyId,
          provider: entry.provider,
          operationType: entry.operationType,
          inputTokens: entry.inputTokens || null,
          outputTokens: entry.outputTokens || null,
          totalTokens: entry.totalTokens || null,
          cacheReadTokens: entry.cacheReadTokens || null,
          cacheWriteTokens: entry.cacheWriteTokens || null,
          imageCount: entry.imageCount || null,
          taskCount: entry.taskCount || null,
          costCents,
          durationMs: entry.durationMs || null,
          success: entry.success ?? true,
          errorMessage: entry.errorMessage || null,
        },
      });

      // Only update aggregates and debit balance for SUCCESSFUL calls
      if (entry.success === false) return;

      // Build increment objects based on provider
      const clientIncrement: Record<string, unknown> = { totalCostCents: { increment: costCents } };
      const clientCreate: Record<string, unknown> = { totalCostCents: costCents };

      if (entry.provider === "gemini") {
        const tokens = entry.totalTokens || (entry.inputTokens || 0) + (entry.outputTokens || 0);
        clientIncrement.geminiTokens = { increment: tokens };
        clientIncrement.geminiCostCents = { increment: costCents };
        clientIncrement.geminiCallCount = { increment: 1 };
        clientCreate.geminiTokens = tokens;
        clientCreate.geminiCostCents = costCents;
        clientCreate.geminiCallCount = 1;
      } else if (entry.provider === "manus") {
        clientIncrement.manusTaskCount = { increment: entry.taskCount || 1 };
        clientIncrement.manusCostCents = { increment: costCents };
        clientCreate.manusTaskCount = entry.taskCount || 1;
        clientCreate.manusCostCents = costCents;
      } else if (entry.provider === "nanobanana") {
        clientIncrement.nanoBananaImages = { increment: entry.imageCount || 1 };
        clientIncrement.nanobanaCostCents = { increment: costCents };
        clientCreate.nanoBananaImages = entry.imageCount || 1;
        clientCreate.nanobanaCostCents = costCents;
      } else if (entry.provider === "claude") {
        const tokens =
          entry.totalTokens ||
          (entry.inputTokens || 0) + (entry.outputTokens || 0) + (entry.cacheReadTokens || 0) + (entry.cacheWriteTokens || 0);
        clientIncrement.claudeTokens = { increment: tokens };
        clientIncrement.claudeCostCents = { increment: costCents };
        clientIncrement.claudeCallCount = { increment: 1 };
        clientCreate.claudeTokens = tokens;
        clientCreate.claudeCostCents = costCents;
        clientCreate.claudeCallCount = 1;
      }

      // 2. Upsert monthly client aggregate
      await prisma.aiUsageMonthlyClient.upsert({
        where: { clientId_year_month: { clientId: entry.clientId, year, month } },
        create: { clientId: entry.clientId, agencyId, year, month, ...clientCreate },
        update: clientIncrement,
      });

      // 3. Upsert monthly agency aggregate
      const agencyIncrement = { ...clientIncrement };
      const agencyCreate = { ...clientCreate };

      await prisma.aiUsageMonthlyAgency.upsert({
        where: { agencyId_year_month: { agencyId, year, month } },
        create: { agencyId, year, month, ...agencyCreate },
        update: agencyIncrement,
      });

      // 4. Debit balance (only reached for successful calls — failed calls return early above)
      if (costCents > 0) {
        const label = OPERATION_LABELS[entry.operationType] || entry.operationType;
        await debitBalance(agencyId, costCents, label);
      }

    } catch (error) {
      console.error("[AI Usage Tracker] Failed to track usage:", error instanceof Error ? error.message : "Unknown error");
    }
}
