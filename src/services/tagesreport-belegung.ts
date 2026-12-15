/**
 * TAGESREPORT, BELEGUNG: die reinen Rechenregeln, mit denen Meta-Käufe auf Shopify-Bestellungen gelegt werden.
 *
 * Kein Prisma, kein Netz, keine Credentials: dieses Modul lässt sich ohne Datenbank aufrufen (Nachrechnen-Skript
 * `scripts/tagesreport-nachrechnen.ts`, Tests unter `src/services/__tests__/`). Der Tagesreport-Service importiert
 * von hier. Gleiche Rechenregeln wie das ursprüngliche Python-Skript, beide müssen dieselben Zahlen liefern.
 *
 * Regel (Vorgabe 12.09.2026): Es zählt, was wirklich über die Ads kam. Jede Shopify-Bestellung zählt genau
 * einmal. Meta-Käufe im Klick-Fenster, die Venon nicht zuordnet, werden über den Bestellwert in Shopify belegt,
 * wobei der Wert vor Post-Purchase-Upsell gilt (Meta meldet den Checkout-Wert).
 */

import { anzeigeZuUtm, istMetaUtm, type BestellUtm } from "@/lib/bestell-utm";
import { shopifyAlsQuelle } from "@/lib/shopify-als-quelle";
import type { ShopifyOrder } from "@/lib/shopify-api";
import type { VenonAttributedOrder, VenonLineItem, VenonOrder, VenonOrderDetail } from "@/lib/venon-api";
import { POSITION_ID_SCHRITT } from "@/services/tagesreport-settings";
import { tagVon, utcNachZone } from "@/lib/zeitzone";
import type { MetaWertBasis, TagesreportSettings, UpsellRegel } from "@/types/tagesreport";

// ── Zahlen ───────────────────────────────────────────────────────────────────

/** Zahl aus Meta-Strings, Venon-Zahlen oder nichts. Alles, was keine endliche Zahl ist, wird 0. */
export const n = (x: unknown): number => {
  const v = typeof x === "string" ? parseFloat(x) : Number(x);
  return Number.isFinite(v) ? v : 0;
};

// ── Meta-Zeilen ──────────────────────────────────────────────────────────────

export interface MetaAction {
  action_type: string;
  value?: string;
  "7d_click"?: string;
  "1d_view"?: string;
}

/** Eine Zeile der Meta Insights auf Ebene `ad`, so wie die Marketing API sie liefert (Zahlen als Strings). */
export interface MetaInsightRow {
  campaign_id: string;
  campaign_name: string;
  adset_id: string;
  adset_name: string;
  ad_id: string;
  ad_name: string;
  spend?: string;
  impressions?: string;
  reach?: string;
  frequency?: string;
  clicks?: string;
  inline_link_clicks?: string;
  outbound_clicks?: MetaAction[];
  actions?: MetaAction[];
  action_values?: MetaAction[];
  video_thruplay_watched_actions?: MetaAction[];
  video_p25_watched_actions?: MetaAction[];
  video_p50_watched_actions?: MetaAction[];
  video_p75_watched_actions?: MetaAction[];
  video_p95_watched_actions?: MetaAction[];
}

/**
 * Conversions (Kauf, Warenkorb, Checkout, Content-Aufruf, Landingpage): im angefragten Attributionsfenster zählen,
 * also strikt `7d_click`, dieselbe Regel wie `actionWindow` und `kaufWertKlick`. Bis Stufe 2 fiel `action()` auf
 * `value` zurück (enthält View-Käufe), `actionWindow()` nicht (Audit P2-7). Fehlt der Fensterschlüssel, ist der Wert
 * 0; `fensterFehlt` meldet solche Zeilen als Warnung.
 */
export function action(row: MetaInsightRow, kind: string, values = false): number {
  const arr = (values ? row.action_values : row.actions) || [];
  const a = arr.find((x) => x.action_type === kind);
  if (!a) return 0;
  return n(a["7d_click"]);
}

/** Handlungen, die Meta mit `value` liefert, aber ohne das Fenster `7d_click`: sie zählen 0 und sollen auffallen. */
export function fensterFehlt(rows: MetaInsightRow[], arten = ["purchase", "add_to_cart", "initiate_checkout", "landing_page_view", "view_content"]): string[] {
  const fehlt = new Set<string>();
  for (const r of rows) {
    for (const a of [...(r.actions || []), ...(r.action_values || [])]) {
      if (arten.includes(a.action_type) && a["7d_click"] === undefined && n(a.value) > 0) fehlt.add(`${a.action_type} (${r.ad_name})`);
    }
  }
  return [...fehlt];
}

/**
 * Eine Handlung in genau einem Attributionsfenster. Fehlt der Schlüssel, ist der Wert null,
 * nicht der Gesamtwert. Wird für die Aufteilung Klick gegen View bei Käufen gebraucht.
 */
export function actionWindow(row: MetaInsightRow, kind: string, fenster: "7d_click" | "1d_view"): number {
  const a = (row.actions || []).find((x) => x.action_type === kind);
  return a ? n(a[fenster]) : 0;
}

