/**
 * Campaign Intelligence Service
 *
 * Replaces hardcoded campaign settings (budget: 20€, targeting: DE 18-65)
 * with AI-generated, data-driven campaign configurations.
 *
 * Uses Memory Foam tiered context to make smart decisions based on:
 * - Client Brain learnings (winning patterns, audience model)
 * - Strategy data (budget, target audience, goals)
 * - Performance history (what worked, what didn't)
 * - Industry benchmarks (global brain)
 * - Client specifics (local vs national, products, funnel URLs)
 *
 * Key Media Buying Rules (Meta 2025/2026):
 * - Broad targeting often outperforms interest targeting (let Meta's algorithm work)
 * - Budget minimum: 2x CPA per ad set (ABO), 50x CPA per week (CBO)
 * - Never increase budget more than 20-30% at once
 * - Creative is 70-80% of performance
 * - Frequency caps: prospecting < 2.0, retargeting < 7.0
 * - Learning phase needs 50 optimization events per week
 */

import { prisma } from "@/lib/prisma";
import { getGeminiClient, getGeminiClientForClient, trackedGeminiGenerateJSON } from "@/lib/gemini";
import { buildTieredContext } from "@/services/memory-manager";

// ── Types ──

export interface SmartCampaignSettings {
  campaignName: string;
  campaignType: "CBO" | "ABO";
  objective: string;
  dailyBudget: number;
  bidStrategy: "LOWEST_COST" | "COST_CAP" | "BID_CAP";
  costCapAmount?: number;
  targeting: {
    geoLocations: {
      countries?: string[];
      regions?: string[];
      cities?: Array<{ key: string; name: string; radius?: number }>;
      zips?: string[];
      locationTypes?: string[]; // "home" | "recent" | "travel"
    };
    excludedGeoLocations?: {
      countries?: string[];
      regions?: string[];
      cities?: string[];
      zips?: string[];
    };
    ageMin: number;
    ageMax: number;
    genders?: number[]; // 0=all, 1=male, 2=female
    interests?: Array<{ id?: string; name: string }>;
    exclusions?: Array<{ id?: string; name: string }>;
    customAudiences?: Array<{ id: string; name: string }>; // Meta Custom Audience IDs for retargeting
  };
  placements: "AUTOMATIC" | string[];
  linkUrl: string;
  reasoning: string;
  /** Pixel conversion event for this funnel stage */
  conversionEvent?: string;
  /** Whether the pixel is available for this client */
  hasPixel?: boolean;
}

export interface CampaignReuseDecision {
  action: "CREATE_NEW" | "REUSE_ADD_AD" | "REUSE_ADD_ADSET";
  existingCampaignId?: string;   // Prisma Campaign.id
  metaCampaignId?: string;       // Meta campaign ID for API calls
  existingAdSetId?: string;      // Prisma AdSet.id (for REUSE_ADD_AD)
  metaAdSetId?: string;          // Meta ad set ID for API calls
  reasoning: string;
}

interface CreativeForSettings {
  id: string;
  headline: string;
  primaryText: string;
  format: string;
  platform: string;
  funnelStage: string | null;
  campaignType: string | null;
  callToAction: string;
  mediaType?: string;
  websiteUrl?: string | null;
  pillar?: string;
}

// ── System Prompt for Campaign Settings Generation ──

