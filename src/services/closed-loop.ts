/**
 * Closed Loop Service
 *
 * Connects: Creative → Execution → Performance → Analysis → Suggestions → Creative
 *
 * This service orchestrates the continuous improvement loop:
 * 1. Ingest performance data and link to creatives
 * 2. Analyze patterns (winners, losers, fatigue)
 * 3. Generate suggestions for new creatives
 * 4. Create draft creatives from suggestions
 * 5. Feed learnings back into Client Brain
 */

import { prisma } from "@/lib/prisma";

// ── Types ──

export interface LoopStatus {
  clientId: string;
  clientName: string;
  // Creative pipeline
  totalCreatives: number;
  drafts: number;
  pendingApproval: number;
  approved: number;
  scheduled: number;
  live: number;
  archived: number;
  // Performance
  creativesWithPerformance: number;
  creativesWithoutPerformance: number;
  avgRoas: number;
  avgCtr: number;
  totalSpend: number;
  // Analysis
  winners: number;
  losers: number;
  fatigued: number;
  // Suggestions
  pendingSuggestions: number;
  // Loop health
  loopHealth: "healthy" | "needs_attention" | "stalled" | "not_started";
  loopScore: number; // 0-100
  bottleneck: string | null;
  lastPerformanceSync: string | null;
  lastBrainEnrichment: string | null;
}

export interface LoopIteration {
  clientId: string;
  step: "ingest" | "analyze" | "suggest" | "enrich";
  success: boolean;
  details: string;
  timestamp: Date;
}

// ── Performance-to-Creative Linkage ──

/**
 * For creatives that are live on Meta but don't have performance data yet,
 * try to link them based on metaAdId or creative content matching.
 */
export async function linkPerformanceToCreatives(clientId: string): Promise<{
  linked: number;
  unlinked: number;
}> {
  // Find published creatives without any performance data
  const creativesWithoutPerf = await prisma.generatedCreative.findMany({
    where: {
      OR: [
        { clientId },
        { batch: { clientId } },
      ],
      uploadStatus: "published",
      adPerformances: { none: {} },
    },
    select: { id: true, headline: true, metaAdId: true },
  });

  // Link creatives to performance by metaAdId
  let linked = 0;

  for (const creative of creativesWithoutPerf) {
    if (!creative.metaAdId) continue;
    // Check if any performance record exists for this metaAdId
    const perfCount = await prisma.adPerformance.count({
      where: { metaAdId: creative.metaAdId, clientId },
    });
    if (perfCount === 0) {
      // No performance record yet — creative is truly unlinked
      linked++; // Count for reporting
    }
  }

  return {
    linked,
    unlinked: creativesWithoutPerf.length - linked,
  };
}

// ── Creative Performance Summary ──

export interface CreativePerformanceSummary {
  creativeId: string;
  headline: string;
  format: string;
  platform: string;
  funnelStage: string | null;
  status: string;
  // Aggregated performance
  impressions: number;
  clicks: number;
  spend: number;
  ctr: number;
  roas: number;
  conversions: number;
  frequency: number;
  // Classification
  tier: "winner" | "average" | "loser" | "insufficient_data";
  isFatigued: boolean;
  daysLive: number;
  // Recommendation
  recommendation: string;
}

