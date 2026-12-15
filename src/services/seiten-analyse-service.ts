/**
 * SEITEN-ANALYSE · Ansicht aus der Datenbank und Sitzungsliste live aus PostHog.
 *
 * `ladeSeitenAnalyse` liest nur aus der Datenbank: SeitenFunnelTag und SeitenFunnelImport (Seiten-Funnel), SeitenFaktTag
 * (Tagesfakten aus src/services/seiten-analyse-import.ts), MetaAd und MetaAdInsightDay (Ankunft). Die Filter Zielseite,
 * Kennung und Traffic wirken auf alle Blöcke; Ausnahmen stehen in der Zählregel des Blocks (Ereignisse je Name,
 * Tempo nach der Seite des Aufrufs). Jeder Block trägt seine Quelle mit Zählregel, Basis, Stand, Links und HogQL.
 *
 * Filter Ergebnis (seit 29.09.2026, Version 5): `gekauft` und `abbrecher` lesen die Fakten der Gruppe (`<art>#gekauft`),
 * `nicht_gekauft` rechnet Gesamt minus `gekauft` (Zählwerte und Verteilungen, nie unter 0). Checkout und Messung bleiben
 * ungefiltert. Tage, deren Fakten noch keine Gruppen tragen, zählen mit Filter Ergebnis nicht.
 *
 * Befunde sind regelbasiert (keine KI), mit Beleg, sortiert nach verlorenen Sitzungen. Sie entscheiden über hinsehen
 * und reparieren. `belastbar` ist nur wahr, wenn die Mindestmenge erreicht und, wo getestet wird, p < 0,05 ist.
 *
 * `ladeSitzungen` fragt PostHog live (einzelne Sitzungen, neueste zuerst) und prüft, ob eine Aufnahme vorliegt.
 *
 * Nichts wird geschätzt: nicht gemessen ist null.
 */

import { prisma } from "@/lib/prisma";
import { getPosthogCredentials, posthogClientAus, pruefeZeitzone } from "@/lib/posthog-credentials";
import { POSTHOG_HOST, sqlText, type PosthogClient } from "@/lib/posthog-api";
import { funnelSchluessel, funnelUrl, normUtm } from "@/services/kampagnen-board-service";
import { seiteImText, seitenIdentitaet } from "@/lib/seiten-identitaet";
import {
  hypotheseAbbruch,
  hypotheseAnkunft,
  hypotheseCheckout,
  hypotheseFaq,
  hypotheseGalerie,
  hypotheseImportFehlt,
  hypotheseKaufknopfTief,
  hypotheseLesetiefe,
  hypotheseOhneZustimmung,
  hypotheseRage,
  hypotheseSegment,
  hypotheseSignalAnzeige,
  hypotheseSignalSeite,
  hypotheseTempo,
} from "@/services/seiten-analyse-hypothesen";
import { heuteIn, istGueltigerTag, tagVerschieben } from "@/services/tagesreport-service";
import {
  ART_KAUFKNOPF_SEITE,
  MAX_ANSICHT_TAGE,
  MESS_SCHRITTE,
  SCHRITT_EREIGNIS,
  SIGNAL_MIN_SITZUNGEN,
  SIGNAL_P,
  SeitenFunnelFehler,
  abfrageSitzungen,
  addiere,
  aufnahmenLink,
  ersterTieferSchritt,
  hatKaufknopf,
  heatmapLink,
  kennzahlen,
  ladeKontext,
  median,
  neuerAkku,
  ohne as akkuOhne,
  ordneZu,
  prozent,
  schritteMitKaufknopf,
  seiteKurz,
  seitenFilter,
  sitzungAusZeile,
  tageZwischen,
  verbindungAnsicht,
  zielseiteFuerSitzung,
  zweiAnteileTest,
  type Akku,
  type GespeicherteZeile,
  type MessSchritt,
  type ZuordnungsKontext,
  mitternachtUtc,
  baueSeitenFunnel,
  type SeitenFunnelDaten,
} from "@/services/seiten-funnel-service";
import {
  MARKER,
  OHNE_FOLGESEITE,
  SEGMENT_ARTEN,
  TEMPO_WERTE,
  ZEIT_SCHRITTE,
  abfrageCheckouts,
  abfrageEreignisse,
  abfrageKaufZeiten,
  abfrageKaufknopfWege,
  abfrageKlicks,
  abfrageSitzungsFakten,
  abfrageTempo,
  abfrageBilder,
  abfrageBildAufrufe,
  istInApp,
  teileArt,
  type Abschnitt,
  type BilderExtra,
  type EinzelneTiefe,
} from "@/services/seiten-analyse-import";
import { bildUrlFuer, screenshotName } from "@/services/kampagnen-board-service";
import { ladeVersionen } from "@/services/seite-live-service";
import { abschnitteMitReichweite, baueSeiteLesen, leseSeitenkarte } from "@/lib/seite-lesen";
import { aufnahmeFaellig } from "@/services/seiten-aufnahme-regel";
import { hypotheseAbschnittTief, hypotheseAenderung } from "@/services/seiten-analyse-hypothesen";
import { FUNNEL_SCHRITT_LABEL, SCHWELLE_SITZUNGEN_JE_TAG, type FunnelSchrittId, type FunnelZeile, type SchrittZahlen, type SeitenFunnelAnsicht } from "@/types/seiten-funnel";
import {
  ABSCHNITT_ART_LABEL,
  ART_FUNNEL_GRUPPE,
  BEISPIELE_UNTER,
  BELASTBAR_AB_SITZUNGEN,
  BILD_EREIGNIS,
  ERGEBNIS_LABEL,
  FAKT_GRUPPEN,
  GRUPPEN_FAKT_ARTEN,
  MARKEN_AB_SITZUNGEN,
  VERGLEICH_LABEL,
  type EinzelneSitzung,
  type Ergebnis,
  type ErgebnisBlock,
  type ErgebnisVergleich,
  type FaktGruppe,
  type GruppenStufe,
  type VergleichAbschnitt,
  type VergleichBilder,
  type VergleichGeraet,
  type VergleichGruppeId,
  type VergleichSeite,
  type Seitenkarte,
  type SeiteLesen,
  type SeitenVersion,
  MAX_ANZEIGEN_JE_SEITE,
  MAX_SEITENVERLAUF_SEITEN,
  SEITENVERLAUF_MAX_BILDSCHIRME,
  SEITENVERLAUF_SCHRITTE,
  SEITENVERLAUF_SCHRITTWEITE,
  CHECKOUT_SCHRITTE,
  CHECKOUT_SCHRITT_LABEL,
  SEGMENT_LABEL,
  TEMPO_SCHWELLEN,
  type AnalyseFilter,
  type Ankunft,
  type Befund,
  type BildZeile,
  type BilderAuswertung,
  type BilderBlock,
  type BilderSeite,
  type SeitenBlock,
  type SeitenIdentitaet,
  type SeitenZeile,
  type CheckoutBlock,
  type CheckoutSchrittId,
  type ElementRolle,
  type FilterAuswahl,
  type KlickBlock,
  type KlickElement,
  type Lage,
  type LesetiefeBlock,
  type LesetiefeSeite,
  type MessungBlock,
  type Quelle,
  type SegmentArt,
  type SegmentBlock,
  type SegmentZeile,
  type SeitenAnalyseAnsicht,
  type SeitenverlaufBlock,
  type SeitenverlaufGeraet,
  type SeitenverlaufSeite,
  type SitzungZeile,
  type SitzungenAbfrage,
  type SitzungenAnsicht,
  type TagesPunkt,
  type TempoBlock,
  type TempoUrteil,
  type TempoWert,
  type TempoZeile,
  type WegZeile,
  type WegeBlock,
  type ZeitBis,
} from "@/types/seiten-analyse";

// ─────────────────────────────── Grundlagen ───────────────────────────────

export interface AnalyseAbfrage {
  von?: string;
  bis?: string;
  seite?: string;
  kennung?: string;
  traffic?: "alle" | "anzeigen" | "ohne";
  /** Ergebnis der Sitzung, ohne Angabe alle */
  ergebnis?: Ergebnis;
  /** mit `seite`: nur die Tage nach der letzten Änderung der Seite */
  seit?: "aenderung";
}

/** Höchstens so viele Elemente, Folgeseiten und Ausstiegsseiten zeigt die Ansicht */
export const MAX_ELEMENTE_ANSICHT = 200;
export const MAX_WEGE_ANSICHT = 50;
/** Höchstens so viele Befunde trägt die Ansicht; die Übersicht zählt je Seite alle, auch die darüber hinaus */
export const MAX_BEFUNDE = 40;
/** Je Seite rechnet die Übersicht die Befunde nur für die größten Seiten (meiste Sitzungen zuerst) */
export const MAX_SEITEN_MIT_BEFUNDEN = 40;
/** Galerie: sieht die Hälfte höchstens diesen Anteil der Bilder, ist das ein Befund */
export const GALERIE_NIEDRIG = 0.34;
/** FAQ: ab diesem Anteil der Sitzungen gilt eine Frage als oft geöffnet */
export const FAQ_OFT = 0.05;
/** Ankunft: unter dieser Quote (Sitzungen je Link-Klick) gilt sie als auffällig */
export const ANKUNFT_SCHWELLE = 0.7;
/** Anteil ohne Zustimmung, ab dem die Messung als auffällig gilt */
export const OHNE_ZUSTIMMUNG_SCHWELLE = 0.4;
/** Lesetiefe: eine Quote „Kaufknopf im Bild“ unter diesem Wert gilt in der Regel „Lesetiefe“ als niedrig */
export const KAUFBEREICH_NIEDRIG = 0.3;
/** Lesetiefe: unter so vielen Sitzungen mit Scrolltiefe entsteht kein Befund (einzelne Sitzungen sind kein Muster) */
export const BEFUND_MIN_SITZUNGEN = 10;
/** Schwellen der Lesetiefe in Prozent */
export const LESETIEFE_SCHWELLEN = [10, 25, 50, 75, 90, 100];
/** Längster Zeitraum der Sitzungsliste (live) */
export const MAX_SITZUNGEN_TAGE = 31;
const SITZUNGEN_SEITE = 1000;
const SITZUNGEN_ABRUFE = 10;

const alsDatum = (t: string): Date => new Date(`${t}T00:00:00.000Z`);
const tagAus = (d: Date): string => d.toISOString().slice(0, 10);
const zahl = (x: unknown): number | null => {
  const v = typeof x === "number" ? x : typeof x === "string" && x.trim() !== "" ? Number(x) : NaN;
  return Number.isFinite(v) ? v : null;
};
const text = (x: unknown): string | null => (typeof x === "string" && x.trim() !== "" ? x : null);
const objekt = (x: unknown): Record<string, unknown> => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {});
const anteil = (teil: number, ganz: number): number | null => (ganz > 0 ? teil / ganz : null);
const dezimal = (x: number, stellen = 1): string => x.toFixed(stellen).replace(".", ",");
const pText = (p: number): string => (p < 0.001 ? "p < 0,001" : `p = ${p.toFixed(3).replace(".", ",")}`);
const GANZER_BEREICH: Abschnitt = { von: "0", bis: "ffffffff-ffff-ffff-ffff-ffffffffffff" };

type AufnahmeFilter = ReturnType<typeof seitenFilter>[number];
interface Verbindung {
  host: string;
  projekt: string;
}

// ─────────────────────────────── Verteilungen (rein, getestet) ───────────────────────────────

/** Verteilung aus JSON lesen (Wert → Anzahl) */
export function alsVerteilung(j: unknown): Map<number, number> {
  const m = new Map<number, number>();
  for (const [k, v] of Object.entries(objekt(j))) {
    const wert = Number(k);
    const n = zahl(v) ?? 0;
    if (Number.isFinite(wert) && n > 0) m.set(wert, (m.get(wert) ?? 0) + n);
  }
  return m;
}

export function addiereVerteilung(ziel: Map<number, number>, j: unknown): void {
  for (const [k, n] of alsVerteilung(j)) ziel.set(k, (ziel.get(k) ?? 0) + n);
}

export const summeVerteilung = (m: Map<number, number>): number => [...m.values()].reduce((s, n) => s + n, 0);

/**
 * Perzentil einer Verteilung (Wert → Anzahl) nach dem nächsten Rang: der kleinste Wert, bis zu dem mindestens der
 * Anteil p aller Messungen liegt. p zwischen 0 und 1. null ohne Messung.
 */
export function perzentil(m: Map<number, number>, p: number): number | null {
  const werte = [...m.entries()].filter(([, n]) => n > 0).sort((a, b) => a[0] - b[0]);
  const gesamt = werte.reduce((s, [, n]) => s + n, 0);
  if (!gesamt) return null;
  const rang = Math.max(1, Math.ceil(Math.min(1, Math.max(0, p)) * gesamt));
  let kum = 0;
  for (const [w, n] of werte) {
    kum += n;
    if (kum >= rang) return w;
  }
  return werte[werte.length - 1][0];
}

/** Urteil nach den Schwellen von Google Web Vitals */
export function tempoUrteil(w: TempoWert, wert: number | null): TempoUrteil | null {
  if (wert === null) return null;
  const s = TEMPO_SCHWELLEN[w];
  return wert <= s.gut ? "gut" : wert > s.schlecht ? "schlecht" : "mittel";
}

/** Lesetiefe aus der Scroll-Verteilung (Prozent → Sitzungen) */
export function lesetiefeAus(m: Map<number, number>): Pick<LesetiefeSeite, "sitzungen" | "median" | "erreicht" | "verteilung"> {
  const sitzungen = summeVerteilung(m);
  const verteilung = Array.from({ length: 11 }, () => 0);
  for (const [w, n] of m) verteilung[Math.max(0, Math.min(10, Math.floor(w / 10)))] += n;
  const erreicht = LESETIEFE_SCHWELLEN.map((tiefe) => ({
    tiefe,
    anteil: sitzungen > 0 ? [...m.entries()].reduce((s, [w, n]) => s + (w >= tiefe ? n : 0), 0) / sitzungen : 0,
  }));
  return { sitzungen, median: median(m), erreicht, verteilung };
}

// ─────────────────────────────── Filter (rein, getestet) ───────────────────────────────

export function analyseFilter(a: AnalyseAbfrage): AnalyseFilter {
  return { seite: a.seite?.trim() || null, kennung: a.kennung?.trim() || null, traffic: a.traffic ?? "alle", ergebnis: a.ergebnis ?? "alle" };
}

export const ergebnisVon = (f: Pick<AnalyseFilter, "ergebnis">): Ergebnis => f.ergebnis ?? "alle";

/** Ob eine Zeile (Zielseite, Kennung) im Ausschnitt liegt */
export function passtZumFilter(f: AnalyseFilter, z: { zielseite: string; kennung: string }): boolean {
  if (f.seite && z.zielseite !== f.seite) return false;
  if (f.kennung && normUtm(z.kennung) !== normUtm(f.kennung)) return false;
  if (f.traffic === "anzeigen" && !z.kennung) return false;
  if (f.traffic === "ohne" && z.kennung) return false;
  return true;
}

const filterAktiv = (f: AnalyseFilter): boolean => !!f.seite || !!f.kennung || f.traffic !== "alle" || ergebnisVon(f) !== "alle";

const ERGEBNIS_TEXT: Record<Exclude<Ergebnis, "alle">, string> = {
  gekauft: "nur Sitzungen mit zugeordnetem Kauf",
  abbrecher: "nur Sitzungen mit Kaufknopf-Klick, Warenkorb oder Checkout ohne Kauf",
  nicht_gekauft: "nur Sitzungen ohne zugeordneten Kauf (Gesamt minus gekauft)",
};

export function filterText(f: AnalyseFilter): string {
  const e = ergebnisVon(f);
  const teile = [f.seite ? `Zielseite ${seiteKurz(f.seite)}` : null, f.kennung ? `Kennung ${f.kennung}` : null, f.traffic === "anzeigen" ? "nur Sitzungen mit utm_content" : f.traffic === "ohne" ? "nur Sitzungen ohne utm_content" : null, e !== "alle" ? ERGEBNIS_TEXT[e] : null].filter(Boolean);
  return teile.length ? `Ausschnitt: ${teile.join(", ")}.` : "Ausschnitt: alle Sitzungen.";
}

// ─────────────────────────────── Fakten lesen ───────────────────────────────

export interface Fakt {
  tag: string;
  art: string;
  zielseite: string;
  kennung: string;
  schluessel: string;
  label: string;
  sitzungen: number;
  ereignisse: number;
  /** fehlt in Zeilen von vor dem 29.09.2026: nicht gemessen */
  kaufblock?: number | null;
  kaufbereich: number | null;
  kaufknopf: number | null;
  warenkorb: number | null;
  checkout: number | null;
  kauf: number | null;
  extra: Record<string, unknown>;
  createdAt: Date | null;
}

const marker = (f: Fakt): string | null => text(f.extra.marker);

/** Fakt als Tageszeile des Seiten-Funnels, damit Akku und Kennzahlen dieselbe Rechnung nutzen */
function alsZeile(f: Fakt): GespeicherteZeile {
  return {
    tag: f.tag,
    kennung: f.kennung,
    utmCampaign: "",
    utmSource: "",
    zielseite: f.zielseite,
    zielseiteUrl: null,
    sitzungen: f.sitzungen,
    kaufblock: f.kaufblock ?? null,
    kaufbereich: f.kaufbereich,
    kaufknopf: f.kaufknopf,
    warenkorb: f.warenkorb,
    checkout: f.checkout,
    kauf: f.kauf,
    absprung: zahl(f.extra.absprung) ?? 0,
    absprungBasis: zahl(f.extra.absprungBasis) ?? 0,
    scrollVerteilung: f.extra.scrollVerteilung ?? {},
    dauerVerteilung: f.extra.dauerVerteilung ?? {},
    ohneZustimmung: zahl(f.extra.ohneZustimmung) ?? 0,
  };
}

const juengster = (daten: (Date | null | undefined)[]): string | null => {
  let max = 0;
  for (const d of daten) if (d && d.getTime() > max) max = d.getTime();
  return max ? new Date(max).toISOString() : null;
};

// ─────────────────────────────── Ergebnis: Gruppen und Abziehen (rein, getestet) ───────────────────────────────

const minus = (a: number, b: number): number => Math.max(0, a - b);

/**
 * `extra` einer Gesamtzeile minus `extra` der Gruppe: Zahlen werden abgezogen (nie unter 0), Verteilungen und
 * verschachtelte Zähler je Schlüssel, Listen mit `id` verlieren die Einträge der Gruppe, alles andere (Texte, null)
 * bleibt wie in der Gesamtzeile.
 */
export function zieheExtraAb(a: unknown, b: unknown): unknown {
  if (typeof a === "number") return typeof b === "number" ? minus(a, b) : a;
  if (Array.isArray(a)) {
    if (!Array.isArray(b)) return a;
    const weg = new Set(b.map((x) => text(objekt(x).id)).filter((x): x is string => !!x));
    return a.filter((x) => {
      const id = text(objekt(x).id);
      return !id || !weg.has(id);
    });
  }
  if (a && typeof a === "object") {
    const von = objekt(b);
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(a as Record<string, unknown>)) out[k] = k in von ? zieheExtraAb(v, von[k]) : v;
    return out;
  }
  return a;
}

const schrittMinus = (a: number | null | undefined, b: number | null | undefined): number | null => (a === null || a === undefined ? null : minus(a, b ?? 0));

/** Gesamtzeile minus Zeile der Gruppe: Sitzungen, Ereignisse, Schritte und `extra`, nie unter 0 */
export function zieheFaktAb(a: Fakt, b: Fakt): Fakt {
  return {
    ...a,
    sitzungen: minus(a.sitzungen, b.sitzungen),
    ereignisse: minus(a.ereignisse, b.ereignisse),
    kaufblock: a.kaufblock === undefined ? undefined : schrittMinus(a.kaufblock, b.kaufblock),
    kaufbereich: schrittMinus(a.kaufbereich, b.kaufbereich),
    kaufknopf: schrittMinus(a.kaufknopf, b.kaufknopf),
    warenkorb: schrittMinus(a.warenkorb, b.warenkorb),
    checkout: schrittMinus(a.checkout, b.checkout),
    kauf: schrittMinus(a.kauf, b.kauf),
    extra: zieheExtraAb(a.extra, b.extra) as Record<string, unknown>,
  };
}

/** Tageszeile des Seiten-Funnels minus Zeile der Gruppe */
export function zieheZeileAb(a: GespeicherteZeile, b: GespeicherteZeile): GespeicherteZeile {
  return {
    ...a,
    sitzungen: minus(a.sitzungen, b.sitzungen),
    kaufblock: a.kaufblock === undefined ? undefined : schrittMinus(a.kaufblock, b.kaufblock),
    kaufbereich: schrittMinus(a.kaufbereich, b.kaufbereich),
    kaufknopf: schrittMinus(a.kaufknopf, b.kaufknopf),
    warenkorb: schrittMinus(a.warenkorb, b.warenkorb),
    checkout: schrittMinus(a.checkout, b.checkout),
    kauf: schrittMinus(a.kauf, b.kauf),
    absprung: minus(a.absprung, b.absprung),
    absprungBasis: minus(a.absprungBasis, b.absprungBasis),
    scrollVerteilung: zieheExtraAb(objekt(a.scrollVerteilung), objekt(b.scrollVerteilung)),
    dauerVerteilung: zieheExtraAb(objekt(a.dauerVerteilung), objekt(b.dauerVerteilung)),
    ohneZustimmung: minus(a.ohneZustimmung, b.ohneZustimmung),
  };
}

/** Funnel-Zeile einer Gruppe (`funnel#gekauft`) als Tageszeile des Seiten-Funnels */
export function funnelZeileAus(f: Fakt): GespeicherteZeile {
  const x = f.extra;
  return {
    tag: f.tag,
    kennung: f.kennung,
    utmCampaign: text(x.utmCampaign) ?? "",
    utmSource: text(x.utmSource) ?? "",
    zielseite: f.zielseite,
    zielseiteUrl: text(x.zielseiteUrl),
    sitzungen: f.sitzungen,
    kaufblock: f.kaufblock ?? null,
    kaufbereich: f.kaufbereich,
    kaufknopf: f.kaufknopf,
    warenkorb: f.warenkorb,
    checkout: f.checkout,
    kauf: f.kauf,
    absprung: zahl(x.absprung) ?? 0,
    absprungBasis: zahl(x.absprungBasis) ?? 0,
    scrollVerteilung: x.scrollVerteilung ?? {},
    dauerVerteilung: x.dauerVerteilung ?? {},
    ohneZustimmung: zahl(x.ohneZustimmung) ?? 0,
  };
}

const faktKey = (f: Pick<Fakt, "tag" | "art" | "zielseite" | "kennung" | "schluessel">): string => [f.tag, f.art, f.zielseite, f.kennung, f.schluessel].join("\u0000");
const zeileKey = (z: Pick<GespeicherteZeile, "tag" | "kennung" | "utmCampaign" | "utmSource" | "zielseite">): string => [z.tag, z.kennung, z.utmCampaign, z.utmSource, z.zielseite].join("\u0000");
const MIT_GRUPPEN: ReadonlySet<string> = new Set(GRUPPEN_FAKT_ARTEN);

/** Gespeicherte Fakten getrennt nach Gesamt und Gruppe; die Art der Gruppen-Zeilen ist wieder die Art ohne Gruppe */
export interface FaktenNachGruppe {
  gesamt: Fakt[];
  gruppen: Record<FaktGruppe, Fakt[]>;
  funnel: Record<FaktGruppe, GespeicherteZeile[]>;
}

export function trenneFakten(alle: Fakt[]): FaktenNachGruppe {
  const out: FaktenNachGruppe = { gesamt: [], gruppen: { gekauft: [], abbrecher: [] }, funnel: { gekauft: [], abbrecher: [] } };
  for (const f of alle) {
    const t = teileArt(f.art);
    if (!t.gruppe) out.gesamt.push(f);
    else if (t.art === ART_FUNNEL_GRUPPE) out.funnel[t.gruppe].push(funnelZeileAus(f));
    else out.gruppen[t.gruppe].push({ ...f, art: t.art });
  }
  return out;
}

/**
 * Fakten für ein Ergebnis. `alle` sind die Gesamtzeilen. `gekauft` und `abbrecher` sind die Zeilen der Gruppe, dazu
 * die Zeilen ohne Gruppen (Checkout, Ereignisse, Läufe), die ungefiltert bleiben. `nicht_gekauft` ist jede Gesamtzeile
 * minus die Zeile der Gruppe `gekauft` mit demselben Schlüssel; Zeilen, in denen nichts übrig bleibt, fallen weg.
 * `tage` begrenzt auf Tage, deren Import die Gruppen geschrieben hat.
 */
export function faktenFuerErgebnis(n: FaktenNachGruppe, ergebnis: Ergebnis, tage?: ReadonlySet<string>): Fakt[] {
  if (ergebnis === "alle") return n.gesamt;
  const gilt = (f: Fakt): boolean => !tage || tage.has(f.tag);
  const fest = n.gesamt.filter((f) => !MIT_GRUPPEN.has(f.art) || marker(f) === "gekuerzt");
  if (ergebnis !== "nicht_gekauft") return [...fest, ...n.gruppen[ergebnis].filter(gilt)];
  const kaeufer = new Map(n.gruppen.gekauft.map((f) => [faktKey(f), f]));
  const out: Fakt[] = [...fest];
  for (const f of n.gesamt) {
    if (!MIT_GRUPPEN.has(f.art) || marker(f) === "gekuerzt" || !gilt(f)) continue;
    const k = kaeufer.get(faktKey(f));
    const rest = k ? zieheFaktAb(f, k) : f;
    if (rest.sitzungen > 0 || rest.ereignisse > 0) out.push(rest);
  }
  return out;
}

/** Tageszeilen des Seiten-Funnels für ein Ergebnis, Regeln wie `faktenFuerErgebnis` */
export function zeilenFuerErgebnis(gesamt: GespeicherteZeile[], funnel: Record<FaktGruppe, GespeicherteZeile[]>, ergebnis: Ergebnis, tage?: ReadonlySet<string>): GespeicherteZeile[] {
  if (ergebnis === "alle") return gesamt;
  const gilt = (z: GespeicherteZeile): boolean => !tage || tage.has(z.tag);
  if (ergebnis !== "nicht_gekauft") return funnel[ergebnis].filter(gilt);
  const kaeufer = new Map(funnel.gekauft.map((z) => [zeileKey(z), z]));
  const out: GespeicherteZeile[] = [];
  for (const z of gesamt) {
    if (!gilt(z)) continue;
    const k = kaeufer.get(zeileKey(z));
    const rest = k ? zieheZeileAb(z, k) : z;
    if (rest.sitzungen > 0) out.push(rest);
  }
  return out;
}

/** Stufe einer Gruppe nach ihrer Zahl an Sitzungen */
export function gruppenStufe(n: number): GruppenStufe {
  return n <= 0 ? "leer" : n < BEISPIELE_UNTER ? "beispiele" : n < BELASTBAR_AB_SITZUNGEN ? "richtung" : "belastbar";
}

const ZAHLWORT = ["null", "ein", "zwei", "drei", "vier"];
/** „3 Käufer-Sitzungen, das ist keine Statistik, sondern drei Beispiele.“ */
export function beispieleSatz(n: number, wer: string): string {
  if (n <= 0) return `Keine ${wer}-Sitzung im Ausschnitt.`;
  if (n === 1) return `1 ${wer}-Sitzung, das ist keine Statistik, sondern ein Beispiel.`;
  return `${n} ${wer}-Sitzungen, das ist keine Statistik, sondern ${ZAHLWORT[n] ?? n} Beispiele.`;
}

/** Der Satz, der am Filter Ergebnis steht */
export function ergebnisHinweis(ohneZustimmung: number | null): string {
  const x = ohneZustimmung === null ? "Wie viele im Zeitraum abgelehnt haben, ist nicht gemessen." : `Im Zeitraum haben ${prozent(ohneZustimmung)} abgelehnt.`;
  return `Käufe lassen sich nur Besuchern mit Cookie-Zustimmung zuordnen. Wer ablehnt und kauft, steht bei „Nicht gekauft“. ${x}`;
}

