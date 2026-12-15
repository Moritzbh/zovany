/**
 * META ENV CHECK — Validates Meta environment variables at runtime
 *
 * Provides clear, actionable error messages when Meta config is missing.
 * Used by OAuth routes to give specific feedback instead of generic errors.
 */

export interface MetaEnvStatus {
  ready: boolean;
  missing: string[];
  warnings: string[];
  redirectUri: string | null;
}

/** Required env vars for Meta OAuth to function */
const REQUIRED_META_VARS = [
  { key: "META_APP_ID", label: "Meta App ID" },
  { key: "META_APP_SECRET", label: "Meta App Secret" },
  { key: "META_LOGIN_CONFIG_ID", label: "Meta Login for Business Config ID" },
  { key: "TOKEN_ENCRYPTION_KEY", label: "Token Encryption Key (32 bytes hex)" },
] as const;

/** Optional but important env vars */
const _OPTIONAL_META_VARS = [
  { key: "META_OAUTH_REDIRECT_URI", label: "Meta OAuth Redirect URI (falls abweichend von NEXTAUTH_URL)" },
  { key: "META_WEBHOOK_VERIFY_TOKEN", label: "Meta Webhook Verify Token" },
] as const;

/**
 * Check if all required Meta environment variables are set.
 * Returns detailed status with missing vars and warnings.
 */
export function checkMetaEnv(): MetaEnvStatus {
  const missing: string[] = [];
  const warnings: string[] = [];

  // Check required vars
  for (const v of REQUIRED_META_VARS) {
    if (!process.env[v.key]) {
      missing.push(`${v.key} — ${v.label}`);
    }
  }

  // Check NEXTAUTH_URL (needed for redirect URI derivation)
  const nextAuthUrl = process.env.NEXTAUTH_URL;
  if (!nextAuthUrl || nextAuthUrl === "http://localhost:3000") {
    warnings.push("NEXTAUTH_URL ist nicht auf die Production-Domain gesetzt. Meta OAuth Redirect wird fehlschlagen.");
  }

  // Derive redirect URI
  const redirectUri = process.env.META_OAUTH_REDIRECT_URI
    || (nextAuthUrl ? `${nextAuthUrl}/api/meta/oauth/callback` : null);

  // Check redirect URI matches expectations
  if (redirectUri && !redirectUri.startsWith("https://")) {
    warnings.push(`META_OAUTH_REDIRECT_URI verwendet kein HTTPS: ${redirectUri}`);
  }

  // Check mock mode
  if (process.env.USE_META_MOCK === "true") {
    warnings.push("USE_META_MOCK ist 'true' — Meta API wird gemockt, nicht echt.");
  }

  return {
    ready: missing.length === 0,
    missing,
    warnings,
    redirectUri,
  };
}

/**
 * Get a human-readable error message for missing Meta env vars.
 * Used in API responses.
 */
export function getMetaEnvErrorMessage(): string {
  const status = checkMetaEnv();

  if (status.ready) {
    return "";
  }

  const lines = ["Meta-Integration ist nicht vollständig konfiguriert:"];
  for (const m of status.missing) {
    lines.push(`  ✗ ${m}`);
  }
  lines.push("");
  lines.push("Bitte setze die fehlenden Environment-Variablen im Vercel Dashboard.");

  return lines.join("\n");
}
