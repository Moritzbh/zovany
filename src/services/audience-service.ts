/**
 * Audience Service — Retargeting & Custom Audience Management
 *
 * Das Client Brain entscheidet wann Retargeting sinnvoll ist.
 * Dieser Service erstellt und verwaltet Custom/Lookalike Audiences auf Meta.
 *
 * Entscheidungslogik (wann welche Audience):
 *
 * 1. WEBSITE_ALL (alle Besucher der letzten 30 Tage)
 *    → Wenn Pixel aktiv + genug Traffic (>500 Landing Page Views in 14d)
 *    → Basis für Retargeting und Lookalikes
 *
 * 2. WEBSITE_URL (spezifische Seiten-Besucher)
 *    → Wenn Funnel-URLs konfiguriert (BOFU-Seite besucht aber nicht konvertiert)
 *    → Hot Leads retargeten
 *
 * 3. WEBSITE_TOP25 (Top 25% nach Zeit auf der Seite)
 *    → Wenn Website-Audience groß genug (>1000)
 *    → Qualitativ hochwertigste Besucher
 *
 * 4. ENGAGEMENT (Page/Ad/Video/Instagram Interaktion)
 *    → Wenn Ads laufen + gute Engagement-Rate
 *    → Video-Viewer sind besonders wertvoll für Retargeting
 *
 * 5. LOOKALIKE (ähnliche Personen wie Custom Audience)
 *    → Wenn Custom Audience groß genug (>1000)
 *    → Beste Scaling-Option für Prospecting
 */

import { prisma } from "@/lib/prisma";
import { createMetaClient } from "@/lib/meta-api";
import { getMetaCredentials } from "@/lib/meta-credentials";
import { logMetaAction } from "@/lib/meta-audit-log";
import { isMetaWriteAllowed } from "@/lib/meta-safety";

// ── Types ──

export interface AudienceRecommendation {
  audienceType: string;
  funnelStage: string;
  name: string;
  reasoning: string;
  priority: "HIGH" | "MEDIUM" | "LOW";
  config: {
    retentionDays: number;
    rule?: "all_visitors" | "url_contains" | "time_spent_top_25";
    urlKeywords?: string[];
    engagementType?: "page_engaged" | "video_viewed" | "ad_engaged" | "ig_business_profile";
    lookalikeRatio?: number;
    sourceAudienceType?: string;
  };
}

export interface AudienceEvaluationResult {
  clientId: string;
  hasPixel: boolean;
  hasEnoughTraffic: boolean;
  recommendations: AudienceRecommendation[];
  existingAudiences: number;
  summary: string;
}

// ── Evaluate: Should we create audiences for this client? ──

/**
 * Analyzes client performance data and determines which retargeting
 * audiences should be created. Called by the Brain Orchestrator.
 */