/**
 * Wert der Käufe nur im Klick-Fenster, ohne Rückfall auf `value`. Der Rückfall enthielte View-Käufe
 * (Ansage 12.09.2026: View-Käufe zählen nicht). Fehlt `7d_click`, war der Kauf ein View (26.09.2026 EN-02 119,98 €,
 * 28.09. WB-03 143,06 €), `action()` hätte ihn über `value` mitgezählt. Gleiche Regel wie `kauf_klick` im Python-Original.
 */
export function kaufWertKlick(row: MetaInsightRow): number {
  const a = (row.action_values || []).find((x) => x.action_type === "purchase");
  return a ? n(a["7d_click"]) : 0;
}

// ── Post-Purchase-Upsell und Cross-Sell ──────────────────────────────────────
// Der Upsell (Alpenquell: App „Post Purchase Upsell Hero“, Klangwerk: Order-Edit nach dem Checkout) wird nach dem Checkout
// auf dieselbe Shopify-Bestellung gebucht. Meta meldet den Kaufwert beim Checkout, also VOR dem Upsell (Befund
// 30.09.2026: #9836 81,97 € = 63,97 + 18; 03.10.2026: #9913 51,98 € = 33,98 + 18). Seit Stufe 2 kommt der Wert vor
// Upsell zuerst aus den Daten (Shopify Order-Edit-Agreements, Positions-IDs, discountedTotal), dann aus den
// Upsell-Regeln des Kunden (Settings), zuletzt aus dem Listenpreis der nachträglichen Positionen. Nichts davon ist
// mehr Alpenquell-spezifisch im Code.

export { POSITION_ID_SCHRITT } from "@/services/tagesreport-settings";

/** Was der Kunde über sein Upsell-Setup weiß, aus den Settings */
export interface UpsellErkennung {
  regeln: UpsellRegel[];
  /** Abstand der Positions-IDs innerhalb eines Checkouts */
  schritt: number;
  wertBasis: MetaWertBasis;
}

export const UPSELL_OHNE_REGELN: UpsellErkennung = { regeln: [], schritt: POSITION_ID_SCHRITT, wertBasis: "auto" };

export function upsellErkennungAus(s: Pick<TagesreportSettings, "upsellRegeln" | "positionsIdSchritt" | "metaWertBasis">): UpsellErkennung {
  return { regeln: s.upsellRegeln ?? [], schritt: s.positionsIdSchritt || POSITION_ID_SCHRITT, wertBasis: s.metaWertBasis ?? "auto" };
}

/**
 * Positionen, die erst nach dem Checkout auf die Bestellung kamen, über die Lücke in den Positions-IDs. Shopify legt
 * die Positionen eines Checkouts in einem Zug an, ihre IDs liegen genau `schritt` auseinander; eine später gebuchte
 * Position hat eine deutlich höhere ID (#9836: 134 Schritte, #9913: 21 Schritte, Klangwerk #1075: 70 Schritte). Alles ab
 * der ersten Lücke gilt als nachträglich. Ohne numerische Positions-IDs (Ersatzdetail) leer.
 */
export function nachtraeglicheIds(ids: Array<string | number | null | undefined>, schritt = POSITION_ID_SCHRITT): Set<string> {
  const nums = ids.map((x) => String(x ?? "")).filter((x) => /^\d+$/.test(x)).sort((a, b) => Number(a) - Number(b));
  for (let i = 1; i < nums.length; i++) {
    if (Number(nums[i]) - Number(nums[i - 1]) !== schritt) return new Set(nums.slice(i));
  }
  return new Set();
}

export function upsellPositionen(d: VenonOrderDetail | undefined, schritt = POSITION_ID_SCHRITT): VenonLineItem[] {
  const lis = d?.line_items || [];
  const spaet = nachtraeglicheIds(lis.map((li) => li.id), schritt);
  return lis.filter((li) => spaet.has(String(li.id ?? ""))).sort((a, b) => Number(a.id) - Number(b.id));
}

/**
 * Was eine Upsell-Position laut Upsell-Regeln des Kunden kostet, null wenn keine Regel passt. Die Regel greift über
 * ein Teilstück des Titels (Groß- und Kleinschreibung egal, kein Markenfilter). Mit `preis` und `jeStueckAbZwei`
 * ein fester Preis je Menge, mit `rabattSatz` der Listenpreis minus Rabatt.
 */
export function upsellPreis(li: VenonLineItem, regeln: UpsellRegel[]): number | null {
  const menge = Math.trunc(n(li.quantity));
  const titel = String(li.title ?? "").toLowerCase();
  if (menge <= 0) return null;
  const regel = regeln.find((r) => r.titelMuster && titel.includes(r.titelMuster.toLowerCase()));
  if (!regel) return null;
  if (menge >= 2 && regel.jeStueckAbZwei !== undefined) return regel.jeStueckAbZwei * menge;
  if (regel.preis !== undefined) return menge === 1 ? regel.preis : regel.preis * menge;
  if (regel.rabattSatz !== undefined) return n(li.sale_price) * (1 - regel.rabattSatz) * menge;
  return null;
}

/**
 * Bestellwert vor dem Upsell aus dem Venon-Kostenaufriss: nachträgliche Positionen über die ID-Lücke, Preis je
 * Position aus den Regeln. null ohne nachträgliche Position oder wenn eine Position keine Regel hat (kein Preis
 * erfunden; dann greift der Listenpreis-Kandidat aus `metaWertKandidaten`).
 * Geprüft an Metas Werten: #9832 160,47 − 40,49 = 119,98, #9857 161,05 − 17,99 = 143,06, #9913 51,98 − 18 = 33,98.
 */
