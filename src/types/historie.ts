/**
 * HISTORIE: Auswertung eines abgeschlossenen Quartals aus dem Meta-Werbekonto des Kunden.
 *
 * Live von Meta gelesen (nur GET), nicht aus dem Meta-Import, weil der Import höchstens 365 Tage und
 * nur Struktur plus letzte Tage hält. Käufe und Umsatz so, wie Meta sie meldet (Attributionsfenster der
 * jeweiligen Anzeigengruppe), dazu der Anteil „7 Tage nach Klick“ getrennt. Fehlende Werte sind null.
 */

export interface HistorieKennzahlen {
  ausgaben: number;
  impressionen: number;
  reichweite: number;
  linkKlicks: number;
  landingpageAufrufe: number;
  warenkorb: number;
  checkout: number;
  kaeufe: number;
  /** Käufe mit 7 Tage nach Klick; der Rest kam über Ansicht bzw. Video-Interaktion */
  kaeufeKlick: number;
  umsatz: number;
  /** null, wenn der Nenner 0 ist */
  roas: number | null;
  kostenJeKauf: number | null;
  cpm: number | null;
  linkCtr: number | null;
  cpc: number | null;
}

export interface HistorieMonat {
  monat: string; // YYYY-MM
  werte: HistorieKennzahlen;
}

export interface HistorieKampagne {
  id: string;
  name: string;
  /** Erster und letzter Tag mit Ausgaben im Quartal */
  ersterTag: string | null;
  letzterTag: string | null;
  tageMitAusgaben: number;
  /** Tagesbudget der Kampagne (CBO) oder Summe der Anzeigengruppen (ABO), in Kontowährung */
  budgetJeTag: number | null;
  budgetArt: "CBO" | "ABO" | null;
  attribution: string | null;
  anzahlAnzeigen: number;
  werte: HistorieKennzahlen;
}

export interface HistorieFunnelStufe {
  label: string;
  wert: number;
  /** Anteil der vorigen Stufe in Prozent, null bei der ersten Stufe oder Nenner 0 */
  quote: number | null;
}

export interface HistorieAnzeige {
  id: string;
  name: string;
  rang: number;
  kampagneId: string;
  kampagne: string;
  anzeigengruppe: string;
  erstellt: string | null;
  ersterTag: string | null;
  letzterTag: string | null;
  format: "video" | "bild" | "karussell" | "unbekannt";
  headlines: string[];
  texte: string[];
  beschreibungen: string[];
  cta: string | null;
  zielUrl: string | null;
  /** Aus Anzeigentext gelesen: Rabatte in Prozent, Beträge, Codes. Kein Abgleich mit dem Shop. */
  angebot: string[];
  vorschauBild: string | null;
  /** iframe-URL der Meta-Anzeigenvorschau (Feed, mobil); null, wenn Meta keine liefert */
  vorschauIframe: string | null;
  /** Höhe, die Meta für die Vorschau angibt (px, bei 335 px Breite) */
  vorschauHoehe: number | null;
  links: {
    adsLibrary: string | null;
    beitrag: string | null;
    adsManager: string;
  };
  funnel: HistorieFunnelStufe[];
  werte: HistorieKennzahlen;
}

export interface HistorieAuswertung {
  quartal: string; // z. B. 2025-Q4
  von: string;
  bis: string;
  waehrung: string;
  konto: { id: string; name: string | null };
  gesamt: HistorieKennzahlen;
  monate: HistorieMonat[];
  kampagnen: HistorieKampagne[];
  /** Beste Anzeigen: nur mit mindestens einem Kauf, sortiert nach Käufen, bei Gleichstand nach Kosten je Kauf */
  topAnzeigen: HistorieAnzeige[];
  anzeigenGesamt: number;
  anzeigenMitKauf: number;
  gelesenAm: string;
  /**
   * Gespeicherte Handy-Screenshots der Zielseiten je Anzeige (Schlüssel: Anzeigen-ID), aus dem Kampagnen-Board.
   * Kommt nicht aus dem Zwischenspeicher, sondern wird bei jedem Aufruf frisch nachgeschlagen; fehlt eine Anzeige, gibt es keinen.
   */
  seitenBilder?: Record<string, HistorieSeitenBild>;
}

/** Screenshot einer Zielseite (BoardBild `screenshot:<schluessel>`), aufgenommen über `…/kampagnen-board/funnel/screenshot` */
export interface HistorieSeitenBild {
  url: string;
  stand: string;
}

export const HISTORIE_TOP_N = 15;

/** Gültige Quartale: `2025-Q4`. */
export function parseQuartal(q: string): { jahr: number; quartal: number } | null {
  const m = /^(\d{4})-Q([1-4])$/.exec(q);
  if (!m) return null;
  return { jahr: Number(m[1]), quartal: Number(m[2]) };
}

/** Erster und letzter Tag des Quartals als YYYY-MM-DD. */
export function quartalsZeitraum(jahr: number, quartal: number): { von: string; bis: string } {
  const startMonat = (quartal - 1) * 3;
  const von = new Date(Date.UTC(jahr, startMonat, 1));
  const bis = new Date(Date.UTC(jahr, startMonat + 3, 0));
  return { von: von.toISOString().slice(0, 10), bis: bis.toISOString().slice(0, 10) };
}

/** Standard: Q4 des Vorjahres. */
export function standardQuartal(heute = new Date()): string {
  return `${heute.getUTCFullYear() - 1}-Q4`;
}

/** Abgeschlossene Quartale, neueste zuerst; Meta liefert Insights höchstens 37 Monate zurück. */
export function waehlbareQuartale(heute = new Date()): string[] {
  const out: string[] = [];
  let jahr = heute.getUTCFullYear();
  let q = Math.floor(heute.getUTCMonth() / 3); // aktuelles Quartal (1..4) minus 1 = letztes abgeschlossenes
  if (q === 0) {
    jahr -= 1;
    q = 4;
  }
  for (let i = 0; i < 12; i++) {
    out.push(`${jahr}-Q${q}`);
    q -= 1;
    if (q === 0) {
      jahr -= 1;
      q = 4;
    }
  }
  return out;
}
