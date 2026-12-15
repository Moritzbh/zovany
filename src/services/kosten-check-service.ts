/**
 * KOSTEN-CHECK · Stimmen die Kosten, mit denen Venon und der Tagesreport den Gewinn rechnen?
 *
 * Mit Venon: Venons Kosten lesen (Einkaufsregeln, Rückfall, Zahlungsarten, Versandprofile, Katalog, Produkte und
 * Bestellungen der letzten 30 Tage) und gegen Shopify (Einkaufspreis je Variante, Positionen der Bestellungen) und die
 * gespeicherten Tagesreports (Positionen mit product_cost null) abgleichen.
 * Ohne Venon: das eigene Kostenmodell (ShopifyConnection.settings) und verkaufte Varianten ohne Einkaufspreis.
 *
 * Schreiben: nur Einkaufspreise über POST /v1/cost/cogs/bulk, nur auf Klick, nur mit dem Schlüssel mit cost:write
 * (VenonConnection.costKey). Danach wird zurückgelesen. Venon setzt den neuen Wert ab jetzt (Beginn der Periode ist
 * laut OpenAPI immer „jetzt“), ältere Bestellungen behalten ihren Einkauf.
 *
 * Wirkung je Befund: um so viel liegt der Gewinn in den letzten 30 Tagen zu hoch, gerechnet aus echten Positionen oder
 * Bestellungen. Wo das nicht geht, null. Keine Schätzwerte.
 */
import { prisma } from "@/lib/prisma";
import { decryptToken } from "@/lib/token-encryption";
import { logAgencyActivity } from "@/lib/agency-activity";
import { getVenonCostKey } from "@/lib/venon-cost-key";
import {
  createVenonKostenClient,
  VenonKostenError,
  type FetchLike,
  type VenonBestellDetail,
  type VenonBestellung,
  type VenonCogsGlobal,
  type VenonCogsRegel,
  type VenonCogsScope,
  type VenonKatalogProdukt,
  type VenonProduktZeile,
  type VenonVersandprofilDetail,
  type VenonZahlart,
} from "@/lib/venon-kosten-api";
import { DEFAULT_SETTINGS, REPORT_TYPE, heuteIn, mergeSettings, tagVerschieben } from "@/services/tagesreport-service";
import type { Tagesreport, TagesreportSettings } from "@/types/tagesreport";
import type { KostenBefund, KostenCheck, KostenUebernahme, KostenUebernahmeErgebnis } from "@/types/kosten-check";

const n = (x: unknown): number => {
  const v = typeof x === "number" ? x : parseFloat(String(x ?? 0));
  return Number.isFinite(v) ? v : 0;
};
const r2 = (x: number): number => Math.round(x * 100) / 100;
const tagAlsDate = (tag: string): Date => new Date(`${tag}T00:00:00.000Z`);
const zahl = (x: number) => x.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const prozent = (x: number) => x.toLocaleString("de-DE", { maximumFractionDigits: 2 });

export class KostenCheckFehler extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "KostenCheckFehler";
  }
}

/** Position wie im Tagesreport (`position()` dort): Titel, bei echter Variante „ (Variante)“ dahinter. */
export function positionsName(titel: string, variante: string | null | undefined): string {
  return `${titel}${variante && variante !== "Default Title" ? ` (${variante})` : ""}`;
}

/** Menge einer Position aus dem Artikeltext einer Meta-Bestellung („2× Titel (Variante), 1× …“). */
function mengeAusArtikeltext(artikel: string, position: string): number | null {
  for (const teil of artikel.split(/,\s+(?=\d+×\s)/)) {
    const m = teil.match(/^(\d+)×\s(.+)$/);
    if (m && m[2].trim() === position.trim()) return Number(m[1]);
  }
  return null;
}

// ── Eingaben der reinen Prüfungen ───────────────────────────────────────────────────────────────────────────

export interface VenonKostenDaten {
  global: VenonCogsGlobal | null;
  regeln: VenonCogsScope[] | null;
  zahlarten: VenonZahlart[] | null;
  versandprofile: VenonVersandprofilDetail[] | null;
  katalog: VenonKatalogProdukt[] | null;
  produkte30: VenonProduktZeile[] | null;
  bestellungen30: VenonBestellung[] | null;
  /** frischer Kostenaufriss der Bestellungen, die gespeicherte Reports ohne Einkauf führen (Bestellnummer → Aufriss) */
  details?: Map<string, VenonBestellDetail>;
}

export interface ShopKostenDaten {
  verbunden: boolean;
  /** Shopify-Varianten-ID → Einkaufspreis und Name */
  varianten: Map<string, { unitCost: number | null; name: string }>;
  /** Positionen der Shopify-Bestellungen der letzten 30 Tage (ohne Stornos vor Versand) */
  positionen30: Array<{ nr: string; variantId: string | null; name: string; menge: number; unitCost: number | null; umsatz: number }>;
}

export interface KostenPruefEingabe {
  von: string;
  bis: string;
  settings: TagesreportSettings;
  /** Kostenmodell für diesen Kunden gespeichert (sonst gelten Standardwerte) */
  settingsEigen: boolean;
  reports30: Tagesreport[];
  shop: ShopKostenDaten;
}

interface KatalogVariante {
  variantId: string;
  productId: string;
  name: string;
  position: string;
  preis: number | null;
}

function katalogVarianten(katalog: VenonKatalogProdukt[]): KatalogVariante[] {
  return katalog.flatMap((p) =>
    (p.variants || []).map((v) => ({
      variantId: String(v.variant_id),
      productId: String(p.product_id),
      name: `${p.product_name}${v.variant_title && v.variant_title !== "Default Title" ? ` · ${v.variant_title}` : ""}`,
      position: positionsName(p.product_name, v.variant_title),
      preis: v.price ?? null,
    })),
  );
}

