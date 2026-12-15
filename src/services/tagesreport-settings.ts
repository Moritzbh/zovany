/**
 * TAGESREPORT, EINSTELLUNGEN je Kunde: Standardwerte, Zusammenführen und Bereinigen.
 *
 * Kein Prisma, kein Netz: reine Funktionen, getestet unter src/services/__tests__/.
 *
 * Seit Stufe 2 (03.10.2026) sind die Standardwerte neutral. Vorher standen hier die Werte des
 * ersten Kunden und galten still für jeden Kunden. Kundenwerte stehen seitdem in den Settings der Verbindung.
 */

import type { MetaWertBasis, TagesreportSettings, UpsellRegel } from "@/types/tagesreport";

/** Abstand der Positions-IDs innerhalb eines Shopify-Checkouts (Alpenquell 99 von 99 Paaren, Klangwerk #1075 ebenso) */
export const POSITION_ID_SCHRITT = 32768;

export const DEFAULT_SETTINGS: TagesreportSettings = {
  versandJeBestellung: 0,
  pickpackJePaket: 0,
  pickpackJeArtikel: 0,
  gebuehrSatz: 0,
  gebuehrFix: 0,
  kleinstbestellungBrutto: 0,
  mwst: 0,
  cpaSkalieren: null,
  cpaHalten: null,
  cpaBreakEven: null,
  breakEvenRoas: null,
  stopLossSpend: null,
  kleinstbestellungLabel: "Prämie, Gutschein",
  zeitzone: undefined,
  waehrung: undefined,
  wareneinsatzSatz: 0,
  upsellRegeln: [],
  positionsIdSchritt: POSITION_ID_SCHRITT,
  metaWertBasis: "auto",
};

/** Zahlenfelder, die null sein dürfen (nicht gesetzt) */
const NULLBAR = new Set<keyof TagesreportSettings>(["cpaSkalieren", "cpaHalten", "cpaBreakEven", "breakEvenRoas", "stopLossSpend"]);
const ZAHLEN = new Set<keyof TagesreportSettings>([
  "versandJeBestellung", "pickpackJePaket", "pickpackJeArtikel", "gebuehrSatz", "gebuehrFix", "kleinstbestellungBrutto", "mwst",
  "cpaSkalieren", "cpaHalten", "cpaBreakEven", "breakEvenRoas", "stopLossSpend", "wareneinsatzSatz", "positionsIdSchritt",
]);
const TEXTE = new Set<keyof TagesreportSettings>(["kleinstbestellungLabel", "zeitzone", "waehrung"]);
const WERT_BASEN: MetaWertBasis[] = ["brutto", "ohneVersand", "auto"];

export class SettingsFehler extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SettingsFehler";
  }
}

/**
 * Zahl aus Formular oder Datenbank. Komma als Dezimaltrenner ist erlaubt ("5,76"), alles andere, was keine endliche
 * Zahl ergibt, ist ein Fehler. Vorher wurde daraus still NaN, und NaN rechnete als Kosten weiter (Audit P1-3).
 */
export function zahlLesen(feld: string, v: unknown): number {
  const num = typeof v === "string" ? parseFloat(v.trim().replace(",", ".")) : typeof v === "number" ? v : NaN;
  if (!Number.isFinite(num)) throw new SettingsFehler(`Einstellung „${feld}“ ist keine Zahl: ${JSON.stringify(v)}`);
  return num;
}

function istLeer(v: unknown): boolean {
  return v === undefined || v === null || (typeof v === "string" && v.trim() === "");
}

/** Eine Upsell-Regel prüfen. Titelmuster ist Pflicht, Preise und Rabattsatz sind Zahlen ≥ 0, Rabattsatz ≤ 1. */
export function upsellRegelLesen(roh: unknown, i: number): UpsellRegel {
  if (!roh || typeof roh !== "object") throw new SettingsFehler(`Upsell-Regel ${i + 1} ist kein Objekt.`);
  const r = roh as Record<string, unknown>;
  const titelMuster = typeof r.titelMuster === "string" ? r.titelMuster.trim().slice(0, 120) : "";
  if (!titelMuster) throw new SettingsFehler(`Upsell-Regel ${i + 1} ohne Titelmuster.`);
  const out: UpsellRegel = { titelMuster };
  for (const k of ["preis", "rabattSatz", "jeStueckAbZwei"] as const) {
    if (istLeer(r[k])) continue;
    const z = zahlLesen(`upsellRegeln[${i}].${k}`, r[k]);
    if (z < 0) throw new SettingsFehler(`Upsell-Regel ${i + 1}: ${k} darf nicht negativ sein.`);
    if (k === "rabattSatz" && z > 1) throw new SettingsFehler(`Upsell-Regel ${i + 1}: rabattSatz ist ein Anteil (0,25 = 25 %).`);
    out[k] = z;
  }
  if (out.preis === undefined && out.rabattSatz === undefined && out.jeStueckAbZwei === undefined) {
    throw new SettingsFehler(`Upsell-Regel ${i + 1} („${titelMuster}“) braucht preis, rabattSatz oder jeStueckAbZwei.`);
  }
  return out;
}

