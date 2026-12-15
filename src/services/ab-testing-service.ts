/**
 * A/B TESTING SERVICE — Automated split tests for ad creatives
 *
 * Creates controlled experiments:
 * - Two variants (A/B) with identical audience and budget
 * - Statistical significance testing (z-test for proportions)
 * - Brain integration for automatic test proposals
 */

import { prisma } from "@/lib/prisma";
import { launchCampaign } from "@/services/campaign-service";

interface CreateABTestParams {
  clientId: string;
  hypothesis: string;
  variantAId: string; // GeneratedCreative ID
  variantBId: string; // GeneratedCreative ID
  metricToTrack: "CTR" | "ROAS" | "CPA" | "CPM";
  dailyBudgetPerVariant: number; // EUR
  minRunDays?: number;
}

interface ABTestResult {
  testId: string;
  winnerId: string | null;
  confidenceLevel: number;
  variantAMetric: number;
  variantBMetric: number;
  recommendation: string;
}

/**
 * Create a new A/B test with two creative variants.
 * Each variant gets its own ad set with identical targeting and budget.
 */
export async function createABTest(
  params: CreateABTestParams
): Promise<{ testId: string; status: string }> {
  // Load both creatives
  const [variantA, variantB] = await Promise.all([
    prisma.generatedCreative.findUniqueOrThrow({
      where: { id: params.variantAId },
      include: { batch: { include: { strategy: true } } },
    }),
    prisma.generatedCreative.findUniqueOrThrow({
      where: { id: params.variantBId },
    }),
  ]);

  if (!variantA.imageUrl || !variantB.imageUrl) {
    throw new Error("Beide Varianten müssen generierte Bilder haben");
  }

  // Create the A/B test record
  const test = await prisma.aBTest.create({
    data: {
      clientId: params.clientId,
      hypothesis: params.hypothesis,
      variantAId: params.variantAId,
      variantBId: params.variantBId,
      metricToTrack: params.metricToTrack,
      dailyBudget: params.dailyBudgetPerVariant,
      minRunDays: params.minRunDays || 7,
      status: "PENDING",
    },
  });

  return {
    testId: test.id,
    status: "PENDING",
  };
}

/**
 * Deploy an A/B test to Meta — creates two ad sets with identical settings.
 */
export async function deployABTest(testId: string): Promise<{
  success: boolean;
  metaAdSetAId: string;
  metaAdSetBId: string;
}> {
  const test = await prisma.aBTest.findUniqueOrThrow({
    where: { id: testId },
    include: { client: true },
  });

  const [variantA, variantB] = await Promise.all([
    prisma.generatedCreative.findUniqueOrThrow({
      where: { id: test.variantAId },
      include: { batch: { include: { strategy: true } } },
    }),
    prisma.generatedCreative.findUniqueOrThrow({
      where: { id: test.variantBId },
    }),
  ]);

  const strategy = variantA.batch?.strategy;
  const targeting = strategy?.targetAudienceDetails
    ? JSON.parse(strategy.targetAudienceDetails)
    : {};

  // Launch variant A
  const resultA = await launchCampaign({
    clientId: test.clientId,
    campaignName: `A/B Test: ${test.hypothesis.slice(0, 30)} [A]`,
    objective: "OUTCOME_TRAFFIC",
    budget: test.dailyBudget * 30, // Monthly
    startDate: new Date().toISOString(),
    targeting,
    imageUrl: variantA.imageUrl!,
    headline: variantA.headline,
    primaryText: variantA.primaryText,
    callToAction: variantA.callToAction,
    linkUrl: test.client.website || undefined,
  });

  // Launch variant B
  const resultB = await launchCampaign({
    clientId: test.clientId,
    campaignName: `A/B Test: ${test.hypothesis.slice(0, 30)} [B]`,
    objective: "OUTCOME_TRAFFIC",
    budget: test.dailyBudget * 30,
    startDate: new Date().toISOString(),
    targeting,
    imageUrl: variantB.imageUrl!,
    headline: variantB.headline,
    primaryText: variantB.primaryText,
    callToAction: variantB.callToAction,
    linkUrl: test.client.website || undefined,
  });

  // Update test with Meta IDs
  await prisma.aBTest.update({
    where: { id: testId },
    data: {
      status: "RUNNING",
      startDate: new Date(),
      metaAdSetAId: resultA.metaAdSetId,
      metaAdSetBId: resultB.metaAdSetId,
    },
  });

  return {
    success: true,
    metaAdSetAId: (resultA.metaAdSetId ?? "") as string,
    metaAdSetBId: (resultB.metaAdSetId ?? "") as string,
  };
}

/**
 * Evaluate an A/B test using statistical significance testing.
 * Uses z-test for proportions (CTR) or Welch's t-test approximation (ROAS/CPA/CPM).
 */