export function wertVorUpsell(d: VenonOrderDetail | undefined, brutto: number, grenze: number, regeln: UpsellRegel[], schritt = POSITION_ID_SCHRITT): number | null {
  const pos = upsellPositionen(d, schritt);
  if (pos.length === 0) return null;
  const preise = pos.map((li) => upsellPreis(li, regeln));
  if (preise.some((x) => x === null)) return null;
  const vor = brutto - preise.reduce((a: number, x) => a + (x ?? 0), 0);
  return vor >= grenze ? vor : null;
}

/** Datenquellen zu einer Bestellung für die Wertsuche */
export interface BestellWertQuelle {
  /** Venon-Kostenaufriss (oder der aus Shopify gebaute der vorläufigen Bestellung) */
  detail?: VenonOrderDetail;
  /** Die Shopify-Bestellung direkt, wenn Shopify verbunden ist */
  shopify?: ShopifyOrder;
}

const cent = (x: number) => Math.round(x * 100) / 100;

/**
 * Die Werte, mit denen eine Bestellung eine Meta-Meldung erklären darf, in dieser Reihenfolge (erste belastbare
 * Quelle zuerst, der Rang entscheidet bei mehreren Lösungen):
 *  (a) Shopify: Checkout-Wert = brutto minus Σ Order-Edit-Nachträge (das ist der Wert, den der Pixel meldet). Ohne
 *      Agreements, aber mit Lücke in den Positions-IDs: brutto minus Zeilensumme nach Rabatt der späten Positionen.
 *  (b) Venon-Aufriss: ID-Lücke plus Upsell-Regeln des Kunden; ohne passende Regel kein erfundener Rabatt, sondern
 *      brutto minus Listenpreis der späten Positionen als Kandidat.
 *  (c) der volle Bestellwert.
 *  Bei Wertbasis `auto` zusätzlich jeder Wert ohne Versand (Pixel ohne Versand), bei `ohneVersand` nur diese.
 * Doppelte Werte fallen weg, Werte unter der Kleinstgrenze auch. Ohne Daten bleibt der volle Wert.
 */
export function metaWertKandidaten(brutto: number, q: BestellWertQuelle, e: UpsellErkennung, grenze: number): number[] {
  const roh: number[] = [];
  const so = q.shopify;
  if (so) {
    if (so.nachtraegeBetrag > 0.005) roh.push(brutto - so.nachtraegeBetrag);
    else {
      const spaet = nachtraeglicheIds(so.artikel.map((a) => a.id), e.schritt);
      if (spaet.size > 0) roh.push(brutto - so.artikel.filter((a) => spaet.has(a.id)).reduce((a, x) => a + n(x.rabattiertGesamt), 0));
    }
  }
  if (q.detail) {
    const regelWert = wertVorUpsell(q.detail, brutto, grenze, e.regeln, e.schritt);
    if (regelWert !== null) roh.push(regelWert);
    else {
      const pos = upsellPositionen(q.detail, e.schritt);
      if (pos.length > 0) roh.push(brutto - pos.reduce((a, li) => a + n(li.sale_price) * n(li.quantity), 0));
    }
  }
  roh.push(brutto);
  const versand = so ? n(so.versand) : 0;
  const mitVersand = e.wertBasis !== "ohneVersand" || versand <= 0;
  const ohneVersand = e.wertBasis !== "brutto" && versand > 0 ? roh.map((w) => w - versand) : [];
  const alle = [...(mitVersand ? roh : []), ...ohneVersand].map(cent).filter((w) => w >= grenze && w > 0);
  return [...new Set(alle)];
}

// ── Tagesfenster in der Zone des Shops ───────────────────────────────────────

/**
 * Venon /orders liefert Zeitstempel in UTC und filtert den Zeitraum nach UTC-Tagen; attribution/orders führt lokale
 * Zeit. Eine Bestellung um 00:30 lokal (22:30 UTC am Vortag) fehlte deshalb im UTC-Tag oder zählte am falschen Tag
 * (Audit P1-4). Deshalb: /orders für D−1 bis D+1 ziehen, hier in die Zone des Shops umrechnen und nach dem lokalen Tag
 * filtern. Danach führen alle Bestellungen lokale Zeit, und `nachgetragen` übernimmt keinen UTC-Stempel mehr.
 */
export function venonOrdersImTag(ordersUtc: VenonOrder[], day: string, zeitzone: string): VenonOrder[] {
  const gesehen = new Set<string>();
  const out: VenonOrder[] = [];
  for (const o of ordersUtc) {
    const lokal = utcNachZone(o.order_timestamp, zeitzone);
    if (tagVon(lokal) !== day || gesehen.has(String(o.id))) continue;
    gesehen.add(String(o.id));
    out.push({ ...o, order_timestamp: lokal });
  }
  return out;
}

/** Venons attribution/orders (lokale Zeit) auf den Tag beschränken, jede Bestell-ID einmal. */
export function attributedImTag<T extends { order_id: string; order_timestamp: string }>(orders: T[], day: string): T[] {
  const gesehen = new Set<string>();
  return orders.filter((o) => {
    if (tagVon(o.order_timestamp) !== day || gesehen.has(String(o.order_id))) return false;
    gesehen.add(String(o.order_id));
    return true;
  });
}

