import { prisma } from "@/lib/prisma";

export interface PerformanceSummary {
  totalCreatives: number;
  totalImpressions: number;
  totalClicks: number;
  totalSpend: number;
  totalConversions: number;
  avgCtr: number;
  avgRoas: number;
  avgCpc: number;
  avgThumbStopRate: number;
  topFormats: string[];
  topPillars: string[];
  topPerformers: {
    creativeId: string;
    headline: string;
    format: string;
    pillar: string;
    ctr: number;
    roas: number;
    thumbStopRate: number;
  }[];
  worstPerformers: {
    creativeId: string;
    headline: string;
    format: string;
    pillar: string;
    ctr: number;
    roas: number;
  }[];
  insights: string[];
  // Video-specific metrics
  videoMetrics: {
    totalVideoCreatives: number;
    avgVideoCompletionRate: number;
    avgVideoWatchTime: number;
    avg3sViewRate: number; // 3s views / impressions for video
    videoVsImageRoas: { video: number; image: number } | null;
  } | null;
}

/**
 * Get a comprehensive performance summary for a client.
 */
export async function getClientPerformanceSummary(
  clientId: string
): Promise<PerformanceSummary | null> {
  const performances = await prisma.adPerformance.findMany({
    where: { clientId },
    include: {
      creative: {
        select: {
          id: true,
          headline: true,
          format: true,
          pillar: true,
          platform: true,
          callToAction: true,
          mediaType: true,
        },
      },
    },
    orderBy: { importedAt: "desc" },
  });

  if (performances.length === 0) return null;

  // Aggregates
  const totalImpressions = performances.reduce((sum, p) => sum + p.impressions, 0);
  const totalClicks = performances.reduce((sum, p) => sum + p.clicks, 0);
  const totalSpend = performances.reduce((sum, p) => sum + p.spend, 0);
  const totalConversions = performances.reduce((sum, p) => sum + p.conversions, 0);
  const avgCtr = performances.reduce((sum, p) => sum + p.ctr, 0) / performances.length;
  const avgRoas = performances.reduce((sum, p) => sum + p.roas, 0) / performances.length;
  const avgCpc = performances.reduce((sum, p) => sum + p.cpc, 0) / performances.length;
  const avgThumbStopRate = performances.reduce((sum, p) => sum + p.thumbStopRate, 0) / performances.length;

  // Top performers by ROAS
  const sorted = [...performances].sort((a, b) => b.roas - a.roas);
  const topPerformers = sorted.slice(0, 5).map((p) => ({
    creativeId: p.creativeId,
    headline: p.creative.headline,
    format: p.creative.format,
    pillar: p.creative.pillar,
    ctr: p.ctr,
    roas: p.roas,
    thumbStopRate: p.thumbStopRate,
  }));

  const worstPerformers = sorted
    .slice(-3)
    .filter((p) => p.roas < avgRoas)
    .map((p) => ({
      creativeId: p.creativeId,
      headline: p.creative.headline,
      format: p.creative.format,
      pillar: p.creative.pillar,
      ctr: p.ctr,
      roas: p.roas,
    }));

  // Format analysis
  const formatPerformance = new Map<string, { count: number; totalRoas: number; totalCtr: number }>();
  for (const p of performances) {
    const format = p.creative.format;
    const existing = formatPerformance.get(format) || { count: 0, totalRoas: 0, totalCtr: 0 };
    existing.count++;
    existing.totalRoas += p.roas;
    existing.totalCtr += p.ctr;
    formatPerformance.set(format, existing);
  }

  const topFormats = Array.from(formatPerformance.entries())
    .map(([format, data]) => ({
      format,
      avgRoas: data.totalRoas / data.count,
    }))
    .sort((a, b) => b.avgRoas - a.avgRoas)
    .slice(0, 3)
    .map((f) => f.format);

  // Pillar analysis
  const pillarPerformance = new Map<string, { count: number; totalRoas: number }>();
  for (const p of performances) {
    const pillar = p.creative.pillar;
    const existing = pillarPerformance.get(pillar) || { count: 0, totalRoas: 0 };
    existing.count++;
    existing.totalRoas += p.roas;
    pillarPerformance.set(pillar, existing);
  }

  const topPillars = Array.from(pillarPerformance.entries())
    .map(([pillar, data]) => ({
      pillar,
      avgRoas: data.totalRoas / data.count,
    }))
    .sort((a, b) => b.avgRoas - a.avgRoas)
    .slice(0, 3)
    .map((p) => p.pillar);

  // Generate insights
  const insights: string[] = [];

  if (topFormats.length > 0) {
    insights.push(`Das Format "${topFormats[0]}" performt am besten (höchster ROAS).`);
  }
  if (topPillars.length > 0) {
    insights.push(`Content-Pillar "${topPillars[0]}" erzielt die besten Ergebnisse.`);
  }
  if (avgCtr > 0.02) {
    insights.push(`Durchschnittliche CTR von ${(avgCtr * 100).toFixed(2)}% liegt über Benchmark.`);
  } else if (avgCtr < 0.01) {
    insights.push(`Durchschnittliche CTR von ${(avgCtr * 100).toFixed(2)}% liegt unter Benchmark. Hooks und visuelle Aufmerksamkeit verbessern.`);
  }
  if (avgThumbStopRate > 0) {
    if (avgThumbStopRate > 0.3) {
      insights.push(`Thumb-Stop-Rate von ${(avgThumbStopRate * 100).toFixed(1)}% zeigt starke visuelle Hooks.`);
    } else {
      insights.push(`Thumb-Stop-Rate von ${(avgThumbStopRate * 100).toFixed(1)}% – visuelle Hooks sollten stärker sein.`);
    }
  }

  // Video-specific metrics
  const videoPerfs = performances.filter(
    (p) => p.creative.mediaType === "video"
  );
  const imagePerfs = performances.filter(
    (p) => p.creative.mediaType === "image"
  );

  let videoMetrics: PerformanceSummary["videoMetrics"] = null;

  if (videoPerfs.length > 0) {
    const avgVideoCompletionRate =
      videoPerfs.reduce(
        (sum, p) => sum + (p.videoCompletionRate || 0),
        0
      ) / videoPerfs.length;
    const avgVideoWatchTime =
      videoPerfs.reduce(
        (sum, p) => sum + (p.videoAvgWatchTime || 0),
        0
      ) / videoPerfs.length;
    const avg3sViewRate =
      videoPerfs.reduce((sum, p) => {
        const rate =
          p.impressions > 0 ? (p.video3sViews || 0) / p.impressions : 0;
        return sum + rate;
      }, 0) / videoPerfs.length;

    const videoAvgRoas =
      videoPerfs.reduce((sum, p) => sum + p.roas, 0) / videoPerfs.length;
    const imageAvgRoas =
      imagePerfs.length > 0
        ? imagePerfs.reduce((sum, p) => sum + p.roas, 0) / imagePerfs.length
        : 0;

    videoMetrics = {
      totalVideoCreatives: videoPerfs.length,
      avgVideoCompletionRate,
      avgVideoWatchTime,
      avg3sViewRate,
      videoVsImageRoas:
        imagePerfs.length > 0
          ? { video: videoAvgRoas, image: imageAvgRoas }
          : null,
    };

    // Video-specific insights
    if (avgVideoCompletionRate > 60) {
      insights.push(
        `Video Completion Rate über 60% (${avgVideoCompletionRate.toFixed(1)}%) – starke Video-Relevanz.`
      );
    } else if (avgVideoCompletionRate < 30) {
      insights.push(
        `Niedrige Video Completion Rate (${avgVideoCompletionRate.toFixed(1)}%) – Hook oder Videolänge überprüfen.`
      );
    }

    if (videoMetrics.videoVsImageRoas) {
      const ratio = videoAvgRoas / (imageAvgRoas || 1);
      if (ratio > 1.5) {
        insights.push(
          `Videos performen ${ratio.toFixed(1)}x besser als Images (ROAS). Mehr Video-Content empfohlen.`
        );
      } else if (ratio < 0.7 && imagePerfs.length > 3) {
        insights.push(
          `Images performen besser als Videos (ROAS). Video-Qualität und Hooks verbessern.`
        );
      }
    }
  }

  return {
    totalCreatives: performances.length,
    totalImpressions,
    totalClicks,
    totalSpend,
    totalConversions,
    avgCtr,
    avgRoas,
    avgCpc,
    avgThumbStopRate,
    topFormats,
    topPillars,
    topPerformers,
    worstPerformers,
    insights,
    videoMetrics,
  };
}