// ─────────────────────────────── Blöcke (rein, getestet) ───────────────────────────────

interface Umfeld {
  verbindung: Verbindung | null;
  zone: string;
  von: string;
  bis: string;
  filter: AnalyseFilter;
  /** Sitzungen des Ausschnitts (Seiten-Funnel) */
  sitzungen: number;
  standFunnel: string | null;
  standFakten: string | null;
  zielUrls: Map<string, string>;
  /** im Zeitraum gemeldete Seiten mit Kaufknopf (Basis der Quoten) */
  kaufknopfSeiten: ReadonlySet<string>;
  /** Identität einer Seite aus ihrem Schlüssel, mit gespeicherter Adresse und Screenshot */
  ident: (key: string) => SeitenIdentitaet;
  /** gespeicherte Seitenkarten (mit Zeitpunkt der Speicherung) und Versionen je Zielseite; fehlt in Tests der reinen Funktionen */
  seitenkarten?: ReadonlyMap<string, Seitenkarte>;
  versionen?: ReadonlyMap<string, SeitenVersion[]>;
}

/** Identität je Schlüssel, einmal gebaut und wiederverwendet */
export function identitaeten(zielUrls: ReadonlyMap<string, string>, screenshots: ReadonlyMap<string, { url: string; stand: string }>): (key: string) => SeitenIdentitaet {
  const cache = new Map<string, SeitenIdentitaet>();
  return (key) => {
    let s = cache.get(key);
    if (!s) {
      s = seitenIdentitaet(key, { url: zielUrls.get(key) ?? null, bild: screenshots.get(key)?.url ?? null });
      cache.set(key, s);
    }
    return s;
  };
}

/** Zusatz zu jeder Zählregel mit Quoten */
export const QUOTEN_REGEL =
  "Quoten rechnen je Besuch einer Seite mit Kaufknopf: nur Sitzungen, deren Einstiegsseite einen Kaufknopf hat (ein $pageview der Seite trägt kauf_knopf_oben, oder auf ihr kam buy_block_viewed, buy_zone_viewed oder buy_button_clicked vor, oder ihr Pfad enthält /products/), und nur Tage, an denen der Schritt gemessen wurde. Ein Schritt gilt erst ab dem Tag nach seinem ersten Ereignis als gemessen.";

/** Filter für die Aufnahmen aus dem Ausschnitt der Ansicht */
function ausschnittFilter(f: AnalyseFilter): AufnahmeFilter[] {
  const out: AufnahmeFilter[] = [];
  if (f.kennung) out.push({ key: "$entry_utm_content", type: "session", operator: "exact", value: [f.kennung] });
  else if (f.traffic === "ohne") out.push({ key: "$entry_utm_content", type: "session", operator: "is_not_set", value: null });
  if (f.seite) out.push(...seitenFilter(f.seite));
  return out;
}

function standardLinks(u: Umfeld): { label: string; url: string }[] {
  const links: { label: string; url: string }[] = [];
  const aufnahmen = aufnahmenLink(u.verbindung, u.von, u.bis, ausschnittFilter(u.filter));
  if (aufnahmen) links.push({ label: "Aufnahmen des Ausschnitts", url: aufnahmen });
  if (u.filter.seite) {
    const hm = heatmapLink(u.verbindung, u.zielUrls.get(u.filter.seite) ?? funnelUrl(`https://${u.filter.seite}`));
    if (hm) links.push({ label: "Heatmap der Zielseite", url: hm });
  }
  return links;
}

function quelle(u: Umfeld, q: { system?: Quelle["system"]; ereignisse: string[]; regel: string; sitzungen?: number; anzahl?: number | null; stand?: string | null; links?: { label: string; url: string }[]; hogql?: string | null }): Quelle {
  return {
    system: q.system ?? "posthog",
    ereignisse: q.ereignisse,
    regel: `${q.regel} ${filterText(u.filter)}`,
    basis: { sitzungen: q.sitzungen ?? u.sitzungen, ereignisse: q.anzahl ?? null },
    stand: q.stand === undefined ? u.standFakten : q.stand,
    links: q.links ?? standardLinks(u),
    hogql: q.hogql ?? null,
  };
}

/** Segment-Wert als Aufnahmen-Filter, wo PostHog die Eigenschaft an der Sitzung oder am Ereignis führt */
function segmentFilter(art: SegmentArt, key: string): AufnahmeFilter[] | null {
  const ereignis = (eigenschaft: string): AufnahmeFilter[] => [{ key: eigenschaft, type: "event", operator: "exact", value: [key] } as unknown as AufnahmeFilter];
  if (key.startsWith("(")) return null;
  switch (art) {
    case "geraet":
      return ereignis("$device_type");
    case "browser":
      return ereignis("$browser");
    case "os":
      return ereignis("$os");
    case "land":
      return ereignis("$geoip_country_code");
    case "kanal":
      return [{ key: "$channel_type", type: "session", operator: "exact", value: [key] }];
    default:
      return null;
  }
}

const SEGMENT_REGEL: Record<SegmentArt, string> = {
  geraet: "Gerät des ersten Seitenaufrufs der Sitzung ($device_type).",
  browser: "Browser des ersten Seitenaufrufs ($browser); „Facebook Mobile“ und „Instagram“ sind In-App-Browser.",
  os: "Betriebssystem des ersten Seitenaufrufs ($os).",
  land: "Land des ersten Seitenaufrufs nach IP ($geoip_country_code).",
  stunde: "Stunde des Sitzungsbeginns in der Zeitzone der Verbindung.",
  besucher: "wieder = dieselbe distinct_id hatte in den 90 Tagen vor Sitzungsbeginn schon eine Sitzung mit Seitenaufruf; Sitzungen ohne Cookie sind unbekannt, weil ihre Kennung täglich wechselt.",
  kanal: "Kanal der Sitzung nach PostHog ($channel_type der sessions-Tabelle).",
  breite: "Breite des Browserfensters beim ersten Seitenaufruf ($viewport_width) in Klassen.",
};

export interface SegmentAkkus {
  gruppen: Map<string, { label: string; akku: Akku }>;
  gesamt: Akku;
}

/** Summen je Wert eines Segments und über alle Werte (Grundlage für Zeilen und Befunde) */
export function segmentAkkus(fakten: Fakt[], art: SegmentArt, kk?: ReadonlySet<string> | null): SegmentAkkus {
  const gruppen = new Map<string, { label: string; akku: Akku }>();
  const gesamt = neuerAkku();
  for (const f of fakten) {
    if (f.art !== art) continue;
    const z = alsZeile(f);
    let g = gruppen.get(f.schluessel);
    if (!g) {
      g = { label: f.label || f.schluessel, akku: neuerAkku() };
      gruppen.set(f.schluessel, g);
    }
    addiere(g.akku, z, kk);
    addiere(gesamt, z, kk);
  }
  return { gruppen, gesamt };
}

export function baueSegmente(fakten: Fakt[], u: Umfeld): SegmentBlock[] {
  return SEGMENT_ARTEN.map((art) => {
    const { gruppen, gesamt } = segmentAkkus(fakten, art, u.kaufknopfSeiten);
    const zeilen: SegmentZeile[] = [...gruppen.entries()].map(([key, g]) => {
      const rest = akkuOhne(gesamt, g.akku);
      let gegenRest: SegmentZeile["gegenRest"] = null;
      if (g.akku.sitzungen >= SIGNAL_MIN_SITZUNGEN && rest.sitzungen >= SIGNAL_MIN_SITZUNGEN) {
        for (const schritt of ["kaufknopf", "kaufbereich", "kaufblock"] as const) {
          if (!g.akku.gemessen.has(schritt) || g.akku.basis[schritt] < SIGNAL_MIN_SITZUNGEN || rest.basis[schritt] < SIGNAL_MIN_SITZUNGEN) continue;
          const t = zweiAnteileTest(g.akku.wert[schritt], g.akku.basis[schritt], rest.wert[schritt], rest.basis[schritt]);
          if (!t) continue;
          gegenRest = { schritt, quote: g.akku.wert[schritt] / g.akku.basis[schritt], rest: rest.wert[schritt] / rest.basis[schritt], p: t.p };
          break;
        }
      }
      const filter = segmentFilter(art, key);
      return {
        ...kennzahlen(g.akku),
        key,
        name: g.label,
        anteil: gesamt.sitzungen > 0 ? g.akku.sitzungen / gesamt.sitzungen : 0,
        belastbar: g.akku.sitzungen >= BELASTBAR_AB_SITZUNGEN,
        gegenRest,
        aufnahmen: filter ? aufnahmenLink(u.verbindung, u.von, u.bis, [...ausschnittFilter(u.filter), ...filter]) : null,
      };
    });
    zeilen.sort((a, b) => (art === "stunde" || art === "breite" ? a.key.localeCompare(b.key) : b.sitzungen - a.sitzungen || a.name.localeCompare(b.name)));
    return {
      art,
      zeilen,
      quelle: quelle(u, {
        ereignisse: ["sessions", "$pageview", ...Object.values(SCHRITT_EREIGNIS), "$pageleave"],
        regel: `${SEGMENT_LABEL[art]}: ${SEGMENT_REGEL[art]} Gezählt werden Sitzungen, ein Schritt zählt nur nach dem ersten Seitenaufruf, Kauf wie im Seiten-Funnel. ${QUOTEN_REGEL} „gegenRest“ vergleicht die Quote mit allen übrigen Sitzungen des Ausschnitts (Zwei-Anteile-Test, beide Seiten mindestens ${SIGNAL_MIN_SITZUNGEN} Sitzungen).`,
        sitzungen: gesamt.sitzungen,
        hogql: abfrageSitzungsFakten(u.bis, u.zone, null),
      }),
    };
  });
}

const ROLLEN: ElementRolle[] = ["kaufknopf", "link", "knopf", "faq", "galerie", "variante", "menue", "formular", "bild", "sonst"];

export function baueKlicks(fakten: Fakt[], u: Umfeld): KlickBlock {
  const elemente = new Map<string, KlickElement & { danachKaufknopfN: number; danachKaufN: number; kkGemessen: boolean; kGemessen: boolean }>();
  const gesehen = new Map<string, number>();
  let mitKlick = 0;
  let sitzungenMitFakten = 0;
  let gekuerzt = false;
  let klicks = 0;
  for (const f of fakten) {
    if (f.art === "geraet") sitzungenMitFakten += f.sitzungen;
    if (f.art !== "element") continue;
    const m = marker(f);
    if (m === "mit_klick") mitKlick += f.sitzungen;
    else if (m === "gesehen") gesehen.set(String(f.extra.seite ?? ""), (gesehen.get(String(f.extra.seite ?? "")) ?? 0) + f.sitzungen);
    else if (m === "gekuerzt") gekuerzt = true;
    if (m) continue;
    const x = f.extra;
    let e = elemente.get(f.schluessel);
    if (!e) {
      const rolle = text(x.rolle) as ElementRolle | null;
      e = {
        key: f.schluessel,
        text: text(x.text),
        tag: text(x.tag) ?? "",
        rolle: rolle && ROLLEN.includes(rolle) ? rolle : "sonst",
        href: text(x.href),
        abschnitt: text(x.abschnitt),
        seite: text(x.seite) ?? "",
        seiteInfo: u.ident(text(x.seite) ?? ""),
        sitzungen: 0,
        klicks: 0,
        anteil: null,
        danachKaufknopf: null,
        danachKauf: null,
        rageKlicks: 0,
        rageSitzungen: 0,
        merkmal: text(x.merkmal),
        danachKaufknopfN: 0,
        danachKaufN: 0,
        kkGemessen: false,
        kGemessen: false,
      };
      elemente.set(f.schluessel, e);
    }
    e.sitzungen += f.sitzungen;
    e.klicks += f.ereignisse;
    klicks += f.ereignisse;
    e.rageKlicks += zahl(x.rageKlicks) ?? 0;
    e.rageSitzungen = (e.rageSitzungen ?? 0) + (zahl(x.rageSitzungen) ?? 0);
    const dk = zahl(x.danachKaufknopf);
    if (dk !== null) {
      e.kkGemessen = true;
      e.danachKaufknopfN += dk;
    }
    const d = zahl(x.danachKauf);
    if (d !== null) {
      e.kGemessen = true;
      e.danachKaufN += d;
    }
  }
  const alle: KlickElement[] = [...elemente.values()]
    .map(({ danachKaufknopfN, danachKaufN, kkGemessen, kGemessen, ...e }) => ({
      ...e,
      anteil: anteil(e.sitzungen, gesehen.get(e.seite) ?? 0),
      danachKaufknopf: kkGemessen ? danachKaufknopfN : null,
      danachKauf: kGemessen ? danachKaufN : null,
    }))
    .sort((a, b) => b.sitzungen - a.sitzungen || b.klicks - a.klicks || a.key.localeCompare(b.key));
  const wege = new Map<string, { name: string; sitzungen: number }>();
  for (const f of fakten) {
    if (f.art !== "kaufknopf_weg") continue;
    const w = wege.get(f.schluessel) ?? { name: f.label || f.schluessel, sitzungen: 0 };
    w.sitzungen += f.sitzungen;
    wege.set(f.schluessel, w);
  }
  const wegeSumme = [...wege.values()].reduce((s, w) => s + w.sitzungen, 0);
  return {
    mitKlick: { sitzungen: mitKlick, anteil: anteil(mitKlick, sitzungenMitFakten) },
    elemente: alle.slice(0, MAX_ELEMENTE_ANSICHT),
    rage: alle.filter((e) => e.rageKlicks > 0).sort((a, b) => b.rageKlicks - a.rageKlicks || b.sitzungen - a.sitzungen),
    kaufknopfWege: [...wege.entries()].map(([key, w]) => ({ key, name: w.name, sitzungen: w.sitzungen, anteil: anteil(w.sitzungen, wegeSumme) })).sort((a, b) => b.sitzungen - a.sitzungen),
    gekuerzt: gekuerzt || alle.length > MAX_ELEMENTE_ANSICHT,
    quelle: quelle(u, {
      ereignisse: ["$autocapture", "$rageclick", SCHRITT_EREIGNIS.kaufknopf],
      regel:
        "Klicks sind $autocapture mit $event_type click, Rage-Klicks sind $rageclick. Ein Element ist das erste bedienbare Glied der Elementkette (Link, Knopf, summary, label, Eingabefeld), benannt nach Text, sonst aria-label; sein Schlüssel ist ein Hash aus Seite, tag, Text, Ziel ohne Query und Abschnitt. Gezählt werden Sitzungen mit mindestens einem Klick; der Anteil bezieht sich auf die Sitzungen, die die Seite aufgerufen haben. „danach“ zählt Sitzungen, deren Kaufknopf-Klick bzw. Kauf nach dem ersten Klick auf das Element liegt. Wege zum Kaufknopf aus buy_button_clicked nach weg und sticky, Anteil an allen Wegen. Je Tag und Seite bleiben höchstens 150 Elemente.",
      sitzungen: sitzungenMitFakten,
      anzahl: klicks,
      hogql: `${abfrageKlicks(u.bis, u.zone, GANZER_BEREICH)}\n\n${abfrageKaufknopfWege(u.bis, u.zone, GANZER_BEREICH)}`,
    }),
  };
}

export function baueLesetiefe(zeilen: GespeicherteZeile[], fakten: Fakt[], u: Umfeld): LesetiefeBlock {
  const jeSeite = new Map<string, Map<number, number>>();
  for (const z of zeilen) {
    if (!z.zielseite) continue;
    let m = jeSeite.get(z.zielseite);
    if (!m) {
      m = new Map();
      jeSeite.set(z.zielseite, m);
    }
    addiereVerteilung(m, z.scrollVerteilung);
  }
  const seiten: LesetiefeSeite[] = [...jeSeite.entries()]
    .map(([seite, m]) => ({ seite, name: u.ident(seite).name, seiteInfo: u.ident(seite), ...lesetiefeAus(m), heatmap: heatmapLink(u.verbindung, u.zielUrls.get(seite) ?? null) }))
    .filter((s) => s.sitzungen > 0)
    .sort((a, b) => b.sitzungen - a.sitzungen || a.seite.localeCompare(b.seite));
  const zeitBis: ZeitBis[] = ZEIT_SCHRITTE.map((schritt) => {
    const m = new Map<number, number>();
    for (const f of fakten) if (f.art === "zeit_bis" && f.schluessel === schritt) addiereVerteilung(m, f.extra.verteilung);
    return { schritt, sitzungen: summeVerteilung(m), median: median(m), p25: perzentil(m, 0.25), p75: perzentil(m, 0.75) };
  });
  return {
    seiten,
    zeitBis,
    quelle: quelle(u, {
      ereignisse: ["$pageleave", "$pageview", ...ZEIT_SCHRITTE.map((s) => SCHRITT_EREIGNIS[s])],
      regel:
        "Lesetiefe ist die größte Scrolltiefe der Einstiegsseite ($prev_pageview_max_scroll_percentage am $pageleave des ersten Seitenaufrufs), Sitzungen ohne $pageleave zählen nicht. „erreicht“ ist der Anteil der Sitzungen mit mindestens dieser Tiefe. Zeit bis zum Schritt sind die Sekunden vom ersten Seitenaufruf bis zum ersten Ereignis des Schritts danach; Median, 25. und 75. Perzentil aus der Verteilung.",
      sitzungen: seiten.reduce((s, x) => s + x.sitzungen, 0),
      stand: u.standFunnel,
      hogql: abfrageSitzungsFakten(u.bis, u.zone, null),
    }),
  };
}

export function baueTempo(fakten: Fakt[], u: Umfeld): TempoBlock {
  const gruppen = new Map<string, { seite: string; geraet: string; messungen: number; sitzungen: number; werte: Record<TempoWert, Map<number, number>> }>();
  let gemeldet = false;
  for (const f of fakten) {
    if (f.art === "ereignis" && f.schluessel === "$web_vitals" && f.ereignisse > 0) gemeldet = true;
    if (f.art !== "tempo") continue;
    let g = gruppen.get(f.schluessel);
    if (!g) {
      g = { seite: text(f.extra.seite) ?? f.zielseite, geraet: text(f.extra.geraet) ?? "", messungen: 0, sitzungen: 0, werte: { lcp: new Map(), inp: new Map(), cls: new Map(), fcp: new Map() } };
      gruppen.set(f.schluessel, g);
    }
    g.messungen += f.ereignisse;
    g.sitzungen += f.sitzungen;
    for (const w of TEMPO_WERTE) addiereVerteilung(g.werte[w], f.extra[w]);
  }
  const zeilen: TempoZeile[] = [...gruppen.values()]
    .map((g) => ({
      seite: g.seite,
      name: u.ident(g.seite).name,
      seiteInfo: u.ident(g.seite),
      geraet: g.geraet,
      messungen: g.messungen,
      werte: Object.fromEntries(
        TEMPO_WERTE.map((w) => {
          const p75 = perzentil(g.werte[w], 0.75);
          return [w, { p75, urteil: tempoUrteil(w, p75), messungen: summeVerteilung(g.werte[w]) }];
        }),
      ) as TempoZeile["werte"],
      belastbar: g.messungen >= BELASTBAR_AB_SITZUNGEN,
    }))
    .sort((a, b) => b.messungen - a.messungen || a.seite.localeCompare(b.seite));
  const messungen = zeilen.reduce((s, z) => s + z.messungen, 0);
  return {
    zeilen,
    gemessen: gemeldet || zeilen.length > 0,
    quelle: quelle(u, {
      ereignisse: ["$web_vitals"],
      regel:
        "Web Vitals je Seitenaufruf ($web_vitals_LCP_value, _INP_value, _CLS_value, _FCP_value), je Wert die zuletzt gemeldete Zahl des Aufrufs. 75. Perzentil aus Eimern (LCP und FCP 100 ms, INP 10 ms, CLS 0,01), Urteil nach den Schwellen von Google. Die Seite ist hier die Seite des Aufrufs, nicht der Einstieg; der Filter Zielseite wirkt auf sie.",
      sitzungen: [...gruppen.values()].reduce((s, g) => s + g.sitzungen, 0),
      anzahl: messungen,
      hogql: abfrageTempo(u.bis, u.zone, GANZER_BEREICH),
    }),
  };
}

export function baueCheckout(fakten: Fakt[], u: Umfeld): CheckoutBlock {
  const jeSchritt = new Map<string, number>();
  let alle = 0;
  let zugeordnet = 0;
  let kaeufe = 0;
  let ereignisse = 0;
  const umsatz = new Map<string, number>();
  let gemeldet = false;
  for (const f of fakten) {
    if (f.art === "ereignis" && (CHECKOUT_SCHRITTE as readonly string[]).includes(f.schluessel) && f.ereignisse > 0) gemeldet = true;
    if (f.art !== "checkout") continue;
    if (marker(f) === "alle") {
      alle += f.sitzungen;
      if (f.extra.zugeordnet === true) zugeordnet += f.sitzungen;
      kaeufe += zahl(f.extra.kaeufe) ?? 0;
      for (const [w, b] of Object.entries(objekt(f.extra.umsatz))) umsatz.set(w, (umsatz.get(w) ?? 0) + (zahl(b) ?? 0));
      continue;
    }
    jeSchritt.set(f.schluessel, (jeSchritt.get(f.schluessel) ?? 0) + f.sitzungen);
    ereignisse += f.ereignisse;
  }
  const groesste = [...umsatz.entries()].sort((a, b) => b[1] - a[1])[0];
  const kaufGemeldet = jeSchritt.has("order_completed");
  return {
    schritte: CHECKOUT_SCHRITTE.map((id) => {
      const n = jeSchritt.get(id);
      return { id, checkouts: n === undefined ? null : n, anteil: n === undefined ? null : anteil(n, alle) };
    }),
    kaeufe: alle > 0 || kaufGemeldet ? kaeufe : null,
    umsatz: groesste ? { betrag: Math.round(groesste[1] * 100) / 100, waehrung: groesste[0] } : null,
    zugeordnet: anteil(zugeordnet, alle),
    gemessen: gemeldet || alle > 0,
    quelle: quelle(u, {
      ereignisse: [...CHECKOUT_SCHRITTE],
      regel:
        "Ereignisse des Shopify Custom Pixel, gezählt je checkout_token (ohne Token je distinct_id). Ein Checkout zählt an dem Tag, an dem sein erstes Ereignis liegt; Anteil je Schritt an allen Checkouts. Zuordnung zur Sitzung über $session_id, sonst die letzte Sitzung derselben distinct_id vor dem Checkout (7 Tage zurück); ohne Zuordnung erscheint der Checkout nur ohne Filter. Umsatz aus order_completed (revenue, currency), bei mehreren Währungen die mit dem größten Betrag.",
      sitzungen: alle,
      anzahl: ereignisse,
      hogql: abfrageCheckouts(u.bis, u.zone),
    }),
  };
}

export function baueWege(fakten: Fakt[], u: Umfeld): WegeBlock {
  const sammle = (art: string): WegZeile[] => {
    const m = new Map<string, number>();
    for (const f of fakten) if (f.art === art) m.set(f.schluessel, (m.get(f.schluessel) ?? 0) + f.sitzungen);
    const summe = [...m.values()].reduce((s, n) => s + n, 0);
    return [...m.entries()]
      .map(([seite, sitzungen]) => ({ seite, name: seite.startsWith("(") ? seite : u.ident(seite).name, seiteInfo: seite.startsWith("(") ? null : u.ident(seite), sitzungen, anteil: anteil(sitzungen, summe) }))
      .sort((a, b) => b.sitzungen - a.sitzungen || a.seite.localeCompare(b.seite))
      .slice(0, MAX_WEGE_ANSICHT);
  };
  const folgeseiten = sammle("folgeseite");
  return {
    folgeseiten,
    ausstieg: sammle("ausstieg"),
    quelle: quelle(u, {
      ereignisse: ["$pageview", "sessions"],
      regel: `Folgeseite ist der erste Seitenaufruf nach dem Einstieg mit anderer Seite (Host, Pfad, view), „${OHNE_FOLGESEITE}“ heißt: die Sitzung bleibt auf der Einstiegsseite. Ausstieg ist die letzte Seite der Sitzung ($end_current_url). Gezeigt werden je höchstens ${MAX_WEGE_ANSICHT} Seiten.`,
      sitzungen: fakten.filter((f) => f.art === "folgeseite").reduce((s, f) => s + f.sitzungen, 0),
      hogql: abfrageSitzungsFakten(u.bis, u.zone, null),
    }),
  };
}

// ─────────────────────────────── Seitenverlauf (rein, getestet) ───────────────────────────────

/** Anteil der Verteilung (Wert → Anzahl) mit Wert mindestens `ab`, null ohne Werte */
export function anteilAb(m: Map<number, number>, ab: number): number | null {
  const gesamt = summeVerteilung(m);
  if (!gesamt) return null;
  let n = 0;
  for (const [w, k] of m) if (w >= ab) n += k;
  return n / gesamt;
}

export interface PositionSumme {
  akku: Akku;
  mitPosition: number;
  blockOben: Map<number, number>;
  blockUnten: Map<number, number>;
  knopfOben: Map<number, number>;
  seitenHoehe: Map<number, number>;
  seitenHoeheGerechnet: Map<number, number>;
  fensterHoehe: Map<number, number>;
  fensterBreite: Map<number, number>;
  inhalt: Map<number, number>;
  inhaltPx: Map<number, number>;
  blockImErsten: number;
  blockImErstenBasis: number;
  knopfImErsten: number;
  knopfImErstenBasis: number;
  /** einzelne Sitzungen mit Tiefe, soweit gespeichert (höchstens 5 je Tageszeile) */
  einzeln: EinzelneTiefe[];
}

export const leerePositionSumme = (): PositionSumme => ({
  akku: neuerAkku(),
  mitPosition: 0,
  blockOben: new Map(),
  blockUnten: new Map(),
  knopfOben: new Map(),
  seitenHoehe: new Map(),
  seitenHoeheGerechnet: new Map(),
  fensterHoehe: new Map(),
  fensterBreite: new Map(),
  inhalt: new Map(),
  inhaltPx: new Map(),
  blockImErsten: 0,
  blockImErstenBasis: 0,
  knopfImErsten: 0,
  knopfImErstenBasis: 0,
  einzeln: [],
});

/** Einzelne Sitzungen aus `extra.einzeln` einer Zeile der Art `position` lesen */
export function leseEinzelne(j: unknown): EinzelneTiefe[] {
  if (!Array.isArray(j)) return [];
  const out: EinzelneTiefe[] = [];
  for (const roh of j) {
    const o = objekt(roh);
    const id = text(o.id);
    const pz = zahl(o.pz);
    if (id && pz !== null) out.push({ id, px: zahl(o.px), pz });
  }
  return out;
}

const ganz = (x: number | null): number | null => (x === null ? null : Math.round(x));
const eineStelle = (x: number): number => Math.round(x * 10) / 10;