/** Einkauf je Stück laut Venon-Regel, null ohne Regel oder bei Regel „Shopify-Kosten“. */
function venonEk(regel: VenonCogsRegel | null, preis: number | null): number | null {
  if (!regel || regel.value === null) return null;
  if (regel.mode === "constant") return regel.value;
  if (regel.mode === "percent" && (regel.basis === null || regel.basis === "selling") && preis !== null) return (preis * regel.value) / 100;
  return null;
}

function kostenmodellBefund(e: KostenPruefEingabe, mitVenon: boolean): KostenBefund[] {
  const s = e.settings;
  const out: KostenBefund[] = [];
  const leer = { bestellungen30: null, beispiele: [], wirkung30: null, wirkungBasis: null, uebernehmbar: false, ziel: null };
  if (!e.settingsEigen) {
    out.push({
      id: "kostenmodell:standard", art: "kostenmodell", schwere: "mittel", objekt: "Kostenmodell",
      venonWert: null, shopifyWert: null,
      ...leer,
      vorschlag: `Für diesen Kunden ist kein eigenes Kostenmodell gespeichert. Seit Stufe 2 gelten dann neutrale Werte (Versand ${zahl(DEFAULT_SETTINGS.versandJeBestellung)}, Zahlungsgebühr ${prozent(DEFAULT_SETTINGS.gebuehrSatz * 100)} % plus ${zahl(DEFAULT_SETTINGS.gebuehrFix)}, MwSt. ${prozent(DEFAULT_SETTINGS.mwst * 100)} %), der DB1 ist damit zu hoch. Werte des Shops im Tagesreport unter Kostenmodell eintragen und speichern.`,
    });
  }
  if (s.versandJeBestellung <= 0) {
    out.push({ id: "kostenmodell:versand", art: "kostenmodell", schwere: "hoch", objekt: "Versand je Bestellung", venonWert: null, shopifyWert: 0, ...leer, vorschlag: "Versand je Bestellung im Kostenmodell steht auf 0. Echten Wert eintragen, sonst ist jeder DB1 zu hoch." });
  }
  if (s.gebuehrSatz <= 0 && s.gebuehrFix <= 0) {
    out.push({ id: "kostenmodell:gebuehr", art: "kostenmodell", schwere: "hoch", objekt: "Zahlungsgebühr", venonWert: null, shopifyWert: 0, ...leer, vorschlag: "Zahlungsgebühr im Kostenmodell steht auf 0. Satz und fixen Betrag je Bestellung eintragen." });
  }
  if (!mitVenon && (s.wareneinsatzSatz ?? 0) <= 0 && e.shop.positionen30.some((p) => p.unitCost === null)) {
    out.push({ id: "kostenmodell:wareneinsatz", art: "kostenmodell", schwere: "mittel", objekt: "Wareneinsatz-Satz", venonWert: null, shopifyWert: 0, ...leer, vorschlag: "Einige verkaufte Varianten haben in Shopify keinen Einkaufspreis und der Wareneinsatz-Satz steht auf 0. Einkaufspreise in Shopify pflegen (Kosten pro Artikel) oder den Satz im Kostenmodell setzen." });
  }
  return out;
}

