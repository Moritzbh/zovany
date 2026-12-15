/**
 * META CREDENTIALS — Unified access to Meta connection data
 *
 * Provides:
 * - getMetaCredentials() — get decrypted token + account info
 * - requireMetaCredentials() — same but throws MetaCredentialError on failure
 * - getMetaHealth() — comprehensive health check for UI
 * - getMetaConnectionStatus() — simplified status for backward compat
 *
 * Priority: MetaConnection (new OAuth flow) → Client fields (legacy manual flow)
 *
 * Token Guard: requireMetaCredentials() validates token expiry before returning.
 * If expired, it auto-updates the connection status to "expired" and throws.
 */

import { prisma } from "@/lib/prisma";
import { decryptToken } from "@/lib/token-encryption";

// ────────────────────────────────────────────────────────────────
// Error System
// ────────────────────────────────────────────────────────────────

export type MetaErrorCode =
  | "NO_CONNECTION"          // No Meta connection exists
  | "TOKEN_EXPIRED"          // Token has expired
  | "TOKEN_EXPIRING_SOON"    // Token expires within 7 days (warning, not blocking)
  | "TOKEN_INVALID"          // Token decryption or validation failed
  | "DEAUTHORIZED"           // User revoked access at Meta
  | "DISCONNECTED"           // Locally disconnected
  | "PENDING_ACCOUNT"        // OAuth done but no ad account selected
  | "RATE_LIMITED"            // Meta API rate limit hit
  | "META_API_ERROR"          // Generic Meta API error
  | "PERMISSION_DENIED"       // Insufficient permissions
  | "TIMEOUT";               // Request timeout

export class MetaCredentialError extends Error {
  constructor(
    public readonly code: MetaErrorCode,
    message: string,
    public readonly recoveryAction: "reconnect" | "select_account" | "retry" | "wait" | "contact_support" = "reconnect"
  ) {
    super(message);
    this.name = "MetaCredentialError";
  }
}

/** Map error codes to user-friendly German messages */
export const META_ERROR_MESSAGES: Record<MetaErrorCode, string> = {
  NO_CONNECTION: "Keine Meta-Verbindung vorhanden. Bitte verbinde den Account über 'Mit Meta verbinden'.",
  TOKEN_EXPIRED: "Der Meta-Token ist abgelaufen. Bitte erneut verbinden.",
  TOKEN_EXPIRING_SOON: "Der Meta-Token läuft bald ab. Bitte erneuere die Verbindung.",
  TOKEN_INVALID: "Der Meta-Token ist ungültig. Bitte erneut verbinden.",
  DEAUTHORIZED: "Der Meta-Zugang wurde widerrufen. Bitte erneut verbinden.",
  DISCONNECTED: "Die Meta-Verbindung wurde getrennt. Bitte erneut verbinden.",
  PENDING_ACCOUNT: "Bitte wähle einen Ad Account aus.",
  RATE_LIMITED: "Zu viele Anfragen an Meta. Bitte warte einen Moment.",
  META_API_ERROR: "Fehler bei der Kommunikation mit Meta. Bitte versuche es erneut.",
  PERMISSION_DENIED: "Fehlende Meta-Berechtigung. Bitte erneut verbinden und Berechtigungen erteilen.",
  TIMEOUT: "Die Verbindung zu Meta hat zu lange gedauert. Bitte versuche es erneut.",
};

export interface MetaCredentials {
  accessToken: string;
  adAccountId: string;
  pageId: string | null;
  pixelId: string | null;
  datasetId: string | null;
  source: "oauth" | "legacy";
  tokenExpiresAt: Date | null;
  status: string;
}

/**
 * Get Meta credentials for a client.
 * Checks MetaConnection first (new OAuth), falls back to legacy Client fields.
 * Returns null if no valid Meta connection exists.
 *
 * Token is decrypted on read — never store the decrypted value.
 */
