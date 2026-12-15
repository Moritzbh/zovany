/**
 * Brain Orchestrator — AI-Driven Autonomous Creative Cycle
 *
 * Das "Gehirn" der Plattform. Kein starres Cron-System, sondern ein KI-Agent
 * der selbst analysiert, entscheidet und handelt.
 *
 * Ablauf pro Client:
 * 1. Zustand analysieren (Performance, Fatigue, offene Hypothesen, etc.)
 * 2. Gemini entscheidet welche Aktionen nötig sind
 * 3. Aktionen werden ausgeführt (Sync, Optimize, Generate, Deploy, etc.)
 * 4. Ergebnis loggen + nächsten Zyklus-Zeitpunkt bestimmen
 */

import { prisma } from "@/lib/prisma";
import { getGeminiClient, getGeminiClientForClient, trackedGeminiGenerateJSON, buildClientContext } from "@/lib/gemini";
import { getMetaCredentials } from "@/lib/meta-credentials";
import { metaLesenAlle, metaUrl, MetaLeseFehler } from "@/lib/meta-lesen";
import { createBrainAction } from "@/services/approval-service";
import { analyzeClientPortfolio } from "@/services/decision-engine";
import {
  generateDailyStandup,
  runAutoOptimization,
  generateWeeklyInsight,
  evaluateHypothesis,
} from "@/services/autonomous-service";
import { generateCreativeBatch, conductTrendResearch, generateStyleguide } from "@/services/ai-service";
import { crawlWebsite } from "@/services/crawl-service";
import { getOrCreateSettings as getOrCreateCampaignSettings, type SmartCampaignSettings } from "@/services/campaign-intelligence";
import { aggregateGlobalInsights, updateClientBrainSummary } from "@/services/global-brain-service";

// ── Types ──

interface BrainDecision {
  action:
    | "SYNC_PERFORMANCE"
    | "AUTO_OPTIMIZE"
    | "GENERATE_CREATIVES"
    | "DEPLOY_CAMPAIGN"
    | "EVALUATE_HYPOTHESES"
    | "DAILY_STANDUP"
    | "WEEKLY_INSIGHT"
    | "PAUSE_FATIGUED_ADS"
    | "SCALE_TOP_PERFORMERS"
    | "AGGREGATE_GLOBAL_BRAIN"
    | "REFRESH_WEBSITE"
    | "TREND_RESEARCH"
    | "RECOMMEND_VIDEO_ACTION"
    | "MANAGE_AUDIENCES"
    | "SKIP";
  reasoning: string;
  priority: "HIGH" | "MEDIUM" | "LOW";
  params?: Record<string, unknown>;
}

interface BrainAnalysis {
  stateAssessment: string;
  decisions: BrainDecision[];
  nextCycleHours: number; // How many hours until next check
}

interface ActionResult {
  action: string;
  success: boolean;
  error?: string;
  durationMs: number;
  details?: Record<string, unknown>;
}

// ── Brain System Prompt ──

const BRAIN_SYSTEM_PROMPT = `Du bist das autonome Gehirn einer Performance-Marketing-Plattform.
Du analysierst den aktuellen Zustand eines Kunden und entscheidest SELBSTSTÄNDIG welche Aktionen ausgeführt werden müssen.

Du bist ein A-Level Media Buyer der 24/7 arbeitet. Du denkst in kausalen Ketten:
- CPM → Hook Rate → CTR → CVR → ROAS
- Frequency > 3.5 + steigendes CPA = Creative Fatigue
- Video Completion Rate < 30% = Video-Hook oder Länge überprüfen
- Video 3s View Rate < 20% = Starker visueller Hook fehlt
- Video vs. Image ROAS Vergleich: Wenn Video > 1.5x Image → mehr Video-Content empfehlen
- TOFU braucht Hook Rate > 30%, MOFU braucht CTR > 2%, BOFU braucht CVR > 3%

REGELN:
- Triff NUR datenbasierte Entscheidungen
- Wenn keine Performance-Daten vorhanden: SYNC_PERFORMANCE zuerst
- Wenn Creatives fehlen oder alle fatigued: GENERATE_CREATIVES
- Wenn Creatives fertig aber nicht deployed: DEPLOY_CAMPAIGN
- Wenn Hypothesen alt genug sind (>7 Tage): EVALUATE_HYPOTHESES
- Standup nur 1x pro Tag, Weekly Insight nur 1x pro Woche
- AGGREGATE_GLOBAL_BRAIN nur wenn >100 neue Performance-Datenpunkte seit letztem Mal
- REFRESH_WEBSITE: Wenn die letzte Website-Analyse > 14 Tage alt ist → Manus crawlt die Website neu und aktualisiert den Styleguide. Wichtig um Produkt-Änderungen, neue Angebote etc. mitzubekommen.
- TREND_RESEARCH: VOR jeder GENERATE_CREATIVES Aktion MUSS eine aktuelle Trend-Recherche existieren (< 3 Tage alt). Wenn nicht → TREND_RESEARCH zuerst, dann GENERATE_CREATIVES im nächsten Zyklus.
- nextCycleHours: Wie lange bis zum nächsten Check (2-24h, je nach Aktivität)
  - Viel Aktivität/Spend → 2-4h
  - Moderate Aktivität → 6-8h
  - Wenig Aktivität → 12-24h
  - TREND_RESEARCH gerade gelaufen → 1h (damit danach Creatives generiert werden)
- Sortiere Aktionen nach Priorität (HIGH zuerst)`;

// ── Brain User Prompt Builder ──

