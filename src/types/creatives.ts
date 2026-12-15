/**
 * CREATIVES · Typen der Seite „Creatives“ (Frage: Welche Creatives tragen, welche nicht, und was ist neu?).
 * Rechnung in src/services/creative-analyse-service.ts, Kennzahl-Definitionen in src/lib/creative-metriken.ts.
 */

export const CREATIVE_ZEITRAEUME = [7, 14, 30, 90] as const;
export type CreativeZeitraum = (typeof CREATIVE_ZEITRAEUME)[number];

/** Lebenszyklus eines Creatives, gemessen an den Ausgaben seit dem ersten Tag (wie Motion) */
export type CreativeStufe = "neu" | "test" | "skaliert" | "winner";

export const STUFE_LABEL: Record<CreativeStufe, string> = {
  neu: "Neu",
  test: "Im Test",
  skaliert: "Skaliert",
  winner: "Winner",
};

export interface CreativeScores {
  /** Erste Sekunden: Retention nach 1 s und Hook Rate (nur Video) */
  hook: number | null;
  /** Dranbleiben: Hold Rate, Durchgesehen, Watch Time (nur Video) */
  watch: number | null;
  /** Klick: Link-CTR, bei Video zusätzlich Klick je Stopp */
  click: number | null;
  /** Kauf: Kauf je Klick und CPA (niedriger ist besser) */
  convert: number | null;
  /** Deckungsbeitrag nach Werbekosten je Euro Spend, aus den Tagesreports (Shop-Wahrheit) */
  profit: number | null;
}

export interface CreativeZeile {
  creativeKey: string;
  format: string | null;
  titel: string;
  text: string | null;
  vorschauBild: string | null;
  videoUrl: string | null;
  linkUrl: string | null;
  anzeigen: { adId: string; name: string; kampagne: string; spend: number }[];
  kampagnen: string[];
  /** Kampagne mit den meisten Ausgaben dieses Creatives, Vergleichsgruppe der Scores */
  hauptKampagne: string;
  /** Scores relativ zu dieser Gruppe gerechnet (Kampagne oder ganzes Konto, wenn die Kampagne zu klein ist) */
  vergleich: "kampagne" | "konto";
  aktiv: boolean;
  ersterTag: string | null;
  letzterTag: string | null;
  tageSeitLaunch: number | null;
  stufe: CreativeStufe;
  /** Ausgaben seit dem ersten Tag, Grundlage der Stufe */
  spendGesamt: number;

  spend: number;
  spendAnteil: number;
  kaeufe: number;
  umsatz: number;
  cpa: number | null;
  roas: number | null;
  linkCtr: number | null;
  cpm: number | null;
  kaufJeKlick: number | null;
  hookRate: number | null;
  holdRate: number | null;
  retention1s: number | null;
  watchSec: number | null;
  durchgesehen: number | null;
  klickJeStopp: number | null;
  kurve: number[] | null;
  /** DB2 nach Werbekosten aus den Tagesreports, null ohne Shop-Anbindung */
  db2: number | null;

  vorperiode: { spend: number; cpa: number | null; roas: number | null } | null;
  scores: CreativeScores;
  /** Genug Ausgaben für Scores (Mindestspend) */
  bewertbar: boolean;
  /** Ermüdung: letzte 7 Tage gegen die 7 davor (nur bei laufenden Creatives mit genug Ausgaben), sonst null */
  ermuedung: CreativeErmuedung | null;
  /** Kurzfassung der Videoanalyse (Gemini), null ohne Analyse; Transkript und Szenen lädt das Panel nach */
  video: { hookText: string | null; hookTyp: string | null; format: string | null } | null;
}