const CAMPAIGN_SETTINGS_SYSTEM_PROMPT = `Du bist ein erfahrener Meta Ads Media Buyer (A-Level). Du generierst optimale Kampagnen-Settings basierend auf Client-Daten und Performance-History.

META ADS BEST PRACTICES 2025/2026:

KAMPAGNENSTRUKTUR:
- ABO (Ad Set Budget Optimization): Für TESTING — gleichmäßige Budget-Verteilung auf alle Varianten
- CBO (Campaign Budget Optimization): Für SCALING — Meta verteilt Budget automatisch auf beste Ad Sets
- Neue Creatives/Audiences → ABO zum Testen
- Bewiesene Winner → CBO zum Skalieren
- 3-5 Ad Sets pro CBO-Kampagne optimal

TARGETING:
- 2025: Broad Targeting schlägt oft Interessen-Targeting (Meta's AI findet Converter besser)
- Für lokale Unternehmen: Geo-Targeting mit Radius um Standort ESSENTIELL
- Für E-Commerce: Broad mit Advantage+ oft am besten
- Lookalikes nur bei starker Source (Käufer, nicht nur Besucher)
- Interest-Targeting nur bei: erstem Launch, Nischenprodukt, wenig Pixel-Daten

BUDGET:
- ABO: Tagesbudget pro Ad Set = mindestens 2x Ziel-CPA
- CBO: Wochenbudget = mindestens 50x Ziel-CPA
- NIEMALS Budget um mehr als 20-30% auf einmal erhöhen
- Starte konservativ, skaliere bei guter Performance

BIDDING:
- Lowest Cost: Standard für neue Kampagnen (maximale Conversions)
- Cost Cap: Für Skalierung mit Marge-Schutz (hält durchschnittlichen CPA)
- Bid Cap: Nur für Retargeting oder kurzfristige Aktionen (strenge CPA-Grenze)

OBJECTIVES:
- TOFU (Awareness): OUTCOME_AWARENESS oder OUTCOME_ENGAGEMENT
- MOFU (Consideration): OUTCOME_TRAFFIC oder OUTCOME_LEADS
- BOFU (Conversion): OUTCOME_SALES oder OUTCOME_LEADS

PLACEMENTS:
- AUTOMATIC meistens am besten (Meta optimiert)
- Manuell nur wenn bestimmte Placements nachweislich schlecht performen

Antworte IMMER als valides JSON. Alle Texte auf Deutsch.`;

// ── Generate Smart Campaign Settings ──