/**
 * Testbestellungen aus dem Venon-Pfad nehmen (Audit P2-9): Shopify kennt das `test`-Flag, Venon nicht. Mit verbundenem
 * Shopify fallen Bestellungen heraus, deren Nummer oder ID Shopify als Test führt. Gibt die entfernten Nummern zurück.
 */
export function ohneTestbestellungen(orders: VenonOrder[], testNrs: Set<string>, testIds: Set<string>): { orders: VenonOrder[]; entfernt: string[] } {
  const entfernt: string[] = [];
  const rest = orders.filter((o) => {
    const test = testNrs.has(o.order_number) || testIds.has(String(o.id));
    if (test) entfernt.push(o.order_number);
    return !test;
  });
  return { orders: rest, entfernt };
}

// ── Bestelluniversum: Shopify ∪ Venon ────────────────────────────────────────

export interface BestellUniversum {
  /** Venons Bestellungen plus die, die nur Shopify kennt (als `vorlaeufig` markiert) */
  orders: VenonOrder[];
  /** Kostenaufriss der vorläufigen Bestellungen aus den Shopify-Positionen */
  details: Map<string, VenonOrderDetail>;
  /** Bestellnummern der vorläufigen Bestellungen */
  vorlaeufig: string[];
}

/** Shopify-ID ohne gid-Präfix, so wie Venon die Bestell-ID führt */
export function shopifyIdNumerisch(id: string): string {
  return id.split("/").pop() || id;
}

/**
 * Das Bestelluniversum des Tages ist die Vereinigung Shopify ∪ Venon je Bestellnummer (Shopify ist die Wahrheit über
 * Käufe). Venon hängt Stunden nach: eine Bestellung, die Shopify schon führt und Venon noch nicht, läuft als
 * vorläufige Bestellung mit, Netto über die Shopify-Steuer und COGS aus Shopifys Einkaufspreis (sonst
 * `wareneinsatzSatz`), gleiche Logik wie `shopifyAlsQuelle`. Sobald Venon die Bestellung führt, gelten Venons Zahlen.
 * So spielt die Bestellung in Belegung, Shopify-Journey und UTM-Stufe mit und zählt trotzdem nie doppelt.
 * Gleiche Regel wie `shopify_ergaenzen` im Python-Original; anders als dort kommen auch Kleinstbestellungen mit, damit
 * jede Shopify-Bestellung genau einmal im Universum steht (`nurShopify` bleibt leer).
 *
 * `zeitstempelZone`: Zone der Zeitstempel in `orders`. Venon /orders führt UTC, deshalb mit Venon "UTC".
 */
export function bestellUniversum(
  orders: VenonOrder[],
  shopifyOrders: ShopifyOrder[],
  opts: { wareneinsatzSatz: number; zeitstempelZone: string },
): BestellUniversum {
  const nrs = new Set(orders.map((o) => o.order_number));
  const ids = new Set(orders.map((o) => String(o.id)));
  const fehlende = shopifyOrders.filter((so) => !so.test && !nrs.has(so.nr) && !ids.has(shopifyIdNumerisch(so.id)));
  if (fehlende.length === 0) return { orders, details: new Map(), vorlaeufig: [] };
  const q = shopifyAlsQuelle(fehlende, { zeitzone: opts.zeitstempelZone, wareneinsatzSatz: opts.wareneinsatzSatz, spend: 0 });
  const details = new Map<string, VenonOrderDetail>();
  const neue: VenonOrder[] = q.orders.map((o) => {
    const id = shopifyIdNumerisch(o.id);
    const d = q.details.get(o.id);
    if (d) details.set(id, { ...d, order: { ...d.order, id } });
    return { ...o, id, vorlaeufig: true };
  });
  return { orders: [...orders, ...neue], details, vorlaeufig: neue.map((o) => o.order_number) };
}

// ── Venon-Zuordnung ohne Anzeige ─────────────────────────────────────────────

/**
 * Venon zählt eine Bestellung für Meta, kennt aber keine Anzeige (attribution/ads führt sie nicht): dann nennt die
 * UTM der Bestellung die Anzeige. Setzt `orderToAd` und `orderToAdId` für diese Bestellungen und gibt ihre IDs zurück.
 * Ohne Anzeige würde die Bestellung in den Summen zählen, aber bei keiner Anzeige, und Stufe 1 der Belegung könnte
 * Metas Meldung für diese Anzeige nicht durch die eigene Venon-Bestellung erklären.
 * Gleiche Regel wie im Python-Original (`auswerten`, Block „Venon zählt die Bestellung für Meta, kennt aber keine Anzeige“).
 */
export function anzeigeAusBestellUtm(
  metaOrders: VenonAttributedOrder[],
  bestellUtm: Map<string, BestellUtm>,
  metaRows: MetaInsightRow[],
  orderToAd: Map<string, string>,
  orderToAdId: Map<string, string>,
): string[] {
  const aufgeloest: string[] = [];
  for (const o of metaOrders) {
    const id = String(o.order_id);
    if (orderToAdId.has(id)) continue;
    const u = bestellUtm.get(o.order_number);
    if (!u || !istMetaUtm(u)) continue;
    const z = anzeigeZuUtm(u, metaRows);
    orderToAd.set(id, z.anzeige);
    if (z.adId) {
      orderToAdId.set(id, z.adId);
      aufgeloest.push(id);
    }
  }
  return aufgeloest;
}