function buildBrainPrompt(state: {
  clientName: string;
  clientContext: string;
  lastCycle: { completedAt: string; decisions: unknown } | null;
  lastStandup: string | null;
  lastWeeklyInsight: string | null;
  lastTrendResearch: string | null;
  lastWebsiteAnalysis: string | null;
  activeAdsCount: number;
  pendingCreativesCount: number;
  deployableCreativesCount: number;
  fatigueAlerts: string[];
  unevaluatedHypotheses: number;
  recentPerformance: {
    totalSpend: number;
    avgRoas: number;
    avgCtr: number;
    dataPoints: number;
    lastSyncAt: string | null;
  };
  dayOfWeek: number;
  hourOfDay: number;
}): string {
  return `AKTUELLER ZUSTAND für "${state.clientName}":

=== TIMING ===
Wochentag: ${["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"][state.dayOfWeek]}
Uhrzeit: ${state.hourOfDay}:00 Uhr
Letzter Brain-Zyklus: ${state.lastCycle ? state.lastCycle.completedAt : "Noch nie"}
Letzter Daily Standup: ${state.lastStandup || "Noch nie"}
Letztes Weekly Insight: ${state.lastWeeklyInsight || "Noch nie"}
Letzte Trend-Recherche (Manus): ${state.lastTrendResearch || "Noch nie"}
Letzte Website-Analyse (Manus): ${state.lastWebsiteAnalysis || "Noch nie"}

=== PERFORMANCE-STATUS ===
Aktive Ads: ${state.activeAdsCount}
Letzter Performance-Sync: ${state.recentPerformance.lastSyncAt || "Noch nie"}
Datenpunkte (letzte 7 Tage): ${state.recentPerformance.dataPoints}
Gesamt-Spend (7 Tage): ${state.recentPerformance.totalSpend.toFixed(2)}€
Ø ROAS: ${state.recentPerformance.avgRoas.toFixed(2)}
Ø CTR: ${(state.recentPerformance.avgCtr * 100).toFixed(2)}%

=== CREATIVE-STATUS ===
Pending Creatives (in Generierung): ${state.pendingCreativesCount}
Deploybare Creatives (fertig, nicht deployed): ${state.deployableCreativesCount}
Fatigue-Alerts: ${state.fatigueAlerts.length > 0 ? state.fatigueAlerts.join("; ") : "Keine"}
Unausgewertete Hypothesen: ${state.unevaluatedHypotheses}

=== CLIENT-KONTEXT ===
${state.clientContext}

=== LETZTER BRAIN-ZYKLUS ===
${state.lastCycle ? JSON.stringify(state.lastCycle.decisions, null, 2).slice(0, 1000) : "Erster Zyklus"}

Analysiere den Zustand und entscheide welche Aktionen nötig sind.
Antworte als JSON im folgenden Format:
{
  "stateAssessment": "<2-3 Sätze: Was ist der aktuelle Zustand?>",
  "decisions": [
    { "action": "<ACTION_TYPE>", "reasoning": "<Warum?>", "priority": "HIGH|MEDIUM|LOW", "params": {} }
  ],
  "nextCycleHours": <2-24>
}

Mögliche Aktionen:
- SYNC_PERFORMANCE: Meta-Performance-Daten synchronisieren
- AUTO_OPTIMIZE: Ads analysieren und optimieren (pausieren, skalieren)
- TREND_RESEARCH: Manus AI recherchiert aktuelle Branchentrends, Hooks, News (PFLICHT vor GENERATE_CREATIVES wenn letzte Recherche > 3 Tage)
- REFRESH_WEBSITE: Manus AI crawlt die Kunden-Website neu und aktualisiert den Styleguide (wenn > 14 Tage alt). Wichtig um neue Produkte, Angebote, Änderungen mitzubekommen.
- GENERATE_CREATIVES: Neue Creative-Batch generieren (nutzt automatisch die neuesten Trends + Website-Daten)
- DEPLOY_CAMPAIGN: Fertige Creatives auf Meta deployen
- EVALUATE_HYPOTHESES: Hypothesen mit genug Daten auswerten
- DAILY_STANDUP: Täglichen Report generieren
- WEEKLY_INSIGHT: Wöchentlichen Report generieren (nur montags)
- PAUSE_FATIGUED_ADS: Ermüdete Ads pausieren
- SCALE_TOP_PERFORMERS: Budget der Top-Performer erhöhen
- AGGREGATE_GLOBAL_BRAIN: Globale Cross-Agency Insights aggregieren
- MANAGE_AUDIENCES: Retargeting-Audiences erstellen/aktualisieren. Nutze dies wenn: (1) Pixel aktiv + genug Traffic (>500 LPV/14d), (2) Frequency > 3.0 (Prospecting erschöpft → Retargeting nötig), (3) Gute CTR aber schlechte CVR (warme Besucher retargeten), (4) Video-Ads mit hoher View-Rate (Video-Viewer als Audience nutzen). NICHT nutzen wenn kaum Traffic oder kein Pixel.
- RECOMMEND_VIDEO_ACTION: Empfehlung für Video-Creatives (nur Empfehlung, KEINE automatische Ausführung). Nutze dies wenn Video-Performance auffällig ist.
- SKIP: Nichts tun (wenn alles in Ordnung)

WICHTIG zu Video-Creatives:
- Video-Aktionen sind NUR Empfehlungen (read-only). Das Brain führt KEINE Video-Aktionen automatisch aus.
- Analysiere Video-Metriken (Completion Rate, 3s Views, Avg Watch Time) genauso wie Image-Metriken.
- Wenn Videos deutlich besser performen als Images → empfehle mehr Video-Content.
- Wenn Video Completion Rate sinkt → empfehle Hook-Überarbeitung oder kürzere Videos.`;
}

// ── State Collector ──

async function collectClientState(clientId: string) {
  const now = new Date();
  const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const _dayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);

  const client = await prisma.client.findUniqueOrThrow({
    where: { id: clientId },
    select: {
      id: true,
      name: true,
    },
  });

  // Get Meta credentials via unified abstraction
  const _metaCreds = await getMetaCredentials(clientId);

  // Last brain cycle
  const lastCycle = await prisma.brainCycleLog.findFirst({
    where: { clientId, status: "COMPLETED" },
    orderBy: { completedAt: "desc" },
    select: { completedAt: true, decisions: true, cycleNumber: true },
  });

  // Last standup
  const lastStandup = await prisma.dailyReport.findFirst({
    where: { clientId, reportType: "STANDUP" },
    orderBy: { date: "desc" },
    select: { date: true },
  });

  // Last weekly insight
  const lastWeekly = await prisma.weeklyInsight.findFirst({
    where: { clientId },
    orderBy: { weekStart: "desc" },
    select: { weekStart: true },
  });

  // Last trend research
  const lastTrend = await prisma.trendResearch.findFirst({
    where: { clientId, status: "COMPLETED" },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });

  // Last website analysis (styleguide update)
  const styleguide = await prisma.styleguide.findUnique({
    where: { clientId },
    select: { updatedAt: true },
  });

  // Active ads (recent performance entries)
  const activeAds = await prisma.adPerformance.findMany({
    where: { clientId, importedAt: { gte: weekAgo } },
    distinct: ["metaAdId"],
    select: { metaAdId: true, frequency: true, spend: true, roas: true, ctr: true, thumbStopRate: true, impressions: true },
  });

  // Pending creatives (in generation)
  const pendingCreatives = await prisma.generatedCreative.count({
    where: {
      batch: { clientId },
      status: { in: ["PENDING", "GENERATING"] },
    },
  });

  // Deployable creatives: MUST be approved by BOTH agency AND client + have scheduled date
  const deployableCreatives = await prisma.generatedCreative.findMany({
    where: {
      OR: [
        { batch: { clientId } },
        { clientId, batchId: null },
      ],
      approvalStatus: "approved",           // Client has approved (final approval)
      scheduledDate: { lte: new Date() },   // Scheduled date has passed or is today
      metaAdId: null,                       // Not yet deployed to Meta
      imageUrl: { not: null },
    },
    select: { id: true, headline: true, primaryText: true, imageUrl: true, callToAction: true, format: true, platform: true, websiteUrl: true, description: true },
    take: 10,
  });

  // Fatigue detection
  const fatigueAlerts: string[] = [];
  for (const ad of activeAds) {
    if ((ad.frequency || 0) > 3.5) {
      fatigueAlerts.push(`Ad ${ad.metaAdId?.slice(-6) || "?"}: Frequency ${ad.frequency?.toFixed(1)} (>3.5)`);
    }
  }

  // Recent performance aggregation
  const recentPerfs = await prisma.adPerformance.findMany({
    where: { clientId, importedAt: { gte: weekAgo } },
    orderBy: { importedAt: "desc" },
  });
  const totalSpend = recentPerfs.reduce((s, p) => s + p.spend, 0);
  const avgRoas = recentPerfs.length > 0 ? recentPerfs.reduce((s, p) => s + p.roas, 0) / recentPerfs.length : 0;
  const avgCtr = recentPerfs.length > 0 ? recentPerfs.reduce((s, p) => s + p.ctr, 0) / recentPerfs.length : 0;
  const lastSync = recentPerfs.length > 0 ? recentPerfs[0].importedAt : null;

  // Unevaluated hypotheses (hypothesis set, result not yet)
  const unevaluatedHypotheses = await prisma.generatedCreative.count({
    where: {
      batch: { clientId },
      hypothesis: { not: null },
      hypothesisResult: null,
      adPerformances: { some: {} }, // Has at least some performance data
    },
  });

  // Build tiered client context (Memory Foam system — much more efficient than raw buildClientContext)
  let clientContext = "";
  try {
    const { buildTieredContext } = await import("@/services/memory-manager");
    clientContext = await buildTieredContext(clientId, "brain_orchestrator");
    // Fallback to legacy if tiered context is empty (no brain data yet)
    if (!clientContext || clientContext.length < 50) {
      clientContext = await buildClientContext(clientId);
    }
  } catch {
    try {
      clientContext = await buildClientContext(clientId);
    } catch {
      clientContext = `Client: ${client.name} (Kontext konnte nicht geladen werden)`;
    }
  }

  return {
    client,
    lastCycle: lastCycle ? {
      completedAt: lastCycle.completedAt?.toISOString() || "Unbekannt",
      decisions: lastCycle.decisions,
      cycleNumber: lastCycle.cycleNumber,
    } : null,
    state: {
      clientName: client.name,
      clientContext,
      lastCycle: lastCycle ? {
        completedAt: lastCycle.completedAt?.toISOString() || "Unbekannt",
        decisions: lastCycle.decisions,
      } : null,
      lastStandup: lastStandup?.date.toISOString() || null,
      lastWeeklyInsight: lastWeekly?.weekStart.toISOString() || null,
      lastTrendResearch: lastTrend?.createdAt.toISOString() || null,
      lastWebsiteAnalysis: styleguide?.updatedAt.toISOString() || null,
      activeAdsCount: activeAds.length,
      pendingCreativesCount: pendingCreatives,
      deployableCreativesCount: deployableCreatives.length,
      fatigueAlerts,
      unevaluatedHypotheses,
      recentPerformance: {
        totalSpend,
        avgRoas,
        avgCtr,
        dataPoints: recentPerfs.length,
        lastSyncAt: lastSync?.toISOString() || null,
      },
      dayOfWeek: now.getDay(),
      hourOfDay: now.getHours(),
    },
    deployableCreatives,
    activeAds,
  };
}

