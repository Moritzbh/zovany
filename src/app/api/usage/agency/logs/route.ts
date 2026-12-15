import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const agencyId = (session.user as { agencyId: string }).agencyId;
  const url = new URL(req.url);
  const now = new Date();
  const year = parseInt(url.searchParams.get("year") || String(now.getFullYear()));
  const month = parseInt(url.searchParams.get("month") || String(now.getMonth() + 1));

  // Date range for the selected month
  const startDate = new Date(year, month - 1, 1);
  const endDate = new Date(year, month, 1);

  const logs = await prisma.aiUsageLog.findMany({
    where: {
      agencyId,
      createdAt: { gte: startDate, lt: endDate },
    },
    include: {
      client: { select: { name: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 200,
  });

  return NextResponse.json({
    logs: logs.map((log) => ({
      id: log.id,
      clientName: log.client.name,
      provider: log.provider,
      operationType: log.operationType,
      costCents: log.costCents,
      success: log.success,
      createdAt: log.createdAt.toISOString(),
    })),
  });
}
