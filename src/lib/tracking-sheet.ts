/**
 * TRACKING SHEET — IRON Funnel Performance Sheet (MER), ein Blatt je Monat, eine Zeile je Tag.
 * Aufbau 1:1 nach der Vorlage: grüne Spalten Shopify, blaue Spalten Meta, Formeln wie in Excel
 * (leere Zelle zählt als 0, Division durch 0 zeigt "-"), nach jeder Kalenderwoche eine KW-Zeile, am Ende Gesamt.
 * Automatische Werte kommen aus dem gespeicherten Tagesreport, Handwerte überschreiben sie je Zelle.
 * Kampagnen-Ansicht: dieselben Tage nur für eine Kampagne oder Anzeigengruppe, aus den Anzeigen des Reports, nur zum Lesen.
 * Läuft im API-Handler und im Browser, deshalb ohne Server-Importe.
 */

import type { Tagesreport, TagesreportAd } from "@/types/tagesreport";

// ── Spalten ──────────────────────────────────────────────────────────────────

export const SHEET_INPUT_KEYS = [
  "revenue",
  "orders",
  "purchases",
  "initiatedCheckouts",
  "addsToCart",
  "contentViews",
  "linkClicks",
  "impressions",
  "spend",
] as const;

export type SheetInputKey = (typeof SHEET_INPUT_KEYS)[number];
export type SheetFormulaKey = "accuracy" | "roas" | "aov" | "cpa" | "conversionRate" | "metaCpa" | "atcRate" | "cpc" | "ctr";
/** Handwerte: nur gesetzte Felder, null heißt bewusst leer */
export type SheetValues = Partial<Record<SheetInputKey, number | null>>;
export type SheetNumbers = Record<SheetInputKey, number | null>;
export type SheetFormat = "eur" | "general" | "thousands" | "percent" | "decimal" | "date" | "text";

export interface SheetColumn {
  letter: string;
  key: "date" | SheetInputKey | SheetFormulaKey | "note";
  /** Spaltenkopf auf Deutsch, wie in Zovany überall */
  label: string;
  /** Name der Spalte in der IRON-Vorlage, steht als Tooltip am Spaltenkopf */
  original: string;
  group: "shopify" | "meta" | "notes";
  kind: "date" | "input" | "formula" | "note";
  format: SheetFormat;
  /** Breite in px, aus den Spaltenbreiten der Vorlage */
  width: number;
}

/** Farben der Vorlage */
export const SHEET_COLORS = {
  shopify: "#274E13",
  meta: "#1C4587",
  notes: "#434343",
  head: "#434343",
  formula: "#EFEFEF",
  week: "#666666",
  example: "#999999",
} as const;

