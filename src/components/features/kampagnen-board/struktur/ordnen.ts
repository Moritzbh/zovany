/**
 * KAMPAGNEN-BOARD · Filtern nach Facebook-Seite und Ordnen der Anzeigen (rein, ohne React).
 *
 * Seite: Kampagnen auf die Anzeigen einer Seite (Absender) zuschneiden. Ordnen: entweder die Struktur wie im Konto
 * (Kampagne → Ad Set → Anzeigen) oder alle Anzeigen als eine Liste nach Spend, CPA oder Laufzeit, oder in Gruppen je
 * Angle, je Seite oder je Strecke (Marke bzw. Geschäftsstrecke der Kampagne). ABO-Tests bleiben eine Karte je Creative (wie in der Struktur), ihre Zahlen sind die Summe.
 */

import type { AnzeigeAnsicht, KampagneAnsicht } from "@/types/kampagnen-board";
import { zeilenBauen, type AnzeigeEintrag } from "../whiteboard/eintraege";

export type Ordnung = "struktur" | "spend" | "cpa" | "laufzeit" | "angle" | "seite" | "strecke";

export const ORDNUNG_LABEL: Record<Ordnung, string> = {
  struktur: "Kampagnen",
  spend: "Spend",
  cpa: "CPA",
  laufzeit: "Laufzeit",
  angle: "Angle",
  seite: "Seite",
  strecke: "Strecke",
};

export function istOrdnung(x: string | null): x is Ordnung {
  return !!x && x in ORDNUNG_LABEL;
}

export interface SeiteWahl {
  id: string;
  name: string;
  anzahl: number;
}

/** „Seite 1096…“, wenn Meta keinen Namen liefert */
export function seitenText(s: AnzeigeAnsicht["seite"]): string {
  if (!s) return "ohne Seite";
  return s.name ?? `Seite ${s.id}`;
}

/** Alle Seiten, unter denen in diesen Kampagnen Anzeigen stehen, meiste Anzeigen zuerst */
export function seitenIn(kampagnen: KampagneAnsicht[]): SeiteWahl[] {
  const jeId = new Map<string, SeiteWahl>();
  for (const k of kampagnen)
    for (const s of k.adsets)
      for (const a of s.anzeigen) {
        if (!a.seite) continue;
        const x = jeId.get(a.seite.id);
        if (x) x.anzahl += 1;
        else jeId.set(a.seite.id, { id: a.seite.id, name: seitenText(a.seite), anzahl: 1 });
      }
  return [...jeId.values()].sort((a, b) => b.anzahl - a.anzahl || a.name.localeCompare(b.name, "de"));
}

/** Nur die Anzeigen einer Seite; Ad Sets und Kampagnen ohne passende Anzeige fallen weg */
export function nachSeite(kampagnen: KampagneAnsicht[], seiteId: string | null): KampagneAnsicht[] {
  if (!seiteId) return kampagnen;
  const aus: KampagneAnsicht[] = [];
  for (const k of kampagnen) {
    const adsets = k.adsets.map((s) => ({ ...s, anzeigen: s.anzeigen.filter((a) => a.seite?.id === seiteId) })).filter((s) => s.anzeigen.length > 0);
    if (adsets.length) aus.push({ ...k, adsets });
  }
  return aus;
}

/** Zahlen, nach denen geordnet wird: im Zeitraum der Seite (Live) oder über die ganze Laufzeit (Vergangenheit) */
export type Basis = "zeitraum" | "laufzeit";

export interface Wert {
  spend: number;
  kaeufe: number;
  cpa: number | null;
  umsatz: number;
  impressions: number;
  klicks: number;
}

/** Summe mehrerer Werte, CPA neu gerechnet */
export function addiere(liste: Wert[]): Wert {
  const w = { spend: 0, kaeufe: 0, umsatz: 0, impressions: 0, klicks: 0 };
  for (const x of liste) {
    w.spend += x.spend;
    w.kaeufe += x.kaeufe;
    w.umsatz += x.umsatz;
    w.impressions += x.impressions;
    w.klicks += x.klicks;
  }
  return { ...w, cpa: w.kaeufe ? w.spend / w.kaeufe : null };
}

function mitglieder(e: AnzeigeEintrag): AnzeigeAnsicht[] {
  return e.abo ? e.abo.mitglieder.map((m) => m.a) : [e.a];
}

export function wertVon(e: AnzeigeEintrag, basis: Basis): Wert {
  return addiere(
    mitglieder(e).map((a) => {
      const z = basis === "zeitraum" ? a.zahlen : null;
      const l = basis === "laufzeit" ? a.leben : null;
      return {
        spend: z?.spend ?? l?.spend ?? 0,
        kaeufe: z?.kaeufeKlick ?? l?.kaeufe ?? 0,
        umsatz: z?.umsatzKlick ?? l?.umsatz ?? 0,
        impressions: z?.impressions ?? l?.impressions ?? 0,
        klicks: z?.linkClicks ?? l?.linkClicks ?? 0,
        cpa: null,
      };
    }),
  );
}

const TAG_MS = 86_400_000;