/** Ein Gerät einer Zielseite aus den summierten Positions-Fakten */
export function seitenverlaufGeraet(geraet: string, p: PositionSumme, karte: Seitenkarte | null = null, verbindung: Verbindung | null = null): SeitenverlaufGeraet {
  const k = kennzahlen(p.akku);
  const vomTheme = summeVerteilung(p.seitenHoehe) > 0;
  const seitenHoehe = ganz(vomTheme ? median(p.seitenHoehe) : median(p.seitenHoeheGerechnet));
  const fensterHoehe = ganz(median(p.fensterHoehe));
  const mitTiefe = summeVerteilung(p.inhalt);
  // In Pixeln, sobald die Seitenhöhe bekannt ist: die Positionen sind Pixel, die Seite wächst beim Nachladen
  const inPixeln = seitenHoehe !== null && seitenHoehe > 0 && summeVerteilung(p.inhaltPx) > 0;
  const erreichtBei = (prozentDerSeite: number): number | null => (inPixeln ? anteilAb(p.inhaltPx, Math.min(prozentDerSeite, 100) * 0.01 * (seitenHoehe as number) - 5) : anteilAb(p.inhalt, Math.min(prozentDerSeite, 100) - 0.05));
  const erreicht: SeitenverlaufGeraet["erreicht"] = [];
  if (mitTiefe > 0) for (let t = 0; t <= 100; t += SEITENVERLAUF_SCHRITTWEITE) erreicht.push({ tiefe: t, anteil: erreichtBei(t) ?? 0 });
  const erreichtJeBildschirm: SeitenverlaufGeraet["erreichtJeBildschirm"] = [];
  if (mitTiefe > 0 && seitenHoehe !== null && seitenHoehe > 0 && fensterHoehe !== null && fensterHoehe > 0) {
    const ende = Math.min(SEITENVERLAUF_MAX_BILDSCHIRME, seitenHoehe / fensterHoehe);
    for (let b = 1; b <= ende + 1e-9; b += 0.5) {
      const a = b === 1 ? 1 : inPixeln ? anteilAb(p.inhaltPx, b * fensterHoehe - 5) : anteilAb(p.inhalt, ((b * fensterHoehe) / seitenHoehe) * 100 - 0.05);
      erreichtJeBildschirm.push({ bildschirme: b, anteil: a ?? 0 });
    }
  }
  const knopfOben = ganz(median(p.knopfOben));
  const blockOben = ganz(median(p.blockOben));
  const bis = (px: number | null): SeitenverlaufGeraet["bisKaufknopf"] => {
    if (px === null || seitenHoehe === null || seitenHoehe <= 0 || mitTiefe <= 0) return null;
    const tiefe = eineStelle(Math.min(100, (px / seitenHoehe) * 100));
    // wer gar nicht scrollt, sieht den ersten Bildschirm: alles darin ist erreicht
    if (fensterHoehe !== null && px <= fensterHoehe) return { tiefe, anteil: 1 };
    const anteil = inPixeln ? anteilAb(p.inhaltPx, px - 5) : anteilAb(p.inhalt, tiefe - 0.05);
    return anteil === null ? null : { tiefe, anteil };
  };
  return {
    geraet,
    sitzungen: p.akku.sitzungen,
    mitTiefe,
    seitenHoehe,
    fensterHoehe,
    fensterBreite: ganz(median(p.fensterBreite)),
    hoeheQuelle: seitenHoehe === null ? null : vomTheme ? "theme" : "posthog",
    position:
      p.mitPosition > 0 && knopfOben !== null
        ? {
            sitzungen: p.mitPosition,
            blockOben,
            blockUnten: ganz(median(p.blockUnten)),
            knopfOben,
            blockImErstenBildschirm: anteil(p.blockImErsten, p.blockImErstenBasis),
            knopfImErstenBildschirm: anteil(p.knopfImErsten, p.knopfImErstenBasis),
          }
        : null,
    erreicht,
    erreichtJeBildschirm,
    bisKaufknopf: p.mitPosition > 0 ? bis(knopfOben) : null,
    bisKaufblock: p.mitPosition > 0 ? bis(blockOben) : null,
    tiefeMedian: mitTiefe <= 0 ? null : inPixeln ? ganz(median(p.inhaltPx)) : seitenHoehe !== null && seitenHoehe > 0 ? ganz(((median(p.inhalt) ?? 0) / 100) * seitenHoehe) : null,
    // Seite lesen: Tiefe in Pixeln, ohne Pixel aus dem Anteil der Seitenhöhe; die Seitenkarte ist im Handy-Format gemessen
    seiteLesen:
      mitTiefe > 0 && (inPixeln || (seitenHoehe !== null && seitenHoehe > 0))
        ? mitEinzelnen(
            baueSeiteLesen({
              verteilung: inPixeln ? p.inhaltPx : [...p.inhalt].map(([prozentDerSeite, n]): [number, number] => [(prozentDerSeite / 100) * (seitenHoehe as number), n]),
              mitTiefe,
              fensterHoehe,
              seitenHoehe,
              karte: geraet === "Mobile" ? karte : null,
            }),
            p.einzeln,
            { inPixeln, seitenHoehe, fensterHoehe, verbindung },
          )
        : null,
    schritte: Object.fromEntries(SEITENVERLAUF_SCHRITTE.map((s) => [s, { sitzungen: k.schritte[s], quote: p.akku.gemessen.has(s) && p.akku.sitzungen > 0 ? quoteJeSitzung(p.akku, s) : null }])) as SeitenverlaufGeraet["schritte"],
  };
}

/**
 * Unter MARKEN_AB_SITZUNGEN Sitzungen mit Tiefe stehen die Sitzungen selbst an der Seite, mit Link zur Aufnahme. Nur
 * wenn jede Sitzung mit Tiefe bekannt ist (die Tageszeilen tragen höchstens 5 je Zeile), sonst bleiben nur die Tiefen.
 */
function mitEinzelnen(l: SeiteLesen | null, einzeln: EinzelneTiefe[], e: { inPixeln: boolean; seitenHoehe: number | null; fensterHoehe: number | null; verbindung: Verbindung | null }): SeiteLesen | null {
  if (!l || l.mitTiefe >= MARKEN_AB_SITZUNGEN) return l;
  const je = new Map(einzeln.map((x) => [x.id, x]));
  if (je.size !== l.mitTiefe) return l;
  const sitzungen: EinzelneSitzung[] = [];
  for (const x of je.values()) {
    let t = e.inPixeln && x.px !== null ? x.px : e.seitenHoehe ? (x.pz / 100) * e.seitenHoehe : null;
    if (t === null) return l;
    if (e.fensterHoehe && t < e.fensterHoehe) t = e.fensterHoehe;
    if (e.seitenHoehe && t > e.seitenHoehe) t = e.seitenHoehe;
    sitzungen.push({ id: x.id, tiefe: Math.round(t), aufnahme: aufnahmeLink(e.verbindung, x.id) });
  }
  return { ...l, einzelnSitzungen: sitzungen.sort((a, b) => a.tiefe - b.tiefe || a.id.localeCompare(b.id)) };
}

/** Quote eines Schritts je Sitzung dieser Seite (Seitenverlauf: alle Sitzungen der Seite an den Tagen mit Messung) */
function quoteJeSitzung(a: Akku, s: MessSchritt): number | null {
  return a.basis[s] > 0 ? a.wert[s] / a.basis[s] : null;
}

/** Seitenverlauf aller Zielseiten des Ausschnitts, meiste Sitzungen zuerst (ohne Obergrenze, für die Übersicht) */
export function seitenverlaufSeiten(fakten: Fakt[], u: Umfeld, screenshots: ReadonlyMap<string, { url: string; stand: string }>): { seiten: SeitenverlaufSeite[]; mitPosition: number } {
  const karten = u.seitenkarten;
  const versionen = u.versionen;
  const jeSeite = new Map<string, Map<string, PositionSumme>>();
  let mitPosition = 0;
  for (const f of fakten) {
    if (f.art !== "position" || !f.zielseite) continue;
    let geraete = jeSeite.get(f.zielseite);
    if (!geraete) {
      geraete = new Map();
      jeSeite.set(f.zielseite, geraete);
    }
    let p = geraete.get(f.schluessel);
    if (!p) {
      p = leerePositionSumme();
      geraete.set(f.schluessel, p);
    }
    // Im Seitenverlauf zählt jede Sitzung der Seite: die Seite selbst ist der Ausschnitt
    addiere(p.akku, alsZeile(f), new Set([f.zielseite]));
    const x = f.extra;
    p.mitPosition += zahl(x.mitPosition) ?? 0;
    mitPosition += zahl(x.mitPosition) ?? 0;
    addiereVerteilung(p.blockOben, x.blockOben);
    addiereVerteilung(p.blockUnten, x.blockUnten);
    addiereVerteilung(p.knopfOben, x.knopfOben);
    addiereVerteilung(p.seitenHoehe, x.seitenHoehe);
    addiereVerteilung(p.seitenHoeheGerechnet, x.seitenHoeheGerechnet);
    addiereVerteilung(p.fensterHoehe, x.fensterHoehe);
    addiereVerteilung(p.fensterBreite, x.fensterBreite);
    addiereVerteilung(p.inhalt, x.inhaltVerteilung);
    addiereVerteilung(p.inhaltPx, x.inhaltPxVerteilung);
    p.blockImErsten += zahl(x.blockImErsten) ?? 0;
    p.blockImErstenBasis += zahl(x.blockImErstenBasis) ?? 0;
    p.knopfImErsten += zahl(x.knopfImErsten) ?? 0;
    p.knopfImErstenBasis += zahl(x.knopfImErstenBasis) ?? 0;
    p.einzeln.push(...leseEinzelne(x.einzeln));
  }
  const seiten: SeitenverlaufSeite[] = [...jeSeite.entries()]
    .map(([seite, geraete]) => {
      const karte = karten?.get(seite) ?? null;
      const fassungen = versionen?.get(seite) ?? [];
      const liste = [...geraete.entries()].map(([g, p]) => seitenverlaufGeraet(g, p, karte, u.verbindung)).sort((a, b) => b.sitzungen - a.sitzungen || a.geraet.localeCompare(b.geraet));
      return {
        seite,
        name: u.ident(seite).name,
        seiteInfo: u.ident(seite),
        url: u.zielUrls.get(seite) ?? null,
        sitzungen: liste.reduce((n, g) => n + g.sitzungen, 0),
        hatKaufknopf: hatKaufknopf(seite, u.kaufknopfSeiten),
        screenshot: screenshots.get(seite) ?? null,
        geraete: liste,
        seitenkarte: karte,
        versionen: fassungen,
        aufnahmeFaellig: aufnahmeFaellig({ screenshot: screenshots.get(seite)?.stand ?? null, seitenkarte: karte?.stand ?? null, letzteAenderung: fassungen.find((x) => !x.erste)?.zeit ?? null }),
      };
    })
    .filter((x) => x.sitzungen > 0)
    .sort((a, b) => b.sitzungen - a.sitzungen || a.seite.localeCompare(b.seite));
  return { seiten, mitPosition };
}

export function baueSeitenverlauf(fakten: Fakt[], u: Umfeld, screenshots: ReadonlyMap<string, { url: string; stand: string }>, vorab?: { seiten: SeitenverlaufSeite[]; mitPosition: number }): SeitenverlaufBlock {
  const alle = vorab ?? seitenverlaufSeiten(fakten, u, screenshots);
  const seiten = alle.seiten.slice(0, MAX_SEITENVERLAUF_SEITEN);
  const mitPosition = alle.mitPosition;
  return {
    seiten,
    quelle: quelle(u, {
      ereignisse: ["$pageview", "$pageleave", ...SEITENVERLAUF_SCHRITTE.map((s) => SCHRITT_EREIGNIS[s]), "BoardBild"],
      regel: `Je Zielseite (Einstiegsseite) und Gerät ($device_type des ersten Seitenaufrufs). Positionen meldet das Theme am $pageview der Seite in CSS-Pixeln ab Seitenanfang (kauf_block_oben, kauf_block_unten, kauf_knopf_oben, seiten_hoehe, fenster_hoehe, gemessen beim Seitenaufruf), gezeigt wird je Wert der Median. Ohne Theme-Werte kommt die Seitenhöhe aus $prev_pageview_max_content geteilt durch $prev_pageview_max_content_percentage und die Fensterhöhe aus $viewport_height. Die Erreichenskurve zählt Sitzungen mit $pageleave der Einstiegsseite: Anteil, dessen unterer Fensterrand ($prev_pageview_max_content) mindestens so tief kam, in Schritten von ${SEITENVERLAUF_SCHRITTWEITE} Prozent der Seitenhöhe; wer nicht scrollt, hat den ersten Bildschirm erreicht. „Bis zum Kaufknopf“ ist dieser Anteil an der Oberkante des Kaufknopfs. Die Schritte daneben sind die gemessenen Ereignisse (je Sitzung der Seite an den Tagen mit Messung) und können von der Kurve abweichen, weil sie auch ohne $pageleave zählen. Gezeigt werden höchstens ${MAX_SEITENVERLAUF_SEITEN} Zielseiten. Der Screenshot stammt aus dem Kampagnen-Board (Handy, 390 Pixel breit).`,
      sitzungen: seiten.reduce((n, x) => n + x.sitzungen, 0),
      anzahl: mitPosition,
      hogql: abfrageSitzungsFakten(u.bis, u.zone, null),
    }),
  };
}

// ─────────────────────────────── Bilder (rein, getestet) ───────────────────────────────

interface BildSumme {
  gesehen: number;
  danach: number;
  danachGemessen: boolean;
  video: number;
  oben: Map<number, number>;
  datei: string | null;
  alt: string | null;
  /** Sitzungen hinter Dateiname und Alt-Text: der Tag mit den meisten gewinnt */
  gewicht: number;
}

export interface BilderSumme {
  sitzungen: number;
  ereignisse: number;
  /** k gesehene Bilder → Sitzungen */
  gesehen: Map<number, number>;
  /** n vorhandene Bilder → Sitzungen */
  gesamt: Map<number, number>;
  alle: number;
  jeBild: Map<number, BildSumme>;
}

export const leereBilderSumme = (): BilderSumme => ({ sitzungen: 0, ereignisse: 0, gesehen: new Map(), gesamt: new Map(), alle: 0, jeBild: new Map() });

/** Eine Zeile der Arten `bilder_galerie` bzw. `bilder_seite` in die Summe zählen */
export function addiereBilder(ziel: BilderSumme, sitzungen: number, ereignisse: number, extra: unknown): void {
  const x = objekt(extra) as Partial<BilderExtra>;
  ziel.sitzungen += sitzungen;
  ziel.ereignisse += ereignisse;
  addiereVerteilung(ziel.gesehen, x.gesehen);
  addiereVerteilung(ziel.gesamt, x.gesamt);
  ziel.alle += zahl(x.alle) ?? 0;
  for (const [nr, roh] of Object.entries(objekt(x.jeBild))) {
    const n = Number(nr);
    const b = objekt(roh);
    const gesehen = zahl(b.gesehen) ?? 0;
    if (!Number.isInteger(n) || n < 1 || gesehen <= 0) continue;
    let j = ziel.jeBild.get(n);
    if (!j) {
      j = { gesehen: 0, danach: 0, danachGemessen: false, video: 0, oben: new Map(), datei: null, alt: null, gewicht: 0 };
      ziel.jeBild.set(n, j);
    }
    j.gesehen += gesehen;
    j.video += zahl(b.video) ?? 0;
    const danach = zahl(b.danachKaufknopf);
    if (danach !== null) {
      j.danachGemessen = true;
      j.danach += danach;
    }
    addiereVerteilung(j.oben, b.oben);
    if ((text(b.datei) || text(b.alt)) && gesehen >= j.gewicht) {
      j.datei = text(b.datei);
      j.alt = text(b.alt);
      j.gewicht = gesehen;
    }
  }
}

/** Häufigster Wert einer Verteilung, bei Gleichstand der größere; null ohne Werte */
export function haeufigster(m: Map<number, number>): number | null {
  let best: number | null = null;
  let menge = 0;
  for (const [w, n] of m) if (n > menge || (n === menge && best !== null && w > best)) [best, menge] = [w, n];
  return best;
}

const BILD_DATEI = /\.(jpe?g|png|webp|gif|avif|svg)$/i;

/**
 * Adresse eines Bilds aus dem Dateinamen: Shopify liefert Dateien des Shops unter `/cdn/shop/files/<datei>` auf der
 * Shop-Domain aus. Ob es die Datei dort gibt, prüft erst der Browser; die Oberfläche fällt sonst auf die Nummer zurück.
 */
export function bildAdresse(host: string | null | undefined, datei: string | null | undefined): string | null {
  const d = (datei ?? "").trim();
  if (!host || !host.includes(".") || !d || d.includes("/") || !BILD_DATEI.test(d)) return null;
  return `https://${host}/cdn/shop/files/${encodeURIComponent(d)}?width=240`;
}

/** Der Satz über den Bildern, nur aus gemessenen Werten */
export function bilderSatz(median: number | null, gesamt: number | null, was: "galerie" | "seite" = "galerie"): string | null {
  if (median === null || gesamt === null || gesamt <= 0) return null;
  const wo = was === "galerie" ? "Bildern der Galerie" : "Bildern im Seiteninhalt";
  if (median >= gesamt) return `Die Hälfte der Besucher sieht alle ${gesamt} von ${gesamt} ${wo}.`;
  if (median <= 0) return `Die Hälfte der Besucher sieht keins von ${gesamt} ${wo}.`;
  return `Die Hälfte der Besucher sieht höchstens ${median} von ${gesamt} ${wo}.`;
}

/**
 * Auswertung „k von n Bildern gesehen“ aus einer Summe. n ist die am häufigsten gemeldete Anzahl; Sitzungen mit mehr
 * gesehenen Bildern zählen bei n. Der Median ist der untere Median (nächster Rang): mindestens die Hälfte der Sitzungen
 * sieht höchstens so viele Bilder.
 */
export function bilderAuswertung(geraet: string, s: BilderSumme, opt: { fensterHoehe?: number | null; host?: string | null; was?: "galerie" | "seite" } = {}): BilderAuswertung {
  const gesamt = haeufigster(s.gesamt);
  const begrenzt = new Map<number, number>();
  if (gesamt !== null) for (const [k, n] of s.gesehen) begrenzt.set(Math.min(k, gesamt), (begrenzt.get(Math.min(k, gesamt)) ?? 0) + n);
  const basis = summeVerteilung(begrenzt);
  const med = gesamt === null ? null : perzentil(begrenzt, 0.5);
  const f = opt.fensterHoehe ?? null;
  const bilder: BildZeile[] = [];
  if (gesamt !== null) {
    for (let nr = 1; nr <= gesamt; nr++) {
      const j = s.jeBild.get(nr);
      const oben = j ? ganz(median(j.oben)) : null;
      bilder.push({
        bild: nr,
        gesehen: j?.gesehen ?? 0,
        anteil: anteil(Math.min(j?.gesehen ?? 0, s.sitzungen), s.sitzungen),
        danachKaufknopf: j?.danachGemessen ? j.danach : null,
        medium: !j ? null : j.video * 2 > j.gesehen ? "video" : "bild",
        datei: j?.datei ?? null,
        alt: j?.alt ?? null,
        oben,
        bildschirme: oben !== null && f && f > 0 ? Math.round((oben / f) * 10) / 10 : null,
        url: bildAdresse(opt.host, j?.datei),
      });
    }
  }
  return {
    geraet,
    sitzungen: s.sitzungen,
    gesamt,
    verteilung: gesamt === null ? [] : Array.from({ length: gesamt + 1 }, (_, k) => ({ gesehen: k, sitzungen: begrenzt.get(k) ?? 0, anteil: basis > 0 ? (begrenzt.get(k) ?? 0) / basis : 0 })),
    median: med,
    alleGesehen: anteil(Math.min(s.alle, s.sitzungen), s.sitzungen),
    bilder,
    belastbar: s.sitzungen >= BELASTBAR_AB_SITZUNGEN,
    satz: bilderSatz(med, gesamt, opt.was ?? "galerie"),
  };
}

const GERAET_RANG = (g: string): number => (g === "Mobile" ? 0 : g === "Desktop" ? 1 : g === "Tablet" ? 2 : 3);

export function baueBilder(fakten: Fakt[], u: Umfeld, fensterHoehe: (seite: string, geraet: string | null) => number | null): BilderBlock {
  type JeGeraet = Map<string, BilderSumme>;
  const jeSeite = new Map<string, { galerie: JeGeraet; inhalt: JeGeraet }>();
  let gemeldet = false;
  let ereignisse = 0;
  for (const f of fakten) {
    if (f.art === "ereignis" && (f.schluessel === BILD_EREIGNIS.galerie || f.schluessel === BILD_EREIGNIS.seite) && f.ereignisse > 0) gemeldet = true;
    if (f.art !== "bilder_galerie" && f.art !== "bilder_seite") continue;
    const seite = text(f.extra.seite) ?? f.zielseite;
    if (!seite) continue;
    let e = jeSeite.get(seite);
    if (!e) {
      e = { galerie: new Map(), inhalt: new Map() };
      jeSeite.set(seite, e);
    }
    const ziel = f.art === "bilder_galerie" ? e.galerie : e.inhalt;
    const geraet = text(f.extra.geraet) ?? f.schluessel;
    let s = ziel.get(geraet);
    if (!s) {
      s = leereBilderSumme();
      ziel.set(geraet, s);
    }
    addiereBilder(s, f.sitzungen, f.ereignisse, f.extra);
    ereignisse += f.ereignisse;
  }
  const auswerten = (seite: string, m: JeGeraet, was: "galerie" | "seite"): BilderAuswertung[] => {
    if (!m.size) return [];
    const host = u.ident(seite).host;
    const geraete = [...m.entries()].sort((a, b) => b[1].sitzungen - a[1].sitzungen || GERAET_RANG(a[0]) - GERAET_RANG(b[0]));
    const alle = leereBilderSumme();
    for (const [, s] of geraete) {
      alle.sitzungen += s.sitzungen;
      alle.ereignisse += s.ereignisse;
      alle.alle += s.alle;
      for (const [k, n] of s.gesehen) alle.gesehen.set(k, (alle.gesehen.get(k) ?? 0) + n);
      for (const [k, n] of s.gesamt) alle.gesamt.set(k, (alle.gesamt.get(k) ?? 0) + n);
      for (const [nr, j] of s.jeBild) {
        const z = alle.jeBild.get(nr) ?? { gesehen: 0, danach: 0, danachGemessen: false, video: 0, oben: new Map<number, number>(), datei: null, alt: null, gewicht: 0 };
        z.gesehen += j.gesehen;
        z.danach += j.danach;
        z.danachGemessen = z.danachGemessen || j.danachGemessen;
        z.video += j.video;
        // Positionen mischen die Geräte nicht: die Höhe gilt für das Gerät mit den meisten Sitzungen
        if (!z.oben.size) for (const [k, n] of j.oben) z.oben.set(k, n);
        if ((j.datei || j.alt) && j.gewicht >= z.gewicht) [z.datei, z.alt, z.gewicht] = [j.datei, j.alt, j.gewicht];
        alle.jeBild.set(nr, z);
      }
    }
    return [bilderAuswertung("alle", alle, { fensterHoehe: fensterHoehe(seite, geraete[0][0]), host, was }), ...geraete.map(([g, s]) => bilderAuswertung(g, s, { fensterHoehe: fensterHoehe(seite, g), host, was }))];
  };
  const seiten: BilderSeite[] = [...jeSeite.entries()]
    .map(([seite, e]) => ({ seite, seiteInfo: u.ident(seite), galerie: auswerten(seite, e.galerie, "galerie"), inhalt: auswerten(seite, e.inhalt, "seite") }))
    .filter((s) => s.galerie.length > 0 || s.inhalt.length > 0)
    .sort((a, b) => (b.galerie[0]?.sitzungen ?? b.inhalt[0]?.sitzungen ?? 0) - (a.galerie[0]?.sitzungen ?? a.inhalt[0]?.sitzungen ?? 0) || a.seite.localeCompare(b.seite));
  return {
    seiten,
    gemessen: gemeldet || seiten.length > 0,
    quelle: quelle(u, {
      ereignisse: [BILD_EREIGNIS.galerie, BILD_EREIGNIS.seite, "$pageview"],
      regel:
        "Das Theme meldet jedes Bild einmal je Seitenaufruf, sobald es mindestens zur Hälfte und 0,5 s im Bild war: gallery_image_viewed für die Galerie der Produktseite (bild 1 bis n in der Reihenfolge der Galerie, bilder_gesamt, medium), page_image_viewed für große Bilder im Seiteninhalt ab 240 Pixel Breite (bild in Dokumentreihenfolge, oben in CSS-Pixeln, datei, alt, höchstens 40 je Seite). Nenner sind die Sitzungen mit einem Seitenaufruf dieser Seite, der galerie_bilder bzw. seiten_bilder meldet; wer kein Bild sieht, zählt als 0 von n. Eine Sitzung zählt je Seite einmal. n ist die am häufigsten gemeldete Anzahl. Median heißt: mindestens die Hälfte der Sitzungen sieht höchstens so viele Bilder. Bild 1 ist meist sofort sichtbar. „danach Kaufknopf“ zählt Sitzungen, die nach dem ersten Blick auf das Bild den Kaufknopf klickten. Die Seite ist hier die Seite des Aufrufs, nicht der Einstieg; der Filter Zielseite wirkt auf sie. Vor dem Theme-Stand mit diesen Ereignissen ist nichts gemessen.",
      sitzungen: seiten.reduce((n, s) => n + (s.galerie[0]?.sitzungen ?? s.inhalt[0]?.sitzungen ?? 0), 0),
      anzahl: ereignisse,
      hogql: `${abfrageBilder(u.bis, u.zone, GANZER_BEREICH)}\n\n${abfrageBildAufrufe(u.bis, u.zone, GANZER_BEREICH)}`,
    }),
  };
}

// ─────────────────────────────── Seiten: die Übersicht (rein, getestet) ───────────────────────────────

const URTEIL_RANG: Record<TempoUrteil, number> = { gut: 0, mittel: 1, schlecht: 2 };

/** Schwächstes Urteil der Web Vitals einer Seite, für das Gerät mit den meisten Messungen */
export function tempoDerSeite(zeilen: TempoZeile[], seite: string): SeitenZeile["tempo"] {
  const z = zeilen.filter((t) => t.seite === seite).sort((a, b) => b.messungen - a.messungen || GERAET_RANG(a.geraet) - GERAET_RANG(b.geraet))[0];
  if (!z) return null;
  let schwach: { urteil: TempoUrteil; wert: TempoWert } | null = null;
  for (const w of TEMPO_WERTE) {
    const u = z.werte[w].urteil;
    if (u && (!schwach || URTEIL_RANG[u] > URTEIL_RANG[schwach.urteil])) schwach = { urteil: u, wert: w };
  }
  return schwach ? { ...schwach, geraet: z.geraet, messungen: z.messungen } : null;
}

/** Lesetiefe einer Seite in Bildschirmen: Median der erreichten Tiefe geteilt durch die Fensterhöhe, Gerät mit den meisten Messungen */
export function lesetiefeDerSeite(s: SeitenverlaufSeite | undefined): SeitenZeile["lesetiefe"] {
  const g = [...(s?.geraete ?? [])].filter((x) => x.mitTiefe > 0 && x.tiefeMedian !== null && x.tiefeMedian !== undefined && !!x.fensterHoehe).sort((a, b) => b.mitTiefe - a.mitTiefe || GERAET_RANG(a.geraet) - GERAET_RANG(b.geraet))[0];
  if (!g || !g.fensterHoehe || g.tiefeMedian === null || g.tiefeMedian === undefined) return null;
  return { bildschirme: Math.round((Math.max(g.tiefeMedian, g.fensterHoehe) / g.fensterHoehe) * 10) / 10, geraet: g.geraet, sitzungen: g.mitTiefe };
}

export interface SeitenEingabe {
  /** Seiten-Funnel des Ausschnitts ohne den Filter Zielseite */
  funnel: Pick<SeitenFunnelAnsicht, "zielseiten">;
  zeilen: GespeicherteZeile[];
  verlauf: SeitenverlaufSeite[];
  tempo: TempoBlock;
  bilder: BilderBlock;
  /** Zahl der Befunde je Zielseite */
  befunde: ReadonlyMap<string, number>;
}

