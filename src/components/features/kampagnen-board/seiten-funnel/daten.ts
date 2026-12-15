"use client";

/**
 * SEITEN-FUNNEL · Laden, Rechnen, Formatieren (ohne Darstellung).
 *
 * Eine Antwort je Kunde und Zeitraum, geteilt über alle Stellen, die sie brauchen: das Board lädt die letzten 7 Tage
 * einmal, jede Zielseite und die Detailansicht lesen daraus. Beim Neuladen bleibt die alte Antwort stehen, bis die neue
 * da ist (kein Flackern).
 *
 * Keine erfundenen Zahlen: null bleibt null. Summen über mehrere Anzeigen (ABO-Sammelkarte) addieren nur, was sich
 * addieren lässt; Mediane lassen sich nicht zusammenzählen und bleiben dort leer.
 */

import { useCallback, useEffect, useSyncExternalStore } from "react";
import {
  FUNNEL_SCHRITTE,
  quoteWert,
  schrittWert,
  type FunnelSchrittId,
  type FunnelZeile,
  type PosthogVerbinden,
  type PosthogVerbindungAnsicht,
  type SeitenFunnelAnsicht,
  type SeitenKennzahlen,
  type SeitenSignal,
} from "@/types/seiten-funnel";

// ─────────────── Laden ───────────────

export interface FunnelLaden {
  daten: SeitenFunnelAnsicht | null;
  laedt: boolean;
  fehler: string | null;
}

const LEER: FunnelLaden = { daten: null, laedt: false, fehler: null };
const speicher = new Map<string, FunnelLaden>();
const laufend = new Map<string, Promise<void>>();
const hoerer = new Set<() => void>();

function abonnieren(fn: () => void) {
  hoerer.add(fn);
  return () => {
    hoerer.delete(fn);
  };
}

function setzen(url: string, z: FunnelLaden) {
  speicher.set(url, z);
  for (const h of hoerer) h();
}

const basis = (clientId: string) => `/api/clients/${encodeURIComponent(clientId)}`;

export function funnelPfad(clientId: string, von: string, bis: string): string {
  return `${basis(clientId)}/seiten-funnel?von=${von}&bis=${bis}`;
}

async function meldung(r: Response, rueckfall: string): Promise<string> {
  try {
    const j = (await r.json()) as { error?: unknown; fehler?: unknown; message?: unknown };
    const m = j.error ?? j.fehler ?? j.message;
    if (typeof m === "string" && m.trim()) return m.trim();
  } catch {
    // keine lesbare Antwort
  }
  return `${rueckfall} (${r.status})`;
}

function laden(url: string, erzwingen = false): Promise<void> {
  const l = laufend.get(url);
  if (l) return erzwingen ? l.then(() => laden(url)) : l;
  const alt = speicher.get(url)?.daten ?? null;
  setzen(url, { daten: alt, laedt: true, fehler: null });
  const p = (async () => {
    try {
      const r = await fetch(url, { cache: "no-store" });
      if (!r.ok) throw new Error(await meldung(r, "Seiten-Funnel konnte nicht geladen werden"));
      setzen(url, { daten: (await r.json()) as SeitenFunnelAnsicht, laedt: false, fehler: null });
    } catch (e) {
      setzen(url, { daten: alt, laedt: false, fehler: e instanceof Error ? e.message : "Seiten-Funnel konnte nicht geladen werden." });
    } finally {
      laufend.delete(url);
    }
  })();
  laufend.set(url, p);
  return p;
}

/** Seiten-Funnel eines Kunden für den Zeitraum; lädt beim ersten Aufruf, danach aus dem Speicher */
export function useSeitenFunnel(clientId: string | null, von: string | null, bis: string | null) {
  const url = clientId && von && bis ? funnelPfad(clientId, von, bis) : null;
  const zustand = useSyncExternalStore(
    abonnieren,
    () => (url ? speicher.get(url) ?? LEER : LEER),
    () => LEER
  );
  useEffect(() => {
    if (url && !speicher.has(url)) void laden(url);
  }, [url]);
  const neuLaden = useCallback(() => (url ? laden(url, true) : Promise.resolve()), [url]);
  // Vor dem ersten Laden gilt „lädt“, damit kein leerer Zustand aufblitzt
  return { ...zustand, laedt: zustand.laedt || (!!url && !zustand.daten && !zustand.fehler), neuLaden };
}