/** Prüfungen mit Venon. Rein, damit sie sich mit einer Attrappe prüfen lassen. */
export function befundeMitVenon(v: VenonKostenDaten, e: KostenPruefEingabe): { befunde: KostenBefund[]; hinweise: string[] } {
  const befunde: KostenBefund[] = [];
  const hinweise: string[] = [];
  const s = e.settings;

  // ── Einkauf je Variante
  const regelVariante = new Map<string, VenonCogsScope>();
  const regelProdukt = new Map<string, VenonCogsScope>();
  for (const sc of v.regeln ?? []) {
    if (!sc.current) continue;
    if (sc.scope.variantId !== null && sc.scope.variantId !== undefined) regelVariante.set(String(sc.scope.variantId), sc);
    else if (sc.scope.productId !== null && sc.scope.productId !== undefined) regelProdukt.set(String(sc.scope.productId), sc);
  }
  const varianten = katalogVarianten(v.katalog ?? []);
  const nachPosition = new Map<string, KatalogVariante[]>();
  for (const kv of varianten) nachPosition.set(kv.position, [...(nachPosition.get(kv.position) ?? []), kv]);
  const produkte = new Map((v.produkte30 ?? []).filter((p) => p.variant_id).map((p) => [String(p.variant_id), p]));
  const shopPos = new Map<string, { menge: number; nrs: Set<string> }>();
  for (const p of e.shop.positionen30) {
    if (!p.variantId) continue;
    const x = shopPos.get(p.variantId) ?? { menge: 0, nrs: new Set<string>() };
    x.menge += p.menge;
    x.nrs.add(p.nr);
    shopPos.set(p.variantId, x);
  }
  const fallback = v.global?.fallbackPercent ?? null;
  const regelFuer = (kv: KatalogVariante) => regelVariante.get(kv.variantId) ?? regelProdukt.get(kv.productId) ?? null;

  // Positionen ohne Einkauf aus den gespeicherten Tagesreports (Venon product_cost null beim Ziehen)
  const reportOhneEk = new Map<string, Array<{ tag: string; nr: string; menge: number | null }>>(); // variantId → Positionen
  const veraltet: Array<{ tag: string; nr: string; kv: KatalogVariante; menge: number | null; ek: number | null; meta: boolean }> = [];
  const unbekannt = new Set<string>();
  const shopMenge = new Map<string, number>(); // "nr|variantId" → Menge
  for (const p of e.shop.positionen30) if (p.variantId) shopMenge.set(`${p.nr}|${p.variantId}`, (shopMenge.get(`${p.nr}|${p.variantId}`) ?? 0) + p.menge);
  for (const r of e.reports30) {
    if (r.quelle === "shopify") continue;
    const artikelJeNr = new Map((r.metaListe ?? []).map((m) => [m.nr, m.artikel]));
    for (const x of r.ohneEk ?? []) {
      const kandidaten = nachPosition.get(x.position) ?? [];
      if (kandidaten.length !== 1) {
        unbekannt.add(x.position);
        continue;
      }
      const kv = kandidaten[0];
      // Frischer Kostenaufriss zuerst: Menge und Einkauf, wie Venon die Position heute zum Bestellzeitpunkt rechnet
      const frisch = v.details?.get(x.nr)?.line_items.filter((li) => positionsName(li.title, li.variant_title) === x.position) ?? [];
      if (frisch.length > 0) {
        const menge = frisch.reduce((a, li) => a + n(li.quantity), 0);
        if (frisch.every((li) => li.product_cost !== null && li.product_cost !== undefined)) {
          veraltet.push({ tag: r.tag, nr: x.nr, kv, menge, ek: frisch.reduce((a, li) => a + n(li.product_cost) * n(li.quantity), 0) / Math.max(menge, 1), meta: !!x.meta });
        } else {
          reportOhneEk.set(kv.variantId, [...(reportOhneEk.get(kv.variantId) ?? []), { tag: r.tag, nr: x.nr, menge }]);
        }
        continue;
      }
      const menge = shopMenge.get(`${x.nr}|${kv.variantId}`) ?? (artikelJeNr.has(x.nr) ? mengeAusArtikeltext(artikelJeNr.get(x.nr) ?? "", x.position) : null);
      const regel = regelFuer(kv);
      const ek = venonEk(regel?.current ?? null, kv.preis);
      if (ek !== null) veraltet.push({ tag: r.tag, nr: x.nr, kv, menge, ek, meta: !!x.meta });
      else reportOhneEk.set(kv.variantId, [...(reportOhneEk.get(kv.variantId) ?? []), { tag: r.tag, nr: x.nr, menge }]);
    }
  }

  let unverkauftOhneRegel = 0;
  let produktauswertungAbweichend = 0;
  for (const kv of varianten) {
    const sc = regelFuer(kv);
    const regel = sc?.current ?? null;
    const vEk = venonEk(regel, kv.preis);
    const shopEk = e.shop.varianten.get(kv.variantId)?.unitCost ?? null;
    const p30 = produkte.get(kv.variantId);
    const sp = shopPos.get(kv.variantId);
    const ausReport = reportOhneEk.get(kv.variantId) ?? [];
    const menge30 = sp?.menge ?? n(p30?.units);
    const bestellungen30 = sp ? sp.nrs.size : p30 ? n(p30.orders) : ausReport.length ? new Set(ausReport.map((x) => x.nr)).size : 0;
    const mengenBasis = sp ? "Shopify-Positionen der letzten 30 Tage" : "Venon-Produktauswertung der letzten 30 Tage";
    const beispiele = [...(sp?.nrs ?? []), ...ausReport.map((x) => x.nr)].filter((x, i, a) => a.indexOf(x) === i).slice(0, 8);

    // Venons Produktauswertung gegen die Regel (nur Hinweis, der Tagesreport nutzt den Kostenaufriss je Bestellung)
    if (regel?.mode === "constant" && regel.value !== null && p30 && n(p30.units) > 0) {
      const endetImFenster = (sc?.history ?? []).some((h) => h.effectiveFrom >= e.von);
      const erwartet = regel.value * n(p30.units);
      if (!endetImFenster && Math.abs(n(p30.cogs) - erwartet) > Math.max(1, 0.05 * erwartet)) produktauswertungAbweichend++;
    }

    if (!regel || regel.mode === "shopify") {
      if (regel?.mode === "shopify" && shopEk !== null) continue; // Venon nimmt die Shopify-Kosten
      if (menge30 <= 0 && ausReport.length === 0) {
        unverkauftOhneRegel++;
        continue;
      }
      const venonWert = regel?.mode === "shopify" ? "Shopify-Kosten, dort leer" : fallback !== null && fallback > 0 ? `keine Regel, Rückfall ${prozent(fallback)} %` : "fehlt";
      // Venons eigene Stückzahl und Venons Einkauf dieser Stücke, beides aus den echten Positionen der 30 Tage
      const wirkung = shopEk !== null && p30 && n(p30.units) > 0 ? r2(n(p30.units) * shopEk - n(p30.cogs)) : null;
      befunde.push({
        id: `ek_fehlt:variant:${kv.variantId}`,
        art: "ek_fehlt",
        schwere: fallback !== null && fallback > 0 ? "mittel" : "hoch",
        objekt: kv.name,
        venonWert,
        shopifyWert: shopEk,
        vorschlag: shopEk !== null
          ? `Einkaufspreis aus Shopify (${zahl(shopEk)} je Stück) in Venon übernehmen.`
          : "Einkaufspreis fehlt in Venon und in Shopify. In Venon als feste Regel je Variante pflegen oder in Shopify unter Kosten pro Artikel.",
        bestellungen30,
        beispiele,
        wirkung30: wirkung,
        wirkungBasis: wirkung !== null && p30 ? `${n(p30.units)} Stück laut Venon-Produktauswertung × Shopify-Einkauf minus Venons Einkauf dieser Stücke (${zahl(n(p30.cogs))})` : null,
        uebernehmbar: shopEk !== null && shopEk >= 0,
        ziel: shopEk !== null && shopEk >= 0 ? { variantId: kv.variantId, wert: r2(shopEk) } : null,
      });
      continue;
    }
    if (shopEk !== null && vEk !== null && Math.abs(shopEk - vEk) > Math.max(0.05, 0.02 * Math.max(shopEk, vEk))) {
      const wirkung = r2(menge30 * (shopEk - vEk));
      befunde.push({
        id: `ek_abweichung:variant:${kv.variantId}`,
        art: "ek_abweichung",
        schwere: menge30 > 0 ? "mittel" : "info",
        objekt: kv.name,
        venonWert: r2(vEk),
        shopifyWert: shopEk,
        vorschlag: `Venon rechnet ${zahl(vEk)}, Shopify führt ${zahl(shopEk)} je Stück. Prüfen, welcher Wert stimmt. Übernehmen setzt in Venon ab jetzt den Shopify-Wert.`,
        bestellungen30,
        beispiele,
        wirkung30: wirkung,
        wirkungBasis: `${menge30} Stück (${mengenBasis}) × (Shopify-Einkauf minus Venon-Einkauf)`,
        uebernehmbar: true,
        ziel: { variantId: kv.variantId, wert: r2(shopEk) },
      });
    }
  }
  if (unverkauftOhneRegel > 0) {
    befunde.push({
      id: "ek_fehlt:unverkauft", art: "ek_fehlt", schwere: "info", objekt: `${unverkauftOhneRegel} Varianten ohne Einkaufsregel`,
      venonWert: fallback !== null && fallback > 0 ? `Rückfall ${prozent(fallback)} %` : "fehlt", shopifyWert: null,
      vorschlag: "In den letzten 30 Tagen nicht verkauft, deshalb ohne Wirkung. Vor dem nächsten Verkauf pflegen.",
      bestellungen30: 0, beispiele: [], wirkung30: 0, wirkungBasis: "keine Verkäufe", uebernehmbar: false, ziel: null,
    });
  }
  if (veraltet.length > 0) {
    const tage = [...new Set(veraltet.map((x) => x.tag))].sort();
    const alleMengen = veraltet.every((x) => x.menge !== null);
    const wirkung = alleMengen ? r2(veraltet.reduce((a, x) => a + (x.menge ?? 0) * (x.ek ?? 0), 0)) : null;
    const wirkungMeta = alleMengen ? r2(veraltet.filter((x) => x.meta).reduce((a, x) => a + (x.menge ?? 0) * (x.ek ?? 0), 0)) : null;
    const nrs = [...new Set(veraltet.map((x) => x.nr))];
    befunde.push({
      id: `report_ohne_ek:${tage[0]}:${tage[tage.length - 1]}`,
      art: "report_ohne_ek",
      schwere: "mittel",
      objekt: tage.length === 1 ? `Tagesreport ${tage[0]}` : `Tagesreports ${tage[0]} bis ${tage[tage.length - 1]} (${tage.length} Tage)`,
      venonWert: "Einkauf inzwischen gepflegt",
      shopifyWert: null,
      vorschlag: `Gespeicherte Reports rechnen ${veraltet.length} Positionen noch ohne Einkauf, Venon kennt ihn inzwischen. Diese Tage im Tagesreport neu ziehen, dann stimmen DB1 und Profitabilität. Tage: ${tage.join(", ")}.`,
      bestellungen30: nrs.length,
      beispiele: nrs.slice(0, 8),
      wirkung30: wirkung,
      wirkungBasis: alleMengen
        ? `Menge je Position × Einkauf, wie Venon ihn heute für diese Bestellungen rechnet. Shop gesamt, davon Meta-Bestellungen ${zahl(wirkungMeta ?? 0)}`
        : "Menge nicht für alle Positionen bekannt",
      uebernehmbar: false,
      ziel: null,
    });
  }
  if (unbekannt.size > 0) {
    befunde.push({
      id: "report_ohne_ek:unbekannt", art: "hinweis", schwere: "info", objekt: `${unbekannt.size} Positionen ohne Einkauf, nicht im Venon-Katalog`,
      venonWert: null, shopifyWert: null,
      vorschlag: `Positionen aus den Tagesreports, die Venon nicht mehr führt (gelöschte Variante) oder nicht eindeutig zuordnet: ${[...unbekannt].slice(0, 4).join(", ")}${unbekannt.size > 4 ? " …" : ""}. Sie laufen über den Rückfall-Prozentsatz, sonst mit Einkauf 0.`,
      bestellungen30: null, beispiele: [], wirkung30: null, wirkungBasis: null, uebernehmbar: false, ziel: null,
    });
  }
  if (produktauswertungAbweichend > 0) {
    befunde.push({
      id: "hinweis:venon_produktauswertung", art: "hinweis", schwere: "info", objekt: "Venon-Produktauswertung",
      venonWert: `${produktauswertungAbweichend} Varianten`, shopifyWert: null,
      vorschlag: "Venons Produktauswertung (Produkte, 30 Tage) rechnet den Einkauf dieser Varianten anders als die gepflegte Regel, meist mit dem Rückfall-Prozentsatz. Der Kostenaufriss je Bestellung nutzt die Regel, der Tagesreport rechnet damit richtig. In Venons Produktansicht ist die Marge daher nicht verlässlich.",
      bestellungen30: null, beispiele: [], wirkung30: null, wirkungBasis: null, uebernehmbar: false, ziel: null,
    });
  }

  // ── Zahlungsarten der letzten 30 Tage
  const bestellungen = v.bestellungen30 ?? [];
  const jeArt = new Map<string, { anzahl: number; brutto: number; wirkung: number; nrs: string[] }>();
  for (const o of bestellungen) {
    const name = (o.payment_gateway || "unbekannt").trim().toLowerCase();
    const x = jeArt.get(name) ?? { anzahl: 0, brutto: 0, wirkung: 0, nrs: [] };
    x.anzahl += 1;
    x.brutto += n(o.total_price);
    x.wirkung += n(o.total_price) * s.gebuehrSatz + s.gebuehrFix;
    if (x.nrs.length < 8) x.nrs.push(o.order_number);
    jeArt.set(name, x);
  }
  const konfig = new Map((v.zahlarten ?? []).filter((z) => !z.effective_to).map((z) => [z.name.trim().toLowerCase(), z]));
  const OHNE_GEBUEHR = new Set(["manual", "gift_card", "unbekannt", "bogus", "cash_on_delivery"]);
  for (const [name, x] of jeArt) {
    if (name === "shopify_payments") continue; // Venon liest die tatsächliche Gebühr je Transaktion aus Shopify
    const z = konfig.get(name);
    if (z && (n(z.fee) > 0 || n(z.cost) > 0)) continue;
    const ohneGebuehrUeblich = OHNE_GEBUEHR.has(name);
    befunde.push({
      id: `zahlart:${name}`,
      art: "zahlart_ohne_gebuehr",
      schwere: ohneGebuehrUeblich ? "info" : "hoch",
      objekt: `Zahlungsart ${name}`,
      venonWert: z ? "0 % und 0 fix" : "nicht angelegt",
      shopifyWert: null,
      vorschlag: ohneGebuehrUeblich
        ? "Diese Zahlungsart hat oft keine Gebühr. Nur pflegen, wenn doch eine anfällt."
        : "Gebühr dieser Zahlungsart in Venon pflegen (Prozent vom Bestellwert und fix je Transaktion laut Anbieter). Sonst ist Venons Gewinn um die Gebühr zu hoch.",
      bestellungen30: x.anzahl,
      beispiele: x.nrs,
      wirkung30: ohneGebuehrUeblich ? null : r2(x.wirkung),
      wirkungBasis: ohneGebuehrUeblich ? null : `${x.anzahl} Bestellungen, ${zahl(x.brutto)} Bestellwert, Gebühr laut Kostenmodell ${prozent(s.gebuehrSatz * 100)} % plus ${zahl(s.gebuehrFix)} je Bestellung`,
      uebernehmbar: false,
      ziel: null,
    });
  }

  // ── Versand
  const profile = v.versandprofile;
  if (profile !== null) {
    const anzahl = bestellungen.length;
    const wirkungVersand = v.bestellungen30 && s.versandJeBestellung > 0 ? r2(anzahl * s.versandJeBestellung) : null;
    const basis = wirkungVersand !== null ? `${anzahl} Bestellungen × Versand laut Kostenmodell ${zahl(s.versandJeBestellung)}` : null;
    if (profile.length === 0) {
      befunde.push({
        id: "versand:kein_profil", art: "versand_fehlt", schwere: "hoch", objekt: "Versandprofil", venonWert: "keins", shopifyWert: null,
        vorschlag: "Venon hat kein Versandprofil und rechnet Versand mit 0. Standardprofil mit Versand je Bestellung, Verpackung und Kommissionierung anlegen.",
        bestellungen30: v.bestellungen30 ? anzahl : null, beispiele: [], wirkung30: wirkungVersand, wirkungBasis: basis, uebernehmbar: false, ziel: null,
      });
    } else {
      const standard = profile.find((p) => p.isDefault) ?? null;
      const versand = standard?.current?.perOrderShipping;
      const flach = !versand || versand.type === "flat";
      const wert = n(versand?.value?.current);
      if (!standard) {
        befunde.push({
          id: "versand:kein_standard", art: "versand_fehlt", schwere: "mittel", objekt: "Versandprofil", venonWert: "kein Standardprofil", shopifyWert: null,
          vorschlag: "Venon hat Versandprofile, aber kein Standardprofil. Bestellungen außerhalb der Profile laufen mit Versand 0.",
          bestellungen30: null, beispiele: [], wirkung30: null, wirkungBasis: null, uebernehmbar: false, ziel: null,
        });
      } else if (flach && wert <= 0) {
        befunde.push({
          id: `versand:${standard.id}`, art: "versand_fehlt", schwere: "hoch", objekt: `Versandprofil „${standard.name}“`, venonWert: 0, shopifyWert: null,
          vorschlag: "Versand je Bestellung steht im Standardprofil auf 0. Echten Versand je Bestellung eintragen.",
          bestellungen30: v.bestellungen30 ? anzahl : null, beispiele: [], wirkung30: wirkungVersand, wirkungBasis: basis, uebernehmbar: false, ziel: null,
        });
      }
    }
  }

  befunde.push(...kostenmodellBefund(e, true));
  if (!e.shop.verbunden) hinweise.push("Shopify ist nicht verbunden: kein Abgleich der Einkaufspreise mit Shopify, Wirkungen nur, wo Venon die Menge liefert.");
  else if (e.shop.varianten.size === 0) hinweise.push("Shopify verbunden, aber keine Varianten importiert: kein Abgleich der Einkaufspreise.");
  return { befunde, hinweise };
}

