/**
 * AI Report Engine
 *
 * Generates structured, executive-quality reports by composing:
 * 1. Strategic Insights (reused, not regenerated)
 * 2. Brain system (mode: report) for narrative expansion
 * 3. Relevance layer for context selection
 *
 * Reports are grounded in real data — every section traces back
 * to insights, sourceBlocks, or explicit data limitations.
 */

import { prisma } from "@/lib/prisma";
import { getGeminiClient, getGeminiClientForClient, trackedGeminiGenerateJSON } from "@/lib/gemini";
import { checkBalance, ESTIMATED_COSTS } from "@/lib/balance-guard";
import { buildRelevantContext } from "@/services/context-relevance";
import { buildModeSystemPrompt } from "@/config/brain-prompt-registry";
import {
  generateStrategicInsights,
  getCachedInsights,
  type StrategicInsight,
} from "@/services/strategic-insights";

// ── Types ──

export interface AIReport {
  summary: string;
  keyFindings: Array<{ finding: string; source: string }>;
  opportunities: Array<{ title: string; description: string; expectedImpact: string }>;
  risks: Array<{ title: string; description: string; severity: string }>;
  recommendedNextSteps: Array<{ step: string; priority: string; timeline: string }>;
  creativeRecommendations: Array<{ angle: string; hook: string; format: string; platform: string }>;
  dataLimitations: string[];
  confidence: number;
}

export interface AIReportResult {
  report: AIReport;
  insights: StrategicInsight[];
  inputTokens: number;
  outputTokens: number;
  creditsUsed: number;
  runId: string;
}

export interface GenerateReportInput {
  clientId: string;
  agencyId: string;
  timeRange?: "7d" | "30d" | "90d" | "all";
  includePerformanceData?: boolean;
  forceRefresh?: boolean;
}

// ── Main Function ──

export async function generateAIReport(
  input: GenerateReportInput,
): Promise<AIReportResult> {
  const { clientId, agencyId, timeRange = "30d", includePerformanceData = true } = input;

  // Verify ownership
  const client = await prisma.client.findFirst({
    where: { id: clientId, agencyId },
    select: { id: true, name: true, industry: true, metaAdAccountId: true },
  });
  if (!client) throw new Error("Client nicht gefunden oder kein Zugriff");

  // Balance check: insights (~2) + report (~2) = ~4 credits
  await checkBalance(agencyId, ESTIMATED_COSTS.gemini * 2);

  // Step 1: Get or generate insights (reuse, don't duplicate)
  let insights: StrategicInsight[];
  let insightCredits = 0;

  const cached = await getCachedInsights(clientId, 30);
  if (cached && !input.forceRefresh) {
    insights = cached.insights;
  } else {
    const freshInsights = await generateStrategicInsights({
      clientId,
      agencyId,
      timeRange,
      includePerformanceData,
    });
    insights = freshInsights.insights;
    insightCredits = freshInsights.creditsUsed;
  }

  // Step 2: Assemble context via relevance engine (mode: report)
  const relevance = await buildRelevantContext({
    clientId,
    mode: "report",
    userMessage: `Erstelle einen vollständigen Marketing-Report für ${client.name}. Zeitraum: ${timeRange}.`,
  });

  const context = Object.values(relevance.assembledContext).filter(Boolean).join("\n\n");
  const metaConnected = !!client.metaAdAccountId;

  // Step 3: Build report prompt with insights as input
  const systemPrompt = buildModeSystemPrompt("report", client.name, client.industry);
  const userPrompt = buildReportPrompt(context, insights, metaConnected, timeRange);

  // Step 4: Generate report via Gemini
  const gemini = await getGeminiClientForClient(clientId);
  const rawReport = await trackedGeminiGenerateJSON<RawAIReport>(
    gemini,
    systemPrompt,
    userPrompt,
    { clientId, agencyId, operationType: "ai_report" },
  );

  // Step 5: Post-process and validate
  const report = postProcessReport(rawReport, metaConnected);

  // Token estimation
  const inputTokens = Math.ceil((systemPrompt.length + userPrompt.length) / 4);
  const outputTokens = Math.ceil(JSON.stringify(report).length / 4);
  const reportCredits = 2;
  const totalCredits = reportCredits + insightCredits;

  // Step 6: Persist
  const run = await prisma.aIReportRun.create({
    data: {
      clientId,
      agencyId,
      timeRange,
      reportJson: JSON.stringify(report),
      insightsSnapshot: JSON.stringify(insights),
      inputTokens,
      outputTokens,
      creditsUsed: totalCredits,
    },
  });

  return {
    report,
    insights,
    inputTokens,
    outputTokens,
    creditsUsed: totalCredits,
    runId: run.id,
  };
}