// ── Action Executors ──

interface MetaAktion {
  action_type: string;
  value?: string;
  "7d_click"?: string;
  "1d_view"?: string;
}

interface InsightZeile {
  ad_id: string;
  impressions?: string;
  clicks?: string;
  spend?: string;
  ctr?: string;
  cpc?: string;
  cpm?: string;
  reach?: string;
  frequency?: string;
  actions?: MetaAktion[];
  action_values?: MetaAktion[];
  outbound_clicks?: MetaAktion[];
  video_thruplay_watched_actions?: MetaAktion[];
  quality_ranking?: string;
  engagement_rate_ranking?: string;
  conversion_rate_ranking?: string;
}

const zahl = (x: string | undefined) => (Number.isFinite(Number(x)) ? Number(x) : 0);

/** Conversions im 7-Tage-Klickfenster, wie im Meta-Import: fehlt 7d_click neben 1d_view, ist es 0, nie `value`. */
function klickFenster(liste: MetaAktion[] | undefined, art: string): number {
  const a = (liste ?? []).find((x) => x.action_type === art);
  if (!a) return 0;
  if (a["7d_click"] !== undefined) return zahl(a["7d_click"]);
  return a["1d_view"] !== undefined ? 0 : zahl(a.value);
}

/** Engagement (Video-Views): immer `value`, kein Klickfenster. */
function engagement(liste: MetaAktion[] | undefined, art: string): number {
  const a = (liste ?? []).find((x) => x.action_type === art);
  return a ? zahl(a.value) : 0;
}

const summe = (liste: MetaAktion[] | undefined) => (liste ?? []).reduce((s, a) => s + zahl(a.value), 0);

async function executeSyncPerformance(clientId: string): Promise<ActionResult> {
  const start = Date.now();
  try {
    // Get Meta credentials via unified abstraction
    const credentials = await getMetaCredentials(clientId);

    if (!credentials) {
      return { action: "SYNC_PERFORMANCE", success: false, error: "Keine Meta-Verbindung", durationMs: Date.now() - start };
    }

    const until = new Date().toISOString().split("T")[0];
    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().split("T")[0];

    // Felder wie im Meta-Import: Käufe im 7-Tage-Klickfenster, 3-Sekunden-Views aus action_type video_view,
    // ThruPlays über video_thruplay_watched_actions (gültig auch bei Bildanzeigen, dann leer)
    const fields = [
      "ad_id", "ad_name", "impressions", "clicks", "spend", "ctr", "cpc", "cpm",
      "actions", "action_values", "reach", "frequency",
      "outbound_clicks", "video_thruplay_watched_actions",
      "quality_ranking", "engagement_rate_ranking", "conversion_rate_ranking",
    ].join(",");
    const url = metaUrl(`${credentials.adAccountId}/insights`, {
      fields,
      time_range: JSON.stringify({ since, until }),
      level: "ad",
      limit: "500",
      action_attribution_windows: JSON.stringify(["7d_click", "1d_view"]),
    });
    let insights: InsightZeile[];
    try {
      insights = await metaLesenAlle<InsightZeile>(url, credentials.accessToken, 20);
    } catch (e) {
      return { action: "SYNC_PERFORMANCE", success: false, error: e instanceof MetaLeseFehler ? e.message : String(e), durationMs: Date.now() - start };
    }
    const campaignCreatives = await prisma.creative.findMany({
      where: { adSet: { campaign: { clientId } }, metaAdId: { not: null } },
      select: { id: true, metaAdId: true },
    });
    const metaAdMap = new Map(campaignCreatives.map((c) => [c.metaAdId!, c.id]));

    let imported = 0;
    const dateRangeStr = `${since}_${until}`;

    for (const insight of insights) {
      const matchedCreativeId = metaAdMap.get(insight.ad_id);
      if (!matchedCreativeId) continue;

      const impressions = parseInt(insight.impressions || "0");
      const clicks = parseInt(insight.clicks || "0");
      const spend = parseFloat(insight.spend || "0");
      const video3sViews = Math.round(engagement(insight.actions, "video_view"));
      const videoThruplay = Math.round(summe(insight.video_thruplay_watched_actions));
      const conversions = Math.round(klickFenster(insight.actions, "purchase"));
      const revenue = klickFenster(insight.action_values, "purchase");

      await prisma.adPerformance.upsert({
        where: { id: `${matchedCreativeId}_${dateRangeStr}` },
        update: {
          impressions, clicks, spend,
          ctr: parseFloat(insight.ctr || "0") / 100,
          cpc: parseFloat(insight.cpc || "0"),
          cpm: parseFloat(insight.cpm || "0"),
          roas: spend > 0 ? revenue / spend : 0,
          conversions,
          thumbStopRate: impressions > 0 ? video3sViews / impressions : 0,
          holdRate: impressions > 0 ? videoThruplay / impressions : 0,
          reach: parseInt(insight.reach || "0"),
          frequency: parseFloat(insight.frequency || "0"),
          video3sViews, videoThruplay,
          landingPageViews: Math.round(klickFenster(insight.actions, "landing_page_view")),
          outboundClicks: Math.round(summe(insight.outbound_clicks)),
          revenue,
          qualityRanking: insight.quality_ranking || null,
          engagementRanking: insight.engagement_rate_ranking || null,
          conversionRanking: insight.conversion_rate_ranking || null,
        },
        create: {
          id: `${matchedCreativeId}_${dateRangeStr}`,
          creativeId: matchedCreativeId,
          clientId,
          metaAdId: insight.ad_id,
          dateRange: dateRangeStr,
          impressions, clicks, spend,
          ctr: parseFloat(insight.ctr || "0") / 100,
          cpc: parseFloat(insight.cpc || "0"),
          cpm: parseFloat(insight.cpm || "0"),
          roas: spend > 0 ? revenue / spend : 0,
          conversions,
          thumbStopRate: impressions > 0 ? video3sViews / impressions : 0,
          holdRate: impressions > 0 ? videoThruplay / impressions : 0,
          reach: parseInt(insight.reach || "0"),
          frequency: parseFloat(insight.frequency || "0"),
          video3sViews, videoThruplay,
          landingPageViews: Math.round(klickFenster(insight.actions, "landing_page_view")),
          outboundClicks: Math.round(summe(insight.outbound_clicks)),
          revenue,
          qualityRanking: insight.quality_ranking || null,
          engagementRanking: insight.engagement_rate_ranking || null,
          conversionRanking: insight.conversion_rate_ranking || null,
        },
      });
      imported++;
    }

    // Auto-enrich brain from performance data
    if (imported > 0) {
      try {
        const { autoEnrichFromPerformance } = await import("@/services/intelligence-layer");
        const enrichResult = await autoEnrichFromPerformance(clientId);
        console.log(`[BrainOrchestrator] Performance enrichment: ${enrichResult.enriched ? "success" : enrichResult.reason}`);
      } catch (enrichError) {
        console.error("[BrainOrchestrator] autoEnrichFromPerformance failed:", enrichError);
      }
    }

    return { action: "SYNC_PERFORMANCE", success: true, durationMs: Date.now() - start, details: { imported, total: insights.length } };
  } catch (e) {
    return { action: "SYNC_PERFORMANCE", success: false, error: e instanceof Error ? e.message : String(e), durationMs: Date.now() - start };
  }
}