/** Prüfungen ohne Venon: eigenes Kostenmodell und Varianten ohne Einkaufspreis. */
export function befundeOhneVenon(e: KostenPruefEingabe): { befunde: KostenBefund[]; hinweise: string[] } {
  const befunde = kostenmodellBefund(e, false);
  const hinweise: string[] = [];
  const satz = e.settings.wareneinsatzSatz ?? 0;
  const jeVariante = new Map<string, { name: string; menge: number; umsatz: number; nrs: Set<string> }>();
  for (const p of e.shop.positionen30) {
    if (p.unitCost !== null) continue;
    const key = p.variantId ?? `name:${p.name}`;
    const x = jeVariante.get(key) ?? { name: p.name, menge: 0, umsatz: 0, nrs: new Set<string>() };
    x.menge += p.menge;
    x.umsatz += p.umsatz;
    x.nrs.add(p.nr);
    jeVariante.set(key, x);
  }
  // Ohne importierte Bestellungen: Positionen ohne Einkauf aus den Tagesreports (Shopify als Quelle)
  if (e.shop.positionen30.length === 0) {
    for (const r of e.reports30) {
      for (const x of r.ohneEk ?? []) {
        const key = `name:${x.position}`;
        const y = jeVariante.get(key) ?? { name: x.position, menge: 0, umsatz: 0, nrs: new Set<string>() };
        y.nrs.add(x.nr);
        jeVariante.set(key, y);
      }
    }
  }
  for (const [key, x] of jeVariante) {
    const variantId = key.startsWith("name:") ? null : key;
    befunde.push({
      id: variantId ? `ek_shopify:variant:${variantId}` : `ek_shopify:name:${x.name.slice(0, 80)}`,
      art: "ek_fehlt",
      schwere: satz > 0 ? "mittel" : "hoch",
      objekt: x.name,
      venonWert: null,
      shopifyWert: "fehlt",
      vorschlag: satz > 0
        ? `In Shopify ohne Einkaufspreis. Der Report rechnet bis dahin mit ${prozent(satz * 100)} % Wareneinsatz vom Netto. Kosten pro Artikel in Shopify pflegen.`
        : "In Shopify ohne Einkaufspreis, der Report rechnet die Position mit Einkauf 0 und der DB1 ist zu hoch. Kosten pro Artikel in Shopify pflegen.",
      bestellungen30: x.nrs.size,
      beispiele: [...x.nrs].slice(0, 8),
      wirkung30: null,
      wirkungBasis: x.menge > 0 ? `${x.menge} Stück, ${zahl(x.umsatz)} Umsatz ohne Einkaufspreis` : null,
      uebernehmbar: false,
      ziel: null,
    });
  }
  if (!e.shop.verbunden) hinweise.push("Weder Venon noch Shopify verbunden: nur das Kostenmodell geprüft.");
  else if (e.shop.positionen30.length === 0) hinweise.push("Keine importierten Shopify-Bestellungen der letzten 30 Tage, geprüft wurden die Positionen aus den Tagesreports.");
  return { befunde, hinweise };
}

