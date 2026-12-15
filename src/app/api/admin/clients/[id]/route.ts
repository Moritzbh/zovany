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

  const client = await prisma.client.findUnique({
    where: { id },
    include: {
      agency: {
        select: { id: true, name: true, subscriptionPlan: true },
      },
    },
  });

  if (!client) {
    return NextResponse.json({ error: "Client nicht gefunden" }, { status: 404 });
  }

  const recentUsage = await prisma.aiUsageLog.findMany({
    where: { clientId: id },
    orderBy: { createdAt: "desc" },
    take: 30,
  });

  // Monthly spend breakdown for last 3 months
  const months: { year: number; month: number }[] = [];
  for (let i = 0; i < 3; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push({ year: d.getFullYear(), month: d.getMonth() + 1 });
  }

  const monthlyBreakdown = await prisma.aiUsageMonthlyClient.findMany({
    where: {
      clientId: id,
      OR: months.map((m) => ({ year: m.year, month: m.month })),
    },
    orderBy: [{ year: "desc" }, { month: "desc" }],
  });

  return NextResponse.json({
    client: {
      id: client.id,
      name: client.name,
      website: client.website,
      industry: client.industry,
      workflowStatus: client.workflowStatus,
      businessType: client.businessType,
      targetAudience: client.targetAudience,
      createdAt: client.createdAt,
    },
    agency: client.agency,
    recentUsage: recentUsage.map((log) => ({
      id: log.id,
      provider: log.provider,
      operationType: log.operationType,
      costCents: log.costCents,
      success: log.success,
      createdAt: log.createdAt,
    })),
    monthlyBreakdown: monthlyBreakdown.map((m) => ({
      year: m.year,
      month: m.month,
      totalCostCents: m.totalCostCents,
      geminiCostCents: m.geminiCostCents,
      manusCostCents: m.manusCostCents,
      nanobanaCostCents: m.nanobanaCostCents,
    })),
  });
}
