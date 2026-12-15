/**
 * META PERMISSIONS — Capability-based permission checks
 *
 * Central authority for what the current Meta connection can do.
 * Checks the ACTUAL granted scopes stored in MetaConnection —
 * not what we requested, but what Meta actually granted.
 *
 * Architecture:
 * - canReadAds():    true if ads_read scope was granted
 * - canManageAds():  true if ads_management scope was granted
 * - getPermissions(): full capability object for UI rendering
 * - evaluatePublishReadiness(): pre-publish checklist with actionable blockers
 *
 * Once Meta approves ads_management and the user reconnects,
 * canManageAds() returns true automatically — no code change needed.
 */

import { prisma } from "@/lib/prisma";

// ────────────────────────────────────────────────────────────────
// Types
// ────────────────────────────────────────────────────────────────

export interface MetaPermissions {
  canReadAds: boolean;
  canManageAds: boolean;
  grantedScopes: string[];
  isConnected: boolean;
  connectionStatus: string | null;
}

export type PublishBlockerType =
  | "NO_CONNECTION"
  | "TOKEN_EXPIRED"
  | "TOKEN_EXPIRING_SOON"
  | "DEAUTHORIZED"
  | "DISCONNECTED"
  | "PENDING_ACCOUNT"
  | "MISSING_ADS_MANAGEMENT"
  | "KILL_SWITCH_OFF"
  | "BUDGET_CAP_EXCEEDED"
  | "COMPLIANCE_BLOCK";

export interface PublishBlocker {
  type: PublishBlockerType;
  severity: "error" | "warning";
  message: string;
  action: string; // What the user can do to resolve
}

export interface PublishReadiness {
  canPublish: boolean;
  canPlan: boolean; // Can always plan even without ads_management
  blockers: PublishBlocker[];
}

/**
 * Structured result for Meta write operations that respects permission boundaries.
 * "executed" = real Meta API call was made.
 * "planned" = campaign saved locally, Meta execution deferred.
 */
export type MetaExecutionResult<T = unknown> =
  | { status: "executed"; data: T }
  | { status: "planned"; reason: string; requiredPermission: string; campaignId: string };

// ────────────────────────────────────────────────────────────────
// Permission Checks
// ────────────────────────────────────────────────────────────────

/**
 * Parse granted scopes from the MetaConnection record.
 * Scopes are stored as comma-separated string.
 */
function parseScopes(scopes: string | null): string[] {
  if (!scopes) return [];
  return scopes.split(",").map((s) => s.trim()).filter(Boolean);
}

/**
 * Check if a specific Meta permission scope was granted.
 */
async function hasScope(clientId: string, scope: string): Promise<boolean> {
  const connection = await prisma.metaConnection.findUnique({
    where: { clientId },
    select: { scopes: true, status: true, accessToken: true },
  });

  if (!connection || connection.status !== "active" || !connection.accessToken) {
    return false;
  }

  return parseScopes(connection.scopes).includes(scope);
}

/**
 * Can this client's connection read ad data from Meta?
 */
export async function canReadAds(clientId: string): Promise<boolean> {
  return hasScope(clientId, "ads_read");
}

/**
 * Can this client's connection create/modify ads on Meta?
 * Returns false until ads_management is approved AND the user has reconnected.
 */
export async function canManageAds(clientId: string): Promise<boolean> {
  return hasScope(clientId, "ads_management");
}

/**
 * Get the full permission state for a client — used by UI to render capabilities.
 */
export async function getPermissions(clientId: string): Promise<MetaPermissions> {
  const connection = await prisma.metaConnection.findUnique({
    where: { clientId },
    select: { scopes: true, status: true, accessToken: true },
  });

  if (!connection || !connection.accessToken) {
    return {
      canReadAds: false,
      canManageAds: false,
      grantedScopes: [],
      isConnected: false,
      connectionStatus: connection?.status ?? null,
    };
  }

  const scopes = parseScopes(connection.scopes);
  const isActive = connection.status === "active";

  return {
    canReadAds: isActive && scopes.includes("ads_read"),
    canManageAds: isActive && scopes.includes("ads_management"),
    grantedScopes: scopes,
    isConnected: isActive,
    connectionStatus: connection.status,
  };
}

