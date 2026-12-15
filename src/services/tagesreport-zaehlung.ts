/**
 * TAGESREPORT, ZÄHLUNG: die reine Rechnung eines Tages (Stufe 2, 03.10.2026).
 *
 * Kein Prisma, kein Netz: `zaehleTag` bekommt alles geladen als Objekt und liefert den Report. `buildTagesreport`
 * (tagesreport-service.ts) lädt und ruft hier auf, `scripts/tagesreport-nachrechnen.ts` ebenso mit Rohdaten aus
 * Dateien; beide liefern zu denselben Eingaben dieselben Zahlen. Gleiche Rechenregeln wie das ursprüngliche
 * Python-Skript.
 */

import { anzeigeZuUtm, istMetaUtm, type BestellUtm } from "@/lib/bestell-utm";
import type { ShopifyOrder, ShopifySessions } from "@/lib/shopify-api";
import { produkteAusShopify } from "@/lib/shopify-als-quelle";
import { isoNachZone } from "@/lib/zeitzone";
import {
  action,
  actionWindow,
  anzeigeAusBestellUtm,
  detailVollstaendig,
  kaufWertKlick,
  metaBestaetigtOhneVenon,
  n,
  pruefeInvarianten,
  shopifyIdNumerisch,
  upsellErkennungAus,
  type MetaAction,
  type MetaInsightRow,
} from "@/services/tagesreport-belegung";
import type {
  VenonAd,
  VenonAttributedOrder,
  VenonAttributedProduct,
  VenonChannelRow,
  VenonLineItem,
  VenonOrder,
  VenonOrderDetail,
  VenonSummary,
} from "@/lib/venon-api";
import {
  ampelGewinn,
  type Ampel,
  type Erstattung,
  type Tagesreport,
  type TagesreportAd,
  type TagesreportGruppe,
  type TagesreportOhneEk,
  type TagesreportSettings,
  type TagesreportShopify,
  type TagesreportShopifyBestellung,
  type Zuordnung,
} from "@/types/tagesreport";

/** Was die Zählung vom Kunden wissen muss (Teil des KundenKontext aus tagesreport-service.ts) */
export interface ZaehlKontext {
  settings: TagesreportSettings;
  zeitzone: string;
  waehrungShop: string | null;
  waehrungKonto: string | null;
}

// ── Rechnen ──────────────────────────────────────────────────────────────────

const div = (a: number, b: number): number | null => (b ? a / b : null);

/**
 * Engagement (Videowiedergaben, ThruPlays, Retention, ausgehende Klicks): IMMER `value`.
 *
 * ⚠️ Diese Werte dürfen nie durch ein Klick-Attributionsfenster gefiltert werden. Eine
 * Videowiedergabe ist keine Conversion, sie passiert beim Ausspielen. Meta liefert bei
 * `video_view` trotzdem manchmal einen `7d_click`-Schlüssel mit, und der zählt nur die
 * Wiedergaben von Menschen, die später geklickt haben.
 *
 * Belegt am 09.09.2026 an derselben Anzeige: `{"action_type":"video_view","value":"583","7d_click":"4"}`.
 * Wer den Fensterschlüssel nimmt, liest 4 statt 583 und damit eine Rate von 0,7 %
 * statt 96,7 %. Bei einer zweiten Anzeige fehlte der Schlüssel ganz, dort stimmte der Wert
 * zufällig. Genau daraus entstand der scheinbare Unterschied zwischen zwei Anzeigen,
 * die dasselbe Creative benutzen. (Das Beispiel stammt aus `video_play_actions`, also
 * gestarteten Wiedergaben. Für die Hook Rate gilt `video3sViews` darunter.)
 */
function listSum(arr: MetaAction[] | undefined): number {
  return (arr || []).reduce((s, a) => s + n(a.value), 0);
}

/**
 * 3-Sekunden-Views: Aktion `video_view` aus `actions`, Feld `value` (Engagement, Regel wie bei `listSum`).
 *
 * ⚠️ Nicht `video_play_actions`. Das sind gestartete Wiedergaben, und weil Videos im Feed von selbst
 * anlaufen, liegt die Rate daraus bei 77 bis 96 % und sagt nichts aus. Bis 19.09.2026 stand dieser Wert
 * unter `video3s` in den gespeicherten Reports. Richtig gerechnet liegen Hook Rates in einem
 * plausiblen Bereich.
 */
function video3sViews(row: MetaInsightRow): number {
  const a = (row.actions || []).find((x) => x.action_type === "video_view");
  return a ? n(a.value) : 0;
}

/** Versand, Verpackung und Zahlungsgebühr je Bestellung aus dem Kostenmodell. Exportiert für die Angle-Bilanz. */
export function betriebskosten(s: TagesreportSettings, brutto: number, artikel: number): number {
  return (
    s.versandJeBestellung +
    s.pickpackJePaket +
    s.pickpackJeArtikel * artikel +
    brutto * s.gebuehrSatz +
    s.gebuehrFix
  );
}

/** DB1 = Venon CM1 (Netto minus COGS) minus Betriebskosten. Exportiert für die Angle-Bilanz (Folgekäufe). */
export function db1AusDetail(s: TagesreportSettings, d: VenonOrderDetail | undefined): { db1: number; artikel: number; cogs: number } {
  if (!d) return { db1: 0, artikel: 0, cogs: 0 };
  const artikel = (d.line_items || []).reduce((acc, li) => acc + n(li.quantity), 0);
  const brutto = n(d.summary?.gross_revenue);
  const cm1 = n(d.summary?.cm1);
  return { db1: cm1 - betriebskosten(s, brutto, artikel), artikel, cogs: cogsAusDetail(d) };
}

/**
 * Netto nach Erstattung. Venon führt bei voller Erstattung net_revenue = minus MwSt (#9719: -28,73), obwohl
 * recovered_vat die MwSt zurückgibt. Netto nach Erstattung ist dort 0, deshalb net_revenue plus recovered_vat.
 */
function nettoNachErstattung(d: VenonOrderDetail | undefined): number {
  return n(d?.summary?.net_revenue) + n(d?.summary?.recovered_vat);
}

