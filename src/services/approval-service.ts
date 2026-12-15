/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * APPROVAL SERVICE — Action Queue Management
 *
 * Manages the lifecycle of BrainActions:
 * 1. Brain creates actions → queued as PENDING
 * 2. Auto-approve check → approved automatically or waiting for human
 * 3. Human approves/rejects → status update
 * 4. Executor processes approved actions → Meta API calls
 * 5. Audit trail for everything
 */

import { prisma } from "@/lib/prisma";
import { isMetaWriteAllowed, type MetaWriteAction } from "@/lib/meta-safety";
import { createMetaClient } from "@/lib/meta-api";
import { getMetaCredentials } from "@/lib/meta-credentials";
import { logMetaAction } from "@/lib/meta-audit-log";
import {
  canAutoApprove,
  assessRisk,
  type BrainActionType,
} from "@/lib/risk-classification";
import { launchCampaign } from "@/services/campaign-service";

// ── Types ──

export interface CreateBrainActionParams {
  clientId: string;
  brainCycleId?: string;
  actionType: BrainActionType;
  targetType: "AD" | "ADSET" | "CAMPAIGN" | "CREATIVE" | "AUDIENCE";
  targetId?: string;
  targetName?: string;
  reasoning: string;
  dataBasis?: Record<string, unknown>;
  expectedEffect?: string;
  confidenceScore?: number;
  priority?: "HIGH" | "MEDIUM" | "LOW";
  proposedChange?: Record<string, unknown>;
  budgetChangePct?: number;
  proposedDailySpend?: number;
}

export interface ActionQueueSummary {
  pending: number;
  approved: number;
  executing: number;
  executed: number;
  failed: number;
  rejected: number;
  todayActions: number;
  todayBudget: number;
}

// ── Get or Create Autonomy Settings ──

export async function getAutonomySettings(clientId: string) {
  let settings = await prisma.autonomySettings.findUnique({
    where: { clientId },
  });

  if (!settings) {
    settings = await prisma.autonomySettings.create({
      data: { clientId },
    });
  }

  return settings;
}

// ── Create Brain Action ──

export async function createBrainAction(params: CreateBrainActionParams): Promise<string> {
  const settings = await getAutonomySettings(params.clientId);

  // Assess risk dynamically
  const risk = assessRisk({
    actionType: params.actionType,
    budgetChangePct: params.budgetChangePct,
    proposedDailySpend: params.proposedDailySpend,
  });

  // Check if action can be auto-approved
  const autoApproveCheck = canAutoApprove({
    actionType: params.actionType,
    riskLevel: risk.level,
    autonomyMode: settings.mode as "MANUAL" | "SEMI_AUTO" | "CONTROLLED_AUTO",
    autoApproveSettings: {
      autoApprovePauseAd: settings.autoApprovePauseAd,
      autoApproveActivateAd: settings.autoApproveActivateAd,
      autoApproveScaleBudget: settings.autoApproveScaleBudget,
      autoApproveDuplicate: settings.autoApproveDuplicate,
      autoApproveDeploy: settings.autoApproveDeploy,
      autoApproveCreative: settings.autoApproveCreative,
    },
  });

  // Check daily caps before auto-approving
  let withinCaps = true;
  if (autoApproveCheck.canAutoApprove) {
    withinCaps = await checkDailyCaps(params.clientId, params.actionType, settings);
  }

  const shouldAutoApprove = autoApproveCheck.canAutoApprove && withinCaps && settings.metaWritesEnabled;

  // Create the action
  const action = await prisma.brainAction.create({
    data: {
      clientId: params.clientId,
      brainCycleId: params.brainCycleId,
      actionType: params.actionType,
      targetType: params.targetType,
      targetId: params.targetId,
      targetName: params.targetName,
      reasoning: params.reasoning,
      dataBasis: params.dataBasis ? JSON.stringify(params.dataBasis) : null,
      expectedEffect: params.expectedEffect,
      riskLevel: risk.level,
      confidenceScore: params.confidenceScore || 50,
      priority: params.priority || "MEDIUM",
      proposedChange: params.proposedChange ? JSON.stringify(params.proposedChange) : null,
      status: shouldAutoApprove ? "APPROVED" : "PENDING",
      autoApproved: shouldAutoApprove,
      autoApproveRule: shouldAutoApprove ? autoApproveCheck.rule : null,
      approvedAt: shouldAutoApprove ? new Date() : null,
      expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000), // 48h expiry
    },
  });

  // Fire notification (non-blocking) — so manual brain triggers also produce notifications
  try {
    const client = await prisma.client.findUnique({
      where: { id: params.clientId },
      select: { agencyId: true, name: true },
    });
    if (client) {
      const { notifyBrainAction, notifyApprovalNeeded } = await import("@/services/notification-service");
      if (shouldAutoApprove) {
        // Auto-approved action — informational
        notifyBrainAction({
          agencyId: client.agencyId,
          clientId: params.clientId,
          clientName: client.name,
          actionType: params.actionType,
          reasoning: params.reasoning,
          status: "APPROVED",
        }).catch(() => {});
      } else {
        // Pending — needs human approval (warning category)
        notifyApprovalNeeded({
          agencyId: client.agencyId,
          clientId: params.clientId,
          clientName: client.name,
          actionType: params.actionType,
          reasoning: params.reasoning,
          priority: params.priority || "MEDIUM",
          riskLevel: risk.level,
        }).catch(() => {});
      }
    }
  } catch {
    // Notifications must never block action creation
  }

  // If auto-approved, execute immediately
  if (shouldAutoApprove) {
    // Fire and forget — don't block the brain cycle
    executeAction(action.id).catch(() => {
      // Execution errors are captured in the action record
    });
  }

  return action.id;
}