export async function generateCampaignSettings(
  clientId: string,
  creative: CreativeForSettings,
): Promise<SmartCampaignSettings> {
  const gemini = await getGeminiClientForClient(clientId);

  // Build tiered context for campaign creation
  let context = "";
  try {
    context = await buildTieredContext(clientId, "campaign_creation");
  } catch {
    context = "";
  }

  // Load client essentials as fallback
  const client = await prisma.client.findUniqueOrThrow({
    where: { id: clientId },
    select: {
      name: true, industry: true, website: true, targetAudience: true,
      budgetRange: true, goals: true, businessType: true,
      geoTargeting: true, geoTargetingScope: true,
      funnelUrlTofu: true, funnelUrlMofu: true, funnelUrlBofu: true,
      products: { select: { title: true, category: true }, take: 5 },
    },
  });

  // Load strategy for budget
  const strategy = await prisma.strategy.findFirst({
    where: { clientId, status: "COMPLETED" },
    orderBy: { createdAt: "desc" },
    select: { budget: true, exactBudget: true, targetAudience: true, targetAudienceDetails: true, goal: true },
  });

  // Check if there's an existing template that's performing well
  const existingTemplate = await prisma.campaignSettingsTemplate.findUnique({
    where: { clientId_funnelStage: { clientId, funnelStage: creative.funnelStage || "BOFU" } },
  });

  // Resolve funnel URL
  const funnelStage = (creative.funnelStage || "BOFU").toUpperCase();
  let linkUrl = creative.websiteUrl || "";
  if (!linkUrl) {
    if (funnelStage === "TOFU" && client.funnelUrlTofu) linkUrl = client.funnelUrlTofu;
    else if (funnelStage === "MOFU" && client.funnelUrlMofu) linkUrl = client.funnelUrlMofu;
    else if (funnelStage === "BOFU" && client.funnelUrlBofu) linkUrl = client.funnelUrlBofu;
    else linkUrl = client.funnelUrlBofu || client.funnelUrlMofu || client.funnelUrlTofu || client.website || "";
  }

  // Total monthly budget
  const monthlyBudget = strategy?.exactBudget || strategy?.budget || parseFloat(client.budgetRange?.split("-")[1] || "0") || 500;

  // Check pixel availability
  let hasPixel = false;
  let pixelInfo = "";
  try {
    const { getMetaCredentials } = await import("@/lib/meta-credentials");
    const creds = await getMetaCredentials(clientId);
    if (creds?.pixelId) {
      hasPixel = true;
      pixelInfo = `\n=== PIXEL-STATUS ===
Pixel verbunden: JA (ID: ${creds.pixelId})
WICHTIG: Wähle die Objective basierend auf Funnel-Stage:
- TOFU → OUTCOME_TRAFFIC (LINK_CLICKS Optimierung) oder OUTCOME_SALES mit VIEW_CONTENT Event
- MOFU → OUTCOME_SALES mit ADD_TO_CART oder LEAD Event
- BOFU → OUTCOME_SALES mit PURCHASE Event
- Retargeting → OUTCOME_SALES mit PURCHASE Event
Wenn Pixel vorhanden ist, bevorzuge OUTCOME_SALES für MOFU/BOFU — Meta optimiert dann auf echte Conversions statt nur Klicks.\n`;
    } else {
      pixelInfo = `\n=== PIXEL-STATUS ===
Pixel NICHT verbunden. Verwende OUTCOME_TRAFFIC (LINK_CLICKS) als Objective.
Ohne Pixel kann Meta nicht auf Conversions optimieren.\n`;
    }
  } catch {
    // Pixel check failed — proceed without
  }

  // Load available retargeting audiences
  let audienceInfo = "";
  try {
    const { getAvailableAudiences } = await import("@/services/audience-service");
    const audiences = await getAvailableAudiences(clientId);
    if (audiences.retargeting.length > 0 || audiences.lookalikes.length > 0) {
      audienceInfo = `\n=== VERFÜGBARE RETARGETING AUDIENCES ===
Retargeting: ${audiences.retargeting.map(a => `${a.name} (${a.audienceType}, ~${a.size} Personen, ${a.funnelStage})`).join("; ") || "Keine"}
Lookalikes: ${audiences.lookalikes.map(a => `${a.name} (~${a.size} Personen)`).join("; ") || "Keine"}
HINWEIS: Wenn Custom Audiences verfügbar sind, nutze sie im Targeting via "customAudiences" Feld. Retargeting-Audiences sind besonders wertvoll für MOFU/BOFU Kampagnen.\n`;
    }
  } catch {
    // Audience service not available — proceed without
  }

  // Pre-calculate budget pacing for prompt context
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const dayOfMonth = now.getDate();
  const preSpendData = await prisma.adPerformance.aggregate({
    where: { clientId, importedAt: { gte: monthStart } },
    _sum: { spend: true },
  });
  const spentThisMonth = preSpendData._sum.spend ?? 0;
  const budgetPacingInfo = spentThisMonth > 0
    ? `Budget-Pacing: ${spentThisMonth.toFixed(0)}€ von ${monthlyBudget}€ ausgegeben (Tag ${dayOfMonth}/${daysInMonth}). ${Math.max(monthlyBudget - spentThisMonth, 0).toFixed(0)}€ verbleibend.`
    : `Budget-Pacing: Noch kein Spend diesen Monat. Monatsbudget: ${monthlyBudget}€.`;

  const userPrompt = `Generiere optimale Meta Kampagnen-Settings für dieses Creative:

=== CREATIVE ===
Headline: ${creative.headline}
Primary Text: ${creative.primaryText?.slice(0, 200) || ""}
Format: ${creative.format}
Platform: ${creative.platform}
Funnel-Stage: ${creative.funnelStage || "BOFU"}
Campaign Type: ${creative.campaignType || "Nicht definiert"}
CTA: ${creative.callToAction}
Link: ${linkUrl}

=== CLIENT-DATEN ===
Name: ${client.name}
Branche: ${client.industry || "Unbekannt"}
Typ: ${client.businessType || "Unbekannt"}
Zielgruppe: ${client.targetAudience || strategy?.targetAudience || "Nicht definiert"}
Zielgruppen-Details: ${strategy?.targetAudienceDetails || "Keine Details"}
Geo-Targeting (Client): ${client.geoTargeting ? JSON.stringify(client.geoTargeting) : "Nicht konfiguriert"}
Geo-Scope: ${client.geoTargetingScope || "national"}
Monatsbudget: ${monthlyBudget}€
${budgetPacingInfo}
Ziel: ${strategy?.goal || client.goals || "Nicht definiert"}
Produkte: ${client.products?.map(p => p.title).join(", ") || "Keine"}
${client.businessType === "local_service" ? `WICHTIG: Lokales Unternehmen — Geo-Targeting mit regionalem Fokus!` : ""}

${context ? `=== MEMORY & LEARNINGS ===\n${context}` : ""}

${pixelInfo}${audienceInfo}${existingTemplate ? `=== BISHERIGES TEMPLATE (Performance-Score: ${existingTemplate.performanceScore || "Noch keine Daten"}) ===
Budget: ${existingTemplate.dailyBudget}€/Tag
Targeting: ${existingTemplate.targeting}
Bid: ${existingTemplate.bidStrategy}
Verwendet: ${existingTemplate.usageCount}x
` : "Noch kein Template vorhanden — Erstinitialisierung."}

Generiere die optimalen Settings als JSON:
{
  "campaignName": "<Client — FunnelStage — Format — Datum>",
  "campaignType": "CBO" oder "ABO",
  "objective": "<OUTCOME_AWARENESS | OUTCOME_TRAFFIC | OUTCOME_LEADS | OUTCOME_SALES>",
  "dailyBudget": <EUR als Zahl>,
  "bidStrategy": "LOWEST_COST" oder "COST_CAP" oder "BID_CAP",
  "costCapAmount": <nur bei COST_CAP/BID_CAP, EUR>,
  "targeting": {
    "geoLocations": {
      "countries": ["DE"] oder leer wenn regional,
      "regions": ["<Region/Bundesland>"] wenn relevant,
      "cities": [{"key": "<city_key>", "name": "<Name>", "radius": <km>}] für lokale Unternehmen,
      "zips": ["<PLZ>"] für PLZ-genaues Targeting oder [],
      "locationTypes": ["home", "recent"] — "home" = wohnen hier, "recent" = kürzlich hier, "travel" = reisen hierhin
    },
    "excludedGeoLocations": {
      "countries": [] oder ["<CC>"],
      "regions": [] oder ["<Region>"],
      "cities": [] oder ["<Stadt>"],
      "zips": [] oder ["<PLZ>"]
    },
    "ageMin": <18-65>,
    "ageMax": <18-65>,
    "genders": [0] für alle, [1] für Männer, [2] für Frauen,
    "interests": [{"name": "<Interest>"}] oder [] für broad,
    "exclusions": [{"name": "<Exclusion>"}] oder [],
    "customAudiences": [{"id": "<Meta Audience ID>", "name": "<Name>"}] oder [] — nur wenn Retargeting-Audiences verfügbar sind
  },
  "placements": "AUTOMATIC" oder ["feed", "stories", "reels"],
  "linkUrl": "${linkUrl}",
  "conversionEvent": "<VIEW_CONTENT | LEAD | ADD_TO_CART | PURCHASE> — passend zum Funnel-Stage",
  "reasoning": "<2-3 Sätze warum du dich so entschieden hast>"
}

REGELN:
- Tagesbudget MUSS realistisch sein (Monatsbudget ${monthlyBudget}€ geteilt durch aktive Kampagnen)
- Für lokale Unternehmen: IMMER Geo-Targeting mit Radius
- Für neue Clients ohne Performance-Daten: konservativ starten (Lowest Cost, breites Targeting)
- Für Clients mit Daten: aus Learnings ableiten (was hat funktioniert?)
- Reasoning MUSS erklären warum diese Settings gewählt wurden
- conversionEvent MUSS zum Funnel-Stage passen: TOFU=VIEW_CONTENT, MOFU=LEAD oder ADD_TO_CART, BOFU=PURCHASE
- ${hasPixel ? "Pixel ist verbunden — nutze OUTCOME_SALES fuer MOFU/BOFU Kampagnen" : "KEIN Pixel — verwende OUTCOME_TRAFFIC (kein Conversion-Tracking moeglich)"}`;

  try {
    const result = await trackedGeminiGenerateJSON<SmartCampaignSettings>(
      gemini,
      CAMPAIGN_SETTINGS_SYSTEM_PROMPT,
      userPrompt,
      { clientId, operationType: "campaign_intelligence" },
    );

    if (result) {
      // ── Budget Pacing ──
      // Check how much of the monthly budget has been spent this month
      const now = new Date();
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
      const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
      const dayOfMonth = now.getDate();
      const daysRemaining = daysInMonth - dayOfMonth + 1; // Including today

      const monthlySpend = await prisma.adPerformance.aggregate({
        where: {
          clientId,
          importedAt: { gte: monthStart },
        },
        _sum: { spend: true },
      });

      const spentSoFar = monthlySpend._sum.spend ?? 0;
      const budgetRemaining = Math.max(monthlyBudget - spentSoFar, 0);
      const idealDailyBudget = daysRemaining > 0 ? budgetRemaining / daysRemaining : 0;

      // Count active campaigns to distribute remaining budget
      const activeCampaignCount = await prisma.campaign.count({
        where: { clientId, status: { in: ["DEPLOYED", "PUBLISHED", "PAUSED"] } },
      });
      const campaignSlots = Math.max(activeCampaignCount + 1, 1); // +1 for the new campaign
      const maxDailyPerCampaign = idealDailyBudget / campaignSlots;

      // Apply pacing constraints
      const pacedBudget = Math.min(
        result.dailyBudget || 10,
        maxDailyPerCampaign,
        monthlyBudget / 10, // Never more than 10% of monthly in one campaign
      );
      result.dailyBudget = Math.max(pacedBudget, 5); // Minimum 5€
      result.linkUrl = linkUrl;
      result.hasPixel = hasPixel;

      // Ensure conversionEvent is set based on funnel stage if AI didn't return it
      if (!result.conversionEvent) {
        const fs = (creative.funnelStage || "BOFU").toUpperCase();
        if (fs.includes("TOFU")) result.conversionEvent = "VIEW_CONTENT";
        else if (fs.includes("MOFU")) result.conversionEvent = hasPixel ? "ADD_TO_CART" : undefined;
        else result.conversionEvent = hasPixel ? "PURCHASE" : undefined;
      }

      // If no pixel, force traffic objective (can't optimize for conversions without pixel)
      if (!hasPixel && (result.objective === "OUTCOME_SALES" || result.objective === "OUTCOME_LEADS")) {
        result.objective = "OUTCOME_TRAFFIC";
        result.reasoning += " [Kein Pixel: Objective auf TRAFFIC geaendert — ohne Pixel kein Conversion-Tracking.]";
      }

      // Add pacing info to reasoning
      if (spentSoFar > 0) {
        const pacePercent = Math.round((spentSoFar / monthlyBudget) * 100);
        const idealPercent = Math.round((dayOfMonth / daysInMonth) * 100);
        result.reasoning += ` [Pacing: ${pacePercent}% Budget verbraucht am Tag ${dayOfMonth}/${daysInMonth} (ideal: ${idealPercent}%). ${daysRemaining} Tage verbleibend, ${budgetRemaining.toFixed(0)}€ übrig.]`;
      }

      // Save as template for future reuse
      await prisma.campaignSettingsTemplate.upsert({
        where: { clientId_funnelStage: { clientId, funnelStage: creative.funnelStage || "BOFU" } },
        create: {
          clientId,
          funnelStage: creative.funnelStage || "BOFU",
          campaignType: creative.campaignType,
          objective: result.objective,
          dailyBudget: result.dailyBudget,
          bidStrategy: result.bidStrategy,
          costCapAmount: result.costCapAmount,
          targeting: JSON.stringify(result.targeting),
          placements: typeof result.placements === "string" ? result.placements : JSON.stringify(result.placements),
          reasoning: result.reasoning,
          basedOnData: JSON.stringify({ contextLength: context.length, hasStrategy: !!strategy, monthlyBudget }),
        },
        update: {
          objective: result.objective,
          dailyBudget: result.dailyBudget,
          bidStrategy: result.bidStrategy,
          costCapAmount: result.costCapAmount,
          targeting: JSON.stringify(result.targeting),
          placements: typeof result.placements === "string" ? result.placements : JSON.stringify(result.placements),
          reasoning: result.reasoning,
          basedOnData: JSON.stringify({ contextLength: context.length, hasStrategy: !!strategy, monthlyBudget }),
          usageCount: { increment: 1 },
          updatedAt: new Date(),
        },
      });

      console.log(`[CampaignIntelligence] Generated settings for ${client.name}: ${result.objective}, ${result.dailyBudget}€/day, ${result.bidStrategy}`);
      return result;
    }
  } catch (error) {
    console.error(`[CampaignIntelligence] AI generation failed, using fallback:`, error);
  }

  // Fallback: Smart defaults (better than pure hardcoded)
  return getFallbackSettings(client, strategy, creative, linkUrl, monthlyBudget, hasPixel);
}

