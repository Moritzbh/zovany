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

  const [agencyUsage, clientUsages] = await Promise.all([
    prisma.aiUsageMonthlyAgency.findUnique({
      where: { agencyId_year_month: { agencyId, year, month } },
    }),
    prisma.aiUsageMonthlyClient.findMany({
      where: { agencyId, year, month },
      include: { client: { select: { id: true, name: true } } },
      orderBy: { totalCostCents: "desc" },
    }),
  ]);

  return NextResponse.json({
    year,
    month,
    totalCostCents: agencyUsage?.totalCostCents || 0,
    geminiTokens: agencyUsage?.geminiTokens || 0,
    geminiCostCents: agencyUsage?.geminiCostCents || 0,
    geminiCallCount: agencyUsage?.geminiCallCount || 0,
    manusTaskCount: agencyUsage?.manusTaskCount || 0,
    manusCostCents: agencyUsage?.manusCostCents || 0,
    nanoBananaImages: agencyUsage?.nanoBananaImages || 0,
    nanobanaCostCents: agencyUsage?.nanobanaCostCents || 0,
    clients: clientUsages.map((cu) => ({
      clientId: cu.client.id,
      clientName: cu.client.name,
      totalCostCents: cu.totalCostCents,
      geminiCostCents: cu.geminiCostCents,
      manusCostCents: cu.manusCostCents,
      nanobanaCostCents: cu.nanobanaCostCents,
    })),
  });
}