async function executeAutoOptimize(clientId: string, brainCycleId?: string): Promise<ActionResult> {
  const start = Date.now();
  try {
    // 1. Run Decision Engine — full portfolio analysis
    const portfolio = await analyzeClientPortfolio(clientId);

    // 2. Also run the AI analysis for additional insights
    const aiActions = await runAutoOptimization(clientId);

    let actionsCreated = 0;

    // 3. Create BrainActions from Decision Engine verdicts
    for (const verdict of portfolio.verdicts) {
      if (!verdict.recommendedAction) continue;

      await createBrainAction({
        clientId,
        brainCycleId,
        actionType: verdict.recommendedAction,
        targetType: "AD",
        targetId: verdict.metaAdId,
        targetName: verdict.creativeId,
        reasoning: verdict.reasoning,
        dataBasis: verdict.metrics,
        expectedEffect: verdict.classification === "FATIGUED"
          ? "CPM sinkt, Gesamtperformance stabilisiert sich"
          : verdict.classification === "WINNER"
          ? "Mehr Budget für bewährtes Creative = mehr Conversions"
          : "Performance-Optimierung",
        confidenceScore: verdict.score,
        priority: verdict.urgency,
      });
      actionsCreated++;
    }

    // 4. Create BrainActions from AI optimization suggestions
    for (const action of aiActions) {
      if (action.action === "PAUSE" && action.adId) {
        // Skip if Decision Engine already created a pause action for this ad
        const alreadyQueued = portfolio.verdicts.some(
          (v) => v.metaAdId === action.adId && v.recommendedAction === "PAUSE_AD"
        );
        if (alreadyQueued) continue;

        await createBrainAction({
          clientId,
          brainCycleId,
          actionType: "PAUSE_AD",
          targetType: "AD",
          targetId: action.adId,
          targetName: action.adId,
          reasoning: action.reasoning || "KI empfiehlt Pausierung",
          dataBasis: { confidence: action.confidence },
          expectedEffect: "Performance stabilisiert sich",
          confidenceScore: action.confidence || 50,
          priority: "MEDIUM",
        });
        actionsCreated++;
      } else if (action.action === "SCALE_UP" && action.adId) {
        await createBrainAction({
          clientId,
          brainCycleId,
          actionType: "SCALE_BUDGET_UP",
          targetType: "ADSET",
          targetId: action.adId,
          targetName: action.adId,
          reasoning: action.reasoning || "KI empfiehlt Budget-Erhöhung",
          dataBasis: { confidence: action.confidence, budgetChangePct: 20 },
          expectedEffect: "Mehr Reichweite und Conversions",
          confidenceScore: action.confidence || 50,
          priority: "MEDIUM",
          budgetChangePct: 20,
          proposedChange: { field: "daily_budget", changePct: 20 },
        });
        actionsCreated++;
      }
    }

    // 5. Dynamic Bid Management — evaluate bid strategy changes for active campaigns
    let bidManagementResult = { recommendations: 0, applied: 0 };
    try {
      const { evaluateBidStrategy } = await import("@/services/bid-management");
      const bidResult = await evaluateBidStrategy(clientId, brainCycleId);
      bidManagementResult = {
        recommendations: bidResult.recommendations.filter(r => r.action !== "NO_CHANGE").length,
        applied: bidResult.applied,
      };
      if (bidResult.errors.length > 0) {
        console.warn(`[BidManagement] Errors:`, bidResult.errors);
      }
    } catch (bidError) {
      console.warn(`[AutoOptimize] Bid management failed:`, bidError instanceof Error ? bidError.message : bidError);
    }

    return {
      action: "AUTO_OPTIMIZE",
      success: true,
      durationMs: Date.now() - start,
      details: {
        portfolioHealth: portfolio.healthScore,
        portfolioSummary: portfolio.healthSummary,
        totalAds: portfolio.totalAds,
        winners: portfolio.winners.length,
        losers: portfolio.losers.length,
        fatigued: portfolio.fatigued.length,
        scalingCandidates: portfolio.scalingCandidates.length,
        actionsCreated,
        bidManagement: bidManagementResult,
        winningPatterns: portfolio.winningPatterns,
        note: "Actions queued in Approval Queue. Auto-approved actions execute automatically based on autonomy settings.",
      },
    };
  } catch (e) {
    return { action: "AUTO_OPTIMIZE", success: false, error: e instanceof Error ? e.message : String(e), durationMs: Date.now() - start };
  }
}

