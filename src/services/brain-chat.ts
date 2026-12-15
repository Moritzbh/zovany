/**
 * Brain Chat Orchestrator
 *
 * Central AI chat system powered by 3-layer intelligence.
 * NOT a generic Gemini wrapper — every response is informed by:
 * - Client Brain (brand identity, learnings, performance data)
 * - Industry Brain (hooks, patterns, benchmarks)
 * - Global Brain (platform-wide insights)
 * - Analysis outputs (styleguide, competitors, market)
 * - Strategy outputs (pillars, angles, KPIs)
 * - Product catalog (E-Commerce)
 * - Meta performance data (optional)
 *
 * Designed as a REUSABLE backend that powers:
 * - Free chat (mode: "general")
 * - AI Report generation (mode: "report")
 * - AI Strategic Insights (mode: "insights")
 * - Creative brainstorming (mode: "creative")
 * - Performance analysis (mode: "performance")
 * - Strategy refinement (mode: "strategy")
 */

import { prisma } from "@/lib/prisma";
import { getGeminiClientForAgency, trackedGeminiGenerateTextWithUsage } from "@/lib/gemini";
import { checkBalance, ESTIMATED_COSTS } from "@/lib/balance-guard";
import { buildRelevantContext } from "@/services/context-relevance";
import { buildModeSystemPrompt } from "@/config/brain-prompt-registry";

// ── Types ──

export type BrainChatMode = "general" | "strategy" | "creative" | "performance" | "report" | "insights";

export interface AskBrainInput {
  clientId: string;
  userId: string;
  agencyId: string;
  mode: BrainChatMode;
  message: string;
  conversationId?: string;
  includePerformanceData?: boolean;
  includeStrategyData?: boolean;
  includeProductData?: boolean;
}

export interface AskBrainResult {
  conversationId: string;
  messageId: string;
  response: string;
  inputTokens: number;
  outputTokens: number;
  creditsUsed: number;
  contextSources: string[];
}

// ── Main Orchestration ──

