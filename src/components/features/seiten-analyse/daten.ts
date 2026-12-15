"use client";

/**
 * SEITEN-ANALYSE · Laden, Zeitraum, Rechnen, Formatieren (ohne Darstellung).
 *
 * Eine Antwort je Adresse (Kunde, Zeitraum, Filter). Beim Wechsel des Filters bleibt die letzte Antwort des Kunden
 * stehen, bis die neue da ist, damit die Seite nicht springt. Formate kommen aus dem Seiten-Funnel, damit beide
 * Bereiche dieselben Zahlen gleich schreiben.
 *
 * Keine erfundenen Zahlen: null bleibt null und wird leer gezeigt.
 */

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { ERGEBNISSE, type AnalyseFilter, type AufnahmeAntwort, type Ergebnis, type HeatmapAnsicht, type HeatmapArt, type HeatmapGeraet, type SeitenAnalyseAnsicht, type SitzungenAbfrage, type SitzungenAnsicht } from "@/types/seiten-analyse";
import { anzahl, prozent, tagVerschieben } from "../kampagnen-board/seiten-funnel/daten";

// ─────────────── Fragen (Reiter) ───────────────

export type Frage = "verlieren" | "kaeufer" | "klicks" | "lesetiefe" | "tempo" | "checkout" | "sitzungen" | "messung";

/** Reiter der Übersicht: der ganze Shop nach Fragen */
export const FRAGEN: readonly { id: Frage; label: string }[] = [
  { id: "verlieren", label: "Wo verliere ich?" },
  { id: "kaeufer", label: "Wer kauft?" },
  { id: "klicks", label: "Was wird geklickt?" },
  { id: "lesetiefe", label: "Wie weit wird gelesen?" },
  { id: "tempo", label: "Ist die Seite schnell?" },
  { id: "checkout", label: "Was passiert im Checkout?" },
  { id: "sitzungen", label: "Sitzungen ansehen" },
  { id: "messung", label: "Stimmt die Messung?" },
];

/**
 * Reiter im Steckbrief einer Seite: was nach Seitenverlauf, Befunden, Bildern, Klicks und Anzeigen noch zur Seite
 * gehört. Klicks und Anzeigen stehen dort als eigene Abschnitte und fehlen deshalb hier.
 */
export const FRAGEN_STECKBRIEF: readonly { id: Frage; label: string }[] = [
  { id: "kaeufer", label: "Wer kommt" },
  { id: "tempo", label: "Tempo" },
  { id: "lesetiefe", label: "Lesetiefe und Wege" },
  { id: "checkout", label: "Checkout" },
  { id: "sitzungen", label: "Sitzungen ansehen" },
  { id: "messung", label: "Messung" },
];

export function frageAus(x: string | null | undefined, liste: readonly { id: Frage }[] = FRAGEN): Frage {
  return liste.find((f) => f.id === x)?.id ?? liste[0].id;
}

// ─────────────── Gerät ───────────────

/** Gerät im Steckbrief: Handy, Desktop oder alle Geräte zusammen */
export type GeraetWahl = "handy" | "desktop" | "alle";
export const GERAET_WAHL: readonly (readonly [GeraetWahl, string])[] = [
  ["handy", "Handy"],
  ["desktop", "Desktop"],
  ["alle", "Alle"],
];
export function geraetAus(x: string | null | undefined): GeraetWahl {
  return x === "desktop" || x === "alle" ? x : "handy";
}
/** `$device_type` von PostHog zur Wahl; null bei „alle“ */
export const POSTHOG_GERAET: Record<GeraetWahl, string | null> = { handy: "Mobile", desktop: "Desktop", alle: null };
export const GERAET_NAME: Record<string, string> = { Mobile: "Handy", Desktop: "Desktop", Tablet: "Tablet", alle: "alle Geräte" };
export const geraetName = (g: string): string => GERAET_NAME[g] ?? g;

// ─────────────── Seit der letzten Änderung ───────────────

/** Zahlen des Steckbriefs: der ganze Zeitraum oder nur die Tage nach der letzten Änderung der Seite */
export type Seit = "zeitraum" | "aenderung";
export const SEIT_WAHL: readonly (readonly [Seit, string])[] = [
  ["aenderung", "seit der letzten Änderung"],
  ["zeitraum", "ganzer Zeitraum"],
];
export const seitAus = (x: string | null | undefined): Seit => (x === "aenderung" ? "aenderung" : "zeitraum");

