/**
 * DECISION ENGINE — Ad Performance Intelligence
 *
 * Robust detection of:
 * - Winners / Top performers
 * - Losers / Underperformers
 * - Fatigue / Creative decay
 * - Scaling opportunities
 * - Good hooks, visual patterns, angles
 * - What should be replicated vs. stopped
 *
 * Uses weighted scoring, not just static thresholds.
 * All decisions include reasoning and data basis.
 */

import { prisma } from "@/lib/prisma";
import type { BrainActionType } from "@/lib/risk-classification";

// ── Types ──

export interface AdSignal {
  metaAdId: string;
  creativeId: string;
  creativeName: string;
  // Core metrics
  impressions: number;
  clicks: number;
  spend: number;
  ctr: number;
  cpc: number;
  cpm: number;
  roas: number;
  conversions: number;
  revenue: number;
  // Extended
  frequency: number;
  thumbStopRate: number;
  holdRate: number;
  reach: number;
  qualityRanking: string | null;
  engagementRanking: string | null;
  conversionRanking: string | null;
  // Creative info
  funnelStage: string | null;
  hypothesis: string | null;
  pillar: string | null;
  headline: string | null;
  primaryText: string | null;
}

export type AdClassification =
  | "WINNER"
  | "POTENTIAL_WINNER"
  | "AVERAGE"
  | "UNDERPERFORMER"
  | "LOSER"
  | "FATIGUED"
  | "INSUFFICIENT_DATA";

export interface AdVerdict {
  metaAdId: string;
  creativeId: string;
  classification: AdClassification;
  score: number; // 0-100 composite score
  reasoning: string;
  signals: string[]; // Human-readable signal descriptions
  recommendedAction: BrainActionType | null;
  urgency: "HIGH" | "MEDIUM" | "LOW";
  metrics: Record<string, number>;
}

export interface PortfolioAnalysis {
  clientId: string;
  analyzedAt: Date;
  totalAds: number;
  verdicts: AdVerdict[];
  winners: AdVerdict[];
  losers: AdVerdict[];
  fatigued: AdVerdict[];
  scalingCandidates: AdVerdict[];
  // Pattern insights
  topHooks: string[];
  topAngles: string[];
  topFormats: string[];
  winningPatterns: string[];
  // Portfolio health
  healthScore: number; // 0-100
  healthSummary: string;
}

// ── Benchmarks ──

interface Benchmarks {
  avgCtr: number;
  avgRoas: number;
  avgCpm: number;
  avgCpc: number;
  avgThumbStopRate: number;
  avgHoldRate: number;
  avgFrequency: number;
  medianSpend: number;
}

function calculateBenchmarks(ads: AdSignal[]): Benchmarks {
  if (ads.length === 0) {
    return { avgCtr: 0.02, avgRoas: 1.5, avgCpm: 10, avgCpc: 1, avgThumbStopRate: 0.25, avgHoldRate: 0.1, avgFrequency: 1.5, medianSpend: 50 };
  }

  const avg = (arr: number[]) => arr.reduce((a, b) => a + b, 0) / arr.length;
  const median = (arr: number[]) => {
    const sorted = [...arr].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  };

  return {
    avgCtr: avg(ads.map((a) => a.ctr)) || 0.02,
    avgRoas: avg(ads.map((a) => a.roas)) || 1.5,
    avgCpm: avg(ads.map((a) => a.cpm)) || 10,
    avgCpc: avg(ads.map((a) => a.cpc)) || 1,
    avgThumbStopRate: avg(ads.map((a) => a.thumbStopRate)) || 0.25,
    avgHoldRate: avg(ads.map((a) => a.holdRate || 0)) || 0.1,
    avgFrequency: avg(ads.map((a) => a.frequency)) || 1.5,
    medianSpend: median(ads.map((a) => a.spend)) || 50,
  };
}

// ── Scoring ──