export async function evaluateRetargetingOpportunity(
  clientId: string,
): Promise<AudienceEvaluationResult> {
  const result: AudienceEvaluationResult = {
    clientId,
    hasPixel: false,
    hasEnoughTraffic: false,
    recommendations: [],
    existingAudiences: 0,
    summary: "",
  };

  // Load client data
  const client = await prisma.client.findUniqueOrThrow({
    where: { id: clientId },
    select: {
      name: true,
      metaPixelId: true,
      metaPageId: true,
      businessType: true,
      funnelUrlTofu: true,
      funnelUrlMofu: true,
      funnelUrlBofu: true,
      geoTargeting: true,
      geoTargetingScope: true,
    },
  });

  // Check pixel
  result.hasPixel = !!client.metaPixelId;

  // Load existing audiences
  const existingAudiences = await prisma.metaAudience.findMany({
    where: { clientId, status: { not: "error" } },
    select: { audienceType: true, funnelStage: true, status: true, approximateSize: true },
  });
  result.existingAudiences = existingAudiences.length;
  const existingTypes = new Set(existingAudiences.map((a) => `${a.audienceType}:${a.funnelStage}`));

  // Load 14-day performance data
  const recentPerf = await prisma.adPerformance.findMany({
    where: {
      clientId,
      importedAt: { gte: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000) },
    },
    select: {
      impressions: true,
      clicks: true,
      spend: true,
      conversions: true,
      landingPageViews: true,
      video3sViews: true,
      videoThruplay: true,
      reach: true,
      frequency: true,
    },
  });

  const totalLpv = recentPerf.reduce((s, p) => s + (p.landingPageViews ?? 0), 0);
  const totalImpressions = recentPerf.reduce((s, p) => s + p.impressions, 0);
  const totalClicks = recentPerf.reduce((s, p) => s + p.clicks, 0);
  const totalConversions = recentPerf.reduce((s, p) => s + p.conversions, 0);
  const totalVideoViews = recentPerf.reduce((s, p) => s + (p.videoThruplay ?? 0), 0);
  const totalSpend = recentPerf.reduce((s, p) => s + p.spend, 0);
  const avgFrequency = recentPerf.length > 0
    ? recentPerf.reduce((s, p) => s + (p.frequency ?? 0), 0) / recentPerf.length
    : 0;

  result.hasEnoughTraffic = totalLpv >= 500 || totalClicks >= 1000;

  // ── Recommendation Engine ──

  // 1. Website All Visitors (Basis-Audience)
  if (client.metaPixelId && totalLpv >= 500 && !existingTypes.has("website_all:MOFU_RETARGET")) {
    result.recommendations.push({
      audienceType: "website_all",
      funnelStage: "MOFU_RETARGET",
      name: `${client.name} — Website Besucher (30 Tage)`,
      reasoning: `${totalLpv} Landing Page Views in 14 Tagen — genug Traffic für Website Retargeting. Basis-Audience für MOFU-Retargeting.`,
      priority: "HIGH",
      config: { retentionDays: 30, rule: "all_visitors" },
    });
  }

  // 2. BOFU URL Retargeting (Produkt-/Kontaktseiten-Besucher)
  if (client.metaPixelId && client.funnelUrlBofu && totalLpv >= 300 && !existingTypes.has("website_url:BOFU_RETARGET")) {
    const bofuKeywords = extractUrlKeywords(client.funnelUrlBofu);
    if (bofuKeywords.length > 0) {
      result.recommendations.push({
        audienceType: "website_url",
        funnelStage: "BOFU_RETARGET",
        name: `${client.name} — BOFU Besucher (14 Tage)`,
        reasoning: `BOFU-URL konfiguriert (${client.funnelUrlBofu}). Besucher dieser Seite haben Kaufintention, aber nicht konvertiert — Hot Leads.`,
        priority: "HIGH",
        config: { retentionDays: 14, rule: "url_contains", urlKeywords: bofuKeywords },
      });
    }
  }

  // 3. Top 25% Time-on-Site (qualitativ hochwertig)
  if (client.metaPixelId && totalLpv >= 1000 && !existingTypes.has("website_top25:MOFU_RETARGET")) {
    result.recommendations.push({
      audienceType: "website_top25",
      funnelStage: "MOFU_RETARGET",
      name: `${client.name} — Top 25% Besucher (60 Tage)`,
      reasoning: `${totalLpv}+ LPV → genug Daten für Top-25%-Audience. Diese Besucher haben am längsten interagiert — höchste Qualität.`,
      priority: "MEDIUM",
      config: { retentionDays: 60, rule: "time_spent_top_25" },
    });
  }

  // 4. Video Viewer Retargeting
  if (totalVideoViews >= 500 && client.metaPageId && !existingTypes.has("engagement_video:MOFU_RETARGET")) {
    result.recommendations.push({
      audienceType: "engagement_video",
      funnelStage: "MOFU_RETARGET",
      name: `${client.name} — Video Viewer (60 Tage)`,
      reasoning: `${totalVideoViews} Video ThruPlays in 14 Tagen. Video-Viewer haben hohes Interesse gezeigt — ideale MOFU-Retargeting-Audience.`,
      priority: "MEDIUM",
      config: { retentionDays: 60, engagementType: "video_viewed" },
    });
  }

  // 5. Page/Ad Engagement
  if (totalImpressions >= 10000 && client.metaPageId && !existingTypes.has("engagement_page:TOFU_RETARGET")) {
    result.recommendations.push({
      audienceType: "engagement_page",
      funnelStage: "TOFU_RETARGET",
      name: `${client.name} — Page Engagement (90 Tage)`,
      reasoning: `${totalImpressions} Impressions in 14 Tagen. Page-Engagers haben Interesse gezeigt — warm genug für TOFU-Retargeting.`,
      priority: "LOW",
      config: { retentionDays: 90, engagementType: "page_engaged" },
    });
  }

  // 6. Instagram Engagement (if page connected)
  if (totalImpressions >= 5000 && client.metaPageId && !existingTypes.has("engagement_ig:TOFU_RETARGET")) {
    result.recommendations.push({
      audienceType: "engagement_ig",
      funnelStage: "TOFU_RETARGET",
      name: `${client.name} — Instagram Engagers (90 Tage)`,
      reasoning: `Ads laufen + Meta Page verbunden. Instagram-Engagers als TOFU-Retargeting-Basis nutzen.`,
      priority: "LOW",
      config: { retentionDays: 90, engagementType: "ig_business_profile" },
    });
  }

  // 7. Lookalike from best-performing audience
  const bestAudience = existingAudiences
    .filter((a) => a.status === "active" && (a.approximateSize ?? 0) >= 1000)
    .sort((a, b) => (b.approximateSize ?? 0) - (a.approximateSize ?? 0))[0];

  if (bestAudience && !existingTypes.has("lookalike:LOOKALIKE")) {
    const geo = client.geoTargeting as { countries?: string[] } | null;
    const country = geo?.countries?.[0] || "DE";
    result.recommendations.push({
      audienceType: "lookalike",
      funnelStage: "LOOKALIKE",
      name: `${client.name} — Lookalike 1% (${country})`,
      reasoning: `Custom Audience "${bestAudience.audienceType}" hat ${bestAudience.approximateSize} Personen — groß genug für Lookalike. 1% Lookalike = beste Ähnlichkeit.`,
      priority: "MEDIUM",
      config: { retentionDays: 0, lookalikeRatio: 0.01, sourceAudienceType: bestAudience.audienceType },
    });
  }

  // 8. High frequency = prospecting audiences exhausted → retargeting more important
  if (avgFrequency > 3.0 && result.recommendations.length > 0) {
    result.recommendations.forEach((r) => {
      if (r.priority === "MEDIUM") r.priority = "HIGH";
      if (r.priority === "LOW") r.priority = "MEDIUM";
    });
    result.summary = `Durchschnittliche Frequency ${avgFrequency.toFixed(1)} (>3.0) — Prospecting-Audiences sind erschöpft. Retargeting wird priorisiert.`;
  } else if (result.recommendations.length > 0) {
    result.summary = `${result.recommendations.length} Retargeting-Audiences empfohlen. ${totalLpv} LPV, ${totalVideoViews} Video Views, ${totalConversions} Conversions in 14 Tagen.`;
  } else if (!client.metaPixelId) {
    result.summary = "Kein Meta Pixel konfiguriert — Website-Retargeting nicht möglich. Nur Engagement-Audiences verfügbar.";
  } else if (!result.hasEnoughTraffic) {
    result.summary = `Noch nicht genug Traffic für Retargeting (${totalLpv} LPV, min. 500 nötig). Spend: ${totalSpend.toFixed(0)}€ in 14 Tagen.`;
  } else {
    result.summary = "Alle empfohlenen Audiences sind bereits erstellt.";
  }

  return result;
}

