/** Zahlen- und Datumsformate der Profitabilität. Geld kommt aus `eur` des Tagesreports (Währung der Brand). */

import type { ProfitEbene } from "@/types/profitabilitaet";

export { eur } from "@/components/features/tagesreport-view";

const fmtInt = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 });
export const int = (x: number | null | undefined): string => (x === null || x === undefined ? "–" : fmtInt.format(x));
export const pct = (x: number | null | undefined): string => (x === null || x === undefined ? "–" : `${(x * 100).toFixed(1).replace(".", ",")} %`);
export const num = (x: number | null | undefined, nd = 2): string => (x === null || x === undefined ? "–" : x.toFixed(nd).replace(".", ","));

export function tagKurz(tag: string): string {
  const d = new Date(`${tag}T12:00:00Z`);
  return d.toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "UTC" });
}

export function tagLang(tag: string): string {
  const d = new Date(`${tag}T12:00:00Z`);
  return d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });
}

/** „21.09. bis 27.09.2026“, Jahr nur einmal, wenn beide im selben Jahr liegen */
export function zeitraumText(von: string, bis: string): string {
  if (von === bis) return tagLang(von);
  const ohneJahr = (t: string) => new Date(`${t}T12:00:00Z`).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", timeZone: "UTC" });
  return `${von.slice(0, 4) === bis.slice(0, 4) ? ohneJahr(von) : tagLang(von)} bis ${tagLang(bis)}`;
}

export function standKurz(iso: string | null): string {
  if (!iso) return "–";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 16).replace("T", " ");
  return d.toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" });
}

export function verschieben(tag: string, delta: number): string {
  const d = new Date(`${tag}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

export function montagVon(tag: string): string {
  const d = new Date(`${tag}T12:00:00Z`);
  return verschieben(tag, -((d.getUTCDay() + 6) % 7));
}

export function monatsanfang(tag: string): string {
  return `${tag.slice(0, 7)}-01`;
}

/** DB2-Wertung: die einzige Farbe in den Tabellen */
export const db2Farbe = (x: number) => (x < 0 ? "text-red-600" : "text-emerald-700");

/** Jede Zeile mit Spend, Kauf oder DB2 bleibt sichtbar, damit die sichtbaren Zeilen genau die Bilanz ergeben */
export const sichtbarImBaum = (e: ProfitEbene) => e.ebene === "rest" || e.spend >= 0.5 || e.conversions !== 0 || Math.abs(e.db2) >= 0.005;