// ── Subset-Sum über Cent-Beträge ─────────────────────────────────────────────

/** Toleranz der Wertsuche: Metas Bestellwert trifft den Shop-Wert auf 5 Cent genau (Rundung des Pixels) */
export const SUCH_TOLERANZ_CENT = 5;

const INF = 0x3fffffff;

/**
 * Wählt aus `pool` höchstens `maxAnzahl` Bestellungen, deren Werte zusammen mit je einem Wert aus jeder festen Menge
 * `fest` das Ziel auf ± SUCH_TOLERANZ_CENT treffen. Jede Bestellung bringt mehrere mögliche Werte mit (vor Upsell,
 * voll, ohne Versand), genau einer davon zählt.
 *
 * Dynamisches Programm über (Anzahl, Summe) mit Obergrenze Ziel + Toleranz, statt aller Kombinationen (C(300, 8),
 * Audit P2-6). Der Pool kommt nach Rang sortiert; eine Summe wird nur beim ersten Erreichen belegt, dadurch ist der
 * Pfad gültig (jede Bestellung höchstens einmal) und die Lösung bevorzugt die bestplatzierten Bestellungen (der
 * schlechteste Rang in der Lösung ist so klein wie möglich). Bei mehreren Lösungen gewinnt die mit den meisten
 * Bestellungen, dann die näher am Ziel. Leere Liste, wenn nichts passt.
 */
export function subsetSumme(pool: Array<{ id: string; werte: number[] }>, fest: number[][], ziel: number, maxAnzahl: number, toleranz = SUCH_TOLERANZ_CENT): string[] {
  const T = ziel + toleranz;
  if (T < 0 || maxAnzahl <= 0) return [];
  // Feste Mitglieder: alle Kombinationen ihrer Werte als Startsummen
  let start = new Set<number>([0]);
  for (const werte of fest) {
    const neu = new Set<number>();
    for (const s of start) for (const w of werte) if (s + w <= T) neu.add(s + w);
    start = neu;
    if (start.size === 0) return [];
  }
  const K = Math.max(0, Math.min(maxAnzahl, pool.length));
  if (K === 0) return [];
  // erreicht[k][s] = Index der Bestellung, die (k, s) zuerst erreicht hat, plus 1 (0 = nicht erreicht); fuer[k][s] = ihr Wert
  const erreicht: Int32Array[] = [];
  const fuer: Int32Array[] = [];
  const listen: number[][] = [];
  for (let k = 0; k <= K; k++) {
    erreicht.push(new Int32Array(T + 1));
    fuer.push(new Int32Array(T + 1));
    listen.push([]);
  }
  for (const s of start) {
    erreicht[0][s] = INF;
    listen[0].push(s);
  }
  for (let i = 0; i < pool.length; i++) {
    const werte = pool[i].werte.filter((w) => w > 0 && w <= T);
    if (werte.length === 0) continue;
    for (let k = Math.min(i + 1, K); k >= 1; k--) {
      const vorher = listen[k - 1];
      const ziele = erreicht[k];
      for (let j = 0; j < vorher.length; j++) {
        const s = vorher[j];
        for (const w of werte) {
          const ns = s + w;
          if (ns > T || ziele[ns] !== 0) continue;
          ziele[ns] = i + 1;
          fuer[k][ns] = w;
          listen[k].push(ns);
        }
      }
    }
  }
  // Beste Lösung: meiste Bestellungen, dann näher am Ziel
  for (let k = K; k >= 1; k--) {
    let bestes = -1;
    for (let d = 0; d <= toleranz; d++) {
      for (const s of d === 0 ? [ziel] : [ziel - d, ziel + d]) {
        if (s >= 0 && s <= T && erreicht[k][s] !== 0) {
          bestes = s;
          break;
        }
      }
      if (bestes >= 0) break;
    }
    if (bestes < 0) continue;
    const ids: string[] = [];
    let s = bestes;
    for (let kk = k; kk >= 1; kk--) {
      const i = erreicht[kk][s] - 1;
      ids.push(pool[i].id);
      s -= fuer[kk][s];
    }
    return ids.reverse();
  }
  return [];
}

// ── Abgleich Meta gegen Shopify ──────────────────────────────────────────────

export interface MetaBelegung {
  /** Bestellungen, die eine Meta-Meldung über den Bestellwert belegt (Beleg `meta`) */
  nachgetragen: { order: VenonAttributedOrder; anzeige: string; adId: string }[];
  /** Meta-Käufe im Klick-Fenster ohne jeden Beleg */
  offen: number;
}

