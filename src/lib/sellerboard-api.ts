/**
 * SELLERBOARD — Amazon-Tageszahlen über den Report-Feed.
 *
 * Sellerboard hat keine REST-API. Man legt unter Settings → Automations einen Report an
 * („Dashboard“, by Product/Day, letzte 30 Tage, täglich, CSV) mit Zustellung „Link“ und bekommt
 * eine URL mit persönlichem Token, die den Report als CSV liefert. Die URL ist ein Geheimnis.
 *
 * Diese Datei holt den Feed und summiert je Tag: Umsatz, Einheiten, Erstattungen, Werbekosten, Gewinn.
 * Spalten wie im Export (13.08.2026): Product, SKU, Units, Returns, Sales, Tip, Chargeback, VAT, Promo,
 * Advertising cost, Google ads, Facebook ads, % Refunds, Sellable Quota … plus Date bei Gruppierung nach Tag.
 * Deutsch und Englisch, weil die Oberfläche je nach Konto beides liefert.
 */

export interface SellerboardTag {
  /** JJJJ-MM-TT */
  tag: string;
  umsatz: number;
  einheiten: number;
  bestellungen: number;
  erstattungen: number;
  /** Amazon-Werbekosten (PPC), positiv */
  ppc: number;
  /** Nettogewinn laut Sellerboard, wenn die Spalte im Report ist, sonst null */
  gewinn: number | null;
}

export class SellerboardApiError extends Error {
  constructor(message: string, public status?: number) {
    super(message);
    this.name = "SellerboardApiError";
  }
}

const SPALTEN: Record<string, string[]> = {
  datum: ["date", "day", "datum", "tag"],
  umsatz: ["sales", "umsatz", "revenue"],
  einheiten: ["units", "einheiten", "quantity"],
  bestellungen: ["orders", "bestellungen"],
  erstattungen: ["returns", "refunds", "erstattungen", "retouren"],
  ppc: ["advertising cost", "ppc", "werbekosten", "ad cost", "sponsored"],
  gewinn: ["net profit", "profit", "gewinn", "nettogewinn"],
};

export function istSellerboardUrl(u: string): boolean {
  try {
    const url = new URL(u.trim());
    return url.protocol === "https:" && /sellerboard\.com$/i.test(url.hostname.replace(/^app\./, "").replace(/^[a-z0-9-]+\./, (m) => m));
  } catch {
    return false;
  }
}

/** Zahl aus „1.234,56“, „1,234.56“, „-4.34“, „–“: das letzte Trennzeichen ist das Dezimalzeichen. */
export function zahl(x: unknown): number {
  if (x === null || x === undefined) return 0;
  let s = String(x).trim().replace(/€/g, "").replace(/ /g, "").replace(/\s/g, "");
  if (s === "" || s === "-" || s === "–") return 0;
  if (s.includes(",") && s.includes(".")) {
    s = s.lastIndexOf(",") > s.lastIndexOf(".") ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  } else if (s.includes(",")) {
    const nach = s.split(",").pop() ?? "";
    s = nach.length <= 2 ? s.replace(",", ".") : s.replace(/,/g, "");
  }
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : 0;
}

function spalte(kopf: string[], schluessel: string): number {
  const namen = kopf.map((h) => h.replace(/\s+/g, " ").trim().toLowerCase());
  for (const kandidat of SPALTEN[schluessel]) {
    const i = namen.findIndex((n) => n === kandidat || n.startsWith(kandidat));
    if (i >= 0) return i;
  }
  return -1;
}

/** CSV mit Komma, Semikolon oder Tab, Anführungszeichen nach RFC 4180. */
export function csvParsen(text: string): string[][] {
  const t = text.replace(/^﻿/, "");
  const kopf = t.split(/\r?\n/, 1)[0] ?? "";
  const trenner = [",", ";", "\t"].map((d) => [d, kopf.split(d).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const zeilen: string[][] = [];
  let zeile: string[] = [];
  let feld = "";
  let inQuote = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (inQuote) {
      if (c === '"') {
        if (t[i + 1] === '"') { feld += '"'; i++; } else inQuote = false;
      } else feld += c;
    } else if (c === '"') inQuote = true;
    else if (c === trenner) { zeile.push(feld); feld = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && t[i + 1] === "\n") i++;
      zeile.push(feld); feld = "";
      if (zeile.some((f) => f.trim() !== "")) zeilen.push(zeile);
      zeile = [];
    } else feld += c;
  }
  if (feld !== "" || zeile.length) { zeile.push(feld); if (zeile.some((f) => f.trim() !== "")) zeilen.push(zeile); }
  return zeilen;
}

