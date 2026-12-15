// @ts-nocheck
import { prisma } from "@/lib/prisma";
import { getGeminiClient, getGeminiClientForClient, trackedGeminiGenerateText, trackedGeminiGenerateJSON } from "@/lib/gemini";
import {
  MEDIA_BUYER_SYSTEM_PROMPT,
  DAILY_STANDUP_PROMPT,
  WEEKLY_INSIGHT_PROMPT,
  AUTO_OPTIMIZATION_PROMPT,
  HYPOTHESIS_PROMPT,
} from "@/lib/prompts/media-buyer-system";

// ── Daily Standup Report ──

export async function generateDailyStandup(clientId: string): Promise<string> {
  const client = await prisma.client.findUniqueOrThrow({
    where: { id: clientId },
    select: { name: true },
  });

  // Get last 24h performance data
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const recentPerfs = await prisma.adPerformance.findMany({
    where: { clientId, importedAt: { gte: since } },
    orderBy: { importedAt: "desc" },
    take: 50,
  });

  const performanceData = recentPerfs.length > 0
    ? recentPerfs.map((p) =>
        `Ad ${p.metaAdId?.slice(-6) || p.id.slice(-6)}: CTR ${(p.ctr * 100).toFixed(2)}%, ROAS ${p.roas.toFixed(2)}, CPA ${p.conversions > 0 ? (p.spend / p.conversions).toFixed(2) : "N/A"}€, Freq ${p.frequency?.toFixed(1) || "N/A"}`
      ).join("\n")
    : "Keine neuen Performance-Daten in den letzten 24h.";

  // Get recent AI decisions
  const recentDecisions = await prisma.aiDecisionLog.findMany({
    where: { clientId, createdAt: { gte: since } },
    orderBy: { createdAt: "desc" },
    take: 10,
  });

  const decisionsText = recentDecisions.length > 0
    ? recentDecisions.map((d) =>
        `[${d.actionType}] ${d.reasoning} (Confidence: ${d.confidenceScore}%)`
      ).join("\n")
    : "";

  const gemini = await getGeminiClientForClient(clientId);
  const prompt = DAILY_STANDUP_PROMPT(client.name, performanceData, decisionsText);
  const report = await trackedGeminiGenerateText(gemini, MEDIA_BUYER_SYSTEM_PROMPT, prompt, { clientId, operationType: "daily_standup" });

  // Save the report
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  await prisma.dailyReport.upsert({
    where: {
      clientId_date_reportType: {
        clientId,
        date: today,
        reportType: "STANDUP",
      },
    },
    update: {
      content: report,
      decisionsMade: recentDecisions.length,
      keyMetrics: {
        totalPerfs: recentPerfs.length,
        avgRoas: recentPerfs.length > 0
          ? recentPerfs.reduce((s, p) => s + p.roas, 0) / recentPerfs.length
          : 0,
      },
    },
    create: {
      clientId,
      date: today,
      reportType: "STANDUP",
      content: report,
      decisionsMade: recentDecisions.length,
      keyMetrics: {
        totalPerfs: recentPerfs.length,
        avgRoas: recentPerfs.length > 0
          ? recentPerfs.reduce((s, p) => s + p.roas, 0) / recentPerfs.length
          : 0,
      },
    },
  });

  return report;
}

// ── Weekly Insight Report ──

