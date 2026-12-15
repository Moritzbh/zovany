/**
 * AI Strategic Insights Engine
 *
 * Generates intelligent, prioritized, high-signal insight cards
 * grounded in real client data. Built on top of the Brain architecture:
 * - Uses the existing relevance layer for context selection
 * - Uses the prompt registry (mode: "insights")
 * - Uses Gemini via tracked calls for credit management
 *
 * Not a placeholder — every insight must be justified by data,
 * include reasoning and source blocks, and be actionable.
 */

import { prisma } from "@/lib/prisma";
import { getGeminiClient, getGeminiClientForClient, trackedGeminiGenerateJSON } from "@/lib/gemini";
import { checkBalance, ESTIMATED_COSTS } from "@/lib/balance-guard";
import { buildRelevantContext } from "@/services/context-relevance";
import { buildModeSystemPrompt } from "@/config/brain-prompt-registry";

// ── Types ──

export type InsightType =
  | "scaling_opportunity"
  | "creative_gap"
  | "weak_offer_signal"
  | "landing_page_mismatch"
  | "product_focus_opportunity"
  | "audience_mismatch"
  | "no_meta_connection_blindspot"
  | "insufficient_creative_diversity"
  | "positioning_blur"
  | "strategy_execution_gap";

export type InsightPriority = "critical" | "high" | "medium" | "low";

export interface StrategicInsight {
  type: InsightType;
  title: string;
  summary: string;
  reasoning: string;
  priority: InsightPriority;
  confidence: number; // 0.0 - 1.0
  recommendedAction: string;
  sourceBlocks: string[];
}

export interface InsightGenerationResult {
  insights: StrategicInsight[];
  inputTokens: number;
  outputTokens: number;
  creditsUsed: number;
  runId: string;
}

export interface GenerateInsightsInput {
  clientId: string;
  agencyId: string;
  timeRange?: "7d" | "30d" | "90d" | "all";
  includePerformanceData?: boolean;
}

// ── Main Function ──

export async function generateStrategicInsights(
  input: GenerateInsightsInput,
): Promise<InsightGenerationResult> {
  const { clientId, agencyId, timeRange = "30d", includePerformanceData = true } = input;

  // Verify ownership
  const client = await prisma.client.findFirst({
    where: { id: clientId, agencyId },
    select: {
      id: true,
      name: true,
      industry: true,
      metaAdAccountId: true,
    },
  });
  if (!client) throw new Error("Client nicht gefunden oder kein Zugriff");

  // Balance check
  await checkBalance(agencyId, ESTIMATED_COSTS.gemini);

  // Assemble context using the relevance engine (mode: insights)
  const relevance = await buildRelevantContext({
    clientId,
    mode: "insights",
    userMessage: buildInsightPromptSeed(client, timeRange, includePerformanceData),
  });

  // Detect data availability for smart prompting
  const dataAvailability = detectDataAvailability(relevance.selectedSources, !!client.metaAdAccountId);

  // Build the full context
  const context = Object.values(relevance.assembledContext).filter(Boolean).join("\n\n");

  // Build system prompt from registry
  const systemPrompt = buildModeSystemPrompt("insights", client.name, client.industry);

  // Build the insights generation prompt
  const userPrompt = buildInsightsPrompt(context, dataAvailability, timeRange);

  // Call Gemini
  const gemini = await getGeminiClientForClient(clientId);
  const rawInsights = await trackedGeminiGenerateJSON<{ insights: RawInsight[] }>(
    gemini,
    systemPrompt,
    userPrompt,
    { clientId, agencyId, operationType: "strategic_insights" },
  );

  // Post-process: validate, score, sort, limit
  const insights = postProcessInsights(rawInsights.insights, dataAvailability);

  // Estimate tokens
  const inputTokens = Math.ceil((systemPrompt.length + userPrompt.length) / 4);
  const outputTokens = Math.ceil(JSON.stringify(insights).length / 4);
  const creditsUsed = 2;

  // Persist
  const run = await prisma.strategicInsightRun.create({
    data: {
      clientId,
      agencyId,
      timeRange,
      insightsJson: JSON.stringify(insights),
      insightCount: insights.length,
      inputTokens,
      outputTokens,
      creditsUsed,
    },
  });

  // Enrich client brain with high-priority insights
  try {
    const { enrichClientBrain } = await import("@/services/intelligence-layer");
    await enrichClientBrain(clientId, {
      source: "strategic_insights",
      strategicInsights: insights
        .filter((i) => i.priority === "high" || i.priority === "critical")
        .map((i) => `[${i.type}] ${i.title}: ${i.recommendedAction}`),
    });
  } catch (enrichError) {
    console.error("[enrichClientBrain] insights enrichment failed:", enrichError);
  }

  return {
    insights,
    inputTokens,
    outputTokens,
    creditsUsed,
    runId: run.id,
  };
}

