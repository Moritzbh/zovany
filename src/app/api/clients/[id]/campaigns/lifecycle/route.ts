import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import type { ExtendedSession } from "@/types";

interface CampaignLifecycleItem {
  id: string;
  name: string;
  status: string;
  objective: string;
  metaCampaignId: string | null;
  funnelStage: string | null;
  phase: "learning" | "optimizing" | "scaling";
  daysSinceLaunch: number;
  monthlyBudget: number;
  dailyBudget: number;
  bidStrategy: string | null;
  spend7d: number;
  roas7d: number;
  cpa7d: number;
  conversions7d: number;
  impressions7d: number;
  adSets: {
    id: string;
    name: string;
    metaAdSetId: string | null;
    adCount: number;
  }[];
  lastIntelligence: {
    reasoning: string;
    objective: string;
    targeting: Record<string, unknown>;
    campaignType: string;
    bidStrategy: string;
    createdAt: string;
  } | null;
  recentActions: {
    id: string;
    actionType: string;
    reasoning: string;
    status: string;
    riskLevel: string;
    createdAt: string;
  }[];
  createdAt: string;
}

function determinePhase(daysSinceLaunch: number): "learning" | "optimizing" | "scaling" {
  if (daysSinceLaunch <= 7) return "learning";
  if (daysSinceLaunch <= 21) return "optimizing";
  return "scaling";
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const agencyId = (session as ExtendedSession).user.agencyId;
  const { id: clientId } = await params;

  // Verify client belongs to agency
  const client = await prisma.client.findFirst({
    where: { id: clientId, agencyId },
    select: { id: true },
  });

  if (!client) {
    return NextResponse.json({ error: "Kunde nicht gefunden" }, { status: 404 });
  }

  // Fetch all campaigns with ad sets and creative counts
  const campaigns = await prisma.campaign.findMany({
    where: { clientId },
    include: {
      adSets: {
        include: {
          creatives: {
            select: {
              id: true,
              headline: true,
              primaryText: true,
              imageUrl: true,
              callToAction: true,
              status: true,
              metaAdId: true,
            },
          },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  if (campaigns.length === 0) {
    return NextResponse.json([]);
  }

  // Fetch ad performance for last 7 days (by clientId as reasonable approximation)
  const sevenDaysAgo = new Date();
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

  const recentPerformance = await prisma.adPerformance.findMany({
    where: {
      clientId,
      importedAt: { gte: sevenDaysAgo },
    },
    select: {
      creativeId: true,
      spend: true,
      impressions: true,
      conversions: true,
      roas: true,
    },
  });

  // Build a map: creativeId -> aggregated performance
  const perfByCreativeId = new Map<string, { spend: number; impressions: number; conversions: number; roasSum: number; count: number }>();
  for (const perf of recentPerformance) {
    const existing = perfByCreativeId.get(perf.creativeId);
    if (existing) {
      existing.spend += perf.spend;
      existing.impressions += perf.impressions;
      existing.conversions += perf.conversions;
      existing.roasSum += perf.roas;
      existing.count += 1;
    } else {
      perfByCreativeId.set(perf.creativeId, {
        spend: perf.spend,
        impressions: perf.impressions,
        conversions: perf.conversions,
        roasSum: perf.roas,
        count: 1,
      });
    }
  }

  // Map creative IDs to campaign IDs through adSets
  const creativeToCampaign = new Map<string, string>();
  for (const campaign of campaigns) {
    for (const adSet of campaign.adSets) {
      for (const creative of adSet.creatives) {
        creativeToCampaign.set(creative.id, campaign.id);
      }
    }
  }

  // Aggregate performance per campaign
  const perfByCampaignId = new Map<string, { spend: number; impressions: number; conversions: number; roasSum: number; count: number }>();
  for (const [creativeId, perf] of perfByCreativeId) {
    const campaignId = creativeToCampaign.get(creativeId);
    if (!campaignId) continue;
    const existing = perfByCampaignId.get(campaignId);
    if (existing) {
      existing.spend += perf.spend;
      existing.impressions += perf.impressions;
      existing.conversions += perf.conversions;
      existing.roasSum += perf.roasSum;
      existing.count += perf.count;
    } else {
      perfByCampaignId.set(campaignId, { ...perf });
    }
  }

  // Fetch brain actions for all campaigns (by targetId matching campaign id or metaCampaignId)
  const campaignIds = campaigns.map((c) => c.id);
  const metaCampaignIds = campaigns
    .map((c) => c.metaCampaignId)
    .filter((id): id is string => id !== null);

  const allTargetIds = [...campaignIds, ...metaCampaignIds];

  const brainActions = await prisma.brainAction.findMany({
    where: {
      clientId,
      targetId: { in: allTargetIds },
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      actionType: true,
      reasoning: true,
      status: true,
      riskLevel: true,
      targetId: true,
      createdAt: true,
    },
  });

  // Group brain actions by campaign
  const actionsByCampaignId = new Map<string, typeof brainActions>();
  for (const action of brainActions) {
    if (!action.targetId) continue;
    // Check if targetId matches a campaign id directly
    let campaignId = campaignIds.includes(action.targetId) ? action.targetId : null;
    // Or matches a metaCampaignId
    if (!campaignId) {
      const matchingCampaign = campaigns.find((c) => c.metaCampaignId === action.targetId);
      if (matchingCampaign) campaignId = matchingCampaign.id;
    }
    if (!campaignId) continue;

    const existing = actionsByCampaignId.get(campaignId) ?? [];
    existing.push(action);
    actionsByCampaignId.set(campaignId, existing);
  }

  // Fetch latest CampaignSettingsTemplate per campaign (as intelligence source)
  let settingsMap = new Map<string, {
    reasoning: string;
    objective: string;
    targeting: string;
    campaignType: string | null;
    bidStrategy: string;
    createdAt: Date;
  }>();

  try {
    const campaignSettings = await prisma.campaignSettingsTemplate.findMany({
      where: { clientId },
      orderBy: { createdAt: "desc" },
      select: {
        clientId: true,
        funnelStage: true,
        reasoning: true,
        objective: true,
        targeting: true,
        campaignType: true,
        bidStrategy: true,
        createdAt: true,
      },
    });

    // Map settings to campaigns by matching funnelStage
    for (const setting of campaignSettings) {
      for (const campaign of campaigns) {
        if (
          campaign.funnelStage === setting.funnelStage &&
          !settingsMap.has(campaign.id)
        ) {
          settingsMap.set(campaign.id, {
            reasoning: setting.reasoning,
            objective: setting.objective,
            targeting: setting.targeting,
            campaignType: setting.campaignType,
            bidStrategy: setting.bidStrategy,
            createdAt: setting.createdAt,
          });
        }
      }
    }
  } catch {
    // CampaignSettingsTemplate table might not exist - gracefully handle
    settingsMap = new Map();
  }

  // Build response
  const now = new Date();
  const result: CampaignLifecycleItem[] = campaigns.map((campaign) => {
    const daysSinceLaunch = Math.floor(
      (now.getTime() - new Date(campaign.createdAt).getTime()) / (1000 * 60 * 60 * 24)
    );

    const perf = perfByCampaignId.get(campaign.id);
    const spend7d = perf?.spend ?? 0;
    const conversions7d = perf?.conversions ?? 0;
    const impressions7d = perf?.impressions ?? 0;
    const roas7d = perf && perf.count > 0 ? perf.roasSum / perf.count : 0;
    const cpa7d = conversions7d > 0 ? spend7d / conversions7d : 0;

    const adSets = campaign.adSets.map((adSet) => ({
      id: adSet.id,
      name: adSet.name,
      metaAdSetId: adSet.metaAdSetId,
      adCount: adSet.creatives.length,
      creatives: adSet.creatives.map((c) => ({
        id: c.id,
        headline: c.headline,
        primaryText: c.primaryText,
        imageUrl: c.imageUrl,
        callToAction: c.callToAction,
        status: c.status,
        metaAdId: c.metaAdId,
      })),
    }));

    const actions = (actionsByCampaignId.get(campaign.id) ?? []).slice(0, 10);
    const recentActions = actions.map((a) => ({
      id: a.id,
      actionType: a.actionType,
      reasoning: a.reasoning,
      status: a.status,
      riskLevel: a.riskLevel,
      createdAt: a.createdAt.toISOString(),
    }));

    const settings = settingsMap.get(campaign.id);
    let lastIntelligence: CampaignLifecycleItem["lastIntelligence"] = null;
    if (settings) {
      let targeting: Record<string, unknown> = {};
      try {
        targeting = JSON.parse(settings.targeting);
      } catch {
        targeting = {};
      }
      lastIntelligence = {
        reasoning: settings.reasoning,
        objective: settings.objective,
        targeting,
        campaignType: settings.campaignType ?? "",
        bidStrategy: settings.bidStrategy,
        createdAt: settings.createdAt.toISOString(),
      };
    }

    return {
      id: campaign.id,
      name: campaign.name,
      status: campaign.status,
      objective: campaign.objective,
      metaCampaignId: campaign.metaCampaignId,
      funnelStage: campaign.funnelStage,
      phase: determinePhase(daysSinceLaunch),
      daysSinceLaunch,
      monthlyBudget: campaign.budget,
      dailyBudget: Math.round((campaign.budget / 30) * 100) / 100,
      bidStrategy: campaign.bidStrategy,
      spend7d: Math.round(spend7d * 100) / 100,
      roas7d: Math.round(roas7d * 100) / 100,
      cpa7d: Math.round(cpa7d * 100) / 100,
      conversions7d,
      impressions7d,
      adSets,
      lastIntelligence,
      recentActions,
      createdAt: campaign.createdAt.toISOString(),
    };
  });

  // Sort: DEPLOYED (needs activation) first, then PUBLISHED (active), then rest by createdAt DESC
  result.sort((a, b) => {
    const priority: Record<string, number> = { DEPLOYED: 0, PUBLISHED: 1, PAUSED: 2, PLANNED: 3, DRAFT: 4 };
    const aPriority = priority[a.status] ?? 5;
    const bPriority = priority[b.status] ?? 5;
    if (aPriority !== bPriority) return aPriority - bPriority;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });

  return NextResponse.json(result);
}