/** Alle geladenen Zeiträume eines Kunden neu laden (nach Verbinden, Import, Trennen) */
export function kundeNeuLaden(clientId: string): Promise<void> {
  const praefix = `${basis(clientId)}/seiten-funnel?`;
  return Promise.all([...speicher.keys()].filter((k) => k.startsWith(praefix)).map((k) => laden(k, true))).then(() => undefined);
}

export async function posthogVerbinden(clientId: string, eingabe: PosthogVerbinden): Promise<PosthogVerbindungAnsicht> {
  const r = await fetch(`${basis(clientId)}/posthog`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(eingabe) });
  if (!r.ok) throw new Error(await meldung(r, "PostHog konnte nicht verbunden werden"));
  return (await r.json()) as PosthogVerbindungAnsicht;
}

export async function posthogTrennen(clientId: string): Promise<void> {
  const r = await fetch(`${basis(clientId)}/posthog`, { method: "DELETE" });
  if (!r.ok) throw new Error(await meldung(r, "Verbindung konnte nicht getrennt werden"));
}

/** Stößt den Import an und meldet, was er gebracht hat (Sitzungen über alle Tage, Fehler der Tagesfakten) */
export async function importAnstossen(clientId: string, von: string, bis: string): Promise<{ sitzungen: number; tage: number; faktenFehler: string | null }> {
  const r = await fetch(`${basis(clientId)}/seiten-funnel/import`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ von, bis }) });
  if (!r.ok) throw new Error(await meldung(r, "Import fehlgeschlagen"));
  const j = (await r.json().catch(() => null)) as { tage?: { sitzungen?: number }[]; fakten?: { ok?: boolean; error?: string } } | null;
  const tage = Array.isArray(j?.tage) ? j.tage : [];
  return { sitzungen: tage.reduce((t, x) => t + (x.sitzungen ?? 0), 0), tage: tage.length, faktenFehler: j?.fakten && j.fakten.ok === false ? j.fakten.error ?? "unbekannt" : null };
}

// ─────────────── Tage ───────────────