export function baueSeiten(e: SeitenEingabe, u: Umfeld): SeitenBlock {
  const mitKennung = new Map<string, number>();
  for (const z of e.zeilen) if (z.zielseite && z.kennung) mitKennung.set(z.zielseite, (mitKennung.get(z.zielseite) ?? 0) + z.sitzungen);
  const verlauf = new Map(e.verlauf.map((s) => [s.seite, s]));
  const bilder = new Map(e.bilder.seiten.map((s) => [s.seite, s]));
  const zeilen: SeitenZeile[] = e.funnel.zielseiten
    .filter((z) => z.ebene === "zielseite" && !!z.zielseite && z.sitzungen > 0)
    .map((z) => {
      const key = z.zielseite as string;
      const { ebene: _ebene, key: _key, name: _name, kennung: _kennung, zielseite: _zielseite, status: _status, genug: _genug, links, kinder, ...kennzahlenDerSeite } = z;
      void [_ebene, _key, _name, _kennung, _zielseite, _status, _genug];
      const anzeigen = kinder.filter((k) => k.ebene === "anzeige" || k.ebene === "kampagne" || k.key === "unzugeordnet").sort((a, b) => b.sitzungen - a.sitzungen || a.name.localeCompare(b.name));
      const galerie = bilder.get(key)?.galerie[0];
      return {
        ...kennzahlenDerSeite,
        seite: key,
        seiteInfo: u.ident(key),
        hatKaufknopf: hatKaufknopf(key, u.kaufknopfSeiten),
        belastbar: z.sitzungen >= BELASTBAR_AB_SITZUNGEN,
        anteilAnzeigen: anteil(mitKennung.get(key) ?? 0, z.sitzungen),
        anzeigen: anzeigen.slice(0, MAX_ANZEIGEN_JE_SEITE).map((k) => ({ kennung: k.kennung, name: k.name, sitzungen: k.sitzungen, status: k.status })),
        anzeigenWeitere: Math.max(0, anzeigen.length - MAX_ANZEIGEN_JE_SEITE),
        lesetiefe: lesetiefeDerSeite(verlauf.get(key)),
        bilder: galerie && galerie.median !== null && galerie.gesamt !== null ? { median: galerie.median, gesamt: galerie.gesamt, sitzungen: galerie.sitzungen } : null,
        tempo: tempoDerSeite(e.tempo.zeilen, key),
        befunde: e.befunde.get(key) ?? 0,
        links,
      };
    })
    .sort((a, b) => b.sitzungen - a.sitzungen || a.seite.localeCompare(b.seite));
  return {
    zeilen,
    quelle: quelle(u, {
      ereignisse: ["sessions", "$pageview", ...Object.values(SCHRITT_EREIGNIS), "$pageleave", "$web_vitals", BILD_EREIGNIS.galerie, "BoardBild"],
      regel: `Eine Zeile je Zielseite (Einstiegsseite der Sitzung: Host ohne www, Pfad, nur der Parameter view), meiste Sitzungen zuerst. Name und Seitenart folgen festen Regeln aus Pfad und view. ${QUOTEN_REGEL} Anteil Anzeigen-Traffic sind die Sitzungen mit utm_content. Lesetiefe ist der Median der erreichten Tiefe geteilt durch die Fensterhöhe, für das Gerät mit den meisten Messungen. Bilder ist der Median der gesehenen Galerie-Bilder über alle Geräte. Tempo ist das schwächste Urteil der Web Vitals für das Gerät mit den meisten Messungen. Befunde zählt die Befunde der Seite. Der Filter Zielseite wirkt auf diese Liste nicht, Kennung und Traffic wirken.`,
      sitzungen: zeilen.reduce((n, z) => n + z.sitzungen, 0),
      stand: u.standFunnel,
      hogql: abfrageSitzungen(u.bis, u.zone, null),
    }),
  };
}

// ─────────────────────────────── Befunde (rein, getestet) ───────────────────────────────

const SCHRITT_FOLGE: FunnelSchrittId[] = ["besuch", "kaufblock", "kaufbereich", "kaufknopf", "warenkorb", "checkout", "kauf"];
const HEBEL_JE_SCHRITT: Record<Exclude<FunnelSchrittId, "besuch">, Befund["hebel"]> = { kaufblock: "seite", kaufbereich: "seite", kaufknopf: "copy", warenkorb: "technik", checkout: "seite", kauf: "technik" };

/** Größter Abbruch zwischen zwei aufeinander folgenden gemessenen Schritten (nach Anteil, Vorstufe mindestens 30) */
export function groessterAbbruch(schritte: SchrittZahlen): { von: FunnelSchrittId; nach: Exclude<FunnelSchrittId, "besuch">; vorher: number; danach: number; belastbar: boolean } | null {
  // ein Schritt mit 0 zwischen erreichten Schritten gehört nicht zum Weg dieser Seite (Kauf-Link ohne Warenkorb)
  const kette = SCHRITT_FOLGE.filter((s, i) => {
    const w = schritte[s] ?? null;
    if (w === null) return false;
    return w > 0 || !SCHRITT_FOLGE.slice(i + 1).some((t) => (schritte[t] ?? 0) > 0);
  });
  let best: ReturnType<typeof groessterAbbruch> = null;
  let bestAnteil = -1;
  for (const belastbar of [true, false]) {
    for (let i = 1; i < kette.length; i++) {
      const vorher = schritte[kette[i - 1]] as number;
      const nachher = Math.min(vorher, schritte[kette[i]] as number);
      if (vorher <= 0 || vorher >= BELASTBAR_AB_SITZUNGEN !== belastbar) continue;
      const verlust = 1 - nachher / vorher;
      if (verlust > bestAnteil) {
        bestAnteil = verlust;
        best = { von: kette[i - 1], nach: kette[i] as Exclude<FunnelSchrittId, "besuch">, vorher, danach: nachher, belastbar };
      }
    }
    if (best) return best;
  }
  return best;
}

export interface AbbruchAusAkku {
  von: FunnelSchrittId;
  nach: Exclude<FunnelSchrittId, "besuch">;
  /** Sitzungen am Schritt davor, auf der Basis des Schritts danach (Tage, an denen er gemessen wurde) */
  vorher: number;
  danach: number;
  belastbar: boolean;
  /** true, wenn beide Schritte an denselben Tagen gemessen wurden: dann sind `vorher` und `danach` gezählt, sonst ist `vorher` aus der Quote gerechnet */
  gleicheBasis: boolean;
  /** Sitzungen mit Einstieg auf einer Seite mit Kaufknopf an den Tagen, an denen der Schritt danach gemessen wurde */
  basis: number;
}

/**
 * Größter Abbruch zwischen zwei aufeinander folgenden gemessenen Schritten, gerechnet auf derselben Basis: jeder Schritt
 * zählt nur an den Tagen, an denen er gemessen wurde (wie die Quoten). Ist ein Schritt erst seit kurzem gemessen, steht
 * er sonst gegen die Besuche des ganzen Zeitraums und der Abbruch wäre zu groß. Übergänge unter `minVorher` Sitzungen
 * zählen nicht, belastbare (ab 30) gehen vor.
 */
export function groessterAbbruchAkku(a: Akku, minVorher = BEFUND_MIN_SITZUNGEN): AbbruchAusAkku | null {
  const gemessen = MESS_SCHRITTE.filter((s) => a.gemessen.has(s) && a.basis[s] > 0);
  // ein Schritt mit 0 zwischen erreichten Schritten gehört nicht zum Weg dieser Seite (Kauf-Link ohne Warenkorb)
  const kette = gemessen.filter((s, i) => a.wert[s] > 0 || !gemessen.slice(i + 1).some((t) => a.wert[t] > 0));
  let best: AbbruchAusAkku | null = null;
  let bestAnteil = -1;
  for (const belastbar of [true, false]) {
    for (let i = 0; i < kette.length; i++) {
      const nach = kette[i];
      const von: FunnelSchrittId = i === 0 ? "besuch" : kette[i - 1];
      const basis = a.basis[nach];
      const quoteVon = von === "besuch" ? 1 : a.wert[von] / a.basis[von];
      const gleicheBasis = von === "besuch" || a.basis[von] === basis;
      const vorher = von === "besuch" ? basis : gleicheBasis ? a.wert[von] : Math.round(quoteVon * basis);
      const danach = Math.min(vorher, a.wert[nach]);
      if (vorher < minVorher || vorher >= BELASTBAR_AB_SITZUNGEN !== belastbar) continue;
      const verlust = 1 - danach / vorher;
      if (verlust > bestAnteil) {
        bestAnteil = verlust;
        best = { von, nach, vorher, danach, belastbar, gleicheBasis, basis };
      }
    }
    if (best) return best;
  }
  return best;
}

export interface BefundEingabe {
  /** Sitzungen des Ausschnitts ohne den Filter Ergebnis (Basis der Befunde zur Messung); fehlt ohne Filter */
  sitzungenOhneErgebnis?: number;
  lage: Pick<Lage, "kennzahlen" | "ankunft">;
  /**
   * Schritte nur der Sitzungen mit Einstieg auf einer Seite mit Kaufknopf (`schritteMitKaufknopf`), Grundlage des
   * größten Abbruchs. Ohne Angabe gelten die Schritte der Lage.
   */
  abbruchSchritte?: SchrittZahlen;
  /**
   * Größter Abbruch, auf der Basis der Tage mit Messung gerechnet (`groessterAbbruchAkku`). Geht vor
   * `abbruchSchritte`; null heißt: kein Übergang mit genug Sitzungen. Ergänzt 29.09.2026
   */
  abbruch?: AbbruchAusAkku | null;
  funnel: SeitenAnalyseAnsicht["funnel"];
  segmente: SegmentBlock[];
  /** Summen hinter den Segment-Zeilen, damit der Test mit den echten Nennern rechnet */
  segmentAkkus: Map<SegmentArt, SegmentAkkus>;
  klicks: KlickBlock;
  lesetiefe: LesetiefeBlock;
  tempo: TempoBlock;
  checkout: CheckoutBlock;
  messung: Pick<MessungBlock, "fehlendeTage" | "fehlendeFaktenTage" | "ohneZustimmung" | "tageGesamt">;
  /** Quote „Kaufknopf im Bild“ je Zielseite, für die Regel Lesetiefe */
  kaufbereichJeSeite: Map<string, number | null>;
  links: { label: string; url: string }[];
  /**
   * Seite des Ausschnitts (Filter Zielseite). Die Regeln des Ausschnitts (größter Abbruch, Segment, Ankunft) gelten
   * dann für diese Seite, und es bleiben nur Befunde dieser Seite. Ohne Angabe: ganzer Shop. Ergänzt 29.09.2026
   */
  seite?: SeitenIdentitaet | null;
  /** Identität je Schlüssel; ohne Angabe aus dem Schlüssel gebaut */
  ident?: (key: string) => SeitenIdentitaet;
  /** Seitenverlauf aller Seiten des Ausschnitts, für die Regel „Kaufknopf liegt tief“ */
  seitenverlauf?: SeitenverlaufSeite[];
  /** für die Regel Galerie */
  bilder?: BilderBlock;
  /** Kaufknopf geklickt je Zielseite (Sitzungen und Basis der Quote), für die Regel FAQ */
  kaufknopfJeSeite?: Map<string, { wert: number; basis: number }>;
  /** Regeln des ganzen Shops auslassen (Einwilligung, fehlende Tage, Checkout): so rechnet die Übersicht je Seite */
  ohneShopRegeln?: boolean;
  /** höchstens so viele Befunde, Standard MAX_BEFUNDE */
  grenze?: number;
}

const SEGMENT_FUER_BEFUND: SegmentArt[] = ["geraet", "browser", "breite", "besucher"];

function findeZeile(zeilen: FunnelZeile[], key: string): FunnelZeile | null {
  for (const z of zeilen) {
    if (z.key === key) return z;
    const k = findeZeile(z.kinder, key);
    if (k) return k;
  }
  return null;
}

const zeilenLinks = (z: FunnelZeile | null): { label: string; url: string }[] => [
  ...(z?.links.aufnahmen ? [{ label: "Aufnahmen", url: z.links.aufnahmen }] : []),
  ...(z?.links.heatmap ? [{ label: "Heatmap", url: z.links.heatmap }] : []),
];

/** Befunde nach der Reihenfolge der Ansicht: größter Verlust zuerst, ohne Zahl zuletzt, belastbare vor Richtung */
export function sortiereBefunde(liste: Befund[]): Befund[] {
  return [...liste].sort((a, b) => (b.verloren ?? -1) - (a.verloren ?? -1) || Number(b.belastbar) - Number(a.belastbar) || a.id.localeCompare(b.id));
}

/**
 * Befunde nach festen Regeln, sortiert nach verlorenen Sitzungen (ohne Zahl zuletzt). Jeder Befund nennt seine Seite
 * (`seite`, null = ganzer Shop) und trägt eine Hypothese.
 */
export function berechneBefunde(e: BefundEingabe): Befund[] {
  const out: Befund[] = [];
  const k = e.lage.kennzahlen;
  const ident = e.ident ?? ((key: string) => seitenIdentitaet(key));
  const ausschnitt = e.seite ?? null;
  // Regeln des Ausschnitts tragen im Ausschnitt einer Seite deren Schlüssel, damit sie neben denen des Shops stehen können
  const zusatz = ausschnitt ? `@${ausschnitt.key}` : "";
  const wo = ausschnitt ? `${ausschnitt.name}: ` : "";

  // 1 größter Abbruch im Funnel
  const ab: (Omit<AbbruchAusAkku, "gleicheBasis" | "basis"> & Partial<Pick<AbbruchAusAkku, "gleicheBasis" | "basis">>) | null = e.abbruch !== undefined ? e.abbruch : groessterAbbruch(e.abbruchSchritte ?? k.schritte);
  if (ab && ab.vorher > ab.danach) {
    const quote = ab.danach / ab.vorher;
    const vonText = ab.von === "besuch" ? "Besuch einer Seite mit Kaufknopf" : FUNNEL_SCHRITT_LABEL[ab.von];
    const basisText = ab.basis !== undefined && ab.basis < (k.besucheMitKaufknopf ?? k.sitzungen) ? ` Gerechnet an den Tagen, an denen der Schritt ${FUNNEL_SCHRITT_LABEL[ab.nach]} gemessen wurde (${ab.basis} Besuche)${ab.gleicheBasis === false ? `, die Zahl davor aus der Quote des Schritts ${FUNNEL_SCHRITT_LABEL[ab.von]}` : ""}.` : "";
    out.push({
      id: `funnel-abbruch-${ab.nach}${zusatz}`,
      bereich: "funnel",
      hebel: HEBEL_JE_SCHRITT[ab.nach],
      titel: `${wo}Größter Abbruch: von ${FUNNEL_SCHRITT_LABEL[ab.von]} zu ${FUNNEL_SCHRITT_LABEL[ab.nach]}`,
      text: `Von ${ab.vorher} Sitzungen mit ${vonText} erreichen ${ab.danach} den Schritt ${FUNNEL_SCHRITT_LABEL[ab.nach]} (${prozent(quote)}). ${ab.vorher - ab.danach} gehen an dieser Stelle verloren. ${ausschnitt ? `Gezählt sind die Sitzungen mit Einstieg auf ${seiteImText(ausschnitt)}.` : "Gezählt sind nur Sitzungen, deren Einstiegsseite einen Kaufknopf hat."}${basisText}`,
      pruefen: `Aufnahmen von Sitzungen ansehen, die den Schritt ${FUNNEL_SCHRITT_LABEL[ab.von]} erreicht haben, den Schritt ${FUNNEL_SCHRITT_LABEL[ab.nach]} aber nicht.`,
      seite: ausschnitt,
      hypothese: hypotheseAbbruch({ seite: ausschnitt, von: ab.von, nach: ab.nach, vorher: ab.vorher, danach: ab.danach }),
      verloren: ab.vorher - ab.danach,
      belastbar: ab.belastbar,
      beleg: { wert: quote, vergleich: null, einheit: "anteil", sitzungen: ab.vorher, sitzungenVergleich: null, p: null },
      links: e.links,
    });
  }

  // 2 Signale des Seiten-Funnels
  for (const s of e.funnel.signale) {
    const zeile = s.ursache === "seite" ? findeZeile(e.funnel.zielseiten, s.key) : findeZeile(e.funnel.baum, s.key);
    const zielseite = s.zielseite ?? (s.ursache === "seite" ? s.key : zeile?.zielseite ?? null);
    const seite = zielseite ? ident(zielseite) : ausschnitt;
    const schritt = s.schritt ? FUNNEL_SCHRITT_LABEL[s.schritt] : "im Funnel";
    out.push({
      id: s.ursache === "seite" ? `signal-${s.ursache}-${s.art}-${s.key}` : `signal-${s.ursache}-${s.art}-${s.key}${zielseite ? `@${zielseite}` : ""}`,
      bereich: "funnel",
      hebel: s.ursache === "seite" ? "seite" : "anzeige",
      titel: s.ursache === "seite" ? `${seite ? seite.name : s.name} liegt unter den übrigen Zielseiten` : `Anzeige ${s.name} bringt ${seite ? `auf ${seite.name} ` : ""}anderen Traffic als der Rest der Seite`,
      text: seite ? `${s.text} Gemeint ist ${seiteImText(seite)}.` : s.text,
      pruefen: s.ursache === "seite" ? "Seite und Angebot gegen die besseren Zielseiten vergleichen, Heatmap und Aufnahmen ansehen." : "Hook und Versprechen der Anzeige gegen die Seite vergleichen, Aufnahmen dieser Kennung ansehen.",
      seite,
      hypothese:
        s.ursache === "seite"
          ? hypotheseSignalSeite({ seite, schritt, quote: s.beleg.quote, vergleich: s.beleg.vergleich, sitzungen: s.beleg.sitzungen, sitzungenVergleich: s.beleg.sitzungenVergleich })
          : hypotheseSignalAnzeige({ seite, anzeige: s.name, schritt, quote: s.beleg.quote, vergleich: s.beleg.vergleich, sitzungen: s.beleg.sitzungen, sitzungenVergleich: s.beleg.sitzungenVergleich }),
      verloren: Math.max(0, Math.round((s.beleg.vergleich - s.beleg.quote) * s.beleg.sitzungen)),
      belastbar: true,
      beleg: { wert: s.beleg.quote, vergleich: s.beleg.vergleich, einheit: "anteil", sitzungen: s.beleg.sitzungen, sitzungenVergleich: s.beleg.sitzungenVergleich, p: s.beleg.p },
      links: zeilenLinks(zeile).length ? zeilenLinks(zeile) : e.links,
    });
  }

  // 3 Segment signifikant schlechter als der Rest
  for (const block of e.segmente) {
    if (!SEGMENT_FUER_BEFUND.includes(block.art)) continue;
    const akkus = e.segmentAkkus.get(block.art);
    if (!akkus) continue;
    for (const z of block.zeilen) {
      const a = akkus.gruppen.get(z.key)?.akku;
      if (!a || z.key.startsWith("(") || z.key === "unbekannt") continue;
      const b = ersterTieferSchritt(a, akkuOhne(akkus.gesamt, a));
      if (!b || b.p >= SIGNAL_P) continue;
      const inApp = block.art === "browser" && istInApp(z.key);
      out.push({
        id: `segment-${block.art}-${z.key}${zusatz}`,
        bereich: "segment",
        hebel: block.art === "besucher" ? "copy" : "technik",
        titel: `${wo}${SEGMENT_LABEL[block.art]} ${z.name}: ${FUNNEL_SCHRITT_LABEL[b.schritt]} liegt unter dem Rest`,
        text: `${FUNNEL_SCHRITT_LABEL[b.schritt]} je Besuch einer Seite mit Kaufknopf ${prozent(b.quote)} gegen ${prozent(b.vergleich)} bei allen übrigen Sitzungen (${b.sitzungen} gegen ${b.sitzungenVergleich} Sitzungen, ${pText(b.p)}).${inApp ? " Das ist ein In-App-Browser, dort landen die Klicks aus Anzeigen." : ""}${ausschnitt ? ` Gezählt sind die Sitzungen mit Einstieg auf ${seiteImText(ausschnitt)}.` : ""}`,
        pruefen: `Die Seite in ${z.name} öffnen und Aufnahmen dieses Segments ansehen: Darstellung, Ladezeit, Kaufblock, Banner.`,
        seite: ausschnitt,
        hypothese: hypotheseSegment({ seite: ausschnitt, segment: SEGMENT_LABEL[block.art], wert: z.key, inApp, schritt: FUNNEL_SCHRITT_LABEL[b.schritt], quote: b.quote, vergleich: b.vergleich, sitzungen: b.sitzungen, sitzungenVergleich: b.sitzungenVergleich }),
        verloren: Math.max(0, Math.round((b.vergleich - b.quote) * b.sitzungen)),
        belastbar: true,
        beleg: { wert: b.quote, vergleich: b.vergleich, einheit: "anteil", sitzungen: b.sitzungen, sitzungenVergleich: b.sitzungenVergleich, p: b.p },
        links: z.aufnahmen ? [{ label: "Aufnahmen des Segments", url: z.aufnahmen }] : e.links,
      });
    }
  }

  // 4 Tempo schlecht, nur mit genug Messungen
  for (const z of e.tempo.zeilen) {
    for (const w of TEMPO_WERTE) {
      const v = z.werte[w];
      if (v.p75 === null || v.urteil !== "schlecht" || v.messungen < BELASTBAR_AB_SITZUNGEN) continue;
      const s = TEMPO_SCHWELLEN[w];
      const zeige = (x: number) => (w === "cls" ? dezimal(x, 2) : `${Math.round(x)} ms`);
      const seite = ident(z.seite);
      out.push({
        id: `tempo-${w}-${z.seite}-${z.geraet}`,
        bereich: "tempo",
        hebel: "technik",
        titel: `${w.toUpperCase()} auf ${seite.name} (${z.geraet}) ist schlecht`,
        text: `75. Perzentil ${zeige(v.p75)} bei ${v.messungen} Messungen auf ${seiteImText(seite)}, die Schwelle für schlecht liegt bei ${zeige(s.schlecht)}, gut ist bis ${zeige(s.gut)}.`,
        pruefen: w === "lcp" || w === "fcp" ? "Größtes Element im ersten Bild, Bildgrößen, Schriften und blockierende Skripte prüfen." : w === "inp" ? "Skripte prüfen, die auf Klicks reagieren (Apps, Tracking, Galerie)." : "Elemente prüfen, die nach dem Laden springen (Bilder ohne Maße, Banner, nachgeladene Blöcke).",
        seite,
        hypothese: hypotheseTempo({ seite, wert: w, geraet: z.geraet, p75: zeige(v.p75), schwelle: zeige(s.schlecht), messungen: v.messungen }),
        verloren: null,
        belastbar: true,
        beleg: { wert: v.p75, vergleich: s.schlecht, einheit: w === "cls" ? "wert" : "ms", sitzungen: v.messungen, sitzungenVergleich: null, p: null },
        links: e.links,
      });
    }
  }

  // 5 Rage-Klicks auf einem Element
  for (const el of e.klicks.rage.slice(0, 3)) {
    const sitzungen = el.rageSitzungen ?? 0;
    // Ein einzelner Rage-Klick ist Zufall: erst ab zwei Sitzungen auf demselben Element ein Befund
    if (sitzungen < 2) continue;
    const seite = el.seite ? ident(el.seite) : ausschnitt;
    const name = el.text ?? el.merkmal ?? el.tag;
    out.push({
      id: `rage-${el.key}`,
      bereich: "klick",
      hebel: "technik",
      titel: `${seite ? `${seite.name}: ` : ""}Rage-Klicks auf „${name}“`,
      text: `${el.rageKlicks} Rage-Klicks in ${sitzungen} Sitzungen auf ${seite ? seiteImText(seite) : seiteKurz(el.seite)}${el.abschnitt ? `, Abschnitt ${el.abschnitt}` : ""}. ${el.sitzungen} Sitzungen haben das Element geklickt.`,
      pruefen: "Aufnahmen mit diesem Klick ansehen: reagiert das Element, ist es zu klein, lädt danach etwas zu lange.",
      seite,
      hypothese: hypotheseRage({ seite, element: name, abschnitt: el.abschnitt, rageKlicks: el.rageKlicks, sitzungen }),
      verloren: null,
      belastbar: sitzungen >= 3,
      beleg: { wert: el.rageKlicks, vergleich: null, einheit: "anzahl", sitzungen: el.sitzungen, sitzungenVergleich: null, p: null },
      links: e.links,
    });
  }

  // 6 Lesetiefe: weniger als die Hälfte erreicht 50 Prozent, bei niedriger Quote „Kaufknopf im Bild“
  for (const s of e.lesetiefe.seiten) {
    const halb = s.erreicht.find((x) => x.tiefe === 50)?.anteil ?? null;
    const kb = e.kaufbereichJeSeite.get(s.seite) ?? null;
    if (halb === null || halb >= 0.5 || kb === null || kb >= KAUFBEREICH_NIEDRIG || s.sitzungen < BEFUND_MIN_SITZUNGEN) continue;
    const seite = ident(s.seite);
    out.push({
      id: `lesetiefe-${s.seite}`,
      bereich: "lesetiefe",
      hebel: "seite",
      titel: `${seite.name}: die Mehrheit liest nicht bis zur Hälfte`,
      text: `Auf ${seiteImText(seite)} erreichen ${prozent(halb)} von ${s.sitzungen} Sitzungen mit gemessener Scrolltiefe 50 Prozent der Seite, der Kaufknopf ist in ${prozent(kb)} der Besuche im Bild. Median der Scrolltiefe ${s.median === null ? "nicht gemessen" : `${dezimal(s.median)} %`}.`,
      pruefen: "Heatmap und Seitenverlauf ansehen: wo endet das Lesen, steht der Kaufknopf darunter, trägt der erste Bildschirm das Versprechen der Anzeige.",
      seite,
      hypothese: hypotheseLesetiefe({ seite, halb, kaufknopfImBild: kb, sitzungen: s.sitzungen }),
      verloren: Math.max(0, Math.round((0.5 - halb) * s.sitzungen)),
      belastbar: s.sitzungen >= BELASTBAR_AB_SITZUNGEN,
      beleg: { wert: halb, vergleich: 0.5, einheit: "anteil", sitzungen: s.sitzungen, sitzungenVergleich: null, p: null },
      links: s.heatmap ? [{ label: "Heatmap", url: s.heatmap }] : e.links,
    });
  }

  // 7 Kaufknopf liegt tief: nicht im ersten Bildschirm, und weniger als die Hälfte kommt so weit
  for (const s of e.seitenverlauf ?? []) {
    const g = [...s.geraete].filter((x) => x.position && x.bisKaufknopf && x.fensterHoehe && x.mitTiefe >= BEFUND_MIN_SITZUNGEN).sort((a, b) => b.mitTiefe - a.mitTiefe || GERAET_RANG(a.geraet) - GERAET_RANG(b.geraet))[0];
    if (!g || !g.position || !g.bisKaufknopf || !g.fensterHoehe) continue;
    const tief = g.position.knopfOben / g.fensterHoehe;
    if (tief < 1 || g.bisKaufknopf.anteil >= 0.5) continue;
    const seite = ident(s.seite);
    const geraet = g.geraet === "Mobile" ? "Handy" : g.geraet;
    out.push({
      id: `position-${s.seite}-${g.geraet}`,
      bereich: "position",
      hebel: "seite",
      titel: `${seite.name}: der Kaufknopf liegt ${dezimal(tief)} Bildschirme tief`,
      text: `Auf ${seiteImText(seite)} liegt der Kaufknopf am ${geraet} bei ${g.position.knopfOben} Pixeln, das sind ${dezimal(tief)} Bildschirme. ${prozent(g.bisKaufknopf.anteil)} von ${g.mitTiefe} Sitzungen mit gemessener Tiefe kommen so weit.`,
      pruefen: "Im Seitenverlauf ansehen, was zwischen dem ersten Bildschirm und dem Kaufknopf steht, und in den Aufnahmen, wo die Besucher davor aussteigen.",
      seite,
      hypothese: hypotheseKaufknopfTief({ seite, geraet: g.geraet, bildschirme: tief, anteil: g.bisKaufknopf.anteil, sitzungen: g.mitTiefe }),
      verloren: Math.max(0, Math.round((1 - g.bisKaufknopf.anteil) * g.mitTiefe)),
      belastbar: g.mitTiefe >= BELASTBAR_AB_SITZUNGEN,
      beleg: { wert: g.bisKaufknopf.anteil, vergleich: null, einheit: "anteil", sitzungen: g.mitTiefe, sitzungenVergleich: null, p: null },
      links: e.links,
    });
  }

  // 7b Wichtiger Abschnitt liegt tief: Garantie, Bewertungen, FAQ, Vergleich oder Kaufblock erreicht weniger als die Hälfte
  for (const s of e.seitenverlauf ?? []) {
    const g = s.geraete.find((x) => x.geraet === "Mobile" && x.seiteLesen && x.seiteLesen.abschnitte.length > 0 && x.mitTiefe >= BEFUND_MIN_SITZUNGEN);
    const l = g?.seiteLesen;
    if (!g || !l) continue;
    const wichtig = l.abschnitte.filter((a) => (["garantie", "bewertungen", "faq", "vergleich", "kaufblock"] as string[]).includes(a.art) && a.erreicht !== null && a.erreicht < 0.5 && a.vonBildschirme !== null);
    // der Kaufblock hat mit dem Kaufknopf schon seinen eigenen Befund
    const treffer = wichtig.filter((a) => a.art !== "kaufblock" || !g.position).sort((a, b) => (a.vonBildschirme as number) - (b.vonBildschirme as number));
    if (!treffer.length) continue;
    const erster = treffer[0];
    const seite = ident(s.seite);
    const liste = treffer.slice(0, 4).map((a) => `${ABSCHNITT_ART_LABEL[a.art]} „${a.name}“ bei ${dezimal(a.vonBildschirme as number)} Bildschirmen (${prozent(a.erreicht as number)})`);
    out.push({
      id: `abschnitt-${s.seite}`,
      bereich: "position",
      hebel: "seite",
      titel: `${seite.name}: Abschnitt „${erster.name}“ liegt bei ${dezimal(erster.vonBildschirme as number)} Bildschirmen, nur ${prozent(erster.erreicht as number)} kommen so weit`,
      text: `Auf ${seiteImText(seite)} erreicht am Handy weniger als die Hälfte von ${g.mitTiefe} Sitzungen mit gemessener Tiefe diese Abschnitte: ${liste.join(", ")}.${l.massstab && l.massstab.art === "anteil" ? " Die Lage ist geschätzt, weil Aufnahme und Besucher verschiedene Seitenhöhen melden." : ""}`,
      pruefen: "In „Seite lesen“ ansehen, was über diesem Abschnitt steht und was davon nach unten kann.",
      seite,
      hypothese: hypotheseAbschnittTief({ seite, art: ABSCHNITT_ART_LABEL[erster.art], name: erster.name, bildschirme: erster.vonBildschirme as number, anteil: erster.erreicht as number, sitzungen: g.mitTiefe }),
      verloren: Math.max(0, Math.round((1 - (erster.erreicht as number)) * g.mitTiefe)),
      belastbar: g.mitTiefe >= BELASTBAR_AB_SITZUNGEN,
      beleg: { wert: erster.erreicht as number, vergleich: 0.5, einheit: "anteil", sitzungen: g.mitTiefe, sitzungenVergleich: null, p: null },
      links: e.links,
    });
  }

  // 8 Galerie: die Hälfte sieht höchstens ein Drittel der Bilder
  for (const s of e.bilder?.seiten ?? []) {
    const a = s.galerie[0];
    if (!a || a.median === null || a.gesamt === null || a.gesamt < 3 || a.sitzungen < BEFUND_MIN_SITZUNGEN || a.median / a.gesamt > GALERIE_NIEDRIG) continue;
    const seite = ident(s.seite);
    const bisMedian = a.verteilung.filter((v) => v.gesehen <= (a.median as number)).reduce((n, v) => n + v.sitzungen, 0);
    out.push({
      id: `galerie-${s.seite}`,
      bereich: "bilder",
      hebel: "seite",
      titel: `${seite.name}: die Hälfte sieht höchstens ${a.median} von ${a.gesamt} Bildern der Galerie`,
      text: `Auf ${seiteImText(seite)} sehen ${bisMedian} von ${a.sitzungen} Sitzungen höchstens ${a.median} von ${a.gesamt} Bildern der Galerie${a.alleGesehen === null ? "" : `, alle Bilder sehen ${prozent(a.alleGesehen)}`}. Was in den späteren Bildern erklärt wird, erreicht die meisten nicht.`,
      pruefen: "Im Abschnitt Bilder ansehen, ab welchem Bild die Kurve abfällt und was dieses Bild und die danach erklären.",
      seite,
      hypothese: hypotheseGalerie({ seite, median: a.median, gesamt: a.gesamt, alleGesehen: a.alleGesehen, sitzungen: a.sitzungen }),
      verloren: bisMedian,
      belastbar: a.belastbar,
      beleg: { wert: a.median, vergleich: a.gesamt, einheit: "anzahl", sitzungen: a.sitzungen, sitzungenVergleich: null, p: null },
      links: e.links,
    });
  }

  // 9 FAQ: eine Frage wird oft geöffnet, danach klicken weniger den Kaufknopf als auf der ganzen Seite
  const faq = new Map<string, number>();
  for (const el of e.klicks.elemente) {
    if (el.rolle !== "faq" || !el.text || el.danachKaufknopf === null || el.sitzungen < BEFUND_MIN_SITZUNGEN || (el.anteil !== null && el.anteil < FAQ_OFT)) continue;
    const basis = e.kaufknopfJeSeite?.get(el.seite);
    if (!basis || basis.basis <= 0 || (faq.get(el.seite) ?? 0) >= 2) continue;
    const danachQuote = el.danachKaufknopf / el.sitzungen;
    const seitenQuote = basis.wert / basis.basis;
    if (danachQuote >= seitenQuote) continue;
    faq.set(el.seite, (faq.get(el.seite) ?? 0) + 1);
    const t = el.sitzungen >= SIGNAL_MIN_SITZUNGEN && basis.basis - el.sitzungen >= SIGNAL_MIN_SITZUNGEN ? zweiAnteileTest(el.danachKaufknopf, el.sitzungen, Math.max(0, basis.wert - el.danachKaufknopf), basis.basis - el.sitzungen) : null;
    const seite = ident(el.seite);
    out.push({
      id: `faq-${el.key}`,
      bereich: "klick",
      hebel: "copy",
      titel: `${seite.name}: Frage „${el.text}“ wird oft geöffnet, danach klicken wenige den Kaufknopf`,
      text: `Auf ${seiteImText(seite)} öffnen ${el.sitzungen} Sitzungen${el.anteil === null ? "" : ` (${prozent(el.anteil)})`} die Frage${el.abschnitt ? ` im Abschnitt ${el.abschnitt}` : ""}. Danach klicken ${prozent(danachQuote)} den Kaufknopf, auf der ganzen Seite sind es ${prozent(seitenQuote)}${t ? ` (${pText(t.p)})` : ""}.`,
      pruefen: "Die Antwort lesen: beantwortet sie die Frage in einem Satz, und steht dieselbe Antwort schon am Kaufblock.",
      seite,
      hypothese: hypotheseFaq({ seite, frage: el.text, sitzungen: el.sitzungen, anteil: el.anteil, danachQuote, seitenQuote }),
      verloren: Math.max(0, Math.round((seitenQuote - danachQuote) * el.sitzungen)),
      belastbar: !!t && t.p < SIGNAL_P,
      beleg: { wert: danachQuote, vergleich: seitenQuote, einheit: "anteil", sitzungen: el.sitzungen, sitzungenVergleich: basis.basis, p: t?.p ?? null },
      links: e.links,
    });
  }

  // 10 Ankunft unter 0,7
  const an = e.lage.ankunft;
  if (an.quote !== null && an.linkKlicks !== null && an.quote < ANKUNFT_SCHWELLE) {
    const schwach = an.jeAnzeige.filter((a) => a.quote !== null && a.quote < ANKUNFT_SCHWELLE).slice(0, 3);
    out.push({
      id: `ankunft${zusatz}`,
      bereich: "ankunft",
      hebel: "tracking",
      titel: `${wo}Bezahlte Klicks kommen nicht vollständig als Sitzung an`,
      text: `${an.sitzungen} Sitzungen bei ${an.linkKlicks} Link-Klicks aus Meta (${dezimal(an.quote, 2)} Sitzungen je Klick).${schwach.length ? ` Größte Lücken: ${schwach.map((a) => `${a.name} ${a.sitzungen} von ${a.linkKlicks}`).join(", ")}.` : ""}${ausschnitt ? ` Gezählt sind die Anzeigen, die auf ${seiteImText(ausschnitt)} führen.` : ""}`,
      pruefen: "Ladezeit auf dem Handy, Einwilligungsbanner (wer nicht antwortet, wird nicht erfasst) und die UTM der Anzeigen prüfen.",
      seite: ausschnitt,
      hypothese: hypotheseAnkunft({ seite: ausschnitt, sitzungen: an.sitzungen, linkKlicks: an.linkKlicks, quote: an.quote }),
      verloren: Math.max(0, an.linkKlicks - an.sitzungen),
      belastbar: an.linkKlicks >= BELASTBAR_AB_SITZUNGEN,
      beleg: { wert: an.quote, vergleich: ANKUNFT_SCHWELLE, einheit: "anteil", sitzungen: an.sitzungen, sitzungenVergleich: an.linkKlicks, p: null },
      links: e.links,
    });
  }

  if (!e.ohneShopRegeln) {
    // 11 Anteil ohne Zustimmung über 40 Prozent; die Messung zählt ohne den Filter Ergebnis
    const oz = e.messung.ohneZustimmung;
    const ohneFilter = e.sitzungenOhneErgebnis ?? k.sitzungen;
    if (oz.anteil !== null && oz.anteil > OHNE_ZUSTIMMUNG_SCHWELLE) {
      out.push({
        id: "ohne-zustimmung",
        bereich: "messung",
        hebel: "tracking",
        titel: "Hoher Anteil ohne Zustimmung",
        text: `${oz.sitzungen} von ${ohneFilter} Sitzungen (${prozent(oz.anteil)}) haben das Banner abgelehnt und zählen ohne Cookie. Für sie gibt es keine Aufnahmen und keine Kauf-Zuordnung.`,
        pruefen: "Kaufquoten aus PostHog in diesem Zeitraum nur als Untergrenze lesen, harte Zahlen aus dem Tagesreport nehmen.",
        seite: null,
        hypothese: hypotheseOhneZustimmung({ seite: null, sitzungen: oz.sitzungen, alle: ohneFilter, anteil: oz.anteil }),
        verloren: null,
        belastbar: ohneFilter >= BELASTBAR_AB_SITZUNGEN,
        beleg: { wert: oz.anteil, vergleich: OHNE_ZUSTIMMUNG_SCHWELLE, einheit: "anteil", sitzungen: ohneFilter, sitzungenVergleich: null, p: null },
        links: [],
      });
    }

    // 12 fehlende Import-Tage
    const fehlend = [...new Set([...e.messung.fehlendeTage, ...(e.messung.fehlendeFaktenTage ?? [])])].sort();
    if (fehlend.length) {
      out.push({
        id: "import-fehlt",
        bereich: "messung",
        hebel: "tracking",
        titel: `${fehlend.length} von ${e.messung.tageGesamt} Tagen sind nicht vollständig importiert`,
        text: `Ohne Seiten-Funnel: ${e.messung.fehlendeTage.join(", ") || "keiner"}. Ohne Tagesfakten (Segmente, Klicks, Tempo, Checkout): ${(e.messung.fehlendeFaktenTage ?? []).join(", ") || "keiner"}. Diese Tage fehlen in den Summen.`,
        pruefen: "Import für die fehlenden Tage nachholen (POST seiten-funnel/import) und die Ansicht neu laden.",
        seite: null,
        hypothese: hypotheseImportFehlt({ tage: fehlend.length, gesamt: e.messung.tageGesamt }),
        verloren: null,
        belastbar: true,
        beleg: { wert: fehlend.length, vergleich: e.messung.tageGesamt, einheit: "anzahl", sitzungen: ohneFilter, sitzungenVergleich: null, p: null },
        links: [],
      });
    }

    // 13 Checkout-Schritt mit dem größten Verlust
    const gemeldet = e.checkout.schritte.filter((s): s is { id: CheckoutSchrittId; checkouts: number; anteil: number | null } => s.checkouts !== null);
    let groesster: { von: CheckoutSchrittId; nach: CheckoutSchrittId; vorher: number; danach: number } | null = null;
    for (let i = 1; i < gemeldet.length; i++) {
      const vorher = gemeldet[i - 1].checkouts;
      const nachher = Math.min(vorher, gemeldet[i].checkouts);
      if (vorher - nachher > 0 && (!groesster || vorher - nachher > groesster.vorher - groesster.danach)) groesster = { von: gemeldet[i - 1].id, nach: gemeldet[i].id, vorher, danach: nachher };
    }
    if (groesster) {
      out.push({
        id: `checkout-${groesster.nach}`,
        bereich: "checkout",
        hebel: "technik",
        titel: `Checkout: größter Verlust vor ${CHECKOUT_SCHRITT_LABEL[groesster.nach]}`,
        text: `Von ${groesster.vorher} Checkouts mit ${CHECKOUT_SCHRITT_LABEL[groesster.von]} erreichen ${groesster.danach} den Schritt ${CHECKOUT_SCHRITT_LABEL[groesster.nach]} (${prozent(groesster.danach / groesster.vorher)}).`,
        pruefen: "Versandkosten, Zahlarten und Pflichtfelder an diesem Schritt prüfen; Shopify zeichnet den Checkout nicht auf, deshalb im Shop selbst durchklicken.",
        seite: null,
        hypothese: hypotheseCheckout({ seite: null, ...groesster }),
        verloren: groesster.vorher - groesster.danach,
        belastbar: groesster.vorher >= BELASTBAR_AB_SITZUNGEN,
        beleg: { wert: groesster.danach / groesster.vorher, vergleich: null, einheit: "anteil", sitzungen: groesster.vorher, sitzungenVergleich: null, p: null },
        links: [],
      });
    }
  }

  // Im Ausschnitt einer Seite bleiben nur ihre Befunde: Klicks auf anderen Seiten gehören in deren Steckbrief
  const eigene = ausschnitt ? out.filter((b) => b.seite === null || b.seite.key === ausschnitt.key) : out;
  return sortiereBefunde(eigene).slice(0, e.grenze ?? MAX_BEFUNDE);
}