/** COGS abzüglich recovered_cogs (Ware, die über eine Erstattung ins Lager zurückgebucht wurde). */
function cogsAusDetail(d: VenonOrderDetail | undefined): number {
  return n(d?.summary?.total_cogs) - n(d?.summary?.recovered_cogs);
}

function position(li: VenonLineItem): string {
  const variante = li.variant_title && li.variant_title !== "Default Title" ? ` (${li.variant_title})` : "";
  return `${li.title}${variante}`;
}

function artikelText(d: VenonOrderDetail | undefined): string {
  return (d?.line_items || []).map((li) => `${li.quantity}× ${position(li)}`).join(", ");
}

/** Positionen ohne Einkaufspreis. Venon führt sie mit product_cost null und rechnet COGS 0, DB1 ist dann zu hoch. */
function ohneEk(d: VenonOrderDetail | undefined): string[] {
  return (d?.line_items || []).filter((li) => li.product_cost === null || li.product_cost === undefined).map(position);
}

// ── Shopify direkt ───────────────────────────────────────────────────────────

/** Uhrzeit HH:MM in der Zone des Shops */
function zeitInShopZone(iso: string, zeitzone: string): string {
  return isoNachZone(iso, zeitzone).slice(11, 16);
}

function shopifyKurz(o: ShopifyOrder, zeitzone: string): TagesreportShopifyBestellung {
  const b = o.journey?.letzter ?? null;
  const e = o.journey?.erster ?? null;
  return {
    nr: o.nr, zeit: zeitInShopZone(o.createdAt, zeitzone), brutto: o.brutto, erstattet: o.erstattet, erstattungen: o.erstattungen,
    storniertAm: o.storniertAm, stornoGrund: o.stornoGrund, stornoVorVersand: o.stornoVorVersand,
    versandstatus: o.versandstatus, versendetAm: o.versendetAm, finanzstatus: o.finanzstatus, neukunde: o.neukunde,
    kanalJourney: o.kanalJourney, besuche: o.journey?.besuche ?? null,
    letzterBesuch: b ? { quelle: b.quelle, utmSource: b.utmSource, utmMedium: b.utmMedium, utmCampaign: b.utmCampaign, utmContent: b.utmContent, referrer: b.referrer, landing: b.landing } : null,
    ersterBesuch: e ? { quelle: e.quelle, utmSource: e.utmSource, utmCampaign: e.utmCampaign, landing: e.landing } : null,
    quelleShop: o.quelleShop,
  };
}

// ── Die reine Zählung eines Tages ────────────────────────────────────────────

/** Alles, was die Zählung eines Tages braucht, schon geladen. Kein Netz, keine Datenbank: `zaehleTag` rechnet nur. */
export interface ZaehlEingabe {
  day: string;
  /** Heute in der Zone des Shops, entscheidet über `intraday` */
  heute: string;
  /** Zeitpunkt des Ziehens (ISO) */
  gezogen: string;
  kontext: ZaehlKontext;
  quelle: "venon" | "shopify";
  metaRows: MetaInsightRow[];
  summary: VenonSummary;
  channels: { channels: VenonChannelRow[] };
  /** Bestelluniversum des Tages in lokaler Zeit, ohne Testbestellungen */
  orders: VenonOrder[];
  vorlaeufigNrs: string[];
  testbestellungen: string[];
  metaOrdersRoh: VenonAttributedOrder[];
  metaOrdersLifetimeAlle: VenonAttributedOrder[];
  metaOrdersErstkontakt: VenonAttributedOrder[];
  metaProducts: VenonAttributedProduct[];
  venonAds: VenonAd[];
  kanalOrders: Map<string, VenonAttributedOrder[]>;
  /** Kostenaufriss je Bestell-ID; fehlende bekommen in der Zählung ein Ersatzdetail */
  details: Map<string, VenonOrderDetail>;
  /** Venons Zuordnung Bestellung → Anzeige (Name, Ad-ID) */
  orderToAd: Map<string, string>;
  orderToAdId: Map<string, string>;
  shopifyOrders: ShopifyOrder[] | null;
  shopDomain: string;
  shopifySessions: { data: ShopifySessions | null; error: string | null };
  bestellUtm: Map<string, BestellUtm>;
  bestellUtmQuelle: "shopify" | "klaviyo" | "shopify_klaviyo" | null;
  utmFehler: string | null;
}

/**
 * Die Zählung eines Tages als reine Funktion (Stufe 2): dieselben Regeln wie bisher in buildTagesreport, nur ohne
 * Laden. buildTagesreport lädt und ruft hier auf, scripts/tagesreport-nachrechnen.ts ebenso mit Rohdaten aus Dateien,
 * deshalb liefern beide zu denselben Eingaben dieselben Zahlen.
 */
