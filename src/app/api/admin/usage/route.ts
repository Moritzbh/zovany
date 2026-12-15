import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePlatformAdmin } from "@/lib/admin-auth";

export async function GET(req: Request) {
  const { error } = await requirePlatformAdmin();
  if (error) return error;

  const url = new URL(req.url);
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  const agencyId = url.searchParams.get("agencyId");
  const clientId = url.searchParams.get("clientId");
  const provider = url.searchParams.get("provider");
  const limit = Math.min(parseInt(url.searchParams.get("limit") || "100"), 500);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const where: any = {};
  if (from) where.createdAt = { ...where.createdAt, gte: new Date(from) };
  if (to) where.createdAt = { ...where.createdAt, lte: new Date(to) };
  if (agencyId) where.agencyId = agencyId;
  if (clientId) where.clientId = clientId;
  if (provider) where.provider = provider;

  const [logs, summary, costByProvider, topAgencies] = await Promise.all([
    prisma.aiUsageLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: limit,
      include: {
        client: { select: { id: true, name: true } },
        agency: { select: { id: true, name: true } },
      },
    }),
    prisma.aiUsageLog.aggregate({
      where,
      _sum: { costCents: true },
    }),
    prisma.aiUsageLog.groupBy({
      by: ["provider"],
      where,
      _sum: { costCents: true },
    }),
    prisma.aiUsageLog.groupBy({
      by: ["agencyId"],
      where,
      _sum: { costCents: true },
      orderBy: { _sum: { costCents: "desc" } },
      take: 5,
    }),
  ]);

  // Resolve agency names for top agencies
  const topAgencyIds = topAgencies.map((a) => a.agencyId);
  const agencyNames = await prisma.agency.findMany({
    where: { id: { in: topAgencyIds } },
    select: { id: true, name: true },
  });
  const nameMap = new Map(agencyNames.map((a) => [a.id, a.name]));

  const providerMap = Object.fromEntries(
    costByProvider.map((p) => [p.provider, p._sum.costCents ?? 0])
  );

  return NextResponse.json({
    logs: logs.map((log) => ({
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
    summary: {
      totalCostCents: summary._sum.costCents ?? 0,
      costByProvider: {
        gemini: providerMap.gemini ?? 0,
        manus: providerMap.manus ?? 0,
        nanobanana: providerMap.nanobanana ?? 0,
      },
    },
    topAgencies: topAgencies.map((a) => ({
      agencyId: a.agencyId,
      agencyName: nameMap.get(a.agencyId) ?? "Unknown",
      totalCostCents: a._sum.costCents ?? 0,
    })),
  });
}
