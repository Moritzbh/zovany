import { prisma } from "@/lib/prisma";
import { getGeminiClient, getGeminiClientForClient, geminiGenerateText } from "@/lib/gemini";

/**
 * Aggregate performance data across all agencies/clients into GlobalInsight records.
 * This is the "Über-Gehirn" — anonymized, cross-agency learnings.
 */
export async function aggregateGlobalInsights(): Promise<{ updated: number }> {
  // Load all performance data with creative details and client industry
  const performances = await prisma.adPerformance.findMany({
    include: {
      creative: {
        select: { format: true, pillar: true, callToAction: true },
      },
      client: {
        select: { industry: true },
      },
    },
  });

  if (performances.length === 0) return { updated: 0 };

  let updatedCount = 0;

  // ── Format Performance by Industry ──
  const formatByIndustry = new Map<string, Map<string, { count: number; totalCtr: number; totalRoas: number; totalThumbStop: number }>>();

  for (const p of performances) {
    const industry = p.client.industry || "Allgemein";
    const format = p.creative.format;

    if (!formatByIndustry.has(industry)) formatByIndustry.set(industry, new Map());
    const industryMap = formatByIndustry.get(industry)!;

    if (!industryMap.has(format)) industryMap.set(format, { count: 0, totalCtr: 0, totalRoas: 0, totalThumbStop: 0 });
    const data = industryMap.get(format)!;
    data.count++;
    data.totalCtr += p.ctr;
    data.totalRoas += p.roas;
    data.totalThumbStop += p.thumbStopRate;
  }

  for (const [industry, formats] of formatByIndustry) {
    const rankings = Array.from(formats.entries())
      .map(([format, data]) => ({
        format,
        avgCtr: data.totalCtr / data.count,
        avgRoas: data.totalRoas / data.count,
        avgThumbStop: data.totalThumbStop / data.count,
        sampleSize: data.count,
      }))
      .sort((a, b) => b.avgRoas - a.avgRoas);

    const totalSamples = rankings.reduce((sum, r) => sum + r.sampleSize, 0);
    const topFormat = rankings[0];
    const insight = rankings.length > 0
      ? `In ${industry}: "${topFormat.format}" performt am besten (ROAS: ${topFormat.avgRoas.toFixed(2)}, CTR: ${(topFormat.avgCtr * 100).toFixed(2)}%). ${rankings.map(r => `${r.format}: ROAS ${r.avgRoas.toFixed(2)}`).join(", ")}`
      : "Noch nicht genug Daten.";

    await prisma.globalInsight.upsert({
      where: { industry_category: { industry, category: "format_performance" } },
      create: {
        industry,
        category: "format_performance",
        insight,
        metrics: rankings,
        sampleSize: totalSamples,
        confidence: Math.min(totalSamples / 100, 1.0),
      },
      update: {
        insight,
        metrics: rankings,
        sampleSize: totalSamples,
        confidence: Math.min(totalSamples / 100, 1.0),
      },
    });
    updatedCount++;
  }

  // ── Pillar Performance by Industry ──
  const pillarByIndustry = new Map<string, Map<string, { count: number; totalCtr: number; totalRoas: number }>>();

  for (const p of performances) {
    const industry = p.client.industry || "Allgemein";
    const pillar = p.creative.pillar;

    if (!pillarByIndustry.has(industry)) pillarByIndustry.set(industry, new Map());
    const industryMap = pillarByIndustry.get(industry)!;

    if (!industryMap.has(pillar)) industryMap.set(pillar, { count: 0, totalCtr: 0, totalRoas: 0 });
    const data = industryMap.get(pillar)!;
    data.count++;
    data.totalCtr += p.ctr;
    data.totalRoas += p.roas;
  }

  for (const [industry, pillars] of pillarByIndustry) {
    const rankings = Array.from(pillars.entries())
      .map(([pillar, data]) => ({
        pillar,
        avgCtr: data.totalCtr / data.count,
        avgRoas: data.totalRoas / data.count,
        sampleSize: data.count,
      }))
      .sort((a, b) => b.avgRoas - a.avgRoas);

    const totalSamples = rankings.reduce((sum, r) => sum + r.sampleSize, 0);
    const insight = rankings.length > 0
      ? `In ${industry}: Top-Pillars sind ${rankings.slice(0, 3).map(r => `"${r.pillar}" (ROAS: ${r.avgRoas.toFixed(2)})`).join(", ")}`
      : "Noch nicht genug Daten.";

    await prisma.globalInsight.upsert({
      where: { industry_category: { industry, category: "pillar_performance" } },
      create: {
        industry,
        category: "pillar_performance",
        insight,
        metrics: rankings,
        sampleSize: totalSamples,
        confidence: Math.min(totalSamples / 100, 1.0),
      },
      update: {
        insight,
        metrics: rankings,
        sampleSize: totalSamples,
        confidence: Math.min(totalSamples / 100, 1.0),
      },
    });
    updatedCount++;
  }

  // ── CTA Effectiveness by Industry ──
  const ctaByIndustry = new Map<string, Map<string, { count: number; totalCtr: number; totalRoas: number }>>();

  for (const p of performances) {
    const industry = p.client.industry || "Allgemein";
    const cta = p.creative.callToAction;

    if (!ctaByIndustry.has(industry)) ctaByIndustry.set(industry, new Map());
    const industryMap = ctaByIndustry.get(industry)!;

    if (!industryMap.has(cta)) industryMap.set(cta, { count: 0, totalCtr: 0, totalRoas: 0 });
    const data = industryMap.get(cta)!;
    data.count++;
    data.totalCtr += p.ctr;
    data.totalRoas += p.roas;
  }

  for (const [industry, ctas] of ctaByIndustry) {
    const rankings = Array.from(ctas.entries())
      .map(([cta, data]) => ({
        cta,
        avgCtr: data.totalCtr / data.count,
        avgRoas: data.totalRoas / data.count,
        sampleSize: data.count,
      }))
      .sort((a, b) => b.avgRoas - a.avgRoas);

    const totalSamples = rankings.reduce((sum, r) => sum + r.sampleSize, 0);
    const insight = rankings.length > 0
      ? `In ${industry}: Beste CTAs sind ${rankings.slice(0, 3).map(r => `"${r.cta}" (ROAS: ${r.avgRoas.toFixed(2)})`).join(", ")}`
      : "Noch nicht genug Daten.";

    await prisma.globalInsight.upsert({
      where: { industry_category: { industry, category: "cta_effectiveness" } },
      create: {
        industry,
        category: "cta_effectiveness",
        insight,
        metrics: rankings,
        sampleSize: totalSamples,
        confidence: Math.min(totalSamples / 100, 1.0),
      },
      update: {
        insight,
        metrics: rankings,
        sampleSize: totalSamples,
        confidence: Math.min(totalSamples / 100, 1.0),
      },
    });
    updatedCount++;
  }

  // ── Global (cross-industry) aggregates ──
  const globalFormats = new Map<string, { count: number; totalRoas: number; totalCtr: number }>();
  for (const p of performances) {
    const format = p.creative.format;
    if (!globalFormats.has(format)) globalFormats.set(format, { count: 0, totalRoas: 0, totalCtr: 0 });
    const data = globalFormats.get(format)!;
    data.count++;
    data.totalRoas += p.roas;
    data.totalCtr += p.ctr;
  }

  const globalRankings = Array.from(globalFormats.entries())
    .map(([format, data]) => ({
      format,
      avgRoas: data.totalRoas / data.count,
      avgCtr: data.totalCtr / data.count,
      sampleSize: data.count,
    }))
    .sort((a, b) => b.avgRoas - a.avgRoas);

  await prisma.globalInsight.upsert({
    where: { industry_category: { industry: "GLOBAL", category: "format_performance" } },
    create: {
      industry: "GLOBAL",
      category: "format_performance",
      insight: `Globale Format-Rankings: ${globalRankings.map(r => `${r.format} (ROAS: ${r.avgRoas.toFixed(2)})`).join(", ")}`,
      metrics: globalRankings,
      sampleSize: performances.length,
      confidence: Math.min(performances.length / 100, 1.0),
    },
    update: {
      insight: `Globale Format-Rankings: ${globalRankings.map(r => `${r.format} (ROAS: ${r.avgRoas.toFixed(2)})`).join(", ")}`,
      metrics: globalRankings,
      sampleSize: performances.length,
      confidence: Math.min(performances.length / 100, 1.0),
    },
  });
  updatedCount++;

  return { updated: updatedCount };
}