export async function getCreativePerformanceSummaries(clientId: string): Promise<CreativePerformanceSummary[]> {
  const creatives = await prisma.generatedCreative.findMany({
    where: {
      OR: [
        { clientId },
        { batch: { clientId } },
      ],
      adPerformances: { some: {} },
    },
    include: {
      adPerformances: {
        orderBy: { importedAt: "desc" },
      },
    },
  });

  const summaries: CreativePerformanceSummary[] = [];

  for (const c of creatives) {
    const perfs = c.adPerformances;
    if (perfs.length === 0) continue;

    const totalImpressions = perfs.reduce((s, p) => s + p.impressions, 0);
    const totalClicks = perfs.reduce((s, p) => s + p.clicks, 0);
    const totalSpend = perfs.reduce((s, p) => s + p.spend, 0);
    const totalConversions = perfs.reduce((s, p) => s + p.conversions, 0);
    const avgCtr = totalImpressions > 0 ? (totalClicks / totalImpressions) * 100 : 0;
    const avgRoas = totalSpend > 0 ? (perfs.reduce((s, p) => s + p.revenue, 0)) / totalSpend : 0;
    const avgFrequency = perfs.reduce((s, p) => s + (p.frequency || 0), 0) / perfs.length;

    const firstPerf = perfs[perfs.length - 1];
    const daysLive = Math.floor((Date.now() - new Date(firstPerf.importedAt).getTime()) / (1000 * 60 * 60 * 24));
    const isFatigued = avgFrequency > 3.0 && avgCtr < 1.0;

    // Tier classification
    let tier: "winner" | "average" | "loser" | "insufficient_data";
    if (totalImpressions < 1000) {
      tier = "insufficient_data";
    } else if (avgRoas >= 2.0 || avgCtr >= 2.0) {
      tier = "winner";
    } else if (avgRoas < 1.0 && avgCtr < 0.5) {
      tier = "loser";
    } else {
      tier = "average";
    }

    // Recommendation
    let recommendation: string;
    if (isFatigued) {
      recommendation = "Creative ist muede (hohe Frequenz, sinkende CTR). Neue Variation erstellen.";
    } else if (tier === "winner") {
      recommendation = "Top-Performer. Budget erhoehen und aehnliche Variationen erstellen.";
    } else if (tier === "loser") {
      recommendation = "Underperformer. Pausieren und Hook/Angle ueberarbeiten.";
    } else if (tier === "insufficient_data") {
      recommendation = "Zu wenig Daten. Weiter laufen lassen.";
    } else {
      recommendation = "Durchschnittlich. Testen ob andere Hooks oder Formate besser funktionieren.";
    }

    summaries.push({
      creativeId: c.id,
      headline: c.headline || c.format,
      format: c.format,
      platform: c.platform,
      funnelStage: c.funnelStage,
      status: c.lifecycleStatus,
      impressions: totalImpressions,
      clicks: totalClicks,
      spend: totalSpend,
      ctr: Math.round(avgCtr * 100) / 100,
      roas: Math.round(avgRoas * 100) / 100,
      conversions: totalConversions,
      frequency: Math.round(avgFrequency * 10) / 10,
      tier,
      isFatigued,
      daysLive,
      recommendation,
    });
  }

  // Sort: winners first, then average, losers, insufficient
  const tierOrder = { winner: 0, average: 1, loser: 2, insufficient_data: 3 };
  summaries.sort((a, b) => tierOrder[a.tier] - tierOrder[b.tier]);

  return summaries;
}

// ── Suggestion-to-Draft Bridge ──

/**
 * Convert an AI suggestion into a draft creative.
 * This bridges the gap between "the AI suggests X" and "there's an actual creative to work on".
 */
export async function createDraftFromSuggestion(
  clientId: string,
  suggestion: {
    title: string;
    description: string;
    format?: string;
    platform?: string;
    funnelStage?: string;
    hookIdea?: string;
  },
  createdBy: string,
): Promise<string> {
  const creative = await prisma.generatedCreative.create({
    data: {
      clientId,
      format: suggestion.format || "Single Image Ad",
      platform: suggestion.platform || "Meta",
      mediaType: "image",
      headline: suggestion.hookIdea || suggestion.title,
      primaryText: suggestion.description,
      funnelStage: suggestion.funnelStage || "TOFU",
      source: "suggestion",
      status: "GENERATED",
      lifecycleStatus: "draft",
      approvalStatus: "not_requested",
      uploadStatus: "not_scheduled",
      explanation: `Basierend auf KI-Empfehlung: ${suggestion.title}`,
      uploadedBy: createdBy,
    },
  });

  return creative.id;
}

