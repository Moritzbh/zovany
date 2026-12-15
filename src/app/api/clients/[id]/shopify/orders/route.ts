import { NextResponse } from "next/server";
import { brandZugriff } from "@/lib/brand-zugriff";
import { prisma } from "@/lib/prisma";
import { getShopifyCredentials } from "@/lib/shopify-credentials";
import { createShopifyClient } from "@/lib/shopify-api";
import { gesternBerlin, heuteBerlin, istGueltigerTag } from "@/services/tagesreport-service";
import { logAgencyActivity } from "@/lib/agency-activity";

export const maxDuration = 60;

/**
 * GET /api/clients/[id]/shopify/orders?date=JJJJ-MM-TT
 * Shopify-Seite eines Tages ohne Venon: Bestellungen, Erstattungen, Storno, Versand, Journey-Kanal.
 * Für Kunden, die nur Shopify verbunden haben (z. B. Prüfer, neue Kunden vor der Venon-Anbindung).
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: clientId } = await params;
  // Nur Lesen: auch für Gäste mit Brand-Freigabe (lib/brand-zugriff); protokolliert wird bei der Agentur der Brand
  const z = await brandZugriff(clientId, { methode: "GET" });
  if (z.error) return z.error;
  const agencyId = z.agencyId;
  const userId = z.user.id;

  const creds = await getShopifyCredentials(clientId);
  if (!creds) return NextResponse.json({ error: "Shopify ist nicht verbunden", code: "SHOPIFY_MISSING" }, { status: 409 });

  const dateParam = new URL(req.url).searchParams.get("date");
  const day = dateParam === "heute" ? heuteBerlin() : istGueltigerTag(dateParam) ? dateParam : gesternBerlin();
  if (day > heuteBerlin()) return NextResponse.json({ error: "Datum liegt in der Zukunft" }, { status: 400 });

  try {
    const sc = createShopifyClient(creds.shopDomain, creds.accessToken);
    const orders = await sc.ordersForDay(day);
    void logAgencyActivity({
      agencyId, clientId, userId, type: "SHOPIFY_DATA_ACCESS", surface: "tagesreport_shopify_tag",
      metadata: { shop: creds.shopDomain, tag: day, bestellungen: orders.length, felder: "orders,refunds,fulfillments,customer_journey" },
    });
    const sessions = creds.scopes.includes("read_reports") ? await sc.sessionsForDay(day) : { data: null, error: "Scope read_reports fehlt" };
    const kanaele: Record<string, number> = {};
    for (const o of orders) kanaele[o.kanalJourney] = (kanaele[o.kanalJourney] ?? 0) + 1;
    await prisma.shopifyConnection.update({ where: { clientId }, data: { lastSyncAt: new Date(), lastError: null } }).catch(() => {});
    return NextResponse.json({
      tag: day,
      shop: creds.shopDomain,
      bestellungen: orders.length,
      bestellwert: orders.reduce((a, o) => a + o.brutto, 0),
      erstattet: orders.reduce((a, o) => a + o.erstattet, 0),
      storniert: orders.filter((o) => o.storniertAm).length,
      stornoVorVersand: orders.filter((o) => o.stornoVorVersand).length,
      neukunden: orders.filter((o) => o.neukunde === true).length,
      kanaele,
      sitzungen: sessions.data,
      sitzungenFehler: sessions.error,
      liste: orders.map((o) => ({
        nr: o.nr, zeit: o.createdAt, brutto: o.brutto, erstattet: o.erstattet, storniertAm: o.storniertAm, stornoVorVersand: o.stornoVorVersand,
        versandstatus: o.versandstatus, finanzstatus: o.finanzstatus, neukunde: o.neukunde, kanalJourney: o.kanalJourney,
        utm: o.journey?.letzter ? { source: o.journey.letzter.utmSource, campaign: o.journey.letzter.utmCampaign, content: o.journey.letzter.utmContent, landing: o.journey.letzter.landing } : null,
        artikel: o.artikel.map((a) => `${a.menge}× ${a.titel}${a.variante ? ` (${a.variante})` : ""}`).join(", "),
      })),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unbekannter Fehler";
    await prisma.shopifyConnection.update({ where: { clientId }, data: { lastError: message.slice(0, 500) } }).catch(() => {});
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