// ─────────────── Zeitraum ───────────────

export type ZeitraumArt = "7" | "14" | "28" | "eigen";
export interface ZeitraumWahl {
  art: ZeitraumArt;
  von: string;
  bis: string;
}

export const ZEITRAUM_ARTEN: readonly (readonly [ZeitraumArt, string])[] = [
  ["7", "7 Tage"],
  ["14", "14 Tage"],
  ["28", "28 Tage"],
  ["eigen", "Eigener"],
];

const TAG_MUSTER = /^\d{4}-\d{2}-\d{2}$/;
export const istTag = (x: string | null | undefined): x is string => !!x && TAG_MUSTER.test(x);

/** Heute als JJJJ-MM-TT in der Zeitzone (Standard: die des Tagesreports) */
export function heuteIn(zeitzone = "Europe/Berlin"): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: zeitzone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

/**
 * Die n Tage bis heute, beide Tage eingeschlossen. Der laufende Tag gehört dazu: PostHog liefert ihn sofort, und
 * ohne ihn bliebe die Seite am ersten Tag nach dem Einbau leer.
 */
export function zeitraumFuer(art: Exclude<ZeitraumArt, "eigen">, heute = heuteIn()): ZeitraumWahl {
  const bis = heute;
  return { art, von: tagVerschieben(bis, -(Number(art) - 1)), bis };
}

/** Aus der Adresse: feste Länge oder eigener Zeitraum; ungültig fällt auf 7 Tage zurück */
export function zeitraumAus(tage: string | null, von: string | null, bis: string | null): ZeitraumWahl {
  if (tage === "7" || tage === "14" || tage === "28") return zeitraumFuer(tage);
  if (istTag(von) && istTag(bis) && von <= bis) return { art: "eigen", von, bis };
  return zeitraumFuer("7");
}

// ─────────────── Filter ───────────────

export const FILTER_LEER: AnalyseFilter = { seite: null, kennung: null, traffic: "alle", ergebnis: "alle" };

export const ergebnisAus = (x: string | null | undefined): Ergebnis => ERGEBNISSE.find((e) => e === x) ?? "alle";
export const ergebnisVon = (f: Pick<AnalyseFilter, "ergebnis">): Ergebnis => f.ergebnis ?? "alle";

export function filterAus(seite: string | null, kennung: string | null, traffic: string | null, ergebnis: string | null = null): AnalyseFilter {
  return { seite: seite?.trim() || null, kennung: kennung?.trim() || null, traffic: traffic === "anzeigen" || traffic === "ohne" ? traffic : "alle", ergebnis: ergebnisAus(ergebnis) };
}

export const filterAktiv = (f: AnalyseFilter) => !!f.seite || !!f.kennung || f.traffic !== "alle" || ergebnisVon(f) !== "alle";

/**
 * Farben des Vergleichs aus der Palette des Boards: Käufer im Ton der Reichweite, Nichtkäufer in Bernstein. Das Paar
 * bleibt auch bei Rot-Grün-Schwäche unterscheidbar. Die Farbe steht nie allein: an jeder Linie steht das Wort, die
 * Linie der Nichtkäufer ist zusätzlich gestrichelt.
 */
export const VERGLEICH_FARBE = { gekauft: "var(--wb-balken)", nicht_gekauft: "var(--wb-akzent-freigabe)" } as const;

export const TRAFFIC_LABEL: Record<AnalyseFilter["traffic"], string> = {
  alle: "Alle",
  anzeigen: "Anzeigen",
  ohne: "Ohne Anzeige",
};

// ─────────────── Laden ───────────────

export interface AnalyseLaden {
  daten: SeitenAnalyseAnsicht | null;
  laedt: boolean;
  fehler: string | null;
}

const LEER: AnalyseLaden = { daten: null, laedt: false, fehler: null };
const speicher = new Map<string, AnalyseLaden>();
const laufend = new Map<string, Promise<void>>();
const letzte = new Map<string, SeitenAnalyseAnsicht>();
const hoerer = new Set<() => void>();