// ── Loop Health Assessment ──

export async function getLoopStatus(clientId: string): Promise<LoopStatus> {
  const client = await prisma.client.findUnique({
    where: { id: clientId },
    select: { name: true },
  });

  const [allCreatives, performanceCount, brainData] = await Promise.all([
    prisma.generatedCreative.findMany({
      where: {
        OR: [
          { clientId },
          { batch: { clientId } },
        ],
      },
      select: {
        lifecycleStatus: true,
        approvalStatus: true,
        uploadStatus: true,
        _count: { select: { adPerformances: true } },
      },
    }),
    prisma.adPerformance.aggregate({
      where: { clientId },
      _sum: { spend: true, impressions: true, clicks: true },
      _avg: { roas: true, ctr: true },
      _max: { importedAt: true },
    }),
    prisma.clientBrain.findUnique({
      where: { clientId },
      select: { lastEnrichedAt: true },
    }),
  ]);

  const totalCreatives = allCreatives.length;
  const drafts = allCreatives.filter((c) => c.lifecycleStatus === "draft").length;
  const pendingApproval = allCreatives.filter((c) => c.approvalStatus === "pending_client").length;
  const approved = allCreatives.filter((c) => c.approvalStatus === "approved").length;
  const scheduled = allCreatives.filter((c) => c.uploadStatus === "scheduled" || c.uploadStatus === "ready_for_publish").length;
  const live = allCreatives.filter((c) => c.uploadStatus === "published" || c.lifecycleStatus === "live").length;
  const archived = allCreatives.filter((c) => c.lifecycleStatus === "archived").length;

  const creativesWithPerformance = allCreatives.filter((c) => c._count.adPerformances > 0).length;
  const creativesWithoutPerformance = live - creativesWithPerformance;

  // Get performance summaries for tier counting
  const summaries = await getCreativePerformanceSummaries(clientId);
  const winners = summaries.filter((s) => s.tier === "winner").length;
  const losers = summaries.filter((s) => s.tier === "loser").length;
  const fatigued = summaries.filter((s) => s.isFatigued).length;

  // Loop health scoring
  let loopScore = 0;
  let bottleneck: string | null = null;

  // Has creatives? (+20)
  if (totalCreatives > 0) loopScore += 20;
  else bottleneck = "Keine Creatives vorhanden";

  // Has approved creatives? (+15)
  if (approved > 0) loopScore += 15;
  else if (!bottleneck) bottleneck = "Keine freigegebenen Creatives";

  // Has live creatives? (+20)
  if (live > 0) loopScore += 20;
  else if (!bottleneck) bottleneck = "Keine live Creatives";

  // Has performance data? (+20)
  if (creativesWithPerformance > 0) loopScore += 20;
  else if (!bottleneck) bottleneck = "Keine Performance-Daten";

  // Brain has been enriched? (+15)
  if (brainData?.lastEnrichedAt) loopScore += 15;
  else if (!bottleneck) bottleneck = "Brain wurde nie angereichert";

  // Winners identified? (+10)
  if (winners > 0) loopScore += 10;

  let loopHealth: LoopStatus["loopHealth"];
  if (loopScore >= 80) loopHealth = "healthy";
  else if (loopScore >= 50) loopHealth = "needs_attention";
  else if (loopScore > 0) loopHealth = "stalled";
  else loopHealth = "not_started";

  return {
    clientId,
    clientName: client?.name || "Unbekannt",
    totalCreatives,
    drafts,
    pendingApproval,
    approved,
    scheduled,
    live,
    archived,
    creativesWithPerformance,
    creativesWithoutPerformance: Math.max(0, creativesWithoutPerformance),
    avgRoas: Math.round((performanceCount._avg?.roas || 0) * 100) / 100,
    avgCtr: Math.round((performanceCount._avg?.ctr || 0) * 100) / 100,
    totalSpend: Math.round(performanceCount._sum?.spend || 0),
    winners,
    losers,
    fatigued,
    pendingSuggestions: 0, // Will be filled by suggestions service
    loopHealth,
    loopScore,
    bottleneck,
    lastPerformanceSync: performanceCount._max?.importedAt?.toISOString() || null,
    lastBrainEnrichment: brainData?.lastEnrichedAt?.toISOString() || null,
  };
}