/**
 * Formular- oder API-Eingabe auf gültige Einstellungen bringen. Unbekannte Felder fallen weg, Zahlen werden mit
 * Komma-Toleranz gelesen, leere nullbare Felder werden null (Stop-Loss aus, CPA-Grenze nicht gesetzt). Negative
 * Zahlen und ungültige Werte werfen SettingsFehler statt still zu verschwinden.
 */
export function sanitizeSettings(input: Partial<TagesreportSettings> | Record<string, unknown>): Partial<TagesreportSettings> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) {
    const key = k as keyof TagesreportSettings;
    if (!(key in DEFAULT_SETTINGS)) continue;
    if (ZAHLEN.has(key)) {
      if (istLeer(v)) {
        if (NULLBAR.has(key)) out[key] = null;
        continue;
      }
      const z = zahlLesen(key, v);
      if (z < 0) throw new SettingsFehler(`Einstellung „${key}“ darf nicht negativ sein.`);
      out[key] = z;
    } else if (TEXTE.has(key)) {
      if (istLeer(v)) continue;
      if (typeof v !== "string") throw new SettingsFehler(`Einstellung „${key}“ muss Text sein.`);
      const t = v.trim().slice(0, 120);
      if (key === "zeitzone" && !zeitzoneGueltig(t)) throw new SettingsFehler(`Unbekannte Zeitzone „${t}“ (IANA, z. B. Europe/Berlin).`);
      out[key] = key === "waehrung" ? t.toUpperCase() : t;
    } else if (key === "metaWertBasis") {
      if (istLeer(v)) continue;
      if (!WERT_BASEN.includes(v as MetaWertBasis)) throw new SettingsFehler(`metaWertBasis muss brutto, ohneVersand oder auto sein.`);
      out[key] = v;
    } else if (key === "upsellRegeln") {
      if (v === undefined) continue;
      if (v === null || (typeof v === "string" && v.trim() === "")) {
        out[key] = [];
        continue;
      }
      const liste = typeof v === "string" ? JSON.parse(v) : v;
      if (!Array.isArray(liste)) throw new SettingsFehler("upsellRegeln muss eine Liste sein.");
      out[key] = liste.map(upsellRegelLesen);
    }
  }
  return out as Partial<TagesreportSettings>;
}

/**
 * Gespeicherte Teil-Einstellungen mit den Standardwerten zusammenführen. Zahlen werden geprüft (SettingsFehler statt
 * NaN), leere Werte lassen den Standard stehen; null bleibt bei nullbaren Feldern erhalten.
 */
export function mergeSettings(partial: Partial<TagesreportSettings> | null | undefined): TagesreportSettings {
  const out: Record<string, unknown> = { ...DEFAULT_SETTINGS, upsellRegeln: [] };
  if (!partial) return out as unknown as TagesreportSettings;
  for (const [k, v] of Object.entries(partial)) {
    const key = k as keyof TagesreportSettings;
    if (!(key in DEFAULT_SETTINGS)) continue;
    if (v === null) {
      if (NULLBAR.has(key)) out[key] = null;
      continue;
    }
    if (istLeer(v)) continue;
    if (ZAHLEN.has(key)) out[key] = zahlLesen(key, v);
    else if (key === "upsellRegeln") out[key] = Array.isArray(v) ? v.map(upsellRegelLesen) : [];
    else if (key === "metaWertBasis") out[key] = WERT_BASEN.includes(v as MetaWertBasis) ? v : "auto";
    else out[key] = v;
  }
  return out as unknown as TagesreportSettings;
}

export function zeitzoneGueltig(zeitzone: string | null | undefined): boolean {
  if (!zeitzone) return false;
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: zeitzone });
    return true;
  } catch {
    return false;
  }
}