export async function askBrain(input: AskBrainInput): Promise<AskBrainResult> {
  const { clientId, userId, agencyId, mode, message } = input;

  // Verify client belongs to agency
  const client = await prisma.client.findFirst({
    where: { id: clientId, agencyId },
    select: { id: true, name: true, industry: true },
  });
  if (!client) throw new Error("Client nicht gefunden oder kein Zugriff");

  // Pre-check balance
  await checkBalance(agencyId, ESTIMATED_COSTS.gemini);

  // Load or create conversation
  let conversationId = input.conversationId;
  if (!conversationId) {
    const conv = await prisma.brainConversation.create({
      data: {
        clientId,
        userId,
        mode,
        title: message.substring(0, 100),
      },
    });
    conversationId = conv.id;
  } else {
    // Verify conversation belongs to this user + client
    const conv = await prisma.brainConversation.findFirst({
      where: { id: conversationId, clientId, userId },
    });
    if (!conv) throw new Error("Konversation nicht gefunden");
  }

  // Save user message
  await prisma.brainMessage.create({
    data: {
      conversationId,
      role: "user",
      content: message,
      mode,
    },
  });

  // Load conversation history (last 10 messages for context window)
  const history = await prisma.brainMessage.findMany({
    where: { conversationId, role: { in: ["user", "assistant"] } },
    orderBy: { createdAt: "desc" },
    take: 10,
    select: { role: true, content: true },
  });
  history.reverse();

  // Dynamic relevance-based context assembly
  const relevance = await buildRelevantContext({
    clientId,
    mode,
    userMessage: message,
    conversationHistory: history,
  });
  const contextSources: string[] = relevance.selectedSources;
  const context = Object.values(relevance.assembledContext).filter(Boolean).join("\n\n");

  // Debug logging for context assembly
  console.log(`[BrainChat] Mode: ${mode}, Client: ${client.name}, Sources: ${contextSources.join(", ")}`);
  console.log(`[BrainChat] Reasoning: ${relevance.reasoning.join(" | ")}`);
  console.log(`[BrainChat] Context sizes: ${Object.entries(relevance.assembledContext).map(([k, v]) => `${k}=${(v as string).length}`).join(", ")}`);
  console.log(`[BrainChat] Total context: ${context.length} chars (~${Math.ceil(context.length / 4)} tokens)`);

  // Build system prompt
  const systemPrompt = buildModeSystemPrompt(mode, client.name, client.industry);

  // Build user prompt with context + history
  const fullPrompt = buildFullPrompt(context, history, message);

  // Call Gemini with real usage tracking
  const gemini = await getGeminiClientForAgency(agencyId);
  const result = await trackedGeminiGenerateTextWithUsage(
    gemini,
    systemPrompt,
    fullPrompt,
    {
      clientId,
      agencyId,
      operationType: "brain_chat",
    },
  );

  const response = result.text;
  const inputTokens = result.inputTokens;
  const outputTokens = result.outputTokens;
  // Real cost: Gemini 2.5 Flash Lite pricing (per 1K tokens)
  // Input: $0.0075/1K, Output: $0.03/1K → convert to credits (1 credit ≈ $0.01)
  const inputCost = (inputTokens / 1000) * 0.75;
  const outputCost = (outputTokens / 1000) * 3.0;
  const creditsUsed = Math.max(1, Math.round(inputCost + outputCost));

  // Save assistant message
  const assistantMsg = await prisma.brainMessage.create({
    data: {
      conversationId,
      role: "assistant",
      content: response,
      mode,
      inputTokens,
      outputTokens,
      creditsUsed,
      contextSources: JSON.stringify(contextSources),
    },
  });

  // Update conversation stats
  const updatedConv = await prisma.brainConversation.update({
    where: { id: conversationId },
    data: {
      totalInputTokens: { increment: inputTokens },
      totalOutputTokens: { increment: outputTokens },
      totalCreditsUsed: { increment: creditsUsed },
      messageCount: { increment: 2 }, // user + assistant
      lastMessageAt: new Date(),
    },
  });

  // Chat-Memory: Every 6 messages, extract learnings and feed back into brain
  if (updatedConv.messageCount >= 6 && updatedConv.messageCount % 6 === 0) {
    extractChatInsights(conversationId, clientId, agencyId).catch((err) => {
      console.error("[BrainChat] Chat insight extraction failed:", err);
    });
  }

  return {
    conversationId,
    messageId: assistantMsg.id,
    response,
    inputTokens,
    outputTokens,
    creditsUsed,
    contextSources,
  };
}

// ── Context Assembly (delegated to context-relevance.ts) ──

// ── System Prompts: Delegated to brain-prompt-registry.ts ──
// buildModeSystemPrompt() from the registry handles all mode-specific prompts.

// ── Prompt Builder ──

function buildFullPrompt(
  context: string,
  history: Array<{ role: string; content: string }>,
  currentMessage: string,
): string {
  const parts: string[] = [];

  // Context block
  if (context.length > 0) {
    parts.push(`--- KUNDENKONTEXT ---\n${context}`);
  }

  // Conversation history
  if (history.length > 1) { // More than just the current message
    parts.push(`\n--- BISHERIGER VERLAUF ---`);
    // Skip the last message (it's the current one we're about to send)
    for (const msg of history.slice(0, -1)) {
      parts.push(`${msg.role === "user" ? "Nutzer" : "Assistent"}: ${msg.content}`);
    }
  }

  // Current message
  parts.push(`\n--- AKTUELLE FRAGE ---\n${currentMessage}`);

  return parts.join("\n\n");
}

// ── Utility Functions ──

/**
 * Get all conversations for a client (for sidebar listing).
 */
export async function getConversations(clientId: string, userId: string) {
  return prisma.brainConversation.findMany({
    where: { clientId, userId },
    orderBy: { lastMessageAt: "desc" },
    take: 20,
    select: {
      id: true,
      clientId: true,
      mode: true,
      title: true,
      messageCount: true,
      totalCreditsUsed: true,
      lastMessageAt: true,
      createdAt: true,
    },
  });
}

/**
 * Get all conversations across all clients for a user (for "Alle Kunden" view).
 * Includes client name for display.
 */
export async function getAllConversations(userId: string, agencyId: string) {
  return prisma.brainConversation.findMany({
    where: {
      userId,
      client: { agencyId },
    },
    orderBy: { lastMessageAt: "desc" },
    take: 50,
    select: {
      id: true,
      clientId: true,
      mode: true,
      title: true,
      messageCount: true,
      totalCreditsUsed: true,
      lastMessageAt: true,
      createdAt: true,
      client: {
        select: { name: true },
      },
    },
  });
}

