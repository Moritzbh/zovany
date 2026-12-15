/**
 * META TOKEN LIFECYCLE — Token exchange, validation, expiry tracking & deauthorization
 *
 * Handles:
 * - Short-lived → Long-lived token exchange via Meta Graph API
 * - Token validation via Debug Token endpoint
 * - Expiry warnings (7 days before)
 * - Deauthorization callback handling (data deletion)
 */

import { prisma } from "@/lib/prisma";
import { encryptToken, decryptToken } from "@/lib/token-encryption";
import { brandLink } from "@/lib/brand-link";

const META_API_BASE = "https://graph.facebook.com/v25.0";

interface TokenExchangeResult {
  longLivedToken: string;
  expiresAt: Date;
  tokenType: string;
}

interface TokenValidationResult {
  isValid: boolean;
  expiresAt: Date | null;
  scopes: string[];
  appId: string | null;
  userId: string | null;
  error?: string;
}

/**
 * Exchange a short-lived token for a long-lived token (~60 days).
 * Meta Graph API: GET /oauth/access_token?grant_type=fb_exchange_token
 */
export async function exchangeShortLivedToken(
  shortLivedToken: string
): Promise<TokenExchangeResult> {
  const appId = process.env.META_APP_ID;
  const appSecret = process.env.META_APP_SECRET;

  if (!appId || !appSecret) {
    throw new Error(
      "META_APP_ID und META_APP_SECRET müssen gesetzt sein für Token-Exchange."
    );
  }

  const url = new URL(`${META_API_BASE}/oauth/access_token`);
  url.searchParams.set("grant_type", "fb_exchange_token");
  url.searchParams.set("client_id", appId);
  url.searchParams.set("client_secret", appSecret);
  url.searchParams.set("fb_exchange_token", shortLivedToken);

  const res = await fetch(url.toString());
  const data = await res.json();

  if (data.error) {
    throw new Error(
      `Token-Exchange fehlgeschlagen: ${data.error.message} (Code: ${data.error.code})`
    );
  }

  // expires_in is in seconds (typically 5184000 = 60 days)
  const expiresInSeconds = data.expires_in || 5184000;
  const expiresAt = new Date(Date.now() + expiresInSeconds * 1000);

  return {
    longLivedToken: data.access_token,
    expiresAt,
    tokenType: "long_lived",
  };
}

/**
 * Validate a token using Meta's Debug Token endpoint.
 * GET /debug_token?input_token={token}&access_token={app_token}
 */
export async function validateToken(
  token: string
): Promise<TokenValidationResult> {
  const appId = process.env.META_APP_ID;
  const appSecret = process.env.META_APP_SECRET;

  if (!appId || !appSecret) {
    return {
      isValid: false,
      expiresAt: null,
      scopes: [],
      appId: null,
      userId: null,
      error: "META_APP_ID/META_APP_SECRET nicht konfiguriert",
    };
  }

  const appToken = `${appId}|${appSecret}`;
  const url = new URL(`${META_API_BASE}/debug_token`);
  url.searchParams.set("input_token", token);
  url.searchParams.set("access_token", appToken);

  try {
    const res = await fetch(url.toString());
    const data = await res.json();

    if (data.error) {
      return {
        isValid: false,
        expiresAt: null,
        scopes: [],
        appId: null,
        userId: null,
        error: data.error.message,
      };
    }

    const tokenData = data.data;
    const isValid = tokenData.is_valid === true;
    const expiresAt = tokenData.expires_at
      ? new Date(tokenData.expires_at * 1000)
      : null;

    return {
      isValid,
      expiresAt,
      scopes: tokenData.scopes || [],
      appId: tokenData.app_id || null,
      userId: tokenData.user_id || null,
    };
  } catch {
    return {
      isValid: false,
      expiresAt: null,
      scopes: [],
      appId: null,
      userId: null,
      error: "Token-Validierung fehlgeschlagen (Netzwerkfehler)",
    };
  }
}

/**
 * Check if a client's token is expiring within the next N days.
 */
export function isTokenExpiringSoon(
  expiresAt: Date | null,
  warningDays: number = 7
): boolean {
  if (!expiresAt) return false;
  const warningDate = new Date(Date.now() + warningDays * 24 * 60 * 60 * 1000);
  return expiresAt <= warningDate;
}

/**
 * Check if a client's token has expired.
 */
