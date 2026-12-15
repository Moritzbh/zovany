/**
 * TESTRUNDEN · Typen.
 *
 * Eine Testrunde ist ein festes Zeitfenster plus die Kampagnen, die darin getestet wurden, plus das, was kein System
 * weiß: Hypothese, Aufbau, Ergebnis, Learning und das Urteil je Anzeige. Alle Zahlen kommen aus denselben gespeicherten
 * Tagesreports wie die Profitabilität und werden mit demselben Baum gerechnet (`baumAusReports`). Die Runde legt nur
 * das Fenster und die Auswahl fest, sie rechnet nichts neu.
 *
 * Abgrenzung: Die Profitabilität beantwortet „was hat ein beliebiger Zeitraum verdient“ (frei wählbar, mit Wochen).
 * Die Testrunden beantworten „was haben wir getestet und was kam dabei heraus“ (feste Fenster, mit Urteil).
 */
import type { Ampel } from "@/types/tagesreport";
import type { ProfitEbene } from "@/types/profitabilitaet";

export const TEST_URTEILE = ["gewinner", "kandidat", "offen", "verlierer"] as const;
export type TestUrteil = (typeof TEST_URTEILE)[number];

export const TEST_URTEIL_LABEL: Record<TestUrteil, string> = {
  gewinner: "Gewinner",
  kandidat: "Kandidat",
  offen: "Offen",
  verlierer: "Verlierer",
};

/** Was der Mensch festlegt. Tage als JJJJ-MM-TT, `bis` leer heißt: die Runde läuft noch. */
export interface TestrundeDefinition {
  id: string;
  schluessel: string;
  name: string;
  von: string;
  bis: string | null;
  /** Kampagnennamen, wie sie im Tagesreport stehen */
  kampagnen: string[];
  hypothese: string | null;
  aufbau: string | null;
  ergebnis: string | null;
  learning: string | null;
  sortierung: number;
}

export interface TestUrteilEintrag {
  adId: string;
  anzeige: string;
  urteil: TestUrteil;
  learning: string | null;
}

export interface TestrundeSumme {
  spend: number;
  conversions: number;
  umsatz: number;
  netto: number;
  db1: number;
  db2: number;
  db2Marge: number | null;
  cpa: number | null;
  ampel: Ampel;
}

export interface Testrunde extends TestrundeDefinition {
  laeuft: boolean;
  /** Letzter Tag, der in die Zahlen eingeht (bei laufenden Runden der jüngste Report) */
  bisGerechnet: string;
  tage: number;
  tageMitReport: number;
  tageFehlend: string[];
  summe: TestrundeSumme;
  gruppenMitSpend: number;
  gruppenImPlus: number;
  anzeigenMitSpend: number;
  anzeigenImPlus: number;
  /** Kampagne → Anzeigengruppe → Anzeige, nur die Kampagnen der Runde, ohne Restzeile */
  baum: ProfitEbene[];
  /** Urteil und Learning je Anzeige, Schlüssel ist die Meta-ID der Anzeige */
  urteile: Record<string, TestUrteilEintrag>;
}

/** Eine Anzeige, die in ihrer Runde Geld verdient hat: das, was eine blended Zahl verdeckt. */
export interface TestSignal {
  rundeId: string;
  runde: string;
  kampagne: string;
  adset: string;
  anzeige: string;
  adId: string | null;
  spend: number;
  conversions: number;
  cpa: number | null;
  db2: number;
  db2Marge: number | null;
  urteil: TestUrteil | null;
}

/** Spend im Gesamtzeitraum, der zu keiner Runde gehört. Steht da, damit nichts still durchfällt. */
export interface TestOhneRunde {
  spend: number;
  db2: number;
  conversions: number;
  kampagnen: { name: string; spend: number; von: string; bis: string }[];
}

export interface Testrunden {
  clientId: string;
  stand: string;
  von: string | null;
  bis: string | null;
  gesamt: TestrundeSumme;
  runden: Testrunde[];
  signale: TestSignal[];
  ohneRunde: TestOhneRunde;
  /** Verletzte Regeln, zum Beispiel dieselbe Kampagne am selben Tag in zwei Runden (würde doppelt zählen) */
  warnungen: string[];
}