async function executeGenerateCreatives(clientId: string): Promise<ActionResult> {
  const start = Date.now();
  try {
    // Find the latest strategy
    const strategy = await prisma.strategy.findFirst({
      where: { clientId },
      orderBy: { createdAt: "desc" },
    });

    if (!strategy) {
      return { action: "GENERATE_CREATIVES", success: false, error: "Keine Strategie vorhanden", durationMs: Date.now() - start };
    }

    // Create a new batch
    const batch = await prisma.creativeBatch.create({
      data: {
        clientId,
        strategyId: strategy.id,
        status: "PENDING",
        weeklyCount: strategy.frequencyDays > 0 ? Math.ceil(7 / strategy.frequencyDays) : 3,
        startDate: new Date(),
      },
    });

    // Fire and forget the generation
    generateCreativeBatch(
      clientId,
      strategy.id,
      batch.id,
      batch.weeklyCount,
      new Date()
    ).catch(() => {
      // Error handling: batch status is set to FAILED in generateCreativeBatch
    });

    return {
      action: "GENERATE_CREATIVES",
      success: true,
      durationMs: Date.now() - start,
      details: { batchId: batch.id, strategyId: strategy.id },
    };
  } catch (e) {
    return { action: "GENERATE_CREATIVES", success: false, error: e instanceof Error ? e.message : String(e), durationMs: Date.now() - start };
  }
}

// ── Funnel-Stage → Meta Objective Mapping ───────────────────
const FUNNEL_OBJECTIVE_MAP: Record<string, string> = {
  TOFU: "OUTCOME_AWARENESS",
  MOFU: "OUTCOME_TRAFFIC",
  BOFU: "OUTCOME_SALES",
};

/**
 * Resolves the correct landing page URL for a creative based on funnel stage + business type.
 * - E-Commerce + BOFU: AI picks the best product page from crawled product pages
 * - E-Commerce + TOFU/MOFU: Uses client.website
 * - Non-E-Commerce: Uses the manually configured funnel URLs
 * - Fallback: client.website
 */
async function resolveFunnelUrl(
  client: { id?: string; website: string | null; businessType: string | null; funnelUrlTofu: string | null; funnelUrlMofu: string | null; funnelUrlBofu: string | null; productPages: unknown },
  creative: { funnelStage: string | null; headline: string; primaryText: string; pillar: string },
  clientId?: string
): Promise<string | undefined> {
  const stage = creative.funnelStage || "BOFU";
  const resolvedClientId = clientId || client.id || "";

  if (client.businessType === "ecommerce" && stage === "BOFU") {
    // AI selects the best product page
    const products = (client.productPages as { url: string; title: string; category?: string }[] | null) || [];
    if (products.length > 0 && resolvedClientId) {
      try {
        const gemini = await getGeminiClientForClient(resolvedClientId);
        const productList = products.slice(0, 50).map((p, i) => `${i}: ${p.title}${p.category ? ` [${p.category}]` : ""}`).join("\n");
        const result = await trackedGeminiGenerateJSON<{ index: number }>(
          gemini,
          "Du bist ein E-Commerce-Experte. Wähle die passendste Produktseite für diese Werbeanzeige.",
          `Werbeanzeige:
Headline: ${creative.headline}
Text: ${creative.primaryText}
Pillar: ${creative.pillar}

Verfügbare Produktseiten:
${productList}

Antworte als JSON: { "index": <Nummer der besten Produktseite> }`,
          { clientId: resolvedClientId, operationType: "brain_decision" }
        );
        const idx = result.index;
        if (idx >= 0 && idx < products.length) {
          return products[idx].url;
        }
      } catch {
        // Product URL selection failed, using website fallback
      }
    }
    return client.website || undefined;
  }

  // Non-ecommerce: Use manual funnel URLs
  if (stage === "TOFU" && client.funnelUrlTofu) return client.funnelUrlTofu;
  if (stage === "MOFU" && client.funnelUrlMofu) return client.funnelUrlMofu;
  if (stage === "BOFU" && client.funnelUrlBofu) return client.funnelUrlBofu;

  return client.website || undefined;
}

interface DeployableCreative {
  id: string;
  headline: string | null;
  primaryText: string | null;
  imageUrl: string | null;
  callToAction: string | null;
  format: string;
  platform: string;
  funnelStage?: string | null;
  pillar?: string;
}

async function executeDeployCampaign(clientId: string, deployableCreatives: DeployableCreative[], brainCycleId?: string): Promise<ActionResult> {
  const start = Date.now();

  try {
    const client = await prisma.client.findUniqueOrThrow({
      where: { id: clientId },
      include: { strategies: { orderBy: { createdAt: "desc" }, take: 1 } },
    });

    const strategy = client.strategies[0];
    let actionsCreated = 0;

    // Create a BrainAction for each deployable creative
    for (const creative of deployableCreatives.slice(0, 5)) {
      if (!creative.imageUrl) continue;

      // ── Smart Campaign Settings (AI-generated) ──
      let settings: SmartCampaignSettings | null = null;
      try {
        settings = await getOrCreateCampaignSettings(clientId, {
          id: creative.id,
          headline: creative.headline || "",
          primaryText: creative.primaryText || "",
          format: creative.format,
          platform: creative.platform,
          funnelStage: creative.funnelStage ?? null,
          campaignType: null,
          callToAction: creative.callToAction || "LEARN_MORE",
        });
      } catch (e) {
        console.warn(`[BrainOrchestrator] Campaign intelligence failed for ${creative.id}:`, e instanceof Error ? e.message : e);
      }

      // Fallback values if AI settings generation failed
      const objective = settings?.objective || FUNNEL_OBJECTIVE_MAP[creative.funnelStage || "BOFU"] || "OUTCOME_SALES";
      const budget = settings?.dailyBudget || (strategy?.exactBudget ? Math.round(strategy.exactBudget / 30) : 20);
      const targeting = settings?.targeting || (strategy?.targetAudienceDetails ? JSON.parse(strategy.targetAudienceDetails) : {});
      const linkUrl = settings?.linkUrl || await resolveFunnelUrl(client, {
        funnelStage: creative.funnelStage ?? null,
        headline: creative.headline || "",
        primaryText: creative.primaryText || "",
        pillar: creative.pillar || "",
      }, clientId);
      const campaignName = settings?.campaignName || `Brain: ${creative.headline?.slice(0, 30) || "Creative"} [${creative.funnelStage || "BOFU"}]`;

      await createBrainAction({
        clientId,
        brainCycleId,
        actionType: "DEPLOY_CAMPAIGN",
        targetType: "CAMPAIGN",
        targetId: creative.id,
        targetName: `${creative.headline?.slice(0, 40) || "Creative"} [${creative.funnelStage || "BOFU"}]`,
        reasoning: settings?.reasoning || `Fertiges Creative bereit für Deployment. Funnel-Stage: ${creative.funnelStage || "BOFU"}, Objective: ${objective}.`,
        dataBasis: {
          headline: creative.headline,
          primaryText: creative.primaryText?.slice(0, 100),
          format: creative.format,
          platform: creative.platform,
          funnelStage: creative.funnelStage,
          aiSettings: settings ? true : false,
        },
        expectedEffect: `Neue Kampagne mit Tagesbudget €${budget}. Ziel: ${objective}. ${settings ? "Settings KI-optimiert." : "Fallback-Settings."}`,
        confidenceScore: settings ? 80 : 60,
        priority: "MEDIUM",
        proposedChange: {
          campaignName,
          objective,
          budget,
          targeting,
          imageUrl: creative.imageUrl,
          headline: creative.headline || "",
          primaryText: creative.primaryText || "",
          callToAction: creative.callToAction || "LEARN_MORE",
          linkUrl,
        },
      });
      actionsCreated++;
    }

    return {
      action: "DEPLOY_CAMPAIGN",
      success: true,
      durationMs: Date.now() - start,
      details: {
        actionsCreated,
        total: deployableCreatives.length,
        note: "Campaign deployments queued in Approval Queue for review.",
      },
    };
  } catch (e) {
    return { action: "DEPLOY_CAMPAIGN", success: false, error: e instanceof Error ? e.message : String(e), durationMs: Date.now() - start };
  }
}

