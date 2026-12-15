/**
 * SEITEN-ANALYSE · Seitenverlauf: Rechnen ohne Darstellung (rein, getestet).
 *
 * Die Seite wird als Rechteck im Verhältnis des Fensters gezeichnet: ein Bildschirm ist `jeBildschirm` Pixel hoch und
 * `breite` Pixel breit. Bis zur Grenze ist die Zeichnung maßstäblich, der Rest der Seite liegt gestaucht darunter
 * (`restHoehe`), damit der Anfang mit Kaufblock und Kaufknopf lesbar bleibt. Die Grenze liegt hinter dem Kaufknopf,
 * solange das Budget reicht.
 */

import type { SeitenverlaufGeraet } from "@/types/seiten-analyse";

/** Höhe eines Bildschirms in der Zeichnung, höchstens und mindestens */
export const BILDSCHIRM_MAX = 190;
export const BILDSCHIRM_MIN = 72;
/** Höhe des gestauchten Rests */
export const REST_MIN = 56;
export const REST_MAX = 120;
/** Verhältnis Breite zu Höhe, wenn die Fensterbreite fehlt: das Handy des Screenshots im Kampagnen-Board (390 × 844) */
export const HANDY_VERHAELTNIS = 390 / 844;

export interface Geometrie {
  /** Höhe der ganzen Zeichnung in Pixeln */
  hoehe: number;
  /** Breite des Seitenrechtecks in Pixeln */
  breite: number;
  /** Pixel je Bildschirm im maßstäblichen Teil */
  jeBildschirm: number;
  /** Länge der Seite in Bildschirmen */
  bildschirme: number;
  /** Bis zu so vielen Bildschirmen ist die Zeichnung maßstäblich; null = die ganze Seite */
  grenze: number | null;
  /** Höhe des gestauchten Rests in Pixeln, 0 ohne Stauchung */
  restHoehe: number;
}

export interface GeometrieEingabe {
  seitenHoehe: number;
  fensterHoehe: number;
  fensterBreite: number | null;
  /** Oberkante des Kaufknopfs in CSS-Pixeln, null ohne Position */
  knopfOben: number | null;
  /** Höhe, die der maßstäbliche Teil höchstens einnimmt */
  budget: number;
  /** größte Breite des Seitenrechtecks */
  maxBreite: number;
  /** Höhe eines Bildschirms höchstens; ohne Angabe BILDSCHIRM_MAX. Die große Ansicht setzt die Fensterhöhe selbst. */
  maxBildschirm?: number;
}

export function geometrie(e: GeometrieEingabe): Geometrie | null {
  if (!(e.seitenHoehe > 0) || !(e.fensterHoehe > 0)) return null;
  const bildschirme = Math.max(1, e.seitenHoehe / e.fensterHoehe);
  const verhaeltnis = e.fensterBreite && e.fensterBreite > 0 ? e.fensterBreite / e.fensterHoehe : HANDY_VERHAELTNIS;
  const ziel = e.knopfOben !== null ? e.knopfOben / e.fensterHoehe + 0.75 : 3;
  let zone = Math.min(bildschirme, Math.max(2, ziel));
  const jeBildschirm = Math.max(BILDSCHIRM_MIN, Math.min(e.maxBildschirm ?? BILDSCHIRM_MAX, e.maxBreite / verhaeltnis, e.budget / zone));
  if (zone * jeBildschirm > e.budget) zone = Math.max(1, e.budget / jeBildschirm);
  const gestaucht = bildschirme > zone + 0.05;
  if (!gestaucht) zone = bildschirme;
  const restHoehe = gestaucht ? Math.max(REST_MIN, Math.min(REST_MAX, (bildschirme - zone) * jeBildschirm * 0.12)) : 0;
  return {
    hoehe: Math.round(zone * jeBildschirm + restHoehe),
    breite: Math.round(jeBildschirm * verhaeltnis),
    jeBildschirm,
    bildschirme,
    grenze: gestaucht ? zone : null,
    restHoehe,
  };
}

/** Höhe in der Zeichnung für eine Tiefe in Bildschirmen */
export function yFuer(g: Geometrie, tiefe: number): number {
  const b = Math.max(0, Math.min(g.bildschirme, tiefe));
  if (g.grenze === null || b <= g.grenze) return b * g.jeBildschirm;
  return g.grenze * g.jeBildschirm + ((b - g.grenze) / (g.bildschirme - g.grenze)) * g.restHoehe;
}

export interface KurvenPunkt {
  /** Tiefe in Bildschirmen */
  bildschirme: number;
  /** Anteil der Sitzungen, die mindestens so tief kamen, 0 bis 1 */
  anteil: number;
}

/**
 * Punkte der Erreichenskurve: die feine Kurve je halbem Bildschirm, die Kurve in 5-Prozent-Schritten der Seite und die
 * Höhen von Kaufblock und Kaufknopf, nach Tiefe sortiert. Den ersten Bildschirm sieht jede Sitzung. Die Kurve fällt
 * nie wieder an: ein Punkt liegt höchstens so hoch wie der davor.
 */
