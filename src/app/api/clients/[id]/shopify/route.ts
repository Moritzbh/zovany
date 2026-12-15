import { NextResponse, after } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { connectShopify, SHOPIFY_SCOPES_EMPFOHLEN, SHOPIFY_SCOPES_PFLICHT } from "@/lib/shopify-credentials";
import { shopifyAppKonfiguriert, shopifyAppScopes } from "@/lib/shopify-oauth";
import { logAgencyActivity } from "@/lib/agency-activity";
import { importNachVerbinden } from "@/services/shopify-import-service";

// 300 s, weil nach dem Verbinden per after() der Erstimport läuft (Budget 200 s, Rest über den Cron)
export const maxDuration = 300;

async function ownedClient(clientId: string) {
  const session = await auth();
  if (!session?.user) return { error: NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 }) };
  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;
  const client = await prisma.client.findFirst({ where: { id: clientId, agencyId }, select: { id: true } });
  if (!client) return { error: NextResponse.json({ error: "Kunde nicht gefunden" }, { status: 404 }) };
  return { agencyId, clientId };
}

/** GET /api/clients/[id]/shopify — Verbindungsstatus (nie der Token). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const own = await ownedClient(id);
  if ("error" in own) return own.error;

  const conn = await prisma.shopifyConnection.findUnique({
    where: { clientId: id },
    select: { status: true, shopDomain: true, shopName: true, scopes: true, lastSyncAt: true, lastError: true, connectedAt: true, installVia: true, webhooksAt: true, uninstalledAt: true },
  });
  const scopes = (conn?.scopes as string[] | null) || [];
  return NextResponse.json({
    connected: !!conn && conn.status === "active",
    connection: conn,
    scopesPflicht: SHOPIFY_SCOPES_PFLICHT,
    scopesEmpfohlen: SHOPIFY_SCOPES_EMPFOHLEN,
    scopesFehlend: conn ? SHOPIFY_SCOPES_EMPFOHLEN.filter((s) => !scopes.includes(s)) : [],
    /** Zovany-Shopify-App (OAuth) konfiguriert: Installation per Klick möglich */
    appKonfiguriert: shopifyAppKonfiguriert(),
    appScopes: shopifyAppScopes(),
  });
}

/** POST /api/clients/[id]/shopify — Body: { shopDomain, accessToken }. Prüft live und speichert verschlüsselt. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const own = await ownedClient(id);
  if ("error" in own) return own.error;

  let body: { shopDomain?: string; accessToken?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Ungültiger Body" }, { status: 400 });
  }
  if (!body.shopDomain || !body.accessToken) return NextResponse.json({ error: "Shop-Domain und Token fehlen" }, { status: 400 });

  const result = await connectShopify({ clientId: id, agencyId: own.agencyId, shopDomain: body.shopDomain, accessToken: body.accessToken });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  void logAgencyActivity({ agencyId: own.agencyId, clientId: id, type: "SHOPIFY_CONNECT", surface: "tagesreport_token", metadata: { shop: result.shop, via: "token" } });
  after(() => importNachVerbinden(id));
  return NextResponse.json({ ok: true, shop: result.shop, scopes: result.scopes, fehlend: result.fehlend });
}

/** DELETE /api/clients/[id]/shopify — Verbindung trennen (Token wird gelöscht, Reports bleiben). */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const own = await ownedClient(id);
  if ("error" in own) return own.error;
  await prisma.shopifyConnection.deleteMany({ where: { clientId: id } });
  void logAgencyActivity({ agencyId: own.agencyId, clientId: id, type: "SHOPIFY_DISCONNECT", surface: "tagesreport", metadata: { via: "agentur" } });
  return NextResponse.json({ ok: true });
}