export async function generateWeeklyInsight(clientId: string): Promise<{ keyLearnings: string; recommendations: string }> {
  const client = await prisma.client.findUniqueOrThrow({
    where: { id: clientId },
    select: { name: true },
  });

  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const now = new Date();

  // Get weekly performance data
  const weeklyPerfs = await prisma.adPerformance.findMany({
    where: { clientId, importedAt: { gte: weekAgo } },
    orderBy: { importedAt: "desc" },
  });

  const totalSpend = weeklyPerfs.reduce((s, p) => s + p.spend, 0);
  const totalConversions = weeklyPerfs.reduce((s, p) => s + p.conversions, 0);
  const avgRoas = weeklyPerfs.length > 0
    ? weeklyPerfs.reduce((s, p) => s + p.roas, 0) / weeklyPerfs.length
    : 0;
  const avgCtr = weeklyPerfs.length > 0
    ? weeklyPerfs.reduce((s, p) => s + p.ctr, 0) / weeklyPerfs.length
    : 0;
  const avgCpa = totalConversions > 0 ? totalSpend / totalConversions : 0;

  const weeklyData = `Datenpunkte: ${weeklyPerfs.length}
Total Spend: ${totalSpend.toFixed(2)}€
Total Conversions: ${totalConversions}
Ø ROAS: ${avgRoas.toFixed(2)}
Ø CTR: ${(avgCtr * 100).toFixed(2)}%
Ø CPA: ${avgCpa.toFixed(2)}€`;

  // Get hypothesis results
  const hypothesisCreatives = await prisma.generatedCreative.findMany({
    where: {
      batch: { clientId },
      hypothesis: { not: null },
      hypothesisResult: { not: null },
      createdAt: { gte: weekAgo },
    },
    select: { hypothesis: true, hypothesisResult: true, hypothesisLearning: true },
  });

  const hypothesisResults = hypothesisCreatives.length > 0
    ? hypothesisCreatives.map((h) =>
        `Hypothese: "${h.hypothesis}" → ${h.hypothesisResult}: ${h.hypothesisLearning || "Kein Learning"}`
      ).join("\n")
    : "";

  const gemini = await getGeminiClientForClient(clientId);
  const prompt = WEEKLY_INSIGHT_PROMPT(client.name, weeklyData, hypothesisResults);
  const report = await trackedGeminiGenerateText(gemini, MEDIA_BUYER_SYSTEM_PROMPT, prompt, { clientId, operationType: "weekly_insight" });

  // Parse key learnings and recommendations from the report
  const keyLearningsMatch = report.match(/KEY LEARNINGS[:\s]*([\s\S]*?)(?=RECOMMENDATIONS|$)/i);
  const recommendationsMatch = report.match(/RECOMMENDATIONS[:\s]*([\s\S]*?)$/i);
  const keyLearnings = keyLearningsMatch?.[1]?.trim() || report;
  const recommendations = recommendationsMatch?.[1]?.trim() || "";

  // Find top/worst performers for the week
  const topPerformer = weeklyPerfs.length > 0
    ? [...weeklyPerfs].sort((a, b) => b.roas - a.roas)[0]
    : null;
  const worstPerformer = weeklyPerfs.filter((p) => p.conversions > 0).length > 0
    ? [...weeklyPerfs].filter((p) => p.conversions > 0).sort((a, b) => (b.spend / b.conversions) - (a.spend / a.conversions))[0]
    : null;

  // Save weekly insight
  const weekStart = new Date(weekAgo);
  weekStart.setHours(0, 0, 0, 0);

  await prisma.weeklyInsight.upsert({
    where: {
      clientId_weekStart: { clientId, weekStart },
    },
    update: {
      weekEnd: now,
      roasAvg: avgRoas,
      cpaAvg: avgCpa,
      ctrAvg: avgCtr,
      totalSpend,
      totalConversions,
      keyLearnings,
      recommendations,
      topPerformerId: topPerformer?.creativeId || null,
      worstPerformerId: worstPerformer?.creativeId || null,
      hypothesisResults: hypothesisCreatives.length > 0 ? hypothesisCreatives : undefined,
    },
    create: {
      clientId,
      weekStart,
      weekEnd: now,
      roasAvg: avgRoas,
      cpaAvg: avgCpa,
      ctrAvg: avgCtr,
      totalSpend,
      totalConversions,
      keyLearnings,
      recommendations,
      topPerformerId: topPerformer?.creativeId || null,
      worstPerformerId: worstPerformer?.creativeId || null,
      hypothesisResults: hypothesisCreatives.length > 0 ? hypothesisCreatives : undefined,
    },
  });

  return { keyLearnings, recommendations };
}

// ── Auto-Optimization ──