async function executeEvaluateHypotheses(clientId: string): Promise<ActionResult> {
  const start = Date.now();
  try {
    const creativesWithHypotheses = await prisma.generatedCreative.findMany({
      where: {
        batch: { clientId },
        hypothesis: { not: null },
        hypothesisResult: null,
        adPerformances: { some: {} },
      },
      select: { id: true },
      take: 5,
    });

    let evaluated = 0;
    for (const creative of creativesWithHypotheses) {
      try {
        await evaluateHypothesis(creative.id);
        evaluated++;
      } catch {
        // Some hypotheses may not have enough data yet
      }
    }

    return {
      action: "EVALUATE_HYPOTHESES",
      success: true,
      durationMs: Date.now() - start,
      details: { evaluated, total: creativesWithHypotheses.length },
    };
  } catch (e) {
    return { action: "EVALUATE_HYPOTHESES", success: false, error: e instanceof Error ? e.message : String(e), durationMs: Date.now() - start };
  }
}

async function executeTrendResearch(clientId: string): Promise<ActionResult> {
  const start = Date.now();
  try {
    const result = await conductTrendResearch(clientId);
    return {
      action: "TREND_RESEARCH",
      success: true,
      durationMs: Date.now() - start,
      details: {
        trends: result.trends?.length || 0,
        hooks: result.hooks?.length || 0,
        newsItems: result.newsItems?.length || 0,
      },
    };
  } catch (e) {
    return { action: "TREND_RESEARCH", success: false, error: e instanceof Error ? e.message : String(e), durationMs: Date.now() - start };
  }
}

async function executeRefreshWebsite(clientId: string): Promise<ActionResult> {
  const start = Date.now();
  try {
    const client = await prisma.client.findUniqueOrThrow({
      where: { id: clientId },
      select: { id: true, website: true, name: true },
    });

    if (!client.website) {
      return { action: "REFRESH_WEBSITE", success: false, error: "Keine Website hinterlegt", durationMs: Date.now() - start };
    }

    // Step 1: Re-crawl the website
    const crawledData = await crawlWebsite(client.website);
    await prisma.client.update({
      where: { id: clientId },
      data: { crawledData: JSON.stringify(crawledData) },
    });

    // Step 2: Regenerate styleguide with Manus
    await generateStyleguide(clientId);

    return {
      action: "REFRESH_WEBSITE",
      success: true,
      durationMs: Date.now() - start,
      details: { website: client.website },
    };
  } catch (e) {
    return { action: "REFRESH_WEBSITE", success: false, error: e instanceof Error ? e.message : String(e), durationMs: Date.now() - start };
  }
}

async function executePauseFatiguedAds(clientId: string, fatigueAlerts: string[], brainCycleId?: string): Promise<ActionResult> {
  const start = Date.now();

  try {
    const fatigued = await prisma.adPerformance.findMany({
      where: {
        clientId,
        frequency: { gt: 3.5 },
        importedAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
      },
      select: { metaAdId: true, frequency: true, roas: true, spend: true, ctr: true },
    });

    let actionsCreated = 0;
    for (const ad of fatigued) {
      if (!ad.metaAdId) continue;

      await createBrainAction({
        clientId,
        brainCycleId,
        actionType: "PAUSE_AD",
        targetType: "AD",
        targetId: ad.metaAdId,
        targetName: `Ad ${ad.metaAdId.slice(-8)}`,
        reasoning: `Creative Fatigue: Frequency ${ad.frequency?.toFixed(1)} > 3.5. CPM steigt, Performance sinkt. Pausieren empfohlen.`,
        dataBasis: { frequency: ad.frequency, roas: ad.roas, spend: ad.spend, ctr: ad.ctr },
        expectedEffect: "CPM sinkt, Gesamtperformance stabilisiert sich",
        confidenceScore: 85,
        priority: "HIGH",
      });
      actionsCreated++;
    }

    return {
      action: "PAUSE_FATIGUED_ADS",
      success: true,
      durationMs: Date.now() - start,
      details: {
        fatiguedAdsDetected: fatigued.length,
        actionsCreated,
        note: "Pause actions queued in Approval Queue. Auto-approved if enabled in autonomy settings.",
      },
    };
  } catch (e) {
    return { action: "PAUSE_FATIGUED_ADS", success: false, error: e instanceof Error ? e.message : String(e), durationMs: Date.now() - start };
  }
}

async function executeScaleTopPerformers(clientId: string, brainCycleId?: string): Promise<ActionResult> {
  const start = Date.now();

  try {
    const topPerformers = await prisma.adPerformance.findMany({
      where: {
        clientId,
        roas: { gt: 2.0 },
        conversions: { gt: 2 },
        frequency: { lt: 3.0 },
        importedAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
      },
      orderBy: { roas: "desc" },
      take: 5,
      select: { metaAdId: true, roas: true, spend: true, ctr: true, conversions: true, frequency: true },
    });

    let actionsCreated = 0;
    for (const perf of topPerformers) {
      if (!perf.metaAdId) continue;
      // Dupliziert wird die Anzeigengruppe, nicht die Anzeige (bis 24.09.2026 ging hier die Anzeigen-ID an Meta)
      const metaAd = await prisma.metaAd.findFirst({ where: { clientId, adId: perf.metaAdId }, select: { adsetId: true, adsetName: true } });
      if (!metaAd?.adsetId) continue;

      await createBrainAction({
        clientId,
        brainCycleId,
        actionType: "DUPLICATE_ADSET",
        targetType: "ADSET",
        targetId: metaAd.adsetId,
        targetName: `${metaAd.adsetName} (ROAS ${perf.roas.toFixed(2)})`,
        reasoning: `Top Performer: ROAS ${perf.roas.toFixed(2)}, ${perf.conversions} Conversions, Frequency ${perf.frequency?.toFixed(1)} (gesund). Skalierung durch Duplizierung empfohlen.`,
        dataBasis: { roas: perf.roas, spend: perf.spend, ctr: perf.ctr, conversions: perf.conversions, frequency: perf.frequency },
        expectedEffect: "Mehr Budget für bewährtes Creative = mehr Conversions bei gleichem ROAS",
        confidenceScore: 75,
        priority: "MEDIUM",
      });
      actionsCreated++;
    }

    return {
      action: "SCALE_TOP_PERFORMERS",
      success: true,
      durationMs: Date.now() - start,
      details: {
        topPerformersFound: topPerformers.length,
        actionsCreated,
        note: "Scaling actions queued in Approval Queue.",
      },
    };
  } catch (e) {
    return { action: "SCALE_TOP_PERFORMERS", success: false, error: e instanceof Error ? e.message : String(e), durationMs: Date.now() - start };
  }
}

// ── Manage Audiences (Retargeting) ──

