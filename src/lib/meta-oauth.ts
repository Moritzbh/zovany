/**
 * META OAUTH — Official "Connect with Meta" OAuth 2.0 flow utilities
 *
 * Handles:
 * - OAuth URL construction for Facebook Login dialog
 * - Authorization code → access token exchange (server-to-server)
 * - CSRF state parameter generation and validation
 * - Ad account and page fetching after authorization
 * - State and cache cleanup
 *
 * Security:
 * - Tokens NEVER touch the browser — all exchanges happen server-side
 * - CSRF state stored in DB with 10-minute TTL and one-time use
 * - Account cache has 15-minute TTL, bound to clientId + userId
 */

import { randomBytes } from "crypto";
import { prisma } from "@/lib/prisma";

// ────────────────────────────────────────────────────────────────
// Constants
// ────────────────────────────────────────────────────────────────

const META_GRAPH_VERSION = "v25.0";
const META_GRAPH_BASE = `https://graph.facebook.com/${META_GRAPH_VERSION}`;
const META_OAUTH_DIALOG = `https://www.facebook.com/${META_GRAPH_VERSION}/dialog/oauth`;

/**
 * Permissions requested via Facebook Login for Business config.
 * These are configured in Meta Dashboard → Facebook Login for Business → Configurations.
 * The actual scope is sent via config_id, NOT as a scope parameter.
 * This list is for documentation and audit logging only.
 */
export const META_OAUTH_SCOPES = ["ads_read", "ads_management", "pages_show_list"] as const;

/** TTL for CSRF state records (10 minutes) */
const STATE_TTL_MS = 10 * 60 * 1000;

/** TTL for account cache records (15 minutes) */
const ACCOUNT_CACHE_TTL_MS = 15 * 60 * 1000;

// ────────────────────────────────────────────────────────────────
// Types
// ────────────────────────────────────────────────────────────────

export interface MetaAdAccount {
  id: string;           // e.g. "act_123456789"
  name: string;
  account_id: string;   // numeric ID without "act_" prefix
  account_status: number; // 1 = ACTIVE, 2 = DISABLED, 3 = UNSETTLED, etc.
  business_name?: string;
}

export interface MetaPage {
  id: string;
  name: string;
}

interface TokenExchangeResponse {
  access_token: string;
  token_type: string;
  expires_in?: number;
  error?: { message: string; code: number; type: string };
}

// ────────────────────────────────────────────────────────────────
// OAuth URL Construction
// ────────────────────────────────────────────────────────────────

/**
 * Build the Facebook Login for Business OAuth dialog URL.
 *
 * IMPORTANT: Uses config_id instead of scope parameter.
 * The config_id is created in Meta Developer Dashboard under
 * Facebook Login for Business → Configurations, where permissions
 * (like ads_read) are pre-configured.
 *
 * This is required because Marketing API permissions (ads_read,
 * ads_management) are NOT valid scopes for the standard Facebook Login
 * dialog — they are only available through Facebook Login for Business.
 */