// ── Check Daily Caps ──

async function checkDailyCaps(
  clientId: string,
  actionType: BrainActionType,
  settings: any
): Promise<boolean> {
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);

  // Count today's executed/approved actions
  const todayActions = await prisma.brainAction.count({
    where: {
      clientId,
      status: { in: ["APPROVED", "EXECUTING", "EXECUTED"] },
      createdAt: { gte: todayStart },
    },
  });

  if (todayActions >= settings.maxDailyActions) return false;

  // Check per-type caps
  const todayTypeActions = await prisma.brainAction.count({
    where: {
      clientId,
      actionType: { in: getActionTypeGroup(actionType) },
      status: { in: ["APPROVED", "EXECUTING", "EXECUTED"] },
      createdAt: { gte: todayStart },
    },
  });

  switch (actionType) {
    case "PAUSE_AD":
      return todayTypeActions < settings.maxDailyPauses;
    case "SCALE_BUDGET_UP":
    case "SCALE_BUDGET_DOWN":
      return todayTypeActions < settings.maxDailyScales;
    case "DEPLOY_CAMPAIGN":
    case "DEPLOY_CREATIVE":
      return todayTypeActions < settings.maxDailyDeploys;
    default:
      return true;
  }
}

function getActionTypeGroup(actionType: BrainActionType): string[] {
  switch (actionType) {
    case "PAUSE_AD": return ["PAUSE_AD"];
    case "SCALE_BUDGET_UP":
    case "SCALE_BUDGET_DOWN": return ["SCALE_BUDGET_UP", "SCALE_BUDGET_DOWN"];
    case "DEPLOY_CAMPAIGN":
    case "DEPLOY_CREATIVE": return ["DEPLOY_CAMPAIGN", "DEPLOY_CREATIVE"];
    default: return [actionType];
  }
}

// ── Approve Action ──

export async function approveAction(actionId: string, userId: string): Promise<void> {
  const action = await prisma.brainAction.findUniqueOrThrow({
    where: { id: actionId },
  });

  if (action.status !== "PENDING") {
    throw new Error(`Aktion ist nicht im Status PENDING (aktuell: ${action.status})`);
  }

  await prisma.brainAction.update({
    where: { id: actionId },
    data: {
      status: "APPROVED",
      approvedBy: userId,
      approvedAt: new Date(),
    },
  });

  // Execute the approved action — await so Vercel doesn't kill the function
  try {
    await executeAction(actionId);
  } catch {
    // Errors captured in action record (status = FAILED)
  }
}

// ── Approve All Safe Actions ──

export async function approveAllSafe(clientId: string, userId: string): Promise<number> {
  const pendingActions = await prisma.brainAction.findMany({
    where: {
      clientId,
      status: "PENDING",
      riskLevel: { in: ["LOW", "MEDIUM"] },
    },
  });

  let approved = 0;
  for (const action of pendingActions) {
    try {
      await approveAction(action.id, userId);
      approved++;
    } catch {
      // Skip actions that can't be approved
    }
  }

  return approved;
}