/**
 * Käufe, die Meta im Klick-Fenster meldet, Venon aber keiner Anzeige zuordnet (meist Kauf ohne Consent).
 * Vorgabe 12.09.2026: Es zählt, was wirklich über die Ads kam, nicht die Schnittmenge beider Quellen.
 * Meta liefert je Anzeige Anzahl und Bestellwert, keine Bestellnummer. Meldet Meta für eine Anzeige mehr Käufe,
 * als Venon ihr zuordnet, wird der Bestellwert unter den echten Shop-Bestellungen des Tages gesucht, die noch an
 * keiner Anzeige hängen (Summe auf 5 Cent genau). Ohne Treffer wird nichts nachgetragen, `offen` zählt die Differenz.
 *
 * Metas Wert ist der Bestellwert VOR dem Post-Purchase-Upsell (Befund 30.09.2026): hat eine Bestellung einen erkannten
 * Upsell, gilt in allen drei Stufen zuerst ihr Wert vor Upsell, dann der volle Wert. Sonst verdeckte #9836
 * (81,97 = 63,97 + 18) am 26.09. den zweiten Kauf #9834 von WB-02-A, und #9913 (51,98 = 33,98 + 18) am 03.10. blieb
 * für PL-02 unbelegt. Nur Klick-Fenster, View-Käufe zählen nicht.
 * Gleiche Logik wie `meta_bestaetigt_ohne_venon` im Python-Original.
 */
export function metaBestaetigtOhneVenon(
  metaRows: MetaInsightRow[],
  orders: VenonOrder[],
  /** Bestell-IDs, die Venon schon einer Meta-Anzeige zuordnet (echte Bestellungen des Tages, jede genau einmal) */
  metaIds: Set<string>,
  orderToAdId: Map<string, string>,
  /** Kleinstbestellungsgrenze brutto, darunter zählt nichts */
  grenze: number,
  /** Kostenaufriss je Bestell-ID, daraus die Upsell-Positionen. Ohne Aufriss gilt der volle Bestellwert */
  details: Map<string, VenonOrderDetail> = new Map(),
  /** UTM der Bestellung je Bestellnummer, entscheidet bei gleichem Bestellwert (siehe Rang) */
  bestellUtm: Map<string, BestellUtm> = new Map(),
  /** Bestell-IDs, deren Shopify-Journey als letzten Besuch Meta nennt, entscheidet bei gleichem Bestellwert (siehe Rang) */
  journeyMeta: Set<string> = new Set(),
  /** Upsell-Setup des Kunden und die Shopify-Bestellungen je numerischer Bestell-ID (Stufe 2) */
  opts: { upsell?: UpsellErkennung; shopify?: Map<string, ShopifyOrder> } = {},
): MetaBelegung {
  const upsell = opts.upsell ?? UPSELL_OHNE_REGELN;
  const preis = new Map(orders.map((o) => [String(o.id), n(o.total_price)]));
  /** Die Werte, mit denen eine Bestellung eine Meta-Meldung erklären darf, siehe metaWertKandidaten */
  const kandidaten = new Map<string, number[]>();
  for (const [id, p] of preis) {
    const k = metaWertKandidaten(p, { detail: details.get(id), shopify: opts.shopify?.get(id) }, upsell, grenze);
    kandidaten.set(id, k.length > 0 ? k : [p]);
  }
  const werte = (id: string): number[] => kandidaten.get(id) ?? [preis.get(id) ?? 0];
  // Jede Shopify-Bestellung darf genau einmal zählen. Zwei Töpfe, jede ID in genau einem:
  //   venonFrei: schon gezählt (Venon-Zuordnung), noch keiner Meta-Meldung zugeordnet
  //   frei:      echte Shop-Bestellungen ohne jede Zuordnung
  const venonFrei = new Set([...metaIds].filter((id) => preis.has(id)));
  const frei = orders.filter((o) => n(o.total_price) >= grenze && !metaIds.has(String(o.id)));
  const nrVon = new Map(orders.map((o) => [String(o.id), o.order_number]));
  const nachgetragen: MetaBelegung["nachgetragen"] = [];
  let offen = 0;
  const inCent = (id: string): number[] => werte(id).map((w) => Math.round(w * 100));

  // 1) Metas Meldung zuerst durch die eigene Anzeige erklären (Venon-Zuordnung, gleiche Anzeige), und zwar für ALLE
  //    Anzeigen, bevor irgendeine Meldung über den Betrag erklärt wird. Sonst nimmt eine früher gelistete Anzeige einer
  //    anderen deren Venon-Bestellung weg (23.09.2026: NA-03 nahm #9815 von NA-11). Gleiche Regel wie im Python-Original.
  const eigeneJeAd = new Map<string, string[]>();
  for (const r of metaRows) {
    const k = Math.round(actionWindow(r, "purchase", "7d_click"));
    if (k <= 0) continue;
    const eigene = [...venonFrei].filter((oid) => orderToAdId.get(oid) === r.ad_id).sort().slice(0, k);
    eigeneJeAd.set(r.ad_id, eigene);
    for (const oid of eigene) venonFrei.delete(oid);
  }
  for (const r of metaRows) {
    const k = Math.round(actionWindow(r, "purchase", "7d_click"));
    if (k <= 0) continue;
    const wert = kaufWertKlick(r);
    const eigene = eigeneJeAd.get(r.ad_id) ?? [];
    let fehlt = k - eigene.length;
    if (fehlt <= 0) continue;
    // Rang bei gleich teuren Bestellungen, in Stufe 2 und 3: zuerst die, deren UTM auf genau diese Anzeige zeigt (0),
    // dann die mit Shopify-Journey Meta (1), dann sonstige Meta-UTM (2), zuletzt alles ohne Meta-Bezug (3). Sonst würde
    // ein gleich teurer Kauf ohne Meta-Bezug belegt und die Bestellung mit Journey oder UTM käme in ihrer Stufe noch
    // dazu (Doppelzählung). Ohne UTM- und Journey-Daten bleibt die Reihenfolge stabil nach ID.
    const rang = (oid: string): number => {
      const u = bestellUtm.get(nrVon.get(oid) ?? "");
      const metaUtm = istMetaUtm(u);
      if (metaUtm && (u?.content ?? "").trim() === (r.ad_name ?? "").trim()) return 0;
      if (journeyMeta.has(oid)) return 1;
      if (metaUtm) return 2;
      return 3;
    };
    const nachRang = (a: string, b: string) => rang(a) - rang(b) || a.localeCompare(b);
    // Ziel ist immer Metas voller Wert. Die eigenen Bestellungen der Anzeige sind feste Mitglieder der Lösung (mit allen
    // ihren Kandidatenwerten), die Suche ergänzt nur noch die fehlenden Bestellungen. Vorher stand hier
    // `ziele = [rest, wert]`: mit dem vollen Wert konnte eine fremde Bestellung belegt werden, obwohl die eigene den
    // Wert schon zum Teil erklärte, und war der Rest nahe 0, wurde trotzdem mit dem vollen Wert gesucht (Audit P2-8).
    const zielCent = Math.round(wert * 100);
    const fest: number[][] = eigene.map(inCent);
    // 2) Dann durch schon gezählte Bestellungen anderer Anzeigen (Venon sieht den letzten Klick woanders):
    //    gleicher Kauf, nur andere Anzeige, darf NICHT noch einmal zählen
    const erklaert = subsetSumme([...venonFrei].sort(nachRang).map((oid) => ({ id: oid, werte: inCent(oid) })), fest, zielCent, fehlt);
    for (const oid of erklaert) venonFrei.delete(oid);
    fehlt -= erklaert.length;
    if (fehlt <= 0) continue;
    // 3) Erst jetzt neue Shopify-Bestellungen ohne Zuordnung belegen, in der Reihenfolge des Rangs (stabil sortiert,
    //    also ohne Daten wie bisher). Gleiche Regel wie im Python-Original, dort ohne die Journey-Stufe.
    //    Stabil nach Rang sortiert (gleicher Rang in der Reihenfolge von Venon /orders, neueste zuerst), wie vor Stufe 2:
    //    so bleiben die Zuordnungen der nachgerechneten Tage exakt.
    const pool = [...frei].sort((a, b) => rang(String(a.id)) - rang(String(b.id)));
    const trefferIds = new Set(subsetSumme(pool.map((o) => ({ id: String(o.id), werte: inCent(String(o.id)) })), [...fest, ...erklaert.map(inCent)], zielCent, fehlt));
    const treffer = pool.filter((o) => trefferIds.has(String(o.id)));
    for (const o of treffer) {
      frei.splice(frei.indexOf(o), 1);
      nachgetragen.push({
        order: {
          order_id: String(o.id), order_number: o.order_number, order_timestamp: o.order_timestamp,
          total_price: o.total_price, is_first_customer_order: o.is_first_customer_order,
        },
        anzeige: r.ad_name, adId: r.ad_id,
      });
    }
    offen += fehlt - treffer.length;
  }
  return { nachgetragen, offen };
}

