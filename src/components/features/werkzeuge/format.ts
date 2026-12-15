/**
 * Zahlen- und Datumsformat für die Innenseiten (Angle-Bilanz, Testrunden, Morgenbrief, Radar).
 * Fehlende Werte stehen als ruhiger Punkt, nie als Strich und nie als erfundene Null.
 */

export const LEER = "·";

const fmtInt = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 });

export const int = (x: number | null | undefined): string => (x === null || x === undefined ? LEER : fmtInt.format(x));

/** Anteil (0,123) als Prozent mit Komma, `stellen` Nachkommastellen */
export const pct = (x: number | null | undefined, stellen = 0): string =>
  x === null || x === undefined ? LEER : `${(x * 100).toFixed(stellen).replace(".", ",")} %`;

export type Geld = (x: number | null | undefined) => string;

/** Geldformat in der Shopwährung, ganze Beträge ab 1.000 ohne Cent, damit Tabellen ruhig bleiben */
export function geldFormat(waehrung: string | undefined | null): Geld {
  const w = (waehrung || "EUR").toUpperCase();
  let fein: Intl.NumberFormat;
  let grob: Intl.NumberFormat;
  try {
    fein = new Intl.NumberFormat("de-DE", { style: "currency", currency: w, maximumFractionDigits: 2, minimumFractionDigits: 2 });
    grob = new Intl.NumberFormat("de-DE", { style: "currency", currency: w, maximumFractionDigits: 0 });
  } catch {
    fein = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR", maximumFractionDigits: 2, minimumFractionDigits: 2 });
    grob = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
  }
  return (x) => (x === null || x === undefined ? LEER : Math.abs(x) >= 1000 ? grob.format(x) : fein.format(x));
}

/** JJJJ-MM-TT als TT.MM.JJJJ */
export function tag(t: string | null | undefined): string {
  if (!t) return LEER;
  const [j, m, d] = t.slice(0, 10).split("-");
  return `${d}.${m}.${j}`;
}

/** JJJJ-MM-TT als „Montag, 28.09.“ */
export function tagMitWochentag(t: string): string {
  const d = new Date(`${t.slice(0, 10)}T12:00:00Z`);
  return d.toLocaleDateString("de-DE", { weekday: "long", day: "2-digit", month: "2-digit", timeZone: "UTC" });
}

/** ISO-Zeitpunkt als „28.09., 06:42“ in Berliner Zeit */
export function zeitpunkt(iso: string | null | undefined): string {
  if (!iso) return "noch nie";
  return new Date(iso).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" });
}

/** Wertung nur an der Entscheidungszahl: positiv grün, negativ rot, sonst neutral */
export function tonVon(x: number | null | undefined): "gut" | "schlecht" | "neutral" {
  if (x === null || x === undefined || x === 0) return "neutral";
  return x > 0 ? "gut" : "schlecht";
}

export const TON_TEXT = { gut: "text-emerald-700", schlecht: "text-red-600", neutral: "" } as const;
