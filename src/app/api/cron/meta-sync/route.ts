import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createMetaClient } from "@/lib/meta-api";
import { getMetaCredentials } from "@/lib/meta-credentials";
import { logMetaAction } from "@/lib/meta-audit-log";

export const maxDuration = 120; // 2 minutes

/**
 * Cron endpoint: Meta Performance Sync
 *
 * Iterates all clients with active Meta connections and fetches:
 * 1. List of campaigns (1 API call)
 * 2. List of ad sets (1 API call)
 * 3. List of ads (1 API call)
 * 4. Insights per active ad (1 API call each)
 *
 * This produces ~4-10 Meta Marketing API calls per client per run.
 * Schedule: Every 2 hours via Vercel Cron
 */
export async function GET(req: Request) {
  // Verify cron secret
  const authHeader = req.headers.get("authorization");
  if (!process.env.CRON_SECRET || authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const startTime = Date.now();
  const results: Array<{
    clientId: string;
    clientName: string;
    apiCalls: number;
    campaigns: number;
    adSets: number;
    ads: number;
    insightsSynced: number;
    campaignStatusUpdated: number;
    campaignsImported: number;
    error?: string;
  }> = [];

  try {
    // Find all clients with active Meta connections (OAuth)
    const connections = await prisma.metaConnection.findMany({
      where: {
        status: "active",
        accessToken: { not: null },
        adAccountId: { not: null },
      },
      include: {
        client: {
          select: { id: true, name: true, agencyId: true },
        },
      },
    });

    // Also include legacy clients with manual tokens
    const legacyClients = await prisma.client.findMany({
      where: {
        metaAccessToken: { not: null },
        metaAdAccountId: { not: null },
        metaDeauthorizedAt: null,
        // Exclude clients already in OAuth model
        metaConnection: null,
      },
      select: { id: true, name: true, agencyId: true },
    });

    console.log(`[MetaSync] Starting sync for ${connections.length} OAuth + ${legacyClients.length} legacy clients`);

    // Process OAuth connections
    for (const conn of connections) {
      if (!conn.client) continue;
      const result = await syncClientPerformance(
        conn.client.id,
        conn.client.name,
        conn.client.agencyId,
      );
      results.push(result);

      // Generate performance alerts after successful sync
      if (!result.error) {
        try {
          const { generatePerformanceAlerts } = await import("@/services/performance-alerts");
          await generatePerformanceAlerts(conn.client.id, conn.client.agencyId, conn.client.name);
        } catch (alertError) {
          console.warn(`[MetaSync] Performance alert generation failed for ${conn.client.name}:`, alertError instanceof Error ? alertError.message : "Unknown");
        }
      }
    }

    // Process legacy connections
    for (const client of legacyClients) {
      const result = await syncClientPerformance(
        client.id,
        client.name,
        client.agencyId,
      );
      results.push(result);

      // Generate performance alerts after successful sync
      if (!result.error) {
        try {
          const { generatePerformanceAlerts } = await import("@/services/performance-alerts");
          await generatePerformanceAlerts(client.id, client.agencyId, client.name);
        } catch (alertError) {
          console.warn(`[MetaSync] Performance alert generation failed for ${client.name}:`, alertError instanceof Error ? alertError.message : "Unknown");
        }
      }
    }

    const totalCalls = results.reduce((s, r) => s + r.apiCalls, 0);
    const totalErrors = results.filter(r => r.error).length;

    console.log(`[MetaSync] Completed in ${Date.now() - startTime}ms — ${totalCalls} API calls across ${results.length} clients (${totalErrors} errors)`);

    return NextResponse.json({
      clientsSynced: results.length,
      totalApiCalls: totalCalls,
      totalErrors,
      durationMs: Date.now() - startTime,
      results,
    });
  } catch (error) {
    console.error("[MetaSync] Fatal error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unknown error" },
      { status: 500 }
    );
  }
}