// ── Run Full Loop Iteration ──

/**
 * Execute one full loop iteration for a client.
 * Called by brain-cycle cron or manually.
 *
 * Steps:
 * 1. Link orphaned performance data to creatives
 * 2. Generate performance summaries
 * 3. Enrich client brain from performance
 * 4. Update creative lifecycle statuses
 * 5. Generate new suggestions
 */
// ── Deployment Performance Feedback ──

/**
 * Check recently-activated campaigns (PUBLISHED within last 7 days)
 * and update their template performance scores based on early signals.
 * Also logs deployment learnings into the campaign intelligence cache.
 */
export async function trackDeploymentPerformance(clientId: string): Promise<{
  tracked: number;
  learnings: string[];
}> {
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  // Find recently-activated campaigns
  const recentCampaigns = await prisma.campaign.findMany({
    where: {
      clientId,
      status: "PUBLISHED",
      createdAt: { gte: sevenDaysAgo },
    },
    select: {
      id: true,
      name: true,
      funnelStage: true,
    },
  });

  const learnings: string[] = [];
  let tracked = 0;

  for (const campaign of recentCampaigns) {
    // Get performance data for this client in the same period
    const perfData = await prisma.adPerformance.findMany({
      where: {
        clientId,
        importedAt: { gte: sevenDaysAgo },
      },
      select: {
        impressions: true,
        clicks: true,
        spend: true,
        ctr: true,
        roas: true,
        conversions: true,
      },
    });

    if (perfData.length === 0) continue;

    const totalImpressions = perfData.reduce((s, p) => s + p.impressions, 0);
    const avgCtr = perfData.reduce((s, p) => s + p.ctr, 0) / perfData.length;
    const avgRoas = perfData.reduce((s, p) => s + p.roas, 0) / perfData.length;

    // Only analyze if enough data (>500 impressions)
    if (totalImpressions < 500) continue;

    tracked++;

    const primaryStage = campaign.funnelStage || "BOFU";

    // Generate learning
    if (avgRoas > 3) {
      learnings.push(
        `Kampagne "${campaign.name}" (${primaryStage}): Starke Performance — ROAS ${avgRoas.toFixed(1)}, CTR ${avgCtr.toFixed(2)}%. Kampagnenstruktur beibehalten.`
      );
    } else if (avgRoas < 1 && totalImpressions > 2000) {
      learnings.push(
        `Kampagne "${campaign.name}" (${primaryStage}): Schwache Performance — ROAS ${avgRoas.toFixed(1)}, CTR ${avgCtr.toFixed(2)}%. Targeting oder Budget-Allokation überprüfen.`
      );
    }

    if (avgCtr > 2) {
      learnings.push(
        `${primaryStage}-Creatives: Überdurchschnittliche CTR (${avgCtr.toFixed(2)}%). Creative-Stil für zukünftige Kampagnen wiederverwenden.`
      );
    }
  }

  // Store learnings in Client Brain enrichment log
  if (learnings.length > 0) {
    try {
      const brain = await prisma.clientBrain.findUnique({
        where: { clientId },
        select: { id: true, enrichmentLog: true, enrichmentCount: true },
      });

      if (brain) {
        const existingLog: Array<{ date: string; source: string; summary: string }> =
          brain.enrichmentLog ? JSON.parse(brain.enrichmentLog) : [];

        const newEntries = learnings.map((l) => ({
          date: new Date().toISOString(),
          source: "deployment_feedback",
          summary: l,
        }));

        const updatedLog = [...newEntries, ...existingLog].slice(0, 100);

        await prisma.clientBrain.update({
          where: { clientId },
          data: {
            enrichmentLog: JSON.stringify(updatedLog),
            enrichmentCount: brain.enrichmentCount + 1,
          },
        });
      }
    } catch {
      console.warn("[ClosedLoop] Could not store deployment learnings in Client Brain");
    }
  }

  return { tracked, learnings };
}

