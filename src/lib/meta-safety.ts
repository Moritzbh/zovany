/**
 * META SAFETY LAYER — Kill Switch, Feature Flags & Permission Gate
 *
 * Zentraler Safety Layer für alle schreibenden Meta-Aktionen.
 * Jede Aktion, die über die Meta Marketing API schreibt, MUSS
 * durch diesen Layer gehen.
 *
 * Three-layer check:
 * 1. Master kill switch (META_ALLOW_WRITES env var)
 * 2. Permission gate (ads_management scope from Meta)
 * 3. Per-action feature flags (autonomous vs. manual)
 *
 * Standardmäßig sind alle autonomen Schreibaktionen DEAKTIVIERT.
 * Nur explizit vom Nutzer ausgelöste Aktionen sind erlaubt.
 */

import { prisma } from "@/lib/prisma";

// ── Feature Flags ──

export const META_SAFETY_FLAGS = {
  ALLOW_META_WRITES: process.env.META_ALLOW_WRITES === "true",
  ALLOW_AUTONOMOUS_PAUSE: false,
  ALLOW_AUTONOMOUS_SCALE: false,
  ALLOW_AUTONOMOUS_DEPLOY: false,
  ALLOW_AUTONOMOUS_DUPLICATE: false,
  ALLOW_AUTONOMOUS_ACTIVATE: false,
  ALLOW_MANUAL_CAMPAIGN_LAUNCH: process.env.META_ALLOW_WRITES === "true",
  ALLOW_MANUAL_PAUSE: process.env.META_ALLOW_WRITES === "true",
  ALLOW_MANUAL_ACTIVATE: process.env.META_ALLOW_WRITES === "true",
  ALLOW_PERFORMANCE_SYNC: true,
  ALLOW_INSIGHTS_READ: true,
} as const;

// ── Types ──

export type MetaWriteAction =
  | "CAMPAIGN_CREATE"
  | "CAMPAIGN_UPDATE"
  | "ADSET_CREATE"
  | "AD_CREATE"
  | "AD_CREATIVE_CREATE"
  | "IMAGE_UPLOAD"
  | "VIDEO_UPLOAD"
  | "AD_PAUSE"
  | "AD_ACTIVATE"
  | "ADSET_BUDGET_UPDATE"
  | "ADSET_DUPLICATE"
  | "PERFORMANCE_SYNC"
  | "AUDIENCE_CREATE";

export type MetaActionSource =
  | "USER_MANUAL"
  | "BRAIN_AUTONOMOUS"
  | "API_DIRECT"
  | "SYSTEM";

export interface MetaActionContext {
  action: MetaWriteAction;
  source: MetaActionSource;
  userId?: string;
  agencyId?: string;
  clientId: string;
  targetId?: string;
  details?: Record<string, unknown>;
}

export type SafetyBlockType =
  | "KILL_SWITCH"
  | "MISSING_PERMISSION"
  | "FEATURE_FLAG"
  | "NONE";

export interface SafetyCheckResult {
  allowed: boolean;
  reason: string;
  blockType: SafetyBlockType;
}

const READ_ONLY_ACTIONS: MetaWriteAction[] = ["PERFORMANCE_SYNC"];

const WRITE_ACTIONS: MetaWriteAction[] = [
  "CAMPAIGN_CREATE",
  "CAMPAIGN_UPDATE",
  "ADSET_CREATE",
  "AD_CREATE",
  "AD_CREATIVE_CREATE",
  "IMAGE_UPLOAD",
  "VIDEO_UPLOAD",
  "AD_PAUSE",
  "AD_ACTIVATE",
  "ADSET_BUDGET_UPDATE",
  "ADSET_DUPLICATE",
  "AUDIENCE_CREATE",
];

async function hasAdsManagement(clientId: string): Promise<boolean> {
  const connection = await prisma.metaConnection.findUnique({
    where: { clientId },
    select: { scopes: true, status: true },
  });
  if (!connection || connection.status !== "active") return false;
  const scopes = (connection.scopes || "").split(",").map((s) => s.trim());
  return scopes.includes("ads_management");
}

// ── Safety Gate (now async for permission check) ──

export async function isMetaWriteAllowed(
  context: MetaActionContext
): Promise<SafetyCheckResult> {
  if (READ_ONLY_ACTIONS.includes(context.action)) {
    return { allowed: true, reason: "Read-only operation", blockType: "NONE" };
  }

  // Layer 1: Kill switch
  if (!META_SAFETY_FLAGS.ALLOW_META_WRITES) {
    return {
      allowed: false,
      reason: "Meta-Schreibzugriff ist systemweit deaktiviert (META_ALLOW_WRITES).",
      blockType: "KILL_SWITCH",
    };
  }

  // Layer 2: Permission gate
  if (WRITE_ACTIONS.includes(context.action)) {
    const hasPermission = await hasAdsManagement(context.clientId);
    if (!hasPermission) {
      return {
        allowed: false,
        reason: "Die ads_management Berechtigung wurde noch nicht von Meta erteilt. Kampagne wird als Entwurf gespeichert.",
        blockType: "MISSING_PERMISSION",
      };
    }
  }

  // Layer 3: Per-action feature flags
  if (context.source === "BRAIN_AUTONOMOUS") {
    switch (context.action) {
      case "AD_PAUSE":
        if (!META_SAFETY_FLAGS.ALLOW_AUTONOMOUS_PAUSE)
          return { allowed: false, reason: "Autonomous ad pausing is disabled", blockType: "FEATURE_FLAG" };
        break;
      case "ADSET_BUDGET_UPDATE":
        if (!META_SAFETY_FLAGS.ALLOW_AUTONOMOUS_SCALE)
          return { allowed: false, reason: "Autonomous budget scaling is disabled", blockType: "FEATURE_FLAG" };
        break;
      case "CAMPAIGN_CREATE":
      case "ADSET_CREATE":
      case "AD_CREATE":
      case "AD_CREATIVE_CREATE":
      case "IMAGE_UPLOAD":
      case "VIDEO_UPLOAD":
        if (!META_SAFETY_FLAGS.ALLOW_AUTONOMOUS_DEPLOY)
          return { allowed: false, reason: "Autonomous campaign deployment is disabled", blockType: "FEATURE_FLAG" };
        break;
      case "ADSET_DUPLICATE":
        if (!META_SAFETY_FLAGS.ALLOW_AUTONOMOUS_DUPLICATE)
          return { allowed: false, reason: "Autonomous adset duplication is disabled", blockType: "FEATURE_FLAG" };
        break;
      case "AD_ACTIVATE":
        if (!META_SAFETY_FLAGS.ALLOW_AUTONOMOUS_ACTIVATE)
          return { allowed: false, reason: "Autonomous ad activation is disabled", blockType: "FEATURE_FLAG" };
        break;
    }
  }

  if (context.source === "USER_MANUAL") {
    if (
      (context.action === "CAMPAIGN_CREATE" ||
        context.action === "ADSET_CREATE" ||
        context.action === "AD_CREATE" ||
        context.action === "AD_CREATIVE_CREATE" ||
        context.action === "IMAGE_UPLOAD" ||
        context.action === "VIDEO_UPLOAD") &&
      !META_SAFETY_FLAGS.ALLOW_MANUAL_CAMPAIGN_LAUNCH
    ) {
      return { allowed: false, reason: "Manual campaign launch is disabled", blockType: "FEATURE_FLAG" };
    }
  }

  return { allowed: true, reason: "Action permitted", blockType: "NONE" };
}

export function getMetaSafetyStatus(): Record<string, boolean> {
  return { ...META_SAFETY_FLAGS };
}
