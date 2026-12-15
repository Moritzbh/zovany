import { NextResponse } from "next/server";
import { brandZugriff } from "@/lib/brand-zugriff";
import { prisma } from "@/lib/prisma";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const z = await brandZugriff(id, { methode: "GET" });
  if (z.error) return z.error;

  const client = await prisma.client.findUnique({
    where: { id: z.client.id },
    select: {
      id: true,
      budgetRange: true,
    },
  });

  if (!client) {
    return NextResponse.json(
      { error: "Client nicht gefunden" },
      { status: 404 }
    );
  }

  // --- Determine monthly budget ---
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth(); // 0-indexed
  const firstOfMonth = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const today = now.getDate();
  const daysPassed = today; // includes today
  const daysRemaining = daysInMonth - daysPassed;

  // Active campaigns for this client
  const activeCampaigns = await prisma.campaign.findMany({
    where: {
      clientId: id,
      status: { in: ["PUBLISHED", "DEPLOYED", "PLANNED"] },
    },
    select: {
      id: true,
      name: true,
      status: true,
      budget: true,
      funnelStage: true,
      metaCampaignId: true,
    },
  });

  // Parse monthly budget from budgetRange (use upper bound) or fallback to sum of campaign budgets
  let monthlyBudget = 0;
  if (client.budgetRange) {
    const parts = client.budgetRange.split("-");
    const upperBound = parseFloat(parts[parts.length - 1]);
    if (!isNaN(upperBound) && upperBound > 0) {
      monthlyBudget = upperBound;
    }
  }
  if (monthlyBudget === 0) {
    monthlyBudget = activeCampaigns.reduce((sum, c) => sum + c.budget, 0);
  }

  // --- Ad performance for current month ---
  const adPerformanceThisMonth = await prisma.adPerformance.findMany({
    where: {
      clientId: id,
      importedAt: { gte: firstOfMonth },
    },
    select: {
      spend: true,
      importedAt: true,
      creativeId: true,
    },
  });

  // --- Daily spend aggregation ---
  const dailySpendMap = new Map<string, number>();
  for (let d = 1; d <= daysPassed; d++) {
    const dateStr = `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    dailySpendMap.set(dateStr, 0);
  }

  for (const perf of adPerformanceThisMonth) {
    const dateStr = perf.importedAt.toISOString().split("T")[0];
    if (dailySpendMap.has(dateStr)) {
      dailySpendMap.set(dateStr, (dailySpendMap.get(dateStr) ?? 0) + perf.spend);
    }
  }

  const spentThisMonth = adPerformanceThisMonth.reduce(
    (sum, p) => sum + p.spend,
    0
  );
  const remaining = Math.max(0, monthlyBudget - spentThisMonth);
  const idealDailySpend = daysInMonth > 0 ? monthlyBudget / daysInMonth : 0;
  const actualDailyAvg = daysPassed > 0 ? spentThisMonth / daysPassed : 0;

  // Pacing status: within 10% of ideal = on_track
  let pacingStatus: "on_track" | "underpacing" | "overpacing" = "on_track";
  if (idealDailySpend > 0) {
    const ratio = actualDailyAvg / idealDailySpend;
    if (ratio < 0.9) pacingStatus = "underpacing";
    else if (ratio > 1.1) pacingStatus = "overpacing";
  }

  const pacingPct =
    idealDailySpend > 0
      ? Math.round((actualDailyAvg / idealDailySpend) * 100)
      : 0;

  const dailySpend = Array.from(dailySpendMap.entries()).map(
    ([date, spend]) => ({
      date,
      spend: Math.round(spend * 100) / 100,
      ideal: Math.round(idealDailySpend * 100) / 100,
    })
  );

  // --- Per campaign breakdown ---
  // Get campaign-level spend for this month
  // We need to map creativeId -> campaignId via AdSet
  const creativeIds = adPerformanceThisMonth.map((p) => p.creativeId);

  const creativeCampaignMap = new Map<string, string>();
  if (creativeIds.length > 0) {
    const creativesWithCampaign = await prisma.creative.findMany({
      where: { id: { in: [...new Set(creativeIds)] } },
      select: {
        id: true,
        adSet: {
          select: { campaignId: true },
        },
      },
    });
    // Note: These are Campaign model Creatives (different from GeneratedCreative)
    for (const c of creativesWithCampaign) {
      creativeCampaignMap.set(c.id, c.adSet.campaignId);
    }
  }

  // Aggregate spend per campaign
  const campaignSpendMap = new Map<string, number>();
  for (const perf of adPerformanceThisMonth) {
    const campaignId = creativeCampaignMap.get(perf.creativeId);
    if (campaignId) {
      campaignSpendMap.set(
        campaignId,
        (campaignSpendMap.get(campaignId) ?? 0) + perf.spend
      );
    }
  }

  const perCampaign = activeCampaigns.map((c) => ({
    id: c.id,
    name: c.name,
    status: c.status,
    dailyBudget: Math.round((c.budget / 30) * 100) / 100,
    spentThisMonth: Math.round((campaignSpendMap.get(c.id) ?? 0) * 100) / 100,
    funnelStage: c.funnelStage ?? null,
  }));

  return NextResponse.json({
    monthlyBudget,
    spentThisMonth: Math.round(spentThisMonth * 100) / 100,
    remaining: Math.round(remaining * 100) / 100,
    daysInMonth,
    daysPassed,
    daysRemaining,
    idealDailySpend: Math.round(idealDailySpend * 100) / 100,
    actualDailyAvg: Math.round(actualDailyAvg * 100) / 100,
    pacingStatus,
    pacingPct,
    dailySpend,
    perCampaign,
  });
}