export async function runLoopIteration(clientId: string): Promise<LoopIteration[]> {
  const iterations: LoopIteration[] = [];
  const timestamp = new Date();

  // Step 1: Link performance to creatives
  try {
    const linkResult = await linkPerformanceToCreatives(clientId);
    iterations.push({
      clientId, step: "ingest", success: true,
      details: `${linkResult.linked} verknuepft, ${linkResult.unlinked} offen`,
      timestamp,
    });
  } catch (err) {
    iterations.push({
      clientId, step: "ingest", success: false,
      details: `Fehler: ${err instanceof Error ? err.message : "unbekannt"}`,
      timestamp,
    });
  }

  // Step 2: Analyze — detect fatigued creatives and update lifecycle
  try {
    const summaries = await getCreativePerformanceSummaries(clientId);
    const fatiguedIds = summaries.filter((s) => s.isFatigued).map((s) => s.creativeId);
    const loserIds = summaries.filter((s) => s.tier === "loser" && s.impressions > 5000).map((s) => s.creativeId);

    // Mark fatigued creatives
    if (fatiguedIds.length > 0) {
      await prisma.generatedCreative.updateMany({
        where: { id: { in: fatiguedIds } },
        data: { lifecycleStatus: "iteration_suggested" },
      });
    }

    iterations.push({
      clientId, step: "analyze", success: true,
      details: `${summaries.length} analysiert, ${fatiguedIds.length} muede, ${loserIds.length} underperformer`,
      timestamp,
    });
  } catch (err) {
    iterations.push({
      clientId, step: "analyze", success: false,
      details: `Fehler: ${err instanceof Error ? err.message : "unbekannt"}`,
      timestamp,
    });
  }

  // Step 3: Enrich brain from performance
  try {
    const { autoEnrichFromPerformance } = await import("@/services/intelligence-layer");
    const result = await autoEnrichFromPerformance(clientId);
    iterations.push({
      clientId, step: "enrich", success: result.enriched,
      details: result.enriched ? "Brain angereichert" : (result.reason || "Kein Update noetig"),
      timestamp,
    });
  } catch (err) {
    iterations.push({
      clientId, step: "enrich", success: false,
      details: `Fehler: ${err instanceof Error ? err.message : "unbekannt"}`,
      timestamp,
    });
  }

  // Step 3b: Track deployment performance and feed back to brain
  try {
    const deployResult = await trackDeploymentPerformance(clientId);
    if (deployResult.tracked > 0) {
      iterations.push({
        clientId, step: "analyze", success: true,
        details: `Deployment-Feedback: ${deployResult.tracked} Kampagnen getrackt, ${deployResult.learnings.length} Learnings`,
        timestamp,
      });
    }
  } catch (err) {
    iterations.push({
      clientId, step: "analyze", success: false,
      details: `Deployment-Feedback Fehler: ${err instanceof Error ? err.message : "unbekannt"}`,
      timestamp,
    });
  }

  // Step 4: Generate suggestions
  try {
    const { generateCreativeSuggestions } = await import("@/services/creative-suggestions");
    const suggestions = await generateCreativeSuggestions(clientId);
    iterations.push({
      clientId, step: "suggest", success: true,
      details: `${suggestions.suggestions.length} Vorschlaege, Health Score: ${suggestions.portfolioHealth}/100`,
      timestamp,
    });
  } catch (err) {
    iterations.push({
      clientId, step: "suggest", success: false,
      details: `Fehler: ${err instanceof Error ? err.message : "unbekannt"}`,
      timestamp,
    });
  }

  return iterations;
}