interface OptimizationAction {
  adId: string;
  action: "PAUSE" | "SCALE_UP" | "SCALE_DOWN" | "NO_ACTION" | "NEW_CREATIVE";
  reasoning: string;
  metrics: { frequency: number; cpa: number; roas: number; ctr: number; hookRate: number };
  confidence: number;
  expectedOutcome: string;
}

export async function runAutoOptimization(
  clientId: string,
  targetRoas: number = 2.0,
  targetCpa: number = 30
): Promise<OptimizationAction[]> {
  const client = await prisma.client.findUniqueOrThrow({
    where: { id: clientId },
    select: { name: true },
  });

  // Get recent performance data
  const perfs = await prisma.adPerformance.findMany({
    where: { clientId },
    orderBy: { importedAt: "desc" },
    take: 50,
  });

  if (perfs.length === 0) return [];

  // Build ad data string
  const adData = perfs.map((p) => {
    const cpa = p.conversions > 0 ? p.spend / p.conversions : 0;
    return `Ad ${p.metaAdId || p.id.slice(-8)}: ROAS ${p.roas.toFixed(2)}, CPA ${cpa.toFixed(2)}€, CTR ${(p.ctr * 100).toFixed(2)}%, Hook Rate ${(p.thumbStopRate * 100).toFixed(1)}%, Frequency ${p.frequency?.toFixed(1) || "N/A"}, Spend ${p.spend.toFixed(2)}€, Conversions ${p.conversions}`;
  }).join("\n");

  const gemini = await getGeminiClientForClient(clientId);
  const prompt = AUTO_OPTIMIZATION_PROMPT(client.name, adData, targetRoas, targetCpa);
  const actions = await trackedGeminiGenerateJSON<OptimizationAction[]>(gemini, MEDIA_BUYER_SYSTEM_PROMPT, prompt, { clientId, operationType: "auto_optimize" });

  // Log each action as AI decision
  for (const action of actions) {
    if (action.action === "NO_ACTION") continue;

    await prisma.aiDecisionLog.create({
      data: {
        clientId,
        actionType: action.action,
        targetId: action.adId,
        reasoning: action.reasoning,
        metricsSnapshot: action.metrics,
        confidenceScore: action.confidence,
        reversible: action.action !== "NEW_CREATIVE",
        expectedOutcome: action.expectedOutcome,
      },
    });
  }

  return actions;
}

// ── Hypothesis Generation ──

interface HypothesisResult {
  hypothesis: string;
  variable: string;
  metric: string;
  targetAudience: string;
  successCriteria: string;
  funnelStage: "TOFU" | "MOFU" | "BOFU";
}

export async function generateHypothesis(
  clientId: string,
  creativeId: string
): Promise<HypothesisResult> {
  const client = await prisma.client.findUniqueOrThrow({
    where: { id: clientId },
    select: { name: true },
  });

  const creative = await prisma.generatedCreative.findUniqueOrThrow({
    where: { id: creativeId },
    select: {
      format: true,
      platform: true,
      pillar: true,
      headline: true,
      primaryText: true,
      funnelStage: true,
    },
  });

  const creativeDetails = `Format: ${creative.format}
Plattform: ${creative.platform}
Pillar: ${creative.pillar}
Headline: "${creative.headline}"
Text: "${creative.primaryText || "N/A"}"
Funnel: ${creative.funnelStage || "Nicht zugeordnet"}`;

  // Get past learnings from hypotheses
  const pastHypotheses = await prisma.generatedCreative.findMany({
    where: {
      batch: { clientId },
      hypothesisResult: { not: null },
    },
    select: { hypothesis: true, hypothesisResult: true, hypothesisLearning: true },
    take: 10,
    orderBy: { createdAt: "desc" },
  });

  const pastLearnings = pastHypotheses.length > 0
    ? pastHypotheses.map((h) =>
        `"${h.hypothesis}" → ${h.hypothesisResult}: ${h.hypothesisLearning || "Kein Learning"}`
      ).join("\n")
    : "";

  const gemini = await getGeminiClientForClient(clientId);
  const prompt = HYPOTHESIS_PROMPT(client.name, creativeDetails, pastLearnings);
  const result = await trackedGeminiGenerateJSON<HypothesisResult>(gemini, MEDIA_BUYER_SYSTEM_PROMPT, prompt, { clientId, operationType: "hypothesis" });

  // Save hypothesis to creative
  await prisma.generatedCreative.update({
    where: { id: creativeId },
    data: {
      hypothesis: result.hypothesis,
      funnelStage: result.funnelStage,
    },
  });

  return result;
}