/**
 * Befunde der Übersicht: die des ganzen Shops und die je Seite zusammen. Ein Befund je Seite ersetzt den gleichen des
 * Shops (gleiche Regel, gleiche Stelle), damit nichts doppelt steht. `shop` sind die Befunde ohne Filter Zielseite,
 * `jeSeite` die Befunde aus dem Ausschnitt jeder Seite.
 */
export function vereineBefunde(shop: Befund[], jeSeite: ReadonlyMap<string, Befund[]>): Befund[] {
  const alle = new Map<string, Befund>();
  const grund = (id: string): string => id.split("@")[0];
  const mitSeite = new Set<string>();
  for (const liste of jeSeite.values()) {
    for (const b of liste) {
      if (!b.seite) continue;
      alle.set(b.id, b);
      if (b.id.includes("@") && (b.bereich === "funnel" || b.bereich === "segment" || b.bereich === "ankunft") && !b.id.startsWith("signal-")) mitSeite.add(grund(b.id));
    }
  }
  for (const b of shop) {
    if (alle.has(b.id)) continue;
    // dieselbe Regel steht schon bei einer Seite: die Seite ist die genauere Stelle
    if (b.seite === null && mitSeite.has(b.id)) continue;
    alle.set(b.id, b);
  }
  return sortiereBefunde([...alle.values()]);
}

// ─────────────────────────────── Legende ───────────────────────────────

export const LEGENDE: { feld: string; bedeutung: string }[] = [
  { feld: "zeitraum", bedeutung: "von und bis eingeschlossen, Tage in der Zeitzone der PostHog-Verbindung; eine Sitzung zählt an dem Tag, an dem sie beginnt." },
  { feld: "sitzungen", bedeutung: "Sitzungen mit mindestens einem Seitenaufruf ($pageview), ohne Tests (localhost, 127.0.0.1, Shopify-Vorschau). Anzahl." },
  { feld: "schritte", bedeutung: "Sitzungen, die den Schritt erreicht haben (Anzahl, alle Einstiegsseiten): kaufblock = buy_block_viewed (Kaufblock gesehen: der Behälter um Preis, Varianten, Angebot und Knopf ist sichtbar im Bild), kaufbereich = buy_zone_viewed (Kaufknopf im Bild: der Knopf ist zur Hälfte im Bild, die ID heißt aus Gründen der Beständigkeit weiter kaufbereich), kaufknopf = buy_button_clicked (Kaufknopf geklickt), warenkorb = added_to_cart, checkout = checkout_started, kauf = order_completed. null = an keinem Tag gemessen. Ein Schritt gilt erst ab dem Tag nach seinem ersten Ereignis im Projekt als gemessen, der angebrochene Einbautag zählt nicht." },
  { feld: "besucheMitKaufknopf", bedeutung: "Sitzungen, deren Einstiegsseite einen Kaufknopf hat: ein $pageview der Seite trägt im Zeitraum kauf_knopf_oben, oder auf ihr kam buy_block_viewed, buy_zone_viewed oder buy_button_clicked vor, oder ihr Pfad enthält /products/. Basis aller Quoten. 0 bei vorhandenen Sitzungen heißt: kein Kaufknopf auf der Seite, die Quoten sind dann null." },
  { feld: "quoten", bedeutung: "Je Besuch einer Seite mit Kaufknopf: Sitzungen mit dem Schritt unter den Sitzungen, deren Einstiegsseite einen Kaufknopf hat, geteilt durch diese Sitzungen, nur Tage, an denen der Schritt gemessen wurde. Anteil 0 bis 1." },
  { feld: "seitenverlauf.seiten[].geraete[]", bedeutung: "Je Zielseite und Gerät: seitenHoehe, fensterHoehe (der Falz), fensterBreite und die Positionen blockOben, blockUnten, knopfOben in CSS-Pixeln ab Seitenanfang, jeweils Median. position ist null, solange das Theme die Positionen nicht meldet. erreicht = Anteil der Sitzungen mit gemessener Tiefe, deren unterer Fensterrand mindestens so tief kam (tiefe in Prozent der Seitenhöhe, Schritte von 5). bisKaufknopf und bisKaufblock = dieser Anteil an der Höhe von Kaufknopf und Kaufblock. tiefeMedian = Median der erreichten Tiefe in CSS-Pixeln. schritte = gemessene Ereignisse dieser Sitzungen." },
  { feld: "seitenverlauf.seiten[].geraete[].seiteLesen", bedeutung: "Seite lesen je Gerät: mitTiefe (Sitzungen mit gemessener Tiefe), belastbar (ab 30), marken (Tiefe in CSS-Pixeln der Besucher und in Bildschirmen, die 90, 75, 50, 25 und 10 Prozent der Sitzungen mindestens erreichen, mit dem Abschnitt, in dem die Marke liegt; leer unter 5 Sitzungen), einzeln (unter 5 Sitzungen die erreichte Tiefe jeder Sitzung), kurve (Treppe: Anteil der Sitzungen, die mindestens tiefe erreichten), massstab (pixel = Pixel gleich Pixel, anteil = in Prozent der Seitenhöhe, Lage geschätzt, weil die Seitenhöhen von Aufnahme und Besuchern um mindestens 15 Prozent abweichen), abschnitte (Abschnitte der gespeicherten Seitenkarte mit art, ueberschrift, ersterSatz, oben und unten in CSS-Pixeln der Aufnahme, vonBildschirme und bisBildschirme in Bildschirmen der Besucher, erreicht = Anteil, der den Anfang erreicht, mehrheit false = sieht die Mehrheit nicht, bilderGesehen, klicks null = nicht geladen), satz. Tiefe ist immer die Tiefe des unteren Fensterrands. Die Abschnitte gibt es nur am Handy, weil die Aufnahme im Handy-Format gemessen ist." },
  { feld: "seitenverlauf.seiten[].seitenkarte, versionen, aufnahmeFaellig", bedeutung: "seitenkarte = Abschnitte der Seite aus dem letzten Screenshot-Lauf (stand, seitenHoehe, fensterHoehe, kaufblock, kaufknopfOben, abschnitte), null ohne. versionen = Fassungen der Seite, jüngste zuerst: zeit, tag, fingerabdruck (Hash über Reihenfolge, Überschriften, Text, Bild-Dateinamen und Preise der Abschnitte), etag, erste (erste gelesene Fassung), aenderungen (kurze Sätze, was sich gegenüber der Fassung davor geändert hat). aufnahmeFaellig = Screenshot oder Seitenkarte fehlen, sind älter als 7 Tage oder älter als die letzte Änderung." },
  { feld: "zeitraum.seitAenderung, lage.verlauf[].aenderungen", bedeutung: "Mit seit=aenderung und Filter Zielseite zählen die Zahlen ab dem Tag nach der letzten Änderung der Seite (der Tag der Änderung zählt zur neuen Fassung erst ab dem Folgetag). aktiv false heißt: der Umschalter greift nicht, grund sagt warum. lage.verlauf[].aenderungen nennt im Steckbrief einer Seite die Änderungen an diesem Tag." },
  { feld: "seiteInfo, befunde[].seite", bedeutung: "Identität einer Seite: key (Zielseiten-Schlüssel aus Host ohne www, Pfad und view), name (sprechend aus dem letzten Pfadteil und der Ansicht), art und artLabel (Produktseite, Landingpage, Pre-Sale-Seite, Advertorial, Listicle, Startseite, Kollektion, Blog, Warenkorb, Sonstige, nach festen Regeln aus Pfad und view), host, pfad, view, url (öffenbar, ohne Tracking), bild (Handy-Screenshot oder null), sprache (aus dem Präfix des Pfads). befunde[].seite null heißt: betrifft den ganzen Shop." },
  { feld: "seiten.zeilen[]", bedeutung: "Übersicht je Zielseite, meiste Sitzungen zuerst: Sitzungen, Schritte und Quoten wie in der Lage, anteilAnzeigen (Anteil der Sitzungen mit utm_content), anzeigen (höchstens drei, anzeigenWeitere zählt den Rest), lesetiefe.bildschirme (Median der erreichten Tiefe geteilt durch die Fensterhöhe), bilder (Median der gesehenen Galerie-Bilder und ihre Anzahl), tempo (schwächstes Urteil der Web Vitals), befunde (Zahl der Befunde der Seite), belastbar (ab 30 Sitzungen). Der Filter Zielseite wirkt hier nicht." },
  { feld: "bilder.seiten[]", bedeutung: "Je Seite des Aufrufs: galerie (Galerie der Produktseite) und inhalt (große Bilder im Seiteninhalt), jeweils zuerst alle Geräte zusammen, dann je Gerät. sitzungen = Sitzungen mit Seitenaufruf, der die Anzahl der Bilder meldet. gesamt = Anzahl der Bilder n. verteilung = je k von 0 bis n die Sitzungen, die genau k Bilder sahen. median = mindestens die Hälfte sieht höchstens so viele. alleGesehen = Anteil, der alle sah. bilder[] = je Bildnummer gesehen, anteil, danachKaufknopf, bei Seitenbildern oben (CSS-Pixel) und bildschirme. Leere Listen heißen nicht gemessen." },
  { feld: "befunde[].hypothese", bedeutung: "Satz im Format „Wenn wir X ändern, dann Y, weil Z (Beleg)“, nach festen Regeln aus den Messwerten des Befunds. Nennt die Stelle der Seite und eine erwartete Richtung, nie eine Zahl als Versprechen. Bei belastbar false gilt auch die Hypothese nur als Richtung." },
  { feld: "absprung", bedeutung: "Anteil der Sitzungen mit genau einem Seitenaufruf, 0 bis 1." },
  { feld: "scrollMedian", bedeutung: "Median der größten Scrolltiefe der Einstiegsseite in Prozent 0 bis 100; Sitzungen ohne $pageleave zählen nicht." },
  { feld: "dauerMedian", bedeutung: "Median der Sitzungsdauer in Sekunden." },
  { feld: "ohneZustimmung", bedeutung: "Sitzungen, die das Banner abgelehnt haben und ohne Cookie gezählt werden. Anzahl." },
  { feld: "lage.jeTag, lage.genug", bedeutung: `Mittel der Sitzungen je importiertem Tag ab dem ersten Tag mit Sitzungen; genug ab ${SCHWELLE_SITZUNGEN_JE_TAG} am Tag, darunter sind die Zahlen Tendenz.` },
  { feld: "lage.vorher", bedeutung: "Dieselben Kennzahlen für den gleich langen Zeitraum direkt davor, null ohne importierte Tage dort." },
  { feld: "lage.ankunft", bedeutung: "Link-Klicks aus Meta gegen Sitzungen mit der Kennung der Anzeige, nur Tage mit PostHog-Import und Meta-Tageszahlen. quote = Sitzungen je Link-Klick." },
  { feld: "befunde[].verloren", bedeutung: "Sitzungen (im Checkout: Checkouts, bei Ankunft: Klicks), die an der Stelle gegenüber dem Vergleich verloren gehen. null = nicht bezifferbar." },
  { feld: "befunde[].belastbar", bedeutung: `true nur mit mindestens ${BELASTBAR_AB_SITZUNGEN} Sitzungen bzw. Messungen und, wo getestet wird, p < 0,05. false heißt: Richtung, kein Beleg.` },
  { feld: "befunde[].beleg", bedeutung: "wert und vergleich in der genannten einheit (anteil 0 bis 1, ms, sekunden, prozent, anzahl, wert), sitzungen beider Seiten, p aus dem Zwei-Anteile-Test." },
  { feld: "segmente[].zeilen[].gegenRest", bedeutung: "Quote des Schritts im Segment gegen alle übrigen Sitzungen des Ausschnitts, p zweiseitig; null unter 30 Sitzungen auf einer Seite." },
  { feld: "klicks.elemente[]", bedeutung: "sitzungen = Sitzungen mit Klick auf das Element, klicks = Klick-Ereignisse, anteil = Anteil an den Sitzungen, die die Seite aufgerufen haben, danachKaufknopf und danachKauf = Sitzungen mit dem Schritt nach dem ersten Klick." },
  { feld: "klicks.elemente[].rolle", bedeutung: "kaufknopf, link, knopf, faq, galerie, variante, menue, formular, bild oder sonst, nach festen Regeln aus Tag, Klassen und Attributen." },
  { feld: "lesetiefe.seiten[].erreicht", bedeutung: "Anteil der Sitzungen mit mindestens dieser Scrolltiefe (10, 25, 50, 75, 90, 100 Prozent), 0 bis 1." },
  { feld: "lesetiefe.seiten[].verteilung", bedeutung: "Elf Eimer in Zehnerschritten: 0 bis unter 10, …, 90 bis unter 100, genau 100. Sitzungen je Eimer." },
  { feld: "lesetiefe.zeitBis[]", bedeutung: "Sekunden vom ersten Seitenaufruf bis zum ersten Ereignis des Schritts: Median, p25, p75." },
  { feld: "tempo.zeilen[].werte", bedeutung: "75. Perzentil je Seite und Gerät: lcp, inp, fcp in Millisekunden, cls ohne Einheit. urteil nach Google: gut, mittel, schlecht. messungen = Seitenaufrufe mit Wert." },
  { feld: "checkout.schritte[]", bedeutung: "Checkouts (checkout_token), die den Schritt gemeldet haben; anteil an allen Checkouts; null = Schritt im Zeitraum nie gemeldet." },
  { feld: "checkout.zugeordnet", bedeutung: "Anteil der Checkouts, die einer Sitzung zugeordnet werden konnten, 0 bis 1." },
  { feld: "wege", bedeutung: "folgeseiten = zweite Seite der Sitzung, ausstieg = letzte Seite; anteil an den Sitzungen des Ausschnitts." },
  { feld: "messung.gemessen", bedeutung: "je Schritt die Zahl der importierten Tage, an denen er gemessen wurde." },
  { feld: "messung.ereignisse", bedeutung: "je Ereignisname Anzahl und Sitzungen im Zeitraum, über alle Sitzungen (die Filter wirken hier nicht)." },
  { feld: "filter.ergebnis", bedeutung: "Ergebnis der Sitzung: alle, gekauft (Sitzung mit zugeordnetem Kauf: order_completed über $session_id, sonst die letzte Sitzung derselben distinct_id vor dem Kauf), abbrecher (Kaufknopf geklickt oder Warenkorb oder Checkout gestartet, kein Kauf), nicht_gekauft (alle Sitzungen ohne zugeordneten Kauf, gerechnet als Gesamt minus gekauft, enthält die Abbrecher). Der Filter wirkt auf Lage, Seiten, Seitenverlauf und Seite lesen, Bilder, Befunde, Funnel, Segmente, Klicks, Lesetiefe, Tempo und Wege. Checkout und Messung bleiben ungefiltert. Käufe lassen sich nur Besuchern mit Cookie-Zustimmung zuordnen: wer ablehnt und kauft, steht bei nicht_gekauft." },
  { feld: "ergebnis", bedeutung: "wahl = gewählter Filter. sitzungen = Sitzungen des Ausschnitts (Zielseite, Anzeige, Traffic) je Gruppe, nichtGekauft = alle minus gekauft. ohneZustimmung = Sitzungen ohne Cookie-Zustimmung im Ausschnitt, Anteil 0 bis 1. tageOhneGruppen = importierte Tage, deren Tagesfakten noch keine Gruppen tragen; sie zählen mit Filter Ergebnis und im Vergleich nicht, ein neuer Import holt sie nach. hinweis = der Satz am Filter." },
  { feld: "ergebnis.vergleich", bedeutung: `Nur im Steckbrief einer Seite: Käufer gegen Nichtkäufer im Ausschnitt von Anzeige und Traffic, je Gerät. kaeufer und nichtkaeufer tragen sitzungen, mitTiefe, stufe (beispiele unter ${BEISPIELE_UNTER} Sitzungen mit Tiefe, richtung unter ${BELASTBAR_AB_SITZUNGEN}, belastbar ab ${BELASTBAR_AB_SITZUNGEN}), fehlen (Sitzungen bis ${BELASTBAR_AB_SITZUNGEN}), tiefeMedian in CSS-Pixeln, bildschirmeMedian, seiteLesen (Marken, Kurve, unter ${BEISPIELE_UNTER} die einzelnen Sitzungen mit Link zur Aufnahme), galerie und inhalt (Median der gesehenen Bilder von n). abschnitte = je Abschnitt der Anteil beider Gruppen, der den Anfang erreicht, und unterschied in Anteilspunkten. hypothese ist null, solange eine Gruppe unter ${BELASTBAR_AB_SITZUNGEN} Sitzungen hat. Ein Unterschied ist ein Zusammenhang, kein Beweis: wer kaufen will, liest auch mehr.` },
  { feld: "seitenverlauf.seiten[].geraete[].seiteLesen.einzelnSitzungen", bedeutung: `Unter ${MARKEN_AB_SITZUNGEN} Sitzungen mit Tiefe: jede Sitzung mit id, tiefe (CSS-Pixel) und aufnahme (Link zur Aufnahme in PostHog). Fehlt, wenn nicht jede Sitzung bekannt ist. Eine Aufnahme gibt es nur mit Zustimmung.` },
  { feld: "quelle", bedeutung: "je Block: Ereignisse, Zählregel, Basis, Stand des Imports (ISO), Links nach PostHog und das HogQL für den letzten Tag des Zeitraums." },
];

