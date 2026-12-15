/**
 * TAGESREPORT — Meta Ads gegen Shopify, je Kunde und Tag.
 *
 * Quellen:
 *  Meta Marketing API   Spend, Impressionen, Link-Klicks, Funnel-Events und Metas Selbstauskunft
 *                       zu Käufen (7-Day-Click). Robust: Spend und Klicks. Nicht robust: Käufe, ROAS.
 *  Venon                Alle Shopify-Bestellungen des Tages mit COGS je Position, und je Bestellung die
 *                       Zuordnung zum letzten bezahlten Klick (7-Tage-Fenster). Damit: was EXPLIZIT über
 *                       Meta kam, nicht blended.
 *  Kostenmodell         Versand, Verpackung, Zahlungsgebühr je Bestellung aus den Settings des Kunden,
 *                       weil Venon diese je Bestellung mit 0 führt. Ergibt einen konservativen DB1.
 *  UTM der Bestellung   Notiz-Attribute der Shopify-Bestellung (Shopify direkt oder Klaviyo): vierter Beleg
 *                       für Meta, wenn weder Venon noch Meta noch Shopifys Journey den Kauf zuordnen.
 *
 * Das Ergebnis liegt in DailyReport (reportType META_SHOPIFY, keyMetrics = Tagesreport).
 * Gleiche Rechenregeln wie das ursprüngliche Python-Skript.
 */

import { prisma } from "@/lib/prisma";
import { getMetaCredentials } from "@/lib/meta-credentials";
import { getVenonCredentials, VenonCredentialError } from "@/lib/venon-credentials";
import { getShopifyCredentials } from "@/lib/shopify-credentials";
import { getKlaviyoCredentials } from "@/lib/klaviyo-credentials";
import { createKlaviyoClient, KlaviyoApiError } from "@/lib/klaviyo-api";
import type { BestellUtm } from "@/lib/bestell-utm";
import {
  attributedImTag,
  bestellUniversum,
  fensterFehlt,
  n,
  ohneTestbestellungen,
  shopifyIdNumerisch,
  venonOrdersImTag,
  type MetaInsightRow,
} from "@/services/tagesreport-belegung";
import { logAgencyActivity } from "@/lib/agency-activity";
import { zaehleTag } from "@/services/tagesreport-zaehlung";
export { betriebskosten, db1AusDetail, zaehleTag, type ZaehlEingabe, type ZaehlKontext } from "@/services/tagesreport-zaehlung";
import { createShopifyClient, type ShopifyOrder, type ShopifySessions } from "@/lib/shopify-api";
import { shopifyAlsQuelle } from "@/lib/shopify-als-quelle";
import { amazonHalo, loadAmazonTage, syncAmazonTage } from "@/services/amazon-halo-service";
import {
  createVenonClient,
  type VenonAttributedOrder,
  type VenonChannel,
  type VenonOrder,
  type VenonOrderDetail,
} from "@/lib/venon-api";
import { ampelGewinn, type Tagesreport, type TagesreportSettings, type TagesreportVerlaufZeile } from "@/types/tagesreport";
import { metaLesen, metaLesenAlle } from "@/lib/meta-lesen";

export const REPORT_TYPE = "META_SHOPIFY";
const META_API_BASE = "https://graph.facebook.com/v25.0";
const VENON_MODEL = "last_paid_click" as const;
const VENON_WINDOW = "7_day" as const;

// Einstellungen je Kunde (seit Stufe 2 in einem eigenen reinen Modul, hier re-exportiert für bestehende Importe)
export { DEFAULT_SETTINGS, mergeSettings, sanitizeSettings, SettingsFehler } from "@/services/tagesreport-settings";
import { mergeSettings } from "@/services/tagesreport-settings";

// ── Datum ────────────────────────────────────────────────────────────────────

export { heuteIn, tagVerschieben } from "@/lib/zeitzone";
import { heuteIn, tagVerschieben, zeitzoneGueltig } from "@/lib/zeitzone";

/**
 * Heute in Europe/Berlin als JJJJ-MM-TT. Nur noch für Oberflächen, die ohne Kunde auskommen müssen; der Tagesreport
 * selbst rechnet seit Stufe 2 in der Zone des Shops (`bestimmeKontext`, `heuteIn`).
 */
export function heuteBerlin(): string {
  return heuteIn("Europe/Berlin");
}

export function gesternBerlin(): string {
  return tagVerschieben(heuteBerlin(), -1);
}

export function istGueltigerTag(s: string | null | undefined): s is string {
  return !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
}

function tagAlsDate(tag: string): Date {
  return new Date(`${tag}T00:00:00.000Z`);
}

const div = (a: number, b: number): number | null => (b ? a / b : null);

// ── Meta ziehen ──────────────────────────────────────────────────────────────