// ── Fallback Settings (no AI, but still smarter than hardcoded) ──

function getFallbackSettings(
  client: { name: string; businessType: string | null; targetAudience: string | null; geoTargeting?: unknown; geoTargetingScope?: string | null },
  strategy: { budget: number; exactBudget: number | null; targetAudience: string; goal: string | null } | null,
  creative: CreativeForSettings,
  linkUrl: string,
  monthlyBudget: number,
  pixelAvailable = false,
): SmartCampaignSettings {
  const funnelStage = (creative.funnelStage || "BOFU").toUpperCase();
  const dateStr = new Date().toISOString().split("T")[0];
  const dailyBudget = Math.min(Math.max(Math.round(monthlyBudget / 30), 5), 100);

  // With pixel: optimize for conversions. Without pixel: traffic only.
  const objectiveMapWithPixel: Record<string, string> = {
    TOFU: "OUTCOME_TRAFFIC",
    MOFU: "OUTCOME_SALES",
    BOFU: "OUTCOME_SALES",
  };
  const objectiveMapNoPixel: Record<string, string> = {
    TOFU: "OUTCOME_AWARENESS",
    MOFU: "OUTCOME_TRAFFIC",
    BOFU: "OUTCOME_TRAFFIC",
  };
  const objectiveMap = pixelAvailable ? objectiveMapWithPixel : objectiveMapNoPixel;

  // Conversion event mapping per funnel stage
  const conversionEventMap: Record<string, string> = {
    TOFU: "VIEW_CONTENT",
    MOFU: "ADD_TO_CART",
    BOFU: "PURCHASE",
  };

  // Build geo from client settings if available
  const geo = client.geoTargeting as { countries?: string[]; regions?: string[]; cities?: Array<{ key: string; name: string; radius?: number }> } | null;
  const geoLocations: SmartCampaignSettings["targeting"]["geoLocations"] = {};
  if (geo?.cities && geo.cities.length > 0) {
    geoLocations.cities = geo.cities;
  }
  if (geo?.regions && geo.regions.length > 0) {
    geoLocations.regions = geo.regions;
  }
  if (geo?.countries && geo.countries.length > 0) {
    geoLocations.countries = geo.countries;
  }
  // Fallback: if nothing configured, default to DE
  if (!geoLocations.countries && !geoLocations.regions && !geoLocations.cities) {
    geoLocations.countries = ["DE"];
  }

  return {
    campaignName: `${client.name} — ${funnelStage} — ${creative.format} — ${dateStr}`,
    campaignType: "ABO",
    objective: objectiveMap[funnelStage] || "OUTCOME_SALES",
    dailyBudget,
    bidStrategy: "LOWEST_COST",
    targeting: {
      geoLocations,
      ageMin: 18,
      ageMax: 65,
      genders: [0],
      interests: [],
      exclusions: [],
    },
    placements: "AUTOMATIC",
    linkUrl,
    conversionEvent: pixelAvailable ? conversionEventMap[funnelStage] || "PURCHASE" : undefined,
    hasPixel: pixelAvailable,
    reasoning: `Fallback-Settings: ${dailyBudget}€/Tag basierend auf ${monthlyBudget}€ Monatsbudget. ${client.businessType === "local_service" ? "Lokales Unternehmen — Geo-Targeting als Fallback." : "Broad Targeting."} Lowest Cost als Start-Bidding.${pixelAvailable ? ` Pixel verbunden — ${conversionEventMap[funnelStage] || "PURCHASE"} als Conversion Event.` : " Kein Pixel — Traffic-Optimierung."}`,
  };
}

