import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { buildInstallUrl, generateShopifyState, istShopDomain, normalisiereShop, shopifyAppKonfiguriert } from "@/lib/shopify-oauth";

/**
 * GET /api/shopify/install?client=<clientId>&shop=<x.myshopify.com>
 *   Aus Zovany heraus: eingeloggter Agenturnutzer, Kunde seiner Agentur. State trägt den Kunden.
 * GET /api/shopify/install?shop=<x.myshopify.com>&quelle=shopify
 *   Aus dem App Store oder Shop-Admin heraus (App-URL): kein Login nötig, State ohne Kunde. Der Shop wird nach
 *   dem Callback als offene Installation abgelegt und nach dem Login einem Kunden zugeordnet.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const shop = normalisiereShop(url.searchParams.get("shop") || "");
  const clientId = url.searchParams.get("client") || "";
  const vonShopify = url.searchParams.get("quelle") === "shopify";

  if (!shopifyAppKonfiguriert(shop)) {
    return NextResponse.json({ error: "Zovany-Shopify-App nicht konfiguriert: SHOPIFY_API_KEY und SHOPIFY_API_SECRET in Vercel setzen." }, { status: 500 });
  }
  if (!istShopDomain(shop)) return NextResponse.json({ error: "shop muss eine myshopify.com-Domain sein" }, { status: 400 });

  if (vonShopify && !clientId) {
    const state = await generateShopifyState({ clientId: null, agencyId: null, userId: null, shopDomain: shop });
    return NextResponse.redirect(buildInstallUrl(shop, state));
  }

  const session = await auth();
  if (!session?.user) return NextResponse.redirect(new URL(`/login?callbackUrl=${encodeURIComponent(url.pathname + url.search)}`, req.url));
  const user = session.user as unknown as { id: string; agencyId: string };
  if (!clientId) return NextResponse.json({ error: "client fehlt" }, { status: 400 });

  const client = await prisma.client.findFirst({ where: { id: clientId, agencyId: user.agencyId }, select: { id: true } });
  if (!client) return NextResponse.json({ error: "Kunde nicht gefunden" }, { status: 404 });

  const state = await generateShopifyState({ clientId, agencyId: user.agencyId, userId: user.id, shopDomain: shop });
  return NextResponse.redirect(buildInstallUrl(shop, state));
}