async function metaInsights(accessToken: string, adAccountId: string, day: string): Promise<MetaInsightRow[]> {
  const act = adAccountId.startsWith("act_") ? adAccountId : `act_${adAccountId}`;
  const params = new URLSearchParams({
    level: "ad",
    time_range: JSON.stringify({ since: day, until: day }),
    // Spalten wie im gespeicherten Ads-Manager-Setup „IRON Column Setup":
    // Geld, Funnel je Schritt, dazu Reichweite, Frequenz und die Video-Kennzahlen.
    // Hook Rate kommt aus `actions` (Aktion `video_view`, 3-Sekunden-Views), Hold Rate aus den ThruPlays.
    // `video_play_actions` wird bewusst nicht mehr gezogen: gestartete Wiedergaben, für die Hook Rate wertlos.
    fields: [
      "campaign_id", "campaign_name", "adset_id", "adset_name", "ad_id", "ad_name",
      "spend", "impressions", "reach", "frequency", "clicks", "inline_link_clicks",
      "outbound_clicks", "actions", "action_values",
      "video_thruplay_watched_actions",
      "video_p25_watched_actions", "video_p50_watched_actions",
      "video_p75_watched_actions", "video_p95_watched_actions",
    ].join(","),
    // Beide Fenster anfordern. 7-Day-Click ist die Kampagneneinstellung und zählt,
    // 1-Day-View wird getrennt ausgewiesen: dort stecken die Käufe, die Meta zwar sieht,
    // aber keinem Klick zuordnen kann.
    action_attribution_windows: JSON.stringify(["7d_click", "1d_view"]),
    limit: "500",
  });
  // Gemeinsamer Lesezugriff: Token im Header, Backoff auf Metas Limits (der Cron darf länger warten als eine Ansicht)
  const rows = await metaLesenAlle<MetaInsightRow>(`${META_API_BASE}/${act}/insights?${params}`, accessToken, 100, { maxWarteMs: 60_000 });
  return rows;
}

/** Zeitzone und Währung des Werbekontos. Fehler sind kein Abbruchgrund, dann gelten die Standardwerte. */
async function metaKonto(accessToken: string, adAccountId: string): Promise<{ zeitzone: string | null; waehrung: string | null }> {
  const act = adAccountId.startsWith("act_") ? adAccountId : `act_${adAccountId}`;
  try {
    const d = (await metaLesen(`${META_API_BASE}/${act}?fields=timezone_name,currency`, accessToken)) as { timezone_name?: string; currency?: string };
    let zeitzone: string | null = d.timezone_name || null;
    if (zeitzone) {
      try {
        new Intl.DateTimeFormat("en-CA", { timeZone: zeitzone });
      } catch {
        zeitzone = null;
      }
    }
    return { zeitzone, waehrung: d.currency || null };
  } catch {
    return { zeitzone: null, waehrung: null };
  }
}

// ── Parallel mit Limit ───────────────────────────────────────────────────────

/** Pause vor der zweiten Runde eines Venon-Detailaufrufs nach erschöpften Client-Wiederholungen */
const DETAIL_WIEDERHOLUNG_MS = 20_000;