// ── Get or Create Template (with cache check) ──

export async function getOrCreateSettings(
  clientId: string,
  creative: CreativeForSettings,
): Promise<SmartCampaignSettings> {
  // Check if we have a recent, performing template
  const template = await prisma.campaignSettingsTemplate.findUnique({
    where: { clientId_funnelStage: { clientId, funnelStage: creative.funnelStage || "BOFU" } },
  });

  const sevenDaysAgo = new Date();
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

  // Reuse template if: exists, recent, and performing OK (or not yet scored)
  if (template && template.updatedAt > sevenDaysAgo) {
    const score = template.performanceScore;
    if (score === null || score >= 40) {
      console.log(`[CampaignIntelligence] Reusing cached template for ${creative.funnelStage || "BOFU"} (score: ${score ?? "unrated"})`);

      // Resolve link URL fresh
      const client = await prisma.client.findUnique({
        where: { id: clientId },
        select: { name: true, website: true, funnelUrlTofu: true, funnelUrlMofu: true, funnelUrlBofu: true },
      });

      const funnelStage = (creative.funnelStage || "BOFU").toUpperCase();
      let linkUrl = creative.websiteUrl || "";
      if (!linkUrl && client) {
        if (funnelStage === "TOFU" && client.funnelUrlTofu) linkUrl = client.funnelUrlTofu;
        else if (funnelStage === "MOFU" && client.funnelUrlMofu) linkUrl = client.funnelUrlMofu;
        else if (funnelStage === "BOFU" && client.funnelUrlBofu) linkUrl = client.funnelUrlBofu;
        else linkUrl = client.funnelUrlBofu || client.funnelUrlMofu || client.funnelUrlTofu || client.website || "";
      }

      // Increment usage
      await prisma.campaignSettingsTemplate.update({
        where: { id: template.id },
        data: { usageCount: { increment: 1 } },
      });

      return {
        campaignName: template.reasoning ? `${client?.name || clientId.slice(0, 8)} — ${funnelStage} — ${creative.format || "Ad"} — ${new Date().toISOString().split("T")[0]}` : "",
        campaignType: "ABO",
        objective: template.objective,
        dailyBudget: template.dailyBudget,
        bidStrategy: template.bidStrategy as SmartCampaignSettings["bidStrategy"],
        costCapAmount: template.costCapAmount || undefined,
        targeting: JSON.parse(template.targeting || "{}"),
        placements: template.placements === "AUTOMATIC" ? "AUTOMATIC" : JSON.parse(template.placements || '"AUTOMATIC"'),
        linkUrl,
        reasoning: template.reasoning,
      };
    }
  }

  // Generate fresh settings
  return generateCampaignSettings(clientId, creative);
}

