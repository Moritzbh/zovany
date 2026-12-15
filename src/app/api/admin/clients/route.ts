import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePlatformAdmin } from "@/lib/admin-auth";

export async function GET(req: Request) {
  const { error } = await requirePlatformAdmin();
  if (error) return error;

  const url = new URL(req.url);
  const search = url.searchParams.get("search") || "";
  const agencyId = url.searchParams.get("agencyId") || "";
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const where: any = {};
  if (search) {
    where.OR = [
      { name: { contains: search, mode: "insensitive" } },
      { industry: { contains: search, mode: "insensitive" } },
      { website: { contains: search, mode: "insensitive" } },
    ];
  }
  if (agencyId) {
    where.agencyId = agencyId;
  }

  const clients = await prisma.client.findMany({
    where,
    include: {
      agency: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  // Monthly spend per client
  const monthlySpends = await prisma.aiUsageLog.groupBy({
    by: ["clientId"],
    where: { createdAt: { gte: monthStart } },
    _sum: { costCents: true },
  });

  const spendMap = new Map(
    monthlySpends.map((s) => [s.clientId, s._sum.costCents ?? 0])
  );

  return NextResponse.json({
    clients: clients.map((c) => ({
      id: c.id,
      name: c.name,
      website: c.website,
      industry: c.industry,
      workflowStatus: c.workflowStatus,
      agency: { id: c.agency.id, name: c.agency.name },
      monthlySpend: spendMap.get(c.id) ?? 0,
      createdAt: c.createdAt,
    })),
  });
}