function datumLesen(s: string): string | null {
  const v = s.trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{2})\.(\d{2})\.(\d{4})/.exec(v);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(v);
  if (m) return `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`; // US m/d/y, wie Sellerboard englisch
  return null;
}

/** Zeilen des Feeds je Tag summieren. Ohne Datumsspalte wirft die Funktion, dann ist der Report falsch gruppiert. */
export function sellerboardTage(zeilen: string[][]): SellerboardTag[] {
  if (zeilen.length < 2) return [];
  const kopf = zeilen[0];
  const idx = Object.fromEntries(Object.keys(SPALTEN).map((k) => [k, spalte(kopf, k)])) as Record<keyof typeof SPALTEN, number>;
  if (idx.umsatz < 0 || idx.einheiten < 0) {
    throw new SellerboardApiError(`Spalten Sales oder Units fehlen im Feed. Kopf: ${kopf.join(" | ").slice(0, 200)}`);
  }
  if (idx.datum < 0) {
    throw new SellerboardApiError("Keine Datumsspalte im Feed. Report in Sellerboard als „Dashboard by Product/Day“ anlegen.");
  }
  // Sellerboard kann auch einen Shopify-Shop führen (Alpenquell: Export 13.08.2026 war der Shopify-Shop, nicht Amazon).
  // Signatur des Shop-Feeds: Spalten „Google ads“ und „Facebook ads“, keine ASIN, keine Sponsored-Spalten.
  // Ein solcher Feed darf nicht als Amazon angezeigt werden.
  const namen = kopf.map((h) => h.replace(/\s+/g, " ").trim().toLowerCase());
  const amazonHinweis = namen.some((n) => /asin|sponsored|fba|amazon|referral|fulfil+ment/.test(n));
  const shopHinweis = namen.some((n) => n === "facebook ads" || n === "google ads");
  if (shopHinweis && !amazonHinweis) {
    throw new SellerboardApiError(
      "Dieser Feed kommt aus dem Shopify-Shop in Sellerboard (Spalten Google ads und Facebook ads, keine ASIN), nicht aus Amazon. Für den Amazon-Halo den Report im Amazon-Konto von Sellerboard anlegen."
    );
  }
  const tage = new Map<string, SellerboardTag>();
  let hatGewinn = idx.gewinn >= 0;
  for (const row of zeilen.slice(1)) {
    const erste = (row[0] ?? "").trim().toLowerCase();
    if (erste === "total" || erste === "summe" || erste === "gesamt") continue;
    const tag = datumLesen(row[idx.datum] ?? "");
    if (!tag) continue;
    const t = tage.get(tag) ?? { tag, umsatz: 0, einheiten: 0, bestellungen: 0, erstattungen: 0, ppc: 0, gewinn: hatGewinn ? 0 : null };
    t.umsatz += zahl(row[idx.umsatz]);
    t.einheiten += zahl(row[idx.einheiten]);
    if (idx.bestellungen >= 0) t.bestellungen += zahl(row[idx.bestellungen]);
    if (idx.erstattungen >= 0) t.erstattungen += Math.abs(zahl(row[idx.erstattungen]));
    if (idx.ppc >= 0) t.ppc += Math.abs(zahl(row[idx.ppc]));
    if (hatGewinn) t.gewinn = (t.gewinn ?? 0) + zahl(row[idx.gewinn]);
    tage.set(tag, t);
  }
  if (!hatGewinn) hatGewinn = false;
  return [...tage.values()].sort((a, b) => a.tag.localeCompare(b.tag)).map((t) => ({
    ...t,
    umsatz: r2(t.umsatz), einheiten: Math.round(t.einheiten), bestellungen: Math.round(t.bestellungen),
    erstattungen: r2(t.erstattungen), ppc: r2(t.ppc), gewinn: t.gewinn === null ? null : r2(t.gewinn),
  }));
}

function r2(x: number): number {
  return Math.round(x * 100) / 100;
}

/** Feed holen und je Tag summieren. */
export async function fetchSellerboardTage(feedUrl: string): Promise<{ tage: SellerboardTag[]; zeilen: number }> {
  const res = await fetch(feedUrl, { headers: { "User-Agent": "Zovany/1.0 (Tagesreport)" }, cache: "no-store" });
  if (!res.ok) throw new SellerboardApiError(`Sellerboard antwortet mit ${res.status}. Link abgelaufen oder Report gelöscht?`, res.status);
  const text = await res.text();
  if (/<html/i.test(text.slice(0, 500))) throw new SellerboardApiError("Sellerboard liefert eine HTML-Seite statt CSV. Zustellung des Reports auf „Link“ stellen.");
  const zeilen = csvParsen(text);
  return { tage: sellerboardTage(zeilen), zeilen: Math.max(0, zeilen.length - 1) };
}
