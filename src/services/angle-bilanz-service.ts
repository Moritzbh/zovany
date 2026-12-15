/**
 * ANGLE-BILANZ · Gewinn über Zeit je erster Anzeige und je Angle.
 *
 * Quellen, alle schon in Zovany:
 *  Tagesreports     Erstkäufe über Meta (`metaListe`, `neu: true`, ab Kleinstgrenze) mit Anzeigenname und DB1, dazu
 *                   Spend je Anzeige und Tag (`ads[]`). Das ist dieselbe Zählung wie im Tagesreport.
 *  Shopify-Import   Bestellnummer → Kundenkennung (`ShopOrder.customerId`) und alle Bestellungen desselben Kunden.
 *                   Venon liefert keine Kunden-ID (GET /v1/orders nur Vor- und Nachname), ohne Shopify gibt es
 *                   deshalb keine Folgekäufe.
 *  AnzeigenAngle    Anzeige → Angle, Rest „ohne Angle“.
 *
 * Folgekäufe rechnen mit derselben Kostenlogik wie der Tagesreport: mit Venon DB1 = Venon CM1 minus Kostenmodell
 * (`db1AusDetail`), ohne Venon dieselbe Umrechnung wie `shopify-als-quelle` (Netto nach Erstattung, Einkauf aus den
 * Positionen, Kostenmodell). Storno vor Versand kostet nur die Zahlungsgebühr.
 *
 * Reife: ein Kunde zählt im X-Tage-Fenster nur, wenn sein Erstkauf-Tag plus X vor dem Stichtag und vor dem Stand der
 * Shopify-Daten liegt und der Erstkauf im Shopify-Datenfenster liegt. Unreife Fenster werden nie hochgerechnet.
 * Spend je Fenster sind genau die Tage der reifen Erstkäufe, CAC und Gewinn beziehen sich auf dieselben Tage.
 *
 * `berechneAngleBilanz` ist rein (keine Datenbank, kein Netz), damit sie sich mit künstlichen Daten prüfen lässt.
 */
import { prisma } from "@/lib/prisma";
import { decryptToken } from "@/lib/token-encryption";
import { createVenonClient, type VenonOrderDetail } from "@/lib/venon-api";
import { shopifyAlsQuelle } from "@/lib/shopify-als-quelle";
import type { ShopifyOrder } from "@/lib/shopify-api";
import { REPORT_TYPE, db1AusDetail, heuteIn, mergeSettings, tagVerschieben } from "@/services/tagesreport-service";
import type { Tagesreport, TagesreportAd, TagesreportSettings } from "@/types/tagesreport";
import {
  BILANZ_FENSTER,
  type AngleBilanz,
  type AngleBilanzKompakt,
  type AngleKompaktZeile,
  type BilanzFenster,
  type BilanzFensterTage,
  type BilanzMehrdeutig,
  type BilanzZeile,
  type FensterStatus,
} from "@/types/angle-bilanz";

const TAG_MS = 24 * 60 * 60 * 1000;
const n = (x: unknown): number => {
  const v = typeof x === "number" ? x : parseFloat(String(x ?? 0));
  return Number.isFinite(v) ? v : 0;
};
const div = (a: number, b: number): number | null => (b > 0 ? a / b : null);
const tagAlsDate = (tag: string): Date => new Date(`${tag}T00:00:00.000Z`);

/** Tag eines Zeitpunkts in einer IANA-Zone als JJJJ-MM-TT. */
export function tagIn(d: Date, zeitzone: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: zeitzone }).format(d);
  } catch {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(d);
  }
}