/**
 * Build a global brain prompt section for injection into LLM prompts.
 * Returns industry-specific + global insights.
 */
export async function buildGlobalBrainPrompt(clientId: string): Promise<string> {
  const client = await prisma.client.findUniqueOrThrow({
    where: { id: clientId },
    select: { industry: true },
  });

  const industry = client.industry || "Allgemein";

  // Load industry-specific and global insights
  const insights = await prisma.globalInsight.findMany({
    where: {
      OR: [
        { industry },
        { industry: "GLOBAL" },
      ],
    },
  });

  if (insights.length === 0) {
    return "";
  }

  const sections: string[] = [
    "=== GLOBALES GEHIRN (Erkenntnisse aus dem gesamten Netzwerk) ===",
    "",
  ];

  // Industry-specific insights
  const industryInsights = insights.filter((i) => i.industry === industry);
  if (industryInsights.length > 0) {
    sections.push(`--- Branchenspezifisch: ${industry} ---`);
    for (const insight of industryInsights) {
      const confidenceLabel = insight.confidence >= 0.8 ? "Hoch" : insight.confidence >= 0.4 ? "Mittel" : "Niedrig";
      sections.push(`[${insight.category}] ${insight.insight} (Vertrauen: ${confidenceLabel}, basierend auf ${insight.sampleSize} Datenpunkten)`);
    }
    sections.push("");
  }

  // Global insights
  const globalInsights = insights.filter((i) => i.industry === "GLOBAL");
  if (globalInsights.length > 0) {
    sections.push("--- Branchenübergreifende Trends ---");
    for (const insight of globalInsights) {
      sections.push(`[${insight.category}] ${insight.insight}`);
    }
    sections.push("");
  }

  sections.push("ANWEISUNG: Nutze diese globalen Erkenntnisse als Benchmark und Orientierung. Priorisiere aber immer die kundenspezifischen Performance-Daten.");

  return sections.join("\n");
}