const SCHWERE_RANG = { hoch: 0, mittel: 1, info: 2 } as const;

function sortiere(befunde: KostenBefund[]): KostenBefund[] {
  return [...befunde].sort((a, b) => SCHWERE_RANG[a.schwere] - SCHWERE_RANG[b.schwere] || (b.wirkung30 ?? -Infinity) - (a.wirkung30 ?? -Infinity) || a.objekt.localeCompare(b.objekt));
}

// ── Laden ───────────────────────────────────────────────────────────────────────────────────────────────────

export interface KostenCheckOptionen {
  /** Venon-Attrappe im Test */
  fetchImpl?: FetchLike;
  /** sammelt jede Venon-Anfrage als „METHODE pfad“ */
  protokoll?: string[];
  /** Stichtag für Tests */
  heute?: string;
}

async function ladeEingabe(clientId: string, heute: string, settings: TagesreportSettings, settingsEigen: boolean, shopVerbunden: boolean): Promise<KostenPruefEingabe> {
  const von = tagVerschieben(heute, -30);
  const bis = tagVerschieben(heute, -1);
  const [rows, varianten, orders] = await Promise.all([
    prisma.dailyReport.findMany({
      where: { clientId, reportType: REPORT_TYPE, date: { gte: tagAlsDate(von), lte: tagAlsDate(bis) } },
      orderBy: { date: "asc" },
      select: { date: true, keyMetrics: true },
    }),
    prisma.shopVariant.findMany({ where: { clientId }, select: { shopifyId: true, unitCost: true, title: true, product: { select: { title: true } } } }),
    prisma.shopOrder.findMany({
      where: { clientId, createdAtShop: { gte: new Date(`${von}T00:00:00.000Z`) } },
      select: { name: true, cancelledAtShop: true, fulfillmentStatus: true, lines: { select: { variantShopifyId: true, title: true, variantTitle: true, quantity: true, price: true, discount: true, unitCost: true } } },
    }),
  ]);
  const reports30 = rows.map((r) => r.keyMetrics as unknown as Tagesreport | null).filter((r): r is Tagesreport => !!r);
  const shopVarianten = new Map(varianten.map((v) => [v.shopifyId, { unitCost: v.unitCost, name: positionsName(v.product.title, v.title) }]));
  const positionen30 = orders
    .filter((o) => !(o.cancelledAtShop && (o.fulfillmentStatus === null || o.fulfillmentStatus === "UNFULFILLED")))
    .flatMap((o) =>
      o.lines.map((l) => ({
        nr: o.name,
        variantId: l.variantShopifyId,
        name: positionsName(l.title, l.variantTitle),
        menge: l.quantity,
        unitCost: l.unitCost ?? (l.variantShopifyId ? shopVarianten.get(l.variantShopifyId)?.unitCost ?? null : null),
        umsatz: l.price * l.quantity - l.discount,
      })),
    );
  return { von, bis, settings, settingsEigen, reports30, shop: { verbunden: shopVerbunden, varianten: shopVarianten, positionen30 } };
}