// ── Reject Action ──

export async function rejectAction(actionId: string, userId: string, reason?: string): Promise<void> {
  await prisma.brainAction.update({
    where: { id: actionId },
    data: {
      status: "REJECTED",
      rejectedBy: userId,
      rejectedAt: new Date(),
      rejectedReason: reason || "Manuell abgelehnt",
    },
  });
}

// ── Execute Approved Action ──

/** Welche Meta-Schreibaktion hinter einer Brain-Aktion steht, für die Sicherheitsprüfung vor der Ausführung. */
const META_ACTION_FUER: Partial<Record<string, MetaWriteAction>> = {
  PAUSE_AD: "AD_PAUSE",
  ACTIVATE_AD: "AD_ACTIVATE",
  SCALE_BUDGET_UP: "ADSET_BUDGET_UPDATE",
  SCALE_BUDGET_DOWN: "ADSET_BUDGET_UPDATE",
  DUPLICATE_ADSET: "ADSET_DUPLICATE",
  DEPLOY_CAMPAIGN: "CAMPAIGN_CREATE",
  DEPLOY_CREATIVE: "AD_CREATE",
  CREATE_AUDIENCE: "AUDIENCE_CREATE",
};

/** Zielbudget (Euro je Tag) aus dem, was der Ersteller mitgegeben hat. */
function budgetZiel(proposed: Record<string, unknown> | null, basis: Record<string, unknown> | null, hoch: boolean): number | null {
  const n = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) && x > 0 ? x : null);
  const direkt = n(proposed?.to) ?? n(proposed?.newBudget) ?? n(proposed?.budget) ?? n(basis?.newBudget) ?? n(basis?.newDailyBudget);
  if (direkt) return direkt;
  const von = n(proposed?.from) ?? n(basis?.currentBudget) ?? n(basis?.dailyBudget);
  const prozent = n(proposed?.changePct) ?? n(basis?.budgetChangePct) ?? n(basis?.changePct);
  if (von && prozent) return Math.round(von * (1 + (hoch ? prozent : -prozent) / 100) * 100) / 100;
  return null;
}