/**
 * Build a performance feedback string for injection into LLM prompts.
 * This is what makes creatives improve over time.
 */
export async function buildPerformanceFeedbackPrompt(
  clientId: string
): Promise<string> {
  const summary = await getClientPerformanceSummary(clientId);

  if (!summary) {
    return "Noch keine Performance-Daten vorhanden. Nutze Best Practices als Grundlage.";
  }

  const sections: string[] = [
    "=== PERFORMANCE-FEEDBACK (Lerne aus bisherigen Ergebnissen) ===",
    "",
    `Analysierte Creatives: ${summary.totalCreatives}`,
    `Durchschn. CTR: ${(summary.avgCtr * 100).toFixed(2)}%`,
    `Durchschn. ROAS: ${summary.avgRoas.toFixed(2)}`,
    `Durchschn. CPC: ${summary.avgCpc.toFixed(2)}€`,
    "",
  ];

  // Top performers
  if (summary.topPerformers.length > 0) {
    sections.push("TOP-PERFORMER (diese Ansätze wiederholen/iterieren):");
    for (const tp of summary.topPerformers) {
      sections.push(
        `  ✓ "${tp.headline}" [${tp.format}] [${tp.pillar}] → ROAS: ${tp.roas.toFixed(2)}, CTR: ${(tp.ctr * 100).toFixed(2)}%`
      );
    }
    sections.push("");
  }

  // Worst performers
  if (summary.worstPerformers.length > 0) {
    sections.push("SCHWACHE PERFORMER (diese Ansätze vermeiden/ändern):");
    for (const wp of summary.worstPerformers) {
      sections.push(
        `  ✗ "${wp.headline}" [${wp.format}] [${wp.pillar}] → ROAS: ${wp.roas.toFixed(2)}, CTR: ${(wp.ctr * 100).toFixed(2)}%`
      );
    }
    sections.push("");
  }

  // Format insights
  if (summary.topFormats.length > 0) {
    sections.push(`BESTE FORMATE: ${summary.topFormats.join(", ")}`);
  }
  if (summary.topPillars.length > 0) {
    sections.push(`BESTE CONTENT-PILLARS: ${summary.topPillars.join(", ")}`);
  }

  // AI insights
  if (summary.insights.length > 0) {
    sections.push("");
    sections.push("ERKENNTNISSE:");
    for (const insight of summary.insights) {
      sections.push(`  → ${insight}`);
    }
  }

  sections.push("");
  sections.push(
    "ANWEISUNG: Nutze diese Erkenntnisse aktiv. Iteriere auf erfolgreichen Formaten und Pillars. Vermeide Ansätze die schlecht performt haben. Teste neue Hooks basierend auf den Top-Performern."
  );

  return sections.join("\n");
}
