import { prisma } from "@/lib/prisma";
import { OAUTH_SCOPE, oauthFehler, redirectErlaubt, zufall } from "@/lib/oauth";

/**
 * POST /api/oauth/register: Dynamic Client Registration (RFC 7591) für Claude. Öffentlicher Client ohne Geheimnis,
 * PKCE Pflicht. Rücksprung nur https oder localhost.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { client_name?: unknown; redirect_uris?: unknown } | null;
  const uris = Array.isArray(body?.redirect_uris) ? body.redirect_uris.filter((u): u is string => typeof u === "string") : [];
  if (!uris.length || uris.length > 10) return oauthFehler("invalid_redirect_uri", "redirect_uris fehlt");
  if (!uris.every(redirectErlaubt)) return oauthFehler("invalid_redirect_uri", "Nur https oder http://localhost erlaubt");
  const name = typeof body?.client_name === "string" && body.client_name.trim() ? body.client_name.trim().slice(0, 80) : "Claude";
  const c = await prisma.oAuthClient.create({ data: { clientId: `zvc_${zufall(18)}`, name, redirectUris: uris }, select: { clientId: true, name: true, redirectUris: true, createdAt: true } });
  return Response.json(
    {
      client_id: c.clientId,
      client_name: c.name,
      redirect_uris: c.redirectUris,
      client_id_issued_at: Math.floor(c.createdAt.getTime() / 1000),
      grant_types: ["authorization_code"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
      scope: OAUTH_SCOPE,
    },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