// ─────────────────────────────── Ansicht ───────────────────────────────

const zeileSelect = {
  tag: true,
  kennung: true,
  utmCampaign: true,
  utmSource: true,
  zielseite: true,
  zielseiteUrl: true,
  sitzungen: true,
  kaufblock: true,
  kaufbereich: true,
  kaufknopf: true,
  warenkorb: true,
  checkout: true,
  kauf: true,
  absprung: true,
  absprungBasis: true,
  scrollVerteilung: true,
  dauerVerteilung: true,
  ohneZustimmung: true,
} as const;

function pruefeZeitraum(von: string, bis: string, max: number): void {
  if (!istGueltigerTag(von) || !istGueltigerTag(bis)) throw new SeitenFunnelFehler("von und bis im Format JJJJ-MM-TT angeben");
  if (von > bis) throw new SeitenFunnelFehler("von liegt nach bis");
  if (tageZwischen(von, bis).length > max) throw new SeitenFunnelFehler(`Höchstens ${max} Tage auf einmal`);
}

const leereSchritte = (): SchrittZahlen => ({ besuch: null, kaufblock: null, kaufbereich: null, kaufknopf: null, warenkorb: null, checkout: null, kauf: null });

interface InsightTag {
  adId: string;
  tag: string;
  linkClicks: number;
}

/**
 * Ankunft: Link-Klicks der Anzeigen gegen Sitzungen mit deren Kennung, nur Tage mit Import und Meta-Tageszahlen.
 * `importTage` sind die importierten Tage ab dem ersten Tag mit Sitzungen.
 */
export function berechneAnkunft(
  zeilen: GespeicherteZeile[],
  insights: InsightTag[],
  importTage: Set<string>,
  ctx: ZuordnungsKontext,
  f: AnalyseFilter,
  ads: Map<string, { name: string; linkUrl: string | null }>,
): Omit<Ankunft, "quelle"> & { tage: string[] } {
  const metaTage = new Set(insights.map((i) => i.tag));
  const tage = [...importTage].filter((t) => metaTage.has(t)).sort();
  const gilt = new Set(tage);
  const leer = { linkKlicks: null, sitzungen: 0, quote: null, jeAnzeige: [], tage };
  if (f.traffic === "ohne" || !tage.length) return leer;
  const je = new Map<string, { kennung: string; name: string; linkKlicks: number; sitzungen: number }>();
  const nimm = (adId: string, kennung: string) => {
    let e = je.get(adId);
    if (!e) {
      e = { kennung, name: ads.get(adId)?.name ?? ctx.jeAdId.get(adId)?.name ?? adId, linkKlicks: 0, sitzungen: 0 };
      je.set(adId, e);
    }
    if (!e.kennung && kennung) e.kennung = kennung;
    return e;
  };
  const cache = new Map<string, ReturnType<typeof ordneZu>>();
  const mitSitzung = new Set<string>();
  for (const z of zeilen) {
    if (!gilt.has(z.tag) || !z.kennung) continue;
    const ck = JSON.stringify([z.kennung, z.utmCampaign]);
    const zu = cache.get(ck) ?? ordneZu(ctx, z.kennung, z.utmCampaign);
    cache.set(ck, zu);
    if (zu.art !== "anzeige") continue;
    nimm(zu.adId, z.kennung).sitzungen += z.sitzungen;
    mitSitzung.add(zu.adId);
  }
  // Kennung einer Anzeige ohne Sitzung: über die Zuordnung ihres eigenen utm_content
  const kennungDerAnzeige = (adId: string): string => ctx.jeAdId.get(adId)?.utm ?? "";
  for (const i of insights) {
    if (!gilt.has(i.tag) || i.linkClicks <= 0) continue;
    if (f.kennung) {
      const zu = ordneZu(ctx, f.kennung, "");
      if (zu.art !== "anzeige" || zu.adId !== i.adId) continue;
    }
    if (f.seite && !mitSitzung.has(i.adId) && funnelSchluessel(ads.get(i.adId)?.linkUrl ?? null) !== f.seite) continue;
    nimm(i.adId, kennungDerAnzeige(i.adId)).linkKlicks += i.linkClicks;
  }
  const jeAnzeige = [...je.values()]
    .filter((e) => e.linkKlicks > 0)
    .map((e) => ({ ...e, quote: anteil(e.sitzungen, e.linkKlicks) }))
    .sort((a, b) => b.linkKlicks - b.sitzungen - (a.linkKlicks - a.sitzungen) || a.name.localeCompare(b.name));
  if (!jeAnzeige.length) return leer;
  const linkKlicks = jeAnzeige.reduce((s, e) => s + e.linkKlicks, 0);
  const sitzungen = jeAnzeige.reduce((s, e) => s + e.sitzungen, 0);
  return { linkKlicks, sitzungen, quote: anteil(sitzungen, linkKlicks), jeAnzeige, tage };
}

function akkuAus(zeilen: GespeicherteZeile[], kk: ReadonlySet<string>): Akku {
  const a = neuerAkku();
  for (const z of zeilen) addiere(a, z, kk);
  return a;
}

/** Alles, was die Ansicht aus der Datenbank braucht, einmal geladen. Daraus rechnet `baueKontext` jeden Ausschnitt ohne weiteren Zugriff. */
interface Vorrat {
  kunde: { id: string; name: string };
  conn: SeitenFunnelDaten["conn"];
  verbindung: Verbindung | null;
  zone: string;
  von: string;
  bis: string;
  tage: string[];
  vorVon: string;
  vorBis: string;
  /** Tageszeilen des Zeitraums und des gleich langen Zeitraums davor, ungefiltert */
  imZeitraum: GespeicherteZeile[];
  davor: GespeicherteZeile[];
  importeJetzt: { tag: Date; sitzungen: number; gemessen: unknown; importiertAm: Date }[];
  vorherImportiert: boolean;
  importTage: Set<string>;
  alleFakten: Fakt[];
  /** Gesamtzeilen und Zeilen der Gruppen, so wie gespeichert; daraus entsteht der Vorrat je Ergebnis */
  nachGruppe: FaktenNachGruppe;
  /** Tageszeilen des Seiten-Funnels ohne Filter Ergebnis (Zeitraum und Zeitraum davor) */
  gesamtZeilen: GespeicherteZeile[];
  /** Tage (Zeitraum und Zeitraum davor), deren Import der Tagesfakten die Gruppen geschrieben hat */
  gruppenTage: Set<string>;
  ergebnis: Ergebnis;
  /** Nur mit Filter Ergebnis: derselbe Vorrat ohne den Filter, für die Blöcke, die ungefiltert bleiben (Ankunft, Checkout, Messung) */
  basis?: Vorrat;
  /** Fakten je Zielseite, ohne die Hilfszeilen, die für jeden Ausschnitt gelten */
  faktenJeSeite: Map<string, Fakt[]>;
  /** Ereignisse, Läufe und „gekürzt“: gelten für jeden Ausschnitt */
  faktenImmer: Fakt[];
  laeufe: Fakt[];
  faktenTage: Set<string>;
  ctx: ZuordnungsKontext;
  adsMap: Map<string, { name: string; linkUrl: string | null }>;
  insights: InsightTag[];
  screenshots: Map<string, { url: string; stand: string }>;
  seitenkarten: Map<string, Seitenkarte>;
  versionen: Map<string, SeitenVersion[]>;
  kaufknopfSeiten: Set<string>;
  kaufknopfSeitenVorher: Set<string>;
  zielUrls: Map<string, string>;
  ident: (key: string) => SeitenIdentitaet;
  funnelDaten: SeitenFunnelDaten;
}

const istImmer = (f: Fakt): boolean => f.art === "ereignis" || marker(f) === "gekuerzt";

function ordneFakten(alle: Fakt[]): { faktenJeSeite: Map<string, Fakt[]>; faktenImmer: Fakt[] } {
  const faktenJeSeite = new Map<string, Fakt[]>();
  const faktenImmer: Fakt[] = [];
  for (const f of alle) {
    if (istImmer(f)) {
      faktenImmer.push(f);
      continue;
    }
    const liste = faktenJeSeite.get(f.zielseite);
    if (liste) liste.push(f);
    else faktenJeSeite.set(f.zielseite, [f]);
  }
  return { faktenJeSeite, faktenImmer };
}

/**
 * Derselbe Vorrat für ein Ergebnis, ohne weiteren Zugriff auf die Datenbank. Mit Filter zählen nur Tage, deren Import
 * die Gruppen geschrieben hat: für die übrigen ist nicht bekannt, welche Sitzung gekauft hat.
 */
function vorratFuer(v: Vorrat, ergebnis: Ergebnis): Vorrat {
  if (ergebnis === "alle") return v;
  const tage = v.gruppenTage;
  const zeilen = zeilenFuerErgebnis(v.gesamtZeilen, v.nachGruppe.funnel, ergebnis, tage);
  const imZeitraum = zeilen.filter((z) => z.tag >= v.von);
  const alleFakten = faktenFuerErgebnis(v.nachGruppe, ergebnis, tage);
  const importeJetzt = v.importeJetzt.filter((i) => tage.has(tagAus(i.tag)));
  return {
    ...v,
    ergebnis,
    basis: v,
    imZeitraum,
    davor: zeilen.filter((z) => z.tag < v.von),
    alleFakten,
    ...ordneFakten(alleFakten),
    importeJetzt,
    importTage: new Set(importeJetzt.map((i) => tagAus(i.tag))),
    vorherImportiert: v.vorherImportiert && [...tage].some((t) => t < v.von),
    funnelDaten: { ...v.funnelDaten, zeilen: imZeitraum, importe: importeJetzt.map((i) => ({ tag: i.tag, sitzungen: i.sitzungen })) },
  };
}

async function ladeVorrat(clientId: string, abfrage: AnalyseAbfrage): Promise<Vorrat> {
  const [kunde, conn] = await Promise.all([
    prisma.client.findUnique({ where: { id: clientId }, select: { id: true, name: true } }),
    prisma.posthogConnection.findUnique({ where: { clientId }, select: { region: true, projectId: true, zeitzone: true, status: true, lastError: true, lastSyncAt: true } }),
  ]);
  if (!kunde) throw new SeitenFunnelFehler("Kunde nicht gefunden", 404);
  const zone = pruefeZeitzone(conn?.zeitzone) ?? "Europe/Berlin";
  const bis = abfrage.bis ?? heuteIn(zone);
  const von = abfrage.von ?? tagVerschieben(bis, -6);
  pruefeZeitraum(von, bis, MAX_ANSICHT_TAGE);
  const tage = tageZwischen(von, bis);
  const vorBis = tagVerschieben(von, -1);
  const vorVon = tagVerschieben(vorBis, -(tage.length - 1));

  const [kkDb, zeilenDb, importe, faktenDb, davorDb, ctx, adsDb, insightsDb, bilderDb, kartenDb, versionen] = await Promise.all([
    prisma.seitenFaktTag.findMany({ where: { clientId, art: ART_KAUFKNOPF_SEITE, tag: { gte: alsDatum(vorVon), lte: alsDatum(bis) } }, select: { tag: true, zielseite: true } }),
    prisma.seitenFunnelTag.findMany({ where: { clientId, tag: { gte: alsDatum(vorVon), lte: alsDatum(bis) } }, select: zeileSelect }),
    prisma.seitenFunnelImport.findMany({ where: { clientId, tag: { gte: alsDatum(vorVon), lte: alsDatum(bis) } }, select: { tag: true, sitzungen: true, gemessen: true, importiertAm: true }, orderBy: { tag: "asc" } }),
    prisma.seitenFaktTag.findMany({ where: { clientId, art: { not: ART_KAUFKNOPF_SEITE }, tag: { gte: alsDatum(von), lte: alsDatum(bis) } } }),
    // Zeitraum davor: nur die Funnel-Zeilen der Gruppen und die Läufe (für „vorher“ mit Filter Ergebnis)
    prisma.seitenFaktTag.findMany({ where: { clientId, tag: { gte: alsDatum(vorVon), lte: alsDatum(vorBis) }, OR: [{ art: { in: FAKT_GRUPPEN.map((g) => `${ART_FUNNEL_GRUPPE}#${g}`) } }, { art: "ereignis", schluessel: MARKER.import }] } }),
    ladeKontext(clientId),
    prisma.metaAd.findMany({ where: { clientId }, select: { adId: true, name: true, linkUrl: true } }),
    prisma.metaAdInsightDay.findMany({ where: { clientId, date: { gte: alsDatum(von), lte: alsDatum(bis) } }, select: { adId: true, date: true, linkClicks: true, updatedAt: true } }),
    prisma.boardBild.findMany({ where: { clientId, name: { startsWith: screenshotName("") } }, select: { id: true, name: true, createdAt: true }, orderBy: { createdAt: "asc" } }),
    prisma.boardBild.findMany({ where: { clientId, mime: "application/json", name: { startsWith: "seitenkarte:" } }, select: { daten: true, createdAt: true }, orderBy: { createdAt: "asc" }, take: 200 }),
    ladeVersionen(clientId),
  ]);
  const seitenkarten = new Map<string, Seitenkarte>();
  for (const k of kartenDb) {
    try {
      const karte = leseSeitenkarte(JSON.parse(Buffer.from(k.daten).toString("utf8")));
      if (karte) seitenkarten.set(karte.schluessel, karte);
    } catch {
      // eine unlesbare Seitenkarte zählt als keine
    }
  }
  const kaufknopfSeiten = new Set(kkDb.filter((r) => tagAus(r.tag) >= von).map((r) => r.zielseite));
  const kaufknopfSeitenVorher = new Set(kkDb.filter((r) => tagAus(r.tag) < von).map((r) => r.zielseite));
  const alleZeilen: GespeicherteZeile[] = zeilenDb.map((r) => ({ ...r, tag: tagAus(r.tag) }));
  const imZeitraum = alleZeilen.filter((z) => z.tag >= von);
  const importeJetzt = importe.filter((i) => tagAus(i.tag) >= von);
  const alsFakt = (r: (typeof faktenDb)[number]): Fakt => ({ ...r, tag: tagAus(r.tag), extra: objekt(r.extra) });
  const nachGruppe = trenneFakten(faktenDb.map(alsFakt));
  const davorNachGruppe = trenneFakten(davorDb.map(alsFakt));
  for (const g of FAKT_GRUPPEN) nachGruppe.funnel[g].push(...davorNachGruppe.funnel[g]);
  const alleFakten: Fakt[] = nachGruppe.gesamt;
  const laeufe = alleFakten.filter((f) => f.art === "ereignis" && f.schluessel === MARKER.import);
  const gruppenTage = new Set([...laeufe, ...davorNachGruppe.gesamt].filter((f) => f.schluessel === MARKER.import && f.extra.gruppen === true).map((f) => f.tag));
  const { faktenJeSeite, faktenImmer } = ordneFakten(alleFakten);
  const zielUrls = new Map<string, string>();
  for (const z of imZeitraum) if (z.zielseite && z.zielseiteUrl && !zielUrls.has(z.zielseite)) zielUrls.set(z.zielseite, z.zielseiteUrl);
  const screenshots = new Map<string, { url: string; stand: string }>();
  for (const b of bilderDb) {
    const schluessel = (b.name ?? "").slice(screenshotName("").length);
    if (schluessel) screenshots.set(schluessel, { url: bildUrlFuer(clientId, b.id), stand: b.createdAt.toISOString() });
  }
  return {
    kunde,
    conn,
    verbindung: conn ? { host: POSTHOG_HOST[conn.region === "us" ? "us" : "eu"], projekt: conn.projectId } : null,
    zone,
    von,
    bis,
    tage,
    vorVon,
    vorBis,
    imZeitraum,
    davor: alleZeilen.filter((z) => z.tag < von),
    importeJetzt,
    vorherImportiert: importe.some((i) => tagAus(i.tag) < von),
    importTage: new Set(importeJetzt.map((i) => tagAus(i.tag))),
    alleFakten,
    nachGruppe,
    gesamtZeilen: alleZeilen,
    gruppenTage,
    ergebnis: "alle",
    faktenJeSeite,
    faktenImmer,
    laeufe,
    faktenTage: new Set(laeufe.map((f) => f.tag)),
    ctx,
    adsMap: new Map(adsDb.map((a) => [a.adId, { name: a.name, linkUrl: a.linkUrl }])),
    // Meta-Tageszahlen zählen nur, wenn sie nach dem Ende ihres Tages gelesen wurden (plus eine Stunde Nachlauf):
    // ein Stand von mittags kennt die Klicks des Nachmittags nicht und ergäbe Quoten weit über 1.
    insights: insightsDb.filter((i) => i.updatedAt.getTime() >= mitternachtUtc(tagVerschieben(tagAus(i.date), 1), zone) + 3_600_000).map((i) => ({ adId: i.adId, tag: tagAus(i.date), linkClicks: i.linkClicks })),
    screenshots,
    seitenkarten,
    versionen,
    kaufknopfSeiten,
    kaufknopfSeitenVorher,
    zielUrls,
    ident: identitaeten(zielUrls, screenshots),
    funnelDaten: { conn, zeilen: imZeitraum, importe: importeJetzt.map((i) => ({ tag: i.tag, sitzungen: i.sitzungen })), ctx, kaufknopfSeiten },
  };
}

/** Die Blöcke eines Ausschnitts und seine Befunde */
interface Kontext {
  filter: AnalyseFilter;
  umfeld: Umfeld;
  zeilen: GespeicherteZeile[];
  funnel: SeitenFunnelAnsicht;
  lage: Lage;
  seitenverlaufAlle: { seiten: SeitenverlaufSeite[]; mitPosition: number };
  seitenverlauf: SeitenverlaufBlock;
  bilder: BilderBlock;
  funnelBlock: SeitenAnalyseAnsicht["funnel"];
  segmente: SegmentBlock[];
  klicks: KlickBlock;
  lesetiefe: LesetiefeBlock;
  tempo: TempoBlock;
  checkout: CheckoutBlock;
  wege: WegeBlock;
  messung: MessungBlock;
  /** alle Befunde des Ausschnitts, ohne Obergrenze */
  befunde: Befund[];
}

/** Bilder im Seiteninhalt den Abschnitten der Seitenkarte zuordnen (nach ihrer Oberkante), je Gerät */
export function ergaenzeBilderJeAbschnitt(seiten: SeitenverlaufSeite[], bilder: BilderBlock): void {
  const jeSeite = new Map(bilder.seiten.map((s) => [s.seite, s]));
  for (const s of seiten) {
    const b = jeSeite.get(s.seite);
    if (!b || !s.seitenkarte) continue;
    for (const g of s.geraete) {
      const l = g.seiteLesen;
      const inhalt = b.inhalt.find((x) => x.geraet === g.geraet);
      if (!l || !l.abschnitte.length || !inhalt) continue;
      l.abschnitte = abschnitteMitReichweite({ abschnitte: s.seitenkarte.abschnitte, kurve: l.kurve, massstab: l.massstab, fensterHoehe: g.fensterHoehe, bilder: inhalt.bilder.map((x) => ({ bild: x.bild, oben: x.oben, anteil: x.anteil })) });
    }
  }
}

/** Fensterhöhe je Seite und Gerät aus dem Seitenverlauf; fehlt die Seite, der Median des Geräts über alle Seiten */
function fensterHoehen(seiten: SeitenverlaufSeite[]): (seite: string, geraet: string | null) => number | null {
  const jeSeite = new Map<string, Map<string, number>>();
  const jeGeraet = new Map<string, Map<number, number>>();
  for (const s of seiten) {
    for (const g of s.geraete) {
      if (!g.fensterHoehe) continue;
      const m = jeSeite.get(s.seite) ?? new Map<string, number>();
      m.set(g.geraet, g.fensterHoehe);
      jeSeite.set(s.seite, m);
      const v = jeGeraet.get(g.geraet) ?? new Map<number, number>();
      v.set(g.fensterHoehe, (v.get(g.fensterHoehe) ?? 0) + Math.max(1, g.sitzungen));
      jeGeraet.set(g.geraet, v);
    }
  }
  return (seite, geraet) => {
    if (!geraet) return null;
    const eigen = jeSeite.get(seite)?.get(geraet);
    if (eigen) return eigen;
    const alle = jeGeraet.get(geraet);
    return alle ? ganz(median(alle)) : null;
  };
}