// ── Execute: Create audiences on Meta ──

/**
 * Creates recommended audiences on Meta and saves them to the database.
 * Called by the Brain Orchestrator after evaluateRetargetingOpportunity.
 */
export async function createRecommendedAudiences(
  clientId: string,
  recommendations: AudienceRecommendation[],
  brainActionId?: string,
): Promise<{ created: number; failed: number; errors: string[] }> {
  const result = { created: 0, failed: 0, errors: [] as string[] };

  if (recommendations.length === 0) return result;

  // Check Meta write permission
  const writeAllowed = await isMetaWriteAllowed({
    clientId,
    action: "AUDIENCE_CREATE",
    source: "BRAIN_AUTONOMOUS",
    targetId: "audience-service",
  });

  if (!writeAllowed.allowed) {
    result.errors.push(`Meta-Schreibaktion blockiert: ${writeAllowed.reason}`);
    return result;
  }

  // Get Meta credentials
  const credentials = await getMetaCredentials(clientId);
  if (!credentials?.adAccountId || !credentials?.accessToken) {
    result.errors.push("Keine Meta-Verbindung");
    return result;
  }

  const metaApi = createMetaClient(credentials.accessToken, {
    source: "audience_service",
    clientId,
  });

  const client = await prisma.client.findUniqueOrThrow({
    where: { id: clientId },
    select: { metaPixelId: true, metaPageId: true, geoTargeting: true },
  });

  // Sort by priority: HIGH first
  const sorted = [...recommendations].sort((a, b) => {
    const order = { HIGH: 0, MEDIUM: 1, LOW: 2 };
    return order[a.priority] - order[b.priority];
  });

  // Max 3 audiences per cycle to avoid overwhelming Meta API
  for (const rec of sorted.slice(0, 3)) {
    try {
      let metaAudienceId: string | null = null;

      if (rec.audienceType.startsWith("website_") && client.metaPixelId) {
        // Website Custom Audience
        const metaResult = await metaApi.createWebsiteCustomAudience(
          credentials.adAccountId,
          {
            name: rec.name,
            description: rec.reasoning,
            pixelId: client.metaPixelId,
            retentionDays: rec.config.retentionDays,
            rule: rec.config.rule || "all_visitors",
            urlKeywords: rec.config.urlKeywords,
          }
        );
        metaAudienceId = metaResult.id;
        await logMetaAction({ action: "AUDIENCE_CREATE", source: "BRAIN_AUTONOMOUS", clientId, targetId: metaAudienceId, success: true, details: { type: rec.audienceType } });

      } else if (rec.audienceType.startsWith("engagement_") && client.metaPageId) {
        // Engagement Custom Audience
        const metaResult = await metaApi.createEngagementCustomAudience(
          credentials.adAccountId,
          {
            name: rec.name,
            description: rec.reasoning,
            pageId: client.metaPageId,
            engagementType: rec.config.engagementType || "page_engaged",
            retentionDays: rec.config.retentionDays,
          }
        );
        metaAudienceId = metaResult.id;
        await logMetaAction({ action: "AUDIENCE_CREATE", source: "BRAIN_AUTONOMOUS", clientId, targetId: metaAudienceId, success: true, details: { type: rec.audienceType } });

      } else if (rec.audienceType === "lookalike") {
        // Lookalike Audience — needs a source audience with Meta ID
        const sourceAudience = await prisma.metaAudience.findFirst({
          where: {
            clientId,
            audienceType: rec.config.sourceAudienceType || "website_all",
            status: "active",
            metaAudienceId: { not: null },
          },
        });

        if (!sourceAudience?.metaAudienceId) {
          result.errors.push(`Keine Source-Audience für Lookalike gefunden (${rec.config.sourceAudienceType})`);
          result.failed++;
          continue;
        }

        const geo = client.geoTargeting as { countries?: string[] } | null;
        const country = geo?.countries?.[0] || "DE";

        const metaResult = await metaApi.createLookalikeAudience(
          credentials.adAccountId,
          {
            name: rec.name,
            sourceAudienceId: sourceAudience.metaAudienceId,
            country,
            ratio: rec.config.lookalikeRatio || 0.01,
          }
        );
        metaAudienceId = metaResult.id;
        await logMetaAction({ action: "AUDIENCE_CREATE", source: "BRAIN_AUTONOMOUS", clientId, targetId: metaAudienceId, success: true, details: { type: "lookalike", source: sourceAudience.metaAudienceId } });
      }

      // Save to DB
      await prisma.metaAudience.upsert({
        where: {
          clientId_audienceType_funnelStage: {
            clientId,
            audienceType: rec.audienceType,
            funnelStage: rec.funnelStage,
          },
        },
        create: {
          clientId,
          metaAudienceId,
          name: rec.name,
          audienceType: rec.audienceType,
          funnelStage: rec.funnelStage,
          retentionDays: rec.config.retentionDays,
          urlKeywords: rec.config.urlKeywords?.join(",") || null,
          lookalikeRatio: rec.config.lookalikeRatio || null,
          status: metaAudienceId ? "active" : "pending",
          reasoning: rec.reasoning,
          createdByAction: brainActionId || null,
        },
        update: {
          metaAudienceId,
          name: rec.name,
          retentionDays: rec.config.retentionDays,
          status: metaAudienceId ? "active" : "pending",
          reasoning: rec.reasoning,
        },
      });

      result.created++;
      console.log(`[AudienceService] Created ${rec.audienceType} audience for client ${clientId}: ${metaAudienceId}`);

    } catch (error) {
      result.failed++;
      const msg = error instanceof Error ? error.message : "Unknown";
      result.errors.push(`${rec.audienceType}: ${msg}`);

      // Save as error in DB
      await prisma.metaAudience.upsert({
        where: {
          clientId_audienceType_funnelStage: {
            clientId,
            audienceType: rec.audienceType,
            funnelStage: rec.funnelStage,
          },
        },
        create: {
          clientId,
          name: rec.name,
          audienceType: rec.audienceType,
          funnelStage: rec.funnelStage,
          retentionDays: rec.config.retentionDays,
          status: "error",
          errorMessage: msg,
          reasoning: rec.reasoning,
        },
        update: { status: "error", errorMessage: msg },
      }).catch(() => {});

      console.error(`[AudienceService] Failed ${rec.audienceType} for client ${clientId}:`, msg);
    }
  }

  return result;
}

