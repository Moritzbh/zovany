/**
 * GET /api/meta/oauth/callback — Meta OAuth Redirect Handler
 *
 * Server-side callback. Token NEVER touches the browser.
 *
 * Steps (each logged):
 * 1. Validate CSRF state
 * 2. Exchange code → short-lived token
 * 3. Exchange short-lived → long-lived token
 * 4. Validate token + fetch Meta user ID
 * 5. Encrypt + store in MetaConnection
 * 6. Fetch ad accounts → cache
 * 7. Redirect to account selection
 */

import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { encryptToken } from "@/lib/token-encryption";
import { exchangeShortLivedToken, validateToken } from "@/lib/meta-token-lifecycle";
import {
  validateAndConsumeState,
  exchangeCodeForToken,
  fetchUserAdAccounts,
  fetchUserPages,
  fetchMetaUserId,
  cacheOAuthAccounts,
  META_OAUTH_SCOPES,
} from "@/lib/meta-oauth";
import { logMetaAction } from "@/lib/meta-audit-log";

/** Error codes for granular redirect handling */
type OAuthErrorCode =
  | "user_denied"
  | "access_denied"
  | "missing_params"
  | "invalid_state"
  | "expired_state"
  | "code_exchange_failed"
  | "token_exchange_failed"
  | "token_validation_failed"
  | "account_fetch_failed"
  | "storage_failed"
  | "unknown";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const error = searchParams.get("error");
  const errorReason = searchParams.get("error_reason");

  // ── Step 0: Handle Meta-returned errors ──
  if (error) {
    const errorCode: OAuthErrorCode = error === "access_denied" ? "access_denied" : "user_denied";
    logOAuthStep("OAUTH_DENIED", null, null, null, false, errorReason || error);
    return redirectWithError(null, errorCode);
  }

  if (!code || !state) {
    logOAuthStep("OAUTH_CALLBACK_MISSING_PARAMS", null, null, null, false, "code or state missing");
    return redirectWithError(null, "missing_params");
  }

  // ── Step 1: Validate CSRF state ──
  let stateData: { clientId: string; userId: string; agencyId: string };
  try {
    stateData = await validateAndConsumeState(state);
    logOAuthStep("OAUTH_STATE_VALIDATED", stateData.clientId, stateData.agencyId, stateData.userId, true);
  } catch (err) {
    const msg = (err as Error).message;
    const errorCode: OAuthErrorCode = msg.includes("expired") ? "expired_state" : "invalid_state";
    logOAuthStep("OAUTH_STATE_INVALID", null, null, null, false, msg);
    return redirectWithError(null, errorCode);
  }

  const { clientId, userId, agencyId } = stateData;

  // ── Step 2: Exchange code → short-lived token ──
  let shortLivedToken: string;
  try {
    shortLivedToken = await exchangeCodeForToken(code);
    logOAuthStep("OAUTH_CODE_EXCHANGED", clientId, agencyId, userId, true);
  } catch (err) {
    logOAuthStep("OAUTH_CODE_EXCHANGE_FAILED", clientId, agencyId, userId, false, (err as Error).message);
    return redirectWithError(clientId, "code_exchange_failed");
  }

  // ── Step 3: Exchange short-lived → long-lived token ──
  let finalToken = shortLivedToken;
  let tokenType = "short_lived";
  let tokenExpiresAt: Date | null = null;

  try {
    const exchangeResult = await exchangeShortLivedToken(shortLivedToken);
    finalToken = exchangeResult.longLivedToken;
    tokenType = exchangeResult.tokenType;
    tokenExpiresAt = exchangeResult.expiresAt;
    logOAuthStep("OAUTH_TOKEN_EXCHANGED", clientId, agencyId, userId, true, undefined, { tokenType });
  } catch (err) {
    // Non-fatal: use short-lived token
    logOAuthStep("OAUTH_TOKEN_EXCHANGE_FALLBACK", clientId, agencyId, userId, true, (err as Error).message);
  }

  // ── Step 4: Validate token + fetch Meta user ID ──
  let metaUserId: string;
  let grantedScopes: string[] = [];
  try {
    const [uid, validation] = await Promise.all([
      fetchMetaUserId(finalToken),
      validateToken(finalToken),
    ]);

    if (!validation.isValid) {
      throw new Error("Token invalid after exchange");
    }

    metaUserId = uid;
    grantedScopes = validation.scopes || [];
    if (validation.expiresAt && !tokenExpiresAt) {
      tokenExpiresAt = validation.expiresAt;
    }

    logOAuthStep("OAUTH_TOKEN_VALIDATED", clientId, agencyId, userId, true, undefined, {
      tokenType,
      grantedScopes,
      requestedScopes: META_OAUTH_SCOPES,
    });
  } catch (err) {
    logOAuthStep("OAUTH_TOKEN_VALIDATION_FAILED", clientId, agencyId, userId, false, (err as Error).message);
    return redirectWithError(clientId, "token_validation_failed");
  }

  // ── Step 5: Encrypt + store in MetaConnection ──
  // Store ACTUAL granted scopes from Meta, not what we requested
  const scopesString = grantedScopes.length > 0
    ? grantedScopes.join(",")
    : META_OAUTH_SCOPES.join(",");
  try {
    const encryptedToken = encryptToken(finalToken);

    await prisma.metaConnection.upsert({
      where: { clientId },
      create: {
        clientId,
        agencyId,
        accessToken: encryptedToken,
        metaUserId,
        scopes: scopesString,
        tokenType,
        tokenExpiresAt,
        tokenRefreshedAt: new Date(),
        connectedAt: new Date(),
        connectedBy: userId,
        status: "pending",
      },
      update: {
        accessToken: encryptedToken,
        metaUserId,
        scopes: scopesString,
        tokenType,
        tokenExpiresAt,
        tokenRefreshedAt: new Date(),
        connectedAt: new Date(),
        connectedBy: userId,
        disconnectedAt: null,
        deauthorizedAt: null,
        status: "pending",
      },
    });

    logOAuthStep("OAUTH_CONNECTION_STORED", clientId, agencyId, userId, true);
  } catch (err) {
    logOAuthStep("OAUTH_STORAGE_FAILED", clientId, agencyId, userId, false, (err as Error).message);
    return redirectWithError(clientId, "storage_failed");
  }

  // ── Step 6: Fetch ad accounts + pages → cache ──
  let adAccountCount = 0;
  let pageCount = 0;
  try {
    const [adAccounts, pages] = await Promise.all([
      fetchUserAdAccounts(finalToken),
      fetchUserPages(finalToken).catch(() => []),
    ]);

    adAccountCount = adAccounts.length;
    pageCount = pages.length;

    await cacheOAuthAccounts(clientId, userId, agencyId, adAccounts, pages);

    logOAuthStep("OAUTH_ACCOUNTS_FETCHED", clientId, agencyId, userId, true, undefined, {
      adAccountCount,
      pageCount,
    });
  } catch (err) {
    // Non-fatal: user can retry from the UI
    logOAuthStep("OAUTH_ACCOUNTS_FETCH_FAILED", clientId, agencyId, userId, false, (err as Error).message);
    // Still redirect to selection — UI will show "no accounts" state
  }

  // ── Step 7: Redirect to account selection ──
  logOAuthStep("OAUTH_FLOW_COMPLETE", clientId, agencyId, userId, true, undefined, {
    tokenType,
    adAccountCount,
    pageCount,
  });

  return redirectToSettings(clientId, "select_accounts");
}