// ── Update Template Performance Score ──

export async function updateTemplatePerformance(clientId: string): Promise<void> {
  const templates = await prisma.campaignSettingsTemplate.findMany({
    where: { clientId, isActive: true },
  });

  for (const template of templates) {
    // Find campaigns using this template's funnel stage
    const recentPerf = await prisma.adPerformance.findMany({
      where: {
        clientId,
        importedAt: { gte: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000) },
        creative: { funnelStage: template.funnelStage },
      },
      select: { roas: true, ctr: true, cpc: true, spend: true, conversions: true },
    });

    if (recentPerf.length < 3) continue; // Not enough data

    const avgRoas = recentPerf.reduce((s, p) => s + p.roas, 0) / recentPerf.length;
    const avgCtr = recentPerf.reduce((s, p) => s + p.ctr, 0) / recentPerf.length;
    const totalSpend = recentPerf.reduce((s, p) => s + p.spend, 0);
    const totalConversions = recentPerf.reduce((s, p) => s + p.conversions, 0);

    // Score 0-100 based on multiple factors
    let score = 50; // baseline
    if (avgRoas > 2.0) score += 20;
    else if (avgRoas > 1.0) score += 10;
    else if (avgRoas < 0.5) score -= 20;

    if (avgCtr > 2.0) score += 15;
    else if (avgCtr > 1.0) score += 5;
    else if (avgCtr < 0.9) score -= 15;

    if (totalConversions > 10) score += 10;
    if (totalSpend > 0 && totalConversions === 0) score -= 25;

    score = Math.max(0, Math.min(100, score));

    await prisma.campaignSettingsTemplate.update({
      where: { id: template.id },
      data: { performanceScore: score },
    });

    console.log(`[CampaignIntelligence] Template ${template.funnelStage} score updated: ${score}/100 (ROAS: ${avgRoas.toFixed(2)}, CTR: ${avgCtr.toFixed(2)}%)`);
  }
}