export async function kostenCheck(clientId: string, opt: KostenCheckOptionen = {}): Promise<KostenCheck> {
  const [venonConn, shopConn, letzter] = await Promise.all([
    prisma.venonConnection.findUnique({ where: { clientId }, select: { status: true, apiKey: true, costKey: true, settings: true, shopHandle: true } }),
    prisma.shopifyConnection.findUnique({ where: { clientId }, select: { status: true, settings: true, timezone: true, currency: true } }),
    prisma.dailyReport.findFirst({ where: { clientId, reportType: REPORT_TYPE }, orderBy: { date: "desc" }, select: { keyMetrics: true } }),
  ]);
  const venonAktiv = venonConn?.status === "active";
  const shopVerbunden = shopConn?.status === "active";
  const eigeneRoh = (venonAktiv ? venonConn?.settings : shopConn?.settings) as Partial<TagesreportSettings> | null;
  const settingsEigen = !!eigeneRoh && Object.keys(eigeneRoh).some((k) => k !== "zeitzone" && k !== "waehrung");
  const reportSettings = (letzter?.keyMetrics as unknown as Tagesreport | null)?.settings ?? null;
  const settings = mergeSettings({
    ...(reportSettings ?? {}),
    ...(eigeneRoh ?? {}),
    zeitzone: eigeneRoh?.zeitzone || reportSettings?.zeitzone || shopConn?.timezone || undefined,
    waehrung: eigeneRoh?.waehrung || reportSettings?.waehrung || shopConn?.currency || undefined,
  });
  const heute = opt.heute ?? heuteIn(settings.zeitzone);
  const e = await ladeEingabe(clientId, heute, settings, settingsEigen, shopVerbunden);
  const variantenMitEk = [...e.shop.varianten.values()].filter((v) => v.unitCost !== null).length;
  const basis = {
    clientId,
    stand: new Date().toISOString(),
    waehrung: settings.waehrung || "EUR",
    shopify: { verbunden: shopVerbunden, variantenMitEk, varianten: e.shop.varianten.size },
    zeitraum: { von: e.von, bis: e.bis },
  };

  if (!venonAktiv || !venonConn?.apiKey) {
    const { befunde, hinweise } = befundeOhneVenon(e);
    const mitWirkung = befunde.filter((b) => b.wirkung30 !== null);
    return {
      ...basis,
      quelle: "kostenmodell",
      venon: { verbunden: false, costKey: false, shop: null, gelesen: [], fehler: [] },
      bestellungen30: null,
      befunde: sortiere(befunde),
      summeWirkung30: mitWirkung.length ? r2(mitWirkung.reduce((a, b) => a + (b.wirkung30 ?? 0), 0)) : null,
      hinweise,
    };
  }

  let apiKey: string;
  try {
    apiKey = decryptToken(venonConn.apiKey);
  } catch {
    throw new KostenCheckFehler("Venon-Schlüssel nicht lesbar. Venon im Tagesreport neu verbinden.", 409);
  }
  const protokoll = opt.protokoll ?? [];
  const vc = createVenonKostenClient(apiKey, { fetchImpl: opt.fetchImpl, protokoll });
  const fehler: string[] = [];
  const lies = async <T,>(was: string, f: () => Promise<T>): Promise<T | null> => {
    try {
      return await f();
    } catch (err) {
      fehler.push(`${was}: ${err instanceof VenonKostenError ? err.message : "nicht lesbar"}`);
      return null;
    }
  };
  // Nacheinander, Venon erlaubt 60 Anfragen je Minute
  const global = await lies("Einkauf global", () => vc.cogsGlobal());
  const regeln = await lies("Einkaufsregeln", () => vc.cogsRegeln());
  const zahlarten = await lies("Zahlungsarten", () => vc.zahlarten());
  const liste = await lies("Versandprofile", () => vc.versandprofile());
  const versandprofile: VenonVersandprofilDetail[] | null = liste === null ? null : [];
  for (const p of (liste ?? []).slice(0, 5)) {
    const d = await lies(`Versandprofil ${p.name}`, () => vc.versandprofil(p.id));
    versandprofile?.push(d ?? p);
  }
  const katalog = await lies("Katalog", () => vc.katalog());
  const produkte30 = await lies("Produkte 30 Tage", () => vc.produkte(e.von, e.bis));
  const bestellungen30 = await lies("Bestellungen 30 Tage", () => vc.bestellungen(e.von, e.bis));

  // Gespeicherte Reports mit Positionen ohne Einkauf: frischen Kostenaufriss dieser Bestellungen holen (höchstens 40),
  // damit Menge und heutiger Einkauf aus echten Positionen kommen
  const idJeNr = new Map((bestellungen30 ?? []).map((o) => [o.order_number, String(o.id)]));
  const nrsOhneEk = [...new Set(e.reports30.filter((r) => r.quelle !== "shopify").flatMap((r) => (r.ohneEk ?? []).map((x) => x.nr)))].filter((nr) => idJeNr.has(nr));
  const details = new Map<string, VenonBestellDetail>();
  for (const nr of nrsOhneEk.slice(0, 40)) {
    const d = await lies(`Bestellung ${nr}`, () => vc.bestellung(idJeNr.get(nr)!));
    if (d) details.set(nr, d);
  }

  const { befunde, hinweise } = befundeMitVenon({ global, regeln, zahlarten, versandprofile, katalog, produkte30, bestellungen30, details }, e);
  if (nrsOhneEk.length > 40) hinweise.push(`${nrsOhneEk.length - 40} weitere Bestellungen ohne Einkauf in den Reports nicht frisch gelesen (Grenze 40 je Lauf).`);
  if (!katalog || !regeln) hinweise.push("Katalog oder Einkaufsregeln nicht lesbar: Einkaufspreise nicht geprüft. Braucht der Schlüssel den Scope cost:read?");
  const mitWirkung = befunde.filter((b) => b.wirkung30 !== null && b.art !== "hinweis");
  return {
    ...basis,
    quelle: "venon",
    venon: { verbunden: true, costKey: !!venonConn.costKey, shop: venonConn.shopHandle, gelesen: [...new Set(protokoll.map((p) => p.split("?")[0]))], fehler },
    bestellungen30: bestellungen30 ? bestellungen30.length : null,
    befunde: sortiere(befunde),
    summeWirkung30: mitWirkung.length ? r2(mitWirkung.reduce((a, b) => a + (b.wirkung30 ?? 0), 0)) : null,
    hinweise,
  };
}