/**
 * Get messages for a conversation.
 */
export async function getConversationMessages(
  conversationId: string,
  userId: string,
  limit = 50,
  offset = 0,
) {
  // Verify ownership
  const conv = await prisma.brainConversation.findFirst({
    where: { id: conversationId, userId },
    select: { id: true },
  });
  if (!conv) throw new Error("Konversation nicht gefunden");

  return prisma.brainMessage.findMany({
    where: { conversationId },
    orderBy: { createdAt: "asc" },
    take: limit,
    skip: offset,
    select: {
      id: true,
      role: true,
      content: true,
      mode: true,
      inputTokens: true,
      outputTokens: true,
      creditsUsed: true,
      contextSources: true,
      createdAt: true,
    },
  });
}

/**
 * Delete a conversation and all its messages.
 */
export async function deleteConversation(conversationId: string, userId: string): Promise<void> {
  const conv = await prisma.brainConversation.findFirst({
    where: { id: conversationId, userId },
  });
  if (!conv) throw new Error("Konversation nicht gefunden");

  await prisma.brainConversation.delete({
    where: { id: conversationId },
  });
}

/**
 * Generate a standalone response without conversation storage.
 * Used by AI Report and AI Strategic Insights features.
 */
export async function generateBrainResponse(
  clientId: string,
  agencyId: string,
  mode: BrainChatMode,
  prompt: string,
): Promise<{ response: string; creditsUsed: number }> {
  const client = await prisma.client.findFirst({
    where: { id: clientId, agencyId },
    select: { name: true, industry: true },
  });
  if (!client) throw new Error("Client nicht gefunden");

  await checkBalance(agencyId, ESTIMATED_COSTS.gemini);

  const relevance = await buildRelevantContext({
    clientId,
    mode,
    userMessage: prompt,
  });
  const context = Object.values(relevance.assembledContext).filter(Boolean).join("\n\n");

  const systemPrompt = buildModeSystemPrompt(mode, client.name, client.industry);
  const fullPrompt = `--- KUNDENKONTEXT ---\n${context}\n\n--- AUFGABE ---\n${prompt}`;

  const gemini = await getGeminiClientForAgency(agencyId);
  const genResult = await trackedGeminiGenerateTextWithUsage(
    gemini,
    systemPrompt,
    fullPrompt,
    { clientId, agencyId, operationType: "brain_chat" },
  );

  const inputCost = (genResult.inputTokens / 1000) * 0.75;
  const outputCost = (genResult.outputTokens / 1000) * 3.0;
  const creditsUsed = Math.max(1, Math.round(inputCost + outputCost));

  return { response: genResult.text, creditsUsed };
}

// ── Chat-Memory: Extract learnings from conversations ──

/**
 * Extracts actionable insights from a conversation and routes them to the correct
 * Client Brain fields. Runs asynchronously (fire-and-forget) every 6 messages.
 *
 * Routing:
 * - Strategic insights → strategicInsights
 * - Creative preferences (hooks, formats) → creativeAngles
 * - Audience insights → audienceInsights (text field)
 * - Winning/losing patterns → winningPatterns / losingPatterns
 * - Tone/brand corrections → tone, coreOffer, positioning (scalar override)
 * - Hook ideas mentioned → topHooks
 */
