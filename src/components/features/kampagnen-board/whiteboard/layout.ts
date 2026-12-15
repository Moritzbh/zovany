/**
 * WHITEBOARD · Layout (rein, ohne React).
 *
 * Aus denselben Daten entsteht immer dasselbe Bild:
 * - Bereiche ohne gespeicherte Position stehen nebeneinander in fester Reihenfolge (BEREICHE), Breite und Höhe aus
 *   ihrem Inhalt.
 * - Elemente ohne gespeicherte Position landen im Raster ihres Bereichs: Kampagnen-Rahmen untereinander (sehr hohe
 *   Bereiche wie die Vergangenheit in mehreren Spalten, siehe `stapelRaster`), Karten (Creatives, Vorbilder, Ideen)
 *   zeilenweise. Plätze, auf denen schon ein gespeichertes Element liegt, werden
 *   übersprungen.
 * - Ein Kampagnen-Rahmen ordnet seine Ad Sets untereinander und darin die Anzeigen nebeneinander an (wie in Meta:
 *   Kampagne, Ad Set, Anzeige). Nur der Rahmen hat eine Position, die Anzeigen darin nicht. Bei ABO-Tests stehen
 *   Ad Sets mit gemeinsamen Creatives als eine Zeile mit einer Sammelkarte je Creative (siehe eintraege.ts).
 * - Funnel-Zeilen haben nie eine eigene Position: sie stehen immer untereinander im Bereich „Funnel“ und wandern mit
 *   ihm.
 *
 * Alle Maße in Board-Pixeln (Zoom 1).
 */

import type { KampagneAnsicht } from "@/types/kampagnen-board";
import { BEREICHE, type Bereich, type KartePosition, type KartenTyp } from "@/types/whiteboard";
import { kompaktZeile, zeilenBauen, type RahmenZeile } from "./eintraege";

export interface Platz {
  x: number;
  y: number;
  b: number;
  h: number;
}

// ─────────────── Maße ───────────────

/** Feste Kartengrößen, damit das Raster ohne Messen stimmt */
export const GROESSE = {
  anzeige: { b: 300, h: 640 },
  creative: { b: 320, h: 780 },
  vorbild: { b: 280, h: 660 },
  idee: { b: 280, h: 320 },
  notiz: { b: 240, h: 190 },
} as const;

/** Bereich: Innenabstand, Kopf (Miro-Header), Abstand zwischen Bereichen */
export const BEREICH = {
  rand: 40,
  kopfOben: 24,
  kopfHoehe: 136,
  /** Oberkante des Inhalts relativ zum Bereich */
  inhaltOben: 24 + 136 + 40,
  abstand: 160,
  luecke: 32,
  /** Platz für den Hinweis, wenn der Bereich leer ist */
  leerHoehe: 180,
  /** Gruppen im Freigabe-Bereich: Überschrift, Abstand zwischen den Gruppen, Platz für „nichts offen“ */
  gruppeKopf: 64,
  gruppeAbstand: 56,
  gruppeLeer: 56,
} as const;

/** Kampagnen-Rahmen und Ad-Set-Unterrahmen */
export const RAHMEN = {
  kRand: 24,
  kKopf: 104,
  sRand: 20,
  sKopf: 76,
  anzeigeLuecke: 20,
  setLuecke: 24,
  maxSpalten: 4,
  /** Ad Set ohne Anzeigen */
  leerHoehe: 96,
  /** Mindestbreite eines Ad Sets: zwei Anzeigen, damit Rahmen ruhig untereinander stehen */
  minSpalten: 2,
} as const;

/**
 * Funnel-Zeile: Kopf, dann von links nach rechts Anzeigen-Stapel, Zielseite im Handy-Format, Folgeschritte und eine
 * leere Karte zum Anlegen des nächsten Schritts, jeweils mit Pfeil dazwischen.
 */
export const FUNNEL = {
  rand: 24,
  kopf: 76,
  /** Abstand zwischen Kopf und Bildern */
  oben: 16,
  stapel: 232,
  pfeil: 72,
  seite: 260,
  seiteBild: 520,
  schritt: 220,
  schrittBild: 440,
  neu: 180,
  /** Platz unter den Bildern für Name, Link und Knopf */
  unten: 112,
  h: 76 + 16 + 520 + 112 + 24,
} as const;

