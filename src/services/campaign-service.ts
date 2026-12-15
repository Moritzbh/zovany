import { prisma } from "@/lib/prisma";
import { createMetaClient } from "@/lib/meta-api";
import { getMetaCredentials } from "@/lib/meta-credentials";
import { logMetaAction } from "@/lib/meta-audit-log";
import { isMetaWriteAllowed } from "@/lib/meta-safety";
import { checkTokenHealth } from "@/lib/meta-token-lifecycle";
import { validateCreativeText } from "@/lib/meta-creative-validator";
import { scanCreativeForCompliance } from "@/lib/meta-content-scanner";

const MAX_CAMPAIGN_DAILY_BUDGET_EUR = Number(process.env.META_MAX_DAILY_BUDGET_EUR) || 500;
const MAX_CAMPAIGN_MONTHLY_BUDGET_EUR = Number(process.env.META_MAX_MONTHLY_BUDGET_EUR) || 15000;

/**
 * Transform targeting from internal camelCase format to Meta API snake_case format.
 * Also resolves city names to Meta city keys via the Search API.
 *
 * Internal format (from Brain/UI):
 *   { geoLocations: { cities: [{ name: "Berlin", radius: 25 }] }, ageMin: 30, ... }
 *
 * Meta API format:
 *   { geo_locations: { cities: [{ key: "638242", radius: 25, distance_unit: "kilometer" }] }, age_min: 30, ... }
 */
async function transformTargetingForMeta(
  targeting: Record<string, unknown>,
  accessToken: string
): Promise<Record<string, unknown>> {
  const result: Record<string, unknown> = {};

  // Already in Meta format? (has snake_case keys) — pass through
  if (targeting.geo_locations || targeting.age_min) {
    return targeting;
  }

  // Age
  if (targeting.ageMin) result.age_min = targeting.ageMin;
  if (targeting.ageMax) result.age_max = targeting.ageMax;

  // Genders (0 = all, 1 = male, 2 = female)
  if (targeting.genders) {
    const genders = targeting.genders as number[];
    // Filter out 0 (all) — Meta doesn't need it
    const filtered = genders.filter(g => g !== 0);
    if (filtered.length > 0) result.genders = filtered;
  }

  // Geo locations
  const geoLocations = targeting.geoLocations as Record<string, unknown> | undefined;
  if (geoLocations) {
    const metaGeo: Record<string, unknown> = {};

    // Countries
    const countries = geoLocations.countries as string[] | undefined;
    if (countries?.length) {
      metaGeo.countries = countries;
    }

    // Regions
    const regions = geoLocations.regions as Array<{ key?: string; name?: string }> | undefined;
    if (regions?.length) {
      const resolved = [];
      for (const region of regions) {
        if (region.key) {
          resolved.push({ key: region.key });
        } else if (region.name) {
          const key = await searchMetaLocation(accessToken, region.name, "adgeolocation", "region");
          if (key) resolved.push({ key });
        }
      }
      if (resolved.length) metaGeo.regions = resolved;
    }

    // Cities — resolve names to Meta city keys
    const cities = geoLocations.cities as Array<{ key?: string | null; name?: string; radius?: number }> | undefined;
    if (cities?.length) {
      const resolved = [];
      for (const city of cities) {
        if (city.key) {
          resolved.push({ key: city.key, radius: city.radius || 25, distance_unit: "kilometer" });
        } else if (city.name) {
          const key = await searchMetaLocation(accessToken, city.name, "adgeolocation", "city");
          if (key) {
            resolved.push({ key, radius: city.radius || 25, distance_unit: "kilometer" });
          }
        }
      }
      if (resolved.length) metaGeo.cities = resolved;
    }

    // If we have no specific geo, default to Germany
    if (!metaGeo.countries && !metaGeo.regions && !metaGeo.cities) {
      metaGeo.countries = ["DE"];
    }

    result.geo_locations = metaGeo;
  } else {
    // No geo targeting — default to Germany
    result.geo_locations = { countries: ["DE"] };
  }

  // Interests → flexible_spec
  const interests = targeting.interests as Array<{ id?: string; name?: string }> | undefined;
  if (interests?.length) {
    const resolved = [];
    for (const interest of interests) {
      if (interest.id) {
        resolved.push({ id: interest.id, name: interest.name });
      } else if (interest.name) {
        const found = await searchMetaTargeting(accessToken, interest.name);
        if (found) resolved.push(found);
      }
    }
    if (resolved.length) {
      result.flexible_spec = [{ interests: resolved }];
    }
  }

  // Exclusions → exclusions
  const exclusions = targeting.exclusions as Array<{ id?: string; name?: string }> | undefined;
  if (exclusions?.length) {
    const resolved = [];
    for (const excl of exclusions) {
      if (excl.id) {
        resolved.push({ id: excl.id, name: excl.name });
      } else if (excl.name) {
        const found = await searchMetaTargeting(accessToken, excl.name);
        if (found) resolved.push(found);
      }
    }
    if (resolved.length) {
      result.exclusions = { interests: resolved };
    }
  }

  return result;
}