export function isTokenExpired(expiresAt: Date | null): boolean {
  if (!expiresAt) return false;
  return expiresAt <= new Date();
}

/**
 * Save a new Meta token for a client, with exchange to long-lived if possible.
 * Returns the validation result and expiry info.
 */
export async function saveAndExchangeToken(
  clientId: string,
  rawToken: string
): Promise<{
  tokenType: string;
  expiresAt: Date | null;
  scopes: string[];
  exchanged: boolean;
}> {
  // Try to exchange for long-lived token
  let finalToken = rawToken;
  let tokenType = "short_lived";
  let expiresAt: Date | null = null;
  let exchanged = false;

  try {
    const exchangeResult = await exchangeShortLivedToken(rawToken);
    finalToken = exchangeResult.longLivedToken;
    tokenType = exchangeResult.tokenType;
    expiresAt = exchangeResult.expiresAt;
    exchanged = true;
  } catch {
    // Exchange failed — use the token as-is
    // Could be already long-lived, or app credentials not configured
    console.warn(
      `Token-Exchange für Client ${clientId} fehlgeschlagen, verwende Original-Token.`
    );
  }

  // Validate the token
  const validation = await validateToken(finalToken);
  if (validation.expiresAt && !expiresAt) {
    expiresAt = validation.expiresAt;
  }

  // Encrypt and save
  const encrypted = encryptToken(finalToken);
  await prisma.client.update({
    where: { id: clientId },
    data: {
      metaAccessToken: encrypted,
      metaTokenType: tokenType,
      metaTokenExpiresAt: expiresAt,
      metaTokenRefreshedAt: new Date(),
      metaDeauthorizedAt: null, // Clear deauth flag on new token
    },
  });

  return {
    tokenType,
    expiresAt,
    scopes: validation.scopes,
    exchanged,
  };
}

/**
 * Handle Meta deauthorization callback (user revoked app access).
 * Clears token and marks client as deauthorized.
 * META-DATA-002: Must delete user data on token revocation.
 *
 * Checks both MetaConnection (new OAuth) and legacy Client fields.
 */
export async function handleDeauthorization(
  signedRequest: string
): Promise<{ clientsAffected: number; dataCleanedUp: number }> {
  // Parse the signed_request to get the user_id
  const userId = parseSignedRequest(signedRequest);
  if (!userId) {
    throw new Error("Ungültige signed_request im Deauth-Callback");
  }

  let affected = 0;
  let dataCleanedUp = 0;

  // 1. Deauthorize MetaConnection records (efficient: direct match by metaUserId)
  const oauthConnections = await prisma.metaConnection.findMany({
    where: {
      metaUserId: userId,
      status: { notIn: ["disconnected", "deauthorized"] },
    },
  });

  for (const conn of oauthConnections) {
    await prisma.metaConnection.update({
      where: { id: conn.id },
      data: {
        accessToken: null,
        status: "deauthorized",
        deauthorizedAt: new Date(),
      },
    });
    const cleaned = await cleanupMetaDataForClient(conn.clientId);
    dataCleanedUp += cleaned;
    affected++;
    // Fire deauth notification (non-blocking)
    notifyClientDeauthorized(conn.clientId).catch(() => {});
  }

  // 2. Deauthorize legacy Client records (slower: must validate each token)
  const clients = await prisma.client.findMany({
    where: {
      metaAccessToken: { not: null },
      metaDeauthorizedAt: null,
    },
    select: { id: true, metaAccessToken: true },
  });

  for (const client of clients) {
    if (!client.metaAccessToken) continue;

    try {
      const token = decryptToken(client.metaAccessToken);
      const validation = await validateToken(token);

      // If this token belongs to the deauthorized user
      if (validation.userId === userId || !validation.isValid) {
        await prisma.client.update({
          where: { id: client.id },
          data: {
            metaAccessToken: null,
            metaDeauthorizedAt: new Date(),
            metaTokenExpiresAt: null,
            metaTokenType: null,
          },
        });
        affected++;
        notifyClientDeauthorized(client.id).catch(() => {});
      }
    } catch {
      // Token already invalid — clean it up
      await prisma.client.update({
        where: { id: client.id },
        data: {
          metaAccessToken: null,
          metaDeauthorizedAt: new Date(),
          metaTokenExpiresAt: null,
          metaTokenType: null,
        },
      });
      affected++;
      notifyClientDeauthorized(client.id).catch(() => {});
    }
  }

  return { clientsAffected: affected, dataCleanedUp };
}