/**
 * Get the latest cached insights for a client.
 * Returns null if none exist or if they're older than maxAge.
 */
export async function getCachedInsights(
  clientId: string,
  maxAgeMinutes = 60,
): Promise<InsightGenerationResult | null> {
  const run = await prisma.strategicInsightRun.findFirst({
    where: { clientId },
    orderBy: { generatedAt: "desc" },
  });

  if (!run) return null;

  // Check if stale
  const ageMs = Date.now() - run.generatedAt.getTime();
  if (ageMs > maxAgeMinutes * 60 * 1000) return null;

  try {
    const insights = JSON.parse(run.insightsJson) as StrategicInsight[];
    return {
      insights,
      inputTokens: run.inputTokens,
      outputTokens: run.outputTokens,
      creditsUsed: run.creditsUsed,
      runId: run.id,
    };
  } catch {
    return null;
  }
}

// ── Prompt Building ──

function buildInsightPromptSeed(
  client: { name: string; industry: string | null; metaAdAccountId: string | null },
  timeRange: string,
  includePerformance: boolean,
): string {
  const parts = [
    `Generiere strategische Insights für ${client.name}`,
    client.industry ? `Branche: ${client.industry}` : "",
    `Zeitraum: ${timeRange}`,
    includePerformance && client.metaAdAccountId ? "Performance-Daten verfügbar" : "Keine Performance-Daten",
  ];
  return parts.filter(Boolean).join(". ");
}

interface DataAvailability {
  hasPerformance: boolean;
  hasStrategy: boolean;
  hasProducts: boolean;
  hasCompetitors: boolean;
  hasMarket: boolean;
  hasStyleguide: boolean;
  hasBrain: boolean;
  metaConnected: boolean;
}

function detectDataAvailability(
  sources: string[],
  metaConnected: boolean,
): DataAvailability {
  return {
    hasPerformance: sources.includes("performance"),
    hasStrategy: sources.includes("strategy"),
    hasProducts: sources.includes("products"),
    hasCompetitors: sources.includes("competitors"),
    hasMarket: sources.includes("market"),
    hasStyleguide: sources.includes("styleguide"),
    hasBrain: sources.includes("client_brain") || sources.includes("industry_brain"),
    metaConnected,
  };
}

const VALID_INSIGHT_TYPES: InsightType[] = [
  "scaling_opportunity", "creative_gap", "weak_offer_signal",
  "landing_page_mismatch", "product_focus_opportunity", "audience_mismatch",
  "no_meta_connection_blindspot", "insufficient_creative_diversity",
  "positioning_blur", "strategy_execution_gap",
];