/** Einmal wiederholen nach `warteMs`, dann den Fehler weitergeben. */
async function mitWiederholung<T>(fn: () => Promise<T>, warteMs: number): Promise<T> {
  try {
    return await fn();
  } catch {
    await new Promise((r) => setTimeout(r, warteMs));
    return fn();
  }
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  const worker = async () => {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await fn(items[idx]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

// ── Kontext je Kunde: Einstellungen, Zeitzone, Währung ───────────────────────

export interface KundenKontext {
  settings: TagesreportSettings;
  /** Zone des Shops, in der Tagesgrenzen und alle Zeiten des Reports liegen */
  zeitzone: string;
  zeitzoneQuelle: "settings" | "shopify" | "meta" | "rueckfall";
  waehrungShop: string | null;
  waehrungKonto: string | null;
  warnungen: string[];
}

interface KontextQuellen {
  venonSettings: Partial<TagesreportSettings> | null;
  shopifyCreds: { shopDomain: string; accessToken: string; settings: Partial<TagesreportSettings> } | null;
  metaCreds: { accessToken: string; adAccountId: string } | null;
}

/**
 * Zeitzone und Währung einmal je Kunde bestimmen (Stufe 2, Audit P1-4, P1-5, P2-5): zuerst die Einstellungen des
 * Kunden, sonst der Shopify-Shop (gespeicherte Verbindung, sonst `shop.ianaTimezone` live), sonst das Meta-Werbekonto.
 * Nichts davon ist mehr fest Europe/Berlin; der Rückfall darauf ist eine Warnung im Report.
 */
export async function bestimmeKontext(clientId: string, q: KontextQuellen): Promise<KundenKontext> {
  const warnungen: string[] = [];
  const settings = mergeSettings(q.venonSettings ?? q.shopifyCreds?.settings ?? {});
  const shopConn = await prisma.shopifyConnection.findUnique({ where: { clientId }, select: { timezone: true, currency: true, status: true } }).catch(() => null);
  let zeitzone: string | null = zeitzoneGueltig(settings.zeitzone) ? (settings.zeitzone as string) : null;
  let zeitzoneQuelle: KundenKontext["zeitzoneQuelle"] = zeitzone ? "settings" : "rueckfall";
  let waehrungShop: string | null = settings.waehrung || null;
  if (shopConn?.status === "active") {
    if (!zeitzone && zeitzoneGueltig(shopConn.timezone)) {
      zeitzone = shopConn.timezone as string;
      zeitzoneQuelle = "shopify";
    }
    if (!waehrungShop && shopConn.currency) waehrungShop = shopConn.currency;
  }
  if ((!zeitzone || !waehrungShop) && q.shopifyCreds) {
    try {
      const shop = await createShopifyClient(q.shopifyCreds.shopDomain, q.shopifyCreds.accessToken).shop();
      if (!zeitzone && zeitzoneGueltig(shop.timezone)) {
        zeitzone = shop.timezone;
        zeitzoneQuelle = "shopify";
      }
      if (!waehrungShop && shop.currency) waehrungShop = shop.currency;
    } catch (err) {
      warnungen.push(`Shopify-Shopdaten (Zeitzone, Währung) nicht gelesen: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  let waehrungKonto: string | null = null;
  if (q.metaCreds) {
    const konto = await metaKonto(q.metaCreds.accessToken, q.metaCreds.adAccountId);
    waehrungKonto = konto.waehrung;
    if (!zeitzone && konto.zeitzone) {
      zeitzone = konto.zeitzone;
      zeitzoneQuelle = "meta";
    }
  }
  if (!zeitzone) {
    zeitzone = "Europe/Berlin";
    zeitzoneQuelle = "rueckfall";
    warnungen.push("Zeitzone des Shops unbekannt (weder Einstellungen noch Shopify noch Werbekonto): Tagesgrenzen in Europe/Berlin.");
  }
  if (!waehrungShop && waehrungKonto) waehrungShop = waehrungKonto;
  return {
    settings: { ...settings, zeitzone, waehrung: waehrungShop ?? settings.waehrung },
    zeitzone, zeitzoneQuelle, waehrungShop, waehrungKonto, warnungen,
  };
}

/** Kontext aus den gespeicherten Verbindungen des Kunden laden (Cron, Cache-Entscheid). */
export async function kontextFuerKunde(clientId: string): Promise<KundenKontext> {
  const [venonCreds, shopifyCreds, metaCreds] = await Promise.all([getVenonCredentials(clientId), getShopifyCredentials(clientId), getMetaCredentials(clientId)]);
  return bestimmeKontext(clientId, { venonSettings: venonCreds?.settings ?? null, shopifyCreds, metaCreds });
}

/** Zeitzone des Kunden, für „heute“ und „gestern“ in Cron und Cache. */
export async function zeitzoneFuerKunde(clientId: string): Promise<string> {
  try {
    return (await kontextFuerKunde(clientId)).zeitzone;
  } catch {
    return "Europe/Berlin";
  }
}

// ── Einen Tag bauen ──────────────────────────────────────────────────────────

export interface BuildResult {
  report: Tagesreport;
  warnings: string[];
}

export async function buildTagesreport(clientId: string, day: string, kontextVorab?: KundenKontext): Promise<BuildResult> {
  const warnings: string[] = [];
  // Quelle für Bestellungen und Kosten: Venon, sonst Shopify direkt (seit 19.09.2026, Kunden ohne Venon)
  const venonCreds = await getVenonCredentials(clientId);
  const shopifyCreds = await getShopifyCredentials(clientId);
  if (!venonCreds && !shopifyCreds) {
    throw new VenonCredentialError("Weder Venon noch Shopify ist für diesen Kunden verbunden. Im Tagesreport eine der beiden Quellen verbinden.");
  }
  const ohneVenon = !venonCreds;
  const venon = venonCreds ? createVenonClient(venonCreds.apiKey) : null;
  const metaCreds = await getMetaCredentials(clientId);
  if (!metaCreds) warnings.push("Meta ist nicht verbunden: Spend und Klicks fehlen, nur Shopify-Seite.");
  // Zeitzone und Währung je Kunde (Stufe 2): Einstellungen, sonst Shopify-Shop, sonst Werbekonto. Alle Tagesgrenzen
  // und Zeiten des Reports liegen in dieser Zone, auch mit Venon.
  const kontext = kontextVorab ?? (await bestimmeKontext(clientId, { venonSettings: venonCreds?.settings ?? null, shopifyCreds, metaCreds }));
  warnings.push(...kontext.warnungen);
  const { settings, zeitzone } = kontext;
  const metaRows = metaCreds ? await metaInsights(metaCreds.accessToken, metaCreds.adAccountId, day) : ([] as MetaInsightRow[]);
  const ohneFenster = fensterFehlt(metaRows);
  if (ohneFenster.length > 0) warnings.push(`Meta liefert Handlungen ohne Fenster 7d_click, sie zählen 0: ${ohneFenster.slice(0, 5).join(", ")}${ohneFenster.length > 5 ? " …" : ""}.`);

  // Shopify direkt (seit 12.09.2026): Bestellungen mit Journey, Storno und Versand, wenn der Kunde verbunden ist.
  // Shopify ist die Wahrheit über Käufe; Venon bleibt für COGS und das Attributionsmodell. Ohne Venon ist Shopify
  // die einzige Quelle, ein Lesefehler bricht den Report dann ab statt nur zu warnen.
  let shopifyOrders: ShopifyOrder[] | null = null;
  const testNrs = new Set<string>();
  const testIds = new Set<string>();
  let shopifySessions: { data: ShopifySessions | null; error: string | null } = { data: null, error: null };
  if (shopifyCreds) {
    try {
      const sc = createShopifyClient(shopifyCreds.shopDomain, shopifyCreds.accessToken);
      const mitEk = ohneVenon && shopifyCreds.scopes.includes("read_products") && shopifyCreds.scopes.includes("read_inventory");
      // Mit Testflag ziehen: Testbestellungen zählen nicht, aber der Venon-Pfad braucht ihre Nummern, um sie auszuschließen
      const alleShopify = await sc.ordersForDay(day, { zeitzone, mitEk, mitTest: true });
      for (const o of alleShopify) if (o.test) {
        testNrs.add(o.nr);
        testIds.add(shopifyIdNumerisch(o.id));
      }
      shopifyOrders = alleShopify.filter((o) => !o.test);
      // Zugriffsprotokoll: jeder Lesezugriff auf Bestell- und Kundendaten aus Shopify, je Kunde und Tag
      void logAgencyActivity({
        agencyId: shopifyCreds.agencyId, clientId, type: "SHOPIFY_DATA_ACCESS", surface: "tagesreport_build",
        metadata: { shop: shopifyCreds.shopDomain, tag: day, bestellungen: shopifyOrders.length, felder: "orders,refunds,fulfillments,customer_journey,custom_attributes" },
      });
      shopifySessions = shopifyCreds.scopes.includes("read_reports")
        ? await sc.sessionsForDay(day)
        : { data: null, error: "Scope read_reports fehlt" };
      await prisma.shopifyConnection.update({ where: { clientId }, data: { lastSyncAt: new Date(), lastError: null } }).catch(() => {});
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      await prisma.shopifyConnection.update({ where: { clientId }, data: { lastError: msg.slice(0, 500) } }).catch(() => {});
      if (ohneVenon) throw new Error(`Shopify nicht gelesen: ${msg}`);
      warnings.push(`Shopify nicht gelesen: ${msg}`);
    }
  }

  const spendMeta = metaRows.reduce((a, r) => a + n(r.spend), 0);
  const ausShopify = ohneVenon ? shopifyAlsQuelle(shopifyOrders ?? [], { zeitzone, wareneinsatzSatz: settings.wareneinsatzSatz ?? 0, spend: spendMeta }) : null;
  if (ausShopify) {
    warnings.push("Ohne Venon: Bestellungen, Erstattungen und Wareneinsatz kommen direkt aus Shopify. Meta-Zuordnung über Metas Klick-Meldung, Shopify-Journey und UTM der Bestellung.");
  }

  // Venon-Tagesfenster (Stufe 2, Audit P1-4): /orders filtert nach UTC-Tagen und führt UTC-Stempel, attribution/orders
  // lokale Zeit. Beide werden für D−1 bis D+1 gezogen und hier selbst nach dem lokalen Tag gefiltert, damit eine
  // Bestellung zwischen 00:00 und 02:00 weder fehlt noch doppelt zählt. Danach führen alle Bestellungen lokale Zeit.
  const vortag = tagVerschieben(day, -1);
  const folgetag = tagVerschieben(day, 1);
  const [summary, channels, ordersVenon, metaOrdersRoh, metaOrdersLifetimeAlle, metaOrdersErstkontakt, metaProductsVenon, venonAds] = venon
    ? await Promise.all([
        venon.summary(day, day),
        venon.channels(day, day, { model: VENON_MODEL, window: VENON_WINDOW }),
        venon.orders(vortag, folgetag).then((os) => venonOrdersImTag(os, day, zeitzone)),
        venon.attributedOrders("meta-ads", vortag, folgetag, { model: VENON_MODEL, window: VENON_WINDOW }).then((os) => attributedImTag(os, day)),
        venon.attributedOrders("meta-ads", vortag, folgetag, { model: VENON_MODEL, window: "lifetime" }).then((os) => attributedImTag(os, day)),
        // Erstkontakt: beansprucht Meta die Bestellung auch beim ersten Klick? Wenn ja, lief die
        // ganze Journey über Meta. Wenn nein, kam der Erstkontakt über einen anderen Kanal.
        venon.attributedOrders("meta-ads", vortag, folgetag, { model: "first_click", window: VENON_WINDOW }).then((os) => attributedImTag(os, day)),
        venon.attributedProducts("meta-ads", day, day, { model: VENON_MODEL, window: VENON_WINDOW }),
        venon.ads("meta-ads", day, day, { model: VENON_MODEL, window: VENON_WINDOW }),
      ])
    : ([
        ausShopify!.summary, ausShopify!.channels, ausShopify!.orders,
        [] as VenonAttributedOrder[], [] as VenonAttributedOrder[], [] as VenonAttributedOrder[],
        [] as Awaited<ReturnType<NonNullable<typeof venon>["attributedProducts"]>>, ausShopify!.ads,
      ] as const);

  // Bestelluniversum (seit 03.10.2026): Shopify ∪ Venon je Bestellnummer. Shopify ist die Wahrheit über Käufe, Venon
  // hängt Stunden nach. Bestellungen, die nur Shopify kennt, laufen als vorläufige mit (Netto über die Shopify-Steuer,
  // COGS aus Shopifys Einkaufspreis oder `wareneinsatzSatz`) und spielen in Belegung, Journey- und UTM-Stufe mit.
  // Zeitstempel in der Zone des Shops wie alle Venon-Bestellungen nach dem Tagesfilter. Ohne Shopify oder ohne Venon
  // bleibt alles wie bisher.
  const universum = venon && shopifyOrders
    ? bestellUniversum(ordersVenon, shopifyOrders, { wareneinsatzSatz: settings.wareneinsatzSatz ?? 0, zeitstempelZone: zeitzone })
    : { orders: ordersVenon, details: new Map<string, VenonOrderDetail>(), vorlaeufig: [] as string[] };
  // Testbestellungen (Shopify-Flag) auch aus Venons Liste nehmen (P2-9), nur mit verbundenem Shopify bekannt
  const bereinigt = ohneTestbestellungen(universum.orders, testNrs, testIds);
  const orders = bereinigt.orders;
  if (bereinigt.entfernt.length > 0) warnings.push(`Testbestellungen laut Shopify nicht gezählt: ${bereinigt.entfernt.join(", ")}.`);
  const vorlaeufigNrs = universum.vorlaeufig;
  if (vorlaeufigNrs.length > 0) {
    warnings.push(`Venon führt ${vorlaeufigNrs.length} Bestellung(en) des Tages noch nicht (${vorlaeufigNrs.join(", ")}): sie zählen vorläufig mit Netto und Wareneinsatz aus Shopify.`);
  }

  // Bestellungen je Kanal (ohne Meta, das kommt aus der Zählung unten): Basis für AOV je Kanal ohne
  // Kleinstbestellungen. analytics/channels verteilt Bestellungen anteilig und zählt Prämien mit.
  const kanalOrders = new Map<string, VenonAttributedOrder[]>(ausShopify ? ausShopify.kanalOrders : []);
  if (venon) await mapLimit(
    (channels.channels || []).filter((c) => c.channel !== "meta-ads"),
    3,
    async (c) => {
      const os = await venon.attributedOrders(c.channel as VenonChannel, vortag, folgetag, { model: VENON_MODEL, window: VENON_WINDOW });
      kanalOrders.set(c.channel, attributedImTag(os, day));
    }
  );


  // UTM der Bestellung (seit 15.09.2026): Notiz-Attribute der Shopify-Bestellung (_ppuh_utm_* oder utm_*), aus Shopify
  // direkt oder über Klaviyos „Placed Order“. Nur die UTM-Werte, keine Kundendaten. Schlüssel ist die Bestellnummer.
  const bestellUtm = new Map<string, BestellUtm>();
  for (const so of shopifyOrders ?? []) if (so.utmBestellung) bestellUtm.set(so.nr, so.utmBestellung);
  const utmAusShopify = shopifyOrders !== null;
  let utmAusKlaviyo = false;
  let utmFehler: string | null = null;
  const klaviyoCreds = await getKlaviyoCredentials(clientId);
  if (klaviyoCreds) {
    const gelesen = { seiten: 0, ereignisse: 0 };
    let mitUtm = 0;
    let fehler: string | null = null;
    try {
      const kc = createKlaviyoClient(klaviyoCreds.apiKey);
      const metricId = klaviyoCreds.metricId || (await kc.placedOrderMetricId());
      if (!metricId) throw new KlaviyoApiError("Metrik „Placed Order“ nicht gefunden", 404);
      const ausKlaviyo = await kc.bestellUtmFuerTag(day, metricId, gelesen);
      mitUtm = ausKlaviyo.size;
      for (const [nr, utm] of ausKlaviyo) if (!bestellUtm.has(nr)) bestellUtm.set(nr, utm);
      utmAusKlaviyo = true;
      await prisma.klaviyoConnection.update({ where: { clientId }, data: { lastSyncAt: new Date(), lastError: null, metricId } }).catch(() => {});
    } catch (err) {
      // Nur eigene Meldungen mit Status und Code (KlaviyoApiError), nie Freitext aus Antworten, Netz oder Parser
      fehler = err instanceof KlaviyoApiError ? err.message.slice(0, 200) : "Klaviyo nicht erreichbar";
      utmFehler = fehler;
      warnings.push(`Klaviyo nicht gelesen, die UTM der Bestellung fehlt als Beleg: ${fehler}`);
      await prisma.klaviyoConnection.update({ where: { clientId }, data: { lastError: fehler } }).catch(() => {});
    } finally {
      // Zugriffsprotokoll, auch bei Abbruch: gelesen wird das ganze Kauf-Ereignis, übernommen nur Nummer und UTM
      if (gelesen.seiten > 0) {
        void logAgencyActivity({
          agencyId: klaviyoCreds.agencyId, clientId, type: "KLAVIYO_DATA_ACCESS", surface: "tagesreport_build",
          metadata: {
            tag: day, metrik: "Placed Order", gelesen: "event_properties (vollständiges Kauf-Ereignis)",
            uebernommen: "Bestellnummer, utm_source, utm_medium, utm_campaign, utm_content, utm_term, utm_id",
            seiten: gelesen.seiten, ereignisse: gelesen.ereignisse, bestellungenMitUtm: mitUtm, abgebrochen: fehler !== null,
          },
        });
      }
    }
  }
  const bestellUtmQuelle: "shopify" | "klaviyo" | "shopify_klaviyo" | null =
    utmAusShopify && utmAusKlaviyo ? "shopify_klaviyo" : utmAusShopify ? "shopify" : utmAusKlaviyo ? "klaviyo" : null;

  // Bestellung → Anzeige, nur für Anzeigen mit Bestellungen
  const orderToAd = new Map<string, string>();
  const orderToAdId = new Map<string, string>();
  const adsMitOrders = venonAds.filter((a) => n(a.metrics?.attributed_orders) > 0);
  if (venon) await mapLimit(adsMitOrders, 4, async (ad) => {
    const os: VenonAttributedOrder[] = attributedImTag(
      await venon.attributedOrders("meta-ads", vortag, folgetag, { model: VENON_MODEL, window: VENON_WINDOW, adId: ad.ad_id }),
      day,
    );
    for (const o of os) {
      orderToAd.set(String(o.order_id), ad.ad_name || ad.ad_id);
      orderToAdId.set(String(o.order_id), ad.ad_id);
    }
  });

  // Kostenaufriss je Bestellung, nur für echte Bestellungen und Meta-Bestellungen.
  // Kleinstbestellungen (Prämien) nehmen CM1 aus der Liste und einen Artikel, das spart am
  // Umfragetag rund 90 Aufrufe und hält Venons IP-Limit ein.
  const metaIdSet = new Set(metaOrdersRoh.map((o) => String(o.order_id)));
  const detailOrders = orders.filter(
    (o) => !o.vorlaeufig && (n(o.total_price) >= settings.kleinstbestellungBrutto || metaIdSet.has(String(o.id)))
  );
  // Vorläufige Bestellungen bringen ihren Aufriss aus Shopify mit, Venon kennt sie noch nicht
  const details = new Map<string, VenonOrderDetail>([...(ausShopify ? ausShopify.details : []), ...universum.details]);
  // Venon 429 (P1-7): der Client wiederholt selbst dreimal (5, 15, 45 s). Schlägt auch das fehl, noch einmal nach einer
  // Pause, erst dann das Ersatzdetail ohne Positions-IDs, das den Report als unvollständig kennzeichnet (Invariante f).
  if (venon) await mapLimit(detailOrders, 3, async (o: VenonOrder) => {
    try {
      details.set(String(o.id), await mitWiederholung(() => venon.orderDetail(String(o.id)), DETAIL_WIEDERHOLUNG_MS));
    } catch (err) {
      warnings.push(`Kostenaufriss für Bestellung ${o.order_number} nicht ladbar (${err instanceof Error ? err.message : String(err)}), Ersatzdetail ohne Positionen.`);
    }
  });

  const { report, warnings: zaehlWarnungen } = zaehleTag({
    day, heute: heuteIn(zeitzone), gezogen: new Date().toISOString(), kontext,
    quelle: ohneVenon ? "shopify" : "venon",
    metaRows, summary, channels, orders, vorlaeufigNrs, testbestellungen: bereinigt.entfernt,
    metaOrdersRoh, metaOrdersLifetimeAlle, metaOrdersErstkontakt, metaProducts: metaProductsVenon, venonAds, kanalOrders,
    details, orderToAd, orderToAdId,
    shopifyOrders, shopDomain: shopifyCreds?.shopDomain ?? "", shopifySessions,
    bestellUtm, bestellUtmQuelle, utmFehler,
  });
  warnings.push(...zaehlWarnungen);

  // Amazon-Halo (seit 14.09.2026): Sellerboard-Feed je Tag neben dem Meta-Spend. Hinweis, keine Zuschreibung.
  try {
    const sync = await syncAmazonTage(clientId);
    if (sync.error && sync.error !== "nicht verbunden") warnings.push(`Amazon (Sellerboard): ${sync.error}`);
    report.amazon = sync.verbunden
      ? await amazonHalo(clientId, day, { spend: report.spend, db2Meta: report.db2Meta, metaNetto: report.metaNetto ?? 0, nMeta: report.nMeta, mwst: settings.mwst })
      : null;
  } catch (err) {
    warnings.push(`Amazon (Sellerboard) konnte nicht gelesen werden: ${err instanceof Error ? err.message : String(err)}`);
    report.amazon = null;
  }
  // Seiten-Funnel (seit 28.09.2026): was die Besucher je Anzeige auf der Seite taten, aus dem PostHog-Import des Tages.
  // Nur das Feld `seite` kommt dazu, keine bestehende Zahl ändert sich. Dynamischer Import, weil der Seiten-Funnel
  // selbst Hilfen aus diesem Modul nutzt.
  try {
    const { ergaenzeTagesreportSeite } = await import("@/services/seiten-funnel-service");
    await ergaenzeTagesreportSeite(clientId, report);
  } catch (err) {
    warnings.push(`Seiten-Funnel (PostHog) nicht gelesen: ${err instanceof Error ? err.message : String(err)}`);
  }
  return { report, warnings };
}

// ── Speichern und Laden ──────────────────────────────────────────────────────

function kurzfassung(r: Tagesreport): string {
  const eur = (x: number | null) => (x === null ? "–" : `${x.toFixed(2).replace(".", ",")} €`);
  const pct = (x: number | null | undefined) => (x === null || x === undefined ? "–" : `${(x * 100).toFixed(1).replace(".", ",")} %`);
  return [
    `Tagesreport ${r.tag}${r.intraday ? " (Intraday)" : ""}`,
    `Meta-Spend ${eur(r.spend)} · Conversions über Meta ${r.nMeta} (Meta meldet ${Math.round(r.metaPurchases)})`,
    `Media-CPA ${eur(r.cpa)} · AOV Meta-Käufer ${eur(r.aovMeta)} · DB2 Meta ${eur(r.db2Meta)} · DB2-Marge ${pct(r.db2Marge)} · ${r.ampel}`,
    ...((r.metaErstattetBetrag ?? 0) > 0
      ? [`Erstattet: ${r.nMetaErstattetVoll ?? 0} voll, ${r.nMetaTeilerstattet ?? 0} teilweise, ${eur(r.metaErstattetBetrag ?? 0)}, zählen als Conversion`]
      : []),
    `Shop: ${r.shopOrdersEcht} echte Bestellungen, ${eur(r.shopUmsatzEcht)}, DB2 Shop ${eur(r.shopDb2)}`,
  ].join("\n");
}

/**
 * Speichern. Ein Report mit `unvollstaendig` (Kostenaufriss fehlt) überschreibt keinen vollständigen Stand desselben
 * Tages; liegt noch keiner vor, wird er gespeichert, damit der Verlauf den Tag zeigt, und beim nächsten Aufruf neu gebaut.
 */
export async function saveTagesreport(clientId: string, r: Tagesreport): Promise<void> {
  const date = tagAlsDate(r.tag);
  if (r.unvollstaendig) {
    const bisher = await loadTagesreport(clientId, r.tag);
    if (bisher && !bisher.unvollstaendig) return;
  }
  await prisma.dailyReport.upsert({
    where: { clientId_date_reportType: { clientId, date, reportType: REPORT_TYPE } },
    create: {
      clientId,
      date,
      reportType: REPORT_TYPE,
      content: kurzfassung(r),
      keyMetrics: r as unknown as object,
    },
    update: {
      content: kurzfassung(r),
      keyMetrics: r as unknown as object,
      generatedAt: new Date(),
    },
  });
  await prisma.venonConnection.update({
    where: { clientId },
    data: { lastSyncAt: new Date(), lastError: null },
  }).catch(() => {});
}

export async function loadTagesreport(clientId: string, day: string): Promise<Tagesreport | null> {
  const row = await prisma.dailyReport.findUnique({
    where: { clientId_date_reportType: { clientId, date: tagAlsDate(day), reportType: REPORT_TYPE } },
    select: { keyMetrics: true },
  });
  return (row?.keyMetrics as unknown as Tagesreport | null) || null;
}

/**
 * Report holen: gespeichert, sonst live bauen. `refresh` erzwingt live.
 * Intraday-Reports (heute) werden immer live gebaut und trotzdem gespeichert, damit der Verlauf sie zeigt.
 */
export async function getOrBuildTagesreport(
  clientId: string,
  day: string,
  refresh = false
): Promise<{ report: Tagesreport; warnings: string[]; fromCache: boolean }> {
  // „Heute“ in der Zone des Shops (Stufe 2, Audit P2-5), nicht in Berlin
  const kontext = await kontextFuerKunde(clientId);
  const heute = heuteIn(kontext.zeitzone);
  if (!refresh && day < heute) {
    const cached = await loadTagesreport(clientId, day);
    // Ein unvollständiger Stand (Kostenaufriss fehlte) gilt nicht als final: neu bauen
    if (cached && !cached.unvollstaendig) return { report: cached, warnings: [], fromCache: true };
  }
  const { report, warnings } = await buildTagesreport(clientId, day, kontext);
  await saveTagesreport(clientId, report);
  return { report, warnings, fromCache: false };
}

export async function loadVerlauf(clientId: string, days = 30, bis?: string): Promise<TagesreportVerlaufZeile[]> {
  const ende = bis || heuteBerlin();
  const start = tagVerschieben(ende, -(days - 1));
  const rows = await prisma.dailyReport.findMany({
    where: {
      clientId,
      reportType: REPORT_TYPE,
      date: { gte: tagAlsDate(start), lte: tagAlsDate(ende) },
    },
    orderBy: { date: "asc" },
    select: { keyMetrics: true },
  });
  const amazon = await loadAmazonTage(clientId, start, ende);
  return rows.map((row) => {
    const r = row.keyMetrics as unknown as Tagesreport;
    // Ältere Reports ohne Netto nach Erstattung: Umsatz ÷ (1 + MwSt.), gleiche Regel wie das Python-Original.
    // Die Ampel wird für jeden Tag nach DB2-Marge neu bestimmt, auch für Reports vom alten CPA-Stand.
    const metaNetto = r.metaNetto ?? r.metaUmsatz / (1 + (r.settings?.mwst ?? 0));
    const db2Marge = metaNetto > 0 ? div(r.db2Meta, metaNetto) : null;
    return {
      tag: r.tag,
      spend: r.spend,
      nMeta: r.nMeta,
      cpa: r.cpa,
      aovMeta: r.aovMeta,
      metaUmsatz: r.metaUmsatz,
      db2Meta: r.db2Meta,
      shopOrdersEcht: r.shopOrdersEcht,
      shopUmsatzEcht: r.shopUmsatzEcht,
      shopDb2: r.shopDb2,
      metaPurchases: r.metaPurchases,
      ampel: ampelGewinn(db2Marge, r.nMeta, r.spend),
      intraday: !!r.intraday,
      metaBestellwert: r.metaBestellwert ?? r.metaUmsatz,
      metaNetto,
      db2Marge,
      amazonUmsatz: amazon.get(r.tag)?.umsatz ?? null,
    };
  });
}

/** Alle Kunden mit aktiver Venon-Verbindung für den Cron, dazu Kunden ohne Venon mit aktiver Shopify-Verbindung. */
export async function clientsMitVenon(): Promise<Array<{ id: string; name: string; agencyId: string }>> {
  const conns = await prisma.venonConnection.findMany({
    where: { status: "active" },
    include: { client: { select: { id: true, name: true, agencyId: true } } },
  });
  const mitVenon = new Set(conns.map((c) => c.clientId));
  const shops = await prisma.shopifyConnection.findMany({
    where: { status: "active" },
    include: { client: { select: { id: true, name: true, agencyId: true } } },
  });
  return [...conns.map((c) => c.client), ...shops.filter((c) => !mitVenon.has(c.clientId)).map((c) => c.client)];
}