export const SHEET_COLUMNS: SheetColumn[] = [
  { letter: "A", key: "date", label: "Datum", original: "Date", group: "shopify", kind: "date", format: "date", width: 94 },
  { letter: "B", key: "accuracy", label: "Genauigkeit", original: "Accuracy", group: "shopify", kind: "formula", format: "percent", width: 94 },
  { letter: "C", key: "roas", label: "ROAS", original: "ROAS", group: "shopify", kind: "formula", format: "decimal", width: 100 },
  { letter: "D", key: "aov", label: "Ø Bestellwert", original: "AOV", group: "shopify", kind: "formula", format: "eur", width: 107 },
  { letter: "E", key: "revenue", label: "Umsatz", original: "Revenue", group: "shopify", kind: "input", format: "eur", width: 94 },
  // weicher Trennstrich: "Bestellungen" ist 3 px breiter als die Originalspalte, so bricht es wie in Excel auf zwei Zeilen um
  { letter: "F", key: "orders", label: "Bestel­lungen", original: "Orders", group: "shopify", kind: "input", format: "general", width: 79 },
  { letter: "G", key: "cpa", label: "Kosten pro Bestellung", original: "CPA", group: "shopify", kind: "formula", format: "eur", width: 83 },
  { letter: "H", key: "conversionRate", label: "Konversionsrate", original: "Conversion Rate", group: "shopify", kind: "formula", format: "percent", width: 109 },
  { letter: "I", key: "purchases", label: "Käufe", original: "Purchases", group: "meta", kind: "input", format: "general", width: 94 },
  { letter: "J", key: "metaCpa", label: "Kosten pro Kauf", original: "CPA", group: "meta", kind: "formula", format: "eur", width: 81 },
  { letter: "K", key: "initiatedCheckouts", label: "Begonnene Checkouts", original: "Initiated Checkouts", group: "meta", kind: "input", format: "general", width: 125 },
  { letter: "L", key: "addsToCart", label: "In den Warenkorb", original: "Adds to Cart", group: "meta", kind: "input", format: "general", width: 104 },
  { letter: "M", key: "atcRate", label: "Warenkorb-Quote", original: "ATC-Rate", group: "meta", kind: "formula", format: "percent", width: 83 },
  { letter: "N", key: "contentViews", label: "Inhaltsaufrufe", original: "Content Views", group: "meta", kind: "input", format: "general", width: 102 },
  { letter: "O", key: "linkClicks", label: "Link-Klicks", original: "Link Klicks", group: "meta", kind: "input", format: "general", width: 95 },
  { letter: "P", key: "cpc", label: "Kosten pro Klick", original: "CPC", group: "meta", kind: "formula", format: "eur", width: 74 },
  { letter: "Q", key: "ctr", label: "Klickrate", original: "CTR", group: "meta", kind: "formula", format: "percent", width: 72 },
  { letter: "R", key: "impressions", label: "Impressionen", original: "Impressions", group: "meta", kind: "input", format: "thousands", width: 92 },
  { letter: "S", key: "spend", label: "Ausgaben", original: "Amount Spent", group: "meta", kind: "input", format: "eur", width: 102 },
  { letter: "T", key: "note", label: "Notizen", original: "Notes", group: "notes", kind: "note", format: "text", width: 303 },
];

/** Beispielzeile 6 der Vorlage */
export const SHEET_EXAMPLE: SheetNumbers = {
  revenue: 209.7,
  orders: 3,
  purchases: 3,
  initiatedCheckouts: 5,
  addsToCart: 8,
  contentViews: 90,
  linkClicks: 100,
  impressions: 4800,
  spend: 100,
};

// ── Daten, wie die API sie liefert ───────────────────────────────────────────

export interface SheetDay {
  date: string;
  /** aus dem Tagesreport, null wenn es für den Tag keinen gibt */
  auto: SheetValues | null;
  intraday: boolean;
  manual: SheetValues;
  note: string | null;
}

export interface SheetHeader {
  product: string | null;
  offer: string | null;
  beRoas: number | null;
  profit: number | null;
  /** Kopf aus dem Vormonat übernommen, für diesen Monat noch nicht gespeichert */
  inherited: boolean;
  /** aus den Tagesreport-Einstellungen: Break-even-ROAS und DB1 je Bestellung */
  auto: { beRoas: number | null; profit: number | null };
}

export interface SheetData {
  month: string;
  months: string[];
  header: SheetHeader;
  days: SheetDay[];
  /** Kampagnen des Monats mit ihren Anzeigengruppen, nach Ausgaben absteigend, für die Auswahl */
  kampagnen: SheetCampaign[];
  /** Gewählte Kampagne und Anzeigengruppe, kampagne null heißt Konto gesamt */
  auswahl: { kampagne: string | null; adset: string | null };
  /** Kampagnen-Ansicht: nichts bearbeitbar, Handwerte gelten nur für Konto gesamt */
  nurLesen: boolean;
}

// ── Automatische Werte aus dem Tagesreport ───────────────────────────────────

const num = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) ? x : null);

/**
 * Shopify über Venon: Bestellungen ab der Kleinstbestellungs-Grenze, Umsatz brutto vor Erstattung.
 * Meta: Summe über alle Anzeigen, Events im 7-Tage-Klick-Fenster.
 */
export function autoValuesFromReport(r: Partial<Tagesreport> | null | undefined): SheetValues | null {
  if (!r || typeof r !== "object") return null;
  return {
    revenue: num(r.shopBestellwertEcht) ?? num(r.shopUmsatzEcht),
    orders: num(r.shopOrdersEcht),
    purchases: num(r.metaPurchases),
    initiatedCheckouts: num(r.ic),
    addsToCart: num(r.atc),
    contentViews: num(r.viewContent),
    linkClicks: num(r.linkClicks),
    impressions: num(r.impressions),
    spend: num(r.spend),
  };
}