export async function executeAction(actionId: string): Promise<void> {
  const action = await prisma.brainAction.findUniqueOrThrow({
    where: { id: actionId },
    include: { client: true },
  });

  if (action.status !== "APPROVED") {
    throw new Error(`Aktion nicht im Status APPROVED (aktuell: ${action.status})`);
  }

  // Mark as executing
  await prisma.brainAction.update({
    where: { id: actionId },
    data: { status: "EXECUTING" },
  });

  const _client = action.client;

  // Get Meta credentials (MetaConnection first, then legacy)
  const credentials = await getMetaCredentials(action.clientId);
  if (!credentials) {
    await prisma.brainAction.update({
      where: { id: actionId },
      data: {
        status: "FAILED",
        executedAt: new Date(),
        executionResult: JSON.stringify({ error: "Keine Meta-Verbindung. Bitte erneut verbinden." }),
      },
    });
    try {
      const { notifyActionResult } = await import("@/services/notification-service");
      await notifyActionResult({
        agencyId: action.client.agencyId,
        clientId: action.clientId,
        clientName: action.client.name,
        actionType: action.actionType,
        success: false,
        errorMessage: "Keine Meta-Verbindung. Bitte erneut verbinden.",
        targetName: action.targetName || undefined,
      });
    } catch {
      // Non-blocking
    }
    return;
  }

  // Sicherheitsprüfung (Kill-Switch, Rechte, Feature-Flags) auch für freigegebene Aktionen. Bis 24.09.2026 fehlte sie hier,
  // eine manuelle Freigabe ging an META_ALLOW_WRITES vorbei.
  const metaAction = META_ACTION_FUER[action.actionType];
  if (metaAction) {
    const safety = await isMetaWriteAllowed({
      action: metaAction,
      source: action.autoApproved ? "BRAIN_AUTONOMOUS" : "USER_MANUAL",
      clientId: action.clientId,
      agencyId: action.client.agencyId,
      userId: action.approvedBy ?? undefined,
      targetId: action.targetId ?? undefined,
    });
    if (!safety.allowed) {
      await prisma.brainAction.update({
        where: { id: actionId },
        data: { status: "FAILED", executedAt: new Date(), executionResult: JSON.stringify({ error: safety.reason, blockType: safety.blockType }) },
      });
      return;
    }
  }

  const metaApi = createMetaClient(credentials.accessToken, {
    source: "approval",
    clientId: action.clientId,
  });

  try {
    let result: Record<string, unknown> = {};

    switch (action.actionType) {
      case "PAUSE_AD": {
        if (!action.targetId) throw new Error("Keine Target-ID");
        const r = await metaApi.pauseAd(action.targetId);
        result = { success: r.success, metaAdId: action.targetId };
        break;
      }

      case "ACTIVATE_AD": {
        if (!action.targetId) throw new Error("Keine Target-ID");
        const r = await metaApi.activateAd(action.targetId);
        result = { success: r.success, metaAdId: action.targetId };
        break;
      }

      case "SCALE_BUDGET_UP":
      case "SCALE_BUDGET_DOWN": {
        if (!action.targetId) throw new Error("Keine Target-ID");
        const proposed = action.proposedChange ? JSON.parse(action.proposedChange) : null;
        const basis = action.dataBasis ? JSON.parse(action.dataBasis) : null;
        // Ersteller schreiben das Ziel unterschiedlich (to, newBudget, from plus Prozent); bis 24.09.2026 las nur `to`, jede Skalierung schlug fehl
        const newBudget = budgetZiel(proposed, basis, action.actionType === "SCALE_BUDGET_UP");
        if (!newBudget || newBudget <= 0) throw new Error("Kein gültiges Budget: weder Zielbudget noch Ausgangsbudget mit Prozent im Vorschlag");
        const r = await metaApi.updateAdSetBudget(action.targetId, Math.round(newBudget * 100)); // Meta expects cents
        result = { success: r.success, newBudget };
        break;
      }

      case "DUPLICATE_ADSET": {
        if (!action.targetId) throw new Error("Keine Target-ID");
        const r = await metaApi.duplicateAdSet(action.targetId, credentials.adAccountId);
        result = { success: true, newAdSetId: r.id };
        break;
      }

      case "DEPLOY_CAMPAIGN": {
        // Full campaign deploy — needs creative data in proposedChange
        const proposed = action.proposedChange ? JSON.parse(action.proposedChange) : null;
        if (!proposed) throw new Error("Keine Deployment-Daten");
        const r = await launchCampaign({
          clientId: action.clientId,
          campaignName: proposed.campaignName || `Brain: ${action.targetName || "Campaign"}`,
          objective: proposed.objective || "OUTCOME_SALES",
          budget: proposed.budget || 20,
          startDate: new Date().toISOString(),
          targeting: proposed.targeting || {},
          imageUrl: proposed.imageUrl || "",
          headline: proposed.headline || "",
          primaryText: proposed.primaryText || "",
          callToAction: proposed.callToAction || "LEARN_MORE",
          linkUrl: proposed.linkUrl,
        });
        result = { success: true, ...r };
        break;
      }

      case "CREATE_AUDIENCE": {
        // Zielgruppe erst nach Freigabe anlegen (bis 24.09.2026 legte der Brain-Zyklus sie sofort an)
        const basis = action.dataBasis ? JSON.parse(action.dataBasis) : null;
        if (!basis?.audienceType || !basis?.funnelStage) throw new Error("Zielgruppen-Daten fehlen im Vorschlag");
        const { createRecommendedAudiences } = await import("@/services/audience-service");
        const r = await createRecommendedAudiences(
          action.clientId,
          [{ audienceType: basis.audienceType, funnelStage: basis.funnelStage, name: action.targetName || `${basis.audienceType} ${basis.funnelStage}`, reasoning: action.reasoning, priority: (action.priority as "HIGH" | "MEDIUM" | "LOW") || "MEDIUM", config: basis.config || { retentionDays: 30 } }],
          actionId,
        );
        if (r.created === 0) throw new Error(r.errors.join("; ") || "Zielgruppe konnte nicht angelegt werden");
        result = { success: true, created: r.created };
        break;
      }

      default: {
        throw new Error(`Aktionstyp ${action.actionType} ist nicht ausführbar`);
      }
    }

    // Mark as executed
    await prisma.brainAction.update({
      where: { id: actionId },
      data: {
        status: "EXECUTED",
        executedAt: new Date(),
        executionResult: JSON.stringify(result),
      },
    });

    // Audit log
    await logMetaAction({
      action: action.actionType,
      source: action.autoApproved ? "BRAIN_AUTONOMOUS" : "USER_MANUAL",
      clientId: action.clientId,
      targetId: action.targetId || undefined,
      success: true,
      details: result,
    });

    // Notify on success (non-blocking)
    try {
      const { notifyActionResult } = await import("@/services/notification-service");
      await notifyActionResult({
        agencyId: action.client.agencyId,
        clientId: action.clientId,
        clientName: action.client.name,
        actionType: action.actionType,
        success: true,
        targetName: action.targetName || undefined,
      });
    } catch {
      // Notifications must never break execution
    }

  } catch (error: any) {
    await prisma.brainAction.update({
      where: { id: actionId },
      data: {
        status: "FAILED",
        executedAt: new Date(),
        executionResult: JSON.stringify({ error: error.message }),
      },
    });

    await logMetaAction({
      action: action.actionType,
      source: action.autoApproved ? "BRAIN_AUTONOMOUS" : "USER_MANUAL",
      clientId: action.clientId,
      targetId: action.targetId || undefined,
      success: false,
      errorMessage: error.message,
    });

    // Notify on failure (non-blocking)
    try {
      const { notifyActionResult } = await import("@/services/notification-service");
      await notifyActionResult({
        agencyId: action.client.agencyId,
        clientId: action.clientId,
        clientName: action.client.name,
        actionType: action.actionType,
        success: false,
        errorMessage: error.message,
        targetName: action.targetName || undefined,
      });
    } catch {
      // Notifications must never break execution
    }
  }
}

