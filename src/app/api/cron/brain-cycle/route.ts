import { NextResponse } from "next/server";
import { processAllExecutionQueues } from "@/services/execution-queue";

export const maxDuration = 300; // 5 minutes — brain cycle can be heavy

/**
 * Cron endpoint: Brain Cycle + Execution Queue
 *
 * The continuous learning loop:
 * 1. Process execution queue (APPROVED + scheduled → Meta)
 * 2. Run brain cycle for all clients (SYNC_PERFORMANCE → ANALYZE → OPTIMIZE → SUGGEST)
 *
 * Schedule: Every 30 minutes via Vercel Cron
 * Config in vercel.json (see vercel.json for cron schedule)
 */
export async function GET(req: Request) {
  // Verify cron secret
  const authHeader = req.headers.get("authorization");
  if (!process.env.CRON_SECRET || authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const startTime = Date.now();
  const results: Record<string, unknown> = {};

  try {
    // ── Step 1: Process Execution Queue ──
    // Publish APPROVED creatives whose scheduledDate has arrived
    const executionResults = await processAllExecutionQueues();
    results.executionQueue = {
      clientsProcessed: executionResults.length,
      totalExecuted: executionResults.reduce((s, r) => s + r.executed, 0),
      totalSkipped: executionResults.reduce((s, r) => s + r.skipped, 0),
      totalFailed: executionResults.reduce((s, r) => s + r.failed, 0),
    };

    // ── Step 2: Run Brain Cycle ──
    // Dynamic import to avoid loading heavy brain orchestrator if not needed
    try {
      const { runBrainForAllClients } = await import("@/services/brain-orchestrator");
      const brainResults = await runBrainForAllClients();
      results.brainCycle = {
        completed: true,
        data: brainResults,
      };

      // Create notifications for brain actions
      try {
        const { notifyBrainAction } = await import("@/services/notification-service");
        if (Array.isArray(brainResults)) {
          for (const br of brainResults) {
            const clientResult = br as { clientId?: string; agencyId?: string; clientName?: string; actions?: Array<{ type?: string; reasoning?: string; status?: string }> };
            if (clientResult.actions && Array.isArray(clientResult.actions)) {
              for (const action of clientResult.actions) {
                if (action.type && clientResult.agencyId && clientResult.clientId) {
                  await notifyBrainAction({
                    agencyId: clientResult.agencyId,
                    clientId: clientResult.clientId,
                    clientName: clientResult.clientName || "Unbekannt",
                    actionType: action.type,
                    reasoning: action.reasoning || "",
                    status: action.status || "EXECUTED",
                  }).catch(() => {});
                }
              }
            }
          }
        }
      } catch (notifError) {
        console.warn("[BrainCycle] Notification creation failed:", notifError instanceof Error ? notifError.message : "Unknown");
      }
    } catch (brainError) {
      console.error("[BrainCycle] Brain orchestrator failed:", brainError);
      results.brainCycle = { error: brainError instanceof Error ? brainError.message : "Unknown" };
    }

    // ── Step 3: Check Approval Urgency ──
    try {
      const { checkAllApprovalUrgency } = await import("@/services/approval-urgency");
      const urgencyResults = await checkAllApprovalUrgency();
      const totalAlerts = urgencyResults.reduce((s, r) => s + r.alerts.length, 0);
      results.approvalUrgency = {
        clientsChecked: urgencyResults.length,
        totalAlerts,
        criticalAlerts: urgencyResults.reduce((s, r) => s + r.atRiskCount, 0),
      };
    } catch (urgencyError) {
      console.error("[BrainCycle] Approval urgency check failed:", urgencyError);
      results.approvalUrgency = { error: urgencyError instanceof Error ? urgencyError.message : "Unknown" };
    }

    // ── Step 4: Run Closed Loop for all clients ──
    try {
      const { runLoopIteration } = await import("@/services/closed-loop");
      const { prisma: db } = await import("@/lib/prisma");
      const clients = await db.client.findMany({
        where: { agency: { subscriptionPlan: { not: "DEMO" } } },
        select: { id: true },
      });
      let loopSuccess = 0;
      let loopFailed = 0;
      for (const client of clients) {
        try {
          await runLoopIteration(client.id);
          loopSuccess++;
        } catch {
          loopFailed++;
        }
      }
      results.closedLoop = { success: loopSuccess, failed: loopFailed };
    } catch (loopError) {
      console.error("[BrainCycle] Closed loop failed:", loopError);
      results.closedLoop = { error: loopError instanceof Error ? loopError.message : "Unknown" };
    }

    // ── Step 5: Memory Foam — Compress performance into tiered memory ──
    try {
      const { runMemoryCycle } = await import("@/services/memory-manager");
      const { prisma: db } = await import("@/lib/prisma");
      const allClients = await db.client.findMany({
        where: { agency: { subscriptionPlan: { not: "DEMO" } } },
        select: { id: true },
      });
      let memorySuccess = 0;
      let memoryFailed = 0;
      const memoryDetails: Record<string, unknown>[] = [];
      for (const client of allClients) {
        try {
          const memResult = await runMemoryCycle(client.id);
          memorySuccess++;
          if (memResult.hotCompressed || memResult.warmCompressed || memResult.coldCompressed) {
            memoryDetails.push({ clientId: client.id, ...memResult });
          }
        } catch {
          memoryFailed++;
        }
      }
      results.memoryFoam = { success: memorySuccess, failed: memoryFailed, details: memoryDetails };
    } catch (memError) {
      console.error("[BrainCycle] Memory foam failed:", memError);
      results.memoryFoam = { error: memError instanceof Error ? memError.message : "Unknown" };
    }

    // ── Step 6: Campaign Template Performance Scoring ──
    // Score existing campaign templates based on real Meta performance data
    // Low-scoring templates (<40) will be regenerated on next deployment
    try {
      const { updateTemplatePerformance } = await import("@/services/campaign-intelligence");
      const { prisma: db } = await import("@/lib/prisma");
      const allClientsForTemplates = await db.client.findMany({ select: { id: true } });
      let templateSuccess = 0;
      let templateFailed = 0;
      for (const client of allClientsForTemplates) {
        try {
          await updateTemplatePerformance(client.id);
          templateSuccess++;
        } catch {
          templateFailed++;
        }
      }
      results.templateScoring = { success: templateSuccess, failed: templateFailed };
    } catch (templateError) {
      console.error("[BrainCycle] Template scoring failed:", templateError);
      results.templateScoring = { error: templateError instanceof Error ? templateError.message : "Unknown" };
    }

    results.durationMs = Date.now() - startTime;

    console.log(`[BrainCycle] Completed in ${results.durationMs}ms`);

    return NextResponse.json(results);
  } catch (error) {
    console.error("[BrainCycle] Fatal error:", error);
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Unknown error",
        durationMs: Date.now() - startTime,
      },
      { status: 500 }
    );
  }
}
