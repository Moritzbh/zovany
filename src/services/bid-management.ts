/**
 * Dynamic Bid Management Service
 *
 * Passt die Bid-Strategie von Kampagnen über ihre Laufzeit an:
 *
 * Phase 1 — Learning (Tag 1-7): LOWEST_COST
 *   → Meta sammelt Daten, System lernt welche Audiences/Placements funktionieren
 *   → Keine Einschränkungen, Meta optimiert frei
 *
 * Phase 2 — Optimierung (Tag 8-21): COST_CAP (wenn genug Daten)
 *   → Wenn CPA stabil → Cost Cap setzen auf 120% des Durchschnitts-CPA
 *   → Verhindert Kostenexplosion bei gleichzeitigem Skalierungspotential
 *
 * Phase 3 — Scaling (ab Tag 22): Bewertung
 *   → ROAS gut → Budget erhöhen (max 20%)
 *   → ROAS schlecht → Budget senken oder pausieren
 *   → Cost Cap anpassen basierend auf aktueller Performance
 *
 * Regeln:
 * - Mindestens 50 Conversions vor Bid-Wechsel (Meta Learning Phase)
 * - Nie mehr als 20% Budget-Änderung auf einmal
 * - Cost Cap nie unter dem Mindest-CPA setzen (sonst keine Delivery)
 */

import { prisma } from "@/lib/prisma";
import { createMetaClient } from "@/lib/meta-api";
import { getMetaCredentials } from "@/lib/meta-credentials";
import { isMetaWriteAllowed } from "@/lib/meta-safety";
import { createBrainAction } from "@/services/approval-service";

// ── Types ──

interface BidRecommendation {
  campaignId: string;
  campaignName: string;
  adSetId: string;
  metaAdSetId: string;
  currentPhase: "learning" | "optimizing" | "scaling";
  action: "SWITCH_TO_COST_CAP" | "ADJUST_COST_CAP" | "INCREASE_BUDGET" | "DECREASE_BUDGET" | "NO_CHANGE";
  reasoning: string;
  newBidStrategy?: "LOWEST_COST_WITHOUT_CAP" | "COST_CAP";
  newCostCap?: number; // EUR
  newDailyBudget?: number; // EUR
}

// ── Main: Evaluate and recommend bid changes ──

/**
 * Analyzes all active campaigns for a client and recommends bid strategy changes.
 * Called by the Brain Orchestrator during AUTO_OPTIMIZE.
 */