export async function getMetaCredentials(
  clientId: string
): Promise<MetaCredentials | null> {
  // Try new MetaConnection first
  const connection = await prisma.metaConnection.findUnique({
    where: { clientId },
  });

  if (connection?.accessToken && connection.status === "active" && connection.adAccountId) {
    try {
      const decryptedToken = decryptToken(connection.accessToken);
      return {
        accessToken: decryptedToken,
        adAccountId: connection.adAccountId,
        pageId: connection.pageId,
        pixelId: connection.pixelId,
        datasetId: connection.datasetId,
        source: "oauth",
        tokenExpiresAt: connection.tokenExpiresAt,
        status: connection.status,
      };
    } catch {
      // Decryption failed — connection is invalid
      return null;
    }
  }

  // Fallback to legacy Client fields
  const client = await prisma.client.findUnique({
    where: { id: clientId },
    select: {
      metaAccessToken: true,
      metaAdAccountId: true,
      metaPageId: true,
      metaPixelId: true,
      metaDatasetId: true,
      metaTokenExpiresAt: true,
      metaDeauthorizedAt: true,
    },
  });

  if (!client?.metaAccessToken || !client.metaAdAccountId || client.metaDeauthorizedAt) {
    return null;
  }

  try {
    const decryptedToken = decryptToken(client.metaAccessToken);
    return {
      accessToken: decryptedToken,
      adAccountId: client.metaAdAccountId,
      pageId: client.metaPageId,
      pixelId: client.metaPixelId,
      datasetId: client.metaDatasetId,
      source: "legacy",
      tokenExpiresAt: client.metaTokenExpiresAt,
      status: "active",
    };
  } catch {
    return null;
  }
}

/**
 * Token-Guard: Get Meta credentials or throw a typed error.
 * Validates token expiry and auto-updates connection status on failure.
 * Use this before ANY Meta API call.
 */
export async function requireMetaCredentials(clientId: string): Promise<MetaCredentials> {
  // Check MetaConnection first
  const connection = await prisma.metaConnection.findUnique({
    where: { clientId },
  });

  if (connection) {
    // Check status-based errors
    if (connection.status === "deauthorized" || connection.deauthorizedAt) {
      throw new MetaCredentialError("DEAUTHORIZED", META_ERROR_MESSAGES.DEAUTHORIZED, "reconnect");
    }
    if (connection.status === "disconnected" || connection.disconnectedAt) {
      throw new MetaCredentialError("DISCONNECTED", META_ERROR_MESSAGES.DISCONNECTED, "reconnect");
    }
    if (connection.status === "pending" || !connection.adAccountId) {
      throw new MetaCredentialError("PENDING_ACCOUNT", META_ERROR_MESSAGES.PENDING_ACCOUNT, "select_account");
    }
    if (!connection.accessToken) {
      throw new MetaCredentialError("TOKEN_INVALID", META_ERROR_MESSAGES.TOKEN_INVALID, "reconnect");
    }

    // Check token expiry
    if (connection.tokenExpiresAt) {
      const now = new Date();
      if (connection.tokenExpiresAt <= now) {
        // Auto-update status to expired
        await prisma.metaConnection.update({
          where: { clientId },
          data: { status: "expired" },
        }).catch(() => {}); // Don't fail the main flow
        throw new MetaCredentialError("TOKEN_EXPIRED", META_ERROR_MESSAGES.TOKEN_EXPIRED, "reconnect");
      }
    }

    // Decrypt token
    try {
      const decryptedToken = decryptToken(connection.accessToken);
      return {
        accessToken: decryptedToken,
        adAccountId: connection.adAccountId,
        pageId: connection.pageId,
        pixelId: connection.pixelId,
        datasetId: connection.datasetId,
        source: "oauth",
        tokenExpiresAt: connection.tokenExpiresAt,
        status: connection.status,
      };
    } catch {
      // Auto-update to invalid
      await prisma.metaConnection.update({
        where: { clientId },
        data: { status: "expired" },
      }).catch(() => {});
      throw new MetaCredentialError("TOKEN_INVALID", META_ERROR_MESSAGES.TOKEN_INVALID, "reconnect");
    }
  }

  // Fallback: legacy Client fields
  const credentials = await getMetaCredentials(clientId);
  if (!credentials) {
    throw new MetaCredentialError("NO_CONNECTION", META_ERROR_MESSAGES.NO_CONNECTION, "reconnect");
  }

  // Check legacy token expiry
  if (credentials.tokenExpiresAt && credentials.tokenExpiresAt <= new Date()) {
    throw new MetaCredentialError("TOKEN_EXPIRED", META_ERROR_MESSAGES.TOKEN_EXPIRED, "reconnect");
  }

  return credentials;
}

