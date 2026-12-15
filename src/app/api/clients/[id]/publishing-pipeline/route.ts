import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import type { ExtendedSession } from "@/types";

const CREATIVE_SELECT = {
  id: true,
  headline: true,
  platform: true,
  format: true,
  imageUrl: true,
  scheduledDate: true,
  approvalStatus: true,
  uploadStatus: true,
  lifecycleStatus: true,
} as const;

type RawCreative = {
  id: string;
  headline: string | null;
  platform: string | null;
  format: string | null;
  imageUrl: string | null;
  scheduledDate: Date | null;
  approvalStatus: string | null;
  uploadStatus: string | null;
  lifecycleStatus: string | null;
};

function serializeCreative(c: RawCreative) {
  return {
    ...c,
    scheduledDate: c.scheduledDate?.toISOString() ?? null,
  };
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = (await auth()) as ExtendedSession | null;
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const { id: clientId } = await params;
  const { searchParams } = new URL(req.url);
  const month = parseInt(searchParams.get("month") ?? "");
  const year = parseInt(searchParams.get("year") ?? "");

  if (isNaN(month) || isNaN(year) || month < 1 || month > 12) {
    return NextResponse.json(
      { error: "Ungültige Monats-/Jahresangabe" },
      { status: 400 }
    );
  }

  // Verify client belongs to user's agency
  const client = await prisma.client.findFirst({
    where: {
      id: clientId,
      agencyId: session.user.agencyId,
    },
    select: { id: true },
  });

  if (!client) {
    return NextResponse.json(
      { error: "Kunde nicht gefunden" },
      { status: 404 }
    );
  }

  // Date range for the month
  const startDate = new Date(year, month - 1, 1);
  const endDate = new Date(year, month, 1);

  const creatives = await prisma.generatedCreative.findMany({
    where: {
      OR: [
        { batch: { clientId } },
        { clientId, batchId: null },
      ],
      scheduledDate: {
        gte: startDate,
        lt: endDate,
      },
    },
    select: CREATIVE_SELECT,
    orderBy: {
      scheduledDate: "asc",
    },
  });

  // Group creatives into 3 pipeline stages
  const planned: RawCreative[] = [];
  const pendingClient: RawCreative[] = [];
  const approved: RawCreative[] = []; // Includes "ready for upload" — same thing
  const overdue: RawCreative[] = [];

  for (const c of creatives) {
    // Overdue: approval is overdue or changes were requested
    if (
      c.approvalStatus === "overdue" ||
      c.approvalStatus === "changes_requested"
    ) {
      overdue.push(c);
    }
    // Approved (includes ready for upload — no distinction needed)
    else if (c.approvalStatus === "approved") {
      approved.push(c);
    }
    // Pending client approval
    else if (c.approvalStatus === "pending_client") {
      pendingClient.push(c);
    }
    // Planned: has scheduled date but approval not yet requested
    else if (c.approvalStatus === "not_requested") {
      planned.push(c);
    }
    // Fallback: anything else goes to planned
    else {
      planned.push(c);
    }
  }

  // ── Campaign data: deployed (paused on Meta) + active (live) ──
  const campaigns = await prisma.campaign.findMany({
    where: {
      clientId,
      status: { in: ["DEPLOYED", "PUBLISHED"] },
      metaCampaignId: { not: null },
    },
    select: {
      id: true,
      name: true,
      status: true,
      metaCampaignId: true,
      objective: true,
      budget: true,
      funnelStage: true,
      createdAt: true,
      adSets: {
        select: {
          id: true,
          _count: { select: { creatives: true } },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  const deployedCampaigns = campaigns
    .filter((c) => c.status === "DEPLOYED")
    .map((c) => ({
      id: c.id,
      name: c.name,
      status: c.status,
      metaCampaignId: c.metaCampaignId,
      objective: c.objective,
      budget: c.budget,
      funnelStage: c.funnelStage,
      adSetCount: c.adSets.length,
      adCount: c.adSets.reduce((sum, as) => sum + as._count.creatives, 0),
      createdAt: c.createdAt.toISOString(),
    }));

  const activeCampaigns = campaigns
    .filter((c) => c.status === "PUBLISHED")
    .map((c) => ({
      id: c.id,
      name: c.name,
      status: c.status,
      metaCampaignId: c.metaCampaignId,
      objective: c.objective,
      budget: c.budget,
      funnelStage: c.funnelStage,
      adSetCount: c.adSets.length,
      adCount: c.adSets.reduce((sum, as) => sum + as._count.creatives, 0),
      createdAt: c.createdAt.toISOString(),
    }));

  return NextResponse.json({
    stages: {
      planned: {
        count: planned.length,
        creatives: planned.map(serializeCreative),
      },
      pending_client: {
        count: pendingClient.length,
        creatives: pendingClient.map(serializeCreative),
      },
      approved: {
        count: approved.length,
        creatives: approved.map(serializeCreative),
      },
    },
    campaigns: {
      deployed: {
        count: deployedCampaigns.length,
        campaigns: deployedCampaigns,
      },
      active: {
        count: activeCampaigns.length,
        campaigns: activeCampaigns,
      },
    },
    overdue: {
      count: overdue.length,
      creatives: overdue.map(serializeCreative),
    },
    totalScheduled: creatives.length,
  });
}