function abonnieren(fn: () => void) {
  hoerer.add(fn);
  return () => {
    hoerer.delete(fn);
  };
}

function setzen(url: string, z: AnalyseLaden) {
  speicher.set(url, z);
  for (const h of hoerer) h();
}

const basis = (clientId: string) => `/api/clients/${encodeURIComponent(clientId)}/seiten-analyse`;

export function analysePfad(clientId: string, von: string, bis: string, f: AnalyseFilter, seit: Seit = "zeitraum"): string {
  const p = new URLSearchParams({ von, bis });
  if (f.seite) p.set("seite", f.seite);
  if (f.seite && seit === "aenderung") p.set("seit", "aenderung");
  if (f.kennung) p.set("kennung", f.kennung);
  if (f.traffic !== "alle") p.set("traffic", f.traffic);
  if (ergebnisVon(f) !== "alle") p.set("ergebnis", ergebnisVon(f));
  return `${basis(clientId)}?${p.toString()}`;
}

async function meldung(r: Response, rueckfall: string): Promise<string> {
  try {
    const j = (await r.json()) as { error?: unknown };
    if (typeof j.error === "string" && j.error.trim()) return j.error.trim();
  } catch {
    // keine lesbare Antwort
  }
  return `${rueckfall} (${r.status})`;
}

function laden(url: string, clientId: string, erzwingen = false): Promise<void> {
  const l = laufend.get(url);
  if (l) return erzwingen ? l.then(() => laden(url, clientId)) : l;
  const alt = speicher.get(url)?.daten ?? null;
  setzen(url, { daten: alt, laedt: true, fehler: null });
  const p = (async () => {
    try {
      const r = await fetch(url, { cache: "no-store" });
      if (!r.ok) throw new Error(await meldung(r, "Seiten-Analyse konnte nicht geladen werden"));
      const daten = (await r.json()) as SeitenAnalyseAnsicht;
      letzte.set(clientId, daten);
      setzen(url, { daten, laedt: false, fehler: null });
    } catch (e) {
      setzen(url, { daten: alt, laedt: false, fehler: e instanceof Error ? e.message : "Seiten-Analyse konnte nicht geladen werden." });
    } finally {
      laufend.delete(url);
    }
  })();
  laufend.set(url, p);
  return p;
}

/** Ansicht eines Kunden für Zeitraum und Filter; hält beim Nachladen die letzte Antwort des Kunden */
export function useSeitenAnalyse(clientId: string | null, von: string | null, bis: string | null, filter: AnalyseFilter, seit: Seit = "zeitraum") {
  const url = clientId && von && bis ? analysePfad(clientId, von, bis, filter, seit) : null;
  const zustand = useSyncExternalStore(
    abonnieren,
    () => (url ? speicher.get(url) ?? LEER : LEER),
    () => LEER
  );
  useEffect(() => {
    if (url && clientId && !speicher.has(url)) void laden(url, clientId);
  }, [url, clientId]);
  const neuLaden = useCallback(() => (url && clientId ? laden(url, clientId, true) : Promise.resolve()), [url, clientId]);
  const eigene = zustand.daten;
  const daten = eigene ?? (clientId && !zustand.fehler ? letzte.get(clientId) ?? null : null);
  return { daten, fehler: zustand.fehler, laedt: zustand.laedt || (!!url && !eigene && !zustand.fehler), neuLaden };
}

/** Alles Geladene eines Kunden neu laden (nach Verbinden und Import) */
export function analyseNeuLaden(clientId: string): Promise<void> {
  const praefix = `${basis(clientId)}?`;
  letzte.delete(clientId);
  return Promise.all([...speicher.keys()].filter((k) => k.startsWith(praefix)).map((k) => laden(k, clientId, true))).then(() => undefined);
}

export type SitzungenLaden = (abfrage: SitzungenAbfrage) => Promise<SitzungenAnsicht>;

/** Einzelne Sitzungen live aus PostHog */
export function sitzungenHolen(clientId: string): SitzungenLaden {
  return async (abfrage) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(abfrage)) if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
    const r = await fetch(`${basis(clientId)}/sitzungen?${p.toString()}`, { cache: "no-store" });
    if (!r.ok) throw new Error(await meldung(r, "Sitzungen konnten nicht geladen werden"));
    return (await r.json()) as SitzungenAnsicht;
  };
}