function scoreAd(ad: AdSignal, bench: Benchmarks): { score: number; signals: string[] } {
  const signals: string[] = [];
  let score = 50; // Start neutral

  // Minimum data threshold
  if (ad.impressions < 500) {
    return { score: -1, signals: ["Zu wenig Daten (< 500 Impressions)"] };
  }

  // CTR vs benchmark (+/- 15 points)
  if (bench.avgCtr > 0) {
    const ctrRatio = ad.ctr / bench.avgCtr;
    if (ctrRatio > 1.5) { score += 15; signals.push(`CTR ${(ad.ctr * 100).toFixed(2)}% — ${((ctrRatio - 1) * 100).toFixed(0)}% über Durchschnitt`); }
    else if (ctrRatio > 1.2) { score += 8; signals.push(`CTR ${(ad.ctr * 100).toFixed(2)}% — leicht überdurchschnittlich`); }
    else if (ctrRatio < 0.5) { score -= 15; signals.push(`CTR ${(ad.ctr * 100).toFixed(2)}% — deutlich unter Durchschnitt`); }
    else if (ctrRatio < 0.8) { score -= 8; signals.push(`CTR ${(ad.ctr * 100).toFixed(2)}% — unterdurchschnittlich`); }
  }

  // ROAS (+/- 20 points — most important metric)
  if (ad.roas > 3.0) { score += 20; signals.push(`ROAS ${ad.roas.toFixed(2)} — exzellent`); }
  else if (ad.roas > 2.0) { score += 12; signals.push(`ROAS ${ad.roas.toFixed(2)} — gut`); }
  else if (ad.roas > 1.0) { score += 5; signals.push(`ROAS ${ad.roas.toFixed(2)} — profitabel`); }
  else if (ad.roas > 0 && ad.roas < 0.5) { score -= 20; signals.push(`ROAS ${ad.roas.toFixed(2)} — unprofitabel`); }
  else if (ad.roas > 0 && ad.roas < 1.0) { score -= 10; signals.push(`ROAS ${ad.roas.toFixed(2)} — unter Break-Even`); }

  // Thumb Stop Rate / Hook Rate (+/- 10 points)
  if (ad.thumbStopRate > 0.35) { score += 10; signals.push(`Hook Rate ${(ad.thumbStopRate * 100).toFixed(1)}% — starker Hook`); }
  else if (ad.thumbStopRate > 0.25) { score += 5; }
  else if (ad.thumbStopRate < 0.15 && ad.impressions > 1000) { score -= 10; signals.push(`Hook Rate ${(ad.thumbStopRate * 100).toFixed(1)}% — schwacher Hook`); }

  // Hold Rate (+/- 5 points)
  if (ad.holdRate > 0.15) { score += 5; signals.push(`Hold Rate ${(ad.holdRate * 100).toFixed(1)}% — Video hält Aufmerksamkeit`); }
  else if (ad.holdRate < 0.05 && ad.holdRate > 0) { score -= 5; signals.push(`Hold Rate ${(ad.holdRate * 100).toFixed(1)}% — Zuschauer springen ab`); }

  // Frequency / Fatigue (-10 to -20 points)
  if (ad.frequency > 5.0) { score -= 20; signals.push(`Frequency ${ad.frequency.toFixed(1)} — starke Creative Fatigue`); }
  else if (ad.frequency > 3.5) { score -= 10; signals.push(`Frequency ${ad.frequency.toFixed(1)} — Creative Fatigue beginnt`); }

  // CPM efficiency (+/- 5 points)
  if (bench.avgCpm > 0) {
    const cpmRatio = ad.cpm / bench.avgCpm;
    if (cpmRatio < 0.7) { score += 5; signals.push(`CPM €${ad.cpm.toFixed(2)} — günstige Ausspielung`); }
    else if (cpmRatio > 1.5) { score -= 5; signals.push(`CPM €${ad.cpm.toFixed(2)} — teure Ausspielung`); }
  }

  // Quality ranking bonuses
  if (ad.qualityRanking === "ABOVE_AVERAGE") { score += 5; signals.push("Meta Quality Ranking: Überdurchschnittlich"); }
  if (ad.engagementRanking === "ABOVE_AVERAGE") { score += 3; }
  if (ad.conversionRanking === "ABOVE_AVERAGE") { score += 5; }
  if (ad.qualityRanking === "BELOW_AVERAGE") { score -= 5; signals.push("Meta Quality Ranking: Unterdurchschnittlich"); }
  if (ad.conversionRanking === "BELOW_AVERAGE") { score -= 5; }

  // Conversions bonus
  if (ad.conversions > 5) { score += 5; signals.push(`${ad.conversions} Conversions — bewährt`); }

  return { score: Math.max(0, Math.min(100, score)), signals };
}

// ── Classification ──

function classifyAd(ad: AdSignal, score: number): AdClassification {
  if (score === -1) return "INSUFFICIENT_DATA";
  if (ad.frequency > 3.5 && score < 60) return "FATIGUED";
  if (ad.frequency > 5.0) return "FATIGUED";
  if (score >= 80) return "WINNER";
  if (score >= 65) return "POTENTIAL_WINNER";
  if (score >= 40) return "AVERAGE";
  if (score >= 25) return "UNDERPERFORMER";
  return "LOSER";
}

