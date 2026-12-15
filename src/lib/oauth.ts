/**
 * OAUTH für den Claude-Connector (MCP). Zovany ist Autorisierungs- und Ressourcenserver in einem.
 *
 * Ablauf (OAuth 2.1, wie Claude ihn für eigene Connectors erwartet): Claude liest die Metadaten unter
 * /.well-known/oauth-protected-resource und /.well-known/oauth-authorization-server, meldet sich per Dynamic Client
 * Registration an (POST /api/oauth/register), schickt den Nutzer auf /oauth/freigabe (Zovany-Login, dann „Erlauben“),
 * bekommt einen Einmal-Code und tauscht ihn mit PKCE (S256) gegen ein Zugriffstoken (POST /api/oauth/token).
 * Das Token ist ein API-Schlüssel der Agentur (`ApiSchluessel`, Recht creative-matrix), sichtbar und widerrufbar in
 * der Matrix unter „Mit Claude verbinden“.
 */
import { createHash, randomBytes } from "crypto";

export const MCP_PFAD = "/api/mcp";
export const OAUTH_SCOPE = "creative-matrix";

/** Öffentliche Basis-URL (hinter Vercel liefert req.url bereits Host und Protokoll). */
export function basisUrl(req: Request): string {
  const u = new URL(req.url);
  const host = req.headers.get("x-forwarded-host") ?? u.host;
  const proto = req.headers.get("x-forwarded-proto") ?? u.protocol.replace(":", "");
  return `${proto}://${host}`;
}

export function schutzMetadaten(basis: string) {
  return {
    resource: `${basis}${MCP_PFAD}`,
    authorization_servers: [basis],
    scopes_supported: [OAUTH_SCOPE],
    bearer_methods_supported: ["header"],
    resource_name: "Zovany",
  };
}

export function serverMetadaten(basis: string) {
  return {
    issuer: basis,
    authorization_endpoint: `${basis}/oauth/freigabe`,
    token_endpoint: `${basis}/api/oauth/token`,
    registration_endpoint: `${basis}/api/oauth/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    scopes_supported: [OAUTH_SCOPE],
  };
}

export function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

export function zufall(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

/** PKCE S256: base64url(sha256(verifier)) == challenge */
export function pkcePasst(verifier: string, challenge: string): boolean {
  if (!/^[A-Za-z0-9\-._~]{43,128}$/.test(verifier)) return false;
  return createHash("sha256").update(verifier, "ascii").digest("base64url") === challenge;
}

/** Erlaubte Rücksprungadressen: https überall, http nur für localhost (Claude Code, Desktop). */
export function redirectErlaubt(uri: string): boolean {
  try {
    const u = new URL(uri);
    if (u.hash) return false;
    if (u.protocol === "https:") return true;
    return u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1" || u.hostname === "[::1]");
  } catch {
    return false;
  }
}

export function oauthFehler(error: string, beschreibung: string, status = 400): Response {
  return Response.json({ error, error_description: beschreibung }, { status, headers: { "Cache-Control": "no-store" } });
}
