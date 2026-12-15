/**
 * KAMPAGNEN-BOARD · Formate und Beschriftungen.
 *
 * Leere Werte bleiben leer: Formatierer geben null zurück, die Darstellung schreibt dann „keine Daten“.
 * Nie eine 0 für einen fehlenden Wert.
 */

import type { Abgleich, Betrag, BoardStatus, Bucket, EinstellungAnsicht, EinstellungSchluessel } from "@/types/kampagnen-board";

export const KEINE_DATEN = "keine Daten";

const geldCache = new Map<string, Intl.NumberFormat>();
function geldFormat(waehrung: string | null | undefined, stellen: number): Intl.NumberFormat {
  const code = (waehrung || "").toUpperCase();
  const key = `${code}|${stellen}`;
  let f = geldCache.get(key);
  if (!f) {
    try {
      f = code
        ? new Intl.NumberFormat("de-DE", { style: "currency", currency: code, minimumFractionDigits: stellen, maximumFractionDigits: stellen })
        : new Intl.NumberFormat("de-DE", { minimumFractionDigits: stellen, maximumFractionDigits: stellen });
    } catch {
      f = new Intl.NumberFormat("de-DE", { minimumFractionDigits: stellen, maximumFractionDigits: stellen });
    }
    geldCache.set(key, f);
  }
  return f;
}

/** Geldbetrag in der angegebenen Währung, ohne Währung nur die Zahl. null bleibt null. */
export function geld(wert: number | null | undefined, waehrung: string | null | undefined, stellen = 2): string | null {
  if (wert === null || wert === undefined || Number.isNaN(wert)) return null;
  return geldFormat(waehrung, stellen).format(wert);
}

/** Ganze Beträge ohne Nachkommastellen, wenn sie glatt sind (Budgets) */
export function geldKurz(wert: number | null | undefined, waehrung: string | null | undefined): string | null {
  if (wert === null || wert === undefined || Number.isNaN(wert)) return null;
  return geld(wert, waehrung, Number.isInteger(wert) ? 0 : 2);
}

const ganz = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 });
export function zahl(wert: number | null | undefined): string | null {
  if (wert === null || wert === undefined || Number.isNaN(wert)) return null;
  return ganz.format(wert);
}

/** Käufe können halbe Werte haben (Meta verteilt), dann eine Stelle */
const kaufFormat = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 });
export function kaeufe(wert: number | null | undefined): string | null {
  if (wert === null || wert === undefined || Number.isNaN(wert)) return null;
  return kaufFormat.format(wert);
}

/** Betrag aus dem Plan: „100 € am Tag“ */
export function betragText(b: Betrag | null | undefined): string | null {
  if (!b || b.wert === null || b.wert === undefined) return null;
  const g = geldKurz(b.wert, b.waehrung);
  return b.zusatz ? `${g} ${b.zusatz}` : g;
}

/** JJJJ-MM-TT → TT.MM.JJJJ */
export function tag(t: string | null | undefined): string | null {
  if (!t) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (!m) return t;
  return `${m[3]}.${m[2]}.${m[1]}`;
}

/** Zeitraum „18.09. bis 24.09.2026“ */
export function spanne(von: string | null | undefined, bis: string | null | undefined): string | null {
  const v = tag(von);
  const b = tag(bis);
  if (v && b) {
    const vj = v.slice(6);
    const bj = b.slice(6);
    return `${vj === bj ? v.slice(0, 6) : v} bis ${b}`;
  }
  if (v) return `seit ${v}`;
  if (b) return `bis ${b}`;
  return null;
}

/** ISO-Zeitpunkt → „25.09.2026, 19:02“ */
export function zeitpunkt(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" });
}

/** Eingabe „46,68“ oder „1.234,5“ → Zahl, leer → null */
export function parseZahl(eingabe: string): number | null {
  const s = eingabe.trim().replace(/\s/g, "");
  if (!s) return null;
  const normal = s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s;
  const n = Number(normal);
  return Number.isFinite(n) ? n : null;
}

export function zahlEingabe(n: number | null | undefined): string {
  if (n === null || n === undefined) return "";
  return String(n).replace(".", ",");
}

export const STATUS_LABEL: Record<BoardStatus, string> = {
  entwurf: "Entwurf",
  geplant: "Geplant",
  live: "Live",
  pausiert: "Pausiert",
  archiviert: "Beendet",
};

export const ABGLEICH_LABEL: Record<Exclude<Abgleich, null>, string> = {
  utm: "über UTM",
  name: "über Namen",
  manuell: "von Hand",
};

export const BUCKET_LABEL: Record<Bucket, string> = {
  testing: "Testing",
  umsatz: "Umsatz",
  sonstiges: "Sonstiges",
};

export const EINSTELLUNG_STATUS_LABEL: Record<EinstellungAnsicht["status"], string> = {
  passt: "passt",
  abweichung: "weicht ab",
  nicht_pruefbar: "nicht prüfbar",
  keine_live_daten: "nichts live",
};

export const SCHLUESSEL_LABEL: Record<EinstellungSchluessel, string> = {
  ziel: "Ziel",
  budgetEbene: "Budget-Ebene",
  gebot: "Gebot",
  attribution: "Attribution",
  land: "Land",
  alter: "Alter",
  targeting: "Targeting",
  ausschluss: "Ausschluss",
  platzierungen: "Platzierungen",
  advantageCreative: "Advantage+ Creative",
  musik: "Musik",
  utm: "UTM",
  sonstiges: "Sonstiges",
};

export const WAEHRUNGEN = ["EUR", "USD", "CHF", "GBP"] as const;