// ────────────────────────────────────────────────────────────────
// Connection Health
// ────────────────────────────────────────────────────────────────

export type MetaHealthStatus =
  | "connected"           // Active, token valid
  | "pending"             // OAuth done, ad account not yet selected
  | "expiring_soon"       // Token expires within 7 days
  | "expired"             // Token has expired
  | "reconnect_required"  // Token invalid or deauthorized — user must re-connect
  | "error"               // Unexpected state (e.g. decryption failure)
  | "legacy"              // Using legacy manual token (should migrate)
  | "disconnected";       // No connection

export interface MetaHealthResult {
  status: MetaHealthStatus;
  message: string;
  source: "oauth" | "legacy" | null;
  adAccountId: string | null;
  pageId: string | null;
  tokenExpiresAt: string | null;
  connectedAt: string | null;
  scopes: string | null;
  daysUntilExpiry: number | null;
}

const EXPIRY_WARNING_DAYS = 7;

/**
 * Comprehensive health check for a client's Meta connection.
 * Returns a structured status with user-friendly messages.
 * Used by both API and UI.
 */
export async function getMetaHealth(clientId: string): Promise<MetaHealthResult> {
  // Check MetaConnection first
  const connection = await prisma.metaConnection.findUnique({
    where: { clientId },
  });

  if (connection) {
    const base = {
      source: "oauth" as const,
      adAccountId: connection.adAccountId,
      pageId: connection.pageId,
      tokenExpiresAt: connection.tokenExpiresAt?.toISOString() ?? null,
      connectedAt: connection.connectedAt?.toISOString() ?? null,
      scopes: connection.scopes,
    };

    // Deauthorized
    if (connection.status === "deauthorized" || connection.deauthorizedAt) {
      return { ...base, status: "reconnect_required", message: "Meta-Zugang wurde widerrufen. Bitte erneut verbinden.", daysUntilExpiry: null };
    }

    // Disconnected
    if (connection.status === "disconnected" || connection.disconnectedAt) {
      return { ...base, status: "disconnected", message: "Meta-Verbindung wurde getrennt.", daysUntilExpiry: null };
    }

    // Pending (no ad account selected)
    if (connection.status === "pending" || !connection.adAccountId) {
      return { ...base, status: "pending", message: "Bitte wähle einen Ad Account aus.", daysUntilExpiry: null };
    }

    // No token
    if (!connection.accessToken) {
      return { ...base, status: "reconnect_required", message: "Token fehlt. Bitte erneut verbinden.", daysUntilExpiry: null };
    }

    // Check expiry
    if (connection.tokenExpiresAt) {
      const now = new Date();
      const expiresAt = new Date(connection.tokenExpiresAt);
      const daysUntilExpiry = Math.ceil((expiresAt.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));

      if (daysUntilExpiry <= 0) {
        return { ...base, status: "expired", message: "Meta-Token ist abgelaufen. Bitte erneut verbinden.", daysUntilExpiry: 0 };
      }

      if (daysUntilExpiry <= EXPIRY_WARNING_DAYS) {
        return {
          ...base,
          status: "expiring_soon",
          message: `Meta-Token läuft in ${daysUntilExpiry} Tag${daysUntilExpiry === 1 ? "" : "en"} ab.`,
          daysUntilExpiry,
        };
      }

      return { ...base, status: "connected", message: "Verbunden und aktiv.", daysUntilExpiry };
    }

    // Active but no expiry info
    return { ...base, status: "connected", message: "Verbunden.", daysUntilExpiry: null };
  }

  // Fallback: Check legacy fields
  const client = await prisma.client.findUnique({
    where: { id: clientId },
    select: {
      metaAccessToken: true,
      metaAdAccountId: true,
      metaPageId: true,
      metaTokenExpiresAt: true,
      metaDeauthorizedAt: true,
    },
  });

  if (client?.metaAccessToken && client.metaAdAccountId && !client.metaDeauthorizedAt) {
    let daysUntilExpiry: number | null = null;
    let status: MetaHealthStatus = "legacy";
    let message = "Verbunden über manuelle Token-Eingabe. Empfehlung: Über OAuth neu verbinden.";

    if (client.metaTokenExpiresAt) {
      const now = new Date();
      daysUntilExpiry = Math.ceil((client.metaTokenExpiresAt.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));

      if (daysUntilExpiry <= 0) {
        status = "expired";
        message = "Meta-Token ist abgelaufen. Bitte über 'Mit Meta verbinden' erneuern.";
        daysUntilExpiry = 0;
      } else if (daysUntilExpiry <= EXPIRY_WARNING_DAYS) {
        status = "expiring_soon";
        message = `Legacy-Token läuft in ${daysUntilExpiry} Tag${daysUntilExpiry === 1 ? "" : "en"} ab. Bitte über OAuth neu verbinden.`;
      }
    }

    return {
      status,
      message,
      source: "legacy",
      adAccountId: client.metaAdAccountId,
      pageId: client.metaPageId,
      tokenExpiresAt: client.metaTokenExpiresAt?.toISOString() ?? null,
      connectedAt: null,
      scopes: null,
      daysUntilExpiry,
    };
  }

  if (client?.metaDeauthorizedAt) {
    return {
      status: "reconnect_required",
      message: "Meta-Zugang wurde widerrufen. Bitte erneut verbinden.",
      source: null,
      adAccountId: null,
      pageId: null,
      tokenExpiresAt: null,
      connectedAt: null,
      scopes: null,
      daysUntilExpiry: null,
    };
  }

  return {
    status: "disconnected",
    message: "Nicht mit Meta verbunden.",
    source: null,
    adAccountId: null,
    pageId: null,
    tokenExpiresAt: null,
    connectedAt: null,
    scopes: null,
    daysUntilExpiry: null,
  };
}