function classificationToAction(classification: AdClassification, ad: AdSignal): { action: BrainActionType | null; urgency: "HIGH" | "MEDIUM" | "LOW" } {
  switch (classification) {
    case "WINNER":
      return { action: "DUPLICATE_ADSET", urgency: "MEDIUM" };
    case "POTENTIAL_WINNER":
      return { action: "SCALE_BUDGET_UP", urgency: "LOW" };
    case "FATIGUED":
      return { action: "PAUSE_AD", urgency: "HIGH" };
    case "LOSER":
      return { action: "PAUSE_AD", urgency: "MEDIUM" };
    case "UNDERPERFORMER":
      if (ad.spend > 50 && ad.roas < 0.5) return { action: "PAUSE_AD", urgency: "MEDIUM" };
      return { action: null, urgency: "LOW" };
    default:
      return { action: null, urgency: "LOW" };
  }
}

// ── Main Analysis Function ──

export async function analyzeClientPortfolio(clientId: string): Promise<PortfolioAnalysis> {
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  // Get all recent ad performance data
  const performances = await prisma.adPerformance.findMany({
    where: {
      clientId,
      importedAt: { gte: weekAgo },
    },
    orderBy: { spend: "desc" },
  });

  // Also get GeneratedCreative data for hypothesis/funnel info
  const generatedCreatives = await prisma.generatedCreative.findMany({
    where: {
      batch: { clientId },
      adPerformances: { some: { importedAt: { gte: weekAgo } } },
    },
    select: {
      id: true,
      headline: true,
      primaryText: true,
      pillar: true,
      funnelStage: true,
      hypothesis: true,
      format: true,
    },
  });
  const gcMap = new Map(generatedCreatives.map((gc) => [gc.id, gc]));

  // Build AdSignal array (deduplicate by metaAdId)
  const adMap = new Map<string, AdSignal>();
  for (const perf of performances) {
    if (!perf.metaAdId) continue;
    const existing = adMap.get(perf.metaAdId);
    // Keep the one with higher spend (most recent/comprehensive)
    if (existing && existing.spend >= perf.spend) continue;

    const gc = gcMap.get(perf.creativeId);
    adMap.set(perf.metaAdId, {
      metaAdId: perf.metaAdId,
      creativeId: perf.creativeId,
      creativeName: gc?.headline || perf.metaAdId,
      impressions: perf.impressions,
      clicks: perf.clicks,
      spend: perf.spend,
      ctr: perf.ctr,
      cpc: perf.cpc,
      cpm: perf.cpm,
      roas: perf.roas,
      conversions: perf.conversions,
      revenue: perf.revenue,
      frequency: perf.frequency || 0,
      thumbStopRate: perf.thumbStopRate,
      holdRate: perf.holdRate || 0,
      reach: perf.reach || 0,
      qualityRanking: perf.qualityRanking,
      engagementRanking: perf.engagementRanking,
      conversionRanking: perf.conversionRanking,
      funnelStage: gc?.funnelStage || null,
      hypothesis: gc?.hypothesis || null,
      pillar: gc?.pillar || null,
      headline: gc?.headline || null,
      primaryText: gc?.primaryText || null,
    });
  }

  const ads = Array.from(adMap.values());
  const benchmarks = calculateBenchmarks(ads);

  // Score and classify each ad
  const verdicts: AdVerdict[] = ads.map((ad) => {
    const { score, signals } = scoreAd(ad, benchmarks);
    const classification = classifyAd(ad, score);
    const { action, urgency } = classificationToAction(classification, ad);

    let reasoning = "";
    switch (classification) {
      case "WINNER":
        reasoning = `Top-Performer mit Score ${score}/100. ROAS ${ad.roas.toFixed(2)}, CTR ${(ad.ctr * 100).toFixed(2)}%. Empfehlung: Skalieren/Duplizieren.`;
        break;
      case "POTENTIAL_WINNER":
        reasoning = `Gute Performance mit Score ${score}/100. Potential für Skalierung bei stabilen Metriken.`;
        break;
      case "FATIGUED":
        reasoning = `Creative Fatigue erkannt. Frequency ${ad.frequency.toFixed(1)}, Performance sinkt. Empfehlung: Pausieren und neue Variante erstellen.`;
        break;
      case "LOSER":
        reasoning = `Schwache Performance mit Score ${score}/100. Spend €${ad.spend.toFixed(2)} ohne ausreichenden Return.`;
        break;
      case "UNDERPERFORMER":
        reasoning = `Unterdurchschnittliche Performance. Score ${score}/100. Beobachten oder Budget senken.`;
        break;
      case "INSUFFICIENT_DATA":
        reasoning = "Zu wenig Daten für eine Bewertung. Mindestens 500 Impressions nötig.";
        break;
      default:
        reasoning = `Durchschnittliche Performance. Score ${score}/100.`;
    }

    return {
      metaAdId: ad.metaAdId,
      creativeId: ad.creativeId,
      classification,
      score,
      reasoning,
      signals,
      recommendedAction: action,
      urgency,
      metrics: {
        impressions: ad.impressions,
        clicks: ad.clicks,
        spend: ad.spend,
        ctr: ad.ctr,
        roas: ad.roas,
        cpm: ad.cpm,
        frequency: ad.frequency,
        thumbStopRate: ad.thumbStopRate,
        conversions: ad.conversions,
        revenue: ad.revenue,
      },
    };
  });

  // Categorize
  const winners = verdicts.filter((v) => v.classification === "WINNER" || v.classification === "POTENTIAL_WINNER");
  const losers = verdicts.filter((v) => v.classification === "LOSER" || v.classification === "UNDERPERFORMER");
  const fatigued = verdicts.filter((v) => v.classification === "FATIGUED");
  const scalingCandidates = verdicts.filter((v) => v.classification === "WINNER" && v.score >= 80);

  // Extract patterns from winners
  const winnerAds = ads.filter((a) => {
    const v = verdicts.find((v2) => v2.metaAdId === a.metaAdId);
    return v && (v.classification === "WINNER" || v.classification === "POTENTIAL_WINNER");
  });

  const topHooks = winnerAds
    .filter((a) => a.thumbStopRate > 0.3 && a.headline)
    .map((a) => a.headline!)
    .slice(0, 5);

  const topAngles = winnerAds
    .filter((a) => a.pillar)
    .map((a) => a.pillar!)
    .filter((v, i, arr) => arr.indexOf(v) === i)
    .slice(0, 5);

  const topFormats = winnerAds
    .filter((a) => a.funnelStage)
    .map((a) => a.funnelStage!)
    .filter((v, i, arr) => arr.indexOf(v) === i);

  // Winning patterns
  const winningPatterns: string[] = [];
  if (winnerAds.some((a) => a.thumbStopRate > 0.35)) {
    winningPatterns.push("Starke Hooks (Hook Rate > 35%) performen gut");
  }
  if (winnerAds.some((a) => a.roas > 3.0)) {
    winningPatterns.push("ROAS > 3.0 bei erfolgreichen Creatives");
  }
  const avgWinnerFreq = winnerAds.reduce((s, a) => s + a.frequency, 0) / (winnerAds.length || 1);
  if (avgWinnerFreq < 2.5) {
    winningPatterns.push("Winner haben niedrige Frequency (< 2.5)");
  }

  // Portfolio health score
  const scoredVerdicts = verdicts.filter((v) => v.score >= 0);
  const avgScore = scoredVerdicts.length > 0
    ? scoredVerdicts.reduce((s, v) => s + v.score, 0) / scoredVerdicts.length
    : 0;
  const fatigueRatio = ads.length > 0 ? fatigued.length / ads.length : 0;
  const winnerRatio = ads.length > 0 ? winners.length / ads.length : 0;
  const healthScore = Math.round(
    Math.min(100, Math.max(0,
      avgScore * 0.4 +
      (winnerRatio * 100) * 0.3 +
      ((1 - fatigueRatio) * 100) * 0.3
    ))
  );

  let healthSummary: string;
  if (healthScore >= 75) healthSummary = "Portfolio in exzellentem Zustand. Mehrere Winner aktiv, geringe Fatigue.";
  else if (healthScore >= 50) healthSummary = "Portfolio stabil. Optimierungspotential vorhanden.";
  else if (healthScore >= 25) healthSummary = "Portfolio braucht Aufmerksamkeit. Hohe Fatigue oder wenig Winner.";
  else healthSummary = "Portfolio kritisch. Dringendes Handeln erforderlich.";

  if (ads.length === 0) {
    healthSummary = "Keine aktiven Ads. Performance-Daten werden benötigt.";
  }

  return {
    clientId,
    analyzedAt: new Date(),
    totalAds: ads.length,
    verdicts,
    winners,
    losers,
    fatigued,
    scalingCandidates,
    topHooks,
    topAngles,
    topFormats,
    winningPatterns,
    healthScore,
    healthSummary,
  };
}