export function buildOAuthUrl(state: string): string {
  const appId = process.env.META_APP_ID;
  if (!appId) {
    throw new Error("META_APP_ID environment variable is not set.");
  }

  const configId = process.env.META_LOGIN_CONFIG_ID;
  if (!configId) {
    throw new Error(
      "META_LOGIN_CONFIG_ID environment variable is not set. " +
      "Create a configuration in Meta Developer Dashboard → " +
      "Facebook Login for Business → Configurations, then set the config ID."
    );
  }

  const redirectUri = getRedirectUri();

  const url = new URL(META_OAUTH_DIALOG);
  url.searchParams.set("client_id", appId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("state", state);
  url.searchParams.set("config_id", configId);
  url.searchParams.set("response_type", "code");

  return url.toString();
}

/**
 * Get the OAuth redirect URI from environment or derive from NEXTAUTH_URL.
 */
export function getRedirectUri(): string {
  if (process.env.META_OAUTH_REDIRECT_URI) {
    return process.env.META_OAUTH_REDIRECT_URI;
  }
  const baseUrl = process.env.NEXTAUTH_URL;
  if (!baseUrl) {
    throw new Error(
      "META_OAUTH_REDIRECT_URI oder NEXTAUTH_URL muss gesetzt sein. " +
      "Redirect URI kann nicht abgeleitet werden."
    );
  }
  return `${baseUrl}/api/meta/oauth/callback`;
}

// ────────────────────────────────────────────────────────────────
// Authorization Code → Token Exchange
// ────────────────────────────────────────────────────────────────

/**
 * Exchange an authorization code for a short-lived access token.
 * This is a server-to-server call — the token never touches the browser.
 */
export async function exchangeCodeForToken(code: string): Promise<string> {
  const appId = process.env.META_APP_ID;
  const appSecret = process.env.META_APP_SECRET;

  if (!appId || !appSecret) {
    throw new Error("META_APP_ID and META_APP_SECRET must be set for OAuth token exchange.");
  }

  const url = new URL(`${META_GRAPH_BASE}/oauth/access_token`);
  url.searchParams.set("client_id", appId);
  url.searchParams.set("client_secret", appSecret);
  url.searchParams.set("redirect_uri", getRedirectUri());
  url.searchParams.set("code", code);

  const res = await fetch(url.toString());
  const data: TokenExchangeResponse = await res.json();

  if (data.error) {
    throw new Error(
      `Meta OAuth token exchange failed: ${data.error.message} (Code: ${data.error.code})`
    );
  }

  if (!data.access_token) {
    throw new Error("Meta OAuth token exchange returned no access_token.");
  }

  return data.access_token;
}

// ────────────────────────────────────────────────────────────────
// CSRF State Management
// ────────────────────────────────────────────────────────────────

/**
 * Generate a cryptographic CSRF state and store it in the database.
 * The actual clientId/userId/agencyId are stored server-side, NOT embedded in the state.
 */
export async function generateOAuthState(
  clientId: string,
  userId: string,
  agencyId: string
): Promise<string> {
  // Cleanup expired states opportunistically
  await cleanupExpiredStates();

  const state = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + STATE_TTL_MS);

  await prisma.metaOAuthState.create({
    data: {
      state,
      clientId,
      userId,
      agencyId,
      expiresAt,
    },
  });

  return state;
}

/**
 * Validate and consume a CSRF state parameter.
 * Returns the associated clientId/userId/agencyId, or throws on invalid state.
 * The state is marked as used after validation (one-time use).
 */
export async function validateAndConsumeState(
  stateValue: string
): Promise<{ clientId: string; userId: string; agencyId: string }> {
  const record = await prisma.metaOAuthState.findUnique({
    where: { state: stateValue },
  });

  if (!record) {
    throw new Error("Invalid OAuth state: not found.");
  }

  if (record.used) {
    throw new Error("OAuth state has already been used.");
  }

  if (record.expiresAt < new Date()) {
    throw new Error("OAuth state has expired. Please try connecting again.");
  }

  // Mark as used (one-time)
  await prisma.metaOAuthState.update({
    where: { id: record.id },
    data: { used: true },
  });

  return {
    clientId: record.clientId,
    userId: record.userId,
    agencyId: record.agencyId,
  };
}

/**
 * Delete expired state records to prevent DB bloat.
 */
export async function cleanupExpiredStates(): Promise<void> {
  try {
    await prisma.metaOAuthState.deleteMany({
      where: {
        OR: [
          { expiresAt: { lt: new Date() } },
          { used: true, createdAt: { lt: new Date(Date.now() - STATE_TTL_MS) } },
        ],
      },
    });
  } catch {
    // Non-critical — don't block the main flow
  }
}

// ────────────────────────────────────────────────────────────────
// Ad Account & Page Fetching
// ────────────────────────────────────────────────────────────────

/**
 * Fetch available ad accounts for the authorized Meta user.
 * Only returns accounts the user has access to.
 */
export async function fetchUserAdAccounts(
  accessToken: string
): Promise<MetaAdAccount[]> {
  const url = new URL(`${META_GRAPH_BASE}/me/adaccounts`);
  url.searchParams.set("fields", "name,account_id,account_status,business_name");
  url.searchParams.set("limit", "100");
  url.searchParams.set("access_token", accessToken);

  const res = await fetch(url.toString());
  const data = await res.json();

  if (data.error) {
    throw new Error(`Failed to fetch ad accounts: ${data.error.message}`);
  }

  return (data.data || []) as MetaAdAccount[];
}

/**
 * Fetch available Facebook pages for the authorized Meta user.
 */