/**
 * Notify agency that a client's Meta connection was revoked.
 * Fire-and-forget; notification failures must never break deauth cleanup.
 */
async function notifyClientDeauthorized(clientId: string): Promise<void> {
  try {
    const client = await prisma.client.findUnique({
      where: { id: clientId },
      select: { agencyId: true, name: true },
    });
    if (!client) return;
    const { createNotification } = await import("@/services/notification-service");
    await createNotification({
      agencyId: client.agencyId,
      clientId,
      type: "TOKEN_HEALTH",
      category: "error",
      title: "Meta-Zugang widerrufen",
      message: `${client.name}: Der Meta-Zugang wurde vom Nutzer widerrufen. Gecachte Performance-Daten wurden gelöscht. Bitte Meta neu verbinden.`,
      metadata: {
        clientName: client.name,
        status: "deauthorized",
        event: "deauth_callback",
      },
      link: brandLink(clientId, "/brand"),
    });
  } catch {
    // Non-blocking
  }
}

/**
 * Clean up cached Meta raw data for a client after deauth/disconnect.
 * DELETES: Raw Meta data (performance metrics, Meta IDs on campaigns)
 * PRESERVES: ClientBrain learnings (abstracted knowledge, not raw Meta data)
 */
export async function cleanupMetaDataForClient(clientId: string): Promise<number> {
  let total = 0;
  try {
    // Delete AdPerformance records (raw Meta metrics)
    const perfResult = await prisma.adPerformance.deleteMany({ where: { clientId } });
    total += perfResult.count;

    // Clear Meta IDs from campaigns (keep as local records)
    const campaigns = await prisma.campaign.findMany({
      where: { clientId, metaCampaignId: { not: null } },
      select: { id: true },
    });
    for (const campaign of campaigns) {
      await prisma.campaign.update({
        where: { id: campaign.id },
        data: { metaCampaignId: null, status: "PLANNED", publishBlocker: "DEAUTHORIZED" },
      });
      total++;
    }

    // Clear Meta IDs from ad sets
    const adSets = await prisma.adSet.findMany({
      where: { campaign: { clientId }, metaAdSetId: { not: null } },
      select: { id: true },
    });
    for (const adSet of adSets) {
      await prisma.adSet.update({ where: { id: adSet.id }, data: { metaAdSetId: null } });
    }
    total += adSets.length;

    // Clear Meta IDs from creatives
    const creatives = await prisma.creative.findMany({
      where: { adSet: { campaign: { clientId } }, metaAdId: { not: null } },
      select: { id: true },
    });
    for (const creative of creatives) {
      await prisma.creative.update({ where: { id: creative.id }, data: { metaAdId: null, metaVideoId: null } });
    }
    total += creatives.length;

    // Delete brain cycle logs (contain Meta API call details)
    const cycleResult = await prisma.brainCycleLog.deleteMany({ where: { clientId } });
    total += cycleResult.count;

    // Delete executed brain actions (contain Meta response data)
    const actionResult = await prisma.brainAction.deleteMany({
      where: { clientId, status: { in: ["EXECUTED", "FAILED"] } },
    });
    total += actionResult.count;

    // NOTE: ClientBrain is intentionally NOT deleted
  } catch (error) {
    console.error(`Meta data cleanup failed for client ${clientId}:`, error);
  }
  return total;
}

/**
 * Get data impact summary for disconnect confirmation dialog.
 */
export async function getDataImpactSummary(clientId: string): Promise<{
  performanceRecords: number;
  campaigns: number;
  brainCycleLogs: number;
  brainLearningsPreserved: boolean;
}> {
  const [perfCount, campaignCount, cycleCount, brain] = await Promise.all([
    prisma.adPerformance.count({ where: { clientId } }),
    prisma.campaign.count({ where: { clientId, metaCampaignId: { not: null } } }),
    prisma.brainCycleLog.count({ where: { clientId } }),
    prisma.clientBrain.findUnique({ where: { clientId }, select: { id: true } }),
  ]);
  return {
    performanceRecords: perfCount,
    campaigns: campaignCount,
    brainCycleLogs: cycleCount,
    brainLearningsPreserved: brain !== null,
  };
}

