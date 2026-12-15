import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getMetaCredentials } from "@/lib/meta-credentials";

/**
 * POST /api/performance/meta-sync
 * Sync ad performance data from Meta Marketing API.
 *
 * Body: { clientId, dateRange?: { since: "YYYY-MM-DD", until: "YYYY-MM-DD" } }
 */
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;

  try {
    const body = await req.json();
    const { clientId, dateRange } = body;

    if (!clientId) {
      return NextResponse.json(
        { error: "clientId ist erforderlich" },
        { status: 400 }
      );
    }

    // Verify client belongs to agency
    const client = await prisma.client.findFirst({
      where: { id: clientId, agencyId },
      select: { id: true },
    });

    if (!client) {
      return NextResponse.json(
        { error: "Client nicht gefunden oder keine Berechtigung" },
        { status: 404 }
      );
    }

    // Get Meta credentials (checks MetaConnection first, then legacy fields)
    const credentials = await getMetaCredentials(clientId);

    if (!credentials) {
      return NextResponse.json(
        {
          error:
            "Meta-Verbindung fehlt. Bitte verbinde den Kunden über 'Mit Meta verbinden'.",
        },
        { status: 400 }
      );
    }

    const { accessToken, adAccountId } = credentials;

    // Build date range (default: last 30 days)
    const until = dateRange?.until || new Date().toISOString().split("T")[0];
    const since =
      dateRange?.since ||
      new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
        .toISOString()
        .split("T")[0];

    // Fetch ad insights from Meta Marketing API (extended metrics for A-Level Media Buyer)
    // Only universally valid fields — no video/landing_page fields (cause 400 on image ads)
    const fields = [
      "ad_id", "ad_name", "impressions", "clicks", "spend", "ctr", "cpc", "cpm",
      "actions", "action_values", "cost_per_action_type",
      "reach", "frequency",
      "outbound_clicks",
      "quality_ranking", "engagement_rate_ranking", "conversion_rate_ranking",
    ].join(",");
    const metaUrl = `https://graph.facebook.com/v25.0/${adAccountId}/insights?fields=${fields}&time_range={"since":"${since}","until":"${until}"}&level=ad&limit=500`;

    const metaResponse = await fetch(metaUrl, {
      headers: { "Authorization": `Bearer ${accessToken}` },
    });
    const metaData = await metaResponse.json();

    if (metaData.error) {
      return NextResponse.json(
        {
          error: `Meta API Fehler: ${metaData.error.message}`,
        },
        { status: 502 }
      );
    }

    const insights = metaData.data || [];

    // Build a map of metaAdId -> GeneratedCreative.id
    // AdPerformance.creativeId FK points to GeneratedCreative, so we must use those IDs
    const metaAdMap = new Map<string, string>();

    // Primary: GeneratedCreative with metaAdId (set during deployment via execution-queue)
    const genCreatives = await prisma.generatedCreative.findMany({
      where: {
        OR: [{ batch: { clientId } }, { clientId }],
        metaAdId: { not: null },
      },
      select: { id: true, metaAdId: true, headline: true },
    });
    for (const gc of genCreatives) {
      if (gc.metaAdId) metaAdMap.set(gc.metaAdId, gc.id);
    }

    // Fallback: Campaign Creatives with metaAdId — try to match back to GeneratedCreative
    // This covers cases where GeneratedCreative.metaAdId wasn't set (before the fix)
    if (metaAdMap.size === 0) {
      const campaignCreatives = await prisma.creative.findMany({
        where: {
          adSet: { campaign: { clientId } },
          metaAdId: { not: null },
        },
        select: { id: true, metaAdId: true, headline: true },
      });

      const allGenCreatives = await prisma.generatedCreative.findMany({
        where: {
          OR: [{ batch: { clientId } }, { clientId }],
          status: { in: ["APPROVED", "GENERATED"] },
        },
        select: { id: true, headline: true },
      });

      // Match Campaign Creative → GeneratedCreative by headline
      for (const cc of campaignCreatives) {
        if (!cc.metaAdId) continue;
        const matchingGen = allGenCreatives.find(
          (gc) => gc.headline === cc.headline
        );
        if (matchingGen) {
          metaAdMap.set(cc.metaAdId, matchingGen.id);
        }
      }
    }

    let imported = 0;
    let skipped = 0;
    const dateRangeStr = `${since}_${until}`;

    for (const insight of insights) {
      const metaAdId = insight.ad_id;

      // Try to find matching creative (via Campaign Creative's metaAdId)
      // For GeneratedCreatives without metaAdId, we skip (they need manual mapping)
      const matchedCreativeId = metaAdMap.get(metaAdId);

      if (!matchedCreativeId) {
        skipped++;
        continue;
      }

      // Calculate core metrics
      const impressions = parseInt(insight.impressions || "0");
      const clicks = parseInt(insight.clicks || "0");
      const spend = parseFloat(insight.spend || "0");
      const ctr = parseFloat(insight.ctr || "0") / 100; // Meta returns as percentage
      const cpc = parseFloat(insight.cpc || "0");
      const cpm = parseFloat(insight.cpm || "0");

      // Extended metrics
      const reach = parseInt(insight.reach || "0");
      const frequency = parseFloat(insight.frequency || "0");
      const video3sViews = parseInt(insight.video_3s_views || "0");
      const videoThruplay = insight.video_thruplay_watched_actions?.[0]?.value
        ? parseInt(insight.video_thruplay_watched_actions[0].value)
        : 0;
      const outboundClicks = insight.outbound_clicks?.[0]?.value
        ? parseInt(insight.outbound_clicks[0].value)
        : 0;
      const landingPageViews = insight.landing_page_views?.[0]?.value
        ? parseInt(insight.landing_page_views[0].value)
        : 0;

      // Quality rankings
      const qualityRanking = insight.quality_ranking || null;
      const engagementRanking = insight.engagement_rate_ranking || null;
      const conversionRanking = insight.conversion_rate_ranking || null;

      // Extract conversions + revenue from actions/action_values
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

      // Calculate derived metrics
      const roas = spend > 0 ? revenue / spend : 0;
      const thumbStopRate = impressions > 0 ? video3sViews / impressions : 0; // Hook Rate
      const holdRate = impressions > 0 ? videoThruplay / impressions : 0;

      const perfData = {
        impressions,
        clicks,
        spend,
        ctr,
        cpc,
        cpm,
        roas,
        conversions,
        thumbStopRate,
        holdRate,
        reach,
        frequency,
        video3sViews,
        videoThruplay,
        landingPageViews,
        outboundClicks,
        revenue,
        qualityRanking,
        engagementRanking,
        conversionRanking,
      };

      // Upsert: update if same creative + dateRange exists, otherwise create
      await prisma.adPerformance.upsert({
        where: {
          id: `${matchedCreativeId}_${dateRangeStr}`,
        },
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

      imported++;
    }

    return NextResponse.json({
      success: true,
      imported,
      skipped,
      totalFromMeta: insights.length,
      dateRange: { since, until },
    });
  } catch {
    // Error during Meta sync — details returned in response
    return NextResponse.json(
      { error: "Fehler beim Synchronisieren der Meta-Daten" },
      { status: 500 }
    );
  }
}