function baueKontext(v: Vorrat, filter: AnalyseFilter): Kontext {
  const { von, bis, zone } = v;
  const passt = (z: { zielseite: string; kennung: string }) => passtZumFilter(filter, z);
  const zeilen = v.imZeitraum.filter(passt);
  const vorher = v.davor.filter(passt);
  // Hilfszeilen ohne Zielseite und Kennung (Ereignisse, Läufe, gekürzt) gelten für jeden Ausschnitt
  const fakten = filter.seite ? [...v.faktenImmer, ...(v.faktenJeSeite.get(filter.seite) ?? []).filter(passt)] : v.alleFakten.filter((f) => istImmer(f) || passt(f));
  const funnel = baueSeitenFunnel(v.funnelDaten, von, bis, { filter: passt });
  const lageAkku = akkuAus(zeilen, v.kaufknopfSeiten);
  const lageKennzahlen = kennzahlen(lageAkku);
  // Ankunft, Checkout und Messung bleiben ohne den Filter Ergebnis: Link-Klicks, Checkouts und Import kennen keine Gruppe
  const b = v.basis ?? null;
  const zeilenOhne = b ? b.imZeitraum.filter(passt) : zeilen;
  const funnelOhne = b ? baueSeitenFunnel(b.funnelDaten, von, bis, { filter: passt }) : funnel;
  const kennzahlenOhne = b ? kennzahlen(akkuAus(zeilenOhne, b.kaufknopfSeiten)) : lageKennzahlen;
  const m = b ?? v;
  const ohneErgebnis = b ? ` Der Filter Ergebnis (${ERGEBNIS_LABEL[ergebnisVon(filter)]}) wirkt auf diesen Block nicht.` : "";
  const umfeld: Umfeld = {
    verbindung: v.verbindung,
    zone,
    von,
    bis,
    filter,
    sitzungen: lageKennzahlen.sitzungen,
    standFunnel: juengster(v.importeJetzt.map((i) => i.importiertAm)),
    standFakten: juengster(v.laeufe.map((f) => f.createdAt)),
    zielUrls: v.zielUrls,
    kaufknopfSeiten: v.kaufknopfSeiten,
    ident: v.ident,
    seitenkarten: v.seitenkarten,
    versionen: v.versionen,
  };
  const umfeldOhne: Umfeld = b ? { ...umfeld, filter: { ...filter, ergebnis: "alle" }, sitzungen: kennzahlenOhne.sitzungen } : umfeld;
  const mitSatz = <T extends { quelle: Quelle }>(block: T): T => (b ? { ...block, quelle: { ...block.quelle, regel: `${block.quelle.regel}${ohneErgebnis}` } } : block);
  // Änderungen der Seite je Tag (nur im Steckbrief einer Seite)
  const aenderungenAm = new Map<string, string[]>();
  if (filter.seite) for (const x of v.versionen.get(filter.seite) ?? []) if (!x.erste) aenderungenAm.set(x.tag, [...(aenderungenAm.get(x.tag) ?? []), ...x.aenderungen]);
  const mitAenderung = (p: TagesPunkt): TagesPunkt => (aenderungenAm.has(p.tag) ? { ...p, aenderungen: aenderungenAm.get(p.tag) } : p);

  // Lage
  const jeTag = new Map<string, GespeicherteZeile[]>();
  for (const z of zeilen) jeTag.set(z.tag, [...(jeTag.get(z.tag) ?? []), z]);
  const gemessenAm = new Map(v.importeJetzt.map((i) => [tagAus(i.tag), objekt(i.gemessen)]));
  const verlauf: TagesPunkt[] = v.tage.map((tag) => {
    if (!v.importTage.has(tag)) return mitAenderung({ tag, sitzungen: 0, schritte: leereSchritte(), importiert: false });
    const a = neuerAkku(gemessenAm.get(tag) as Partial<Record<MessSchritt, boolean>>);
    for (const z of jeTag.get(tag) ?? []) addiere(a, z, v.kaufknopfSeiten);
    const kz = kennzahlen(a);
    return mitAenderung({ tag, sitzungen: kz.sitzungen, schritte: kz.schritte, importiert: true });
  });
  const ankunftRoh = berechneAnkunft(
    zeilenOhne,
    v.insights,
    // wie im Seiten-Funnel: Tage vor dem ersten Tag mit Sitzungen zählen nicht (PostHog war noch nicht eingebaut)
    // Der laufende Tag zählt nicht: Meta liefert seine Link-Klicks erst mit dem nächsten Import vollständig,
    // PostHog die Sitzungen sofort. Der Vergleich ergäbe Quoten weit über 1.
    new Set(funnelOhne.tage.map((t) => t.tag).filter((t) => t < heuteIn(zone))),
    v.ctx,
    filter,
    v.adsMap,
  );
  const { tage: ankunftTage, ...ankunftWerte } = ankunftRoh;
  const ankunft: Ankunft = {
    ...ankunftWerte,
    quelle: quelle(umfeldOhne, {
      system: "zovany",
      ereignisse: ["MetaAdInsightDay.linkClicks", "SeitenFunnelTag.sitzungen"],
      regel: `${ohneErgebnis.trim()}${ohneErgebnis ? " " : ""}Link-Klicks der Anzeigen aus den Meta-Tageszahlen gegen die Sitzungen, deren Kennung (utm_content) auf dieselbe Anzeige zeigt. Gezählt werden nur abgeschlossene Tage (der laufende Tag nie), deren Meta-Zahlen nach Tagesende gelesen wurden und für die ein PostHog-Import (ab dem ersten Tag mit Sitzungen) und Meta-Tageszahlen vorliegen (${ankunftTage.length ? ankunftTage.join(", ") : "im Zeitraum keiner"}). Quote = Sitzungen geteilt durch Link-Klicks; über 1 ist möglich. Bei Filter Zielseite zählen die Anzeigen, die Sitzungen auf die Seite brachten oder deren Ziel-URL auf sie zeigt.`,
      sitzungen: ankunftWerte.sitzungen,
      anzahl: ankunftWerte.linkKlicks,
      stand: umfeld.standFunnel,
      links: [],
    }),
  };
  const tageMitDaten = funnel.tage.length;
  const lage: Lage = {
    kennzahlen: lageKennzahlen,
    jeTag: tageMitDaten > 0 ? lageKennzahlen.sitzungen / tageMitDaten : null,
    genug: tageMitDaten > 0 && lageKennzahlen.sitzungen / tageMitDaten >= SCHWELLE_SITZUNGEN_JE_TAG,
    vorher: v.vorherImportiert ? kennzahlen(akkuAus(vorher, v.kaufknopfSeitenVorher)) : null,
    verlauf,
    ankunft,
    quelle: quelle(umfeld, {
      ereignisse: ["sessions", "$pageview", ...Object.values(SCHRITT_EREIGNIS), "$pageleave"],
      regel: `Zählweise des Seiten-Funnels: Besuch ist eine Sitzung mit Seitenaufruf, ein Schritt zählt, wenn sein Ereignis in derselben Sitzung nach dem ersten Seitenaufruf liegt; Kauf über $session_id am order_completed, sonst die letzte Sitzung derselben distinct_id vor dem Kauf. Kaufblock gesehen ist buy_block_viewed (der Block um Preis, Varianten, Angebot und Knopf ist sichtbar), Kaufknopf im Bild ist buy_zone_viewed (der Knopf ist zur Hälfte im Bild), Kaufknopf geklickt ist buy_button_clicked. ${QUOTEN_REGEL} Im Ausschnitt begannen ${lageKennzahlen.besucheMitKaufknopf ?? 0} von ${lageKennzahlen.sitzungen} Sitzungen auf einer Seite mit Kaufknopf. „vorher“ ist ${v.vorVon} bis ${v.vorBis}.`,
      stand: umfeld.standFunnel,
      hogql: abfrageSitzungen(bis, zone, null),
    }),
  };

  // Blöcke
  const seitenverlaufAlle = seitenverlaufSeiten(fakten, umfeld, v.screenshots);
  const seitenverlauf = baueSeitenverlauf(fakten, umfeld, v.screenshots, seitenverlaufAlle);
  const bilder = baueBilder(fakten, umfeld, fensterHoehen(seitenverlaufAlle.seiten));
  ergaenzeBilderJeAbschnitt(seitenverlaufAlle.seiten, bilder);
  const segmente = baueSegmente(fakten, umfeld);
  const klicks = baueKlicks(fakten, umfeld);
  const lesetiefe = baueLesetiefe(zeilen, fakten, umfeld);
  const tempo = baueTempo(fakten, umfeld);
  const checkout = mitSatz(baueCheckout(fakten, umfeldOhne));
  const wege = baueWege(fakten, umfeld);

  // Messung
  const gemessenTage = Object.fromEntries(MESS_SCHRITTE.map((s) => [s, m.importeJetzt.filter((i) => objekt(i.gemessen)[s] === true).length])) as MessungBlock["gemessen"];
  const ereignisSumme = new Map<string, { ereignisse: number; sitzungen: number }>();
  for (const f of v.faktenImmer) {
    if (f.art !== "ereignis" || marker(f)) continue;
    const e = ereignisSumme.get(f.schluessel) ?? { ereignisse: 0, sitzungen: 0 };
    e.ereignisse += f.ereignisse;
    e.sitzungen += f.sitzungen;
    ereignisSumme.set(f.schluessel, e);
  }
  const messung: MessungBlock = mitSatz({
    verbindung: verbindungAnsicht(v.conn),
    tageImportiert: m.importTage.size,
    tageGesamt: m.tage.length,
    fehlendeTage: m.tage.filter((t) => !m.importTage.has(t)),
    fehlendeFaktenTage: m.tage.filter((t) => m.importTage.has(t) && !m.faktenTage.has(t)),
    ohneZustimmung: { sitzungen: kennzahlenOhne.ohneZustimmung, anteil: anteil(kennzahlenOhne.ohneZustimmung, kennzahlenOhne.sitzungen) },
    gemessen: gemessenTage,
    unzugeordnet: { sitzungen: funnelOhne.unzugeordnet?.sitzungen ?? 0, kennungen: (funnelOhne.unzugeordnet?.kinder ?? []).map((k) => k.kennung ?? k.name).filter((k): k is string => !!k) },
    ausgeschlossen: v.laeufe.reduce((s, f) => s + (zahl(f.extra.ausgeschlossen) ?? 0), 0),
    ereignisse: [...ereignisSumme.entries()].map(([name, e]) => ({ name, ...e })).sort((a, b) => b.ereignisse - a.ereignisse || a.name.localeCompare(b.name)),
    quelle: quelle(umfeldOhne, {
      ereignisse: ["events", "sessions"],
      regel:
        "Importierte Tage sind Tage mit Lauf des Seiten-Funnels; Tage ohne Tagesfakten stehen getrennt. Ohne Zustimmung zählt Sitzungen mit $cookieless_mode. Ausgeschlossen sind Sitzungen mit Test-Einstieg. Die Ereignisse je Name zählen über alle Sitzungen, die Filter wirken dort nicht; eine Sitzung über Mitternacht zählt dort an beiden Tagen.",
      hogql: abfrageEreignisse(bis, zone),
    }),
  });

  const funnelBlock: SeitenAnalyseAnsicht["funnel"] = {
    zielseiten: funnel.zielseiten,
    baum: funnel.baum,
    ohneAnzeige: funnel.ohneAnzeige,
    unzugeordnet: funnel.unzugeordnet ?? null,
    signale: funnel.signale,
    quelle: quelle(umfeld, {
      ereignisse: ["sessions", "$pageview", ...Object.values(SCHRITT_EREIGNIS)],
      regel: `Seiten-Funnel je Zielseite und Kampagne, Ad Set, Anzeige: Kennung (utm_content) auf die Meta-Anzeige aufgelöst, sonst Kampagne über utm_campaign. ${QUOTEN_REGEL} Zielseiten ohne Kaufknopf haben keine Quote. Signale: Zwei-Anteile-Test, p < 0,05, beide Seiten mindestens ${SIGNAL_MIN_SITZUNGEN} Sitzungen, nur Anzeigen-Traffic.`,
      stand: umfeld.standFunnel,
      hogql: abfrageSitzungen(bis, zone, null),
    }),
  };
  const kaufknopfJeSeite = new Map<string, { wert: number; basis: number }>();
  for (const z of funnel.zielseiten) {
    const q = z.quoten.kaufknopf;
    const basis = z.besucheMitKaufknopf ?? 0;
    if (q !== null && basis > 0) kaufknopfJeSeite.set(z.key, { wert: Math.round(q * basis), basis });
  }
  const befunde = berechneBefunde({
    lage,
    abbruchSchritte: schritteMitKaufknopf(lageAkku),
    abbruch: groessterAbbruchAkku(lageAkku),
    funnel: funnelBlock,
    segmente,
    segmentAkkus: new Map(SEGMENT_ARTEN.map((art) => [art, segmentAkkus(fakten, art, v.kaufknopfSeiten)])),
    klicks,
    lesetiefe,
    tempo,
    checkout,
    messung,
    kaufbereichJeSeite: new Map<string, number | null>(funnel.zielseiten.map((z) => [z.key, z.quoten.kaufbereich])),
    links: standardLinks(umfeld),
    seite: filter.seite ? v.ident(filter.seite) : null,
    ident: v.ident,
    seitenverlauf: seitenverlaufAlle.seiten,
    bilder,
    kaufknopfJeSeite,
    ohneShopRegeln: !!filter.seite,
    grenze: Number.POSITIVE_INFINITY,
    ...(b ? { sitzungenOhneErgebnis: kennzahlenOhne.sitzungen } : {}),
  });
  return { filter, umfeld, zeilen, funnel, lage, seitenverlaufAlle, seitenverlauf, bilder, funnelBlock, segmente, klicks, lesetiefe, tempo, checkout, wege, messung, befunde };
}

// ─────────────────────────────── Ergebnis und Vergleich ───────────────────────────────

const bildschirmWort = (b: number): string => `${dezimal(b)} ${Math.abs(b - 1) < 0.05 ? "Bildschirm" : "Bildschirme"}`;

function vergleichBilder(a: BilderAuswertung | undefined): VergleichBilder | null {
  if (!a || a.gesamt === null || a.sitzungen <= 0) return null;
  const stufe = gruppenStufe(a.sitzungen);
  const einzeln: number[] = [];
  if (stufe === "beispiele") for (const v of a.verteilung) for (let i = 0; i < v.sitzungen; i++) einzeln.push(v.gesehen);
  return { sitzungen: a.sitzungen, gesamt: a.gesamt, median: stufe === "beispiele" ? null : a.median, einzeln, stufe };
}

/** Eine Gruppe an einem Gerät: aus dem Seitenverlauf und den Bildern des Ausschnitts dieser Gruppe */
export function vergleichSeite(gruppe: VergleichGruppeId, g: SeitenverlaufGeraet | undefined, bilder: BilderSeite | undefined): VergleichSeite {
  const mitTiefe = g?.mitTiefe ?? 0;
  const stufe = gruppenStufe(mitTiefe);
  const zeigt = stufe === "richtung" || stufe === "belastbar";
  // die Tiefe, die mindestens die Hälfte erreicht (die 50-Prozent-Marke), damit Satz und Linie dieselbe Zahl nennen
  const halb = g?.seiteLesen?.marken.find((x) => Math.abs(x.anteil - 0.5) < 1e-9)?.tiefe ?? g?.tiefeMedian ?? null;
  const tiefe = zeigt ? halb : null;
  const fenster = g?.fensterHoehe ?? null;
  return {
    gruppe,
    sitzungen: g?.sitzungen ?? 0,
    mitTiefe,
    stufe,
    fehlen: Math.max(0, BELASTBAR_AB_SITZUNGEN - mitTiefe),
    tiefeMedian: tiefe,
    bildschirmeMedian: tiefe !== null && fenster ? Math.round((Math.max(tiefe, fenster) / fenster) * 10) / 10 : null,
    seiteLesen: g?.seiteLesen ?? null,
    galerie: vergleichBilder(bilder?.galerie.find((x) => x.geraet === g?.geraet)),
    inhalt: vergleichBilder(bilder?.inhalt.find((x) => x.geraet === g?.geraet)),
  };
}

function lesenTeil(s: VergleichSeite, wer: string): string | null {
  if (s.stufe === "leer" || s.stufe === "beispiele") return null;
  const halb = s.seiteLesen?.marken.find((m) => Math.abs(m.anteil - 0.5) < 1e-9);
  const b = s.bildschirmeMedian;
  if (halb?.abschnitt) return `${wer} bis „${halb.abschnitt.name}“${b !== null ? ` (${bildschirmWort(b)})` : ""}`;
  return b !== null ? `${wer} ${bildschirmWort(b)} tief` : null;
}

/** Der Satz über dem Vergleich, nur aus den Daten */
export function vergleichSatz(k: VergleichSeite, n: VergleichSeite): string {
  const teile: string[] = [];
  const a = lesenTeil(k, "Käufer");
  const b = lesenTeil(n, "Nichtkäufer");
  if (a && b) {
    const mitAbschnitt = a.includes("„") || b.includes("„");
    teile.push(mitAbschnitt ? `Käufer lesen im Median ${a.replace(/^Käufer /, "")}, ${b}.` : `Käufer kommen im Median ${a.replace(/^Käufer /, "")}, ${b}.`);
  } else {
    if (k.stufe === "beispiele" || k.stufe === "leer") teile.push(k.mitTiefe > 0 ? beispieleSatz(k.mitTiefe, "Käufer") : k.sitzungen > 0 ? `${k.sitzungen === 1 ? "1 Käufer-Sitzung" : `${k.sitzungen} Käufer-Sitzungen`}, bei keiner ist die Tiefe gemessen.` : "Im Ausschnitt gibt es keine Sitzung mit zugeordnetem Kauf.");
    else if (a) teile.push(`${a.replace(/^Käufer /, "Käufer lesen im Median ")}.`);
    if (n.stufe === "beispiele" || n.stufe === "leer") teile.push(n.mitTiefe > 0 ? beispieleSatz(n.mitTiefe, "Nichtkäufer") : "Für Nichtkäufer ist im Ausschnitt keine Tiefe gemessen.");
    else if (b) teile.push(`${b.replace(/^Nichtkäufer /, "Nichtkäufer lesen im Median ")}.`);
  }
  return teile.join(" ");
}

/** „Käufer sehen im Median 5 von 7 Bildern der Galerie, Nichtkäufer 1 von 7.“ */
export function vergleichBilderSatz(k: VergleichBilder | null, n: VergleichBilder | null, was: "galerie" | "seite"): string | null {
  const wo = was === "galerie" ? "Bildern der Galerie" : "Bildern im Seiteninhalt";
  const wert = (x: VergleichBilder | null): string | null => (x && x.gesamt !== null && x.median !== null && (x.stufe === "richtung" || x.stufe === "belastbar") ? `${x.median} von ${x.gesamt}` : null);
  // wenige Sitzungen: jede einzeln genannt, ohne Median
  const liste = (n: number[]): string => (n.length > 1 ? `${n.slice(0, -1).join(", ")} und ${n[n.length - 1]}` : String(n[0] ?? ""));
  const beispiele = (x: VergleichBilder | null, wer: string): string | null =>
    x && x.gesamt !== null && x.stufe === "beispiele" && x.einzeln.length ? `${x.sitzungen === 1 ? `Die eine ${wer}-Sitzung sah` : `Die ${x.sitzungen} ${wer}-Sitzungen sahen`} ${liste(x.einzeln)} von ${x.gesamt} ${wo}.` : null;
  const a = wert(k);
  const b = wert(n);
  if (a && b) return `Käufer sehen im Median ${a} ${wo}, Nichtkäufer ${b}.`;
  const teile = [a ? `Käufer sehen im Median ${a} ${wo}.` : beispiele(k, VERGLEICH_LABEL.gekauft), b ? `Nichtkäufer sehen im Median ${b} ${wo}.` : beispiele(n, VERGLEICH_LABEL.nicht_gekauft)].filter((x): x is string => !!x);
  return teile.length ? teile.join(" ") : null;
}

/** Vergleich an einem Gerät. Eine Hypothese entsteht nur, wenn beide Gruppen belastbar sind. */
export function vergleichGeraet(geraet: string, k: VergleichSeite, n: VergleichSeite, basis: { fensterHoehe: number | null; seitenHoehe: number | null }, seite: SeitenIdentitaet): VergleichGeraet {
  const zeigtK = k.stufe === "richtung" || k.stufe === "belastbar";
  const zeigtN = n.stufe === "richtung" || n.stufe === "belastbar";
  const vonK = new Map((k.seiteLesen?.abschnitte ?? []).map((a) => [a.nr, a]));
  const vonN = new Map((n.seiteLesen?.abschnitte ?? []).map((a) => [a.nr, a]));
  const vorlage = (n.seiteLesen?.abschnitte.length ? n.seiteLesen.abschnitte : k.seiteLesen?.abschnitte) ?? [];
  const abschnitte: VergleichAbschnitt[] = vorlage.map((a) => {
    const kaeufer = zeigtK ? (vonK.get(a.nr)?.erreicht ?? null) : null;
    const nichtkaeufer = zeigtN ? (vonN.get(a.nr)?.erreicht ?? null) : null;
    return { nr: a.nr, name: a.name, art: a.art, kaeufer, nichtkaeufer, unterschied: kaeufer !== null && nichtkaeufer !== null ? kaeufer - nichtkaeufer : null };
  });
  const belastbar = k.stufe === "belastbar" && n.stufe === "belastbar";
  const vermerke: string[] = [];
  for (const [s, wer] of [[k, VERGLEICH_LABEL.gekauft], [n, VERGLEICH_LABEL.nicht_gekauft]] as const) {
    if (s.stufe === "beispiele") vermerke.push(beispieleSatz(s.mitTiefe, wer));
    else if (s.stufe === "richtung") vermerke.push(`Nur Richtung: ${s.mitTiefe} ${wer}-Sitzungen mit gemessener Tiefe, es fehlen ${s.fehlen} bis ${BELASTBAR_AB_SITZUNGEN}.`);
    else if (s.stufe === "leer") vermerke.push(s.sitzungen > 0 ? `${wer}: ${s.sitzungen === 1 ? "1 Sitzung" : `${s.sitzungen} Sitzungen`}, bei keiner ist die Tiefe gemessen.` : `${wer}: keine Sitzung im Ausschnitt.`);
  }
  if (!belastbar) vermerke.push(`Aus diesem Vergleich entsteht kein Befund und keine Hypothese, solange eine Gruppe unter ${BELASTBAR_AB_SITZUNGEN} Sitzungen mit gemessener Tiefe hat${k.fehlen > 0 ? `. Bei den Käufern fehlen ${k.fehlen}` : ""}${n.fehlen > 0 ? `${k.fehlen > 0 ? ", bei den Nichtkäufern" : ". Bei den Nichtkäufern fehlen"} ${n.fehlen}` : ""}.`);
  let hypothese: string | null = null;
  if (belastbar) {
    const kandidat = abschnitte
      .filter((a) => a.unterschied !== null && a.unterschied >= 0.1 && a.art !== "kopf" && a.art !== "fuss" && (a.nichtkaeufer ?? 1) < 0.5)
      .sort((x, y) => (y.unterschied ?? 0) - (x.unterschied ?? 0) || x.nr - y.nr)[0];
    if (kandidat) hypothese = `Wenn wir „${kandidat.name}“ auf ${seite.name} weiter nach oben holen, dann sehen ihn mehr Besucher vor der Kaufentscheidung, weil ${prozent(kandidat.kaeufer as number)} der Käufer (${k.mitTiefe} Sitzungen) seinen Anfang erreichen und ${prozent(kandidat.nichtkaeufer as number)} der Nichtkäufer (${n.mitTiefe} Sitzungen). Das ist ein Zusammenhang, kein Beweis: wer kaufen will, liest auch mehr.`;
    else if (k.bildschirmeMedian !== null && n.bildschirmeMedian !== null) hypothese = `Käufer und Nichtkäufer unterscheiden sich an keinem Abschnitt um mindestens 10 Punkte (Käufer ${bildschirmWort(k.bildschirmeMedian)}, Nichtkäufer ${bildschirmWort(n.bildschirmeMedian)} im Median). Die Lesetiefe trennt die Gruppen auf dieser Seite nicht, der Unterschied liegt woanders (Anzeige, Angebot, Preis).`;
  }
  const galerie = vergleichBilderSatz(k.galerie, n.galerie, "galerie");
  const inhalt = vergleichBilderSatz(k.inhalt, n.inhalt, "seite");
  return { geraet, fensterHoehe: basis.fensterHoehe, seitenHoehe: basis.seitenHoehe, kaeufer: k, nichtkaeufer: n, abschnitte, satz: vergleichSatz(k, n), bilderSatz: [galerie, inhalt].filter(Boolean).join(" ") || null, vermerke, belastbar, hypothese };
}

/** Seitenverlauf und Bilder einer Seite für ein Ergebnis, im Ausschnitt von Anzeige und Traffic */
function gruppeDerSeite(gesamt: Vorrat, filter: AnalyseFilter, ergebnis: Ergebnis, umfeld: Umfeld): { verlauf: SeitenverlaufSeite | undefined; bilder: BilderSeite | undefined } {
  const v = vorratFuer(gesamt, ergebnis);
  const f: AnalyseFilter = { ...filter, ergebnis };
  const fakten = [...v.faktenImmer, ...(v.faktenJeSeite.get(filter.seite as string) ?? []).filter((z) => passtZumFilter(f, z))];
  const u: Umfeld = { ...umfeld, filter: f };
  const verlauf = seitenverlaufSeiten(fakten, u, v.screenshots);
  const bilder = baueBilder(fakten, u, fensterHoehen(verlauf.seiten));
  ergaenzeBilderJeAbschnitt(verlauf.seiten, bilder);
  return { verlauf: verlauf.seiten.find((s) => s.seite === filter.seite), bilder: bilder.seiten.find((s) => s.seite === filter.seite) };
}

function baueVergleich(gesamt: Vorrat, filter: AnalyseFilter, umfeld: Umfeld): ErgebnisVergleich | null {
  if (!filter.seite) return null;
  const alle = gruppeDerSeite(gesamt, filter, "alle", umfeld);
  const k = gruppeDerSeite(gesamt, filter, "gekauft", umfeld);
  const n = gruppeDerSeite(gesamt, filter, "nicht_gekauft", umfeld);
  const namen = new Set([...(alle.verlauf?.geraete ?? []), ...(k.verlauf?.geraete ?? []), ...(n.verlauf?.geraete ?? [])].map((g) => g.geraet));
  const geraete = [...namen]
    .map((geraet) => {
      const gk = k.verlauf?.geraete.find((g) => g.geraet === geraet);
      const gn = n.verlauf?.geraete.find((g) => g.geraet === geraet);
      const ga = alle.verlauf?.geraete.find((g) => g.geraet === geraet);
      return vergleichGeraet(geraet, vergleichSeite("gekauft", gk, k.bilder), vergleichSeite("nicht_gekauft", gn, n.bilder), { fensterHoehe: ga?.fensterHoehe ?? gn?.fensterHoehe ?? gk?.fensterHoehe ?? null, seitenHoehe: ga?.seitenHoehe ?? gn?.seitenHoehe ?? gk?.seitenHoehe ?? null }, gesamt.ident(filter.seite as string));
    })
    .sort((a, b) => b.kaeufer.sitzungen + b.nichtkaeufer.sitzungen - (a.kaeufer.sitzungen + a.nichtkaeufer.sitzungen) || a.geraet.localeCompare(b.geraet));
  return { seite: gesamt.ident(filter.seite), geraete };
}

/** Block `ergebnis`: Sitzungen je Gruppe im Ausschnitt, der Satz zur Zuordnung und im Steckbrief der Vergleich */
function baueErgebnis(gesamt: Vorrat, filter: AnalyseFilter, umfeld: Umfeld): ErgebnisBlock {
  const ohne: AnalyseFilter = { ...filter, ergebnis: "alle" };
  const passt = (z: { zielseite: string; kennung: string }) => passtZumFilter(ohne, z);
  const summe = (zeilen: GespeicherteZeile[]): number => zeilen.filter((z) => z.tag >= gesamt.von && passt(z)).reduce((n, z) => n + z.sitzungen, 0);
  const basis = gesamt.gesamtZeilen.filter((z) => z.tag >= gesamt.von && passt(z));
  const mitGruppen = basis.filter((z) => gesamt.gruppenTage.has(z.tag));
  const alle = mitGruppen.reduce((n, z) => n + z.sitzungen, 0);
  const gekauft = Math.min(alle, summe(gesamt.nachGruppe.funnel.gekauft.filter((z) => gesamt.gruppenTage.has(z.tag))));
  const abbrecher = Math.min(alle - gekauft, summe(gesamt.nachGruppe.funnel.abbrecher.filter((z) => gesamt.gruppenTage.has(z.tag))));
  const sitzungen = basis.reduce((n, z) => n + z.sitzungen, 0);
  const ohneZustimmung = basis.reduce((n, z) => n + z.ohneZustimmung, 0);
  const tageOhneGruppen = gesamt.tage.filter((t) => gesamt.faktenTage.has(t) && !gesamt.gruppenTage.has(t));
  const u: Umfeld = { ...umfeld, filter: ohne };
  return {
    wahl: ergebnisVon(filter),
    sitzungen: { alle, gekauft, abbrecher, nichtGekauft: alle - gekauft },
    ohneZustimmung: { sitzungen: ohneZustimmung, anteil: anteil(ohneZustimmung, sitzungen) },
    tageOhneGruppen,
    hinweis: ergebnisHinweis(anteil(ohneZustimmung, sitzungen)),
    vergleich: baueVergleich(gesamt, filter, u),
    quelle: quelle(u, {
      ereignisse: ["sessions", "$pageview", SCHRITT_EREIGNIS.kaufknopf, SCHRITT_EREIGNIS.warenkorb, SCHRITT_EREIGNIS.checkout, SCHRITT_EREIGNIS.kauf, "$pageleave"],
      regel: `Ergebnis der Sitzung: gekauft ist eine Sitzung mit zugeordnetem Kauf (order_completed über $session_id, sonst die letzte Sitzung derselben distinct_id vor dem Kauf, gelesen bis zum Ende des Folgetags). Abbrecher haben den Kaufknopf geklickt, etwas in den Warenkorb gelegt oder den Checkout gestartet und nicht gekauft. Nicht gekauft ist Gesamt minus gekauft und enthält die Abbrecher. Die Gruppen gekauft und abbrecher sind je Tag eigens gespeichert, abgezogen werden Zählwerte und Verteilungen, nie unter 0. Käufe lassen sich nur Besuchern mit Cookie-Zustimmung zuordnen. Der Vergleich Käufer gegen Nichtkäufer rechnet im Ausschnitt von Zielseite, Anzeige und Traffic: unter ${BEISPIELE_UNTER} Sitzungen mit gemessener Tiefe stehen einzelne Sitzungen, unter ${BELASTBAR_AB_SITZUNGEN} nur die Richtung, eine Hypothese erst ab ${BELASTBAR_AB_SITZUNGEN} in beiden Gruppen.${tageOhneGruppen.length ? ` Ohne Gruppen importiert und deshalb nicht gezählt: ${tageOhneGruppen.join(", ")}.` : ""}`,
      sitzungen: alle,
      hogql: `${abfrageSitzungsFakten(gesamt.bis, gesamt.zone, null)}\n\n${abfrageKaufZeiten(gesamt.bis, gesamt.zone)}`,
    }),
  };
}

/**
 * Seiten-Analyse eines Kunden, nur aus der Datenbank. Ohne Zeitraum die 7 Tage bis heute (Zeitzone der Verbindung).
 * Die Übersicht `seiten` und die Befunde je Seite rechnen immer über alle Zielseiten (die Filter Kennung und Traffic
 * wirken); mit Filter Zielseite zeigen die übrigen Blöcke nur diese Seite und `befunde` nur ihre Befunde, dazu die
 * Befunde zur Messung des ganzen Shops.
 */