// ── Smart Campaign Reuse ──

/**
 * Evaluate whether a new creative should go into an existing campaign
 * or if a new campaign should be created.
 *
 * Logic:
 * - Find active campaigns for same client + objective + funnel stage
 * - If a suitable campaign exists with <5 ad sets → REUSE_ADD_ADSET
 * - If ad set with same targeting exists and has <6 ads → REUSE_ADD_AD
 * - Otherwise → CREATE_NEW
 *
 * Meta best practices:
 * - Campaigns accumulate learning data — reuse is usually better
 * - 3-5 ad sets per CBO campaign is optimal
 * - Adding ads to existing ad set doesn't reset learning
 * - New ad sets may trigger partial re-learning
 */
export async function evaluateCampaignReuse(
  clientId: string,
  settings: SmartCampaignSettings,
  funnelStage: string,
): Promise<CampaignReuseDecision> {
  try {
    // Find campaigns matching objective + funnel stage (including PLANNED to prevent duplicates)
    const existingCampaigns = await prisma.campaign.findMany({
      where: {
        clientId,
        status: { in: ["PLANNED", "DEPLOYED", "PUBLISHED", "PAUSED"] },
        objective: settings.objective,
        funnelStage: funnelStage.toUpperCase(),
      },
      include: {
        adSets: {
          select: {
            id: true,
            metaAdSetId: true,
            targeting: true,
            _count: { select: { creatives: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    if (existingCampaigns.length === 0) {
      return {
        action: "CREATE_NEW",
        reasoning: "Keine bestehende Kampagne mit passendem Objective und Funnel-Stage gefunden.",
      };
    }

    // Separate deployable (have Meta IDs) from planned-only campaigns
    const deployableCampaigns = existingCampaigns.filter(c => c.metaCampaignId !== null);
    const plannedOnly = existingCampaigns.length > 0 && deployableCampaigns.length === 0;

    if (plannedOnly) {
      return {
        action: "CREATE_NEW",
        reasoning: `${existingCampaigns.length} PLANNED-Kampagne(n) existieren für ${funnelStage}, aber keine ist auf Meta deployed. Bitte zuerst deployen.`,
      };
    }

    // Pick the most recent deployable campaign that isn't full
    for (const campaign of deployableCampaigns) {
      const adSetCount = campaign.adSets.length;

      // Check if we can add to an existing ad set (same targeting, <6 ads)
      for (const adSet of campaign.adSets) {
        const adCount = adSet._count.creatives;
        if (adCount < 6) {
          return {
            action: "REUSE_ADD_AD",
            existingCampaignId: campaign.id,
            metaCampaignId: campaign.metaCampaignId!,
            existingAdSetId: adSet.id,
            metaAdSetId: adSet.metaAdSetId || undefined,
            reasoning: `Bestehende Kampagne "${campaign.name}" hat Ad Set mit ${adCount} Ads — füge neue Ad hinzu (max 6). Kampagnen-Learnings bleiben erhalten.`,
          };
        }
      }

      // Can we add a new ad set? (< 5 ad sets for CBO, < 3 for ABO)
      const maxAdSets = campaign.campaignType === "CBO" ? 5 : 3;
      if (adSetCount < maxAdSets) {
        return {
          action: "REUSE_ADD_ADSET",
          existingCampaignId: campaign.id,
          metaCampaignId: campaign.metaCampaignId!,
          reasoning: `Bestehende Kampagne "${campaign.name}" hat ${adSetCount}/${maxAdSets} Ad Sets — neues Ad Set wird hinzugefügt. Kampagnen-Learnings bleiben erhalten.`,
        };
      }
    }

    // All deployable campaigns are full
    return {
      action: "CREATE_NEW",
      reasoning: `${deployableCampaigns.length} bestehende Kampagne(n), aber alle voll (max Ad Sets/Ads erreicht). Neue Kampagne wird erstellt.`,
    };
  } catch (error) {
    console.warn("[CampaignIntelligence] Reuse evaluation failed, creating new:", error);
    return {
      action: "CREATE_NEW",
      reasoning: "Fehler bei Kampagnen-Bewertung — sicherheitshalber neue Kampagne.",
    };
  }
}