// ── Sync: Refresh audience sizes from Meta ──

/**
 * Refreshes audience sizes for all active audiences of a client.
 * Called periodically to detect audiences that became too small.
 */
export async function syncAudienceSizes(clientId: string): Promise<void> {
  const audiences = await prisma.metaAudience.findMany({
    where: { clientId, metaAudienceId: { not: null }, status: { in: ["active", "pending"] } },
  });

  if (audiences.length === 0) return;

  const credentials = await getMetaCredentials(clientId);
  if (!credentials?.accessToken) return;

  const metaApi = createMetaClient(credentials.accessToken, { source: "audience_sync", clientId });

  for (const audience of audiences) {
    try {
      const status = await metaApi.getAudienceStatus(audience.metaAudienceId!);

      await prisma.metaAudience.update({
        where: { id: audience.id },
        data: {
          approximateSize: status.approximate_count,
          lastSyncedAt: new Date(),
          status: status.approximate_count < 100 ? "too_small" : "active",
        },
      });
    } catch {
      // Silent — audience might have been deleted on Meta
    }
  }
}

// ── Get available audiences for campaign targeting ──

/**
 * Returns active audiences for a client, grouped by funnel stage.
 * Used by Campaign Intelligence to include retargeting in ad sets.
 */
export async function getAvailableAudiences(clientId: string): Promise<{
  retargeting: Array<{ metaAudienceId: string; name: string; funnelStage: string; audienceType: string; size: number }>;
  lookalikes: Array<{ metaAudienceId: string; name: string; size: number }>;
}> {
  const audiences = await prisma.metaAudience.findMany({
    where: {
      clientId,
      status: "active",
      metaAudienceId: { not: null },
      approximateSize: { gte: 100 }, // Meta minimum for delivery
    },
    select: {
      metaAudienceId: true,
      name: true,
      funnelStage: true,
      audienceType: true,
      approximateSize: true,
    },
  });

  return {
    retargeting: audiences
      .filter((a) => a.audienceType !== "lookalike")
      .map((a) => ({
        metaAudienceId: a.metaAudienceId!,
        name: a.name,
        funnelStage: a.funnelStage || "MOFU_RETARGET",
        audienceType: a.audienceType,
        size: a.approximateSize ?? 0,
      })),
    lookalikes: audiences
      .filter((a) => a.audienceType === "lookalike")
      .map((a) => ({
        metaAudienceId: a.metaAudienceId!,
        name: a.name,
        size: a.approximateSize ?? 0,
      })),
  };
}

// ── Helper ──

function extractUrlKeywords(url: string): string[] {
  try {
    const parsed = new URL(url);
    // Extract meaningful path segments as keywords
    const segments = parsed.pathname
      .split("/")
      .filter((s) => s.length > 2 && !/^\d+$/.test(s));
    return segments.length > 0 ? segments : [parsed.pathname];
  } catch {
    // If URL parsing fails, use as-is
    return url ? [url] : [];
  }
}
