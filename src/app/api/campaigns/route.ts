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
  const clientId = url.searchParams.get("clientId");
  const search = url.searchParams.get("search") || "";

  const where: Record<string, unknown> = {
    client: { agencyId },
  };
  if (clientId) where.clientId = clientId;
  if (search) where.name = { contains: search, mode: "insensitive" };

  const campaigns = await prisma.campaign.findMany({
    where,
    include: {
      client: { select: { id: true, name: true } },
      _count: { select: { adSets: true } },
      adSets: {
        include: { _count: { select: { creatives: true } } },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({
    campaigns: campaigns.map((c) => ({
      id: c.id,
      name: c.name,
      clientId: c.client.id,
      clientName: c.client.name,
      status: c.status,
      objective: c.objective,
      budget: c.budget,
      startDate: c.startDate,
      endDate: c.endDate,
      metaCampaignId: c.metaCampaignId,
      adSetCount: c._count.adSets,
      creativeCount: c.adSets.reduce((sum, as_) => sum + as_._count.creatives, 0),
      createdAt: c.createdAt,
    })),
  });
}
