import { NextResponse, after } from "next/server";
import { prisma } from "@/lib/prisma";
import { encryptToken } from "@/lib/token-encryption";
import { createShopifyClient } from "@/lib/shopify-api";
import { appBaseUrl, consumeShopifyState, exchangeCodeForToken, istShopDomain, registerWebhooks, verifyOAuthHmac } from "@/lib/shopify-oauth";
import { logAgencyActivity } from "@/lib/agency-activity";
import { importNachVerbinden } from "@/services/shopify-import-service";

// 300 s, weil nach der Antwort per after() der Erstimport läuft (Budget 200 s, Rest über den Cron)
export const maxDuration = 300;

/** Zurück in die Einstellungen der Brand; mit Kunde über /api/aktive-brand, das sie vorher zur aktiven Brand macht. */
function zurueck(clientId: string | null, status: "ok" | string, detail?: string): NextResponse {
  const q = new URLSearchParams();
  q.set("shopify", status);
  if (detail) q.set("detail", detail.slice(0, 200));
  const ziel = `/brand?${q}`;
  if (!clientId) return NextResponse.redirect(`${appBaseUrl()}${ziel}`);
  const weiter = new URLSearchParams({ brand: clientId, weiter: ziel });
  return NextResponse.redirect(`${appBaseUrl()}/api/aktive-brand?${weiter}`);
}

/**
 * GET /api/shopify/callback?code=&hmac=&shop=&state=&timestamp=
 * Rückweg der Installation: HMAC und State prüfen, Code gegen Token tauschen, Webhooks registrieren.
 * - State mit Kunde (aus Zovany gestartet): Verbindung speichern, zurück in die Einstellungen der Brand (/brand).
 * - State ohne Kunde (aus App Store oder Admin gestartet): offene Installation speichern, weiter zur Zuordnung.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const sp = url.searchParams;
  const shop = sp.get("shop") || "";
  const code = sp.get("code") || "";
  const state = sp.get("state") || "";

  if (!verifyOAuthHmac(sp)) return zurueck(null, "fehler", "HMAC ungültig");
  if (!istShopDomain(shop) || !code || !state) return zurueck(null, "fehler", "Parameter fehlen");

  let st: { clientId: string | null; agencyId: string | null; userId: string | null; shopDomain: string };
  try {
    st = await consumeShopifyState(state);
  } catch (err) {
    return zurueck(null, "fehler", err instanceof Error ? err.message : "State ungültig");
  }
  if (st.shopDomain !== shop) return zurueck(st.clientId, "fehler", "Shop passt nicht zum Installationsversuch");

  try {
    const t = await exchangeCodeForToken(shop, code);
    const { accessToken, scope } = t;
    const tokenFelder = {
      refreshToken: t.refreshToken ? encryptToken(t.refreshToken) : null,
      accessTokenExpiresAt: t.accessTokenExpiresAt,
      refreshTokenExpiresAt: t.refreshTokenExpiresAt,
    };
    // Token zuerst sichern, alles Weitere ist Beiwerk: Shop-Name, Scopes, Webhooks dürfen scheitern
    let scopes = scope;
    const info = { name: null as string | null };
    const hinweise: string[] = [];
    try {
      const client = createShopifyClient(shop, accessToken);
      const sh = await client.shop();
      info.name = sh.name;
      if (!scopes.length) scopes = await client.scopes();
    } catch (err) {
      hinweise.push(`Shop-Info: ${err instanceof Error ? err.message : String(err)}`);
    }
    let wh: { angelegt: string[]; vorhanden: string[]; fehler: string[] } = { angelegt: [], vorhanden: [], fehler: [] };
    try {
      wh = await registerWebhooks(shop, accessToken);
    } catch (err) {
      wh.fehler.push(err instanceof Error ? err.message : String(err));
    }
    if (wh.fehler.length) hinweise.push(`Webhooks: ${wh.fehler.join(" | ")}`);
    const whFehler = hinweise.length ? hinweise.join(" · ").slice(0, 500) : null;
    console.log("[Shopify OAuth] verbunden", shop, { scopes, webhooks: wh.angelegt.length + wh.vorhanden.length, hinweise });

    if (!st.clientId || !st.agencyId) {
      // Aus dem App Store oder Admin: Token liegt bereit, bis eine Agentur den Shop einem Kunden zuordnet
      await prisma.shopifyPendingInstall.upsert({
        where: { shopDomain: shop },
        create: { shopDomain: shop, shopName: info.name, accessToken: encryptToken(accessToken), scopes, ...tokenFelder },
        update: { shopName: info.name, accessToken: encryptToken(accessToken), scopes, claimedAt: null, claimedClientId: null, ...tokenFelder },
      });
      // Shop war schon einmal verbunden (z. B. nach Deinstallation): bestehende Verbindung direkt wieder aktivieren
      const alt = await prisma.shopifyConnection.findFirst({ where: { shopDomain: shop } });
      if (alt) {
        await prisma.shopifyConnection.update({
          where: { clientId: alt.clientId },
          data: { shopName: info.name, accessToken: encryptToken(accessToken), scopes, status: "active", installVia: "oauth", lastError: whFehler, uninstalledAt: null, connectedAt: new Date(), webhooksAt: new Date(), ...tokenFelder },
        });
        await prisma.shopifyPendingInstall.deleteMany({ where: { shopDomain: shop } });
        after(() => importNachVerbinden(alt.clientId));
        return zurueck(alt.clientId, "ok", whFehler ? "mit Hinweisen" : undefined);
      }
      return NextResponse.redirect(`${appBaseUrl()}/shopify/zuordnen?shop=${encodeURIComponent(shop)}`);
    }

    await prisma.shopifyConnection.upsert({
      where: { clientId: st.clientId },
      create: {
        clientId: st.clientId, agencyId: st.agencyId, shopDomain: shop, shopName: info.name,
        accessToken: encryptToken(accessToken), scopes, status: "active", installVia: "oauth", lastError: whFehler, webhooksAt: new Date(), ...tokenFelder,
      },
      update: {
        shopDomain: shop, shopName: info.name, accessToken: encryptToken(accessToken), scopes,
        status: "active", installVia: "oauth", lastError: whFehler, uninstalledAt: null, connectedAt: new Date(), webhooksAt: new Date(), ...tokenFelder,
      },
    });
    void logAgencyActivity({ agencyId: st.agencyId, clientId: st.clientId, userId: st.userId, type: "SHOPIFY_CONNECT", surface: "shopify_oauth", metadata: { shop, via: "oauth" } });
    const clientId = st.clientId;
    after(() => importNachVerbinden(clientId));
    return zurueck(st.clientId, "ok", whFehler ? "mit Hinweisen" : undefined);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("[Shopify OAuth] callback failed", shop, msg);
    return zurueck(st.clientId, "fehler", msg);
  }
}