// ── Evaluate Hypothesis ──

export async function evaluateHypothesis(
  creativeId: string
): Promise<{ result: string; learning: string }> {
  const creative = await prisma.generatedCreative.findUniqueOrThrow({
    where: { id: creativeId },
    include: {
      adPerformances: { take: 1, orderBy: { importedAt: "desc" } },
      batch: { select: { clientId: true } },
    },
  });

  if (!creative.hypothesis) {
    throw new Error("Dieses Creative hat keine Hypothese.");
  }

  if (creative.adPerformances.length === 0) {
    throw new Error("Noch keine Performance-Daten für dieses Creative.");
  }

  const perf = creative.adPerformances[0];
  const cpa = perf.conversions > 0 ? perf.spend / perf.conversions : 0;

  const gemini = await getGeminiClientForClient(clientId);
  const evalPrompt = `Bewerte die folgende Hypothese basierend auf den Performance-Daten:

Hypothese: "${creative.hypothesis}"
Funnel-Stufe: ${creative.funnelStage || "Unbekannt"}

Performance-Daten:
- ROAS: ${perf.roas.toFixed(2)}
- CTR: ${(perf.ctr * 100).toFixed(2)}%
- Hook Rate: ${(perf.thumbStopRate * 100).toFixed(1)}%
- CPA: ${cpa.toFixed(2)}€
- Frequency: ${perf.frequency?.toFixed(1) || "N/A"}
- Conversions: ${perf.conversions}

Antworte als JSON:
{
  "result": "CONFIRMED" oder "REJECTED" oder "INCONCLUSIVE",
  "learning": "<Was haben wir gelernt? Max 2 Sätze.>"
}`;

  const evaluation = await trackedGeminiGenerateJSON<{ result: string; learning: string }>(
    gemini,
    MEDIA_BUYER_SYSTEM_PROMPT,
    evalPrompt,
    { clientId: creative.batch?.clientId || creative.clientId || "", operationType: "hypothesis" }
  );

  // Update creative with result
  await prisma.generatedCreative.update({
    where: { id: creativeId },
    data: {
      hypothesisResult: evaluation.result,
      hypothesisLearning: evaluation.learning,
    },
  });

  // Feed learning back into Client Brain
  const resolvedClientId = creative.batch?.clientId || creative.clientId || "";
  if (evaluation.learning && evaluation.result !== "INCONCLUSIVE" && resolvedClientId) {
    try {
      const { enrichClientBrain } = await import("@/services/intelligence-layer");
      const learningText = `${evaluation.result === "CONFIRMED" ? "BESTAETIGT" : "WIDERLEGT"}: ${creative.hypothesis} → ${evaluation.learning}`;
      await enrichClientBrain(resolvedClientId, {
        source: "creative_performance",
        ...(evaluation.result === "CONFIRMED"
          ? { winningPatterns: [learningText] }
          : { losingPatterns: [learningText] }),
        strategicInsights: [evaluation.learning],
      });
      console.log(`[evaluateHypothesis] Brain enriched: ${evaluation.result} → ${evaluation.learning}`);
    } catch (enrichError) {
      console.error("[evaluateHypothesis] Brain enrichment failed:", enrichError);
    }
  }

  return evaluation;
}

// ── Run All Daily Tasks for a Client ──

export async function runDailyTasks(clientId: string): Promise<{
  standup: string;
  optimizations: OptimizationAction[];
}> {
  const standup = await generateDailyStandup(clientId);
  const optimizations = await runAutoOptimization(clientId);
  return { standup, optimizations };
}
