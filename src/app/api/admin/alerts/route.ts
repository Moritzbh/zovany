import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePlatformAdmin } from "@/lib/admin-auth";

export async function GET() {
  const { error } = await requirePlatformAdmin();
  if (error) return error;

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  // Low balance and zero balance agencies
  const [lowBalanceAgencies, zeroBalanceAgencies] = await Promise.all([
    prisma.agency.findMany({
      where: {
        balanceCents: { gt: 0, lt: 500 },
        subscriptionPlan: { not: "FREE" },
      },
      select: { id: true, name: true, balanceCents: true },
    }),
    prisma.agency.findMany({
      where: {
        balanceCents: { lte: 0 },
        subscriptionPlan: { not: "FREE" },
      },
      select: { id: true, name: true, balanceCents: true },
    }),
  ]);

  // Cost spikes: compare today's usage to daily average
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

  const [todayUsage, historicalUsage] = await Promise.all([
    prisma.aiUsageLog.groupBy({
      by: ["agencyId"],
      where: { createdAt: { gte: todayStart } },
      _sum: { costCents: true },
    }),
    prisma.aiUsageLog.groupBy({
      by: ["agencyId"],
      where: { createdAt: { gte: thirtyDaysAgo, lt: todayStart } },
      _sum: { costCents: true },
      _count: true,
    }),
  ]);

  const historicalMap = new Map(
    historicalUsage.map((h) => [
      h.agencyId,
      { total: h._sum.costCents ?? 0, days: 30 },
    ])
  );

  // Build alerts
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const alerts: any[] = [];

  for (const agency of zeroBalanceAgencies) {
    alerts.push({
      id: `zero-${agency.id}`,
      type: "zeroBalance",
      severity: "critical",
      agencyId: agency.id,
      agencyName: agency.name,
      message: `${agency.name} hat kein Guthaben mehr (${agency.balanceCents} Cents)`,
      value: agency.balanceCents,
      createdAt: now,
    });
  }

  for (const agency of lowBalanceAgencies) {
    alerts.push({
      id: `low-${agency.id}`,
      type: "lowBalance",
      severity: "warning",
      agencyId: agency.id,
      agencyName: agency.name,
      message: `${agency.name} hat niedriges Guthaben (${agency.balanceCents} Cents)`,
      value: agency.balanceCents,
      createdAt: now,
    });
  }

  // Cost spikes
  const todayAgencyIds = todayUsage.map((t) => t.agencyId);
  const spikeAgencyNames = await prisma.agency.findMany({
    where: { id: { in: todayAgencyIds } },
    select: { id: true, name: true },
  });
  const spikeNameMap = new Map(spikeAgencyNames.map((a) => [a.id, a.name]));

  for (const today of todayUsage) {
    const historical = historicalMap.get(today.agencyId);
    if (!historical || historical.days === 0) continue;
    const dailyAvg = historical.total / historical.days;
    const todayCost = today._sum.costCents ?? 0;
    if (dailyAvg > 0 && todayCost > dailyAvg * 3) {
      alerts.push({
        id: `spike-${today.agencyId}`,
        type: "costSpike",
        severity: "warning",
        agencyId: today.agencyId,
        agencyName: spikeNameMap.get(today.agencyId) ?? "Unknown",
        message: `${spikeNameMap.get(today.agencyId)} hat heute ${todayCost} Cents verbraucht (3x Durchschnitt: ${Math.round(dailyAvg)} Cents/Tag)`,
        value: todayCost,
        createdAt: now,
      });
    }
  }

  return NextResponse.json({ alerts });
}