export interface CreativeErmuedung {
  /** deutlich: CTR fällt und CPC steigt jeweils um mindestens 20 %; beginnt: CTR fällt so, der CPC hält noch */
  stufe: "deutlich" | "beginnt";
  ctrVeraenderung: number | null;
  cpcVeraenderung: number | null;
  cpmVeraenderung: number | null;
  /** Mittlere Tagesfrequenz der letzten 7 Tage (nach Impressionen gewichtet, nur Tage mit Frequenz) */
  frequenz: number | null;
  spend7: number;
}

export interface VideoAnalyseDetail {
  /** laeuft: gerade in Arbeit; fehler mit endgueltig: keine weiteren Versuche */
  status: "ok" | "fehler" | "offen" | "laeuft";
  endgueltig?: boolean;
  dauerSek: number | null;
  sprache: string | null;
  hookText: string | null;
  hookBild: string | null;
  hookTyp: string | null;
  format: string | null;
  transkript: { von: number; bis: number; text: string }[];
  szenen: { von: number; bis: number; beschreibung: string }[];
  merkmale: {
    sprecher?: string;
    untertitel?: boolean;
    texteImBild?: string[];
    produktAbSek?: number;
    cta?: string;
    emotion?: string;
    musik?: boolean;
    hookGesprochen?: string;
    hookEingeblendet?: string;
  } | null;
  analysiertAm: string | null;
}

export interface LeaderboardZeile {
  rang: number;
  /** Rang der Vorwoche, null wenn nicht in den Top 10 */
  rangVorwoche: number | null;
  creativeKey: string;
  titel: string;
  vorschauBild: string | null;
  spend7: number;
  spendVorwoche: number;
  /** Wochen in den Top 10 innerhalb der letzten 12 Wochen */
  wochenImBoard: number;
  trend: "steigt" | "faellt" | "stabil" | "neu";
  cpa7: number | null;
}

export interface HitRateWoche {
  /** Montag der Woche */
  woche: string;
  gestartet: number;
  winner: number;
  hitRate: number | null;
  /** jünger als 28 Tage: Creatives hatten noch nicht die Zeit, Winner zu werden */
  offen: boolean;
}

export interface CreativeAnalyse {
  zeitraum: { tage: number; von: string; bis: string; vorVon: string; vorBis: string };
  waehrung: string;
  quelle: "datenbank";
  /** Tagesreports decken mindestens 80 % der Tage ab: DB2 und Profit Score verfügbar */
  mitProfit: boolean;
  /** Tage mit Tagesreport im Zeitraum */
  tageMitReport: number;
  grenzen: { mindestSpend: number; skaliertAb: number; winnerAb: number; medianSpend: number };
  summe: {
    creatives: number;
    spend: number;
    spendVorperiode: number;
    kaeufe: number;
    cpa: number | null;
    cpaVorperiode: number | null;
    roas: number | null;
    neu: number;
    winner: number;
    /** Anteil der Ausgaben auf Winnern und skalierten Creatives */
    anteilTraeger: number | null;
    traeger: number;
    /** Hit Rate über die reifen Wochen der letzten 12 */
    hitRate: number | null;
    /** Ausgaben auf Creatives ab Mindestspend ohne Kauf oder mit CPA über dem Konto-CPA */
    teuerSpend: number;
    teuerAnzahl: number;
    /** aktive Creatives, die gerade ermüden */
    ermuedet: number;
  };
  schnitt: {
    cpa: number | null;
    roas: number | null;
    linkCtr: number | null;
    kaufJeKlick: number | null;
    hookRate: number | null;
    holdRate: number | null;
    retention1s: number | null;
    watchSec: number | null;
    durchgesehen: number | null;
    klickJeStopp: number | null;
    /** DB2 aller Creatives mit Tagesreport ÷ deren Ausgaben */
    db2JeEuro: number | null;
    /** Wiedergabekurve aller Video-Creatives, je Sekunde nach Wiedergaben gewichtet */
    kurve: number[] | null;
  };
  zeilen: CreativeZeile[];
  leaderboard: LeaderboardZeile[];
  hitRate: HitRateWoche[];
  gelesenAm: string;
}
