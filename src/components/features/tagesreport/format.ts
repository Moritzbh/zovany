/**
 * TAGESREPORT · Formatierung und kleine Helfer, gemeinsam für alle Teile des Tagesreports.
 * Die Währung folgt den Report-Einstellungen (Kunden mit USD-Konto), Beträge werden nicht umgerechnet.
 */

import { ampelGewinn, type Ampel, type TagesreportAd, type TagesreportGruppe } from "@/types/tagesreport";

let fmtEur = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR", maximumFractionDigits: 2 });
let fmtEur0 = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
let aktiveWaehrung = "EUR";

/** Währung der Anzeige aus den Report-Einstellungen. Unbekannter Code: bei der bisherigen Anzeige bleiben. */
export function setzeWaehrung(code: string | undefined): void {
  const w = (code || "EUR").toUpperCase();
  if (w === aktiveWaehrung) return;
  try {
    fmtEur = new Intl.NumberFormat("de-DE", { style: "currency", currency: w, maximumFractionDigits: 2 });
    fmtEur0 = new Intl.NumberFormat("de-DE", { style: "currency", currency: w, maximumFractionDigits: 0 });
    aktiveWaehrung = w;
  } catch {
    // unbekannter Währungscode
  }
}

const fmtInt = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 });
const fmtDec = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

type Zahl = number | null | undefined;
const leer = (x: Zahl): x is null | undefined => x === null || x === undefined;

export const eur = (x: Zahl): string => (leer(x) ? "–" : fmtEur.format(x));
export const eur0 = (x: Zahl): string => (leer(x) ? "–" : fmtEur0.format(x));
export const pct = (x: Zahl): string => (leer(x) ? "–" : `${(x * 100).toFixed(1).replace(".", ",")} %`);
export const dec = (x: Zahl): string => (leer(x) ? "–" : fmtDec.format(x));
export const int = (x: Zahl): string => (leer(x) ? "–" : fmtInt.format(x));

export function tagLabel(tag: string, mitJahr = true): string {
  const d = new Date(`${tag}T12:00:00Z`);
  return d.toLocaleDateString("de-DE", {
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
    year: mitJahr ? "numeric" : undefined,
    timeZone: "UTC",
  });
}

/** Kurz für Tabellen: „Mo, 27.09.“ */
export function tagKurz(tag: string): string {
  const d = new Date(`${tag}T12:00:00Z`);
  const wt = d.toLocaleDateString("de-DE", { weekday: "short", timeZone: "UTC" }).replace(".", "");
  return `${wt}, ${tag.slice(8, 10)}.${tag.slice(5, 7)}.`;
}

export function uhrzeit(iso: string): string {
  return new Date(iso).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" });
}

export function shift(tag: string, delta: number): string {
  const d = new Date(`${tag}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

/** Gezählte Conversions einer Zeile. Reports vor dem 03.10.2026 führen die Zahl in venonBestellungen. */
export const conv = (a: { conversions?: number; venonBestellungen: number }): number => a.conversions ?? a.venonBestellungen;

/** Anzeigen, die am Tag wirklich gelaufen sind. Alles darunter ist Rauschen. */
export function sichtbareAds(ads: TagesreportAd[]): TagesreportAd[] {
  return ads.filter((a) => !(a.spend < 0.5 && a.impressions < 50 && conv(a) === 0));
}

/** Erstattete Bestellungen: Anzahl und Erstattungsquote. */
export function erstZelle(anzahl: number | undefined, quote: Zahl): string {
  if (anzahl === undefined) return "–";
  return anzahl > 0 ? `${anzahl} · ${pct(quote)}` : "0";
}

/** Gewinnsicht einer Zeile (Kampagne, Anzeigengruppe, Anzeige): gleiche Regel wie der Server je Gruppe (DB2 = DB1 minus Spend). */
export interface Gewinn {
  db2: number | null;
  marge: number | null;
  ampel: Ampel;
}

export function gewinnAnzeige(a: TagesreportAd): Gewinn {
  if (a.db1 === undefined) return { db2: null, marge: null, ampel: ampelGewinn(null, conv(a), a.spend) };
  const db2 = a.db1 - a.spend;
  const marge = (a.netto ?? 0) > 0 ? db2 / (a.netto ?? 0) : null;
  return { db2, marge, ampel: ampelGewinn(marge, conv(a), a.spend) };
}

/** Anzeigen zu einer Gruppe zusammenfassen, Rechenweg wie `gruppieren` im Tagesreport-Service. */
export function gruppe(name: string, ads: TagesreportAd[]): TagesreportGruppe {
  const g: TagesreportGruppe = {
    name, spend: 0, impressions: 0, linkClicks: 0, metaKaeufe: 0, venonBestellungen: 0, venonUmsatz: 0, conversions: 0, cpa: null,
    ampel: "kein_kauf", bestellwert: 0, erstattet: 0, erstattetBetrag: 0, db1: 0, netto: 0,
  };
  for (const a of ads) {
    g.spend += a.spend;
    g.impressions += a.impressions;
    g.linkClicks += a.linkClicks;
    g.metaKaeufe += a.metaKaeufe;
    g.venonBestellungen += a.venonBestellungen;
    g.conversions = (g.conversions ?? 0) + conv(a);
    g.venonUmsatz += a.venonUmsatz;
    g.bestellwert = (g.bestellwert ?? 0) + (a.bestellwert ?? 0);
    g.erstattet = (g.erstattet ?? 0) + (a.erstattet ?? 0);
    g.erstattetBetrag = (g.erstattetBetrag ?? 0) + (a.erstattetBetrag ?? 0);
    g.db1 = (g.db1 ?? 0) + (a.db1 ?? 0);
    g.netto = (g.netto ?? 0) + (a.netto ?? 0);
  }
  g.cpa = (g.conversions ?? 0) > 0 ? g.spend / (g.conversions ?? 0) : null;
  g.db2 = (g.db1 ?? 0) - g.spend;
  g.db2Marge = (g.netto ?? 0) > 0 ? g.db2 / (g.netto ?? 0) : null;
  g.erstattungsquote = (g.bestellwert ?? 0) > 0 ? (g.erstattetBetrag ?? 0) / (g.bestellwert ?? 0) : null;
  g.ampel = ampelGewinn(g.db2Marge, g.conversions ?? 0, g.spend);
  return g;
}