// ────────────────────────────────────────────────────────────────
// Helpers
// ────────────────────────────────────────────────────────────────

function redirectToSettings(clientId: string | null, metaStatus: string): NextResponse {
  const baseUrl = process.env.NEXTAUTH_URL || "http://localhost:3000";
  // Zurück in die Einstellungen der Brand; /api/aktive-brand macht sie vorher zur aktiven Brand.
  // metaStatus kann selbst Parameter tragen (error&reason=…), deshalb als Ganzes kodiert.
  const path = clientId
    ? `/api/aktive-brand?brand=${encodeURIComponent(clientId)}&weiter=${encodeURIComponent(`/brand?meta=${metaStatus}`)}`
    : `/brand?meta=${metaStatus}`;
  return NextResponse.redirect(`${baseUrl}${path}`);
}

function redirectWithError(clientId: string | null, errorCode: OAuthErrorCode): NextResponse {
  return redirectToSettings(clientId, `error&reason=${errorCode}`);
}

/** Fire-and-forget audit log for each OAuth step. No sensitive data. */
function logOAuthStep(
  action: string,
  clientId: string | null,
  agencyId: string | null,
  userId: string | null,
  success: boolean,
  errorMessage?: string,
  details?: Record<string, unknown>
): void {
  logMetaAction({
    action,
    source: "USER_MANUAL",
    clientId: clientId || "unknown",
    agencyId: agencyId || undefined,
    userId: userId || undefined,
    details,
    success,
    errorMessage,
  });
}