async function extractChatInsights(
  conversationId: string,
  clientId: string,
  agencyId: string,
): Promise<void> {
  const messages = await prisma.brainMessage.findMany({
    where: { conversationId },
    orderBy: { createdAt: "asc" },
    take: 20,
    select: { role: true, content: true },
  });

  if (messages.length < 4) return;

  const conversationText = messages
    .map((m) => `${m.role === "user" ? "NUTZER" : "ASSISTENT"}: ${m.content}`)
    .join("\n\n");

  const extractionPrompt = `Analysiere die folgende Konversation zwischen einem Marketing-Agentur-Nutzer und dem KI-Assistenten. Extrahiere NUR konkrete, wiederverwendbare Erkenntnisse die der NUTZER explizit gesagt hat.

KONVERSATION:
${conversationText}

Extrahiere als JSON mit diesen Kategorien:
{
  "strategicInsights": ["<Strategische Erkenntnis ueber den Kunden/Markt>"],
  "creativePreferences": ["<Was fuer Creatives funktionieren/nicht funktionieren>"],
  "audienceInsights": "<Erkenntnisse ueber die Zielgruppe als Fliesstext>",
  "winningPatterns": ["<Was funktioniert hat laut Nutzer>"],
  "losingPatterns": ["<Was NICHT funktioniert hat laut Nutzer>"],
  "hookIdeas": ["<Konkrete Hook-Ideen die der Nutzer genannt hat>"],
  "corrections": [{"field": "<tone|coreOffer|positioning|targetAudience>", "value": "<Neuer Wert>"}]
}

REGELN:
- NUR Dinge die der NUTZER explizit gesagt hat — keine Vermutungen
- Max 3 Eintraege pro Kategorie
- Leere Arrays/Strings wenn nichts Relevantes
- "corrections" NUR wenn der Nutzer explizit etwas korrigiert hat (z.B. "unsere Zielgruppe ist eigentlich...")
- Keine generischen Aussagen
- hookIdeas: Nur wenn der Nutzer konkrete Hooks/Headlines vorgeschlagen hat`;

  try {
    const { trackedGeminiGenerateJSON } = await import("@/lib/gemini");
    const gemini = await getGeminiClientForAgency(agencyId);
    const result = await trackedGeminiGenerateJSON<{
      strategicInsights: string[];
      creativePreferences: string[];
      audienceInsights: string;
      winningPatterns: string[];
      losingPatterns: string[];
      hookIdeas: string[];
      corrections: Array<{ field: string; value: string }>;
    }>(
      gemini,
      "Du extrahierst strukturierte Learnings aus Konversationen und routest sie in die richtige Kategorie. Antworte NUR als JSON.",
      extractionPrompt,
      { clientId, agencyId, operationType: "brain_chat" },
    );

    const { enrichClientBrain } = await import("@/services/intelligence-layer");

    // Build enrichment with routed fields
    const enrichment: Parameters<typeof enrichClientBrain>[1] = {
      source: "chat_interaction",
    };

    let hasContent = false;

    if (result.strategicInsights?.length > 0) {
      enrichment.strategicInsights = result.strategicInsights;
      hasContent = true;
    }
    if (result.creativePreferences?.length > 0) {
      enrichment.creativeAngles = result.creativePreferences;
      hasContent = true;
    }
    if (result.audienceInsights?.trim()) {
      enrichment.audienceInsights = result.audienceInsights.trim();
      hasContent = true;
    }
    if (result.winningPatterns?.length > 0) {
      enrichment.winningPatterns = result.winningPatterns;
      hasContent = true;
    }
    if (result.losingPatterns?.length > 0) {
      enrichment.losingPatterns = result.losingPatterns;
      hasContent = true;
    }
    if (result.hookIdeas?.length > 0) {
      enrichment.topHooks = result.hookIdeas;
      hasContent = true;
    }

    // Handle scalar corrections (tone, coreOffer, positioning, targetAudience)
    const validCorrectionFields = ["tone", "coreOffer", "positioning", "targetAudience"];
    if (result.corrections?.length > 0) {
      for (const correction of result.corrections) {
        if (validCorrectionFields.includes(correction.field) && correction.value?.trim()) {
          (enrichment as unknown as Record<string, unknown>)[correction.field] = correction.value.trim();
          hasContent = true;
        }
      }
    }

    if (!hasContent) return;

    await enrichClientBrain(clientId, enrichment);

    const fieldCount = [
      result.strategicInsights?.length || 0,
      result.creativePreferences?.length || 0,
      result.audienceInsights?.trim() ? 1 : 0,
      result.winningPatterns?.length || 0,
      result.losingPatterns?.length || 0,
      result.hookIdeas?.length || 0,
      result.corrections?.length || 0,
    ].reduce((a, b) => a + b, 0);

    console.log(`[ChatMemory] Extracted ${fieldCount} insights from conversation ${conversationId} (routed to ${Object.keys(enrichment).length - 1} fields)`);
  } catch (error) {
    console.error("[ChatMemory] Extraction failed:", error);
  }
}