// ─────────────── Heatmap (live) ───────────────

export interface HeatmapLaden {
  daten: HeatmapAnsicht | null;
  laedt: boolean;
  fehler: string | null;
}

export interface HeatmapFrage {
  seite: string;
  von: string;
  bis: string;
  geraet: HeatmapGeraet;
  art: HeatmapArt;
  /** Ausschnitt über die Sitzungen: Anzeige, Traffic, Ergebnis */
  kennung?: string | null;
  traffic?: AnalyseFilter["traffic"];
  ergebnis?: Ergebnis;
}

export type HeatmapHolen = (frage: HeatmapFrage) => Promise<HeatmapAnsicht>;

/** Heatmap einer Seite live aus PostHog */
export function heatmapHolen(clientId: string): HeatmapHolen {
  return async (frage) => {
    const p = new URLSearchParams({ seite: frage.seite, von: frage.von, bis: frage.bis, geraet: frage.geraet, art: frage.art });
    if (frage.kennung) p.set("kennung", frage.kennung);
    if (frage.traffic && frage.traffic !== "alle") p.set("traffic", frage.traffic);
    if (frage.ergebnis && frage.ergebnis !== "alle") p.set("ergebnis", frage.ergebnis);
    const r = await fetch(`${basis(clientId)}/heatmap?${p.toString()}`, { cache: "no-store" });
    if (!r.ok) throw new Error(await meldung(r, "Heatmap konnte nicht geladen werden"));
    return (await r.json()) as HeatmapAnsicht;
  };
}

const heatmapSpeicher = new Map<string, Promise<HeatmapAnsicht>>();

/**
 * Heatmap für eine Frage, erst geladen, wenn `frage` gesetzt ist (die Ebene wird gewählt). Jede Frage wird je Sitzung
 * des Browsers einmal geholt; `neu` holt sie frisch.
 */
export function useHeatmap(holen: HeatmapHolen | undefined, schluessel: string, frage: HeatmapFrage | null): HeatmapLaden & { neu: () => void } {
  const key = frage ? `${schluessel}|${frage.seite}|${frage.von}|${frage.bis}|${frage.geraet}|${frage.art}|${frage.kennung ?? ""}|${frage.traffic ?? "alle"}|${frage.ergebnis ?? "alle"}` : null;
  const [stand, setStand] = useState<{ key: string | null; daten: HeatmapAnsicht | null; fehler: string | null }>({ key: null, daten: null, fehler: null });
  const [runde, setRunde] = useState(0);
  useEffect(() => {
    if (!key || !frage || !holen) return;
    let aktiv = true;
    let p = heatmapSpeicher.get(key);
    if (!p) {
      p = holen(frage);
      heatmapSpeicher.set(key, p);
    }
    p.then(
      (daten) => aktiv && setStand({ key, daten, fehler: null }),
      (e: unknown) => {
        heatmapSpeicher.delete(key);
        if (aktiv) setStand({ key, daten: null, fehler: e instanceof Error ? e.message : "Heatmap konnte nicht geladen werden." });
      }
    );
    return () => {
      aktiv = false;
    };
    // `frage` ist im Schlüssel enthalten
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, holen, runde]);
  const neu = useCallback(() => {
    if (key) heatmapSpeicher.delete(key);
    setRunde((n) => n + 1);
  }, [key]);
  if (!key) return { daten: null, laedt: false, fehler: null, neu };
  const passend = stand.key === key;
  return { daten: passend ? stand.daten : null, fehler: passend ? stand.fehler : null, laedt: !passend, neu };
}

// ─────────────── Live-Ansicht und Aufnahme ───────────────

/** Adresse der Live-Ansicht einer Seite; `runde` erzwingt einen neuen Abruf (das Dokument wird nie zwischengespeichert) */
export type LiveAdresse = (seite: string, geraet: HeatmapGeraet, runde: number) => string;
export function liveAdresse(clientId: string): LiveAdresse {
  return (seite, geraet, runde) => `${basis(clientId)}/live?${new URLSearchParams({ seite, geraet, r: String(runde) }).toString()}`;
}