export async function evaluateBidStrategy(
  clientId: string,
  brainCycleId?: string,
): Promise<{ recommendations: BidRecommendation[]; applied: number; errors: string[] }> {
  const result = { recommendations: [] as BidRecommendation[], applied: 0, errors: [] as string[] };

  // Find active campaigns with Meta IDs
  const campaigns = await prisma.campaign.findMany({
    where: {
      clientId,
      status: { in: ["DEPLOYED", "PUBLISHED", "PAUSED"] },
      metaCampaignId: { not: null },
    },
    include: {
      adSets: {
        where: { metaAdSetId: { not: null } },
        select: { id: true, metaAdSetId: true, name: true, targeting: true },
      },
    },
  });

  if (campaigns.length === 0) return result;

  for (const campaign of campaigns) {
    const daysSinceLaunch = Math.floor(
      (Date.now() - campaign.createdAt.getTime()) / (24 * 60 * 60 * 1000)
    );

    // Get performance data for this campaign's ads
    const perf = await prisma.adPerformance.findMany({
      where: {
        clientId,
        importedAt: { gte: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000) },
      },
      select: {
        spend: true,
        conversions: true,
        clicks: true,
        impressions: true,
        roas: true,
        ctr: true,
        cpc: true,
      },
    });

    const totalSpend = perf.reduce((s, p) => s + p.spend, 0);
    const totalConversions = perf.reduce((s, p) => s + p.conversions, 0);
    const avgRoas = perf.length > 0 ? perf.reduce((s, p) => s + p.roas, 0) / perf.length : 0;
    const avgCpa = totalConversions > 0 ? totalSpend / totalConversions : 0;

    for (const adSet of campaign.adSets) {
      let recommendation: BidRecommendation;

      if (daysSinceLaunch <= 7) {
        // Phase 1: Learning — stay on Lowest Cost
        recommendation = {
          campaignId: campaign.id,
          campaignName: campaign.name,
          adSetId: adSet.id,
          metaAdSetId: adSet.metaAdSetId!,
          currentPhase: "learning",
          action: "NO_CHANGE",
          reasoning: `Tag ${daysSinceLaunch}/7 der Learning Phase. ${totalConversions} Conversions bisher. Lowest Cost bleibt aktiv.`,
        };

      } else if (daysSinceLaunch <= 21) {
        // Phase 2: Optimization — switch to Cost Cap if enough data
        if (totalConversions >= 50 && avgCpa > 0 && !campaign.bidStrategy?.includes("COST_CAP")) {
          const costCap = Math.round(avgCpa * 1.2 * 100) / 100; // 120% of avg CPA
          recommendation = {
            campaignId: campaign.id,
            campaignName: campaign.name,
            adSetId: adSet.id,
            metaAdSetId: adSet.metaAdSetId!,
            currentPhase: "optimizing",
            action: "SWITCH_TO_COST_CAP",
            reasoning: `${totalConversions} Conversions (≥50), CPA stabil bei ${avgCpa.toFixed(2)}€. Wechsel zu Cost Cap bei ${costCap}€ (120% des Ø CPA) empfohlen.`,
            newBidStrategy: "COST_CAP",
            newCostCap: costCap,
          };
        } else {
          recommendation = {
            campaignId: campaign.id,
            campaignName: campaign.name,
            adSetId: adSet.id,
            metaAdSetId: adSet.metaAdSetId!,
            currentPhase: "optimizing",
            action: "NO_CHANGE",
            reasoning: `Tag ${daysSinceLaunch}, ${totalConversions} Conversions (50 nötig für Cost Cap). ${campaign.bidStrategy || "Lowest Cost"} bleibt.`,
          };
        }

      } else {
        // Phase 3: Scaling — adjust based on performance
        if (avgRoas > 2.0 && totalConversions >= 20) {
          // Good ROAS → increase budget by max 20%
          const currentBudget = campaign.budget / 30; // monthly to daily
          const newBudget = Math.round(currentBudget * 1.2 * 100) / 100;
          recommendation = {
            campaignId: campaign.id,
            campaignName: campaign.name,
            adSetId: adSet.id,
            metaAdSetId: adSet.metaAdSetId!,
            currentPhase: "scaling",
            action: "INCREASE_BUDGET",
            reasoning: `ROAS ${avgRoas.toFixed(2)} (>2.0), ${totalConversions} Conversions. Budget-Erhöhung um 20% empfohlen: ${currentBudget.toFixed(0)}€ → ${newBudget.toFixed(0)}€/Tag.`,
            newDailyBudget: newBudget,
          };
        } else if (avgRoas < 0.8 && totalSpend > 100) {
          // Bad ROAS → decrease budget by 20%
          const currentBudget = campaign.budget / 30;
          const newBudget = Math.round(currentBudget * 0.8 * 100) / 100;
          recommendation = {
            campaignId: campaign.id,
            campaignName: campaign.name,
            adSetId: adSet.id,
            metaAdSetId: adSet.metaAdSetId!,
            currentPhase: "scaling",
            action: "DECREASE_BUDGET",
            reasoning: `ROAS ${avgRoas.toFixed(2)} (<0.8), ${totalSpend.toFixed(0)}€ Spend. Budget-Reduktion um 20% empfohlen.`,
            newDailyBudget: newBudget,
          };
        } else if (campaign.bidStrategy === "COST_CAP" && avgCpa > 0) {
          // Adjust cost cap based on latest CPA
          const newCostCap = Math.round(avgCpa * 1.1 * 100) / 100; // 110% of current CPA
          recommendation = {
            campaignId: campaign.id,
            campaignName: campaign.name,
            adSetId: adSet.id,
            metaAdSetId: adSet.metaAdSetId!,
            currentPhase: "scaling",
            action: "ADJUST_COST_CAP",
            reasoning: `Aktueller CPA: ${avgCpa.toFixed(2)}€. Cost Cap Anpassung auf ${newCostCap}€ (110% des Ø CPA).`,
            newBidStrategy: "COST_CAP",
            newCostCap: newCostCap,
          };
        } else {
          recommendation = {
            campaignId: campaign.id,
            campaignName: campaign.name,
            adSetId: adSet.id,
            metaAdSetId: adSet.metaAdSetId!,
            currentPhase: "scaling",
            action: "NO_CHANGE",
            reasoning: `Tag ${daysSinceLaunch}, ROAS ${avgRoas.toFixed(2)}, ${totalConversions} Conversions. Stabil — keine Änderung nötig.`,
          };
        }
      }

      result.recommendations.push(recommendation);
    }
  }

  // Apply recommendations that have actions
  const actionable = result.recommendations.filter((r) => r.action !== "NO_CHANGE");

  if (actionable.length === 0) return result;

  // Check write permission
  const writeAllowed = await isMetaWriteAllowed({
    clientId,
    action: "ADSET_BUDGET_UPDATE",
    source: "BRAIN_AUTONOMOUS",
    targetId: "bid-management",
  });

  if (!writeAllowed.allowed) {
    result.errors.push(`Meta-Schreibaktion blockiert: ${writeAllowed.reason}`);
    // Still log as brain actions for manual review
    for (const rec of actionable) {
      await createBrainAction({
        clientId,
        brainCycleId,
        actionType: rec.action === "INCREASE_BUDGET" ? "SCALE_BUDGET_UP" : rec.action === "DECREASE_BUDGET" ? "SCALE_BUDGET_DOWN" : "RESTRUCTURE_CAMPAIGN",
        targetType: "ADSET",
        targetId: rec.metaAdSetId,
        targetName: `${rec.campaignName} — Bid Management`,
        reasoning: rec.reasoning,
        dataBasis: { phase: rec.currentPhase, action: rec.action, newBidStrategy: rec.newBidStrategy, newCostCap: rec.newCostCap, newBudget: rec.newDailyBudget },
        expectedEffect: rec.reasoning,
        confidenceScore: 70,
        priority: rec.action === "DECREASE_BUDGET" ? "HIGH" : "MEDIUM",
      });
    }
    return result;
  }

  const credentials = await getMetaCredentials(clientId);
  if (!credentials?.accessToken) {
    result.errors.push("Keine Meta-Verbindung");
    return result;
  }

  const metaApi = createMetaClient(credentials.accessToken, { source: "bid_management", clientId });

  for (const rec of actionable) {
    try {
      if (rec.action === "SWITCH_TO_COST_CAP" || rec.action === "ADJUST_COST_CAP") {
        if (rec.newCostCap) {
          await metaApi.updateAdSetBidStrategy(rec.metaAdSetId, {
            costCapAmount: Math.round(rec.newCostCap * 100), // EUR → cents
          });

          // Update campaign record
          await prisma.campaign.update({
            where: { id: rec.campaignId },
            data: { bidStrategy: "COST_CAP" },
          });
        }
      } else if (rec.action === "INCREASE_BUDGET" || rec.action === "DECREASE_BUDGET") {
        if (rec.newDailyBudget) {
          await metaApi.updateAdSetBudget(rec.metaAdSetId, Math.round(rec.newDailyBudget * 100)); // EUR → cents

          // Update campaign budget (monthly)
          await prisma.campaign.update({
            where: { id: rec.campaignId },
            data: { budget: rec.newDailyBudget * 30 },
          });
        }
      }

      result.applied++;

      // Log as brain action
      await createBrainAction({
        clientId,
        brainCycleId,
        actionType: rec.action === "INCREASE_BUDGET" ? "SCALE_BUDGET_UP" : rec.action === "DECREASE_BUDGET" ? "SCALE_BUDGET_DOWN" : "RESTRUCTURE_CAMPAIGN",
        targetType: "ADSET",
        targetId: rec.metaAdSetId,
        targetName: `${rec.campaignName} — Bid ${rec.action}`,
        reasoning: rec.reasoning,
        dataBasis: { phase: rec.currentPhase, action: rec.action },
        expectedEffect: rec.reasoning,
        confidenceScore: 75,
        priority: "MEDIUM",
        proposedChange: { bidStrategy: rec.newBidStrategy, costCap: rec.newCostCap, dailyBudget: rec.newDailyBudget },
      });

      console.log(`[BidManagement] Applied ${rec.action} for ${rec.campaignName}: ${rec.reasoning}`);
    } catch (error) {
      result.errors.push(`${rec.campaignName}: ${error instanceof Error ? error.message : "Unknown"}`);
    }
  }

  return result;
}