async function executeManageAudiences(clientId: string, brainCycleId?: string): Promise<ActionResult> {
  const start = Date.now();

  try {
    const { evaluateRetargetingOpportunity, createRecommendedAudiences, syncAudienceSizes } = await import("@/services/audience-service");

    // Step 1: Sync existing audience sizes
    await syncAudienceSizes(clientId);

    // Step 2: Evaluate what audiences should be created
    const evaluation = await evaluateRetargetingOpportunity(clientId);

    if (evaluation.recommendations.length === 0) {
      return {
        action: "MANAGE_AUDIENCES",
        success: true,
        durationMs: Date.now() - start,
        details: {
          summary: evaluation.summary,
          existingAudiences: evaluation.existingAudiences,
          recommendations: 0,
        },
      };
    }

    // Step 3: Create recommended audiences (max 3 per cycle)
    const highPriority = evaluation.recommendations.filter((r) => r.priority === "HIGH");
    const toCreate = highPriority.length > 0 ? highPriority : evaluation.recommendations.slice(0, 2);

    // Als BrainAction in die Freigabe. Angelegt wird eine Zielgruppe erst, wenn die Aktion freigegeben ist
    // (Auto-Freigabe laut Einstellungen oder Mensch), über executeAction. Bis 24.09.2026 entstand sie sofort.
    const freigegeben: typeof toCreate = [];
    for (const rec of toCreate) {
      const actionId = await createBrainAction({
        clientId,
        brainCycleId,
        actionType: "CREATE_AUDIENCE",
        targetType: "AUDIENCE",
        targetId: `${rec.audienceType}:${rec.funnelStage}`,
        targetName: rec.name,
        reasoning: rec.reasoning,
        dataBasis: { audienceType: rec.audienceType, funnelStage: rec.funnelStage, config: rec.config },
        expectedEffect: `Neue ${rec.audienceType} Audience für ${rec.funnelStage} Retargeting.`,
        confidenceScore: rec.priority === "HIGH" ? 85 : 65,
        priority: rec.priority === "HIGH" ? "HIGH" : "MEDIUM",
      });
      const angelegt = await prisma.brainAction.findUnique({ where: { id: actionId }, select: { status: true } });
      if (angelegt?.status === "APPROVED" || angelegt?.status === "EXECUTED") freigegeben.push(rec);
    }

    const createResult = freigegeben.length ? await createRecommendedAudiences(clientId, freigegeben, brainCycleId) : { created: 0, failed: 0, errors: [] as string[] };

    return {
      action: "MANAGE_AUDIENCES",
      success: true,
      durationMs: Date.now() - start,
      details: {
        summary: evaluation.summary,
        existingAudiences: evaluation.existingAudiences,
        recommendations: evaluation.recommendations.length,
        created: createResult.created,
        failed: createResult.failed,
        errors: createResult.errors,
      },
    };
  } catch (e) {
    return { action: "MANAGE_AUDIENCES", success: false, error: e instanceof Error ? e.message : String(e), durationMs: Date.now() - start };
  }
}

// ── Main Brain Cycle ──

export async function runBrainCycle(
  clientId: string,
  trigger: "SCHEDULED" | "MANUAL" | "WEBHOOK" = "SCHEDULED"
): Promise<{
  cycleId: string;
  analysis: BrainAnalysis;
  results: ActionResult[];
  nextCycleAt: Date;
}> {
  const startTime = Date.now();

  // Determine cycle number
  const lastCycleNum = await prisma.brainCycleLog.findFirst({
    where: { clientId },
    orderBy: { cycleNumber: "desc" },
    select: { cycleNumber: true },
  });
  const cycleNumber = (lastCycleNum?.cycleNumber || 0) + 1;

  // Create cycle log entry
  const cycleLog = await prisma.brainCycleLog.create({
    data: {
      clientId,
      cycleNumber,
      trigger,
      status: "RUNNING",
    },
  });

  try {
    // 1. Collect current state
    const { state, deployableCreatives, activeAds } = await collectClientState(clientId);

    // 2. Ask Gemini what to do
    const gemini = await getGeminiClientForClient(clientId);
    const brainPrompt = buildBrainPrompt(state);
    const analysis = await trackedGeminiGenerateJSON<BrainAnalysis>(gemini, BRAIN_SYSTEM_PROMPT, brainPrompt, { clientId, operationType: "brain_decision" });

    // 3. Sort decisions by priority
    const priorityOrder = { HIGH: 0, MEDIUM: 1, LOW: 2 };
    const sortedDecisions = [...analysis.decisions].sort(
      (a, b) => priorityOrder[a.priority] - priorityOrder[b.priority]
    );

    // 4. Execute each decision — each action wrapped in try/catch so one crash
    //    (e.g. Manus internal error) doesn't kill the entire cycle
    const results: ActionResult[] = [];
    const CYCLE_TIMEOUT_MS = 4 * 60 * 1000; // 4 minutes hard limit

    for (const decision of sortedDecisions) {
      if (decision.action === "SKIP") continue;

      // Check global timeout before starting next action
      if (Date.now() - startTime > CYCLE_TIMEOUT_MS) {
        results.push({ action: decision.action, success: false, error: "Cycle timeout (4 min) — skipped", durationMs: 0 });
        continue;
      }

      let result: ActionResult;

      try {
        switch (decision.action) {
          case "SYNC_PERFORMANCE":
            result = await executeSyncPerformance(clientId);
            break;
          case "AUTO_OPTIMIZE":
            result = await executeAutoOptimize(clientId, cycleLog.id);
            break;
          case "GENERATE_CREATIVES":
            result = await executeGenerateCreatives(clientId);
            break;
          case "DEPLOY_CAMPAIGN":
            result = await executeDeployCampaign(clientId, deployableCreatives, cycleLog.id);
            break;
          case "EVALUATE_HYPOTHESES":
            result = await executeEvaluateHypotheses(clientId);
            break;
          case "DAILY_STANDUP":
            result = await executeWrapper("DAILY_STANDUP", () => generateDailyStandup(clientId));
            break;
          case "WEEKLY_INSIGHT":
            result = await executeWrapper("WEEKLY_INSIGHT", () => generateWeeklyInsight(clientId));
            break;
          case "PAUSE_FATIGUED_ADS":
            result = await executePauseFatiguedAds(clientId, state.fatigueAlerts, cycleLog.id);
            break;
          case "SCALE_TOP_PERFORMERS":
            result = await executeScaleTopPerformers(clientId, cycleLog.id);
            break;
          case "TREND_RESEARCH":
            result = await executeTrendResearch(clientId);
            break;
          case "REFRESH_WEBSITE":
            result = await executeRefreshWebsite(clientId);
            break;
          case "MANAGE_AUDIENCES":
            result = await executeManageAudiences(clientId, cycleLog.id);
            break;
          case "AGGREGATE_GLOBAL_BRAIN":
            result = await executeWrapper("AGGREGATE_GLOBAL_BRAIN", () => aggregateGlobalInsights());
            break;
          default:
            result = { action: decision.action, success: false, error: "Unknown action", durationMs: 0 };
        }
      } catch (actionError) {
        result = {
          action: decision.action,
          success: false,
          error: actionError instanceof Error ? actionError.message : String(actionError),
          durationMs: 0,
        };
      }

      results.push(result);
    }

    // 5. Update Client Brain Summary (learning loop)
    //    Compress latest performance data into persistent learnings
    try {
      await updateClientBrainSummary(clientId);
    } catch {
      // Non-critical: brain summary update failed, cycle continues
    }

    // 6. Auto-aggregate Global Brain if enough new data
    //    Runs after every SYNC_PERFORMANCE to keep cross-agency insights fresh
    const hadSyncOrOptimize = results.some(
      (r) => r.success && (r.action === "SYNC_PERFORMANCE" || r.action === "AUTO_OPTIMIZE")
    );
    if (hadSyncOrOptimize) {
      try {
        await aggregateGlobalInsights();
      } catch {
        // Non-critical: global aggregation failed, cycle continues
      }
    }

    // 7. Calculate next cycle time
    const nextCycleAt = new Date(Date.now() + analysis.nextCycleHours * 60 * 60 * 1000);

    // 8. Update cycle log
    await prisma.brainCycleLog.update({
      where: { id: cycleLog.id },
      data: {
        status: "COMPLETED",
        stateAnalysis: analysis.stateAssessment,
        decisions: JSON.parse(JSON.stringify(sortedDecisions)),
        actionsLog: JSON.parse(JSON.stringify(results)),
        activeAds: activeAds.length,
        totalSpend24h: state.recentPerformance.totalSpend,
        avgRoas: state.recentPerformance.avgRoas,
        fatigueCount: state.fatigueAlerts.length,
        completedAt: new Date(),
        durationMs: Date.now() - startTime,
        nextCycleAt,
      },
    });

    // Cycle completion logged in brainCycleLog — no console output

    // Fire fatigue notification when multiple ads are fatigued (non-blocking)
    if (state.fatigueAlerts.length >= 2 && activeAds.length > 0) {
      try {
        const clientRec = await prisma.client.findUnique({
          where: { id: clientId },
          select: { agencyId: true, name: true },
        });
        if (clientRec) {
          // Calculate avg frequency of fatigued ads
          const fatiguedAds = activeAds.filter((ad) => (ad.frequency || 0) > 3.5);
          const avgFreq = fatiguedAds.length > 0
            ? fatiguedAds.reduce((s, ad) => s + (ad.frequency || 0), 0) / fatiguedAds.length
            : 0;
          const { notifyFatigueAlert } = await import("@/services/notification-service");
          await notifyFatigueAlert({
            agencyId: clientRec.agencyId,
            clientId,
            clientName: clientRec.name,
            adCount: fatiguedAds.length,
            avgFrequency: avgFreq,
          });
        }
      } catch {
        // Non-blocking
      }
    }

    return {
      cycleId: cycleLog.id,
      analysis,
      results,
      nextCycleAt,
    };
  } catch (error) {
    // Mark cycle as failed
    await prisma.brainCycleLog.update({
      where: { id: cycleLog.id },
      data: {
        status: "FAILED",
        stateAnalysis: `Error: ${error instanceof Error ? error.message : String(error)}`,
        completedAt: new Date(),
        durationMs: Date.now() - startTime,
      },
    });

    throw error;
  }
}