function buildInsightsPrompt(
  context: string,
  availability: DataAvailability,
  timeRange: string,
): string {
  const availableData = Object.entries(availability)
    .filter(([, v]) => v)
    .map(([k]) => k)
    .join(", ");

  const missingData = Object.entries(availability)
    .filter(([, v]) => !v)
    .map(([k]) => k)
    .join(", ");

  return `Analysiere den folgenden Kundenkontext und generiere 3-5 strategische Insights.

KUNDENKONTEXT:
${context}

VERFUEGBARE DATEN: ${availableData || "Minimal"}
FEHLENDE DATEN: ${missingData || "Keine"}
ZEITRAUM: ${timeRange}
${!availability.metaConnected ? "\n⚠️ META IST NICHT VERBUNDEN. Generiere trotzdem nuetzliche Insights aus dem verfuegbaren Kontext. Fuege einen Blindspot-Insight hinzu." : ""}

REGELN:
- NUR Insights generieren die durch den verfuegbaren Kontext BEGRUENDET sind.
- KEINE Insights erfinden fuer die es keine Datenbasis gibt.
- Wenn Performance-Daten fehlen, sage das EXPLIZIT im Insight.
- Jeder Insight muss eine KONKRETE empfohlene Aktion enthalten.
- Maximal 5 Insights. Weniger ist besser als generisch.
- Sortiere nach Prioritaet (critical > high > medium > low).
- confidence ist ein Wert zwischen 0.0 und 1.0 basierend auf Datenqualitaet.

ERLAUBTE INSIGHT-TYPEN:
${VALID_INSIGHT_TYPES.join(", ")}

Antworte im JSON-Format:
{
  "insights": [
    {
      "type": "einer der erlaubten Typen",
      "title": "Kurzer, praeagnanter Titel (max 10 Worte)",
      "summary": "1-2 Saetze was der Insight aussagt",
      "reasoning": "Warum dieser Insight relevant ist — mit Verweis auf konkrete Datenpunkte",
      "priority": "critical | high | medium | low",
      "confidence": 0.0-1.0,
      "recommendedAction": "Konkrete naechste Aktion (1 Satz)",
      "sourceBlocks": ["Welche Datenquellen diesen Insight stuetzen, z.B. 'styleguide', 'performance', 'industry_brain'"]
    }
  ]
}`;
}

// ── Post-Processing ──

interface RawInsight {
  type?: string;
  title?: string;
  summary?: string;
  reasoning?: string;
  priority?: string;
  confidence?: number;
  recommendedAction?: string;
  sourceBlocks?: string[];
}

function postProcessInsights(
  raw: RawInsight[],
  availability: DataAvailability,
): StrategicInsight[] {
  if (!Array.isArray(raw)) return [];

  const insights: StrategicInsight[] = raw
    .filter((i) => i.title && i.summary && i.recommendedAction)
    .map((i) => ({
      type: VALID_INSIGHT_TYPES.includes(i.type as InsightType)
        ? (i.type as InsightType)
        : "strategy_execution_gap",
      title: (i.title || "").substring(0, 100),
      summary: (i.summary || "").substring(0, 300),
      reasoning: (i.reasoning || "Keine Begründung angegeben.").substring(0, 500),
      priority: validatePriority(i.priority),
      confidence: clampConfidence(i.confidence),
      recommendedAction: (i.recommendedAction || "").substring(0, 200),
      sourceBlocks: Array.isArray(i.sourceBlocks) ? i.sourceBlocks.slice(0, 5) : [],
    }));

  // Add meta blindspot if not connected and not already present
  if (!availability.metaConnected && !insights.some((i) => i.type === "no_meta_connection_blindspot")) {
    insights.push({
      type: "no_meta_connection_blindspot",
      title: "Meta nicht verbunden — Performance-Blindspot",
      summary: "Ohne Meta-Verbindung können keine Performance-basierten Insights generiert werden. Strategische Empfehlungen basieren aktuell auf Markt- und Branchendaten.",
      reasoning: "Performance-Daten sind essentiell für datengetriebene Optimierung. Ohne sie bleibt ein erheblicher Teil der Analyse hypothetisch.",
      priority: "high",
      confidence: 1.0,
      recommendedAction: "Meta Business Account verbinden um Performance-Tracking zu aktivieren.",
      sourceBlocks: ["system"],
    });
  }

  // Sort by priority then confidence
  const priorityOrder: Record<InsightPriority, number> = { critical: 0, high: 1, medium: 2, low: 3 };
  insights.sort((a, b) => {
    const pDiff = priorityOrder[a.priority] - priorityOrder[b.priority];
    if (pDiff !== 0) return pDiff;
    return b.confidence - a.confidence;
  });

  // Limit to 5
  return insights.slice(0, 5);
}

function validatePriority(p: string | undefined): InsightPriority {
  if (p === "critical" || p === "high" || p === "medium" || p === "low") return p;
  return "medium";
}

function clampConfidence(c: number | undefined): number {
  if (typeof c !== "number" || isNaN(c)) return 0.5;
  return Math.max(0, Math.min(1, Number(c.toFixed(2))));
}