// ── Get Queue Summary ──

export async function getActionQueueSummary(clientId: string): Promise<ActionQueueSummary> {
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);

  const [pending, approved, executing, executed, failed, rejected, todayExecuted] = await Promise.all([
    prisma.brainAction.count({ where: { clientId, status: "PENDING" } }),
    prisma.brainAction.count({ where: { clientId, status: "APPROVED" } }),
    prisma.brainAction.count({ where: { clientId, status: "EXECUTING" } }),
    prisma.brainAction.count({ where: { clientId, status: "EXECUTED" } }),
    prisma.brainAction.count({ where: { clientId, status: "FAILED" } }),
    prisma.brainAction.count({ where: { clientId, status: "REJECTED" } }),
    prisma.brainAction.findMany({
      where: {
        clientId,
        status: "EXECUTED",
        executedAt: { gte: todayStart },
      },
      select: { proposedChange: true },
    }),
  ]);

  // Estimate today's budget impact
  let todayBudget = 0;
  for (const action of todayExecuted) {
    if (action.proposedChange) {
      try {
        const change = JSON.parse(action.proposedChange);
        if (change.to && typeof change.to === "number") {
          todayBudget += change.to;
        }
      } catch {
        // Ignore parse errors
      }
    }
  }

  return {
    pending,
    approved,
    executing,
    executed,
    failed,
    rejected,
    todayActions: todayExecuted.length,
    todayBudget,
  };
}

// ── Get Pending Actions for Client ──

export async function getPendingActions(clientId: string) {
  return prisma.brainAction.findMany({
    where: {
      clientId,
      status: "PENDING",
      OR: [
        { expiresAt: null },
        { expiresAt: { gt: new Date() } },
      ],
    },
    orderBy: [
      { priority: "asc" }, // HIGH first (alphabetical: HIGH < LOW < MEDIUM, so we sort manually below)
      { createdAt: "desc" },
    ],
  });
}

// ── Get Action History ──

export async function getActionHistory(clientId: string, limit = 50) {
  return prisma.brainAction.findMany({
    where: { clientId },
    orderBy: { createdAt: "desc" },
    take: limit,
  });
}

// ── Expire Stale Actions ──

export async function expireStaleActions(): Promise<number> {
  const result = await prisma.brainAction.updateMany({
    where: {
      status: "PENDING",
      expiresAt: { lt: new Date() },
    },
    data: {
      status: "REJECTED",
      rejectedReason: "Automatisch abgelaufen (48h)",
    },
  });
  return result.count;
}