export function kurvenPunkte(d: Pick<SeitenverlaufGeraet, "erreicht" | "erreichtJeBildschirm" | "bisKaufknopf" | "bisKaufblock">, bildschirme: number): KurvenPunkt[] {
  if (!d.erreicht.length) return [];
  const m = new Map<number, number>();
  const setze = (b: number, anteil: number) => {
    const k = Math.round(Math.max(0, Math.min(bildschirme, b)) * 1000) / 1000;
    m.set(k, Math.min(m.get(k) ?? 1, Math.max(0, Math.min(1, anteil))));
  };
  setze(0, 1);
  setze(Math.min(1, bildschirme), 1);
  for (const p of d.erreichtJeBildschirm) setze(p.bildschirme, p.anteil);
  for (const p of d.erreicht) {
    const b = (p.tiefe / 100) * bildschirme;
    if (b > 1) setze(b, p.anteil);
  }
  for (const p of [d.bisKaufblock, d.bisKaufknopf]) if (p) setze((p.tiefe / 100) * bildschirme, p.anteil);
  const punkte = [...m.entries()].map(([b, anteil]) => ({ bildschirme: b, anteil })).sort((a, b) => a.bildschirme - b.bildschirme);
  let bisher = 1;
  for (const p of punkte) {
    p.anteil = Math.min(bisher, p.anteil);
    bisher = p.anteil;
  }
  return punkte;
}

/** Tiefe, bis zu der mindestens die Hälfte der Sitzungen kam: der tiefste Punkt mit Anteil ab 0,5. null ohne Kurve. */
export function halbeTiefe(punkte: KurvenPunkt[]): number | null {
  let tiefe: number | null = null;
  for (const p of punkte) if (p.anteil >= 0.5) tiefe = p.bildschirme;
  return tiefe;
}

/**
 * Große Ansicht: die ganze Seite maßstäblich in der Breite `breite`, ohne Stauchung. Ein CSS-Pixel der Seite ist
 * `breite / fensterBreite` Pixel der Zeichnung; fehlt die Fensterbreite, gilt das Handy des Screenshots.
 */
export function geometrieGross(e: { seitenHoehe: number; fensterHoehe: number; fensterBreite: number | null; breite: number }): Geometrie | null {
  if (!(e.seitenHoehe > 0) || !(e.fensterHoehe > 0) || !(e.breite > 0)) return null;
  const verhaeltnis = e.fensterBreite && e.fensterBreite > 0 ? e.fensterBreite / e.fensterHoehe : HANDY_VERHAELTNIS;
  const jeBildschirm = e.breite / verhaeltnis;
  const bildschirme = Math.max(1, e.seitenHoehe / e.fensterHoehe);
  return { hoehe: Math.round(bildschirme * jeBildschirm), breite: Math.round(e.breite), jeBildschirm, bildschirme, grenze: null, restHoehe: 0 };
}

/**
 * Kompakte Ansicht: die ganze Seite in einem Maßstab, ohne gestauchten Rest. So liegt jeder Punkt der Kurve an seiner
 * Höhe, auch auf langen Seiten, und die Fläche kann nie als ein Block über einem abgeschnittenen Anfang stehen. Das
 * Rechteck der Seite bleibt mindestens `minBreite` breit, damit es auf langen Seiten sichtbar bleibt.
 */
export function geometrieGanz(e: { seitenHoehe: number; fensterHoehe: number; fensterBreite: number | null; budget: number; maxBreite: number; minBreite: number; minHoehe?: number }): Geometrie | null {
  if (!(e.seitenHoehe > 0) || !(e.fensterHoehe > 0) || !(e.budget > 0)) return null;
  const bildschirme = Math.max(1, e.seitenHoehe / e.fensterHoehe);
  const verhaeltnis = e.fensterBreite && e.fensterBreite > 0 ? e.fensterBreite / e.fensterHoehe : HANDY_VERHAELTNIS;
  const hoehe = Math.max(e.minHoehe ?? 0, Math.min(e.budget, bildschirme * BILDSCHIRM_MAX));
  const jeBildschirm = hoehe / bildschirme;
  return { hoehe: Math.round(hoehe), breite: Math.round(Math.max(e.minBreite, Math.min(e.maxBreite, jeBildschirm * verhaeltnis))), jeBildschirm, bildschirme, grenze: null, restHoehe: 0 };
}

/** Deckkraft einer Stelle der Heatmap nach ihrer Anzahl: Wurzel, damit wenige Klicks sichtbar bleiben; 0,14 bis 0,6, damit die Seite darunter lesbar bleibt */
export function heatDeckkraft(anzahl: number, max: number): number {
  if (!(anzahl > 0) || !(max > 0)) return 0;
  return Math.round((0.14 + 0.46 * Math.sqrt(Math.min(1, anzahl / max))) * 100) / 100;
}

/** Marken der Achse: ganze Bildschirme, bei langen Seiten in größeren Schritten, höchstens rund acht */
export function achsenMarken(g: Geometrie): number[] {
  const ende = Math.floor(g.bildschirme + 1e-9);
  const out: number[] = [];
  const bis = g.grenze === null ? ende : Math.floor(g.grenze + 1e-9);
  // in der großen Ansicht trägt die Höhe jede Marke, in der kleinen höchstens rund acht
  const platz = Math.max(1, Math.floor((bis * g.jeBildschirm) / 44));
  const schritt = g.jeBildschirm >= 300 ? 1 : bis > Math.min(8, platz) ? Math.ceil(bis / Math.min(8, platz)) : 1;
  for (let b = 1; b <= bis; b += schritt) out.push(b);
  return out;
}