// ── Kampagnen-Ansicht: eine Kampagne oder Anzeigengruppe ─────────────────────

/** Höchstlänge von Kampagne und Anzeigengruppe in der Auswahl, gilt auch in der Route */
export const SHEET_SELECTION_MAX = 200;

/**
 * Anzeige, wie sie im gespeicherten Tagesreport steht. `conversions` (gezählte Meta-Bestellungen der Anzeige)
 * kommt aus dem Gewinn je Anzeige, steht nicht im Typ und fehlt in älteren Reports.
 */
export type SheetAd = Partial<TagesreportAd> & { conversions?: number };

export interface SheetSelection {
  kampagne: string;
  /** leer heißt alle Anzeigengruppen der Kampagne */
  adset?: string | null;
}

export interface SheetCampaign {
  name: string;
  /** Anzeigengruppen der Kampagne, nach Ausgaben absteigend */
  adsets: string[];
}

/** Name aus dem Report, getrimmt wie die Auswahl in der Route */
const nameOf = (x: unknown): string => (typeof x === "string" ? x.trim() : "");

const adList = (ads: unknown): SheetAd[] => (Array.isArray(ads) ? ads.filter((a): a is SheetAd => !!a && typeof a === "object") : []);

/**
 * Werte einer Kampagne, auf Wunsch nur einer Anzeigengruppe, aus den Anzeigen eines Tagesreports.
 * Umsatz und Bestellungen sind die über diese Anzeigen gezählten Meta-Bestellungen (Zählregel wie im Tagesreport):
 * Bestellwert brutto vor Erstattung und `conversions`, bei älteren Reports `venonBestellungen`.
 * Die Meta-Spalten sind nur diese Anzeigen, Käufe im 7-Tage-Klick-Fenster.
 * Keine passende Anzeige am Tag heißt: alles leer. Umsatz und Inhaltsaufrufe bleiben leer, wenn keine Anzeige das Feld hat.
 */
export function autoValuesFromAds(ads: ReadonlyArray<SheetAd> | null | undefined, auswahl: SheetSelection): SheetNumbers {
  const kampagne = nameOf(auswahl.kampagne);
  const adset = nameOf(auswahl.adset);
  const passend = adList(ads).filter((a) => nameOf(a.kampagne) === kampagne && (!adset || nameOf(a.adset) === adset));
  const sum = (field: (a: SheetAd) => unknown, leerOhneFeld = false): number | null => {
    if (!kampagne || passend.length === 0) return null;
    let s = 0;
    let gefunden = false;
    for (const a of passend) {
      const v = num(field(a));
      if (v === null) continue;
      s += v;
      gefunden = true;
    }
    return leerOhneFeld && !gefunden ? null : s;
  };
  return {
    revenue: sum((a) => a.bestellwert, true),
    orders: sum((a) => num(a.conversions) ?? a.venonBestellungen),
    purchases: sum((a) => a.metaKaeufe),
    initiatedCheckouts: sum((a) => a.ic),
    addsToCart: sum((a) => a.atc),
    contentViews: sum((a) => a.viewContent, true),
    linkClicks: sum((a) => a.linkClicks),
    impressions: sum((a) => a.impressions),
    spend: sum((a) => a.spend),
  };
}

/** Auswahlliste aus mehreren Tagesreports: Kampagnen mit ihren Anzeigengruppen, beides nach Ausgaben absteigend, bei Gleichstand nach Name */
export function campaignsFromReports(reports: ReadonlyArray<{ ads?: ReadonlyArray<SheetAd> | null } | null | undefined>): SheetCampaign[] {
  const byName = new Map<string, { spend: number; adsets: Map<string, number> }>();
  for (const r of reports) {
    for (const a of adList(r?.ads)) {
      const kampagne = nameOf(a.kampagne);
      // längere Namen nimmt die Route als Auswahl nicht an
      if (!kampagne || kampagne.length > SHEET_SELECTION_MAX) continue;
      const spend = num(a.spend) ?? 0;
      const k = byName.get(kampagne) ?? { spend: 0, adsets: new Map<string, number>() };
      k.spend += spend;
      const adset = nameOf(a.adset);
      if (adset && adset.length <= SHEET_SELECTION_MAX) k.adsets.set(adset, (k.adsets.get(adset) ?? 0) + spend);
      byName.set(kampagne, k);
    }
  }
  const bySpend = (a: [string, number], b: [string, number]) => b[1] - a[1] || a[0].localeCompare(b[0], "de");
  return [...byName.entries()]
    .sort((a, b) => bySpend([a[0], a[1].spend], [b[0], b[1].spend]))
    .map(([name, k]) => ({ name, adsets: [...k.adsets.entries()].sort(bySpend).map(([adset]) => adset) }));
}