export function funnelBreite(schritte: number): number {
  return 2 * FUNNEL.rand + FUNNEL.stapel + FUNNEL.pfeil + FUNNEL.seite + schritte * (FUNNEL.pfeil + FUNNEL.schritt) + FUNNEL.pfeil + FUNNEL.neu;
}

/** Rasterspalten, wenn der Bereich noch keine eigene Breite hat */
const STANDARD_SPALTEN: Record<Bereich, number> = { freigabe: 2, live: 1, geplant: 1, funnel: 1, vergangenheit: 1, ideen: 3, inspiration: 3 };

/** Welche Bereiche Rahmen stapeln und welche Karten im Raster zeigen */
export const STAPEL_BEREICHE: readonly Bereich[] = ["live", "geplant", "funnel", "vergangenheit"];

// ─────────────── Kampagnen-Rahmen ───────────────

export interface AnzeigePlatz {
  key: string;
  x: number;
  y: number;
}

export interface ZeilenPlatz extends Platz {
  zeile: RahmenZeile;
  spalten: number;
  anzeigen: AnzeigePlatz[];
}

export interface RahmenLayout {
  b: number;
  h: number;
  zeilen: ZeilenPlatz[];
}

function zeilenMasse(z: RahmenZeile): { b: number; h: number; spalten: number } {
  // Zugeklappt: eine Kachel „+ n weitere“ hinter den gezeigten Creatives
  const n = z.eintraege.length + (z.alle && z.alle.length > z.eintraege.length ? 1 : 0);
  const spalten = Math.max(1, Math.min(RAHMEN.maxSpalten, n));
  const breitenSpalten = Math.max(spalten, RAHMEN.minSpalten);
  const b = 2 * RAHMEN.sRand + breitenSpalten * GROESSE.anzeige.b + (breitenSpalten - 1) * RAHMEN.anzeigeLuecke;
  const zeilen = Math.ceil(n / spalten);
  const inhalt = n ? zeilen * GROESSE.anzeige.h + (zeilen - 1) * RAHMEN.anzeigeLuecke : RAHMEN.leerHoehe;
  return { b, h: RAHMEN.sKopf + inhalt + RAHMEN.sRand, spalten };
}

/**
 * Rahmen einer Kampagne: Zeilen (Ad Sets oder ABO-Test) untereinander, Anzeigen darin in Reihen zu höchstens vier.
 * `kompakt`: nur eine Reihe mit den ersten Creatives (beendete Kampagnen, bis man die Struktur aufklappt).
 */
export function rahmenLayout(k: KampagneAnsicht, kompakt = false): RahmenLayout {
  const zeilen = kompakt && k.adsets.length ? [kompaktZeile(k)] : zeilenBauen(k);
  const masse = zeilen.map(zeilenMasse);
  const innenB = Math.max(2 * RAHMEN.sRand + RAHMEN.minSpalten * GROESSE.anzeige.b + (RAHMEN.minSpalten - 1) * RAHMEN.anzeigeLuecke, ...masse.map((m) => m.b));
  let y = RAHMEN.kKopf;
  const plaetze: ZeilenPlatz[] = zeilen.map((z, i) => {
    const m = masse[i];
    const platz: ZeilenPlatz = {
      zeile: z,
      x: RAHMEN.kRand,
      y,
      b: innenB,
      h: m.h,
      spalten: m.spalten,
      anzeigen: z.eintraege.map((e, j) => ({
        key: e.key,
        x: RAHMEN.sRand + (j % m.spalten) * (GROESSE.anzeige.b + RAHMEN.anzeigeLuecke),
        y: RAHMEN.sKopf + Math.floor(j / m.spalten) * (GROESSE.anzeige.h + RAHMEN.anzeigeLuecke),
      })),
    };
    y += m.h + RAHMEN.setLuecke;
    return platz;
  });
  const inhaltUnten = plaetze.length ? y - RAHMEN.setLuecke : y + RAHMEN.leerHoehe;
  return { b: innenB + 2 * RAHMEN.kRand, h: inhaltUnten + RAHMEN.kRand, zeilen: plaetze };
}

// ─────────────── Board ───────────────

/** Ein Element auf der Fläche, das eine Position hat (Rahmen oder Karte) */
export interface Element {
  schluessel: string;
  /** funnel: Zeile im Bereich Funnel, ohne eigene gespeicherte Position */
  typ: Exclude<KartenTyp, "bereich"> | "funnel";
  /** Bereich für die automatische Platzierung; null bei freien Notizen */
  bereich: Bereich | null;
  /** Nur Freigabe: 0 wartet auf Freigabe, 1 freigegeben und noch nicht hochgeladen */
  gruppe?: 0 | 1;
  b: number;
  h: number;
}