/** JJJJ-MM-TT um n Tage verschieben */
export function tagVerschieben(tag: string, n: number): string {
  const d = new Date(`${tag}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Letzte 7 Tage bis einschließlich `bis` */
export function siebenTage(bis: string | null | undefined): { von: string; bis: string } | null {
  if (!bis || !/^\d{4}-\d{2}-\d{2}$/.test(bis)) return null;
  return { von: tagVerschieben(bis, -6), bis };
}

// ─────────────── Rechnen ───────────────

export type QuotenSchritt = Exclude<FunnelSchrittId, "besuch">;
export const QUOTEN_SCHRITTE = FUNNEL_SCHRITTE.filter((s): s is QuotenSchritt => s !== "besuch");

/**
 * Anteil je Besuch einer Seite mit Kaufknopf; beim Besuch selbst 100 %, wenn es solche Besuche gibt. Ein fehlender
 * Schlüssel (gespeicherte Daten von vor dem 29.09.2026) gilt als nicht gemessen.
 */
export function quoteVon(k: SeitenKennzahlen, s: FunnelSchrittId): number | null {
  if (s === "besuch") return (basisVon(k) ?? 0) > 0 ? 1 : null;
  return quoteWert(k, s);
}

/** Basis der Quoten: Besuche einer Seite mit Kaufknopf; in älteren gespeicherten Daten alle Besuche */
export function basisVon(k: SeitenKennzahlen): number | null {
  return k.besucheMitKaufknopf ?? schrittWert(k, "besuch");
}

/** Sitzungen hinter einem Schritt, beim Besuch die Basis der Quoten */
function mengeVon(k: SeitenKennzahlen, s: FunnelSchrittId): number | null {
  return s === "besuch" ? basisVon(k) : schrittWert(k, s);
}

/** Text zur Basis, z. B. „Quoten je Besuch einer Seite mit Kaufknopf (212 von 240 Besuchen)“; null ohne Angabe */
export function basisText(k: SeitenKennzahlen): string | null {
  const b = k.besucheMitKaufknopf;
  if (b === null || b === undefined) return null;
  if (k.sitzungen > 0 && b === 0) return "Kein Kaufknopf auf der Seite, deshalb keine Quoten.";
  return b === k.sitzungen ? "Quoten je Besuch einer Seite mit Kaufknopf." : `Quoten je Besuch einer Seite mit Kaufknopf (${anzahl(b)} von ${anzahl(k.sitzungen)} Besuchen).`;
}

/** Je Schritt die Quote des letzten gemessenen Schritts davor (null beim ersten), für Balken und Abbruch */
export function quoteDavor(k: SeitenKennzahlen): Record<FunnelSchrittId, number | null> {
  const out = {} as Record<FunnelSchrittId, number | null>;
  let vor: number | null = null;
  for (const s of FUNNEL_SCHRITTE) {
    out[s] = vor;
    const q = quoteVon(k, s);
    if (q !== null) vor = Math.max(0, Math.min(1, q));
  }
  return out;
}

export interface Abbruch {
  von: FunnelSchrittId;
  nach: FunnelSchrittId;
  /** Anteil, der zwischen den beiden Schritten verloren geht (0 bis 1) */
  anteil: number;
}

/**
 * Größter Abbruch zwischen zwei aufeinanderfolgenden, gemessenen Schritten (Quote gegen die Quote des Schritts davor,
 * beide je Besuch einer Seite mit Kaufknopf). Nicht gemessene Schritte werden übersprungen.
 * Abbrüche, deren voriger Schritt mindestens 30 Sitzungen hat, gehen vor: „1 von 1 steigt aus“ ist kein Befund.
 * Nur wenn kein Schritt so viele Sitzungen hat, zählt der größte Abbruch überhaupt (wie in der Seiten-Analyse).
 */
export function groessterAbbruch(k: SeitenKennzahlen): Abbruch | null {
  const kette = FUNNEL_SCHRITTE.filter((s) => quoteVon(k, s) !== null);
  for (const belastbar of [true, false]) {
    let best: Abbruch | null = null;
    for (let i = 1; i < kette.length; i++) {
      const von = kette[i - 1];
      const nach = kette[i];
      const a = quoteVon(k, von);
      const b = quoteVon(k, nach);
      const n = mengeVon(k, von);
      if (a === null || b === null || a <= 0 || n === null || n >= 30 !== belastbar) continue;
      const anteil = 1 - b / a;
      if (anteil > 0 && (!best || anteil > best.anteil)) best = { von, nach, anteil };
    }
    if (best) return best;
  }
  return null;
}

/**
 * Summe mehrerer Ausschnitte (ABO-Sammelkarte). Schritte nur, wenn jeder Teil sie misst; Quoten gewichtet nach den
 * Besuchen einer Seite mit Kaufknopf; Absprung gewichtet nach Sitzungen (ein Anteil lässt sich zurückrechnen);
 * Mediane bleiben leer.
 */
export function summieren(liste: SeitenKennzahlen[]): SeitenKennzahlen | null {
  if (!liste.length) return null;
  if (liste.length === 1) return liste[0];
  const sitzungen = liste.reduce((t, k) => t + k.sitzungen, 0);
  const schritte = Object.fromEntries(
    FUNNEL_SCHRITTE.map((s) => {
      const w = liste.map((k) => schrittWert(k, s));
      return [s, w.some((x) => x === null) ? null : w.reduce<number>((t, x) => t + (x ?? 0), 0)];
    })
  ) as SeitenKennzahlen["schritte"];
  const mitBasis = liste.every((k) => k.besucheMitKaufknopf !== null && k.besucheMitKaufknopf !== undefined);
  const besucheMitKaufknopf = mitBasis ? liste.reduce((t, k) => t + (k.besucheMitKaufknopf as number), 0) : null;
  const quoten = Object.fromEntries(
    QUOTEN_SCHRITTE.map((s) => {
      if (schritte[s] === null) return [s, null];
      // Teile ohne Besuch auf einer Seite mit Kaufknopf haben keine Quote und kein Gewicht
      const teile = liste.map((k) => ({ q: quoteWert(k, s), n: basisVon(k) ?? 0 })).filter((x) => x.n > 0);
      const n = teile.reduce((t, x) => t + x.n, 0);
      return [s, n > 0 && teile.every((x) => x.q !== null) ? teile.reduce((t, x) => t + (x.q as number) * x.n, 0) / n : null];
    })
  ) as SeitenKennzahlen["quoten"];
  const absprung = sitzungen > 0 && liste.every((k) => k.absprung !== null) ? liste.reduce((t, k) => t + (k.absprung as number) * k.sitzungen, 0) / sitzungen : null;
  return { sitzungen, besucheMitKaufknopf, schritte, quoten, absprung, scrollMedian: null, dauerMedian: null, ohneZustimmung: liste.reduce((t, k) => t + k.ohneZustimmung, 0) };
}

/** Alle Zeilen eines Baums, auch die Kinder */
export function alleZeilen(zeilen: FunnelZeile[]): FunnelZeile[] {
  const aus: FunnelZeile[] = [];
  const gehe = (l: FunnelZeile[]) => {
    for (const z of l) {
      aus.push(z);
      gehe(z.kinder);
    }
  };
  gehe(zeilen);
  return aus;
}

const anzeigenCache = new WeakMap<SeitenFunnelAnsicht, Map<string, FunnelZeile>>();

/** Anzeigen-Zeilen nach Meta-Anzeigen-ID */
export function anzeigenJeId(d: SeitenFunnelAnsicht): Map<string, FunnelZeile> {
  let m = anzeigenCache.get(d);
  if (!m) {
    m = new Map();
    for (const z of alleZeilen(d.baum)) if (z.ebene === "anzeige" && !m.has(z.key)) m.set(z.key, z);
    anzeigenCache.set(d, m);
  }
  return m;
}

export const zeilenSchluessel = (ebene: string, key: string) => `${ebene}:${key}`;

export function signaleJeZeile(signale: SeitenSignal[]): Map<string, SeitenSignal[]> {
  const m = new Map<string, SeitenSignal[]>();
  for (const s of signale) {
    const k = zeilenSchluessel(s.ebene, s.key);
    m.set(k, [...(m.get(k) ?? []), s]);
  }
  return m;
}

/** Mittlere Sitzungen je Tag im Zeitraum (Tage ohne Daten zählen mit null Sitzungen) */
export function sitzungenJeTag(d: SeitenFunnelAnsicht): number | null {
  const tage = d.zeitraum.tage;
  if (!tage) return null;
  return d.tage.reduce((t, x) => t + x.sitzungen, 0) / tage;
}

export const SIGNAL_SCHRITT: Record<SeitenSignal["art"], QuotenSchritt> = {
  verliert_vor_kaufblock: "kaufblock",
  verliert_vor_kaufbereich: "kaufbereich",
  kaufknopf_schwach: "kaufknopf",
  warenkorb_abbruch: "warenkorb",
  checkout_abbruch: "checkout",
  kauf_abbruch: "kauf",
};

export const URSACHE_LABEL: Record<SeitenSignal["ursache"], string> = {
  seite: "Seite",
  anzeige: "Anzeige",
};

// ─────────────── Formate ───────────────

const prozentFormat = new Intl.NumberFormat("de-DE", { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 });
const ganz = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 });
const pFormat = new Intl.NumberFormat("de-DE", { maximumSignificantDigits: 2 });

export function prozent(x: number | null | undefined): string | null {
  return x === null || x === undefined || Number.isNaN(x) ? null : prozentFormat.format(x);
}

export function anzahl(x: number | null | undefined): string | null {
  return x === null || x === undefined || Number.isNaN(x) ? null : ganz.format(x);
}

/** Scrolltiefe kommt in Prozent (0 bis 100) */
export function scrollTiefe(x: number | null | undefined): string | null {
  return x === null || x === undefined || Number.isNaN(x) ? null : `${ganz.format(x)} %`;
}

/** Anteil ohne Zustimmung an den Sitzungen */
export function ohneZustimmungAnteil(k: SeitenKennzahlen): number | null {
  return k.sitzungen > 0 ? k.ohneZustimmung / k.sitzungen : null;
}

export function sekunden(x: number | null | undefined): string | null {
  if (x === null || x === undefined || Number.isNaN(x)) return null;
  const s = Math.round(x);
  if (s < 60) return `${s} s`;
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} min`;
}

export function pWert(p: number): string {
  return p < 0.001 ? "p < 0,001" : `p = ${pFormat.format(p)}`;
}

/** Beleg eines Signals als ein Satz mit Zahlen */
export function belegText(s: SeitenSignal): string {
  const b = s.beleg;
  return `${prozent(b.quote)} gegen ${prozent(b.vergleich)} im Vergleich, ${anzahl(b.sitzungen)} gegen ${anzahl(b.sitzungenVergleich)} Sitzungen, ${pWert(b.p)}`;
}