// ── Übernehmen ──────────────────────────────────────────────────────────────────────────────────────────────

export interface UebernahmeOptionen extends KostenCheckOptionen {
  userId?: string | null;
  agencyId?: string | null;
}

/** Fehlgeschlagene Ziele aus Venons Bulk-Antwort, so defensiv wie möglich gelesen. */
function fehlgeschlagen(antwort: Record<string, unknown>): Map<string, string> {
  const out = new Map<string, string>();
  const liste = Array.isArray(antwort.failed) ? antwort.failed : [];
  for (const f of liste as Array<Record<string, unknown>>) {
    const ziel = (f.target as Record<string, unknown> | undefined) ?? f;
    const id = ziel?.variant_id ?? ziel?.variantId;
    if (id !== undefined && id !== null) out.set(String(id), String(f.error ?? f.message ?? f.reason ?? "abgelehnt").slice(0, 160));
  }
  return out;
}

/**
 * Schreibt die Einkaufspreise der gewählten Befunde nach Venon (POST /v1/cost/cogs/bulk, erst dry_run, dann echt) und
 * liest zurück. Der Klick des Nutzers ist die Freigabe. Übernimmt nur Befunde, die der Check selbst als übernehmbar
 * führt, mit dem Wert aus dem Check (nie aus der Anfrage).
 */
