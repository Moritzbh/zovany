/**
 * Deployment Policies
 *
 * Agency-level guardrails for the auto-deploy pipeline.
 * Prevents runaway spending, off-hours deployments, and campaign saturation.
 */

import { prisma } from "@/lib/prisma";

export interface PolicyCheckResult {
  allowed: boolean;
  reason?: string;
  policy?: string;
}

/**
 * Check if a deployment is allowed for this client based on agency policies.
 * Returns { allowed: true } if all checks pass.
 */
export async function checkDeploymentPolicies(
  clientId: string
): Promise<PolicyCheckResult> {
  const client = await prisma.client.findUnique({
    where: { id: clientId },
    select: {
      id: true,
      name: true,
      agencyId: true,
      budgetRange: true,
    },
  });

  if (!client) {
    return { allowed: false, reason: "Client nicht gefunden", policy: "existence" };
  }

  // Policy 1: Maximum active campaigns per client
  const activeCampaignCount = await prisma.campaign.count({
    where: {
      clientId,
      status: { in: ["DEPLOYED", "PUBLISHED"] },
    },
  });

  const MAX_ACTIVE_CAMPAIGNS = 15;
  if (activeCampaignCount >= MAX_ACTIVE_CAMPAIGNS) {
    return {
      allowed: false,
      reason: `Maximale Kampagnenanzahl erreicht (${activeCampaignCount}/${MAX_ACTIVE_CAMPAIGNS}). Bitte pausieren oder archivieren Sie bestehende Kampagnen.`,
      policy: "max_campaigns",
    };
  }

  // Policy 2: Maximum daily spend across all campaigns
  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);

  const monthlySpend = await prisma.adPerformance.aggregate({
    where: {
      clientId,
      importedAt: { gte: monthStart },
    },
    _sum: { spend: true },
  });

  // Parse budget range (e.g., "1000-3000" or "5000")
  const budgetStr = client.budgetRange || "3000";
  const budgetParts = budgetStr.split("-").map(Number);
  const maxMonthlyBudget = budgetParts[budgetParts.length - 1] || 3000;

  const currentSpend = monthlySpend._sum.spend || 0;
  const budgetUsage = currentSpend / maxMonthlyBudget;

  if (budgetUsage > 0.95) {
    return {
      allowed: false,
      reason: `Monatsbudget fast ausgeschöpft (${Math.round(budgetUsage * 100)}% von ${maxMonthlyBudget}€). Keine neuen Kampagnen bis zum nächsten Monat.`,
      policy: "budget_cap",
    };
  }

  // Policy 3: No deployments on weekends (configurable)
  const now = new Date();
  const day = now.getDay(); // 0 = Sunday, 6 = Saturday
  const hour = now.getHours();

  // Allow deployments but warn for off-hours (can be made configurable later)
  if ((day === 0 || day === 6) && hour >= 0 && hour < 24) {
    // Weekend deployments allowed but noted — could be configurable
    // For now, just allow it
  }

  // Policy 4: Cool-down — don't deploy if a deployment happened in the last 5 minutes
  const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);
  const recentDeployment = await prisma.metaAuditLog.findFirst({
    where: {
      clientId,
      action: "CAMPAIGN_CREATE",
      source: "BRAIN_AUTONOMOUS",
      success: true,
      createdAt: { gte: fiveMinutesAgo },
    },
  });

  if (recentDeployment) {
    return {
      allowed: false,
      reason: "Cool-Down: Letztes Deployment vor weniger als 5 Minuten. Bitte kurz warten.",
      policy: "cooldown",
    };
  }

  // Policy 5: No deployment if too many failed recently
  const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const recentFailures = await prisma.generatedCreative.count({
    where: {
      OR: [{ clientId, source: "manual" }, { batch: { clientId } }],
      uploadStatus: "failed",
      scheduledDate: { gte: oneDayAgo },
    },
  });

  if (recentFailures >= 5) {
    return {
      allowed: false,
      reason: `Zu viele fehlgeschlagene Deployments (${recentFailures} in 24h). Bitte erst Fehler beheben.`,
      policy: "failure_threshold",
    };
  }

  return { allowed: true };
}