/**
 * Search Meta Targeting API for interest/behavior IDs.
 */
async function searchMetaTargeting(
  accessToken: string,
  query: string
): Promise<{ id: string; name: string } | null> {
  try {
    const url = new URL("https://graph.facebook.com/v25.0/search");
    url.searchParams.set("type", "adinterest");
    url.searchParams.set("q", query);
    const res = await fetch(url.toString(), { headers: { Authorization: `Bearer ${accessToken}` } });
    const data = await res.json();
    if (data.data?.length > 0) {
      return { id: data.data[0].id, name: data.data[0].name };
    }
  } catch (e) {
    console.warn(`[Targeting] Interest search failed for "${query}":`, e);
  }
  return null;
}

/**
 * Search Meta Location API for city/region keys.
 */
async function searchMetaLocation(
  accessToken: string,
  query: string,
  type: string = "adgeolocation",
  locationType: string = "city"
): Promise<string | null> {
  try {
    const url = new URL("https://graph.facebook.com/v25.0/search");
    url.searchParams.set("type", type);
    url.searchParams.set("q", query);
    url.searchParams.set("location_types", `["${locationType}"]`);
    const res = await fetch(url.toString(), { headers: { Authorization: `Bearer ${accessToken}` } });
    const data = await res.json();
    if (data.data?.length > 0) {
      return data.data[0].key;
    }
  } catch (e) {
    console.warn(`[Targeting] Location search failed for "${query}":`, e);
  }
  return null;
}

function mapObjectiveToOptimizationGoal(objective: string): string {
  const mapping: Record<string, string> = {
    OUTCOME_AWARENESS: "REACH",
    OUTCOME_TRAFFIC: "LINK_CLICKS",
    OUTCOME_SALES: "OFFSITE_CONVERSIONS",
    OUTCOME_ENGAGEMENT: "POST_ENGAGEMENT",
    OUTCOME_LEADS: "LEAD_GENERATION",
  };
  return mapping[objective] || "LINK_CLICKS";
}

/**
 * Map funnel stage + objective to the correct Meta conversion event.
 *
 * Meta custom_event_type values:
 * - VIEW_CONTENT: User views a page (TOFU)
 * - LEAD: User submits a form (MOFU for service businesses)
 * - ADD_TO_CART: User adds product to cart (MOFU for e-commerce)
 * - INITIATED_CHECKOUT: User starts checkout
 * - PURCHASE: User completes purchase (BOFU)
 * - COMPLETE_REGISTRATION: User signs up
 */
function mapFunnelToConversionEvent(funnelStage?: string, objective?: string): string {
  // If no funnel stage, default based on objective
  if (!funnelStage) {
    if (objective === "OUTCOME_LEADS") return "LEAD";
    return "PURCHASE"; // Default for OUTCOME_SALES
  }

  const stage = funnelStage.toLowerCase();

  // TOFU: Awareness/Interest — optimize for content views
  if (stage.includes("tofu") || stage.includes("top") || stage.includes("awareness")) {
    return "VIEW_CONTENT";
  }

  // MOFU: Consideration — optimize for leads or add-to-cart
  if (stage.includes("mofu") || stage.includes("mid") || stage.includes("consideration")) {
    if (objective === "OUTCOME_LEADS") return "LEAD";
    return "ADD_TO_CART";
  }

  // BOFU: Conversion — optimize for purchase
  if (stage.includes("bofu") || stage.includes("bot") || stage.includes("conversion")) {
    return "PURCHASE";
  }

  // Retargeting — usually BOFU, optimize for purchase
  if (stage.includes("retarget")) {
    return "PURCHASE";
  }

  return "PURCHASE"; // Safe default
}

