import { prisma } from "@/lib/prisma";
import { erzeugeSchluessel } from "@/lib/api-schluessel";
import { OAUTH_SCOPE, oauthFehler, pkcePasst, sha256 } from "@/lib/oauth";

/**
 * POST /api/oauth/token: tauscht den Einmal-Code gegen ein Zugriffstoken (grant_type authorization_code, PKCE S256).
 * Das Token ist ein API-Schlüssel der Agentur mit Recht creative-matrix, ohne Ablauf, widerrufbar in Zovany.
 */
export async function POST(req: Request) {
  const typ = req.headers.get("content-type") ?? "";
  let f: Record<string, string> = {};
  if (typ.includes("application/json")) {
    const j = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    f = Object.fromEntries(Object.entries(j).filter(([, v]) => typeof v === "string")) as Record<string, string>;
  } else {
    f = Object.fromEntries(new URLSearchParams(await req.text()));
  }
  if (f.grant_type !== "authorization_code") return oauthFehler("unsupported_grant_type", "Nur authorization_code");
  if (!f.code || !f.code_verifier || !f.client_id || !f.redirect_uri) return oauthFehler("invalid_request", "code, code_verifier, client_id und redirect_uri sind Pflicht");

  const code = await prisma.oAuthCode.findUnique({ where: { codeHash: sha256(f.code) } });
  if (!code || code.usedAt || code.expiresAt < new Date()) return oauthFehler("invalid_grant", "Code ungültig, abgelaufen oder schon benutzt");
  // Code sofort verbrauchen (auch bei Fehlern unten), damit er nicht zweimal geht
  const verbraucht = await prisma.oAuthCode.updateMany({ where: { id: code.id, usedAt: null }, data: { usedAt: new Date() } });
  if (verbraucht.count === 0) return oauthFehler("invalid_grant", "Code schon benutzt");
  if (code.clientId !== f.client_id || code.redirectUri !== f.redirect_uri) return oauthFehler("invalid_grant", "client_id oder redirect_uri passen nicht zum Code");
  if (!pkcePasst(f.code_verifier, code.codeChallenge)) return oauthFehler("invalid_grant", "PKCE-Prüfung fehlgeschlagen");

  const client = await prisma.oAuthClient.findUnique({ where: { clientId: code.clientId }, select: { name: true } });
  const { klartext } = await erzeugeSchluessel(code.agencyId, `Claude-Connector (${client?.name ?? "Claude"})`, code.userName, ["creative-matrix"], code.clientId);
  return Response.json({ access_token: klartext, token_type: "Bearer", scope: OAUTH_SCOPE }, { headers: { "Cache-Control": "no-store", Pragma: "no-cache" } });
}