export async function fetchUserPages(
  accessToken: string
): Promise<MetaPage[]> {
  const url = new URL(`${META_GRAPH_BASE}/me/accounts`);
  url.searchParams.set("fields", "name,id");
  url.searchParams.set("limit", "100");
  url.searchParams.set("access_token", accessToken);

  const res = await fetch(url.toString());
  const data = await res.json();

  if (data.error) {
    throw new Error(`Failed to fetch pages: ${data.error.message}`);
  }

  return (data.data || []) as MetaPage[];
}

/**
 * Fetch available pixels for a given ad account.
 * Returns the first active pixel found (most accounts have just one).
 */
export async function fetchAdAccountPixels(
  accessToken: string,
  adAccountId: string
): Promise<{ id: string; name: string }[]> {
  const url = new URL(`${META_GRAPH_BASE}/${adAccountId}/adspixels`);
  url.searchParams.set("fields", "name,id,is_unavailable");
  url.searchParams.set("limit", "50");
  url.searchParams.set("access_token", accessToken);

  const res = await fetch(url.toString());
  const data = await res.json();

  if (data.error) {
    console.warn(`[MetaOAuth] Failed to fetch pixels for ${adAccountId}: ${data.error.message}`);
    return [];
  }

  // Filter out unavailable pixels
  return ((data.data || []) as { id: string; name: string; is_unavailable?: boolean }[])
    .filter((p) => !p.is_unavailable)
    .map((p) => ({ id: p.id, name: p.name }));
}

/**
 * Fetch the Meta user ID for the given access token.
 */
export async function fetchMetaUserId(accessToken: string): Promise<string> {
  const url = new URL(`${META_GRAPH_BASE}/me`);
  url.searchParams.set("fields", "id");
  url.searchParams.set("access_token", accessToken);

  const res = await fetch(url.toString());
  const data = await res.json();

  if (data.error) {
    throw new Error(`Failed to fetch Meta user ID: ${data.error.message}`);
  }

  return data.id;
}

// ────────────────────────────────────────────────────────────────
// Account Cache Management
// ────────────────────────────────────────────────────────────────

/**
 * Store fetched ad accounts and pages in a temporary cache (15min TTL).
 * Bound to clientId + userId to prevent cross-user leakage.
 */
export async function cacheOAuthAccounts(
  clientId: string,
  userId: string,
  agencyId: string,
  accounts: MetaAdAccount[],
  pages: MetaPage[]
): Promise<void> {
  const expiresAt = new Date(Date.now() + ACCOUNT_CACHE_TTL_MS);

  await prisma.metaOAuthAccountCache.upsert({
    where: {
      clientId_userId: { clientId, userId },
    },
    create: {
      clientId,
      userId,
      agencyId,
      accounts: JSON.stringify(accounts),
      pages: JSON.stringify(pages),
      expiresAt,
    },
    update: {
      accounts: JSON.stringify(accounts),
      pages: JSON.stringify(pages),
      expiresAt,
    },
  });
}

/**
 * Retrieve cached ad accounts and pages.
 * Returns null if cache is expired or not found.
 */
export async function getCachedAccounts(
  clientId: string,
  userId: string
): Promise<{ accounts: MetaAdAccount[]; pages: MetaPage[] } | null> {
  const cache = await prisma.metaOAuthAccountCache.findUnique({
    where: {
      clientId_userId: { clientId, userId },
    },
  });

  if (!cache || cache.expiresAt < new Date()) {
    return null;
  }

  return {
    accounts: JSON.parse(cache.accounts) as MetaAdAccount[],
    pages: cache.pages ? (JSON.parse(cache.pages) as MetaPage[]) : [],
  };
}

/**
 * Delete the account cache for a specific client + user.
 */
export async function clearAccountCache(
  clientId: string,
  userId: string
): Promise<void> {
  try {
    await prisma.metaOAuthAccountCache.delete({
      where: {
        clientId_userId: { clientId, userId },
      },
    });
  } catch {
    // Record may not exist — that's fine
  }
}

/**
 * Delete all expired account cache records.
 */
export async function cleanupExpiredCaches(): Promise<void> {
  try {
    await prisma.metaOAuthAccountCache.deleteMany({
      where: {
        expiresAt: { lt: new Date() },
      },
    });
  } catch {
    // Non-critical
  }
}