/** So lange wartet der Upload höchstens, bis Meta ein Video verarbeitet hat (Crons laufen bis 300 s). */
const VIDEO_WARTEZEIT_MS = 150_000;

export interface LaunchParams {
  clientId: string;
  campaignName: string;
  objective: string;
  budget: number;
  startDate: string;
  targeting: Record<string, unknown>;
  imageUrl: string;
  headline: string;
  primaryText: string;
  callToAction: string;
  linkUrl?: string;
  specialAdCategories?: string[];
  format?: "single_image" | "carousel" | "video";
  /** Nur bei format "video": öffentliche URL der Videodatei (z. B. Vercel Blob). `imageUrl` ist dann das Vorschaubild. */
  videoUrl?: string;
  carouselCards?: Array<{
    imageUrl: string;
    headline: string;
    description?: string;
    linkUrl: string;
    callToAction: string;
  }>;
  /** "publish" (default) or "plan_only" (when ads_management missing) */
  executionMode?: "publish" | "plan_only";
  /** true when creative was generated by Zovany AI studio (Nano Banana / Manus) */
  isAiGenerated?: boolean;
  /** Campaign reuse decision — if set, may skip campaign/adset creation */
  reuseDecision?: {
    action: "CREATE_NEW" | "REUSE_ADD_AD" | "REUSE_ADD_ADSET";
    existingCampaignId?: string;
    metaCampaignId?: string;
    existingAdSetId?: string;
    metaAdSetId?: string;
  };
  /** Funnel stage for campaign metadata */
  funnelStage?: string;
  /** Campaign budget type */
  campaignType?: "CBO" | "ABO";
  /** Bid strategy */
  bidStrategy?: string;
  /** Conversion event type for pixel tracking (e.g. PURCHASE, LEAD, VIEW_CONTENT) */
  conversionEvent?: string;
  /** Status der neuen Anzeige. PAUSED heißt: läuft auch in einer bereits aktiven Kampagne nicht los. Standard ACTIVE (neue Kampagnen entstehen ohnehin pausiert). */
  adStatus?: "ACTIVE" | "PAUSED";
  /** Name der Anzeige auf Meta. Leer: Kampagnenname plus Endung. Creatives aus einem Vorschlag tragen hier ihre Kennung (ZV-…, Angle, Hook). */
  adName?: string;
}

export interface LaunchResult {
  campaignId: string;
  metaCampaignId: string | null;
  metaAdSetId: string | null;
  metaAdId: string | null;
  executionStatus: "DEPLOYED" | "PLANNED";
  publishBlocker: string | null;
  steps: { step: string; status: string; id?: string }[];
  complianceResult?: { severity: string; issues: string[] };
}