// ── Invarianten ──────────────────────────────────────────────────────────────

export interface InvariantenEingabe {
  nMeta: number;
  /** Konto-Spend laut Meta Insights */
  spend: number;
  metaBestellwert: number;
  metaDb1: number;
  nMetaNurMeta: number;
  zuordnungKlick: number;
  metaPurchasesKlick: number;
  metaOffen: number;
  ads: Array<{ adId: string; anzeige: string; spend: number; alt: boolean; conversions: number; bestellwert: number; db1: number }>;
  kampagnen: Array<{ name: string; spend: number }>;
  /** Unabhängig gezählt: Meta-Bestellungen, die an keiner Anzeige hängen (kein Eintrag in orderToAdId) */
  ohneAnzeige: { anzahl: number; bestellwert: number; db1: number };
  /** Shopify-Bestellungen, die nicht im Bestelluniversum stehen; null ohne Shopify */
  nurShopify: string[] | null;
  /** Meta-Bestellungen ohne Kostenaufriss mit Positions-IDs (Ersatzdetail, zum Beispiel nach Venon 429) */
  ohneDetail: string[];
  /** Invariante 8: Währung des Werbekontos und des Shops, null wenn unbekannt */
  waehrungKonto?: string | null;
  waehrungShop?: string | null;
  /** Invariante 9: der Tag und die Zeitstempel (lokal) aller Meta-Bestellungen */
  tag?: string;
  metaZeiten?: string[];
}

export interface InvariantenErgebnis {
  warnungen: string[];
  /** true, wenn für eine Meta-Bestellung der Kostenaufriss fehlt: Upsell-Erkennung und DB1 nicht belastbar */
  unvollstaendig: boolean;
}

const eurText = (x: number) => `${x.toFixed(2).replace(".", ",")} €`;