/** Handwerte aus der Datenbank lesen, unbekannte Schlüssel und kaputte Werte fallen weg */
export function sanitizeValues(raw: unknown): SheetValues {
  const out: SheetValues = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const k of SHEET_INPUT_KEYS) {
    if (Object.prototype.hasOwnProperty.call(raw, k)) out[k] = num((raw as Record<string, unknown>)[k]);
  }
  return out;
}

export function isInputKey(k: unknown): k is SheetInputKey {
  return typeof k === "string" && (SHEET_INPUT_KEYS as readonly string[]).includes(k);
}

export function isManual(day: Pick<SheetDay, "manual">, key: SheetInputKey): boolean {
  return Object.prototype.hasOwnProperty.call(day.manual, key);
}

/** Handwert vor automatischem Wert */
export function effectiveNumbers(day: SheetDay): SheetNumbers {
  const out = {} as SheetNumbers;
  for (const k of SHEET_INPUT_KEYS) out[k] = isManual(day, k) ? (day.manual[k] ?? null) : (day.auto?.[k] ?? null);
  return out;
}

// ── Formeln wie in der Vorlage ───────────────────────────────────────────────

const z = (x: number | null | undefined): number => (typeof x === "number" && Number.isFinite(x) ? x : 0);

/** =IFERROR(a/b, "-"): leere Zellen zählen als 0, Division durch 0 ergibt null */
function div(a: number | null, b: number | null): number | null {
  const d = z(b);
  return d === 0 ? null : z(a) / d;
}

export function sheetFormulas(v: SheetNumbers): Record<SheetFormulaKey, number | null> {
  return {
    accuracy: div(v.purchases, v.orders),
    roas: div(v.revenue, v.spend),
    aov: div(v.revenue, v.orders),
    cpa: div(v.spend, v.orders),
    // Vorlage uneinheitlich (Tageszeilen ÷ Link Klicks, Beispiel ÷ Content Views), hier durchgehend Link Klicks
    conversionRate: div(v.orders, v.linkClicks),
    metaCpa: div(v.spend, v.purchases),
    atcRate: div(v.addsToCart, v.contentViews),
    cpc: div(v.spend, v.linkClicks),
    ctr: div(v.linkClicks, v.impressions),
  };
}

/** =SUM(...) über Tageszeilen, leere Zellen zählen als 0 */
export function sumNumbers(list: SheetNumbers[]): SheetNumbers {
  const out = {} as SheetNumbers;
  for (const k of SHEET_INPUT_KEYS) out[k] = list.reduce((s, v) => s + z(v[k]), 0);
  return out;
}

// ── Kalender ─────────────────────────────────────────────────────────────────

export function isValidMonth(s: string | null | undefined): s is string {
  return !!s && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
}

