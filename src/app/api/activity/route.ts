import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/**
 * GET /api/activity
 * Returns recent activity for the agency dashboard:
 * - Recent AI usage logs
 * - Recently created clients
 * - Recently created campaigns
 * Combined and sorted by timestamp descending.
 */
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const agencyId = (session.user as { agencyId: string }).agencyId;
  const url = new URL(req.url);
  const limit = Math.min(parseInt(url.searchParams.get("limit") || "10"), 50);

  // Fetch recent AI usage logs, clients, and campaigns in parallel
  const [usageLogs, recentClients, recentCampaigns] = await Promise.all([
    prisma.aiUsageLog.findMany({
      where: { agencyId },
      include: { client: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take: limit,
    }),
    prisma.client.findMany({
      where: { agencyId },
      select: { id: true, name: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
    prisma.campaign.findMany({
      where: { client: { agencyId } },
      select: {
        id: true,
        name: true,
        createdAt: true,
        client: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
  ]);

  // Build unified activity list
  type ActivityItem = {
    type: string;
    title: string;
    subtitle: string | null;
    timestamp: Date;
    costCents?: number;
  };

  const activities: ActivityItem[] = [];

  // AI usage logs
  for (const log of usageLogs) {
    const opLabels: Record<string, string> = {
      styleguide: "Styleguide generiert",
      strategy: "Strategie erstellt",
      ad_texts: "Anzeigentexte generiert",
      market_analysis: "Marktanalyse durchgeführt",
      creative_concepts: "Creative-Konzepte erstellt",
      image_generation: "Bilder generiert",
      competitor_analysis: "Wettbewerbsanalyse erstellt",
      full_analysis: "Vollanalyse durchgeführt",
    };
    const label = opLabels[log.operationType] || log.operationType;

    activities.push({
      type: "ai_usage",
      title: label,
      subtitle: log.client?.name || null,
      timestamp: log.createdAt,
      costCents: log.costCents,
    });
  }

  // Recently created clients
  for (const client of recentClients) {
    activities.push({
      type: "client_created",
      title: `Neuer Kunde angelegt: ${client.name}`,
      subtitle: null,
      timestamp: client.createdAt,
    });
  }

  // Recently created campaigns
  for (const campaign of recentCampaigns) {
    activities.push({
      type: "campaign_created",
      title: `Kampagne erstellt: ${campaign.name}`,
      subtitle: campaign.client?.name || null,
      timestamp: campaign.createdAt,
    });
  }

  // Sort by timestamp descending, take limit
  activities.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
  const result = activities.slice(0, limit);

  return NextResponse.json({ activities: result });
}