/**
 * Prüfungen am Ende der Zählung. Eine Verletzung ist kein Abbruch (die harten Invarianten werfen weiter in
 * buildTagesreport), sondern eine Warnung im Report, damit ein falsch zählender Tag auffällt statt still durchzulaufen.
 *  (a) Σ Conversions je Anzeige + Bestellungen ohne Anzeige = nMeta
 *  (b) Σ Bestellwert und Σ DB1 je Anzeige + Rest = Gesamt (± 0,01)
 *  (c) nachgetragen + zuordnungKlick ≤ metaPurchasesKlick und metaOffen ≥ 0
 *  (d) Σ Kampagnen-Spend = Konto-Spend ± 0,01 (alte Anzeigen aus Venon stehen nicht in den Kampagnen)
 *  (e) nurShopify leer (jede Shopify-Bestellung steht im Bestelluniversum)
 *  (f) für jede Meta-Bestellung ein Kostenaufriss mit Positions-IDs, sonst `unvollstaendig`
 *  (g) Währung des Werbekontos = Währung des Shops (Invariante 8), sonst trifft keine Wertsuche
 *  (h) alle Zeiten der Meta-Liste liegen im lokalen Tag (Invariante 9)
 */
export function pruefeInvarianten(e: InvariantenEingabe): InvariantenErgebnis {
  const warnungen: string[] = [];
  const nahe = (a: number, b: number, eps = 0.01) => Math.abs(a - b) <= eps + 1e-9;
  const sumAds = (f: (a: InvariantenEingabe["ads"][number]) => number) => e.ads.reduce((s, a) => s + f(a), 0);

  const convJeAnzeige = sumAds((a) => a.conversions);
  if (convJeAnzeige + e.ohneAnzeige.anzahl !== e.nMeta) {
    warnungen.push(`Invariante (a) verletzt: Σ Conversions je Anzeige ${convJeAnzeige} + ohne Anzeige ${e.ohneAnzeige.anzahl} ≠ nMeta ${e.nMeta}.`);
  }
  const wertJeAnzeige = sumAds((a) => a.bestellwert);
  if (!nahe(wertJeAnzeige + e.ohneAnzeige.bestellwert, e.metaBestellwert)) {
    warnungen.push(`Invariante (b) verletzt: Σ Bestellwert je Anzeige ${eurText(wertJeAnzeige)} + Rest ${eurText(e.ohneAnzeige.bestellwert)} ≠ ${eurText(e.metaBestellwert)}.`);
  }
  const db1JeAnzeige = sumAds((a) => a.db1);
  if (!nahe(db1JeAnzeige + e.ohneAnzeige.db1, e.metaDb1)) {
    warnungen.push(`Invariante (b) verletzt: Σ DB1 je Anzeige ${eurText(db1JeAnzeige)} + Rest ${eurText(e.ohneAnzeige.db1)} ≠ ${eurText(e.metaDb1)}.`);
  }
  if (e.nMetaNurMeta + e.zuordnungKlick > Math.round(e.metaPurchasesKlick) + 1e-9) {
    warnungen.push(`Invariante (c) verletzt: nachgetragen ${e.nMetaNurMeta} + Klick ${e.zuordnungKlick} > Metas Klick-Käufe ${Math.round(e.metaPurchasesKlick)}.`);
  }
  if (e.metaOffen < 0) warnungen.push(`Invariante (c) verletzt: metaOffen ${e.metaOffen} < 0.`);
  // Alte Anzeigen aus Venon (ohne Auslieferung am Tag) stehen seit Stufe 2 nicht mehr in den Kampagnen (P2-10),
  // ihr Spend läuft getrennt als `altAnzeigenSpend`
  const kampagnenSpend = e.kampagnen.reduce((s, k) => s + k.spend, 0);
  if (!nahe(kampagnenSpend, e.spend)) {
    warnungen.push(`Invariante (d) verletzt: Σ Kampagnen-Spend ${eurText(kampagnenSpend)} ≠ Konto-Spend ${eurText(e.spend)}.`);
  }
  if (e.nurShopify && e.nurShopify.length > 0) {
    warnungen.push(`Invariante (e) verletzt: Shopify-Bestellungen ohne Eintrag im Bestelluniversum: ${e.nurShopify.join(", ")}.`);
  }
  if (e.waehrungKonto && e.waehrungShop && e.waehrungKonto.toUpperCase() !== e.waehrungShop.toUpperCase()) {
    warnungen.push(`Invariante (g) verletzt: Währung des Werbekontos ${e.waehrungKonto} ≠ Währung des Shops ${e.waehrungShop}. Metas Bestellwerte sind nicht vergleichbar, keine Wertsuche.`);
  }
  if (e.tag && e.metaZeiten) {
    const fremd = e.metaZeiten.filter((z) => z.slice(0, 10) !== e.tag);
    if (fremd.length > 0) warnungen.push(`Invariante (h) verletzt: ${fremd.length} Meta-Bestellung(en) mit Zeit außerhalb des Tages ${e.tag} (${fremd.slice(0, 3).join(", ")}).`);
  }
  const unvollstaendig = e.ohneDetail.length > 0;
  if (unvollstaendig) {
    warnungen.push(`Upsell-Erkennung unvollständig: kein Kostenaufriss mit Positions-IDs für ${e.ohneDetail.join(", ")}. Der Report wird nicht als final gespeichert.`);
  }
  return { warnungen, unvollstaendig };
}

/** Ein Kostenaufriss zählt als vollständig, wenn er echte Positionen führt (nicht das Ersatzdetail ohne Positions-IDs). */
export function detailVollstaendig(d: VenonOrderDetail | undefined): boolean {
  return !!d && (d.line_items || []).length > 0 && (d.line_items || []).every((li) => String(li.id ?? "") !== "");
}
