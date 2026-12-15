import { NextResponse, after } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { istShopDomain } from "@/lib/shopify-oauth";
import { logAgencyActivity } from "@/lib/agency-activity";
import { importNachVerbinden } from "@/services/shopify-import-service";
import { alsShopifyMarkieren } from "@/lib/shopify-abrechnung";

// 300 s, weil nach der Antwort per after() der Erstimport läuft (Budget 200 s, Rest über den Cron)
export const maxDuration = 300;

/**
 * GET  /api/shopify/claim?shop=  → offene Installation und Kunden der Agentur (für die Zuordnungsseite)
 * POST /api/shopify/claim { shop, clientId } → offene Installation einem Kunden der Agentur zuordnen:
 *      wird zur ShopifyConnection (installVia oauth), Webhook-Ereignisse des Shops bekommen den Kunden.
 */
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;
  const shop = (new URL(req.url).searchParams.get("shop") || "").toLowerCase();
  if (!istShopDomain(shop)) return NextResponse.json({ error: "shop ungültig" }, { status: 400 });

  const pending = await prisma.shopifyPendingInstall.findUnique({ where: { shopDomain: shop }, select: { shopName: true, scopes: true, createdAt: true } });
  // Wer über eine Installation aus dem App Store kommt, zahlt über Shopify (App-Store-Regel 1.2.1)
  if (pending) await alsShopifyMarkieren(agencyId);
  const clients = await prisma.client.findMany({
    where: { agencyId },
    select: { id: true, name: true, shopifyConnection: { select: { shopDomain: true, status: true } } },
    orderBy: { name: "asc" },
  });
  return NextResponse.json({ shop, pending, clients });
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  const { agencyId, id: userId } = session.user as unknown as { agencyId: string; id: string };

  let body: { shop?: string; clientId?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Ungültiger Body" }, { status: 400 });
  }
  const shop = (body.shop || "").toLowerCase();
  const clientId = body.clientId || "";
  if (!istShopDomain(shop) || !clientId) return NextResponse.json({ error: "shop und clientId fehlen" }, { status: 400 });

  const client = await prisma.client.findFirst({ where: { id: clientId, agencyId }, select: { id: true } });
  if (!client) return NextResponse.json({ error: "Kunde nicht gefunden" }, { status: 404 });
  const pending = await prisma.shopifyPendingInstall.findUnique({ where: { shopDomain: shop } });
  if (!pending) return NextResponse.json({ error: "Für diesen Shop liegt keine offene Installation vor. Bitte die App im Shopify-Admin (Apps → Zovany) erneut öffnen." }, { status: 404 });

  await alsShopifyMarkieren(agencyId);
  await prisma.shopifyConnection.upsert({
    where: { clientId },
    create: {
      clientId, agencyId, shopDomain: shop, shopName: pending.shopName, accessToken: pending.accessToken,
      refreshToken: pending.refreshToken, accessTokenExpiresAt: pending.accessTokenExpiresAt, refreshTokenExpiresAt: pending.refreshTokenExpiresAt,
      scopes: pending.scopes ?? undefined, status: "active", installVia: "oauth", webhooksAt: new Date(), lastError: null,
    },
    update: {
      shopDomain: shop, shopName: pending.shopName, accessToken: pending.accessToken, scopes: pending.scopes ?? undefined,
      refreshToken: pending.refreshToken, accessTokenExpiresAt: pending.accessTokenExpiresAt, refreshTokenExpiresAt: pending.refreshTokenExpiresAt,
      status: "active", installVia: "oauth", webhooksAt: new Date(), lastError: null, uninstalledAt: null, connectedAt: new Date(),
    },
  });
  await prisma.shopifyPendingInstall.delete({ where: { id: pending.id } }).catch(() => {});
  await prisma.shopifyWebhookEvent.updateMany({ where: { shopDomain: shop, clientId: null }, data: { clientId } }).catch(() => {});
  void logAgencyActivity({ agencyId, clientId, userId, type: "SHOPIFY_CONNECT", surface: "shopify_zuordnen", metadata: { shop, via: "oauth" } });
  after(() => importNachVerbinden(clientId));
  return NextResponse.json({ ok: true, clientId });
}
