import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePlatformAdmin } from "@/lib/admin-auth";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error } = await requirePlatformAdmin();
  if (error) return error;

  const { id } = await params;
  const now = new Date();

  const agency = await prisma.agency.findUnique({
    where: { id },
    include: {
      users: {
        select: { id: true, name: true, email: true, role: true },
      },
      clients: {
        select: { id: true, name: true, industry: true, workflowStatus: true },
      },
      balanceTransactions: {
        orderBy: { createdAt: "desc" },
        take: 50,
      },
    },
  });

  if (!agency) {
    return NextResponse.json({ error: "Agentur nicht gefunden" }, { status: 404 });
  }

  const recentUsage = await prisma.aiUsageLog.findMany({
    where: { agencyId: id },
    orderBy: { createdAt: "desc" },
    take: 20,
    include: { client: { select: { id: true, name: true } } },
  });

  // Monthly aggregates for the last 3 months
  const months: { year: number; month: number }[] = [];
  for (let i = 0; i < 3; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push({ year: d.getFullYear(), month: d.getMonth() + 1 });
  }

  const monthlyAggregates = await prisma.aiUsageMonthlyAgency.findMany({
    where: {
      agencyId: id,
      OR: months.map((m) => ({ year: m.year, month: m.month })),
    },
    orderBy: [{ year: "desc" }, { month: "desc" }],
  });

  return NextResponse.json({
    agency: {
      id: agency.id,
      name: agency.name,
      subscriptionPlan: agency.subscriptionPlan,
      balanceCents: agency.balanceCents,
      stripeCustomerId: agency.stripeCustomerId,
      stripeSubscriptionId: agency.stripeSubscriptionId,
      monthlyCredits: agency.monthlyCredits,
      onboardingCompleted: agency.onboardingCompleted,
      createdAt: agency.createdAt,
    },
    users: agency.users,
    clients: agency.clients,
    transactions: agency.balanceTransactions.map((t) => ({
      id: t.id,
      type: t.type,
      amountCents: t.amountCents,
      balanceAfter: t.balanceAfter,
      description: t.description,
      createdAt: t.createdAt,
    })),
    recentUsage: recentUsage.map((log) => ({
      id: log.id,
      provider: log.provider,
      operationType: log.operationType,
      costCents: log.costCents,
      success: log.success,
      clientName: log.client.name,
      createdAt: log.createdAt,
    })),
    monthlyAggregates: monthlyAggregates.map((m) => ({
      year: m.year,
      month: m.month,
      totalCostCents: m.totalCostCents,
      geminiCostCents: m.geminiCostCents,
      manusCostCents: m.manusCostCents,
      nanobanaCostCents: m.nanobanaCostCents,
    })),
  });
}