// ────────────────────────────────────────────────────────────────
// Publish Readiness Evaluation
// ────────────────────────────────────────────────────────────────

/**
 * Evaluate whether a campaign can be published to Meta.
 * Returns a structured checklist of blockers with user-actionable messages.
 *
 * Planning is ALWAYS possible — this only gates the Meta publish step.
 */
export async function evaluatePublishReadiness(
  clientId: string
): Promise<PublishReadiness> {
  const blockers: PublishBlocker[] = [];

  // 1. Check connection exists
  const connection = await prisma.metaConnection.findUnique({
    where: { clientId },
    select: {
      status: true,
      accessToken: true,
      scopes: true,
      adAccountId: true,
      tokenExpiresAt: true,
      deauthorizedAt: true,
      disconnectedAt: true,
    },
  });

  if (!connection || (!connection.accessToken && connection.status !== "pending")) {
    blockers.push({
      type: "NO_CONNECTION",
      severity: "error",
      message: "Keine Meta-Verbindung vorhanden.",
      action: "Verbinde den Account über 'Mit Meta verbinden'.",
    });
    return { canPublish: false, canPlan: true, blockers };
  }

  // 2. Check connection status
  if (connection.deauthorizedAt || connection.status === "deauthorized") {
    blockers.push({
      type: "DEAUTHORIZED",
      severity: "error",
      message: "Der Meta-Zugang wurde widerrufen.",
      action: "Bitte erneut mit Meta verbinden.",
    });
  }

  if (connection.disconnectedAt || connection.status === "disconnected") {
    blockers.push({
      type: "DISCONNECTED",
      severity: "error",
      message: "Die Meta-Verbindung wurde getrennt.",
      action: "Bitte erneut mit Meta verbinden.",
    });
  }

  if (connection.status === "pending" || !connection.adAccountId) {
    blockers.push({
      type: "PENDING_ACCOUNT",
      severity: "error",
      message: "Kein Ad Account ausgewählt.",
      action: "Bitte wähle einen Ad Account aus.",
    });
  }

  // 3. Check token expiry
  if (connection.tokenExpiresAt) {
    const now = new Date();
    const expiresAt = new Date(connection.tokenExpiresAt);
    const daysLeft = Math.ceil((expiresAt.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));

    if (daysLeft <= 0) {
      blockers.push({
        type: "TOKEN_EXPIRED",
        severity: "error",
        message: "Der Meta-Token ist abgelaufen.",
        action: "Bitte erneut mit Meta verbinden.",
      });
    } else if (daysLeft <= 7) {
      blockers.push({
        type: "TOKEN_EXPIRING_SOON",
        severity: "warning",
        message: `Der Meta-Token läuft in ${daysLeft} Tag${daysLeft === 1 ? "" : "en"} ab.`,
        action: "Verbindung bald erneuern.",
      });
    }
  }

  // 4. Check ads_management permission
  const scopes = parseScopes(connection.scopes);
  if (!scopes.includes("ads_management")) {
    blockers.push({
      type: "MISSING_ADS_MANAGEMENT",
      severity: "error",
      message: "Die Berechtigung zum Verwalten von Anzeigen fehlt.",
      action: "Die ads_management Berechtigung wird nach Meta App Review freigeschaltet. Kampagnen können als Entwurf geplant werden.",
    });
  }

  // 5. Check kill switch
  if (process.env.META_ALLOW_WRITES !== "true") {
    blockers.push({
      type: "KILL_SWITCH_OFF",
      severity: "error",
      message: "Meta-Schreibzugriff ist systemweit deaktiviert.",
      action: "Kontaktiere den Administrator.",
    });
  }

  const hasErrors = blockers.some((b) => b.severity === "error");

  return {
    canPublish: !hasErrors,
    canPlan: true, // Planning is always possible
    blockers,
  };
}