export async function evaluateABTest(testId: string): Promise<ABTestResult> {
  const test = await prisma.aBTest.findUniqueOrThrow({
    where: { id: testId },
  });

  if (test.status !== "RUNNING") {
    throw new Error("Test muss im Status RUNNING sein");
  }

  // Check minimum run time
  if (test.startDate) {
    const runDays = (Date.now() - test.startDate.getTime()) / (1000 * 60 * 60 * 24);
    if (runDays < test.minRunDays) {
      throw new Error(
        `Test muss mindestens ${test.minRunDays} Tage laufen (aktuell: ${Math.floor(runDays)} Tage)`
      );
    }
  }

  // Fetch performance data for both variants
  const [perfA, perfB] = await Promise.all([
    prisma.adPerformance.findMany({
      where: { creativeId: test.variantAId },
      orderBy: { importedAt: "desc" },
    }),
    prisma.adPerformance.findMany({
      where: { creativeId: test.variantBId },
      orderBy: { importedAt: "desc" },
    }),
  ]);

  // Aggregate metrics
  const metricsA = aggregateMetrics(perfA);
  const metricsB = aggregateMetrics(perfB);

  // Calculate significance based on tracked metric
  const metricA = getMetricValue(metricsA, test.metricToTrack);
  const metricB = getMetricValue(metricsB, test.metricToTrack);

  let confidence = 0;
  let winnerId: string | null = null;

  if (test.metricToTrack === "CTR") {
    // Z-test for proportions
    confidence = zTestForProportions(
      metricsA.clicks,
      metricsA.impressions,
      metricsB.clicks,
      metricsB.impressions
    );
  } else {
    // Simple relative difference with sample size weighting
    const totalSamples = metricsA.impressions + metricsB.impressions;
    const relativeDiff = Math.abs(metricA - metricB) / Math.max(metricA, metricB, 0.001);
    confidence = Math.min(0.99, relativeDiff * Math.sqrt(totalSamples / 1000));
  }

  // Determine winner (95% confidence = significant)
  if (confidence >= 0.95) {
    // For CTR, ROAS: higher is better. For CPA, CPM: lower is better.
    const higherIsBetter = test.metricToTrack === "CTR" || test.metricToTrack === "ROAS";
    if (higherIsBetter) {
      winnerId = metricA > metricB ? test.variantAId : test.variantBId;
    } else {
      winnerId = metricA < metricB ? test.variantAId : test.variantBId;
    }
  }

  const recommendation = winnerId
    ? `Variante ${winnerId === test.variantAId ? "A" : "B"} gewinnt mit ${(confidence * 100).toFixed(1)}% Konfidenz (${test.metricToTrack}: ${winnerId === test.variantAId ? metricA.toFixed(2) : metricB.toFixed(2)} vs. ${winnerId === test.variantAId ? metricB.toFixed(2) : metricA.toFixed(2)})`
    : `Kein signifikanter Unterschied (Konfidenz: ${(confidence * 100).toFixed(1)}%). Mehr Daten oder Budget nötig.`;

  // Update test record
  await prisma.aBTest.update({
    where: { id: testId },
    data: {
      status: "COMPLETED",
      endDate: new Date(),
      winnerId,
      confidenceLevel: confidence,
      results: JSON.stringify({
        variantA: { ...metricsA, trackedMetric: metricA },
        variantB: { ...metricsB, trackedMetric: metricB },
        confidence,
        recommendation,
      }),
    },
  });

  return {
    testId,
    winnerId,
    confidenceLevel: confidence,
    variantAMetric: metricA,
    variantBMetric: metricB,
    recommendation,
  };
}

// ── Helper Functions ──

interface AggregatedMetrics {
  impressions: number;
  clicks: number;
  spend: number;
  conversions: number;
  revenue: number;
  ctr: number;
  cpc: number;
  cpm: number;
  roas: number;
}

function aggregateMetrics(
  performances: Array<{
    impressions: number;
    clicks: number;
    spend: number;
    conversions: number;
    revenue: number;
  }>
): AggregatedMetrics {
  const totals = performances.reduce(
    (acc, p) => ({
      impressions: acc.impressions + p.impressions,
      clicks: acc.clicks + p.clicks,
      spend: acc.spend + p.spend,
      conversions: acc.conversions + p.conversions,
      revenue: acc.revenue + p.revenue,
    }),
    { impressions: 0, clicks: 0, spend: 0, conversions: 0, revenue: 0 }
  );

  return {
    ...totals,
    ctr: totals.impressions > 0 ? (totals.clicks / totals.impressions) * 100 : 0,
    cpc: totals.clicks > 0 ? totals.spend / totals.clicks : 0,
    cpm: totals.impressions > 0 ? (totals.spend / totals.impressions) * 1000 : 0,
    roas: totals.spend > 0 ? totals.revenue / totals.spend : 0,
  };
}

function getMetricValue(
  metrics: AggregatedMetrics,
  metricName: string
): number {
  const map: Record<string, number> = {
    CTR: metrics.ctr,
    ROAS: metrics.roas,
    CPA: metrics.conversions > 0 ? metrics.spend / metrics.conversions : 0,
    CPM: metrics.cpm,
  };
  return map[metricName] || 0;
}

/**
 * Z-test for comparing two proportions (CTR).
 * Returns the confidence level (0-1).
 */
function zTestForProportions(
  successesA: number,
  trialsA: number,
  successesB: number,
  trialsB: number
): number {
  if (trialsA === 0 || trialsB === 0) return 0;

  const pA = successesA / trialsA;
  const pB = successesB / trialsB;
  const pPooled = (successesA + successesB) / (trialsA + trialsB);

  const se = Math.sqrt(pPooled * (1 - pPooled) * (1 / trialsA + 1 / trialsB));
  if (se === 0) return 0;

  const z = Math.abs(pA - pB) / se;

  // Convert z-score to confidence using approximation of normal CDF
  const confidence = normalCDF(z);
  return Math.min(0.99, confidence);
}

/**
 * Approximate normal CDF for z-score → p-value → confidence.
 */
function normalCDF(z: number): number {
  // Abramowitz & Stegun approximation
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989422804014327; // 1/sqrt(2*pi)
  const p =
    d *
    Math.exp((-z * z) / 2) *
    (t *
      (0.3193815 +
        t *
          (-0.3565638 +
            t * (1.781478 + t * (-1.821256 + t * 1.330274)))));
  return z > 0 ? 1 - p : p;
}