/** Bestellnummer ohne Raute und Leerzeichen: „#9721“ und „9721“ sind dieselbe Bestellung. */
export const nrSchluessel = (nr: string): string => String(nr ?? "").trim().replace(/^#/, "");

/** Anzeigennamen, die der Tagesreport als Platzhalter setzt: keine Anzeige, nicht zuordnen. */
const PLATZHALTER = new Set(["", "?", "Meta laut UTM der Bestellung", "Meta laut Shopify-Journey"]);

// ── Eingabe des Rechenkerns ─────────────────────────────────────────────────────────────────────────────────

export interface BilanzBestellung {
  /** Shopify-Bestellnummer wie „#9721“ */
  nr: string;
  /** Shopify-Kundenkennung, null ohne Kunde (Gastbestellung ohne Freigabe) */
  kunde: string | null;
  /** ISO-Zeitpunkt der Bestellung */
  zeit: string;
  brutto: number;
  storniert: boolean;
  /** DB1 wie im Tagesreport, nur für mögliche Folgekäufe gerechnet, sonst null */
  db1: number | null;
  db1Quelle: "venon" | "shopify" | null;
  /** Positionen ohne Einkaufspreis, der DB1 ist dann zu hoch */
  ekFehlt: boolean;
}

export interface BilanzEingabe {
  clientId: string;
  /** Stichtag (heute in der Zone des Kunden), alle Fenster müssen davor abgelaufen sein */
  heute: string;
  /** Erstkauf-Zeitraum */
  von: string;
  bis: string;
  zeitzone: string;
  waehrung: string;
  /** Kleinstgrenze, falls ein Report keine Einstellungen trägt */
  kleinstGrenze: number;
  reports: Tagesreport[];
  metaAds: Array<{ adId: string; name: string; kampagne: string | null; adset: string | null }>;
  /** adId → Angle */
  angles: Map<string, string>;
  /** Spend aus dem Meta-Import für Tage, deren Report keine Anzeigen trägt */
  insights: Array<{ adId: string; tag: string; spend: number }>;
  shop: null | {
    /** ältester Tag mit Shopify-Bestellungen */
    von: string;
    /** Stand der Shopify-Bestellungen (letzter Import) */
    bis: string;
    readAllOrders: boolean | null;
    /** Erstkäufe und alle Bestellungen derselben Kunden */
    bestellungen: BilanzBestellung[];
  };
  shopifyVerbunden: boolean;
  folgeDbQuelle: "venon" | "shopify" | "gemischt" | null;
  hinweise: string[];
}

// ── Rechenkern ──────────────────────────────────────────────────────────────────────────────────────────────

interface Erstkauf {
  nr: string;
  tag: string;
  name: string;
  adId: string | null;
  db1: number;
  kunde: string | null;
  zeit: number | null;
}

/** Summen eines Fensters, addierbar über Anzeigen und Angles */
interface FensterSumme {
  spend: number;
  reife: number;
  verfolgt: number;
  db1: number;
  folgekaeufe: number;
  folgeDb: number;
  wiederkaeufer: number;
}

interface ZeilenSumme {
  spend: number;
  neukunden: number;
  db1: number;
  bestandskunden: number;
  fenster: Record<BilanzFensterTage, FensterSumme>;
}

const leeresFenster = (): FensterSumme => ({ spend: 0, reife: 0, verfolgt: 0, db1: 0, folgekaeufe: 0, folgeDb: 0, wiederkaeufer: 0 });
const leereSumme = (): ZeilenSumme => ({
  spend: 0, neukunden: 0, db1: 0, bestandskunden: 0,
  fenster: { 30: leeresFenster(), 60: leeresFenster(), 90: leeresFenster() },
});

function addiere(ziel: ZeilenSumme, q: ZeilenSumme) {
  ziel.spend += q.spend;
  ziel.neukunden += q.neukunden;
  ziel.db1 += q.db1;
  ziel.bestandskunden += q.bestandskunden;
  for (const t of BILANZ_FENSTER) {
    const a = ziel.fenster[t];
    const b = q.fenster[t];
    a.spend += b.spend;
    a.reife += b.reife;
    a.verfolgt += b.verfolgt;
    a.db1 += b.db1;
    a.folgekaeufe += b.folgekaeufe;
    a.folgeDb += b.folgeDb;
    a.wiederkaeufer += b.wiederkaeufer;
  }
}

function fensterAus(s: FensterSumme, tage: BilanzFensterTage, status: FensterStatus): BilanzFenster {
  const reif = status === "reif";
  const gewinn = reif ? s.db1 + s.folgeDb - s.spend : null;
  return {
    tage,
    status,
    reifeKunden: reif ? s.reife : 0,
    verfolgt: reif ? s.verfolgt : 0,
    spend: reif ? s.spend : 0,
    cac: reif ? div(s.spend, s.reife) : null,
    db1Erstkauf: reif ? s.db1 : 0,
    folgekaeufe: reif ? s.folgekaeufe : 0,
    folgeDb: reif ? s.folgeDb : 0,
    wiederkaeufer: reif ? s.wiederkaeufer : 0,
    wiederkaufrate: reif ? div(s.wiederkaeufer, s.verfolgt) : null,
    gewinn,
    gewinnJeNeukunde: gewinn !== null ? div(gewinn, s.reife) : null,
  };
}

function zeileAus(
  s: ZeilenSumme,
  kopf: Pick<BilanzZeile, "schluessel" | "art" | "name" | "angle" | "adId" | "kampagne" | "adset">,
  status: Record<BilanzFensterTage, FensterStatus>,
  kinder?: BilanzZeile[],
): BilanzZeile {
  return {
    ...kopf,
    spend: s.spend,
    neukunden: s.neukunden,
    cac: div(s.spend, s.neukunden),
    db1Erstkauf: s.db1,
    db2Erstkauf: s.db1 - s.spend,
    bestandskunden: s.bestandskunden,
    fenster: BILANZ_FENSTER.map((t) => fensterAus(s.fenster[t], t, status[t])),
    ...(kinder ? { kinder } : {}),
  };
}

export function berechneAngleBilanz(e: BilanzEingabe): AngleBilanz {
  const warnungen: string[] = [];
  const reports = e.reports.filter((r) => r.tag >= e.von && r.tag <= e.bis && r.tag < e.heute).sort((a, b) => a.tag.localeCompare(b.tag));

  // ── Anzeigen: Stammdaten, Spend je Tag, Namensindex je Tag und global
  const adInfo = new Map<string, { name: string; kampagne: string | null; adset: string | null; tag: string; alt: boolean }>();
  const spendJeAd = new Map<string, Map<string, number>>();
  const tagIndex = new Map<string, Map<string, Map<string, number>>>(); // tag → name → adId → Conversions
  const globalIndex = new Map<string, Set<string>>();
  const merke = (name: string, adId: string) => {
    const s = globalIndex.get(name) ?? new Set<string>();
    s.add(adId);
    globalIndex.set(name, s);
  };
  const spendDazu = (adId: string, tag: string, betrag: number) => {
    const m = spendJeAd.get(adId) ?? new Map<string, number>();
    m.set(tag, (m.get(tag) ?? 0) + betrag);
    spendJeAd.set(adId, m);
  };
  const insightsJeTag = new Map<string, Array<{ adId: string; spend: number }>>();
  for (const i of e.insights) {
    const l = insightsJeTag.get(i.tag) ?? [];
    l.push({ adId: i.adId, spend: i.spend });
    insightsJeTag.set(i.tag, l);
  }
  for (const r of reports) {
    const ads: TagesreportAd[] = r.ads ?? [];
    const idx = new Map<string, Map<string, number>>();
    for (const a of ads) {
      if (!a.adId) continue;
      spendDazu(a.adId, r.tag, n(a.spend));
      const conv = n((a as TagesreportAd & { conversions?: number }).conversions ?? a.venonBestellungen);
      const m = idx.get(a.anzeige) ?? new Map<string, number>();
      m.set(a.adId, (m.get(a.adId) ?? 0) + conv);
      idx.set(a.anzeige, m);
      merke(a.anzeige, a.adId);
      // Neuester Name gewinnt, „alt“-Zeilen (ohne Auslieferung, Kampagne unbekannt) nur, wenn nichts anderes bekannt ist
      const bisher = adInfo.get(a.adId);
      if (!bisher || (!a.alt && (bisher.alt || r.tag >= bisher.tag))) {
        adInfo.set(a.adId, { name: a.anzeige, kampagne: a.kampagne, adset: a.adset, tag: r.tag, alt: !!a.alt });
      }
    }
    tagIndex.set(r.tag, idx);
    // Report ohne Anzeigen (Meta an dem Tag nicht gelesen): Spend aus dem Meta-Import, wenn vorhanden
    if (ads.length === 0) for (const i of insightsJeTag.get(r.tag) ?? []) spendDazu(i.adId, r.tag, i.spend);
  }
  for (const m of e.metaAds) {
    merke(m.name, m.adId);
    const bisher = adInfo.get(m.adId);
    if (!bisher || bisher.alt) adInfo.set(m.adId, { name: bisher?.name ?? m.name, kampagne: m.kampagne, adset: m.adset, tag: bisher?.tag ?? "", alt: false });
  }

  const mehrdeutig = new Map<string, BilanzMehrdeutig>();
  const ohneAnzeigeListe = new Map<string, string[]>();
  /** Anzeigenname eines Tages → adId. Mehrdeutig nur dann auflösen, wenn der Report selbst genau einer Anzeige Käufe zählt. */
  const aufloesen = (name: string, tag: string, nr: string): string | null => {
    if (PLATZHALTER.has(name.trim())) {
      ohneAnzeigeListe.set(name || "?", [...(ohneAnzeigeListe.get(name || "?") ?? []), nr]);
      return null;
    }
    const amTag = tagIndex.get(tag)?.get(name);
    let kandidaten = amTag ? [...amTag.keys()] : [];
    if (kandidaten.length > 1) {
      const mitKauf = kandidaten.filter((id) => (amTag?.get(id) ?? 0) > 0);
      if (mitKauf.length === 1) return mitKauf[0];
    } else if (kandidaten.length === 0) {
      kandidaten = [...(globalIndex.get(name) ?? [])];
    }
    if (kandidaten.length === 1) return kandidaten[0];
    if (kandidaten.length > 1) {
      const m = mehrdeutig.get(name) ?? { name, adIds: [...kandidaten].sort(), bestellungen: [] };
      m.bestellungen.push(nr);
      mehrdeutig.set(name, m);
      return null;
    }
    ohneAnzeigeListe.set(name, [...(ohneAnzeigeListe.get(name) ?? []), nr]);
    return null;
  };

  // ── Shopify: Bestellung → Kunde, Bestellungen je Kunde
  const shopByNr = new Map<string, BilanzBestellung>();
  const jeKunde = new Map<string, BilanzBestellung[]>();
  for (const b of e.shop?.bestellungen ?? []) {
    shopByNr.set(nrSchluessel(b.nr), b);
    if (!b.kunde) continue;
    const l = jeKunde.get(b.kunde) ?? [];
    l.push(b);
    jeKunde.set(b.kunde, l);
  }

  /** Wie `aufloesen`, aber ohne Meldung (für Bestandskunden-Bestellungen, reine Info) */
  const aufloesenStill = (name: string, tag: string): string | null => {
    if (PLATZHALTER.has((name ?? "").trim())) return null;
    const amTag = tagIndex.get(tag)?.get(name);
    const k = amTag ? [...amTag.keys()] : [...(globalIndex.get(name) ?? [])];
    if (k.length === 1) return k[0];
    const mitKauf = amTag ? k.filter((id) => (amTag.get(id) ?? 0) > 0) : [];
    return mitKauf.length === 1 ? mitKauf[0] : null;
  };

  // ── Erstkäufe und Bestandskunden-Bestellungen je Anzeige
  const erstkaeufe: Erstkauf[] = [];
  const bestandJeAd = new Map<string, number>();
  let db1Fehlt = 0;
  for (const r of reports) {
    const grenze = n(r.settings?.kleinstbestellungBrutto ?? e.kleinstGrenze);
    for (const m of r.metaListe ?? []) {
      if (n(m.brutto) < grenze) continue;
      if (!m.neu) {
        const id = aufloesenStill(m.anzeige, r.tag);
        if (id) bestandJeAd.set(id, (bestandJeAd.get(id) ?? 0) + 1);
        continue;
      }
      const adId = aufloesen(m.anzeige ?? "", r.tag, m.nr);
      if (m.db1 === null || m.db1 === undefined) db1Fehlt++;
      const so = shopByNr.get(nrSchluessel(m.nr));
      const zeit = so ? Date.parse(so.zeit) : NaN;
      erstkaeufe.push({
        nr: m.nr, tag: r.tag, name: m.anzeige ?? "", adId, db1: n(m.db1),
        kunde: so?.kunde ?? null, zeit: Number.isFinite(zeit) ? zeit : null,
      });
    }
  }
  // Jeder Kunde nur einmal als Neukunde, der früheste Erstkauf zählt. Ein späterer „neu“ ist ein Folgekauf.
  erstkaeufe.sort((a, b) => a.tag.localeCompare(b.tag) || (a.zeit ?? 0) - (b.zeit ?? 0));
  const gesehen = new Set<string>();
  let doppelteKunden = 0;
  let vorherBestellt = 0;
  const neukunden: Erstkauf[] = [];
  for (const k of erstkaeufe) {
    if (k.kunde) {
      if (gesehen.has(k.kunde)) {
        doppelteKunden++;
        continue;
      }
      gesehen.add(k.kunde);
      const frueher = (jeKunde.get(k.kunde) ?? []).some((b) => k.zeit !== null && Date.parse(b.zeit) < k.zeit && nrSchluessel(b.nr) !== nrSchluessel(k.nr));
      if (frueher) vorherBestellt++;
    }
    neukunden.push(k);
  }

  // ── Reife je Fenster: welche Erstkauf-Tage sind reif?
  const reifBis = e.shop ? (e.shop.bis < e.heute ? e.shop.bis : e.heute) : e.heute;
  const status = {} as Record<BilanzFensterTage, FensterStatus>;
  const reifeTage = {} as Record<BilanzFensterTage, Set<string>>;
  for (const t of BILANZ_FENSTER) {
    const zeitlichReif = reports.filter((r) => tagVerschieben(r.tag, t) < reifBis).map((r) => r.tag);
    const tage = e.shop ? zeitlichReif.filter((tag) => tag >= e.shop!.von) : [];
    reifeTage[t] = new Set(tage);
    status[t] = !e.shop ? "keine_daten" : tage.length > 0 ? "reif" : zeitlichReif.length > 0 ? "keine_daten" : "noch_nicht_reif";
  }

  // ── Je Anzeige summieren (ohne Anzeige unter dem Schlüssel "")
  const summen = new Map<string, ZeilenSumme>();
  const summeVon = (adId: string) => {
    const s = summen.get(adId) ?? leereSumme();
    summen.set(adId, s);
    return s;
  };
  for (const [adId, jeTag] of spendJeAd) {
    const s = summeVon(adId);
    for (const [tag, betrag] of jeTag) {
      s.spend += betrag;
      for (const t of BILANZ_FENSTER) if (reifeTage[t].has(tag)) s.fenster[t].spend += betrag;
    }
  }
  for (const [adId, anzahl] of bestandJeAd) summeVon(adId).bestandskunden += anzahl;
  const folgeOhneEk = new Set<string>();
  for (const k of neukunden) {
    const s = summeVon(k.adId ?? "");
    s.neukunden += 1;
    s.db1 += k.db1;
    for (const t of BILANZ_FENSTER) {
      if (!reifeTage[t].has(k.tag)) continue;
      const f = s.fenster[t];
      f.reife += 1;
      f.db1 += k.db1;
      if (!k.kunde || k.zeit === null) continue;
      f.verfolgt += 1;
      const ende = k.zeit + t * TAG_MS;
      const folge = (jeKunde.get(k.kunde) ?? []).filter((b) => {
        const z = Date.parse(b.zeit);
        return z > k.zeit! && z <= ende && nrSchluessel(b.nr) !== nrSchluessel(k.nr);
      });
      f.folgekaeufe += folge.length;
      f.folgeDb += folge.reduce((a, b) => a + n(b.db1), 0);
      for (const b of folge) if (b.ekFehlt) folgeOhneEk.add(nrSchluessel(b.nr));
      const grenze = e.kleinstGrenze;
      if (folge.some((b) => !b.storniert && b.brutto >= grenze)) f.wiederkaeufer += 1;
    }
  }

  // ── Zeilen: Anzeigen, Angles, ohne Angle, ohne Anzeige, gesamt
  const anzeigenZeilen = new Map<string, BilanzZeile[]>();
  const angleSummen = new Map<string, ZeilenSumme>();
  for (const [adId, s] of summen) {
    if (!adId) continue;
    if (s.spend < 0.005 && s.neukunden === 0 && s.bestandskunden === 0) continue;
    const info = adInfo.get(adId);
    const angle = e.angles.get(adId) ?? null;
    const key = angle ?? "";
    const zeile = zeileAus(s, { schluessel: adId, art: "anzeige", name: info?.name ?? adId, angle, adId, kampagne: info?.kampagne ?? null, adset: info?.adset ?? null }, status);
    anzeigenZeilen.set(key, [...(anzeigenZeilen.get(key) ?? []), zeile]);
    const as = angleSummen.get(key) ?? leereSumme();
    addiere(as, s);
    angleSummen.set(key, as);
  }
  const angles: BilanzZeile[] = [...angleSummen.entries()]
    .map(([key, s]) =>
      zeileAus(
        s,
        key
          ? { schluessel: key, art: "angle", name: key, angle: key, adId: null, kampagne: null, adset: null }
          : { schluessel: "ohne_angle", art: "ohne_angle", name: "Ohne Angle", angle: null, adId: null, kampagne: null, adset: null },
        status,
        (anzeigenZeilen.get(key) ?? []).sort((a, b) => b.spend - a.spend || b.neukunden - a.neukunden),
      ),
    )
    .sort((a, b) => (a.art === "ohne_angle" ? 1 : 0) - (b.art === "ohne_angle" ? 1 : 0) || b.spend - a.spend);
  const ohneSumme = summen.get("");
  const ohneAnzeige = ohneSumme && ohneSumme.neukunden > 0
    ? zeileAus(ohneSumme, { schluessel: "ohne_anzeige", art: "ohne_anzeige", name: "Ohne eindeutige Anzeige", angle: null, adId: null, kampagne: null, adset: null }, status)
    : null;
  const gesamtSumme = leereSumme();
  for (const s of angleSummen.values()) addiere(gesamtSumme, s);
  if (ohneSumme) addiere(gesamtSumme, ohneSumme);
  const gesamt = zeileAus(gesamtSumme, { schluessel: "gesamt", art: "gesamt", name: "Gesamt", angle: null, adId: null, kampagne: null, adset: null }, status);

  // ── Datenlage und Hinweise
  // Lücken erst ab dem ersten Report zählen: davor gab es für diesen Kunden noch keinen Tagesreport
  const alleTage: string[] = [];
  for (let t = reports[0]?.tag ?? e.bis; t <= e.bis && t < e.heute && reports.length > 0; t = tagVerschieben(t, 1)) alleTage.push(t);
  const mitReport = new Set(reports.map((r) => r.tag));
  const tageOhneReport = alleTage.filter((t) => !mitReport.has(t)).length;
  const hinweise = [...e.hinweise];
  if (!e.shop) {
    hinweise.push(
      e.shopifyVerbunden
        ? "Shopify ist verbunden, aber es liegen noch keine Bestellungen in Zovany. Import unter Kundeneinstellungen → Datenimport starten."
        : "Shopify verbinden: Venon liefert je Bestellung keine Kunden-ID, ohne Shopify lassen sich Folgekäufe keinem Kunden zuordnen. Spend, Neukunden, CAC und DB2 Erstkauf stehen trotzdem.",
    );
  } else if (e.shop.readAllOrders === false && status[90] !== "reif") {
    hinweise.push("Ohne Scope read_all_orders liefert Shopify nur die letzten 60 Tage Bestellungen. Das 90-Tage-Fenster fehlt, bis die importierten Bestellungen weit genug zurückreichen.");
  }
  const fensterFehlt = BILANZ_FENSTER.filter((t) => status[t] === "keine_daten");
  if (tageOhneReport > 0) warnungen.push(`${tageOhneReport} Tage seit dem ersten Tagesreport ohne Report: dort fehlen Spend und Erstkäufe.`);
  if (db1Fehlt > 0) warnungen.push(`${db1Fehlt} Erstkäufe ohne DB1 im Tagesreport, sie zählen mit 0.`);
  const ohneKundenkennung = e.shop ? neukunden.filter((k) => !k.kunde).length : 0;
  if (e.shop && ohneKundenkennung > 0) {
    warnungen.push(`${ohneKundenkennung} Erstkäufe ohne Kundenkennung in Shopify (Bestellung nicht importiert oder ohne Kunde). Sie zählen als Neukunden ohne Folgekäufe.`);
  }
  if (mehrdeutig.size > 0) {
    warnungen.push(`${[...mehrdeutig.values()].reduce((a, m) => a + m.bestellungen.length, 0)} Erstkäufe mit mehrdeutigem Anzeigennamen, nicht geraten: ${[...mehrdeutig.keys()].slice(0, 3).join(", ")}${mehrdeutig.size > 3 ? " …" : ""}.`);
  }
  if (doppelteKunden > 0) warnungen.push(`${doppelteKunden} Kunden kamen zweimal als Neukunde vor, gezählt ist nur der erste Kauf.`);
  if (vorherBestellt > 0) warnungen.push(`${vorherBestellt} Neukunden hatten laut Shopify schon vorher bestellt (Tagesreport zählt sie als neu).`);
  if (folgeOhneEk.size > 0) warnungen.push(`${folgeOhneEk.size} Folgebestellungen ohne Einkaufspreis: deren DB ist zu hoch.`);

  const reportsSortiert = reports.map((r) => r.tag);
  return {
    clientId: e.clientId,
    stand: new Date().toISOString(),
    von: e.von,
    bis: e.bis,
    datenlage: {
      stichtag: e.heute,
      zeitzone: e.zeitzone,
      waehrung: e.waehrung,
      reportsVon: reportsSortiert[0] ?? null,
      reportsBis: reportsSortiert[reportsSortiert.length - 1] ?? null,
      tageMitReport: reports.length,
      tageOhneReport,
      quelleKunden: e.shop ? "shopify" : "keine",
      shopifyVerbunden: e.shopifyVerbunden,
      shopifyVon: e.shop?.von ?? null,
      shopifyBis: e.shop?.bis ?? null,
      readAllOrders: e.shop?.readAllOrders ?? null,
      fensterFehlt,
      folgeDbQuelle: e.folgeDbQuelle,
      hinweise,
    },
    gesamt,
    angles,
    ohneAnzeige,
    zuordnung: {
      erstkaeufe: neukunden.length,
      zugeordnet: neukunden.filter((k) => k.adId).length,
      mehrdeutig: [...mehrdeutig.values()],
      ohneAnzeige: [...ohneAnzeigeListe.entries()].map(([name, bestellungen]) => ({ name, bestellungen })),
      ohneKundenkennung,
      doppelteKunden,
      vorherBestellt,
    },
    warnungen,
  };
}

// ── DB1 der Folgekäufe ──────────────────────────────────────────────────────────────────────────────────────

interface ShopOrderZeile {
  id: string;
  shopifyId: string;
  name: string;
  createdAtShop: Date;
  cancelledAtShop: Date | null;
  total: number;
  tax: number;
  refunded: number;
  financialStatus: string | null;
  fulfillmentStatus: string | null;
  customerId: string | null;
  customerOrdersCount: number | null;
  isNewCustomer: boolean | null;
  itemCount: number;
  sourceName: string | null;
  lines: Array<{ title: string; variantTitle: string | null; sku: string | null; quantity: number; price: number; unitCost: number | null; variantShopifyId: string | null }>;
}

/** Storno vor dem Versand: storniert und nie eine Lieferung angelegt. Im Zweifel nicht (konservativ, Ware gilt als verloren). */
function stornoVorVersand(o: ShopOrderZeile): boolean {
  return !!o.cancelledAtShop && (o.fulfillmentStatus === null || o.fulfillmentStatus === "UNFULFILLED");
}

/** Shopify-Bestellung aus dem Import in die Form, die `shopifyAlsQuelle` erwartet. */
function alsShopifyOrder(o: ShopOrderZeile, ekVariante: Map<string, number>): ShopifyOrder {
  return {
    id: o.shopifyId, nr: o.name, createdAt: o.createdAtShop.toISOString(), brutto: o.total, bruttoAktuell: Math.max(0, o.total - o.refunded),
    steuer: o.tax, erstattet: o.refunded, erstattungen: [], storniertAm: o.cancelledAtShop?.toISOString() ?? null, stornoGrund: null,
    finanzstatus: o.financialStatus, versandstatus: o.fulfillmentStatus, versendetAm: null, stornoVorVersand: stornoVorVersand(o),
    test: false, quelleShop: o.sourceName, kundeBestellungen: o.customerOrdersCount, neukunde: o.isNewCustomer, journey: null,
    kanalJourney: "unbekannt",
    // Der Import führt keine Positions-IDs und keine Order-Edits: ohne ID keine Upsell-Erkennung über die Lücke
    artikel: o.lines.map((l) => ({
      id: "", titel: l.title, variante: l.variantTitle, menge: l.quantity, sku: l.sku, einzelpreis: l.price, rabattiertGesamt: l.price * l.quantity,
      ek: l.unitCost ?? (l.variantShopifyId ? ekVariante.get(l.variantShopifyId) ?? null : null),
    })),
    versand: 0, nachtraege: [], nachtraegeBetrag: 0,
    utmBestellung: null,
  };
}

/** DB1 einer Bestellung aus den Shopify-Daten, gleiche Rechnung wie der Tagesreport ohne Venon. */
export function db1AusShopOrder(o: ShopOrderZeile, ekVariante: Map<string, number>, s: TagesreportSettings): { db1: number; ekFehlt: boolean } {
  const so = alsShopifyOrder(o, ekVariante);
  if (so.stornoVorVersand) return { db1: -(so.brutto * s.gebuehrSatz + s.gebuehrFix), ekFehlt: false };
  const d = shopifyAlsQuelle([so], { zeitzone: s.zeitzone || "Europe/Berlin", wareneinsatzSatz: s.wareneinsatzSatz ?? 0, spend: 0 }).details.get(so.id);
  const ekFehlt = !d || d.line_items.some((li) => li.product_cost === null || li.product_cost === undefined) || (o.lines.length === 0 && o.itemCount > 0);
  return { db1: db1AusDetail(s, d).db1, ekFehlt };
}

/** DB1 einer Bestellung aus Venons Kostenaufriss, genau wie im Tagesreport mit Venon. */
function db1AusVenon(o: ShopOrderZeile, d: VenonOrderDetail, s: TagesreportSettings): { db1: number; ekFehlt: boolean } {
  if (stornoVorVersand(o)) return { db1: -(o.total * s.gebuehrSatz + s.gebuehrFix), ekFehlt: false };
  return { db1: db1AusDetail(s, d).db1, ekFehlt: d.line_items.some((li) => li.product_cost === null || li.product_cost === undefined) };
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

// ── Laden ───────────────────────────────────────────────────────────────────────────────────────────────────

export interface AngleBilanzOptionen {
  /** Erstkauf-Zeitraum in Tagen bis gestern, Standard 180, 30 bis 400 */
  tage?: number;
  /** Stichtag für Tests, sonst heute in der Zone des Kunden */
  heute?: string;
  /** Kostenaufriss aus Venon ersetzen (Attrappe im Test) */
  venonDetail?: (shopifyId: string) => Promise<VenonOrderDetail>;
  /** höchstens so viele Venon-Kostenaufrisse je Lauf (Limit 60 je Minute), Rest über Shopify. Standard 150 */
  venonMax?: number;
}

export async function angleBilanz(clientId: string, opt: AngleBilanzOptionen = {}): Promise<AngleBilanz> {
  const tage = Math.min(400, Math.max(30, Math.round(opt.tage ?? 180)));
  const [venonConn, shopConn, letzter] = await Promise.all([
    prisma.venonConnection.findUnique({ where: { clientId }, select: { status: true, apiKey: true, settings: true } }),
    prisma.shopifyConnection.findUnique({ where: { clientId }, select: { status: true, scopes: true, settings: true, lastImportAt: true, timezone: true, currency: true } }),
    prisma.dailyReport.findFirst({ where: { clientId, reportType: REPORT_TYPE }, orderBy: { date: "desc" }, select: { keyMetrics: true } }),
  ]);
  const venonAktiv = venonConn?.status === "active";
  const eigene = (venonAktiv ? venonConn?.settings : shopConn?.settings) as Partial<TagesreportSettings> | null;
  const reportSettings = (letzter?.keyMetrics as unknown as Tagesreport | null)?.settings ?? null;
  const settings = mergeSettings({
    ...(reportSettings ?? {}),
    ...(eigene ?? {}),
    zeitzone: eigene?.zeitzone || reportSettings?.zeitzone || shopConn?.timezone || undefined,
    waehrung: eigene?.waehrung || reportSettings?.waehrung || shopConn?.currency || undefined,
  });
  const zeitzone = settings.zeitzone || "Europe/Berlin";
  const heute = opt.heute ?? heuteIn(zeitzone);
  const von = tagVerschieben(heute, -tage);
  const bis = tagVerschieben(heute, -1);

  const [rows, metaAds, angleRows] = await Promise.all([
    prisma.dailyReport.findMany({
      where: { clientId, reportType: REPORT_TYPE, date: { gte: tagAlsDate(von), lte: tagAlsDate(bis) } },
      orderBy: { date: "asc" },
      select: { date: true, keyMetrics: true },
    }),
    prisma.metaAd.findMany({ where: { clientId }, select: { adId: true, name: true, campaignName: true, adsetName: true } }),
    prisma.anzeigenAngle.findMany({ where: { clientId }, select: { adId: true, angle: true } }),
  ]);
  const reports = rows
    .map((row) => {
      const r = row.keyMetrics as unknown as Tagesreport | null;
      return r ? { ...r, tag: r.tag ?? row.date.toISOString().slice(0, 10) } : null;
    })
    .filter((r): r is Tagesreport => !!r);

  // Spend aus dem Meta-Import nur für Tage, deren Report keine Anzeigen trägt
  const tageOhneAds = reports.filter((r) => (r.ads ?? []).length === 0).map((r) => tagAlsDate(r.tag));
  const insights = tageOhneAds.length
    ? (await prisma.metaAdInsightDay.findMany({ where: { clientId, date: { in: tageOhneAds } }, select: { adId: true, date: true, spend: true } }))
        .map((i) => ({ adId: i.adId, tag: i.date.toISOString().slice(0, 10), spend: n(i.spend) }))
        .filter((i) => i.spend > 0)
    : [];

  const hinweise: string[] = [];
  const shopifyVerbunden = shopConn?.status === "active";
  const bereich = await prisma.shopOrder.aggregate({ where: { clientId }, _min: { createdAtShop: true }, _max: { createdAtShop: true }, _count: { _all: true } });
  let shop: BilanzEingabe["shop"] = null;
  let folgeDbQuelle: BilanzEingabe["folgeDbQuelle"] = null;

  if (bereich._count._all > 0 && bereich._min.createdAtShop && bereich._max.createdAtShop) {
    const scopes = Array.isArray(shopConn?.scopes) ? (shopConn?.scopes as unknown[]).map(String) : null;
    const shopVon = tagIn(bereich._min.createdAtShop, zeitzone);
    const stand = shopConn?.lastImportAt && shopConn.lastImportAt > bereich._max.createdAtShop ? shopConn.lastImportAt : bereich._max.createdAtShop;
    const shopBis = tagIn(stand, zeitzone);

    // Erstkäufe der Reports → Bestellungen → Kunden → alle Bestellungen dieser Kunden
    const nrs = new Set<string>();
    for (const r of reports) for (const m of r.metaListe ?? []) if (m.neu) nrs.add(nrSchluessel(m.nr));
    const namen = [...nrs].flatMap((x) => [x, `#${x}`]);
    const felder = {
      id: true, shopifyId: true, name: true, createdAtShop: true, cancelledAtShop: true, total: true, tax: true, refunded: true,
      financialStatus: true, fulfillmentStatus: true, customerId: true, customerOrdersCount: true, isNewCustomer: true, itemCount: true, sourceName: true,
      lines: { select: { title: true, variantTitle: true, sku: true, quantity: true, price: true, unitCost: true, variantShopifyId: true } },
    } as const;
    const erste: ShopOrderZeile[] = [];
    for (let i = 0; i < namen.length; i += 1000) {
      erste.push(...(await prisma.shopOrder.findMany({ where: { clientId, name: { in: namen.slice(i, i + 1000) } }, select: felder })));
    }
    const erstkaufZeit = new Map<string, number>();
    for (const o of erste) {
      if (!o.customerId) continue;
      const t = o.createdAtShop.getTime();
      erstkaufZeit.set(o.customerId, Math.min(erstkaufZeit.get(o.customerId) ?? Infinity, t));
    }
    const kunden = [...erstkaufZeit.keys()];
    const alle: ShopOrderZeile[] = [];
    for (let i = 0; i < kunden.length; i += 500) {
      alle.push(
        ...(await prisma.shopOrder.findMany({ where: { clientId, customerId: { in: kunden.slice(i, i + 500) } }, select: felder })),
      );
    }
    // Erstkauf-Bestellungen ohne Kunde trotzdem aufnehmen (Nummer bekannt, Kunde fehlt)
    for (const o of erste) if (!o.customerId) alle.push(o);

    // DB1 nur für mögliche Folgekäufe: nach dem Erstkauf, höchstens 90 Tage später
    const erstNrs = new Set(erste.map((o) => nrSchluessel(o.name)));
    const folge = alle.filter((o) => {
      if (!o.customerId || erstNrs.has(nrSchluessel(o.name))) return false;
      const t0 = erstkaufZeit.get(o.customerId);
      const t = o.createdAtShop.getTime();
      return t0 !== undefined && t > t0 && t <= t0 + 90 * TAG_MS;
    });
    const variantIds = [...new Set(folge.flatMap((o) => o.lines.map((l) => l.variantShopifyId).filter((x): x is string => !!x)))];
    const ekVariante = new Map<string, number>();
    if (variantIds.length) {
      for (const v of await prisma.shopVariant.findMany({ where: { clientId, shopifyId: { in: variantIds } }, select: { shopifyId: true, unitCost: true } })) {
        if (v.unitCost !== null) ekVariante.set(v.shopifyId, v.unitCost);
      }
    }
    const db = new Map<string, { db1: number; ekFehlt: boolean; quelle: "venon" | "shopify" }>();
    let venonDetail = opt.venonDetail;
    if (!venonDetail && venonAktiv && venonConn?.apiKey) {
      try {
        const vc = createVenonClient(decryptToken(venonConn.apiKey));
        venonDetail = (id: string) => vc.orderDetail(id);
      } catch {
        hinweise.push("Venon-Schlüssel nicht lesbar, Folgekäufe rechnen mit den Shopify-Daten.");
      }
    }
    const max = Math.max(0, opt.venonMax ?? 150);
    const perVenon = venonDetail ? folge.slice(0, max) : [];
    let venonFehler = 0;
    await mapLimit(perVenon, 3, async (o) => {
      try {
        const d = await venonDetail!(o.shopifyId);
        db.set(o.id, { ...db1AusVenon(o, d, settings), quelle: "venon" });
      } catch {
        venonFehler++;
      }
    });
    for (const o of folge) if (!db.has(o.id)) db.set(o.id, { ...db1AusShopOrder(o, ekVariante, settings), quelle: "shopify" });
    if (venonDetail && folge.length > max) hinweise.push(`${folge.length - max} Folgekäufe über dem Venon-Limit je Lauf, gerechnet mit den Shopify-Daten.`);
    if (venonFehler > 0) hinweise.push(`${venonFehler} Kostenaufrisse aus Venon nicht ladbar, gerechnet mit den Shopify-Daten.`);
    const quellen = new Set([...db.values()].map((x) => x.quelle));
    folgeDbQuelle = quellen.size === 0 ? null : quellen.size > 1 ? "gemischt" : [...quellen][0];

    shop = {
      von: shopVon,
      bis: shopBis,
      readAllOrders: scopes ? scopes.includes("read_all_orders") : null,
      bestellungen: alle.map((o) => {
        const x = db.get(o.id);
        return {
          nr: o.name, kunde: o.customerId, zeit: o.createdAtShop.toISOString(), brutto: n(o.total), storniert: !!o.cancelledAtShop,
          db1: x?.db1 ?? null, db1Quelle: x?.quelle ?? null, ekFehlt: x?.ekFehlt ?? false,
        };
      }),
    };
  }

  return berechneAngleBilanz({
    clientId, heute, von, bis, zeitzone, waehrung: settings.waehrung || "EUR", kleinstGrenze: settings.kleinstbestellungBrutto,
    reports,
    metaAds: metaAds.map((m) => ({ adId: m.adId, name: m.name, kampagne: m.campaignName, adset: m.adsetName })),
    angles: new Map(angleRows.map((a) => [a.adId, a.angle])),
    insights, shop, shopifyVerbunden, folgeDbQuelle, hinweise,
  });
}

// ── Kurzform für den Morgenlauf ─────────────────────────────────────────────────────────────────────────────

const r0 = (x: number | null): number | null => (x === null ? null : Math.round(x));
const r1 = (x: number | null): number | null => (x === null ? null : Math.round(x * 10) / 10);
const r2 = (x: number | null): number | null => (x === null ? null : Math.round(x * 100) / 100);

function kompaktZeile(z: BilanzZeile, name: string): AngleKompaktZeile {
  const f = (t: BilanzFensterTage) => z.fenster.find((x) => x.tage === t)!;
  const laengstes = [...z.fenster].reverse().find((x) => x.status === "reif" && x.verfolgt > 0);
  return {
    angle: name.slice(0, 40),
    werbung: r0(z.spend) ?? 0,
    neukunden: z.neukunden,
    cac: r1(z.cac),
    g30: r1(f(30).gewinnJeNeukunde),
    g60: r1(f(60).gewinnJeNeukunde),
    g90: r1(f(90).gewinnJeNeukunde),
    r30: f(30).reifeKunden,
    r60: f(60).reifeKunden,
    r90: f(90).reifeKunden,
    wk: laengstes ? r2(laengstes.wiederkaufrate) : null,
  };
}

/** Kurzform aus einer fertigen Bilanz, höchstens `maxZeichen` JSON (Standard 1.500). Angles nach Spend, Rest als Zahl. */
export function kompaktAusBilanz(b: AngleBilanz, maxZeichen = 1500): AngleBilanzKompakt {
  const d = b.datenlage;
  const daten = d.quelleKunden === "keine"
    ? "Ohne Shopify-Kunden: Folgekäufe fehlen, nur Erstkauf."
    : `Shopify ${d.shopifyVon} bis ${d.shopifyBis}${d.fensterFehlt.length ? `, fehlt: ${d.fensterFehlt.join("/")} Tage` : ""}${d.readAllOrders === false ? " (ohne read_all_orders)" : ""}.`;
  const zeilen = b.angles.filter((a) => a.spend >= 0.5 || a.neukunden > 0);
  const aus = (angles: AngleKompaktZeile[], weitere: number): AngleBilanzKompakt => ({
    stand: b.datenlage.stichtag,
    erstkaeufe: `${b.von} bis ${b.bis}`,
    daten,
    fenster: Object.fromEntries(b.gesamt.fenster.map((f) => [String(f.tage), f.status])),
    gesamt: kompaktZeile(b.gesamt, "gesamt"),
    angles,
    ...(weitere > 0 ? { weitere } : {}),
  });
  const alle = zeilen.map((z) => kompaktZeile(z, z.name));
  for (let k = alle.length; k >= 0; k--) {
    const out = aus(alle.slice(0, k), alle.length - k);
    if (JSON.stringify(out).length <= maxZeichen) return out;
  }
  return aus([], alle.length);
}

/** Kurzform für den Claude-Kontext des Morgenlaufs (höchstens rund 1.500 Zeichen JSON). */
export async function angleBilanzKompakt(clientId: string): Promise<AngleBilanzKompakt> {
  return kompaktAusBilanz(await angleBilanz(clientId));
}