/** Überschrift einer Gruppe im Bereich, y relativ zur Oberkante des Bereichs */
export interface GruppenKopf {
  gruppe: 0 | 1;
  y: number;
  anzahl: number;
}

export interface BoardLayout {
  bereiche: Record<Bereich, Platz & { minB: number; minH: number; gruppen: GruppenKopf[] }>;
  elemente: Map<string, Platz>;
}

function schneidet(a: Platz, b: Platz, toleranz = 1): boolean {
  return a.x < b.x + b.b - toleranz && b.x < a.x + a.b - toleranz && a.y < b.y + b.h - toleranz && b.y < a.y + a.h - toleranz;
}

/** Ab dieser Höhe verteilt sich ein Stapel-Bereich auf mehrere Spalten, damit er kein endloser Streifen wird */
const STAPEL_MAX_HOEHE = 9000;
/** Abstand zwischen den Spalten eines Stapel-Bereichs */
const STAPEL_SPALTEN_LUECKE = 2 * BEREICH.luecke;

/**
 * Spalten eines Stapel-Bereichs: eine, solange er niedrig bleibt; sonst so viele, dass der Bereich ungefähr so breit
 * wie hoch wird. Jede Spalte ist so breit wie das breiteste Element.
 */
export function stapelRaster(liste: { b: number; h: number }[]): { spalten: number; spalteB: number } {
  const spalteB = Math.max(2 * RAHMEN.kRand + 2 * RAHMEN.sRand + RAHMEN.minSpalten * GROESSE.anzeige.b + RAHMEN.anzeigeLuecke, ...liste.map((e) => e.b));
  const summe = liste.reduce((s, e) => s + e.h + BEREICH.luecke, 0);
  if (summe <= STAPEL_MAX_HOEHE) return { spalten: 1, spalteB };
  return { spalten: Math.max(2, Math.min(liste.length, Math.round(Math.sqrt(summe / spalteB)))), spalteB };
}

/** Mauerwerk: jedes Element in die gerade kürzeste Spalte; liefert die Spalte je Element und die Höhe je Spalte */
function mauerwerk(liste: { h: number }[], spalten: number): { spalte: number[]; hoehen: number[] } {
  const hoehen = Array.from({ length: spalten }, () => 0);
  const spalte = liste.map((e) => {
    const i = hoehen.indexOf(Math.min(...hoehen));
    hoehen[i] += e.h + BEREICH.luecke;
    return i;
  });
  return { spalte, hoehen: hoehen.map((h) => Math.max(0, h - BEREICH.luecke)) };
}

function standardGroesse(bereich: Bereich, liste: Element[]): { b: number; h: number } {
  const L = BEREICH.luecke;
  if (STAPEL_BEREICHE.includes(bereich)) {
    const { spalten, spalteB } = stapelRaster(liste);
    const hoehe = liste.length ? Math.max(...mauerwerk(liste, spalten).hoehen) : BEREICH.leerHoehe;
    return { b: spalten * spalteB + (spalten - 1) * STAPEL_SPALTEN_LUECKE + 2 * BEREICH.rand, h: BEREICH.inhaltOben + hoehe + BEREICH.rand };
  }
  const karte = bereich === "freigabe" ? GROESSE.creative : bereich === "inspiration" ? GROESSE.vorbild : GROESSE.idee;
  const spalten = STANDARD_SPALTEN[bereich];
  const zeilen = Math.ceil(liste.length / spalten);
  // Freigabe wächst beim Platzieren mit ihren Gruppen, hier nur die Mindesthöhe
  const hoehe = zeilen && bereich !== "freigabe" ? zeilen * karte.h + (zeilen - 1) * L : BEREICH.leerHoehe;
  return { b: 2 * BEREICH.rand + spalten * karte.b + (spalten - 1) * L, h: BEREICH.inhaltOben + hoehe + BEREICH.rand };
}

function rasterSpalten(bereich: Platz, groesse: { b: number }): number {
  return Math.max(1, Math.floor((bereich.b - 2 * BEREICH.rand + BEREICH.luecke) / (groesse.b + BEREICH.luecke)));
}