export async function launchCampaign(params: LaunchParams): Promise<LaunchResult> {
  const executionMode = params.executionMode || "publish";

  // Budget validation — always runs
  const dailyBudget = params.budget / 30;
  if (dailyBudget > MAX_CAMPAIGN_DAILY_BUDGET_EUR) {
    throw new Error(`Budget-Cap überschritten: Tagesbudget ${dailyBudget.toFixed(2)}€ > Limit ${MAX_CAMPAIGN_DAILY_BUDGET_EUR}€`);
  }
  if (params.budget > MAX_CAMPAIGN_MONTHLY_BUDGET_EUR) {
    throw new Error(`Budget-Cap überschritten: Monatsbudget ${params.budget}€ > Limit ${MAX_CAMPAIGN_MONTHLY_BUDGET_EUR}€`);
  }

  const clientForAgency = await prisma.client.findUniqueOrThrow({
    where: { id: params.clientId },
    select: { agencyId: true },
  });

  // Compliance scan — always runs
  const complianceResult = await scanCreativeForCompliance({
    headline: params.headline,
    primaryText: params.primaryText,
    callToAction: params.callToAction,
  }, clientForAgency.agencyId);
  if (complianceResult.severity === "BLOCK") {
    throw new Error(`Creative blockiert durch Compliance-Check: ${complianceResult.issues.map((i) => i.description).join("; ")}`);
  }

  // Text validation — always runs
  const adFormat = await prisma.adFormat.findFirst({
    where: { name: params.format === "carousel" ? "Carousel Ad" : "Single Image Ad", isActive: true },
  });
  if (adFormat) {
    const textValidation = validateCreativeText(params.headline, params.primaryText, adFormat);
    if (textValidation.fixes.headline) params.headline = textValidation.fixes.headline;
    if (textValidation.fixes.primaryText) params.primaryText = textValidation.fixes.primaryText;
  }

  // ═══ PLAN_ONLY: Save locally without Meta API calls ═══
  if (executionMode === "plan_only") {
    const executionPlan = JSON.stringify({
      targeting: params.targeting,
      imageUrl: params.imageUrl,
      headline: params.headline,
      primaryText: params.primaryText,
      callToAction: params.callToAction,
      linkUrl: params.linkUrl,
      format: params.format || "single_image",
      carouselCards: params.carouselCards,
      specialAdCategories: params.specialAdCategories,
    });

    const campaign = await prisma.campaign.create({
      data: {
        clientId: params.clientId,
        name: params.campaignName,
        objective: params.objective,
        status: "PLANNED",
        budget: params.budget,
        startDate: new Date(params.startDate),
        executionPlan,
        publishBlocker: "MISSING_ADS_MANAGEMENT",
        adSets: {
          create: {
            name: `${params.campaignName} - Ad Set`,
            targeting: JSON.stringify(params.targeting),
            creatives: {
              create: {
                imageUrl: params.imageUrl,
                headline: params.headline,
                primaryText: params.primaryText,
                callToAction: params.callToAction,
                status: "APPROVED",
              },
            },
          },
        },
      },
    });

    return {
      campaignId: campaign.id,
      metaCampaignId: null,
      metaAdSetId: null,
      metaAdId: null,
      executionStatus: "PLANNED",
      publishBlocker: "MISSING_ADS_MANAGEMENT",
      steps: [
        { step: "Compliance-Check", status: "success" },
        { step: "Text-Validierung", status: "success" },
        { step: "Kampagne als Entwurf gespeichert", status: "success", id: campaign.id },
      ],
      complianceResult: complianceResult.severity !== "PASS"
        ? { severity: complianceResult.severity, issues: complianceResult.issues.map((i) => i.description) }
        : undefined,
    };
  }

  // ═══ PUBLISH: Full Meta API execution ═══
  const safetyCheck = await isMetaWriteAllowed({
    action: "CAMPAIGN_CREATE",
    source: "USER_MANUAL",
    clientId: params.clientId,
  });
  if (!safetyCheck.allowed) {
    throw new Error(`Meta-Schreibaktion blockiert: ${safetyCheck.reason}`);
  }

  const tokenHealth = await checkTokenHealth(params.clientId);
  if (tokenHealth.status === "missing" || tokenHealth.status === "deauthorized") {
    throw new Error(`Meta-Token Fehler: ${tokenHealth.message}`);
  }
  if (tokenHealth.status === "expired") {
    throw new Error(`Meta-Token abgelaufen: ${tokenHealth.message}`);
  }

  const client = await prisma.client.findUniqueOrThrow({
    where: { id: params.clientId },
    select: { id: true, website: true },
  });

  const credentials = await getMetaCredentials(params.clientId);
  if (!credentials?.adAccountId || !credentials?.accessToken) {
    throw new Error("Meta-Verbindung fehlt oder unvollständig. Bitte Ad Account verbinden.");
  }
  const adAccountId = credentials.adAccountId;
  const accessToken = credentials.accessToken;
  let pageId = credentials.pageId;
  const pixelId = credentials?.pixelId || null;

  // Auto-fetch page if missing — Meta Ads require a Facebook Page.
  // Order: ad-account-linked → user-owned. First hit wins.
  if (!pageId) {
    const adAccountPath = adAccountId.startsWith("act_") ? adAccountId : `act_${adAccountId}`;
    const tryFirstPage = async (path: string): Promise<{ id: string; name: string } | null> => {
      try {
        const res = await fetch(`https://graph.facebook.com/v25.0/${path}?fields=id,name&limit=100`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        const data = await res.json();
        if (data.error) {
          console.warn(`[CampaignService] ${path} error: ${data.error.message}`);
          return null;
        }
        return data.data?.length > 0 ? data.data[0] : null;
      } catch (e) {
        console.warn(`[CampaignService] ${path} threw:`, e);
        return null;
      }
    };

    const promoteHit = await tryFirstPage(`${adAccountPath}/promote_pages`);
    if (promoteHit) pageId = promoteHit.id;

    if (!pageId) {
      const accountsHit = await tryFirstPage("me/accounts");
      if (accountsHit) pageId = accountsHit.id;
    }

    if (pageId) {
      await prisma.metaConnection.updateMany({
        where: { clientId: params.clientId, status: "active" },
        data: { pageId },
      });
    } else {
      throw new Error(
        "Keine Facebook Page gefunden. Bitte beim Verbinden im Meta-Login-Dialog die Page explizit auswählen, oder in Meta Business Suite eine Page mit dem Ad Account verknüpfen."
      );
    }
  }
  const metaApi = createMetaClient(accessToken, {
    source: "campaign_publish",
    clientId: params.clientId,
  });

  const steps: { step: string; status: string; id?: string }[] = [];

  // Step 1: Upload images (bzw. Video)
  let imageHash = "";
  const carouselHashes: string[] = [];
  let metaVideoId = "";

  if (params.format === "video") {
    if (!params.videoUrl) throw new Error("Video-Creative ohne Videodatei");
    if (!params.imageUrl) throw new Error("Video-Creative ohne Vorschaubild. Meta verlangt eins.");
    try {
      const upload = await metaApi.uploadVideo(adAccountId, params.videoUrl, params.adName?.trim() || params.campaignName);
      metaVideoId = upload.id;
      steps.push({ step: "Video-Upload", status: "success", id: metaVideoId });
      await logMetaAction({ action: "VIDEO_UPLOAD", source: "USER_MANUAL", clientId: params.clientId, targetId: metaVideoId, success: true });
    } catch (error) {
      steps.push({ step: "Video-Upload", status: "error" });
      await logMetaAction({ action: "VIDEO_UPLOAD", source: "USER_MANUAL", clientId: params.clientId, success: false, errorMessage: error instanceof Error ? error.message : "Unknown" });
      throw new Error(`Video-Upload fehlgeschlagen: ${error instanceof Error ? error.message : "Unknown"}`);
    }
    // Meta lädt die Datei selbst herunter und verarbeitet sie. Erst danach lässt sich ein Creative anlegen.
    const bis = Date.now() + VIDEO_WARTEZEIT_MS;
    let status = "processing";
    while (Date.now() < bis) {
      status = (await metaApi.getVideoStatus(metaVideoId)).status;
      if (status === "ready" || status === "error") break;
      await new Promise((r) => setTimeout(r, 5000));
    }
    if (status !== "ready") {
      steps.push({ step: "Video-Verarbeitung", status: "error", id: metaVideoId });
      throw new Error(status === "error" ? "Meta konnte das Video nicht verarbeiten" : "Meta verarbeitet das Video noch. Später erneut hochladen.");
    }
    steps.push({ step: "Video-Verarbeitung", status: "success", id: metaVideoId });
  } else if (params.format === "carousel" && params.carouselCards) {
    for (let i = 0; i < params.carouselCards.length; i++) {
      try {
        const imageRes = await fetch(params.carouselCards[i].imageUrl);
        const imageBuffer = Buffer.from(await imageRes.arrayBuffer());
        const uploadResult = await metaApi.uploadImage(adAccountId, imageBuffer);
        carouselHashes.push(uploadResult.hash);
        steps.push({ step: `Bild ${i + 1} Upload`, status: "success", id: uploadResult.hash });
        await logMetaAction({ action: "IMAGE_UPLOAD", source: "USER_MANUAL", clientId: params.clientId, targetId: uploadResult.hash, success: true });
      } catch (error) {
        steps.push({ step: `Bild ${i + 1} Upload`, status: "error" });
        await logMetaAction({ action: "IMAGE_UPLOAD", source: "USER_MANUAL", clientId: params.clientId, success: false, errorMessage: error instanceof Error ? error.message : "Unknown" });
        throw new Error(`Carousel Bild ${i + 1} Upload fehlgeschlagen`);
      }
    }
  } else {
    try {
      const imageRes = await fetch(params.imageUrl);
      const imageBuffer = Buffer.from(await imageRes.arrayBuffer());
      const uploadResult = await metaApi.uploadImage(adAccountId, imageBuffer);
      imageHash = uploadResult.hash;
      steps.push({ step: "Bild-Upload", status: "success", id: imageHash });
      await logMetaAction({ action: "IMAGE_UPLOAD", source: "USER_MANUAL", clientId: params.clientId, targetId: imageHash, success: true });
    } catch (error) {
      steps.push({ step: "Bild-Upload", status: "error" });
      await logMetaAction({ action: "IMAGE_UPLOAD", source: "USER_MANUAL", clientId: params.clientId, success: false, errorMessage: error instanceof Error ? error.message : "Unknown" });
      throw new Error("Bild-Upload fehlgeschlagen");
    }
  }

  // Step 2: Create or reuse campaign
  const reuse = params.reuseDecision;
  let isReusingCampaign = !!(reuse && reuse.action !== "CREATE_NEW" && reuse.metaCampaignId);
  let metaCampaignId = "";
  let reusedCampaignDbId: string | undefined;

  // Deduplication guard: prevent creating campaigns with identical names on Meta
  if (!isReusingCampaign) {
    const existingDuplicate = await prisma.campaign.findFirst({
      where: {
        clientId: params.clientId,
        name: params.campaignName,
        status: { in: ["DEPLOYED", "PUBLISHED", "PAUSED"] },
        metaCampaignId: { not: null },
      },
    });
    if (existingDuplicate && existingDuplicate.metaCampaignId) {
      console.warn(`[CampaignService] Duplicate prevented: "${params.campaignName}" already exists as ${existingDuplicate.id}`);
      isReusingCampaign = true;
      metaCampaignId = existingDuplicate.metaCampaignId;
      reusedCampaignDbId = existingDuplicate.id;
      steps.push({ step: "Bestehende Kampagne wiederverwendet (Duplikat verhindert)", status: "success", id: metaCampaignId });
      await logMetaAction({ action: "CAMPAIGN_CREATE", source: "USER_MANUAL", clientId: params.clientId, targetId: metaCampaignId, success: true, details: { reused: true, deduplication: true, campaignName: params.campaignName } });
    }
  }

  if (isReusingCampaign && !metaCampaignId) {
    // Reuse existing campaign — skip creation
    metaCampaignId = reuse!.metaCampaignId!;
    reusedCampaignDbId = reuse!.existingCampaignId;
    steps.push({ step: "Bestehende Kampagne wiederverwendet", status: "success", id: metaCampaignId });
    await logMetaAction({ action: "CAMPAIGN_CREATE", source: "USER_MANUAL", clientId: params.clientId, targetId: metaCampaignId, success: true, details: { reused: true, campaignName: params.campaignName } });
  } else if (!isReusingCampaign) {
    try {
      const campaignResult = await metaApi.createCampaign(adAccountId, {
        name: params.campaignName, objective: params.objective, status: "PAUSED", specialAdCategories: params.specialAdCategories,
      });
      metaCampaignId = campaignResult.id;
      steps.push({ step: "Kampagne erstellt", status: "success", id: metaCampaignId });
      await logMetaAction({ action: "CAMPAIGN_CREATE", source: "USER_MANUAL", clientId: params.clientId, targetId: metaCampaignId, success: true, details: { campaignName: params.campaignName, objective: params.objective } });
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : "Unknown";
      steps.push({ step: "Kampagne erstellen", status: "error" });
      await logMetaAction({ action: "CAMPAIGN_CREATE", source: "USER_MANUAL", clientId: params.clientId, success: false, errorMessage: errMsg });
      throw new Error(`Kampagnen-Erstellung fehlgeschlagen: ${errMsg}`);
    }
  }

  // Step 3: Create or reuse ad set
  const isReusingAdSet = reuse?.action === "REUSE_ADD_AD" && reuse.metaAdSetId;
  let metaAdSetId = "";
  let reusedAdSetDbId: string | undefined;

  if (isReusingAdSet) {
    // Reuse existing ad set — skip creation
    metaAdSetId = reuse.metaAdSetId!;
    reusedAdSetDbId = reuse.existingAdSetId;
    steps.push({ step: "Bestehendes Ad Set wiederverwendet", status: "success", id: metaAdSetId });
    await logMetaAction({ action: "ADSET_CREATE", source: "USER_MANUAL", clientId: params.clientId, targetId: metaAdSetId, success: true, details: { reused: true } });
  } else {
    try {
      let optimizationGoal = mapObjectiveToOptimizationGoal(params.objective);
      const promotedObject: Record<string, string> = {};

      // LEAD_GENERATION requires an Instant Form — without one, fall back to website leads
      // For website lead gen: use OFFSITE_CONVERSIONS with LEAD event (if pixel), or LANDING_PAGE_VIEWS
      if (optimizationGoal === "LEAD_GENERATION") {
        if (pixelId) {
          // Has pixel → optimize for LEAD conversion events on the website
          optimizationGoal = "OFFSITE_CONVERSIONS";
          promotedObject.pixelId = pixelId;
          promotedObject.customEventType = params.conversionEvent || "LEAD";
        } else {
          // No pixel → optimize for landing page views (simplest option)
          optimizationGoal = "LANDING_PAGE_VIEWS";
          if (pageId) promotedObject.pageId = pageId;
        }
      } else if (pixelId && optimizationGoal === "OFFSITE_CONVERSIONS") {
        promotedObject.pixelId = pixelId;
        promotedObject.customEventType = params.conversionEvent
          || mapFunnelToConversionEvent(params.funnelStage, params.objective);
      } else if (pageId) {
        promotedObject.pageId = pageId;
      }

      // Transform targeting from internal camelCase to Meta API format
      const metaTargeting = await transformTargetingForMeta(params.targeting, accessToken);

      const adSetResult = await metaApi.createAdSet(adAccountId, {
        campaignId: metaCampaignId, name: `${params.campaignName} - Ad Set`,
        dailyBudget: Math.round((params.budget / 30) * 100), targeting: metaTargeting,
        startTime: params.startDate, optimizationGoal,
        promotedObject: Object.keys(promotedObject).length > 0 ? promotedObject : undefined,
      });
      metaAdSetId = adSetResult.id;
      steps.push({ step: "Ad Set erstellt", status: "success", id: metaAdSetId });
      await logMetaAction({ action: "ADSET_CREATE", source: "USER_MANUAL", clientId: params.clientId, targetId: metaAdSetId, success: true });
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : "Unknown";
      steps.push({ step: "Ad Set erstellen", status: "error" });
      await logMetaAction({ action: "ADSET_CREATE", source: "USER_MANUAL", clientId: params.clientId, success: false, errorMessage: errMsg });
      throw new Error(`Ad Set-Erstellung fehlgeschlagen: ${errMsg}`);
    }
  }

  // Step 4: Create creative
  let metaCreativeId = "";
  try {
    if (params.format === "video" && metaVideoId) {
      const creativeResult = await metaApi.createVideoAdCreative(adAccountId, {
        name: `${params.campaignName} - Video Creative`, videoId: metaVideoId, thumbnailUrl: params.imageUrl,
        headline: params.headline, primaryText: params.primaryText, callToAction: params.callToAction,
        pageId, linkUrl: params.linkUrl || client.website || "https://example.com",
        isAiGenerated: params.isAiGenerated ?? false,
      });
      metaCreativeId = creativeResult.id;
    } else if (params.format === "carousel" && params.carouselCards && carouselHashes.length > 0) {
      const cards = params.carouselCards.map((card, i) => ({
        imageHash: carouselHashes[i], headline: card.headline, description: card.description,
        linkUrl: card.linkUrl, callToAction: card.callToAction,
      }));
      const creativeResult = await metaApi.createCarouselCreative(adAccountId, {
        name: `${params.campaignName} - Carousel Creative`, pageId, cards, primaryText: params.primaryText,
        isAiGenerated: params.isAiGenerated ?? false,
      });
      metaCreativeId = creativeResult.id;
    } else {
      const creativeResult = await metaApi.createAdCreative(adAccountId, {
        name: `${params.campaignName} - Creative`, imageHash, headline: params.headline,
        primaryText: params.primaryText, callToAction: params.callToAction,
        pageId, linkUrl: params.linkUrl || client.website || "https://example.com",
        isAiGenerated: params.isAiGenerated ?? false,
      });
      metaCreativeId = creativeResult.id;
    }
    steps.push({ step: "Creative erstellt", status: "success", id: metaCreativeId });
    await logMetaAction({ action: "AD_CREATIVE_CREATE", source: "USER_MANUAL", clientId: params.clientId, targetId: metaCreativeId, success: true });
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : "Unknown";
    steps.push({ step: "Creative erstellen", status: "error" });
    await logMetaAction({ action: "AD_CREATIVE_CREATE", source: "USER_MANUAL", clientId: params.clientId, success: false, errorMessage: errMsg });
    throw new Error(`Creative-Erstellung fehlgeschlagen: ${errMsg}`);
  }

  // Step 5: Create ad
  let metaAdId = "";
  try {
    const adResult = await metaApi.createAd(adAccountId, metaAdSetId, metaCreativeId, params.adName?.trim() || `${params.campaignName} - Ad`, params.adStatus ?? "ACTIVE");
    metaAdId = adResult.id;
    steps.push({ step: "Ad erstellt", status: "success", id: metaAdId });
    await logMetaAction({ action: "AD_CREATE", source: "USER_MANUAL", clientId: params.clientId, targetId: metaAdId, success: true });
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : "Unknown";
    steps.push({ step: "Ad erstellen", status: "error" });
    await logMetaAction({ action: "AD_CREATE", source: "USER_MANUAL", clientId: params.clientId, success: false, errorMessage: errMsg });
    throw new Error(`Ad-Erstellung fehlgeschlagen: ${errMsg}`);
  }

  // Save to DB — branch on reuse mode (with orphan protection)
  let campaignDbId: string;

  try {
    if (reusedAdSetDbId) {
      // REUSE_ADD_AD: Add creative to existing ad set
      await prisma.creative.create({
        data: {
          adSetId: reusedAdSetDbId,
          metaAdId,
          imageUrl: params.imageUrl,
          headline: params.headline,
          primaryText: params.primaryText,
          callToAction: params.callToAction,
          status: "PUBLISHED",
        },
      });
      campaignDbId = reusedCampaignDbId!;
      steps.push({ step: "Ad zu bestehendem Ad Set hinzugefügt", status: "success" });
    } else if (reusedCampaignDbId) {
      // REUSE_ADD_ADSET: Add ad set to existing campaign
      await prisma.adSet.create({
        data: {
          campaignId: reusedCampaignDbId,
          metaAdSetId,
          name: `${params.campaignName} - Ad Set`,
          targeting: JSON.stringify(params.targeting),
          creatives: {
            create: {
              metaAdId,
              imageUrl: params.imageUrl,
              headline: params.headline,
              primaryText: params.primaryText,
              callToAction: params.callToAction,
              status: "PUBLISHED",
            },
          },
        },
      });
      campaignDbId = reusedCampaignDbId;
      steps.push({ step: "Ad Set zu bestehender Kampagne hinzugefügt", status: "success" });
    } else {
      // CREATE_NEW: Full new campaign
      const campaign = await prisma.campaign.create({
        data: {
          clientId: params.clientId, metaCampaignId, name: params.campaignName,
          objective: params.objective, status: "DEPLOYED", budget: params.budget,
          startDate: new Date(params.startDate), publishedAt: new Date(),
          funnelStage: params.funnelStage || null,
          campaignType: params.campaignType || null,
          bidStrategy: params.bidStrategy || null,
          adSets: {
            create: {
              metaAdSetId, name: `${params.campaignName} - Ad Set`,
              targeting: JSON.stringify(params.targeting),
              creatives: {
                create: {
                  metaAdId, imageUrl: params.imageUrl, headline: params.headline,
                  primaryText: params.primaryText, callToAction: params.callToAction, status: "PUBLISHED",
                },
              },
            },
          },
        },
      });
      campaignDbId = campaign.id;
    }
  } catch (dbError) {
    // Orphan protection: if DB save fails after Meta objects were created, pause the Meta campaign
    console.error("[CampaignService] DB save failed after Meta success:", dbError);
    if (!isReusingCampaign && metaCampaignId) {
      try {
        await metaApi.updateCampaignStatus(metaCampaignId, "PAUSED");
        console.log(`[CampaignService] Orphan protection: paused Meta campaign ${metaCampaignId}`);
        await logMetaAction({ action: "CAMPAIGN_CREATE", source: "USER_MANUAL", clientId: params.clientId, targetId: metaCampaignId, success: false, errorMessage: `DB save failed, orphan paused` });
      } catch (cleanupErr) {
        console.error("[CampaignService] Orphan cleanup also failed:", cleanupErr);
      }
    }
    throw new Error(`DB-Speicherung fehlgeschlagen: ${dbError instanceof Error ? dbError.message : "Unknown"}. Meta-Kampagne ${metaCampaignId} wurde pausiert.`);
  }

  return {
    campaignId: campaignDbId, metaCampaignId, metaAdSetId, metaAdId,
    executionStatus: "DEPLOYED", publishBlocker: null, steps,
    complianceResult: complianceResult.severity !== "PASS"
      ? { severity: complianceResult.severity, issues: complianceResult.issues.map((i) => i.description) }
      : undefined,
  };
}
