import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const agencyId = (session.user as { agencyId: string }).agencyId;
  const { id: clientId } = await params;
  const url = new URL(req.url);
  const now = new Date();
  const year = parseInt(url.searchParams.get("year") || String(now.getFullYear()));
  const month = parseInt(url.searchParams.get("month") || String(now.getMonth() + 1));

  // Verify client belongs to agency
  const client = await prisma.client.findFirst({
    where: { id: clientId, agencyId },
    select: { id: true, name: true },
  });

  if (!client) {
    return NextResponse.json({ error: "Kunde nicht gefunden" }, { status: 404 });
  }

  const [monthlyUsage, recentLogs] = await Promise.all([
    prisma.aiUsageMonthlyClient.findUnique({
      where: { clientId_year_month: { clientId, year, month } },
    }),
    prisma.aiUsageLog.findMany({
      where: { clientId },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
  ]);

  return NextResponse.json({
    client,
    year,
    month,
    monthly: monthlyUsage || {
      totalCostCents: 0,
      geminiTokens: 0,
      geminiCostCents: 0,
      geminiCallCount: 0,
      manusTaskCount: 0,
      manusCostCents: 0,
      nanoBananaImages: 0,
      nanobanaCostCents: 0,
    },
    recentLogs: recentLogs.map((log) => ({
      id: log.id,
      operationType: log.operationType,
      provider: log.provider,
      costCents: log.costCents,
      totalTokens: log.totalTokens,
      imageCount: log.imageCount,
      taskCount: log.taskCount,
      success: log.success,
      createdAt: log.createdAt,
    })),
  });
}
