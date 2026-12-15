import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePlatformAdmin } from "@/lib/admin-auth";

export async function GET() {
  const { error } = await requirePlatformAdmin();
  if (error) return error;

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

  const [
    totalAgencies,
    activeAgencies,
    totalClients,
    platformBalance,
    monthlyTopUps,
    monthlyUsage,
    lowBalanceAgencies,
    zeroBalanceAgencies,
    recentActivity,
  ] = await Promise.all([
    prisma.agency.count(),
    prisma.agency.count({
      where: { clients: { some: {} } },
    }),
    prisma.client.count(),
    prisma.agency.aggregate({
      _sum: { balanceCents: true },
    }),
    prisma.balanceTransaction.aggregate({
      where: { type: "TOPUP", createdAt: { gte: monthStart } },
      _sum: { amountCents: true },
    }),
    prisma.aiUsageLog.aggregate({
      where: { createdAt: { gte: monthStart } },
      _sum: { costCents: true },
    }),
    prisma.agency.count({
      where: { balanceCents: { lt: 500 }, subscriptionPlan: { not: "FREE" } },
    }),
    prisma.agency.count({
      where: { balanceCents: { lte: 0 }, subscriptionPlan: { not: "FREE" } },
    }),
    prisma.aiUsageLog.findMany({
      take: 20,
      orderBy: { createdAt: "desc" },
      include: {
        client: { select: { id: true, name: true } },
        agency: { select: { id: true, name: true } },
      },
    }),
  ]);

  return NextResponse.json({
    totalAgencies,
    activeAgencies,
    totalClients,
    totalPlatformBalanceCents: platformBalance._sum.balanceCents ?? 0,
    monthlyTopUpsCents: monthlyTopUps._sum.amountCents ?? 0,
    monthlyUsageCents: monthlyUsage._sum.costCents ?? 0,
    lowBalanceAgencies,
    zeroBalanceAgencies,
    recentActivity: recentActivity.map((log) => ({
      id: log.id,
      provider: log.provider,
      operationType: log.operationType,
      costCents: log.costCents,
      success: log.success,
      clientId: log.client.id,
      clientName: log.client.name,
      agencyId: log.agency.id,
      agencyName: log.agency.name,
      createdAt: log.createdAt,
    })),
  });
}