/**
 * Get the latest cached report for a client.
 */
export async function getCachedReport(
  clientId: string,
  maxAgeMinutes = 120,
): Promise<AIReportResult | null> {
  const run = await prisma.aIReportRun.findFirst({
    where: { clientId },
    orderBy: { generatedAt: "desc" },
  });

  if (!run) return null;

  const ageMs = Date.now() - run.generatedAt.getTime();
  if (ageMs > maxAgeMinutes * 60 * 1000) return null;

  try {
    return {
      report: JSON.parse(run.reportJson) as AIReport,
      insights: run.insightsSnapshot ? JSON.parse(run.insightsSnapshot) as StrategicInsight[] : [],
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

function buildReportPrompt(
  context: string,
  insights: StrategicInsight[],
  metaConnected: boolean,
  timeRange: string,
): string {
  // Format insights for the prompt
  const insightsSummary = insights.length > 0
    ? insights.map((i, idx) =>
        `${idx + 1}. [${i.type}] ${i.title} (Priorität: ${i.priority}, Konfidenz: ${(i.confidence * 100).toFixed(0)}%)\n   ${i.summary}\n   Aktion: ${i.recommendedAction}`
      ).join("\n\n")
    : "Keine strategischen Insights verfügbar.";

  return `Erstelle einen vollständigen Marketing-Report basierend auf dem Kundenkontext und den strategischen Insights.

KUNDENKONTEXT:
${context}

STRATEGISCHE INSIGHTS (bereits analysiert):
${insightsSummary}

META VERBUNDEN: ${metaConnected ? "Ja" : "Nein"}
ZEITRAUM: ${timeRange}

Erstelle den Report im folgenden JSON-Format:
{
  "summary": "Executive Summary in 3-4 Sätzen. Gesamtbewertung der Situation.",
  "keyFindings": [
    { "finding": "Konkrete Beobachtung basierend auf Daten", "source": "Datenquelle (z.B. 'performance', 'styleguide', 'insight #1')" }
  ],
  "opportunities": [
    { "title": "Kurzname", "description": "Was genau die Chance ist", "expectedImpact": "Erwarteter Effekt (z.B. '+20% CTR', 'Neue Zielgruppe erschließen')" }
  ],
  "risks": [
    { "title": "Kurzname", "description": "Was das Risiko ist", "severity": "hoch/mittel/niedrig" }
  ],
  "recommendedNextSteps": [
    { "step": "Konkrete Aktion", "priority": "hoch/mittel/niedrig", "timeline": "z.B. 'Diese Woche', 'Nächster Monat'" }
  ],
  "creativeRecommendations": [
    { "angle": "Kreativer Winkel/Angle", "hook": "Konkreter Hook (max 8 Worte)", "format": "z.B. 'Carousel', 'Reel', 'Single Image'", "platform": "Instagram/Facebook/TikTok" }
  ],
  "dataLimitations": ["Explizite Auflistung fehlender Daten und deren Auswirkung auf den Report"],
  "confidence": 0.0-1.0
}

REGELN:
- summary: Max 4 Sätze, Executive-Style
- keyFindings: 3-5 Findings, jedes mit Quellenangabe
- opportunities: 2-4 konkrete Chancen
- risks: 2-3 relevante Risiken
- recommendedNextSteps: 3-5 priorisierte Schritte die direkt aus den Insights abgeleitet sind
- creativeRecommendations: 3-5 konkrete Ad-Ideen (keine generischen Vorschläge)
- dataLimitations: MUSS vorhanden sein${!metaConnected ? ". MUSS erwähnen dass Meta nicht verbunden ist." : ""}
- confidence: Basierend auf Datenqualität und -vollständigkeit
- Jeder Abschnitt MUSS auf echten Daten oder Insights basieren — kein Fülltext`;
}

// ── Post-Processing ──

interface RawAIReport {
  summary?: string;
  keyFindings?: Array<{ finding?: string; source?: string }>;
  opportunities?: Array<{ title?: string; description?: string; expectedImpact?: string }>;
  risks?: Array<{ title?: string; description?: string; severity?: string }>;
  recommendedNextSteps?: Array<{ step?: string; priority?: string; timeline?: string }>;
  creativeRecommendations?: Array<{ angle?: string; hook?: string; format?: string; platform?: string }>;
  dataLimitations?: string[];
  confidence?: number;
}

function postProcessReport(raw: RawAIReport, metaConnected: boolean): AIReport {
  const report: AIReport = {
    summary: (raw.summary || "Report konnte nicht vollständig generiert werden.").substring(0, 500),

    keyFindings: (raw.keyFindings || [])
      .filter((f) => f.finding)
      .slice(0, 5)
      .map((f) => ({
        finding: (f.finding || "").substring(0, 300),
        source: (f.source || "unbekannt").substring(0, 100),
      })),

    opportunities: (raw.opportunities || [])
      .filter((o) => o.title)
      .slice(0, 4)
      .map((o) => ({
        title: (o.title || "").substring(0, 100),
        description: (o.description || "").substring(0, 300),
        expectedImpact: (o.expectedImpact || "Nicht quantifizierbar").substring(0, 150),
      })),

    risks: (raw.risks || [])
      .filter((r) => r.title)
      .slice(0, 3)
      .map((r) => ({
        title: (r.title || "").substring(0, 100),
        description: (r.description || "").substring(0, 300),
        severity: ["hoch", "mittel", "niedrig"].includes(r.severity || "") ? r.severity! : "mittel",
      })),

    recommendedNextSteps: (raw.recommendedNextSteps || [])
      .filter((s) => s.step)
      .slice(0, 5)
      .map((s) => ({
        step: (s.step || "").substring(0, 200),
        priority: ["hoch", "mittel", "niedrig"].includes(s.priority || "") ? s.priority! : "mittel",
        timeline: (s.timeline || "Nicht spezifiziert").substring(0, 50),
      })),

    creativeRecommendations: (raw.creativeRecommendations || [])
      .filter((c) => c.hook || c.angle)
      .slice(0, 5)
      .map((c) => ({
        angle: (c.angle || "").substring(0, 100),
        hook: (c.hook || "").substring(0, 80),
        format: (c.format || "Single Image").substring(0, 50),
        platform: (c.platform || "Instagram").substring(0, 30),
      })),

    dataLimitations: (raw.dataLimitations || []).slice(0, 5).map((d) => String(d).substring(0, 200)),

    confidence: typeof raw.confidence === "number" && !isNaN(raw.confidence)
      ? Math.max(0, Math.min(1, Number(raw.confidence.toFixed(2))))
      : 0.5,
  };

  // Ensure Meta limitation is mentioned if not connected
  if (!metaConnected) {
    const hasMetaLimitation = report.dataLimitations.some(
      (d) => d.toLowerCase().includes("meta") || d.toLowerCase().includes("performance"),
    );
    if (!hasMetaLimitation) {
      report.dataLimitations.unshift(
        "Meta Business Account ist nicht verbunden. Performance-basierte Aussagen basieren auf Branchenbenchmarks, nicht auf echten Kampagnendaten.",
      );
    }
  }

  return report;
}