/** Nächster freier Rasterplatz in einem Bereich (zeilenweise ab `oben`, ohne Überlappung mit `belegt`) */
export function freierRasterPlatz(bereich: Platz, groesse: { b: number; h: number }, belegt: Platz[], oben = bereich.y + BEREICH.inhaltOben): Platz {
  const L = BEREICH.luecke;
  const spalten = rasterSpalten(bereich, groesse);
  for (let i = 0; i < 2000; i++) {
    const p: Platz = {
      x: bereich.x + BEREICH.rand + (i % spalten) * (groesse.b + L),
      y: oben + Math.floor(i / spalten) * (groesse.h + L),
      b: groesse.b,
      h: groesse.h,
    };
    if (!belegt.some((o) => schneidet(p, o))) return p;
  }
  return { x: bereich.x + BEREICH.rand, y: bereich.y + bereich.h + L, b: groesse.b, h: groesse.h };
}

/** Nächster freier Platz in einer Spalte eines Stapel-Bereichs: untereinander, an gespeicherten Rahmen vorbei */
function freierStapelPlatz(x: number, cursor: number, groesse: { b: number; h: number }, belegt: Platz[]): Platz {
  let y = cursor;
  for (let i = 0; i < 500; i++) {
    const p: Platz = { x, y, b: groesse.b, h: groesse.h };
    const treffer = belegt.filter((o) => schneidet(p, o));
    if (!treffer.length) return p;
    y = Math.max(...treffer.map((o) => o.y + o.h)) + BEREICH.luecke;
  }
  return { x, y, b: groesse.b, h: groesse.h };
}

/**
 * Das ganze Board: Bereiche und Elemente mit ihren Plätzen.
 * `gespeichert`: Positionen je Schlüssel (Bereiche als `bereich:<name>`).
 */