/**
 * Parse and VERIFY Meta's signed_request to extract user_id.
 * signed_request format: {encoded_sig}.{payload}
 *
 * META-SEC-001: HMAC-SHA256 signature verification prevents forged
 * deauthorization requests. Without this, anyone could send fake
 * deauth callbacks to delete user data.
 *
 * @see https://developers.facebook.com/docs/facebook-login/security#signed-request
 */
function parseSignedRequest(signedRequest: string): string | null {
  try {
    const appSecret = process.env.META_APP_SECRET;
    if (!appSecret) {
      console.error("[Meta] META_APP_SECRET not configured — cannot verify signed_request");
      return null;
    }

    const parts = signedRequest.split(".");
    if (parts.length !== 2) return null;

    const [encodedSig, payload] = parts;

    // 1. Verify HMAC-SHA256 signature (timing-safe comparison)
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { createHmac, timingSafeEqual } = require("crypto") as typeof import("crypto");
    const expectedSig = createHmac("sha256", appSecret)
      .update(payload)
      .digest("base64")
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");

    const sigBuffer = Buffer.from(encodedSig);
    const expectedBuffer = Buffer.from(expectedSig);
    if (sigBuffer.length !== expectedBuffer.length || !timingSafeEqual(sigBuffer, expectedBuffer)) {
      console.error("[Meta] signed_request signature verification FAILED — possible forgery attempt");
      return null;
    }

    // 2. Decode the verified payload
    const decoded = Buffer.from(
      payload.replace(/-/g, "+").replace(/_/g, "/"),
      "base64"
    ).toString("utf-8");

    const data = JSON.parse(decoded);

    // 3. Verify algorithm
    if (data.algorithm?.toUpperCase() !== "HMAC-SHA256") {
      console.error(`[Meta] Unexpected signature algorithm: ${data.algorithm}`);
      return null;
    }

    return data.user_id || null;
  } catch {
    return null;
  }
}

/**
 * Pre-flight token check before any Meta API call.
 * Returns warning/error status without blocking (caller decides).
 */
export async function checkTokenHealth(clientId: string): Promise<{
  status: "healthy" | "expiring_soon" | "expired" | "deauthorized" | "missing";
  expiresAt: Date | null;
  message: string;
}> {
  // Check OAuth MetaConnection first (preferred), then legacy Client fields
  const connection = await prisma.metaConnection.findFirst({
    where: { clientId, status: "active" },
    select: { tokenExpiresAt: true },
  });

  if (connection) {
    // OAuth connection exists — check its token health
    if (isTokenExpired(connection.tokenExpiresAt)) {
      return {
        status: "expired",
        expiresAt: connection.tokenExpiresAt,
        message: "Meta-Token ist abgelaufen. Bitte erneuern.",
      };
    }
    if (isTokenExpiringSoon(connection.tokenExpiresAt)) {
      return {
        status: "expiring_soon",
        expiresAt: connection.tokenExpiresAt,
        message: `Meta-Token läuft am ${connection.tokenExpiresAt?.toLocaleDateString("de-DE")} ab.`,
      };
    }
    return {
      status: "healthy",
      expiresAt: connection.tokenExpiresAt,
      message: "Token ist gültig",
    };
  }

  // Fallback: Legacy client fields
  const client = await prisma.client.findUnique({
    where: { id: clientId },
    select: {
      metaAccessToken: true,
      metaTokenExpiresAt: true,
      metaDeauthorizedAt: true,
    },
  });

  if (!client || !client.metaAccessToken) {
    return {
      status: "missing",
      expiresAt: null,
      message: "Kein Meta-Token konfiguriert",
    };
  }

  if (client.metaDeauthorizedAt) {
    return {
      status: "deauthorized",
      expiresAt: null,
      message: "Meta-Zugang wurde widerrufen. Bitte Token neu verbinden.",
    };
  }

  if (isTokenExpired(client.metaTokenExpiresAt)) {
    return {
      status: "expired",
      expiresAt: client.metaTokenExpiresAt,
      message: "Meta-Token ist abgelaufen. Bitte erneuern.",
    };
  }

  if (isTokenExpiringSoon(client.metaTokenExpiresAt)) {
    return {
      status: "expiring_soon",
      expiresAt: client.metaTokenExpiresAt,
      message: `Meta-Token läuft am ${client.metaTokenExpiresAt?.toLocaleDateString("de-DE")} ab.`,
    };
  }

  return {
    status: "healthy",
    expiresAt: client.metaTokenExpiresAt,
    message: "Token ist gültig",
  };
}