/** Tage vom ersten bis zum letzten Tag mit Spend (beide mitgezählt), sonst seit Anlage; null ohne Datum */
export function laufzeitTage(e: AnzeigeEintrag, heute = Date.now()): number | null {
  let von: number | null = null;
  let bis: number | null = null;
  for (const a of mitglieder(e)) {
    const v = a.leben?.von ? Date.parse(`${a.leben.von}T12:00:00Z`) : a.meta?.createdTime ? Date.parse(a.meta.createdTime) : NaN;
    const b = a.leben?.bis ? Date.parse(`${a.leben.bis}T12:00:00Z`) : a.status === "live" ? heute : NaN;
    if (!Number.isNaN(v)) von = von === null ? v : Math.min(von, v);
    if (!Number.isNaN(b)) bis = bis === null ? b : Math.max(bis, b);
  }
  if (von === null) return null;
  return Math.max(1, Math.round(((bis ?? von) - von) / TAG_MS) + 1);
}


/** Höherer Spend zuerst */
function nachSpend(a: Wert, b: Wert): number {
  return b.spend - a.spend;
}

/** Niedrigster CPA zuerst; ohne Kauf danach (weniger verbranntes Geld vor mehr), ohne Spend ganz hinten */
function nachCpa(a: Wert, b: Wert): number {
  const rang = (w: Wert) => (w.cpa !== null ? 0 : w.spend > 0 ? 1 : 2);
  const r = rang(a) - rang(b);
  if (r) return r;
  if (a.cpa !== null && b.cpa !== null) return a.cpa - b.cpa || b.kaeufe - a.kaeufe;
  return a.spend - b.spend;
}

export interface Gruppe {
  key: string;
  /** null = eine Liste ohne Überschrift */
  titel: string | null;
  eintraege: AnzeigeEintrag[];
  summe: Wert;
}

/** Alle Anzeigen der Kampagnen als Karten (ABO-Tests zusammengefasst wie in der Struktur) */
export function alleKarten(kampagnen: KampagneAnsicht[]): AnzeigeEintrag[] {
  return kampagnen.flatMap((k) => zeilenBauen(k).flatMap((z) => z.eintraege));
}

function summeVon(liste: AnzeigeEintrag[], basis: Basis): Wert {
  return addiere(liste.map((e) => wertVon(e, basis)));
}

/** Karten ordnen; Angle und Seite bilden Gruppen (größter Spend zuerst, „ohne …“ ans Ende), darin nach Spend */
export function ordnen(karten: AnzeigeEintrag[], ordnung: Exclude<Ordnung, "struktur">, basis: Basis): Gruppe[] {
  const wert = new Map(karten.map((e) => [e.key, wertVon(e, basis)]));
  const w = (e: AnzeigeEintrag) => wert.get(e.key)!;
  const spendSort = (a: AnzeigeEintrag, b: AnzeigeEintrag) => nachSpend(w(a), w(b)) || a.a.name.localeCompare(b.a.name, "de");

  if (ordnung === "spend") return [{ key: "alle", titel: null, eintraege: [...karten].sort(spendSort), summe: summeVon(karten, basis) }];
  if (ordnung === "cpa")
    return [{ key: "alle", titel: null, eintraege: [...karten].sort((a, b) => nachCpa(w(a), w(b)) || spendSort(a, b)), summe: summeVon(karten, basis) }];
  if (ordnung === "laufzeit") {
    const tage = new Map(karten.map((e) => [e.key, laufzeitTage(e) ?? -1]));
    return [{ key: "alle", titel: null, eintraege: [...karten].sort((a, b) => tage.get(b.key)! - tage.get(a.key)! || spendSort(a, b)), summe: summeVon(karten, basis) }];
  }

  const ohne = ordnung === "angle" ? "ohne Angle" : ordnung === "strecke" ? "ohne Strecke" : "ohne Seite";
  const titelVon = (e: AnzeigeEintrag) =>
    ordnung === "angle" ? e.a.winkel?.trim() || ohne : ordnung === "strecke" ? e.k?.strecke?.trim() || ohne : e.a.seite ? seitenText(e.a.seite) : ohne;
  const jeTitel = new Map<string, AnzeigeEintrag[]>();
  for (const e of karten) {
    const t = titelVon(e);
    const liste = jeTitel.get(t);
    if (liste) liste.push(e);
    else jeTitel.set(t, [e]);
  }
  return [...jeTitel.entries()]
    .map(([titel, liste]) => ({ key: titel, titel, eintraege: liste.sort(spendSort), summe: summeVon(liste, basis) }))
    .sort((a, b) => Number(a.titel === ohne) - Number(b.titel === ohne) || b.summe.spend - a.summe.spend || b.eintraege.length - a.eintraege.length);
}

/**
 * Rang je Anzeige wie bei Brandsearch („Top 1 %“): Platz nach Spend über die ganze Laufzeit unter allen Anzeigen des
 * Kontos, als Prozent aufgerundet. Meta schiebt Budget zu dem, was verkauft; viel Spend über lange Zeit heißt Gewinner.
 * Anzeigen ohne Spend bekommen keinen Rang.
 */
export function raenge(anzeigen: AnzeigeAnsicht[]): Map<string, number> {
  const mitSpend = anzeigen.filter((a) => (a.leben?.spend ?? 0) > 0).sort((a, b) => (b.leben?.spend ?? 0) - (a.leben?.spend ?? 0));
  const n = mitSpend.length;
  return new Map(mitSpend.map((a, i) => [a.key, Math.max(1, Math.ceil(((i + 1) / n) * 100))]));
}