export function layoutRechnen(elemente: Element[], gespeichert: Map<string, KartePosition>): BoardLayout {
  const jeBereich = new Map<Bereich, Element[]>(BEREICHE.map((b) => [b, []]));
  for (const e of elemente) if (e.bereich) jeBereich.get(e.bereich)!.push(e);

  // Grundplatz je Bereich: gespeichert oder nebeneinander
  const basis = new Map<Bereich, Platz>();
  let x = 0;
  for (const b of BEREICHE) {
    const std = standardGroesse(b, jeBereich.get(b)!);
    const g = gespeichert.get(`bereich:${b}`);
    basis.set(b, { x: g ? g.x : x, y: g ? g.y : 0, b: g?.breite ?? std.b, h: g?.hoehe ?? std.h });
    x += std.b + BEREICH.abstand;
  }

  // Gespeicherte Elemente belegen ihren Platz
  const plaetze = new Map<string, Platz>();
  const belegt: Platz[] = [];
  for (const e of elemente) {
    const g = e.typ === "funnel" ? undefined : gespeichert.get(e.schluessel);
    if (!g) continue;
    const p = { x: g.x, y: g.y, b: e.b, h: e.h };
    plaetze.set(e.schluessel, p);
    belegt.push(p);
  }

  const bereiche = {} as BoardLayout["bereiche"];
  let freieNotizY = 0;
  for (const b of BEREICHE) {
    const grund = basis.get(b)!;
    let rechts = grund.x + grund.b;
    let unten = grund.y + grund.h;
    let minB = 2 * BEREICH.rand + 200;
    let minH = BEREICH.inhaltOben + BEREICH.rand + 80;
    const wachsen = (rechtsNeu: number, untenNeu: number) => {
      rechts = Math.max(rechts, rechtsNeu + BEREICH.rand);
      unten = Math.max(unten, untenNeu + BEREICH.rand);
      minB = Math.max(minB, rechtsNeu + BEREICH.rand - grund.x);
      minH = Math.max(minH, untenNeu + BEREICH.rand - grund.y);
    };
    const setzen = (e: Element, p: Platz) => {
      plaetze.set(e.schluessel, p);
      belegt.push(p);
      // Automatisch platzierte Elemente bleiben im Bereich: er wächst mit
      wachsen(p.x + p.b, p.y + p.h);
    };
    const liste = jeBereich.get(b)!;
    const gruppen: GruppenKopf[] = [];

    if (b === "freigabe" && liste.length) {
      // Zwei Gruppen untereinander: wartet auf Freigabe, darunter freigegeben und noch nicht hochgeladen
      let oben = grund.y + BEREICH.inhaltOben;
      for (const g of [0, 1] as const) {
        const teil = liste.filter((e) => (e.gruppe ?? 0) === g);
        if (g === 1 && !teil.length) break;
        gruppen.push({ gruppe: g, y: oben - grund.y, anzahl: teil.length });
        const start = oben + BEREICH.gruppeKopf;
        let ende = start + (teil.length ? 0 : BEREICH.gruppeLeer);
        const auto = teil.filter((e) => !plaetze.has(e.schluessel));
        if (auto.length) {
          const spalten = rasterSpalten(grund, GROESSE.creative);
          ende = Math.max(ende, start + Math.ceil(auto.length / spalten) * (GROESSE.creative.h + BEREICH.luecke) - BEREICH.luecke);
        }
        for (const e of auto) {
          const p = freierRasterPlatz(grund, e, belegt, start);
          setzen(e, p);
          ende = Math.max(ende, p.y + p.h);
        }
        wachsen(grund.x + BEREICH.rand, ende);
        oben = ende + BEREICH.gruppeAbstand;
      }
    } else if (STAPEL_BEREICHE.includes(b)) {
      // Spalten nebeneinander, jedes Element in die gerade kürzeste; eine gespeicherte Breite begrenzt die Spalten
      const raster = stapelRaster(liste);
      const passen = Math.max(1, Math.floor((grund.b - 2 * BEREICH.rand + STAPEL_SPALTEN_LUECKE) / (raster.spalteB + STAPEL_SPALTEN_LUECKE)));
      const spalten = Math.min(raster.spalten, passen);
      const cursor = Array.from({ length: spalten }, () => grund.y + BEREICH.inhaltOben);
      for (const e of liste) {
        if (plaetze.has(e.schluessel)) continue;
        const i = cursor.indexOf(Math.min(...cursor));
        const p = freierStapelPlatz(grund.x + BEREICH.rand + i * (raster.spalteB + STAPEL_SPALTEN_LUECKE), cursor[i], e, belegt);
        cursor[i] = p.y + p.h + BEREICH.luecke;
        setzen(e, p);
      }
    } else {
      for (const e of liste) {
        if (plaetze.has(e.schluessel)) continue;
        setzen(e, freierRasterPlatz(grund, e, belegt));
      }
    }
    bereiche[b] = { x: grund.x, y: grund.y, b: rechts - grund.x, h: unten - grund.y, minB, minH, gruppen };
  }

  // Elemente ohne Bereich und ohne Position (sollte es nicht geben): links neben das Board
  for (const e of elemente) {
    if (plaetze.has(e.schluessel)) continue;
    plaetze.set(e.schluessel, { x: -e.b - BEREICH.abstand, y: freieNotizY, b: e.b, h: e.h });
    freieNotizY += e.h + BEREICH.luecke;
  }

  return { bereiche, elemente: plaetze };
}

/** Umschließendes Rechteck */
export function umschliessend(plaetze: Platz[]): Platz | null {
  if (!plaetze.length) return null;
  const x = Math.min(...plaetze.map((p) => p.x));
  const y = Math.min(...plaetze.map((p) => p.y));
  const r = Math.max(...plaetze.map((p) => p.x + p.b));
  const u = Math.max(...plaetze.map((p) => p.y + p.h));
  return { x, y, b: r - x, h: u - y };
}

/**
 * Anfangsansicht: das Rechteck in der Breite einpassen (höchstens Zoom 1). Passt es auch in der Höhe, mittig,
 * sonst oben ausgerichtet, damit die Köpfe der Bereiche zu sehen sind.
 */
export function einpassen(r: Platz, breite: number, hoehe: number, minZoom: number, rand = 24, oben = 72): { x: number; y: number; zoom: number } {
  const zoom = Math.max(minZoom, Math.min(1, (breite - 2 * rand) / Math.max(1, r.b)));
  const x = (breite - r.b * zoom) / 2 - r.x * zoom;
  const hoeheAufSchirm = r.h * zoom;
  // `oben`: Platz für die Werkzeugleiste, damit sie die Köpfe der Bereiche nicht verdeckt
  const y = hoeheAufSchirm + oben + rand <= hoehe ? oben + (hoehe - oben - rand - hoeheAufSchirm) / 2 - r.y * zoom : oben - r.y * zoom;
  return { x, y, zoom };
}