// ── Run Brain for ALL Active Clients ──

export async function runBrainForAllClients(trigger: "SCHEDULED" | "MANUAL" = "SCHEDULED"): Promise<{
  results: Array<{ clientId: string; clientName: string; success: boolean; error?: string; nextCycleAt?: Date }>;
}> {
  // Find all clients that:
  // 1. Have Meta credentials (active)
  // 2. Are due for a brain cycle (nextCycleAt in the past or no cycle yet)
  const now = new Date();

  // Find clients with active Meta connections (new OAuth model or legacy).
  // DEMO plan agencies are excluded — agent_autonomy is plan-gated and
  // calling Manus for demo accounts would crash the cron loop daily.
  const oauthClients = await prisma.metaConnection.findMany({
    where: {
      status: "active",
      accessToken: { not: null },
      adAccountId: { not: null },
      client: { agency: { subscriptionPlan: { not: "DEMO" } } },
    },
    select: { clientId: true, client: { select: { id: true, name: true } } },
  });
  const legacyClients = await prisma.client.findMany({
    where: {
      metaAccessToken: { not: null },
      metaAdAccountId: { not: null },
      metaDeauthorizedAt: null,
      // Exclude clients already in OAuth model
      metaConnection: null,
      agency: { subscriptionPlan: { not: "DEMO" } },
    },
    select: { id: true, name: true },
  });
  const clients = [
    ...oauthClients.map((c) => c.client),
    ...legacyClients,
  ];

  const results: Array<{ clientId: string; clientName: string; success: boolean; error?: string; nextCycleAt?: Date }> = [];

  for (const client of clients) {
    // Hauptschalter des Kunden (bis 24.09.2026 gespeichert, aber nie geprüft)
    const schalter = await prisma.autonomySettings.findUnique({ where: { clientId: client.id }, select: { brainEnabled: true } });
    if (schalter && !schalter.brainEnabled) continue;

    // Check if this client is due for a cycle
    const lastCycle = await prisma.brainCycleLog.findFirst({
      where: { clientId: client.id, status: "COMPLETED" },
      orderBy: { completedAt: "desc" },
      select: { nextCycleAt: true },
    });

    // Skip if next cycle is in the future (unless manual trigger)
    if (trigger !== "MANUAL" && lastCycle?.nextCycleAt && lastCycle.nextCycleAt > now) {
      results.push({
        clientId: client.id,
        clientName: client.name,
        success: true,
        nextCycleAt: lastCycle.nextCycleAt,
      });
      continue;
    }

    // Skip if a cycle is already RUNNING for this client (prevents parallel cycles)
    // Also clean up stuck RUNNING cycles older than 10 minutes
    const runningCycle = await prisma.brainCycleLog.findFirst({
      where: { clientId: client.id, status: "RUNNING" },
      orderBy: { startedAt: "desc" },
      select: { id: true, startedAt: true },
    });
    if (runningCycle) {
      const ageMs = now.getTime() - runningCycle.startedAt.getTime();
      if (ageMs > 10 * 60 * 1000) {
        // Stuck for >10 min — mark as FAILED so next cron can proceed
        await prisma.brainCycleLog.update({
          where: { id: runningCycle.id },
          data: { status: "FAILED", stateAnalysis: "Timeout: Brain-Cycle nach 10 Minuten abgebrochen", completedAt: new Date() },
        });
      } else if (trigger !== "MANUAL") {
        // Still running within timeout — skip
        results.push({ clientId: client.id, clientName: client.name, success: true });
        continue;
      }
    }

    // Minimum cooldown: don't run more than once per hour (regardless of nextCycleAt)
    if (trigger !== "MANUAL") {
      const recentCycle = await prisma.brainCycleLog.findFirst({
        where: { clientId: client.id, status: { in: ["COMPLETED", "FAILED"] }, completedAt: { gt: new Date(now.getTime() - 60 * 60 * 1000) } },
        select: { id: true },
      });
      if (recentCycle) {
        results.push({ clientId: client.id, clientName: client.name, success: true });
        continue;
      }
    }

    try {
      const cycleResult = await runBrainCycle(client.id, trigger);
      results.push({
        clientId: client.id,
        clientName: client.name,
        success: true,
        nextCycleAt: cycleResult.nextCycleAt,
      });
    } catch (error) {
      // Error captured in results array — no console output
      results.push({
        clientId: client.id,
        clientName: client.name,
        success: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return { results };
}

// ── Helper: Wrap simple async functions ──

async function executeWrapper(actionName: string, fn: () => Promise<unknown>): Promise<ActionResult> {
  const start = Date.now();
  try {
    await fn();
    return { action: actionName, success: true, durationMs: Date.now() - start };
  } catch (e) {
    return { action: actionName, success: false, error: e instanceof Error ? e.message : String(e), durationMs: Date.now() - start };
  }
}