/**
 * Update the compressed brain summary for a client.
 * Uses Gemini to compress raw performance data into a concise summary.
 */
export async function updateClientBrainSummary(clientId: string): Promise<void> {
  const performances = await prisma.adPerformance.findMany({
    where: { clientId },
    include: {
      creative: {
        select: { headline: true, format: true, pillar: true, callToAction: true },
      },
    },
    orderBy: { importedAt: "desc" },
    take: 100,
  });

  if (performances.length < 5) {
    // Not enough data to compress meaningfully
    return;
  }

  const gemini = await getGeminiClientForClient(clientId);

  const rawData = performances.map((p) => ({
    headline: p.creative.headline,
    format: p.creative.format,
    pillar: p.creative.pillar,
    cta: p.creative.callToAction,
    ctr: p.ctr,
    roas: p.roas,
    thumbStopRate: p.thumbStopRate,
    conversions: p.conversions,
  }));

  const prompt = `Analysiere die folgenden Performance-Daten eines Kunden und erstelle eine komprimierte Zusammenfassung.
Fokus auf: Was funktioniert? Was funktioniert nicht? Welche Muster erkennst du?

Daten: ${JSON.stringify(rawData)}

Antworte in 3 kurzen Abschnitten (max. je 100 Wörter):
1. PERFORMANCE-SUMMARY: Kernmetriken und Gesamtperformance
2. CREATIVE-LEARNINGS: Welche Formate, Pillars, Headlines funktionieren
3. AUDIENCE-INSIGHTS: Was die Daten über die Zielgruppe verraten`;

  const result = await geminiGenerateText(
    gemini,
    "Du bist ein Performance-Marketing-Analyst. Schreibe extrem kompakt und datenbasiert.",
    prompt
  );

  // Parse sections from response
  const perfMatch = result.match(/PERFORMANCE[- ]SUMMARY[:\s]*([\s\S]*?)(?=CREATIVE|$)/i);
  const creativeMatch = result.match(/CREATIVE[- ]LEARNINGS[:\s]*([\s\S]*?)(?=AUDIENCE|$)/i);
  const audienceMatch = result.match(/AUDIENCE[- ]INSIGHTS[:\s]*([\s\S]*?)$/i);

  await prisma.clientBrainSummary.upsert({
    where: { clientId },
    create: {
      clientId,
      performanceSummary: perfMatch?.[1]?.trim() || result.substring(0, 500),
      creativeLearnings: creativeMatch?.[1]?.trim() || "",
      audienceInsights: audienceMatch?.[1]?.trim() || "",
    },
    update: {
      performanceSummary: perfMatch?.[1]?.trim() || result.substring(0, 500),
      creativeLearnings: creativeMatch?.[1]?.trim() || "",
      audienceInsights: audienceMatch?.[1]?.trim() || "",
    },
  });
}
