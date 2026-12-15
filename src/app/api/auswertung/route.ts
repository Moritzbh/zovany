import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/**
 * GET /api/auswertung
 * Aggregated agency-level performance data for the Auswertungsseite.
 * Query params: ?clientId=xxx (optional filter)
 */
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;
  const url = new URL(req.url);
  const clientId = url.searchParams.get("clientId");

  try {
    // Build where clause
    const clientWhere = clientId
      ? { id: clientId, agencyId }
      : { agencyId };

    // Fetch all clients with their performance data
    const clients = await prisma.client.findMany({
      where: clientWhere,
      select: {
        id: true,
        name: true,
        industry: true,
        adPerformances: {
          orderBy: { importedAt: "desc" },
          take: 100,
        },
        aiDecisionLogs: {
          orderBy: { createdAt: "desc" },
          take: 50,
        },
        dailyReports: {
          orderBy: { date: "desc" },
          take: 7,
        },
        weeklyInsights: {
          orderBy: { weekStart: "desc" },
          take: 4,
        },
        creativeBatches: {
          include: {
            creatives: {
              select: {
                id: true,
                format: true,
                pillar: true,
                headline: true,
                platform: true,
                funnelStage: true,
                hypothesis: true,
                hypothesisResult: true,
                hypothesisLearning: true,
                adPerformances: { take: 1 },
              },
            },
          },
          orderBy: { createdAt: "desc" },
          take: 3,
        },
        // Include direct-linked creatives (manual uploads + meta_external proxies)
        manualCreatives: {
          select: {
            id: true,
            format: true,
            pillar: true,
            headline: true,
            platform: true,
            funnelStage: true,
            hypothesis: true,
            hypothesisResult: true,
            hypothesisLearning: true,
            adPerformances: { take: 1 },
          },
          orderBy: { createdAt: "desc" },
          take: 50,
        },
      },
    });

    // Aggregate performance across all clients
    /* eslint-disable @typescript-eslint/no-explicit-any */
    const allPerfs = clients.flatMap((c: any) => c.adPerformances);
    const batchCreatives = clients.flatMap((c: any) =>
      c.creativeBatches.flatMap((b: any) => b.creatives)
    );
    const directCreatives = clients.flatMap((c: any) => c.manualCreatives || []);
    // Deduplicate by id (a creative could theoretically appear in both)
    const seenIds = new Set<string>();
    const allCreatives = [...batchCreatives, ...directCreatives].filter((c: any) => {
      if (seenIds.has(c.id)) return false;
      seenIds.add(c.id);
      return true;
    });
    const allDecisions = clients.flatMap((c: any) => c.aiDecisionLogs);
    const allWeeklyInsights = clients.flatMap((c: any) => c.weeklyInsights);
    /* eslint-enable @typescript-eslint/no-explicit-any */

    // KPI aggregation
    const totalImpressions = allPerfs.reduce((s, p) => s + p.impressions, 0);
    const totalClicks = allPerfs.reduce((s, p) => s + p.clicks, 0);
    const totalSpend = allPerfs.reduce((s, p) => s + p.spend, 0);
    const totalConversions = allPerfs.reduce((s, p) => s + p.conversions, 0);
    const totalRevenue = allPerfs.reduce((s, p) => s + (p.revenue || 0), 0);
    const avgCtr = allPerfs.length > 0
      ? allPerfs.reduce((s, p) => s + p.ctr, 0) / allPerfs.length
      : 0;
    const avgRoas = allPerfs.length > 0
      ? allPerfs.reduce((s, p) => s + p.roas, 0) / allPerfs.length
      : 0;
    const avgCpm = allPerfs.length > 0
      ? allPerfs.reduce((s, p) => s + p.cpm, 0) / allPerfs.length
      : 0;
    const avgCpa = totalConversions > 0 ? totalSpend / totalConversions : 0;
    const avgHookRate = allPerfs.length > 0
      ? allPerfs.reduce((s, p) => s + p.thumbStopRate, 0) / allPerfs.length
      : 0;
    const avgHoldRate = allPerfs.length > 0
      ? allPerfs.reduce((s, p) => s + (p.holdRate || 0), 0) / allPerfs.length
      : 0;
    const avgFrequency = allPerfs.filter((p) => p.frequency).length > 0
      ? allPerfs.filter((p) => p.frequency).reduce((s, p) => s + (p.frequency || 0), 0) /
        allPerfs.filter((p) => p.frequency).length
      : 0;

    // Top 10 performers (by ROAS)
    const topPerformers = [...allPerfs]
      .filter((p) => p.roas > 0)
      .sort((a, b) => b.roas - a.roas)
      .slice(0, 10)
      .map((p) => {
        const creative = allCreatives.find((c) => c.id === p.creativeId);
        return {
          id: p.id,
          creativeId: p.creativeId,
          roas: p.roas,
          ctr: p.ctr,
          cpa: p.conversions > 0 ? p.spend / p.conversions : 0,
          spend: p.spend,
          hookRate: p.thumbStopRate,
          frequency: p.frequency,
          headline: creative?.headline || "Unbekannt",
          format: creative?.format || "Unbekannt",
          pillar: creative?.pillar || "Unbekannt",
          platform: creative?.platform || "Unbekannt",
        };
      });

    // Worst performers (by CPA)
    const worstPerformers = [...allPerfs]
      .filter((p) => p.conversions > 0)
      .sort((a, b) => b.spend / b.conversions - a.spend / a.conversions)
      .slice(0, 10)
      .map((p) => {
        const creative = allCreatives.find((c) => c.id === p.creativeId);
        return {
          id: p.id,
          creativeId: p.creativeId,
          roas: p.roas,
          ctr: p.ctr,
          cpa: p.spend / p.conversions,
          spend: p.spend,
          hookRate: p.thumbStopRate,
          frequency: p.frequency,
          headline: creative?.headline || "Unbekannt",
          format: creative?.format || "Unbekannt",
          pillar: creative?.pillar || "Unbekannt",
        };
      });

    // Format performance
    const formatMap = new Map<string, { totalRoas: number; totalCtr: number; count: number; totalSpend: number }>();
    for (const p of allPerfs) {
      const creative = allCreatives.find((c) => c.id === p.creativeId);
      if (!creative) continue;
      const fmt = creative.format;
      if (!formatMap.has(fmt)) formatMap.set(fmt, { totalRoas: 0, totalCtr: 0, count: 0, totalSpend: 0 });
      const d = formatMap.get(fmt)!;
      d.totalRoas += p.roas;
      d.totalCtr += p.ctr;
      d.count++;
      d.totalSpend += p.spend;
    }
    const formatPerformance = Array.from(formatMap.entries())
      .map(([format, d]) => ({
        format,
        avgRoas: d.totalRoas / d.count,
        avgCtr: d.totalCtr / d.count,
        totalSpend: d.totalSpend,
        count: d.count,
      }))
      .sort((a, b) => b.avgRoas - a.avgRoas);

    // Pillar performance
    const pillarMap = new Map<string, { totalRoas: number; totalCtr: number; count: number; totalSpend: number }>();
    for (const p of allPerfs) {
      const creative = allCreatives.find((c) => c.id === p.creativeId);
      if (!creative) continue;
      const pillar = creative.pillar;
      if (!pillarMap.has(pillar)) pillarMap.set(pillar, { totalRoas: 0, totalCtr: 0, count: 0, totalSpend: 0 });
      const d = pillarMap.get(pillar)!;
      d.totalRoas += p.roas;
      d.totalCtr += p.ctr;
      d.count++;
      d.totalSpend += p.spend;
    }
    const pillarPerformance = Array.from(pillarMap.entries())
      .map(([pillar, d]) => ({
        pillar,
        avgRoas: d.totalRoas / d.count,
        avgCtr: d.totalCtr / d.count,
        totalSpend: d.totalSpend,
        count: d.count,
      }))
      .sort((a, b) => b.avgRoas - a.avgRoas);

    // Creative fatigue detection
    const fatiguedCreatives = allPerfs
      .filter((p) => (p.frequency || 0) > 3.5)
      .map((p) => {
        const creative = allCreatives.find((c) => c.id === p.creativeId);
        return {
          creativeId: p.creativeId,
          frequency: p.frequency,
          cpa: p.conversions > 0 ? p.spend / p.conversions : null,
          roas: p.roas,
          headline: creative?.headline || "Unbekannt",
          format: creative?.format || "Unbekannt",
        };
      });

    // Funnel diagnostics
    const funnelDiag = {
      hookRate: avgHookRate,
      holdRate: avgHoldRate,
      ctr: avgCtr,
      landingPageViewRate:
        totalClicks > 0
          ? allPerfs.reduce((s, p) => s + (p.landingPageViews || 0), 0) / totalClicks
          : 0,
      cvr: totalClicks > 0 ? totalConversions / totalClicks : 0,
      roas: avgRoas,
    };

    // Hypothesis tracker
    const hypotheses = allCreatives
      .filter((c) => c.hypothesis)
      .map((c) => ({
        creativeId: c.id,
        headline: c.headline,
        hypothesis: c.hypothesis,
        result: c.hypothesisResult,
        learning: c.hypothesisLearning,
        funnelStage: c.funnelStage,
        performance: c.adPerformances[0]
          ? { roas: c.adPerformances[0].roas, ctr: c.adPerformances[0].ctr }
          : null,
      }));

    // AI Decision log (last 50)
    const decisionLog = allDecisions.slice(0, 50).map((d) => ({
      id: d.id,
      actionType: d.actionType,
      reasoning: d.reasoning,
      confidence: d.confidenceScore,
      reversible: d.reversible,
      reversedAt: d.reversedAt,
      expectedOutcome: d.expectedOutcome,
      actualOutcome: d.actualOutcome,
      createdAt: d.createdAt,
      clientName: clients.find((c) => c.id === d.clientId)?.name || "Unbekannt",
    }));

    // Weekly insights
    const weeklyReports = allWeeklyInsights.slice(0, 4).map((w) => ({
      id: w.id,
      weekStart: w.weekStart,
      weekEnd: w.weekEnd,
      roasAvg: w.roasAvg,
      cpaAvg: w.cpaAvg,
      ctrAvg: w.ctrAvg,
      totalSpend: w.totalSpend,
      totalConversions: w.totalConversions,
      keyLearnings: w.keyLearnings,
      recommendations: w.recommendations,
      clientName: clients.find((c) => c.id === w.clientId)?.name || "Unbekannt",
    }));

    // Quality rankings summary
    const qualityBreakdown = {
      aboveAverage: allPerfs.filter((p) => p.qualityRanking === "ABOVE_AVERAGE").length,
      average: allPerfs.filter((p) => p.qualityRanking === "AVERAGE").length,
      belowAverage: allPerfs.filter((p) => p.qualityRanking === "BELOW_AVERAGE").length,
    };

    return NextResponse.json({
      clients: clients.map((c) => ({ id: c.id, name: c.name, industry: c.industry })),
      kpis: {
        totalImpressions,
        totalClicks,
        totalSpend,
        totalConversions,
        totalRevenue,
        avgCtr,
        avgRoas,
        avgCpm,
        avgCpa,
        avgHookRate,
        avgHoldRate,
        avgFrequency,
        dataPoints: allPerfs.length,
      },
      topPerformers,
      worstPerformers,
      formatPerformance,
      pillarPerformance,
      fatiguedCreatives,
      funnelDiagnostics: funnelDiag,
      hypotheses,
      decisionLog,
      weeklyReports,
      qualityBreakdown,
    });
  } catch (error) {
    console.error("Auswertung API error:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json(
      { error: "Fehler beim Laden der Auswertungsdaten" },
      { status: 500 }
    );
  }
}