async function syncClientPerformance(
  clientId: string,
  clientName: string,
  agencyId: string,
): Promise<{
  clientId: string;
  clientName: string;
  apiCalls: number;
  campaigns: number;
  adSets: number;
  ads: number;
  insightsSynced: number;
  campaignStatusUpdated: number;
  campaignsImported: number;
  error?: string;
}> {
  let apiCalls = 0;
  let campaignCount = 0;
  let adSetCount = 0;
  let adCount = 0;
  let insightsSynced = 0;
  let campaignStatusUpdated = 0;
  let campaignsImported = 0;

  try {
    const credentials = await getMetaCredentials(clientId);
    if (!credentials) {
      return { clientId, clientName, apiCalls: 0, campaigns: 0, adSets: 0, ads: 0, insightsSynced: 0, campaignStatusUpdated: 0, campaignsImported: 0, error: "No credentials" };
    }

    const { accessToken, adAccountId } = credentials;

    const metaApi = createMetaClient(accessToken, {
      source: "cron_meta_sync",
      clientId,
      agencyId,
    });

    // 1. List ALL campaigns with pagination + sync statuses
    type MetaCampaign = { id: string; name: string; status: string; objective: string; daily_budget?: string; lifetime_budget?: string; created_time: string };
    let allMetaCampaigns: MetaCampaign[] = [];
    let afterCursor: string | undefined;
    do {
      const page = await metaApi.listCampaigns(adAccountId, { limit: 50, after: afterCursor });
      apiCalls++;
      allMetaCampaigns = allMetaCampaigns.concat(page.data as MetaCampaign[]);
      afterCursor = page.paging?.hasNext ? page.paging.after : undefined;
    } while (afterCursor);
    campaignCount = allMetaCampaigns.length;

    // 1a. Sync ALL campaign fields from Meta → internal DB (status, budget, name, objective)
    const statusMap: Record<string, string> = { ACTIVE: "PUBLISHED", PAUSED: "PAUSED" };
    for (const mc of allMetaCampaigns) {
      if (!mc.id) continue;

      const newStatus = statusMap[mc.status];
      const dailyBudgetCents = mc.daily_budget ? parseInt(mc.daily_budget) : undefined;
      const dailyBudgetEur = dailyBudgetCents !== undefined ? dailyBudgetCents / 100 : undefined;

      const updateData: Record<string, unknown> = {};
      if (newStatus) updateData.status = newStatus;
      if (mc.name) updateData.name = mc.name;
      if (mc.objective) updateData.objective = mc.objective;
      if (dailyBudgetEur !== undefined) updateData.budget = dailyBudgetEur * 30;

      if (Object.keys(updateData).length > 0) {
        const updated = await prisma.campaign.updateMany({
          where: { clientId, metaCampaignId: mc.id },
          data: updateData,
        });
        if (updated.count > 0) campaignStatusUpdated += updated.count;
      }
    }

    // 1b. Campaign Discovery: import campaigns from Meta that are NOT in our DB
    const knownMetaIds = await prisma.campaign.findMany({
      where: { clientId, metaCampaignId: { not: null } },
      select: { metaCampaignId: true },
    });
    const knownSet = new Set(knownMetaIds.map(c => c.metaCampaignId));

    for (const mc of allMetaCampaigns) {
      if (knownSet.has(mc.id)) continue; // Already tracked

      const internalStatus = statusMap[mc.status] || "PAUSED";
      const dailyBudget = mc.daily_budget ? parseInt(mc.daily_budget) / 100 : 0;

      try {
        await prisma.campaign.create({
          data: {
            clientId,
            metaCampaignId: mc.id,
            name: mc.name,
            objective: mc.objective || "OUTCOME_TRAFFIC",
            status: internalStatus,
            budget: dailyBudget * 30,
            startDate: mc.created_time ? new Date(mc.created_time) : new Date(),
            publishedAt: mc.status === "ACTIVE" ? new Date() : null,
          },
        });
        campaignsImported++;
        console.log(`[MetaSync] Discovered campaign: ${mc.name} (${mc.id}) → ${internalStatus}`);
      } catch (e) {
        console.warn(`[MetaSync] Failed to import ${mc.id}:`, e instanceof Error ? e.message : e);
      }
    }
    if (campaignsImported > 0) {
      console.log(`[MetaSync] ${clientName}: Imported ${campaignsImported} previously untracked campaigns`);
    }

    // 2. List ad sets + discovery (1 API call)
    const adSetResult = await metaApi.listAdSets(adAccountId, { limit: 50 });
    apiCalls++;
    adSetCount = adSetResult.data.length;

    // 2b. Ad Set Discovery: import ad sets from Meta that are NOT in our DB
    const knownAdSetIds = await prisma.adSet.findMany({
      where: { campaign: { clientId }, metaAdSetId: { not: null } },
      select: { metaAdSetId: true },
    });
    const knownAdSetSet = new Set(knownAdSetIds.map(a => a.metaAdSetId));

    for (const rawAs of adSetResult.data) {
      const metaAdSet = rawAs as { id: string; name: string; status: string; campaign_id: string; daily_budget?: string; targeting?: Record<string, unknown>; created_time: string };
      if (knownAdSetSet.has(metaAdSet.id)) continue;

      // Find parent campaign in DB (must have been imported already)
      const parentCampaign = await prisma.campaign.findFirst({
        where: { clientId, metaCampaignId: metaAdSet.campaign_id },
        select: { id: true },
      });
      if (!parentCampaign) continue;

      try {
        await prisma.adSet.create({
          data: {
            campaignId: parentCampaign.id,
            metaAdSetId: metaAdSet.id,
            name: metaAdSet.name || `Ad Set ${metaAdSet.id.slice(-6)}`,
            targeting: JSON.stringify(metaAdSet.targeting || {}),
          },
        });
        console.log(`[MetaSync] Discovered ad set: ${metaAdSet.name} (${metaAdSet.id})`);
      } catch (e) {
        console.warn(`[MetaSync] Failed to import ad set ${metaAdSet.id}:`, e instanceof Error ? e.message : e);
      }
    }

    // 3. List ads (1 API call — for counting)
    const adResult = await metaApi.listAds(adAccountId, { limit: 50 });
    apiCalls++;
    adCount = adResult.data.length;

    // 4. Account-level insights fetch (1 API call — replaces per-ad fetching)
    const fields = [
      "ad_id", "ad_name", "impressions", "clicks", "spend", "ctr", "cpc", "cpm",
      "actions", "action_values",
      "reach", "frequency",
      "outbound_clicks",
      "quality_ranking", "engagement_rate_ranking", "conversion_rate_ranking",
    ].join(",");
    const since = new Date(Date.now() - 7 * 86400000).toISOString().split("T")[0];
    const until = new Date().toISOString().split("T")[0];
    const dateRangeStr = `${since}_${until}`;

    const insightsUrl = `https://graph.facebook.com/v25.0/${adAccountId}/insights?fields=${fields}&time_range={"since":"${since}","until":"${until}"}&level=ad&limit=500`;
    const insightsResponse = await fetch(insightsUrl, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    apiCalls++;
    const insightsData = await insightsResponse.json();

    if (insightsData.error) {
      console.warn(`[MetaSync] Insights API error for ${clientName}: ${insightsData.error.message}`);
    }

    const insights = insightsData.data || [];

    if (insights.length > 0) {
      // Build metaAdId → GeneratedCreative.id map
      const metaAdMap = new Map<string, string>();

      // Primary: GeneratedCreative with metaAdId
      const genCreatives = await prisma.generatedCreative.findMany({
        where: {
          OR: [{ batch: { clientId } }, { clientId }],
          metaAdId: { not: null },
        },
        select: { id: true, metaAdId: true },
      });
      for (const gc of genCreatives) {
        if (gc.metaAdId) metaAdMap.set(gc.metaAdId, gc.id);
      }

      // Fallback: Campaign Creative → GeneratedCreative by headline match
      if (metaAdMap.size === 0) {
        const campaignCreatives = await prisma.creative.findMany({
          where: { adSet: { campaign: { clientId } }, metaAdId: { not: null } },
          select: { metaAdId: true, headline: true },
        });
        const allGenCreatives = await prisma.generatedCreative.findMany({
          where: { OR: [{ batch: { clientId } }, { clientId }] },
          select: { id: true, headline: true },
        });
        for (const cc of campaignCreatives) {
          if (!cc.metaAdId) continue;
          const match = allGenCreatives.find((gc) => gc.headline === cc.headline);
          if (match) metaAdMap.set(cc.metaAdId, match.id);
        }
      }

      // Parse and store insights (including external ads via proxy creatives)
      for (const insight of insights) {
        const metaAdId = insight.ad_id as string;
        let matchedCreativeId = metaAdMap.get(metaAdId);

        // Create proxy GeneratedCreative for external/unmatched ads
        if (!matchedCreativeId) {
          const adName = (insight.ad_name as string) || `External Ad ${metaAdId.slice(-6)}`;
          try {
            const proxy = await prisma.generatedCreative.create({
              data: {
                clientId,
                source: "meta_external",
                headline: adName,
                primaryText: "",
                format: "External",
                platform: "META",
                mediaType: "image",
                metaAdId,
                status: "PUBLISHED",
                lifecycleStatus: "live",
                uploadStatus: "published",
              },
            });
            matchedCreativeId = proxy.id;
            metaAdMap.set(metaAdId, proxy.id);
            console.log(`[MetaSync] Created proxy creative for external ad: ${adName} (${metaAdId})`);
          } catch (proxyErr) {
            console.warn(`[MetaSync] Proxy creation failed for ad ${metaAdId}:`, proxyErr instanceof Error ? proxyErr.message : proxyErr);
            continue;
          }
        }

        const impressions = parseInt(insight.impressions || "0");
        const clicks = parseInt(insight.clicks || "0");
        const spend = parseFloat(insight.spend || "0");
        const ctr = parseFloat(insight.ctr || "0") / 100;
        const cpc = parseFloat(insight.cpc || "0");
        const cpm = parseFloat(insight.cpm || "0");
        const reach = parseInt(insight.reach || "0");
        const frequency = parseFloat(insight.frequency || "0");

        let conversions = 0;
        let revenue = 0;
        if (insight.actions) {
          for (const action of insight.actions) {
            if (action.action_type === "offsite_conversion" || action.action_type === "purchase") {
              conversions += parseInt(action.value || "0");
            }
          }
        }
        if (insight.action_values) {
          for (const av of insight.action_values) {
            if (av.action_type === "offsite_conversion" || av.action_type === "purchase") {
              revenue += parseFloat(av.value || "0");
            }
          }
        }

        const roas = spend > 0 ? revenue / spend : 0;
        const qualityRanking = insight.quality_ranking || null;
        const engagementRanking = insight.engagement_rate_ranking || null;
        const conversionRanking = insight.conversion_rate_ranking || null;

        const perfData = {
          impressions, clicks, spend, ctr, cpc, cpm, roas,
          conversions, thumbStopRate: 0, revenue, reach, frequency,
          qualityRanking, engagementRanking, conversionRanking,
        };

        try {
          await prisma.adPerformance.upsert({
            where: { id: `${matchedCreativeId}_${dateRangeStr}` },
            update: perfData,
            create: {
              // Ohne feste id findet der nächste Lauf die Zeile nicht und legt sie erneut an
              id: `${matchedCreativeId}_${dateRangeStr}`,
              ...perfData,
              creativeId: matchedCreativeId,
              clientId,
              metaAdId,
              dateRange: dateRangeStr,
            },
          });
          insightsSynced++;
        } catch (upsertError) {
          console.warn(`[MetaSync] Upsert failed for ad ${metaAdId} in ${clientName}:`, upsertError instanceof Error ? upsertError.message : "Unknown");
        }
      }
    }

    // Audit log
    logMetaAction({
      action: "CRON_PERFORMANCE_SYNC",
      source: "SYSTEM_CRON",
      clientId,
      agencyId,
      details: { apiCalls, campaigns: campaignCount, adSets: adSetCount, ads: adCount, insightsSynced, campaignStatusUpdated },
      success: true,
    });

    return { clientId, clientName, apiCalls, campaigns: campaignCount, adSets: adSetCount, ads: adCount, insightsSynced, campaignStatusUpdated, campaignsImported };
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : "Unknown error";
    console.error(`[MetaSync] Failed for client ${clientName}:`, errMsg);

    logMetaAction({
      action: "CRON_PERFORMANCE_SYNC",
      source: "SYSTEM_CRON",
      clientId,
      agencyId,
      success: false,
      errorMessage: errMsg,
    });

    return { clientId, clientName, apiCalls, campaigns: campaignCount, adSets: adSetCount, ads: adCount, insightsSynced, campaignStatusUpdated, campaignsImported: 0, error: errMsg };
  }
}