export function zaehleTag(e: ZaehlEingabe): { report: Tagesreport; warnings: string[] } {
  const warnungen: string[] = [];
  const { day, metaRows, orders, summary, channels, metaOrdersRoh, metaOrdersLifetimeAlle, metaOrdersErstkontakt, venonAds, kanalOrders, shopifyOrders, shopifySessions, bestellUtm, bestellUtmQuelle, utmFehler } = e;
  const { settings, zeitzone } = e.kontext;
  const kontext = e.kontext;
  // Eigene Kopien: die Zählung ergänzt Zuordnungen und Ersatzdetails, die Eingabe bleibt unverändert
  const details = new Map(e.details);
  const orderToAd = new Map(e.orderToAd);
  const orderToAdId = new Map(e.orderToAdId);
  const shopifyByNr = new Map((shopifyOrders ?? []).map((o) => [o.nr, o]));
  const nrById = new Map(orders.map((o) => [String(o.id), o.order_number]));
  const orderById = new Map(orders.map((o) => [String(o.id), o]));
  /** Storno vor dem Versand laut Shopify: Ware nicht verloren, nur die Zahlungsgebühr bleibt hängen */
  const stornoVorVersand = (id: string): ShopifyOrder | null => {
    const so = shopifyByNr.get(nrById.get(id) ?? "");
    return so?.stornoVorVersand ? so : null;
  };
  const db1Storno = (so: ShopifyOrder) => -(so.brutto * settings.gebuehrSatz + settings.gebuehrFix);

  // Ersatzdetail für Bestellungen ohne Kostenaufriss (Kleinstbestellungen, Venon 429): CM1 aus der Liste, eine Position
  for (const o of orders) {
    if (details.has(String(o.id))) continue;
    details.set(String(o.id), {
      order: { id: String(o.id), name: o.order_number },
      has_cost_data: false,
      line_items: [{ id: "", product_id: "", variant_id: "", title: "", variant_title: null, sku: null, image_url: null, quantity: 1, sale_price: n(o.total_price), product_cost: 0, product_profit: 0 }],
      summary: {
        gross_revenue: n(o.total_price), effective_tax: n(o.total_tax), net_revenue: n(o.net_revenue),
        total_cogs: n(o.net_revenue) - n(o.cm1), payment_fees: 0, shipping_fees: 0,
        total_refund_amount: n(o.total_refund_amount), cm1: n(o.cm1), cm2: n(o.cm2), net_margin: 0, break_even_roas: 0,
      },
    });
  }

  // ── Erstattungen je Bestellung. Quelle: Venon /orders (refund_status none/partial/full, total_refund_amount),
  // ergänzt um summary.total_refund_amount aus /orders/{id}. Voll erstattet heißt refund_status full oder
  // Erstattung = Brutto. Erstattete Bestellungen bleiben Conversion (Media-Sicht), die Gewinnrechnung zieht sie ab.
  // Venons CM1 enthält die Erstattung schon. Stand ist der Zeitpunkt des Ziehens.
  const erstattung = new Map<string, { betrag: number; art: Erstattung | null }>();
  for (const o of orders) {
    const id = String(o.id);
    const brutto = n(o.total_price);
    const betrag = Math.max(n(o.total_refund_amount), n(details.get(id)?.summary?.total_refund_amount));
    if (o.refund_status === "full" || (brutto > 0 && betrag >= brutto - 0.005)) {
      erstattung.set(id, { betrag: Math.max(betrag, brutto), art: "voll" });
    } else if (betrag > 0) {
      erstattung.set(id, { betrag, art: "teil" });
    } else {
      erstattung.set(id, { betrag: 0, art: null });
    }
  }
  const info = (id: string | number) => erstattung.get(String(id)) ?? { betrag: 0, art: null };
  const umsatzNach = (brutto: unknown, id: string | number) => Math.max(0, n(brutto) - info(id).betrag);

  // ── Meta Selbstauskunft
  const spend = metaRows.reduce((a, r) => a + n(r.spend), 0);
  const impressions = metaRows.reduce((a, r) => a + n(r.impressions), 0);
  const linkClicks = metaRows.reduce((a, r) => a + n(r.inline_link_clicks), 0);
  // Käufe getrennt nach Fenster. Klick zählt für die Kampagne, View wird nur ausgewiesen.
  const metaPurchasesKlick = metaRows.reduce((a, r) => a + actionWindow(r, "purchase", "7d_click"), 0);
  const metaPurchasesView = metaRows.reduce((a, r) => a + actionWindow(r, "purchase", "1d_view"), 0);
  const metaPurchases = metaPurchasesKlick;
  const metaPurchaseValue = metaRows.reduce((a, r) => a + kaufWertKlick(r), 0);   // nur Klick, wie die Anzahl
  const lpv = metaRows.reduce((a, r) => a + action(r, "landing_page_view"), 0);
  const atc = metaRows.reduce((a, r) => a + action(r, "add_to_cart"), 0);
  const ic = metaRows.reduce((a, r) => a + action(r, "initiate_checkout"), 0);
  const viewContent = metaRows.reduce((a, r) => a + action(r, "view_content"), 0);
  const outboundClicks = metaRows.reduce((a, r) => a + listSum(r.outbound_clicks), 0);
  const video3s = metaRows.reduce((a, r) => a + video3sViews(r), 0);
  const thruplays = metaRows.reduce((a, r) => a + listSum(r.video_thruplay_watched_actions), 0);
  // Hook und Hold nur über die Impressionen der Anzeigen rechnen, die überhaupt ein Video haben.
  // Sonst drücken Bild-Anzeigen die Rate und der Wert sagt nichts mehr aus.
  // Als Video gilt eine Anzeige, wenn sie 3-Sekunden-Views oder ThruPlays hat (gleiche Regel wie im Profitabilitäts-Service).
  const videoImpressions = metaRows
    .filter((r) => video3sViews(r) > 0 || listSum(r.video_thruplay_watched_actions) > 0)
    .reduce((a, r) => a + n(r.impressions), 0);
  // Reichweite lässt sich über Anzeigen hinweg nicht addieren (dieselbe Person sieht mehrere).
  // Der Kontowert ist die Obergrenze, die Frequenz daraus ist deshalb konservativ.
  const reach = metaRows.reduce((a, r) => a + n(r.reach), 0);

  // ── Shop gesamt. Kleinstbestellungen nach Brutto wie bisher. Erstattete bleiben echte Bestellungen,
  // der Umsatz rechnet nach Erstattung, der AOV auf den Bestellwert.
  const grenze = settings.kleinstbestellungBrutto;
  const echte = orders.filter((o) => n(o.total_price) >= grenze);
  const kleinst = orders.length - echte.length;
  const shopUmsatz = orders.reduce((a, o) => a + umsatzNach(o.total_price, o.id), 0);
  const shopBestellwertEcht = echte.reduce((a, o) => a + n(o.total_price), 0);
  const shopUmsatzEcht = echte.reduce((a, o) => a + umsatzNach(o.total_price, o.id), 0);
  const shopNeukunden = echte.filter((o) => o.is_first_customer_order).length;
  const shopErstattet = echte.filter((o) => info(o.id).art).length;
  const shopErstattetBetrag = echte.reduce((a, o) => a + info(o.id).betrag, 0);
  let shopDb1 = 0;
  for (const o of orders) {
    const so = stornoVorVersand(String(o.id));
    shopDb1 += so ? db1Storno(so) : db1AusDetail(settings, details.get(String(o.id))).db1;
  }
  const shopSpendAlle = n(summary.ad_spend);

  // ── Meta explizit. Kleinstbestellungen (Prämien) zählen auch hier nicht, sonst drücken sie AOV und DB1.
  // Erstattete bleiben Conversion (Media-Sicht), Umsatz, Netto und DB rechnen mit Erstattung (Gewinn-Sicht).
  // Shopify (Venon /orders) ist die Wahrheit über Käufe: nur Bestellungen des Tages, jede ID genau einmal
  // (Venon liefert bei Kanal-Splits doppelt).
  const shopIds = new Set(orders.map((o) => String(o.id)));
  const gesehen = new Set<string>();
  const metaOrdersVenon = metaOrdersRoh.filter((o) => {
    const id = String(o.order_id);
    if (n(o.total_price) < grenze || !shopIds.has(id) || gesehen.has(id)) return false;
    gesehen.add(id);
    return true;
  });
  const metaOrdersLifetime = metaOrdersLifetimeAlle.filter((o) => n(o.total_price) >= grenze);
  // Venon zählt die Bestellung für Meta, kennt aber keine Anzeige: dann nennt die UTM der Bestellung die Anzeige
  // (seit 03.10.2026, wie im Python-Original). Muss vor der Belegung stehen, damit Stufe 1 die eigene Bestellung findet.
  anzeigeAusBestellUtm(metaOrdersVenon, bestellUtm, metaRows, orderToAd, orderToAdId);
  // Dazu, was Meta im Klick-Fenster meldet und Venon nicht zuordnet, belegt über den Bestellwert in Shopify
  // (Wert vor Post-Purchase-Upsell, dafür der Kostenaufriss `details`). Bei gleichem Bestellwert entscheiden UTM der
  // Bestellung und Shopify-Journey (Rang), damit die Journey-Stufe darunter nichts doppelt zählt.
  const venonByNr = new Map(orders.map((o) => [o.order_number, o]));
  const journeyMetaIds = new Set<string>();
  for (const so of shopifyOrders ?? []) {
    const vo = so.kanalJourney === "meta" ? venonByNr.get(so.nr) : undefined;
    if (vo) journeyMetaIds.add(String(vo.id));
  }
  // Wert vor Upsell aus den Daten (Stufe 2): Shopify-Bestellung je numerischer ID (Order-Edits, Positions-IDs, Versand)
  // und das Upsell-Setup des Kunden aus den Settings, siehe metaWertKandidaten.
  const shopifyById = new Map((shopifyOrders ?? []).map((o) => [shopifyIdNumerisch(o.id), o]));
  // Invariante 8: Metas Bestellwerte sind nur in der Währung des Shops vergleichbar. Weicht das Werbekonto ab, bleibt
  // die Wertsuche aus (alle nicht erklärten Meldungen zählen als offen), die Warnung kommt aus pruefeInvarianten.
  const waehrungPasst = !kontext.waehrungKonto || !kontext.waehrungShop || kontext.waehrungKonto.toUpperCase() === kontext.waehrungShop.toUpperCase();
  const { nachgetragen, offen: metaOffen } = metaBestaetigtOhneVenon(
    waehrungPasst ? metaRows : [], orders, new Set(metaOrdersVenon.map((o) => String(o.order_id))), orderToAdId, grenze, details, bestellUtm, journeyMetaIds,
    { upsell: upsellErkennungAus(settings), shopify: shopifyById },
  );
  for (const x of nachgetragen) {
    orderToAd.set(x.order.order_id, x.anzeige);
    orderToAdId.set(x.order.order_id, x.adId);
  }
  const nurMetaIds = new Set(nachgetragen.map((x) => x.order.order_id));
  const nMetaNurMeta = nachgetragen.length;
  const metaOrdersOhneShopify: VenonAttributedOrder[] = [...metaOrdersVenon, ...nachgetragen.map((x) => x.order)];
  // Shopify-Journey: letzter Besuch laut Shopify war Meta, aber weder Meta noch Venon ordnen zu.
  // Beleg direkt aus Shopify (UTM, Referrer). Zählt zusätzlich, jede Bestellung weiter genau einmal.
  const bisherIds = new Set(metaOrdersOhneShopify.map((o) => String(o.order_id)));
  const shopifyJourneyIds = new Set<string>();
  const ausJourney: VenonAttributedOrder[] = [];
  for (const so of shopifyOrders ?? []) {
    if (so.kanalJourney !== "meta") continue;
    const vo = venonByNr.get(so.nr);
    if (!vo || n(vo.total_price) < grenze || bisherIds.has(String(vo.id))) continue;
    shopifyJourneyIds.add(String(vo.id));
    ausJourney.push({
      order_id: String(vo.id), order_number: vo.order_number, order_timestamp: vo.order_timestamp,
      total_price: vo.total_price, is_first_customer_order: vo.is_first_customer_order,
    });
    orderToAd.set(String(vo.id), so.journey?.letzter?.utmContent || so.journey?.letzter?.utmCampaign || "Meta laut Shopify-Journey");
  }
  // UTM der Bestellung: weder Venon noch Meta noch Shopifys Journey ordnen zu, aber die Bestellung trägt die UTM
  // einer bezahlten Meta-Anzeige. Zählt zusätzlich, jede Bestellung weiter genau einmal.
  const bisherMitJourney = new Set([...bisherIds, ...shopifyJourneyIds]);
  const utmIds = new Set<string>();
  const ausUtm: VenonAttributedOrder[] = [];
  for (const vo of orders) {
    const id = String(vo.id);
    if (n(vo.total_price) < grenze || bisherMitJourney.has(id) || utmIds.has(id)) continue;
    const utm = bestellUtm.get(vo.order_number);
    if (!utm || !istMetaUtm(utm)) continue;
    utmIds.add(id);
    ausUtm.push({
      order_id: id, order_number: vo.order_number, order_timestamp: vo.order_timestamp,
      total_price: vo.total_price, is_first_customer_order: vo.is_first_customer_order,
    });
    const z = anzeigeZuUtm(utm, metaRows);
    orderToAd.set(id, z.anzeige);
    if (z.adId) orderToAdId.set(id, z.adId);
  }
  const metaOrders: VenonAttributedOrder[] = [...metaOrdersOhneShopify, ...ausJourney, ...ausUtm];
  const metaIds = new Set(metaOrders.map((o) => String(o.order_id)));
  // Invariante: Conversions sind Shopify-Bestellungen, jede genau einmal, nie mehr als der Shop hat
  if (metaIds.size !== metaOrders.length) throw new Error("Tagesreport: Meta-Bestellung doppelt gezählt");
  for (const id of metaIds) if (!shopIds.has(id)) throw new Error(`Tagesreport: Meta-Bestellung ${id} ohne Shopify-Bestellung`);
  if (metaOrders.length > echte.length) throw new Error("Tagesreport: mehr Meta-Conversions als echte Shop-Bestellungen");
  const metaBestellwert = metaOrders.reduce((a, o) => a + n(o.total_price), 0);
  const metaUmsatz = metaOrders.reduce((a, o) => a + umsatzNach(o.total_price, o.order_id), 0);
  const metaErstattetBetrag = metaOrders.reduce((a, o) => a + info(o.order_id).betrag, 0);
  const nMetaErstattetVoll = metaOrders.filter((o) => info(o.order_id).art === "voll").length;
  const nMetaTeilerstattet = metaOrders.filter((o) => info(o.order_id).art === "teil").length;
  const metaNeu = metaOrders.filter((o) => o.is_first_customer_order).length;
  let metaDb1 = 0;
  let metaArtikel = 0;
  let metaCogs = 0;
  let metaNetto = 0;
  for (const id of metaIds) {
    const d = details.get(id);
    if (!d) continue;
    const r = db1AusDetail(settings, d);
    const so = stornoVorVersand(id);
    metaDb1 += so ? db1Storno(so) : r.db1;
    metaArtikel += r.artikel;
    metaCogs += so ? 0 : r.cogs;
    metaNetto += nettoNachErstattung(d);
  }
  const nMeta = metaOrders.length;
  const cpa = spend > 0 ? div(spend, nMeta) : null; // Media-CPA
  const db2Meta = metaDb1 - spend;
  const db2Marge = metaNetto > 0 ? div(db2Meta, metaNetto) : null;
  // Rest zwischen Netto, COGS und DB1: Versand, Verpackung, Gebühr aus dem Kostenmodell
  const metaBetriebskosten = metaNetto - metaCogs - metaDb1;

  // ── Anzeigen. Conversions je Anzeige wie Venon (inklusive Erstattungen), dazu Erstattungen und DB1
  // aus den zugeordneten Meta-Bestellungen.
  const venonByAd = new Map<string, VenonAd>(venonAds.map((a) => [a.ad_id, a]));
  type AdGewinn = { conversions: number; bestellwert: number; erstattet: number; erstattetBetrag: number; db1: number; netto: number };
  const jeAd = new Map<string, AdGewinn>();
  for (const o of metaOrders) {
    const id = String(o.order_id);
    const aid = orderToAdId.get(id);
    if (!aid) continue;
    const x = jeAd.get(aid) ?? { conversions: 0, bestellwert: 0, erstattet: 0, erstattetBetrag: 0, db1: 0, netto: 0 };
    x.conversions += 1;
    x.bestellwert += n(o.total_price);
    if (info(id).art) {
      x.erstattet += 1;
      x.erstattetBetrag += info(id).betrag;
    }
    const d = details.get(id);
    if (d) {
      // Gleiche Storno-Regel wie metaDb1, sonst geht Σ DB1 je Anzeige + Rest nicht auf (Invariante b)
      const so = stornoVorVersand(id);
      x.db1 += so ? db1Storno(so) : db1AusDetail(settings, d).db1;
      x.netto += nettoNachErstattung(d);
    }
    jeAd.set(aid, x);
  }
  // Meta-Bestellungen ohne Anzeige, unabhängig gezählt (Rest für die Invarianten a und b)
  const ohneAnzeige = { anzahl: 0, bestellwert: 0, db1: 0 };
  for (const o of metaOrders) {
    const id = String(o.order_id);
    if (orderToAdId.has(id)) continue;
    ohneAnzeige.anzahl += 1;
    ohneAnzeige.bestellwert += n(o.total_price);
    const d = details.get(id);
    if (d) {
      const so = stornoVorVersand(id);
      ohneAnzeige.db1 += so ? db1Storno(so) : db1AusDetail(settings, d).db1;
    }
  }
  const adGewinn = (aid: string) => {
    const x = jeAd.get(aid) ?? { conversions: 0, bestellwert: 0, erstattet: 0, erstattetBetrag: 0, db1: 0, netto: 0 };
    return { ...x, erstattungsquote: div(x.erstattetBetrag, x.bestellwert) };
  };
  // Conversions je Anzeige sind nur die belegten Meta-Bestellungen (g.conversions). Venons attributed_orders bleibt
  // als eigenes Feld `venonBestellungen` sichtbar, rechnet aber nirgends mit: es enthält Kleinstbestellungen und
  // Bestellungen, die der Report nicht zählt, sonst stimmt Σ je Anzeige nicht mit nMeta überein (seit 03.10.2026).
  const ads: TagesreportAd[] = metaRows.map((r) => {
    const v = venonByAd.get(r.ad_id)?.metrics;
    const sp = n(r.spend);
    const g = adGewinn(r.ad_id);
    const lc = n(r.inline_link_clicks);
    const im = n(r.impressions);
    const atc = action(r, "add_to_cart");
    const ic = action(r, "initiate_checkout");
    const vc = action(r, "view_content");
    const v3s = video3sViews(r);
    const thru = listSum(r.video_thruplay_watched_actions);
    return {
      kampagne: r.campaign_name,
      adset: r.adset_name,
      anzeige: r.ad_name,
      adId: r.ad_id,
      spend: sp,
      impressions: im,
      linkClicks: lc,
      ctr: div(lc, im),
      cpc: div(sp, lc),
      cpm: div(sp * 1000, im),
      lpv: action(r, "landing_page_view"),
      atc,
      ic,
      metaKaeufe: actionWindow(r, "purchase", "7d_click"),
      metaKaeufeKlick: actionWindow(r, "purchase", "7d_click"),
      metaKaeufeView: actionWindow(r, "purchase", "1d_view"),
      venonBestellungen: n(v?.attributed_orders),
      venonUmsatz: n(v?.attributed_revenue),
      cpa: div(sp, g.conversions),
      alt: false,
      ...g,
      reach: n(r.reach),
      frequency: n(r.frequency) || div(im, n(r.reach)),
      outboundClicks: listSum(r.outbound_clicks),
      viewContent: vc,
      video3s: v3s,
      thruplays: thru,
      hookRate: div(v3s, im),
      holdRate: div(thru, v3s), // ThruPlays ÷ 3-Sekunden-Views (Marktdefinition, seit 30.09.2026)
      p25: listSum(r.video_p25_watched_actions),
      p50: listSum(r.video_p50_watched_actions),
      p75: listSum(r.video_p75_watched_actions),
      p95: listSum(r.video_p95_watched_actions),
      atcRate: div(atc, lc),
      checkoutRate: div(ic, atc),
      kaufRate: div(g.conversions, lc),
      cpViewContent: div(sp, vc),
      cpAtc: div(sp, atc),
      cpCheckout: div(sp, ic),
    };
  });
  const metaAdIds = new Set(ads.map((a) => a.adId));
  for (const v of venonAds) {
    if (!metaAdIds.has(v.ad_id) && n(v.metrics?.attributed_orders) > 0) {
      ads.push({
        kampagne: "(alt, ohne Auslieferung)",
        adset: "alt",
        anzeige: v.ad_name || v.ad_id,
        adId: v.ad_id,
        spend: n(v.metrics.ad_spend),
        impressions: n(v.metrics.impressions),
        linkClicks: n(v.metrics.clicks),
        ctr: null, cpc: null, cpm: null, lpv: 0, atc: 0, ic: 0, metaKaeufe: 0,
        venonBestellungen: n(v.metrics.attributed_orders),
        venonUmsatz: n(v.metrics.attributed_revenue),
        cpa: null,
        alt: true,
        ...adGewinn(v.ad_id),
      });
    }
  }
  ads.sort((a, b) => b.spend - a.spend);

  // ── Jede Meta-Bestellung einstufen: bestätigt Meta sie als Klick, nur als View, oder gar nicht?
  //
  // Meta liefert keine Bestellnummern, nur Summen je Anzeige. Die Einstufung erfolgt deshalb
  // JE ANZEIGE, nicht je einzelner Bestellung: von den Bestellungen einer Anzeige werden zuerst
  // so viele als `klick` geführt, wie Meta im Klick-Fenster meldet, dann so viele als `view`,
  // wie Meta als View meldet, der Rest ist `nur_shop`. Die Summen stimmen damit exakt,
  // die Reihenfolge innerhalb einer Anzeige ist willkürlich. Schlüssel ist die Ad-ID, nicht der Anzeigenname
  // (seit 03.10.2026): zwei Anzeigen mit gleichem Namen in verschiedenen Ad Sets teilten sich sonst einen Topf.
  const klickRest = new Map<string, number>();
  const viewRest = new Map<string, number>();
  for (const a of ads) {
    klickRest.set(a.adId, a.metaKaeufeKlick ?? 0);
    viewRest.set(a.adId, a.metaKaeufeView ?? 0);
  }
  const erstkontaktIds = new Set(metaOrdersErstkontakt.map((o) => String(o.order_id)));

  // Von Meta bestätigte ohne Venon-Zuordnung belegen ihren Klick-Platz zuerst
  for (const x of nachgetragen) klickRest.set(x.adId, Math.max(0, (klickRest.get(x.adId) ?? 0) - 1));

  // Mehrkontakt: Meta belegt den Kauf über seinen Klick, Venon führt die Bestellung unter einem anderen Kanal
  // (26.09.2026 #9834: WB-02-A laut Meta, Venon organic, letzter Einstieg laut Klaviyo ein Google-Ads-Klick).
  // Zählt nach der Regel vom 12.09., wird gekennzeichnet. Gleiche Regel wie im Python-Original.
  const kanalJeBestellung = new Map<string, string>();
  for (const [kanal, os] of kanalOrders) for (const o of os) kanalJeBestellung.set(String(o.order_id), kanal);
  const metaListe = [...metaOrders]
    .sort((a, b) => a.order_timestamp.localeCompare(b.order_timestamp))
    .map((o) => {
      const d = details.get(String(o.order_id));
      const artikel = artikelText(d);
      const anzeige = orderToAd.get(String(o.order_id)) || "?";
      const aid = orderToAdId.get(String(o.order_id)) ?? "";
      let zuordnung: Zuordnung = "nur_shop";
      if (utmIds.has(String(o.order_id))) {
        zuordnung = "bestell_utm";
      } else if (shopifyJourneyIds.has(String(o.order_id))) {
        zuordnung = "shopify_journey";
      } else if (nurMetaIds.has(String(o.order_id))) {
        zuordnung = "meta_ohne_venon";
      } else if ((klickRest.get(aid) ?? 0) > 0) {
        zuordnung = "klick";
        klickRest.set(aid, (klickRest.get(aid) ?? 0) - 1);
      } else if ((viewRest.get(aid) ?? 0) > 0) {
        zuordnung = "view";
        viewRest.set(aid, (viewRest.get(aid) ?? 0) - 1);
      }
      return {
        nr: o.order_number,
        zeit: o.order_timestamp.slice(11, 16),
        brutto: n(o.total_price),
        erstattung: info(o.order_id).art,
        erstattet: info(o.order_id).betrag,
        neu: !!o.is_first_customer_order,
        anzeige,
        db1: stornoVorVersand(String(o.order_id)) ? db1Storno(stornoVorVersand(String(o.order_id)) as ShopifyOrder) : d ? db1AusDetail(settings, d).db1 : null,
        artikel,
        ekFehlt: ohneEk(d),
        zuordnung,
        beleg: utmIds.has(String(o.order_id))
          ? ("utm" as const)
          : shopifyJourneyIds.has(String(o.order_id))
            ? ("shopify" as const)
            : nurMetaIds.has(String(o.order_id))
              ? ("meta" as const)
              : ("venon" as const),
        shopify: shopifyByNr.has(o.order_number) ? shopifyKurz(shopifyByNr.get(o.order_number) as ShopifyOrder, zeitzone) : undefined,
        erstkontaktMeta: erstkontaktIds.has(String(o.order_id)),
        mehrkontakt: nurMetaIds.has(String(o.order_id)) ? kanalJeBestellung.get(String(o.order_id)) : undefined,
        vorlaeufig: orderById.get(String(o.order_id))?.vorlaeufig ? true : undefined,
      };
    });

  // Positionen ohne Einkaufspreis, alle Bestellungen des Tages mit Kostenaufriss
  const ohneEkListe: TagesreportOhneEk[] = [...orders]
    .sort((a, b) => a.order_timestamp.localeCompare(b.order_timestamp))
    .flatMap((o) =>
      ohneEk(details.get(String(o.id))).map((pos) => ({ nr: o.order_number, position: pos, meta: metaIds.has(String(o.id)) }))
    );

  // Ad Sets und Kampagnen: Media-CPA wie bisher, Ampel nach DB2-Marge der Gruppe
  // Alte Anzeigen (Venon, ohne Auslieferung am Tag) bleiben in `ads`, aber nicht in den Gruppen: ihr Spend ist Venons
  // Zahl, nicht Metas, und würde die Kampagnensumme über den Konto-Spend heben (P2-10). Getrennt als altAnzeigenSpend.
  const altAnzeigenSpend = ads.filter((a) => a.alt).reduce((s, a) => s + a.spend, 0);
  const gruppieren = (key: (a: TagesreportAd) => string): TagesreportGruppe[] => {
    const m = new Map<string, TagesreportGruppe>();
    for (const a of ads) {
      if (a.alt) continue;
      const k = key(a);
      const g = m.get(k) || {
        name: k, spend: 0, impressions: 0, linkClicks: 0, metaKaeufe: 0,
        venonBestellungen: 0, venonUmsatz: 0, conversions: 0, cpa: null, ampel: "kein_kauf" as Ampel,
        bestellwert: 0, erstattet: 0, erstattetBetrag: 0, db1: 0, netto: 0,
      };
      g.spend += a.spend;
      g.impressions += a.impressions;
      g.linkClicks += a.linkClicks;
      g.metaKaeufe += a.metaKaeufe;
      g.venonBestellungen += a.venonBestellungen;
      g.conversions = (g.conversions ?? 0) + (a.conversions ?? 0);
      g.venonUmsatz += a.venonUmsatz;
      g.bestellwert = (g.bestellwert ?? 0) + (a.bestellwert ?? 0);
      g.erstattet = (g.erstattet ?? 0) + (a.erstattet ?? 0);
      g.erstattetBetrag = (g.erstattetBetrag ?? 0) + (a.erstattetBetrag ?? 0);
      g.db1 = (g.db1 ?? 0) + (a.db1 ?? 0);
      g.netto = (g.netto ?? 0) + (a.netto ?? 0);
      m.set(k, g);
    }
    const out = [...m.values()];
    for (const g of out) {
      g.cpa = div(g.spend, g.conversions ?? 0);
      g.db2 = (g.db1 ?? 0) - g.spend;
      g.db2Marge = (g.netto ?? 0) > 0 ? div(g.db2, g.netto ?? 0) : null;
      g.erstattungsquote = div(g.erstattetBetrag ?? 0, g.bestellwert ?? 0);
      g.ampel = ampelGewinn(g.db2Marge, g.conversions ?? 0, g.spend);
    }
    return out.sort((a, b) => b.spend - a.spend);
  };
  const adsets = gruppieren((a) => a.adset);
  const kampagnen = gruppieren((a) => a.kampagne);

  const nMetaAktiv = ads.filter((a) => a.spend > 0).reduce((s, a) => s + (a.conversions ?? 0), 0);

  const kanaele = (channels.channels || [])
    .map((c) => {
      // Meta-Bestellungen raus aus den anderen Kanälen (z. B. Meta-bestätigt, bei Venon non_attributed),
      // sonst zählt eine Bestellung zweimal
      const echt = c.channel === "meta-ads"
        ? metaOrders
        : (kanalOrders.get(c.channel) ?? []).filter((o) => n(o.total_price) >= grenze && !metaIds.has(String(o.order_id)));
      const bestellwertEcht = echt.reduce((a, o) => a + n(o.total_price), 0);
      return {
        kanal: c.channel,
        spend: n(c.metrics.ad_spend),
        bestellungen: n(c.metrics.attributed_orders),
        umsatz: n(c.metrics.attributed_revenue),
        neukunden: n(c.metrics.first_time_customer_orders),
        venonProfit: n(c.metrics.net_profit),
        bestellungenEcht: echt.length,
        bestellwertEcht,
        aovEcht: div(bestellwertEcht, echt.length),
        neukundenEcht: echt.filter((o) => o.is_first_customer_order).length,
      };
    })
    .sort((a, b) => b.umsatz - a.umsatz);

  const metaProducts = e.quelle === "shopify" ? produkteAusShopify(shopifyOrders ?? [], new Set(metaOrders.map((o) => o.order_number))) : e.metaProducts;
  const produkte = metaProducts
    .map((p) => ({
      name: p.product_name,
      variante: p.variant_name && p.variant_name !== "Default Title" ? p.variant_name : null,
      menge: n(p.quantity),
      umsatz: n(p.revenue),
    }))
    .sort((a, b) => b.umsatz - a.umsatz);

  const report: Tagesreport = {
    tag: day,
    gezogen: e.gezogen,
    intraday: day >= e.heute,
    settings,
    quelle: e.quelle,
    spend, impressions, linkClicks,
    ctr: div(linkClicks, impressions), cpc: div(spend, linkClicks), cpm: div(spend * 1000, impressions),
    lpv, atc, ic, metaPurchases, metaPurchasesKlick, metaPurchasesView,
    shopify: shopifyOrders
      ? ((): TagesreportShopify => {
          const echtS = shopifyOrders.filter((o) => o.brutto >= grenze);
          const venonNrs = new Set(orders.map((o) => o.order_number));
          const shopNrs = new Set(shopifyOrders.map((o) => o.nr));
          const jk: Record<string, number> = {};
          for (const o of echtS) jk[o.kanalJourney] = (jk[o.kanalJourney] ?? 0) + 1;
          // Seit dem Bestelluniversum muss jede Shopify-Bestellung in `orders` stehen
          const nurShopify = shopifyOrders.filter((o) => !venonNrs.has(o.nr)).map((o) => o.nr);
          if (nurShopify.length > 0) warnungen.push(`Shopify-Bestellungen fehlen im Bestelluniversum: ${nurShopify.join(", ")}`);
          return {
            shop: e.shopDomain,
            gezogen: e.gezogen,
            bestellungen: shopifyOrders.length,
            bestellungenEcht: echtS.length,
            bestellwertEcht: echtS.reduce((a, o) => a + o.brutto, 0),
            nurShopify,
            nurVenon: orders.filter((o) => !shopNrs.has(o.order_number)).map((o) => o.order_number),
            vorlaeufig: e.vorlaeufigNrs,
            storniert: shopifyOrders.filter((o) => o.storniertAm).map((o) => o.nr),
            stornoVorVersand: shopifyOrders.filter((o) => o.stornoVorVersand).map((o) => o.nr),
            journeyKanaele: jk,
            metaNurJourney: ausJourney.map((o) => o.order_number),
            sitzungen: shopifySessions.data,
            sitzungenFehler: shopifySessions.error,
            liste: shopifyOrders.map((o) => shopifyKurz(o, zeitzone)),
          };
        })()
      : null,
    zuordnungKlick: metaListe.filter((o) => o.zuordnung === "klick").length,
    zuordnungMetaOhneVenon: metaListe.filter((o) => o.zuordnung === "meta_ohne_venon").length,
    zuordnungUtm: metaListe.filter((o) => o.zuordnung === "bestell_utm").length,
    bestellUtm:
      bestellUtmQuelle || utmFehler
        ? { quelle: bestellUtmQuelle ?? "klaviyo", mitUtm: orders.filter((o) => bestellUtm.has(o.order_number)).length, fehler: utmFehler }
        : null,
    nMetaNurMeta, metaOffen,
    zuordnungView: metaListe.filter((o) => o.zuordnung === "view").length,
    zuordnungNurShop: metaListe.filter((o) => o.zuordnung === "nur_shop").length,
    metaPurchaseValue, metaRoasSelbst: div(metaPurchaseValue, spend),
    reach, frequency: div(impressions, reach), outboundClicks, viewContent,
    video3s, thruplays, hookRate: div(video3s, videoImpressions), holdRate: div(thruplays, video3s),
    nMeta, nMetaLifetime: metaOrdersLifetime.length, nMetaAktiv, cpaAktiv: spend > 0 ? div(spend, nMetaAktiv) : null,
    metaUmsatz, aovMeta: div(metaBestellwert, nMeta), metaNeu, metaNeuAnteil: div(metaNeu, nMeta),
    metaCogs, metaArtikel, metaBetriebskosten, metaDb1, db2Meta, cpa, roasEcht: div(metaUmsatz, spend),
    ampel: ampelGewinn(db2Marge, nMeta, spend),
    stopLoss: settings.stopLossSpend !== null && spend >= settings.stopLossSpend && nMeta === 0,
    match: div(metaPurchases, nMeta),
    metaAnteilOrders: div(nMeta, echte.length), metaAnteilUmsatz: div(metaUmsatz, shopUmsatzEcht),
    metaBestellwert, metaNetto, db2Marge, metaErstattetBetrag, nMetaErstattetVoll, nMetaTeilerstattet,
    metaErstattungsquote: div(metaErstattetBetrag, metaBestellwert),
    ohneEk: ohneEkListe,
    shopOrders: orders.length, shopOrdersEcht: echte.length, shopKleinst: kleinst,
    shopErstattet, shopErstattetBetrag, shopErstattungsquote: div(shopErstattetBetrag, shopBestellwertEcht), shopBestellwertEcht,
    shopUmsatz, shopUmsatzEcht, shopAovEcht: div(shopBestellwertEcht, echte.length), shopNeukunden,
    shopDb1, shopSpendAlle, shopDb2: shopDb1 - shopSpendAlle,
    venonCm1: n(summary.cm1), venonCm2: n(summary.cm2), venonCm3: n(summary.cm3), venonRefunds: n(summary.refunds),
    altAnzeigenSpend, testbestellungen: e.testbestellungen,
    metaListe, ads, adsets, kampagnen, kanaele, produkte,
  };
  // Invarianten (seit 03.10.2026): Verletzung ist eine Warnung, kein Abbruch. Fehlt für eine Meta-Bestellung der
  // Kostenaufriss (Ersatzdetail nach Venon 429), ist die Upsell-Erkennung unvollständig und der Report nicht final.
  const inv = pruefeInvarianten({
    nMeta, spend, metaBestellwert, metaDb1, nMetaNurMeta,
    zuordnungKlick: report.zuordnungKlick ?? 0, metaPurchasesKlick, metaOffen,
    ads: ads.map((a) => ({ adId: a.adId, anzeige: a.anzeige, spend: a.spend, alt: a.alt, conversions: a.conversions ?? 0, bestellwert: a.bestellwert ?? 0, db1: a.db1 ?? 0 })),
    kampagnen: kampagnen.map((k) => ({ name: k.name, spend: k.spend })),
    ohneAnzeige,
    nurShopify: report.shopify?.nurShopify ?? null,
    ohneDetail: metaOrders.filter((o) => !detailVollstaendig(details.get(String(o.order_id)))).map((o) => o.order_number),
    waehrungKonto: kontext.waehrungKonto, waehrungShop: kontext.waehrungShop,
    tag: day, metaZeiten: metaOrders.map((o) => o.order_timestamp),
  });
  warnungen.push(...inv.warnungen);
  if (inv.unvollstaendig) report.unvollstaendig = true;
  return { report, warnings: warnungen };
}