export async function ladeSeitenAnalyse(clientId: string, abfrage: AnalyseAbfrage = {}): Promise<SeitenAnalyseAnsicht> {
  let gesamt = await ladeVorrat(clientId, abfrage);
  const filter = analyseFilter(abfrage);
  const ergebnis = ergebnisVon(filter);
  // „seit der letzten Änderung“: die Zahlen zählen ab dem Tag nach der Änderung, wie bei den Schritten
  let seitAenderung: SeitenAnalyseAnsicht["zeitraum"]["seitAenderung"];
  if (abfrage.seit === "aenderung" && filter.seite) {
    const s = seitDerAenderung(gesamt.versionen.get(filter.seite) ?? [], gesamt.von, gesamt.bis);
    seitAenderung = { aktiv: s.von !== null, tagDerAenderung: s.tag, angefragtVon: gesamt.von, grund: s.grund };
    if (s.von !== null && s.von !== gesamt.von) gesamt = await ladeVorrat(clientId, { ...abfrage, von: s.von, bis: gesamt.bis });
  }
  const v = vorratFuer(gesamt, ergebnis);
  const ohneSeite: AnalyseFilter = { ...filter, seite: null };
  const shop = baueKontext(v, ohneSeite);
  const sicht = filter.seite ? baueKontext(v, filter) : shop;

  // Befunde je Seite: jede größere Zielseite in ihrem eigenen Ausschnitt, so wie ihr Steckbrief sie zeigt
  const kandidaten = shop.funnel.zielseiten
    .filter((z) => z.ebene === "zielseite" && !!z.zielseite && z.sitzungen >= BEFUND_MIN_SITZUNGEN)
    .slice(0, MAX_SEITEN_MIT_BEFUNDEN)
    .map((z) => z.zielseite as string);
  if (filter.seite && !kandidaten.includes(filter.seite)) kandidaten.push(filter.seite);
  const jeSeite = new Map<string, Befund[]>();
  for (const key of kandidaten) {
    const k = key === filter.seite ? sicht : baueKontext(v, { ...ohneSeite, seite: key });
    const eigene = new Map(k.befunde.filter((b) => b.seite?.key === key).map((b) => [b.id, b]));
    for (const b of shop.befunde) if (b.seite?.key === key && !eigene.has(b.id)) eigene.set(b.id, b);
    jeSeite.set(key, sortiereBefunde([...eigene.values()]));
  }
  const vereint = vereineBefunde(shop.befunde, jeSeite);
  const anzahlJeSeite = new Map<string, number>();
  for (const b of vereint) if (b.seite) anzahlJeSeite.set(b.seite.key, (anzahlJeSeite.get(b.seite.key) ?? 0) + 1);
  const vorherNachher = filter.seite && !seitAenderung?.aktiv ? befundAenderung(v.ident(filter.seite), v.versionen.get(filter.seite) ?? [], sicht.lage.verlauf, standardLinks(sicht.umfeld)) : null;
  const befunde = filter.seite
    ? sortiereBefunde([...(vorherNachher ? [vorherNachher] : []), ...(jeSeite.get(filter.seite) ?? []), ...shop.befunde.filter((b) => b.seite === null && b.bereich === "messung")])
    : vereint;

  // Auswahl der Filter: alle Zielseiten und Kennungen des Zeitraums, ohne Filter
  const seitenSumme = new Map<string, number>();
  const kennungSumme = new Map<string, { sitzungen: number; utmCampaign: string }>();
  for (const z of gesamt.imZeitraum) {
    if (z.zielseite) seitenSumme.set(z.zielseite, (seitenSumme.get(z.zielseite) ?? 0) + z.sitzungen);
    if (z.kennung) {
      const e = kennungSumme.get(z.kennung) ?? { sitzungen: 0, utmCampaign: z.utmCampaign };
      e.sitzungen += z.sitzungen;
      kennungSumme.set(z.kennung, e);
    }
  }
  const auswahl: FilterAuswahl = {
    seiten: [...seitenSumme.entries()].map(([key, sitzungen]) => ({ key, name: v.ident(key).name, url: v.zielUrls.get(key) ?? null, sitzungen, seiteInfo: v.ident(key) })).sort((a, b) => b.sitzungen - a.sitzungen || a.key.localeCompare(b.key)),
    anzeigen: [...kennungSumme.entries()]
      .map(([kennung, e]) => {
        const zu = ordneZu(v.ctx, kennung, e.utmCampaign);
        const ad = zu.art === "anzeige" ? v.ctx.jeAdId.get(zu.adId) : undefined;
        const kampagne = zu.art === "anzeige" || zu.art === "kampagne" ? v.ctx.kampagnen.get(zu.campaignId)?.name ?? null : null;
        return { kennung, name: ad?.name ?? kennung, kampagne, status: ad?.status ?? null, sitzungen: e.sitzungen };
      })
      .sort((a, b) => b.sitzungen - a.sitzungen || a.kennung.localeCompare(b.kennung)),
  };

  return {
    version: 5,
    kunde: { id: v.kunde.id, name: v.kunde.name },
    zeitraum: { von: v.von, bis: v.bis, tage: v.tage.length, zeitzone: v.zone, ...(seitAenderung ? { seitAenderung } : {}) },
    filter,
    auswahl,
    ergebnis: baueErgebnis(gesamt, filter, sicht.umfeld),
    seiten: baueSeiten({ funnel: shop.funnel, zeilen: shop.zeilen, verlauf: shop.seitenverlaufAlle.seiten, tempo: shop.tempo, bilder: shop.bilder, befunde: anzahlJeSeite }, shop.umfeld),
    lage: sicht.lage,
    seitenverlauf: sicht.seitenverlauf,
    bilder: sicht.bilder,
    befunde: befunde.slice(0, MAX_BEFUNDE),
    funnel: sicht.funnelBlock,
    segmente: sicht.segmente,
    klicks: sicht.klicks,
    lesetiefe: sicht.lesetiefe,
    tempo: sicht.tempo,
    checkout: sicht.checkout,
    wege: sicht.wege,
    messung: sicht.messung,
    legende: LEGENDE,
  };
}

/**
 * Ab welchem Tag die Zahlen zur neuen Fassung der Seite zählen: der Tag nach der letzten Änderung. `von` null heißt:
 * der Umschalter greift nicht, `grund` sagt warum.
 */
export function seitDerAenderung(versionen: SeitenVersion[], von: string, bis: string): { von: string | null; tag: string | null; grund: string | null } {
  const letzte = [...versionen].filter((x) => !x.erste).sort((a, b) => b.zeit.localeCompare(a.zeit))[0];
  if (!letzte) return { von: null, tag: null, grund: "Für diese Seite ist keine Änderung festgehalten. Es zählt der ganze Zeitraum." };
  const ab = tagVerschieben(letzte.tag, 1);
  if (ab > bis) return { von: null, tag: letzte.tag, grund: `Die Seite wurde am ${tagDeutsch(letzte.tag)} geändert. Der erste volle Tag der neuen Fassung ist der ${tagDeutsch(ab)}, ab dann gibt es Zahlen.` };
  if (ab <= von) return { von, tag: letzte.tag, grund: `Die letzte Änderung war am ${tagDeutsch(letzte.tag)}, vor dem Zeitraum: alle Tage zählen zur heutigen Fassung.` };
  return { von: ab, tag: letzte.tag, grund: null };
}

const tagDeutsch = (t: string): string => `${t.slice(8, 10)}.${t.slice(5, 7)}.${t.slice(0, 4)}`;

const VORHER_NACHHER_SCHRITTE = ["kaufblock", "kaufbereich", "kaufknopf", "warenkorb", "checkout", "kauf"] as const;

/**
 * Vorher-Nachher einer Änderung der Seite im Zeitraum: die Tage vor dem Tag der Änderung gegen die Tage danach (der
 * Tag der Änderung zählt zu keiner Seite). Mit mindestens BELASTBAR_AB_SITZUNGEN Sitzungen auf beiden Seiten der
 * Zwei-Anteile-Test je Schritt, sonst nur der Hinweis, wie viele Sitzungen fehlen. null ohne Änderung im Zeitraum.
 */
export function befundAenderung(seite: SeitenIdentitaet, versionen: SeitenVersion[], verlauf: TagesPunkt[], links: { label: string; url: string }[]): Befund | null {
  if (!verlauf.length) return null;
  const von = verlauf[0].tag;
  const bis = verlauf[verlauf.length - 1].tag;
  const letzte = [...versionen].filter((x) => !x.erste && x.tag >= von && x.tag <= bis).sort((a, b) => b.zeit.localeCompare(a.zeit))[0];
  if (!letzte) return null;
  const davor = verlauf.filter((t) => t.importiert && t.tag < letzte.tag);
  const danach = verlauf.filter((t) => t.importiert && t.tag > letzte.tag);
  const summe = (tage: TagesPunkt[], s: (typeof VORHER_NACHHER_SCHRITTE)[number]) => {
    const gemessen = tage.filter((t) => t.schritte[s] !== null && t.schritte[s] !== undefined);
    return { wert: gemessen.reduce((n, t) => n + (t.schritte[s] ?? 0), 0), basis: gemessen.reduce((n, t) => n + t.sitzungen, 0) };
  };
  const nVor = davor.reduce((n, t) => n + t.sitzungen, 0);
  const nNach = danach.reduce((n, t) => n + t.sitzungen, 0);
  const was = letzte.aenderungen.slice(0, 2).join(", ") || "Inhalt geändert";
  const basis = { seite, bereich: "aenderung" as const, hebel: "seite" as const, links, id: `aenderung-${seite.key}-${letzte.tag}` };
  if (nVor < BELASTBAR_AB_SITZUNGEN || nNach < BELASTBAR_AB_SITZUNGEN) {
    const fehltNach = Math.max(0, BELASTBAR_AB_SITZUNGEN - nNach);
    const fehltVor = Math.max(0, BELASTBAR_AB_SITZUNGEN - nVor);
    return {
      ...basis,
      titel: `${seite.name}: am ${tagDeutsch(letzte.tag)} geändert, der Vergleich vorher gegen nachher braucht noch Sitzungen`,
      text: `Geändert: ${was}. Vor der Änderung ${nVor} Sitzungen im Zeitraum, nach der Änderung ${nNach} (der Tag der Änderung zählt zu keiner Seite). Verglichen wird ab ${BELASTBAR_AB_SITZUNGEN} Sitzungen auf beiden Seiten${fehltNach ? `, danach fehlen noch ${fehltNach}` : ""}${fehltVor ? `, davor fehlen ${fehltVor} (wähle einen längeren Zeitraum)` : ""}.`,
      pruefen: "Warten, bis genug Sitzungen nach der Änderung da sind, und bis dahin die Aufnahmen der neuen Fassung ansehen.",
      hypothese: hypotheseAenderung({ seite, tag: tagDeutsch(letzte.tag), was, schritt: null, vorher: null, nachher: null, sitzungenVorher: nVor, sitzungenNachher: nNach, p: null }),
      verloren: null,
      belastbar: false,
      beleg: { wert: nNach, vergleich: nVor, einheit: "anzahl", sitzungen: nNach, sitzungenVergleich: nVor, p: null },
    };
  }
  let bester: { schritt: (typeof VORHER_NACHHER_SCHRITTE)[number]; vor: number; nach: number; nVor: number; nNach: number; p: number } | null = null;
  for (const s of VORHER_NACHHER_SCHRITTE) {
    const a = summe(davor, s);
    const b = summe(danach, s);
    if (a.basis < BELASTBAR_AB_SITZUNGEN || b.basis < BELASTBAR_AB_SITZUNGEN) continue;
    const t = zweiAnteileTest(b.wert, b.basis, a.wert, a.basis);
    if (!t) continue;
    if (!bester || t.p < bester.p) bester = { schritt: s, vor: a.wert / a.basis, nach: b.wert / b.basis, nVor: a.basis, nNach: b.basis, p: t.p };
  }
  if (!bester) return null;
  const belegt = bester.p < 0.05;
  const richtung = bester.nach > bester.vor ? "höher" : "niedriger";
  return {
    ...basis,
    titel: belegt
      ? `${seite.name}: seit der Änderung am ${tagDeutsch(letzte.tag)} liegt ${FUNNEL_SCHRITT_LABEL[bester.schritt]} ${richtung}`
      : `${seite.name}: die Änderung am ${tagDeutsch(letzte.tag)} zeigt bisher keinen belegten Unterschied`,
    text: `Geändert: ${was}. ${FUNNEL_SCHRITT_LABEL[bester.schritt]} je Sitzung: davor ${prozent(bester.vor)} (${bester.nVor} Sitzungen), danach ${prozent(bester.nach)} (${bester.nNach} Sitzungen), p ${dezimal(bester.p, 3)}. Der Tag der Änderung zählt zu keiner Seite. Andere Einflüsse (Anzeigen, Wochentag) sind darin nicht getrennt.`,
    pruefen: "Mit dem Umschalter „seit der letzten Änderung“ die Zahlen der neuen Fassung ansehen und prüfen, ob im selben Zeitraum auch Anzeigen geändert wurden.",
    hypothese: hypotheseAenderung({ seite, tag: tagDeutsch(letzte.tag), was, schritt: FUNNEL_SCHRITT_LABEL[bester.schritt], vorher: bester.vor, nachher: bester.nach, sitzungenVorher: bester.nVor, sitzungenNachher: bester.nNach, p: bester.p }),
    verloren: belegt && bester.nach < bester.vor ? Math.max(0, Math.round((bester.vor - bester.nach) * bester.nNach)) : null,
    belastbar: belegt,
    beleg: { wert: bester.nach, vergleich: bester.vor, einheit: "anteil", sitzungen: bester.nNach, sitzungenVergleich: bester.nVor, p: bester.p },
  };
}

/** Ob überhaupt ein Filter gesetzt ist (für Routen und Texte) */

export const hatFilter = (a: AnalyseAbfrage): boolean => filterAktiv(analyseFilter(a));

// ─────────────────────────────── Sitzungen (live) ───────────────────────────────

const zeitpunkt = (tag: string, zone: string): string => `toDateTime(${sqlText(`${tag} 00:00:00`)}, ${sqlText(zone)})`;
const SQL_SCHRITTE = ["kaufblock", "kaufbereich", "kaufknopf", "warenkorb", "checkout"] as const;

/**
 * Einzelne Sitzungen im Zeitraum, neueste zuerst (Sitzungs-IDs sind zeitlich geordnet, Blättern über die ID). Filter
 * auf Kennung, Gerät und die Schritte des Themes stehen in der Abfrage; Zielseite wird über Host und view eingegrenzt
 * und danach genau geprüft, Kauf nach der Zuordnung der Käufe ohne $session_id.
 */
export function abfrageSitzungsListe(von: string, bis: string, zone: string, a: Pick<SitzungenAbfrage, "seite" | "kennung" | "geraet" | "erreicht" | "nicht" | "traffic" | "ergebnis">, nach: string | null, anzahl = SITZUNGEN_SEITE): string {
  const start = zeitpunkt(von, zone);
  const ende = zeitpunkt(tagVerschieben(bis, 1), zone);
  const ereignisEnde = zeitpunkt(tagVerschieben(bis, 2), zone);
  const e = SCHRITT_EREIGNIS;
  const schritt = (ereignis: string, alias: string) =>
    `        if(maxIf(timestamp, event = ${sqlText(ereignis)}) >= minIf(timestamp, event = '$pageview'), 1, 0) AS ${alias},`;
  const wo: string[] = [];
  if (a.kennung) wo.push(`    AND lower(replaceRegexpAll(ifNull(s.$entry_utm_content, ''), '\\\\s+', '')) = ${sqlText(normUtm(a.kennung))}`);
  if (a.seite) {
    const [ohneView, view] = a.seite.split("?view=");
    const host = ohneView.split("/")[0];
    wo.push(`    AND s.$entry_current_url ILIKE ${sqlText(`%${host.replace(/[%_]/g, "")}%`)}`);
    if (view) wo.push(`    AND s.$entry_current_url ILIKE ${sqlText(`%view=${view.replace(/[%_]/g, "")}%`)}`);
  }
  if (a.traffic === "anzeigen") wo.push("    AND notEmpty(ifNull(s.$entry_utm_content, ''))");
  else if (a.traffic === "ohne") wo.push("    AND empty(ifNull(s.$entry_utm_content, ''))");
  if (a.geraet) wo.push(`    AND e.geraet = ${sqlText(a.geraet)}`);
  // Abbrecher: einer der Schritte ab dem Kaufknopf; dass kein Kauf folgte, wird nach der Zuordnung der Käufe geprüft
  if (a.ergebnis === "abbrecher") wo.push("    AND (e.kaufknopf = 1 OR e.warenkorb = 1 OR e.checkout = 1)");
  const imSql = (s: string | undefined): s is (typeof SQL_SCHRITTE)[number] => !!s && (SQL_SCHRITTE as readonly string[]).includes(s);
  if (imSql(a.erreicht)) wo.push(`    AND e.${a.erreicht} = 1`);
  if (imSql(a.nicht)) wo.push(`    AND e.${a.nicht} = 0`);
  return [
    "SELECT",
    "    s.session_id AS sitzung,",
    "    s.$start_timestamp AS beginn,",
    "    s.$entry_current_url AS einstieg,",
    "    s.$entry_utm_content AS utm_content,",
    "    s.$entry_utm_campaign AS utm_campaign,",
    "    s.$entry_utm_source AS utm_source,",
    "    s.$pageview_count AS seitenaufrufe,",
    "    s.$session_duration AS dauer,",
    "    e.geraet AS geraet,",
    "    e.browser AS browser,",
    "    e.land AS land,",
    "    e.klicks AS klicks,",
    "    e.rage AS rage,",
    "    e.kaufblock AS kaufblock,",
    "    e.kaufbereich AS kaufbereich,",
    "    e.kaufknopf AS kaufknopf,",
    "    e.warenkorb AS warenkorb,",
    "    e.checkout AS checkout,",
    "    e.kauf AS kauf,",
    "    e.ohne_zustimmung AS ohne_zustimmung,",
    "    if(sc.hat_scroll = 1, sc.scroll, NULL) AS scroll",
    "FROM sessions AS s",
    "INNER JOIN (",
    "    SELECT",
    "        properties.$session_id AS sid,",
    "        argMinIf(properties.$pageview_id, timestamp, event = '$pageview') AS einstieg_pv,",
    "        argMinIf(toString(properties.$device_type), timestamp, event = '$pageview') AS geraet,",
    "        argMinIf(toString(properties.$browser), timestamp, event = '$pageview') AS browser,",
    "        argMinIf(toString(properties.$geoip_country_code), timestamp, event = '$pageview') AS land,",
    "        countIf(event = '$autocapture' AND properties.$event_type = 'click') AS klicks,",
    "        countIf(event = '$rageclick') AS rage,",
    schritt(e.kaufblock, "kaufblock"),
    schritt(e.kaufbereich, "kaufbereich"),
    schritt(e.kaufknopf, "kaufknopf"),
    schritt(e.warenkorb, "warenkorb"),
    schritt(e.checkout, "checkout"),
    schritt(e.kauf, "kauf"),
    "        if(countIf(toString(properties.$cookieless_mode) IN ('true', '1')) > 0, 1, 0) AS ohne_zustimmung",
    "    FROM events",
    `    WHERE timestamp >= ${start}`,
    `        AND timestamp < ${ereignisEnde}`,
    `        AND event IN ('$pageview', '$autocapture', '$rageclick', ${Object.values(e).map(sqlText).join(", ")})`,
    "        AND notEmpty(ifNull(properties.$session_id, ''))",
    "    GROUP BY properties.$session_id",
    "    HAVING countIf(event = '$pageview') > 0",
    ") AS e ON e.sid = s.session_id",
    "LEFT JOIN (",
    "    SELECT",
    "        properties.$prev_pageview_id AS pv,",
    "        max(toFloat(properties.$prev_pageview_max_scroll_percentage)) AS scroll,",
    "        1 AS hat_scroll",
    "    FROM events",
    "    WHERE event = '$pageleave'",
    `        AND timestamp >= ${start}`,
    `        AND timestamp < ${ereignisEnde}`,
    "        AND notEmpty(ifNull(properties.$prev_pageview_id, ''))",
    "        AND properties.$prev_pageview_max_scroll_percentage IS NOT NULL",
    "    GROUP BY properties.$prev_pageview_id",
    ") AS sc ON sc.pv = e.einstieg_pv",
    `WHERE s.$start_timestamp >= ${start}`,
    `    AND s.$start_timestamp < ${ende}`,
    ...wo,
    ...(nach ? [`    AND s.session_id < ${sqlText(nach)}`] : []),
    "ORDER BY s.session_id DESC",
    `LIMIT ${Math.max(1, Math.min(50_000, Math.floor(anzahl)))}`,
  ].join("\n");
}

/** Welche der Sitzungen eine Aufnahme haben. `roh` fragt die Rohtabelle (Rückfall). */
export function abfrageAufnahmen(von: string, bis: string, zone: string, sitzungen: string[], roh = false): string {
  const tabelle = roh ? "raw_session_replay_events" : "session_replay_events";
  const zeit = roh ? "min_first_timestamp" : "start_time";
  return [
    "SELECT session_id AS sitzung",
    `FROM ${tabelle}`,
    `WHERE ${zeit} >= ${zeitpunkt(tagVerschieben(von, -1), zone)}`,
    `    AND ${zeit} < ${zeitpunkt(tagVerschieben(bis, 2), zone)}`,
    `    AND session_id IN (${sitzungen.map(sqlText).join(", ")})`,
    "GROUP BY session_id",
    `LIMIT ${Math.max(1, sitzungen.length)}`,
  ].join("\n");
}

export const aufnahmeLink = (v: Verbindung | null, sitzung: string): string | null => (v ? `${v.host}/project/${v.projekt}/replay/${encodeURIComponent(sitzung)}` : null);

export interface SitzungenOptionen {
  fetch?: typeof fetch;
  client?: PosthogClient;
  seitenGroesse?: number;
}

/** Einzelne Sitzungen live aus PostHog, neueste zuerst, höchstens 200, mit Aufnahme-Prüfung. */
export async function ladeSitzungen(clientId: string, abfrage: SitzungenAbfrage = {}, opt: SitzungenOptionen = {}): Promise<SitzungenAnsicht> {
  const creds = await getPosthogCredentials(clientId);
  if (!creds) throw new SeitenFunnelFehler("PostHog ist für diesen Kunden nicht verbunden", 400);
  const zone = creds.zeitzone;
  const bis = abfrage.bis ?? heuteIn(zone);
  const von = abfrage.von ?? tagVerschieben(bis, -6);
  pruefeZeitraum(von, bis, MAX_SITZUNGEN_TAGE);
  const grenze = Math.max(1, Math.min(200, abfrage.limit ?? 50));
  const pc = opt.client ?? posthogClientAus(creds, opt.fetch);
  const verbindung: Verbindung = { host: POSTHOG_HOST[creds.region], projekt: creds.projektId };
  const groesse = opt.seitenGroesse ?? SITZUNGEN_SEITE;
  const ergebnis = abfrage.ergebnis ?? "alle";
  const mitKauf = abfrage.erreicht === "kauf" || abfrage.nicht === "kauf" || ergebnis !== "alle";

  // Käufe ohne $session_id der letzten Sitzung derselben distinct_id zuordnen (wie im Seiten-Funnel)
  const kaufZu = new Set<string>();
  const k = await pc.hogql(abfrageKaufZeiten(von, zone, bis), "zovany: Seiten-Analyse Sitzungen, Käufe ohne Sitzung");
  for (const o of k.objekte) {
    const s = text(o.sitzung);
    if (s) kaufZu.add(s);
  }

  const ctx = await ladeKontext(clientId);
  const treffer: SitzungZeile[] = [];
  let nach: string | null = null;
  let gekuerzt = false;
  let gelesen = 0;
  const ersteAbfrage = abfrageSitzungsListe(von, bis, zone, abfrage, null, groesse);
  aussen: for (let seite = 1; seite <= SITZUNGEN_ABRUFE; seite++) {
    const r = await pc.hogql(abfrageSitzungsListe(von, bis, zone, abfrage, nach, groesse), `zovany: Seiten-Analyse Sitzungen (${seite})`);
    gelesen += r.objekte.length;
    for (const o of r.objekte) {
      const s = sitzungAusZeile(o);
      if (!s) continue;
      const zielseite = zielseiteFuerSitzung(s.einstieg);
      if (!zielseite) continue;
      if (abfrage.seite && zielseite !== abfrage.seite) continue;
      const kauf = s.kauf || kaufZu.has(s.sitzung);
      if (abfrage.erreicht === "kauf" && !kauf) continue;
      if (abfrage.nicht === "kauf" && kauf) continue;
      if (ergebnis === "gekauft" && !kauf) continue;
      if ((ergebnis === "nicht_gekauft" || ergebnis === "abbrecher") && kauf) continue;
      if (ergebnis === "abbrecher" && !(s.kaufknopf || s.warenkorb || s.checkout)) continue;
      if (abfrage.traffic === "anzeigen" && !s.utmContent) continue;
      if (abfrage.traffic === "ohne" && s.utmContent) continue;
      if (treffer.length >= grenze) {
        gekuerzt = true;
        break aussen;
      }
      const erreicht = { kaufblock: s.kaufblock, kaufbereich: s.kaufbereich, kaufknopf: s.kaufknopf, warenkorb: s.warenkorb, checkout: s.checkout, kauf };
      const letzter = [...MESS_SCHRITTE].reverse().find((x) => erreicht[x]) ?? "besuch";
      const zu = ordneZu(ctx, s.utmContent ?? "", s.utmCampaign ?? "");
      const kampagneId = zu.art === "anzeige" || zu.art === "kampagne" ? zu.campaignId : null;
      const beginn = text(o.beginn);
      treffer.push({
        id: s.sitzung,
        beginn: beginn ? new Date(beginn).toISOString() : "",
        dauerSek: s.dauer,
        seitenaufrufe: s.seitenaufrufe ?? 0,
        einstieg: funnelUrl(s.einstieg),
        zielseite,
        seiteInfo: seitenIdentitaet(zielseite, { url: funnelUrl(s.einstieg) }),
        kennung: s.utmContent,
        kampagne: kampagneId ? ctx.kampagnen.get(kampagneId)?.name ?? s.utmCampaign : s.utmCampaign,
        anzeige: zu.art === "anzeige" ? ctx.jeAdId.get(zu.adId)?.name ?? null : null,
        geraet: text(o.geraet),
        browser: text(o.browser),
        land: text(o.land),
        scroll: s.scroll,
        klicks: zahl(o.klicks) ?? 0,
        rageKlicks: zahl(o.rage) ?? 0,
        bis: letzter,
        erreicht,
        ohneZustimmung: s.ohneZustimmung,
        aufnahme: false,
        aufnahmeLink: null,
      });
    }
    if (r.objekte.length < groesse) break;
    const letzte = text(r.objekte[r.objekte.length - 1]?.sitzung);
    if (!letzte || letzte === nach) break;
    nach = letzte;
    if (seite === SITZUNGEN_ABRUFE) gekuerzt = true;
  }

  // Aufnahme vorhanden? Erst die Tabelle der Aufnahmen, bei Fehler die Rohtabelle
  let aufnahmeGeprueft = true;
  if (treffer.length) {
    const ids = treffer.map((t) => t.id);
    let mit: Set<string> | null = null;
    for (const roh of [false, true]) {
      try {
        const r = await pc.hogql(abfrageAufnahmen(von, bis, zone, ids, roh), "zovany: Seiten-Analyse Sitzungen, Aufnahmen");
        mit = new Set(r.objekte.map((o) => text(o.sitzung)).filter((x): x is string => !!x));
        break;
      } catch {
        mit = null;
      }
    }
    if (!mit) aufnahmeGeprueft = false;
    for (const t of treffer) {
      t.aufnahme = !!mit?.has(t.id);
      t.aufnahmeLink = t.aufnahme ? aufnahmeLink(verbindung, t.id) : null;
    }
  }

  const f = analyseFilter({ seite: abfrage.seite, kennung: abfrage.kennung, traffic: abfrage.traffic, ergebnis });
  const aufnahmen = aufnahmenLink(verbindung, von, bis, ausschnittFilter(f));
  return {
    zeitraum: { von, bis, zeitzone: zone },
    sitzungen: treffer,
    gekuerzt,
    quelle: {
      system: "posthog",
      ereignisse: ["sessions", "$pageview", "$autocapture", "$rageclick", ...Object.values(SCHRITT_EREIGNIS), "$pageleave", "session_replay_events"],
      regel: `Live aus PostHog, neueste Sitzung zuerst, höchstens ${grenze}. Schritte wie im Seiten-Funnel (nach dem ersten Seitenaufruf), Kauf auch über die letzte Sitzung derselben distinct_id vor dem Kauf. Tests (localhost, Vorschau) fehlen. Aufnahme heißt: die Sitzung steht in session_replay_events${aufnahmeGeprueft ? "" : "; die Prüfung ist diesmal gescheitert, deshalb steht überall keine Aufnahme"}.${mitKauf ? " Der Filter auf Kauf wird nach der Zuordnung geprüft." : ""}${ergebnis !== "alle" ? ` ${ergebnisHinweis(null).split(" Wie viele")[0]}` : ""} ${filterText(f)}${abfrage.geraet ? ` Gerät ${abfrage.geraet}.` : ""}${abfrage.erreicht ? ` Erreicht: ${FUNNEL_SCHRITT_LABEL[abfrage.erreicht]}.` : ""}${abfrage.nicht ? ` Nicht erreicht: ${FUNNEL_SCHRITT_LABEL[abfrage.nicht]}.` : ""}`,
      basis: { sitzungen: treffer.length, ereignisse: gelesen },
      stand: null,
      links: aufnahmen ? [{ label: "Aufnahmen des Ausschnitts", url: aufnahmen }] : [],
      hogql: ersteAbfrage,
    },
  };
}
