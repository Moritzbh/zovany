/**
 * Auswahl und Reihenfolge der Creatives (Stufe, Status, Format, Sortierung). Gemeinsam für die Seite „Creatives“ und
 * die Snapshots, damit ein geteilter Link genau das zeigt, was beim Teilen zu sehen war.
 */

import type { CreativeStufe, CreativeZeile, CreativeZeitraum } from "@/types/creatives";

export const STUFEN = ["alle", "neu", "test", "skaliert", "winner"] as const;
export type StufenFilter = (typeof STUFEN)[number];
export const STUFEN_TEXT: Record<StufenFilter, string> = { alle: "Alle", neu: "Neu", test: "Im Test", skaliert: "Skaliert", winner: "Winner" };

export const STATUS = ["alle", "aktiv", "ermuedet"] as const;
export type StatusFilter = (typeof STATUS)[number];
export const STATUS_TEXT: Record<StatusFilter, string> = { alle: "Aktiv und pausiert", aktiv: "Nur aktive", ermuedet: "Ermüdet" };

export const FORMATE = ["alle", "video", "bild"] as const;
export type FormatFilter = (typeof FORMATE)[number];
export const FORMAT_TEXT: Record<FormatFilter, string> = { alle: "Alle Formate", video: "Video", bild: "Bild und Karussell" };

export const SORT_FELDER = ["spend", "stufe", "cpa", "roas", "db2", "hook", "watch", "click", "convert", "profit"] as const;
export type SortFeld = (typeof SORT_FELDER)[number];
/** Erster Klick: was „besser“ heißt, steht oben (niedriger CPA, hoher Rest) */
export const AUFSTEIGEND_ZUERST: SortFeld[] = ["cpa"];
const STUFEN_RANG: Record<CreativeStufe, number> = { winner: 3, skaliert: 2, test: 1, neu: 0 };

export interface Ansicht {
  tage: CreativeZeitraum;
  stufe: StufenFilter;
  status: StatusFilter;
  format: FormatFilter;
  sort: SortFeld;
  ab: boolean;
}

export const STANDARD_ANSICHT: Ansicht = { tage: 30, stufe: "alle", status: "alle", format: "alle", sort: "spend", ab: true };

export function waehle<T extends string>(liste: readonly T[], w: unknown, standard: T): T {
  return typeof w === "string" && (liste as readonly string[]).includes(w) ? (w as T) : standard;
}

/** Status- und Formatfilter (Grundlage der Zählung je Stufe). */
export function basisFiltern(zeilen: CreativeZeile[], a: Pick<Ansicht, "status" | "format">): CreativeZeile[] {
  return zeilen.filter((z) => {
    if (a.status === "aktiv" && !z.aktiv) return false;
    if (a.status === "ermuedet" && !z.ermuedung) return false;
    if (a.format === "video" && z.format !== "video") return false;
    if (a.format === "bild" && z.format === "video") return false;
    return true;
  });
}

/** Stufenfilter und Sortierung auf eine vorgefilterte Menge. Fehlende Werte stehen immer unten. */
export function stufeUndSortierung(basis: CreativeZeile[], a: Pick<Ansicht, "stufe" | "sort" | "ab">): CreativeZeile[] {
  const gefiltert = basis.filter((z) => a.stufe === "alle" || z.stufe === a.stufe);
  const wert = (z: CreativeZeile): number | null => {
    switch (a.sort) {
      case "spend":
        return z.spend;
      case "stufe":
        return STUFEN_RANG[z.stufe] * 1e9 + z.spendGesamt;
      case "cpa":
        return z.cpa;
      case "roas":
        return z.roas;
      case "db2":
        return z.db2;
      default:
        return z.scores[a.sort];
    }
  };
  return [...gefiltert].sort((x0, y0) => {
    const x = wert(x0);
    const y = wert(y0);
    if (x === null && y === null) return y0.spend - x0.spend;
    if (x === null) return 1;
    if (y === null) return -1;
    return a.ab ? y - x : x - y;
  });
}

export function ansichtAnwenden(zeilen: CreativeZeile[], a: Ansicht): CreativeZeile[] {
  return stufeUndSortierung(basisFiltern(zeilen, a), a);
}
