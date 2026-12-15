import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePlatformAdmin } from "@/lib/admin-auth";

export async function GET() {
  const { error } = await requirePlatformAdmin();
  if (error) return error;

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const yearStart = new Date(now.getFullYear(), 0, 1);

  // ── Core aggregations ────────────────────────────────────────────
  const [
    totalAgencies,
    activeAgencies,
    totalClients,
    totalUsers,
    totalCreatives,
    totalStrategies,
    totalCampaigns,
    totalBrainActions,
    adPerformanceAgg,
    adPerformanceAggMonth,
    aiUsageAgg,
    aiUsageAggMonth,
    topUpsAllTime,
    topUpsMonth,
    monthlyAgencyUsage,
    creativesThisMonth,
    campaignsThisMonth,
  ] = await Promise.all([
    // Agencies
    prisma.agency.count(),
    prisma.agency.count({ where: { clients: { some: {} } } }),

    // Clients
    prisma.client.count(),

    // Users
    prisma.user.count(),

    // Creatives (all time)
    prisma.generatedCreative.count(),

    // Strategies
    prisma.strategy.count(),

    // Campaigns
    prisma.campaign.count(),

    // Brain Actions executed
    prisma.brainAction.count({
      where: { status: { in: ["EXECUTED", "APPROVED"] } },
    }),

    // Ad Performance — all time
    prisma.adPerformance.aggregate({
      _sum: {
        impressions: true,
        clicks: true,
        conversions: true,
        spend: true,
        revenue: true,
      },
    }),

    // Ad Performance — this month
    prisma.adPerformance.aggregate({
      where: { importedAt: { gte: monthStart } },
      _sum: {
        impressions: true,
        clicks: true,
        conversions: true,
        spend: true,
        revenue: true,
      },
    }),

    // AI usage — all time
    prisma.aiUsageLog.aggregate({
      _sum: { costCents: true, inputTokens: true, outputTokens: true, imageCount: true },
      _count: true,
    }),

    // AI usage — this month
    prisma.aiUsageLog.aggregate({
      where: { createdAt: { gte: monthStart } },
      _sum: { costCents: true },
      _count: true,
    }),

    // Top-ups — all time
    prisma.balanceTransaction.aggregate({
      where: { type: "TOPUP" },
      _sum: { amountCents: true },
    }),

    // Top-ups — this month
    prisma.balanceTransaction.aggregate({
      where: { type: "TOPUP", createdAt: { gte: monthStart } },
      _sum: { amountCents: true },
    }),

    // Monthly agency usage data for trend
    prisma.aiUsageMonthlyAgency.findMany({
      where: { year: now.getFullYear() },
      orderBy: [{ month: "asc" }],
      select: {
        month: true,
        totalCostCents: true,
        clientCount: true,
        geminiCallCount: true,
        manusTaskCount: true,
        nanoBananaImages: true,
      },
    }),

    // Creatives this month
    prisma.generatedCreative.count({
      where: { createdAt: { gte: monthStart } },
    }),

    // Campaigns this month
    prisma.campaign.count({
      where: { createdAt: { gte: monthStart } },
    }),
  ]);

  // ── Agency plan distribution ─────────────────────────────────────
  const planDistribution = await prisma.agency.groupBy({
    by: ["subscriptionPlan"],
    _count: true,
  });

  // ── Creative status distribution ─────────────────────────────────
  const creativeStatusDist = await prisma.generatedCreative.groupBy({
    by: ["lifecycleStatus"],
    _count: true,
  });

  // ── Campaign status distribution ─────────────────────────────────
  const campaignStatusDist = await prisma.campaign.groupBy({
    by: ["status"],
    _count: true,
  });

  // ── Top 10 agencies by spend (for proof table) ───────────────────
  const topAgencies = await prisma.agency.findMany({
    take: 10,
    orderBy: { balanceCents: "desc" },
    select: {
      id: true,
      name: true,
      subscriptionPlan: true,
      balanceCents: true,
      createdAt: true,
      _count: {
        select: {
          clients: true,
          users: true,
        },
      },
    },
  });

  // ── Monthly trend (last 12 months) ──────────────────────────────
  const monthlyTrend: Array<{
    month: string;
    agencies: number;
    clients: number;
    creatives: number;
    campaigns: number;
  }> = [];

  for (let i = 11; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const nextD = new Date(d.getFullYear(), d.getMonth() + 1, 1);
    const label = d.toLocaleDateString("de-DE", { month: "short", year: "2-digit" });

    const [agencyCount, clientCount, creativeCount, campaignCount] = await Promise.all([
      prisma.agency.count({ where: { createdAt: { lt: nextD } } }),
      prisma.client.count({ where: { createdAt: { lt: nextD } } }),
      prisma.generatedCreative.count({
        where: { createdAt: { gte: d, lt: nextD } },
      }),
      prisma.campaign.count({
        where: { createdAt: { gte: d, lt: nextD } },
      }),
    ]);

    monthlyTrend.push({
      month: label,
      agencies: agencyCount,
      clients: clientCount,
      creatives: creativeCount,
      campaigns: campaignCount,
    });
  }

  // ── Build response ──────────────────────────────────────────────
  const allTimeSpend = adPerformanceAgg._sum.spend ?? 0;
  const allTimeRevenue = adPerformanceAgg._sum.revenue ?? 0;
  const allTimeImpressions = adPerformanceAgg._sum.impressions ?? 0;
  const allTimeClicks = adPerformanceAgg._sum.clicks ?? 0;
  const allTimeConversions = adPerformanceAgg._sum.conversions ?? 0;

  const monthSpend = adPerformanceAggMonth._sum.spend ?? 0;
  const monthRevenue = adPerformanceAggMonth._sum.revenue ?? 0;
  const monthImpressions = adPerformanceAggMonth._sum.impressions ?? 0;
  const monthClicks = adPerformanceAggMonth._sum.clicks ?? 0;
  const monthConversions = adPerformanceAggMonth._sum.conversions ?? 0;

  return NextResponse.json({
    generatedAt: now.toISOString(),

    // Headline KPIs
    kpis: {
      totalAgencies,
      activeAgencies,
      totalClients,
      totalUsers,
      totalCreatives,
      totalStrategies,
      totalCampaigns,
      totalBrainActions,
      creativesThisMonth,
      campaignsThisMonth,
    },

    // Ad performance
    adPerformance: {
      allTime: {
        spend: allTimeSpend,
        revenue: allTimeRevenue,
        impressions: allTimeImpressions,
        clicks: allTimeClicks,
        conversions: allTimeConversions,
        roas: allTimeSpend > 0 ? allTimeRevenue / allTimeSpend : 0,
        ctr: allTimeImpressions > 0 ? (allTimeClicks / allTimeImpressions) * 100 : 0,
      },
      thisMonth: {
        spend: monthSpend,
        revenue: monthRevenue,
        impressions: monthImpressions,
        clicks: monthClicks,
        conversions: monthConversions,
        roas: monthSpend > 0 ? monthRevenue / monthSpend : 0,
        ctr: monthImpressions > 0 ? (monthClicks / monthImpressions) * 100 : 0,
      },
    },

    // AI platform usage
    aiUsage: {
      allTime: {
        totalOperations: aiUsageAgg._count,
        totalCostCents: aiUsageAgg._sum.costCents ?? 0,
        totalTokens: (aiUsageAgg._sum.inputTokens ?? 0) + (aiUsageAgg._sum.outputTokens ?? 0),
        totalImages: aiUsageAgg._sum.imageCount ?? 0,
      },
      thisMonth: {
        totalOperations: aiUsageAggMonth._count,
        totalCostCents: aiUsageAggMonth._sum.costCents ?? 0,
      },
    },

    // Revenue
    revenue: {
      allTimeTopUpsCents: topUpsAllTime._sum.amountCents ?? 0,
      monthlyTopUpsCents: topUpsMonth._sum.amountCents ?? 0,
    },

    // Distributions
    planDistribution: planDistribution.map((p) => ({
      plan: p.subscriptionPlan,
      count: p._count,
    })),

    creativeStatusDistribution: creativeStatusDist.map((c) => ({
      status: c.lifecycleStatus,
      count: c._count,
    })),

    campaignStatusDistribution: campaignStatusDist.map((c) => ({
      status: c.status,
      count: c._count,
    })),

    // Top agencies (internal admin view — names visible for platform management)
    topAgencies: topAgencies.map((a) => ({
      id: a.id,
      name: a.name,
      plan: a.subscriptionPlan,
      balanceCents: a.balanceCents,
      clients: a._count.clients,
      users: a._count.users,
      registeredAt: a.createdAt,
    })),

    // Monthly trend
    monthlyTrend,

    // Monthly agency cost breakdown
    monthlyAgencyUsage: monthlyAgencyUsage.map((m) => ({
      month: m.month,
      totalCostCents: m.totalCostCents,
      clientCount: m.clientCount,
      geminiCalls: m.geminiCallCount,
      manusTasks: m.manusTaskCount,
      images: m.nanoBananaImages,
    })),
  });
}