// ────────────────────────────────────────────────────────────────
// Connection Status (simplified, backward-compatible)
// ────────────────────────────────────────────────────────────────

/**
 * Get the Meta connection status for a client (without decrypting the token).
 * Used by the UI to display connection state.
 */
export async function getMetaConnectionStatus(clientId: string): Promise<{
  connected: boolean;
  source: "oauth" | "legacy" | null;
  status: string | null;
  adAccountId: string | null;
  pageId: string | null;
  tokenExpiresAt: string | null;
  connectedAt: string | null;
  scopes: string | null;
  metaUserId: string | null;
}> {
  // Check new MetaConnection first
  const connection = await prisma.metaConnection.findUnique({
    where: { clientId },
  });

  if (connection?.accessToken && connection.status !== "disconnected") {
    return {
      connected: connection.status === "active",
      source: "oauth",
      status: connection.status,
      adAccountId: connection.adAccountId,
      pageId: connection.pageId,
      tokenExpiresAt: connection.tokenExpiresAt?.toISOString() ?? null,
      connectedAt: connection.connectedAt?.toISOString() ?? null,
      scopes: connection.scopes,
      metaUserId: connection.metaUserId,
    };
  }

  // Fallback to legacy Client fields
  const client = await prisma.client.findUnique({
    where: { id: clientId },
    select: {
      metaAccessToken: true,
      metaAdAccountId: true,
      metaPageId: true,
      metaTokenExpiresAt: true,
      metaDeauthorizedAt: true,
    },
  });

  if (client?.metaAccessToken && !client.metaDeauthorizedAt) {
    return {
      connected: true,
      source: "legacy",
      status: "active",
      adAccountId: client.metaAdAccountId,
      pageId: client.metaPageId,
      tokenExpiresAt: client.metaTokenExpiresAt?.toISOString() ?? null,
      connectedAt: null,
      scopes: null,
      metaUserId: null,
    };
  }

  return {
    connected: false,
    source: null,
    status: null,
    adAccountId: null,
    pageId: null,
    tokenExpiresAt: null,
    connectedAt: null,
    scopes: null,
    metaUserId: null,
  };
}