/** Screenshot und Seitenkarte einer Zielseite aufnehmen; ohne `erzwingen` nur, wenn die Aufnahme fällig ist */
export type SeiteAufnehmen = (seite: string, erzwingen: boolean) => Promise<AufnahmeAntwort>;
export function seiteAufnehmen(clientId: string): SeiteAufnehmen {
  return async (seite, erzwingen) => {
    const r = await fetch(`${basis(clientId)}/aufnahme`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ seite, erzwingen }) });
    if (!r.ok) throw new Error(await meldung(r, "Die Seite konnte nicht aufgenommen werden"));
    return (await r.json()) as AufnahmeAntwort;
  };
}

// ─────────────── Screenshot ───────────────

export type ScreenshotAufnehmen = (url: string) => Promise<void>;

/** Vollseiten-Screenshot einer Zielseite im Handy-Format aufnehmen (Route des Kampagnen-Boards), dauert 20 bis 60 s */
export function screenshotAufnehmen(clientId: string): ScreenshotAufnehmen {
  return async (url) => {
    const r = await fetch(`/api/clients/${encodeURIComponent(clientId)}/kampagnen-board/funnel/screenshot`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url }) });
    if (!r.ok) throw new Error(await meldung(r, "Screenshot konnte nicht aufgenommen werden"));
  };
}

// ─────────────── Rechnen und Formate ───────────────

const eineStelle = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const zweiStellen = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const ganz = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 });

const fehlt = (x: number | null | undefined): x is null | undefined => x === null || x === undefined || Number.isNaN(x);

/** Millisekunden als Sekunden mit einer Stelle, unter einer Sekunde in ms */
export function millis(x: number | null | undefined): string | null {
  if (fehlt(x)) return null;
  return x < 1000 ? `${ganz.format(x)} ms` : `${eineStelle.format(x / 1000)} s`;
}

/** CLS ist eine Zahl ohne Einheit, zwei Stellen */
export function ohneEinheit(x: number | null | undefined): string | null {
  return fehlt(x) ? null : zweiStellen.format(x);
}

export interface Veraenderung {
  richtung: "mehr" | "weniger" | "gleich";
  text: string;
}

/** Anzahl gegen den Zeitraum davor, als Prozent der Veränderung */
export function veraenderungAnzahl(jetzt: number | null | undefined, vorher: number | null | undefined): Veraenderung | null {
  if (fehlt(jetzt) || fehlt(vorher) || vorher <= 0) return null;
  const d = (jetzt - vorher) / vorher;
  if (Math.abs(d) < 0.005) return { richtung: "gleich", text: `wie davor (${anzahl(vorher)})` };
  return { richtung: d > 0 ? "mehr" : "weniger", text: `${prozent(Math.abs(d))} ${d > 0 ? "mehr" : "weniger"} als davor (${anzahl(vorher)})` };
}

/** Quote gegen den Zeitraum davor, in Prozentpunkten */
export function veraenderungQuote(jetzt: number | null | undefined, vorher: number | null | undefined): Veraenderung | null {
  if (fehlt(jetzt) || fehlt(vorher)) return null;
  const punkte = (jetzt - vorher) * 100;
  if (Math.abs(punkte) < 0.05) return { richtung: "gleich", text: `wie davor (${prozent(vorher)})` };
  return { richtung: punkte > 0 ? "mehr" : "weniger", text: `${eineStelle.format(Math.abs(punkte))} Punkte ${punkte > 0 ? "mehr" : "weniger"} als davor (${prozent(vorher)})` };
}

/** Wochentag kurz und Tag: „Do, 25.09.“ */
export function tagKurz(t: string): string {
  const d = new Date(`${t}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return t;
  return `${d.toLocaleDateString("de-DE", { weekday: "short", timeZone: "UTC" })}, ${t.slice(8, 10)}.${t.slice(5, 7)}.`;
}

/** Beginn einer Sitzung: „25.09., 19:02“ in der Zeitzone der Verbindung */
export function beginnText(iso: string, zeitzone: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return d.toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: zeitzone });
  } catch {
    return d.toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  }
}

/** Adresse ohne Protokoll, für enge Stellen */
export function ohneProtokoll(url: string): string {
  return url.replace(/^https?:\/\//, "").replace(/\/$/, "");
}