/** Echter Kalendertag: "2026-02-31" fällt durch, weil Date daraus den 03.03. machen würde */
export function isValidDay(s: string | null | undefined): s is string {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function currentMonthBerlin(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(new Date()).slice(0, 7);
}

/** Frühester Monat, den das Blatt annimmt */
export const SHEET_FIRST_MONTH = "2020-01";

export function nextMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

/** Zeitfenster für Lesen und Schreiben: ab 2020-01 bis zum Folgemonat */
export function isInSheetWindow(month: string): boolean {
  return isValidMonth(month) && month >= SHEET_FIRST_MONTH && month <= nextMonth(currentMonthBerlin());
}

export function monthBounds(month: string): { start: Date; end: Date } {
  const [y, m] = month.split("-").map(Number);
  return { start: new Date(Date.UTC(y, m - 1, 1)), end: new Date(Date.UTC(y, m, 1)) };
}

export function daysOfMonth(month: string): string[] {
  const [y, m] = month.split("-").map(Number);
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
}

/** Monate von bis, beide einschließlich */
export function monthRange(from: string, to: string): string[] {
  const out: string[] = [];
  let [y, m] = from.split("-").map(Number);
  const [ty, tm] = to.split("-").map(Number);
  while (y < ty || (y === ty && m <= tm)) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

/** Kalenderwoche nach ISO 8601 */
export function isoWeek(date: string): number {
  const d = new Date(`${date}T12:00:00Z`);
  const wd = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - wd);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString("de-DE", { month: "long", year: "numeric", timeZone: "UTC" });
}

// ── Zeilen des Blatts ────────────────────────────────────────────────────────

export type SheetRow =
  | { type: "day"; excelRow: number; date: string; day: SheetDay; numbers: SheetNumbers }
  | { type: "week"; excelRow: number; label: string; numbers: SheetNumbers }
  | { type: "total"; excelRow: number; label: string; numbers: SheetNumbers };

/** Zeile 1 bis 3 Kopf, 4 leer, 5 Spaltenköpfe, 6 Beispiel, ab 7 die Tage wie in der Vorlage */
export const FIRST_DATA_ROW = 7;

export function emptyDay(date: string): SheetDay {
  return { date, auto: null, intraday: false, manual: {}, note: null };
}

export function buildSheetRows(month: string, days: SheetDay[]): SheetRow[] {
  const byDate = new Map(days.map((d) => [d.date, d]));
  const list = daysOfMonth(month);
  const rows: SheetRow[] = [];
  const all: SheetNumbers[] = [];
  let week: SheetNumbers[] = [];
  let excelRow = FIRST_DATA_ROW;
  list.forEach((date, i) => {
    const day = byDate.get(date) ?? emptyDay(date);
    const numbers = effectiveNumbers(day);
    rows.push({ type: "day", excelRow: excelRow++, date, day, numbers });
    week.push(numbers);
    all.push(numbers);
    const next = list[i + 1];
    const kw = isoWeek(date);
    if (!next || isoWeek(next) !== kw) {
      rows.push({ type: "week", excelRow: excelRow++, label: `KW ${kw}`, numbers: sumNumbers(week) });
      week = [];
    }
  });
  rows.push({ type: "total", excelRow: excelRow++, label: "Gesamt", numbers: sumNumbers(all) });
  return rows;
}

// ── Zahlenformate der Vorlage ────────────────────────────────────────────────

const F_EUR = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const F_DEC = F_EUR;
const F_THOUSANDS = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 });
const F_GENERAL = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 10, useGrouping: false });

/** Anzeige wie Excel mit deutschem Gebietsschema: "#,##0.00 €", "0,00%", "#,##0", Standard */
export function formatSheetValue(format: SheetFormat, v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "";
  switch (format) {
    case "eur":
      return `${F_EUR.format(v)} €`;
    case "decimal":
      return F_DEC.format(v);
    case "percent":
      return `${F_EUR.format(v * 100)}%`;
    case "thousands":
      return F_THOUSANDS.format(v);
    case "general":
      return F_GENERAL.format(v);
    default:
      return String(v);
  }
}

export function formatSheetDate(date: string): string {
  return `${date.slice(8, 10)}.${date.slice(5, 7)}.${date.slice(0, 4)}`;
}

/** Wert zum Bearbeiten: deutsche Schreibweise ohne Tausenderpunkte */
export function rawSheetNumber(v: number | null | undefined): string {
  return v === null || v === undefined ? "" : F_GENERAL.format(v);
}

/**
 * Eingabe lesen: "1.234,56", "1234,56", "1234.56", "4.800", "209,7 €" gehen.
 * Punkte in Dreiergruppen ohne Komma sind Tausenderpunkte wie im deutschen Excel.
 * null heißt leer, undefined heißt keine Zahl.
 */
export function parseSheetNumber(input: string): number | null | undefined {
  const s = input.replace(/[€%\s]/g, "").trim();
  if (s === "") return null;
  const norm = s.includes(",")
    ? s.replace(/\./g, "").replace(",", ".")
    : /^-?\d{1,3}(\.\d{3})+$/.test(s)
      ? s.replace(/\./g, "")
      : s;
  if (!/^-?\d*\.?\d+$/.test(norm)) return undefined;
  const v = Number(norm);
  return Number.isFinite(v) ? v : undefined;
}