export async function uebernehmeEinkaufspreise(clientId: string, befundIds: string[], opt: UebernahmeOptionen = {}): Promise<KostenUebernahme> {
  const costKey = await getVenonCostKey(clientId);
  if (!costKey) {
    throw new KostenCheckFehler("Kein Venon-Schlüssel mit Scope cost:write hinterlegt. Im Venon-Dashboard einen Schlüssel mit cost:write anlegen und in der Venon-Verbindung unter „Schlüssel zum Schreiben“ eintragen.", 400);
  }
  const check = await kostenCheck(clientId, opt);
  if (check.quelle !== "venon") throw new KostenCheckFehler("Venon ist nicht verbunden.", 400);
  const gewuenscht = new Set(befundIds);
  const ziele = check.befunde.filter((b) => gewuenscht.has(b.id) && b.uebernehmbar && b.ziel);
  const uebersprungen = befundIds.filter((id) => !ziele.some((b) => b.id === id));
  const ergebnisse = new Map<string, KostenUebernahmeErgebnis>(
    ziele.map((b) => [b.ziel!.variantId, { id: b.id, variantId: b.ziel!.variantId, objekt: b.objekt, soll: b.ziel!.wert, ist: null, ok: false, fehler: null }]),
  );
  if (ziele.length === 0) {
    return { stand: new Date().toISOString(), geschrieben: 0, bestaetigt: 0, ergebnisse: [], uebersprungen, hinweis: "Nichts übernommen: keiner der Befunde hat einen Einkaufspreis zum Übernehmen." };
  }

  const protokoll = opt.protokoll ?? [];
  const schreiber = createVenonKostenClient(costKey, { fetchImpl: opt.fetchImpl, protokoll });
  const nachWert = new Map<number, string[]>();
  for (const b of ziele) nachWert.set(b.ziel!.wert, [...(nachWert.get(b.ziel!.wert) ?? []), b.ziel!.variantId]);
  let geschrieben = 0;
  for (const [wert, ids] of nachWert) {
    for (let i = 0; i < ids.length; i += 100) {
      const teil = ids.slice(i, i + 100);
      const targets = teil.map((id) => ({ variant_id: Number(id) }));
      try {
        await schreiber.cogsBulk({ targets, mode: "constant", value: wert, dry_run: true });
        const antwort = await schreiber.cogsBulk({ targets, mode: "constant", value: wert });
        const failed = fehlgeschlagen(antwort ?? {});
        for (const id of teil) {
          const x = ergebnisse.get(id)!;
          if (failed.has(id)) x.fehler = failed.get(id)!;
          else geschrieben++;
        }
      } catch (err) {
        const msg = err instanceof VenonKostenError ? err.message : "Venon nicht erreichbar";
        for (const id of teil) ergebnisse.get(id)!.fehler = msg;
      }
    }
  }

  // Zurücklesen mit dem Leseschlüssel (cost:read)
  const venonConn = await prisma.venonConnection.findUnique({ where: { clientId }, select: { apiKey: true } });
  const leser = createVenonKostenClient(venonConn ? decryptToken(venonConn.apiKey) : costKey, { fetchImpl: opt.fetchImpl, protokoll });
  try {
    const regeln = await leser.cogsRegeln();
    const ist = new Map(regeln.filter((s) => s.scope.variantId !== null && s.current).map((s) => [String(s.scope.variantId), s.current!]));
    for (const x of ergebnisse.values()) {
      const r = ist.get(x.variantId);
      x.ist = r && r.mode === "constant" ? r.value : null;
      x.ok = !x.fehler && x.ist !== null && Math.abs(x.ist - x.soll) < 0.005;
      if (!x.fehler && !x.ok) x.fehler = "Nach dem Schreiben nicht mit dem Sollwert zurückgelesen.";
    }
  } catch (err) {
    for (const x of ergebnisse.values()) if (!x.fehler) x.fehler = `Zurücklesen fehlgeschlagen: ${err instanceof VenonKostenError ? err.message : "Venon nicht erreichbar"}`;
  }

  const liste = [...ergebnisse.values()];
  const bestaetigt = liste.filter((x) => x.ok).length;
  if (opt.agencyId) {
    void logAgencyActivity({
      agencyId: opt.agencyId, userId: opt.userId ?? null, clientId, type: "FEATURE_USE", surface: "kosten_check_uebernehmen",
      metadata: { aktion: "venon_einkaufspreise", ziele: liste.length, geschrieben, bestaetigt, varianten: liste.map((x) => ({ v: x.variantId, soll: x.soll, ok: x.ok })).slice(0, 50) },
    });
  }
  return {
    stand: new Date().toISOString(),
    geschrieben,
    bestaetigt,
    ergebnisse: liste,
    uebersprungen,
    hinweis: "Venon setzt den Einkauf ab jetzt. Ältere Bestellungen behalten ihren bisherigen Einkauf, gespeicherte Tagesreports ändern sich erst beim Neuziehen.",
  };
}
