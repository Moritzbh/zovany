/**
 * ANGLE-BILANZ · Gewinn über Zeit je erster Anzeige und je Angle (Stufe 2 E-Com-Motor, seit 24.09.2026).
 *
 * Venon liefert Kohorten und Wiederkauf nur nach Erstkaufmonat, Erstprodukt und Kanal. Zovany kennt je Erstkauf die
 * Anzeige (Tagesreport) und je Bestellung die Kundenkennung (Shopify-Import). Daraus: welcher Angle holt Käufer, die
 * wiederkommen, und was bleibt je Neukunde nach 30, 60 und 90 Tagen.
 *
 * Rechenregeln stehen in docs/ANGLE-BILANZ.md.
 */

export const BILANZ_FENSTER = [30, 60, 90] as const;
export type BilanzFensterTage = (typeof BILANZ_FENSTER)[number];

/**
 * `reif`             mindestens ein Erstkauf-Tag liegt weit genug zurück und im Shopify-Datenfenster, gerechnet
 * `noch_nicht_reif`  die Erstkäufe liegen zu kurz zurück, das Fenster ist noch nicht abgelaufen (nie hochgerechnet)
 * `keine_daten`      die Shopify-Bestellungen reichen nicht so weit zurück (z. B. 90 Tage ohne read_all_orders)
 *                    oder Shopify ist nicht verbunden
 */
export type FensterStatus = "reif" | "noch_nicht_reif" | "keine_daten";

export interface BilanzFenster {
  tage: BilanzFensterTage;
  status: FensterStatus;
  /** Neukunden, deren Erstkauf-Tag plus Fenster vor dem Stichtag liegt und deren Erstkauf im Shopify-Datenfenster liegt */
  reifeKunden: number;
  /** davon mit Kundenkennung in Shopify. Nur diese können Folgekäufe haben, die übrigen zählen konservativ ohne */
  verfolgt: number;
  /** Spend der Tage, deren Erstkäufe reif sind (gleiche Tage wie die Kunden) */
  spend: number;
  /** spend ÷ reifeKunden */
  cac: number | null;
  /** DB1 der Erstkäufe der reifen Kunden, wie im Tagesreport gespeichert */
  db1Erstkauf: number;
  /** Folgebestellungen im Fenster, alle (auch Kleinstbestellungen und Stornos, sie kosten Geld) */
  folgekaeufe: number;
  /** DB1 dieser Folgebestellungen, gleiche Kostenlogik wie der Tagesreport */
  folgeDb: number;
  /** verfolgte Kunden mit mindestens einer echten Folgebestellung (ab Kleinstgrenze, nicht storniert) */
  wiederkaeufer: number;
  /** wiederkaeufer ÷ verfolgt */
  wiederkaufrate: number | null;
  /** DB1 Erstkauf plus Folge-DB minus Spend, Summe über die reifen Kunden. null, solange nicht reif */
  gewinn: number | null;
  /** gewinn ÷ reifeKunden */
  gewinnJeNeukunde: number | null;
}

export type BilanzZeilenArt = "anzeige" | "angle" | "ohne_angle" | "ohne_anzeige" | "gesamt";

export interface BilanzZeile {
  /** adId, Angle-Name, "ohne_angle", "ohne_anzeige" oder "gesamt" */
  schluessel: string;
  art: BilanzZeilenArt;
  name: string;
  angle: string | null;
  adId: string | null;
  kampagne: string | null;
  adset: string | null;
  /** Spend im ganzen Erstkauf-Zeitraum */
  spend: number;
  /** Erstkäufe (Neukunden) über Meta im Zeitraum, echte Bestellungen ab Kleinstgrenze */
  neukunden: number;
  /** spend ÷ neukunden */
  cac: number | null;
  /** DB1 der Erstkäufe */
  db1Erstkauf: number;
  /** db1Erstkauf minus spend */
  db2Erstkauf: number;
  /** Bestellungen von Bestandskunden über die Anzeige. Nur Info: sie zählen nicht als Ertrag der Anzeige (konservativ) */
  bestandskunden: number;
  fenster: BilanzFenster[];
  /** Bei Angle-Zeilen: die Anzeigen */
  kinder?: BilanzZeile[];
}

export interface BilanzMehrdeutig {
  /** Anzeigenname aus dem Tagesreport */
  name: string;
  adIds: string[];
  bestellungen: string[];
}

export interface AngleBilanzDatenlage {
  /** heute in der Zeitzone des Kunden, alle Fenster enden davor */
  stichtag: string;
  zeitzone: string;
  waehrung: string;
  reportsVon: string | null;
  reportsBis: string | null;
  tageMitReport: number;
  /** Tage ohne Report ab dem ersten Report bis gestern */
  tageOhneReport: number;
  /** Woher die Kundenkennung kommt. Venon liefert keine (GET /v1/orders nur Vor- und Nachname) */
  quelleKunden: "shopify" | "keine";
  shopifyVerbunden: boolean;
  /** Datenfenster: ältester Tag mit Shopify-Bestellungen in Zovany */
  shopifyVon: string | null;
  /** Stand der Shopify-Bestellungen (letzter Import) */
  shopifyBis: string | null;
  /** Scope read_all_orders vorhanden. Ohne ihn liefert Shopify nur 60 Tage Bestellungen */
  readAllOrders: boolean | null;
  /** Fenster, die mangels Daten nicht rechenbar sind */
  fensterFehlt: BilanzFensterTage[];
  /** Woher der DB der Folgekäufe kommt */
  folgeDbQuelle: "venon" | "shopify" | "gemischt" | null;
  hinweise: string[];
}

export interface AngleBilanzZuordnung {
  /** Erstkäufe über Meta im Zeitraum */
  erstkaeufe: number;
  /** davon einer Anzeige eindeutig zugeordnet */
  zugeordnet: number;
  mehrdeutig: BilanzMehrdeutig[];
  /** Erstkäufe ohne eindeutige Anzeige (Name unbekannt, Platzhalter wie „Meta laut UTM der Bestellung“) */
  ohneAnzeige: Array<{ name: string; bestellungen: string[] }>;
  /** Erstkäufe, deren Bestellung nicht in den Shopify-Daten liegt (keine Kundenkennung) */
  ohneKundenkennung: number;
  /** Kunden, die im Zeitraum zweimal als Neukunde zählen (nur der erste Kauf zählt als Erstkauf) */
  doppelteKunden: number;
  /** Erstkäufe, deren Kunde laut Shopify schon vorher bestellt hat */
  vorherBestellt: number;
}

export interface AngleBilanz {
  clientId: string;
  stand: string;
  /** Erstkauf-Zeitraum */
  von: string;
  bis: string;
  datenlage: AngleBilanzDatenlage;
  gesamt: BilanzZeile;
  /** Je Angle mit Anzeigen als Kinder, „ohne Angle“ am Ende */
  angles: BilanzZeile[];
  /** Neukunden ohne eindeutige Anzeige, ohne Spend. Zählen in `gesamt` mit */
  ohneAnzeige: BilanzZeile | null;
  zuordnung: AngleBilanzZuordnung;
  warnungen: string[];
}

/** Kurzform für den Claude-Kontext des Morgenlaufs, höchstens rund 1.500 Zeichen JSON. */
export interface AngleBilanzKompakt {
  stand: string;
  erstkaeufe: string;
  /** ein Satz zur Datenlage */
  daten: string;
  fenster: Record<string, FensterStatus>;
  gesamt: AngleKompaktZeile;
  angles: AngleKompaktZeile[];
  /** Angles, die aus Platzgründen fehlen */
  weitere?: number;
}

export interface AngleKompaktZeile {
  angle: string;
  werbung: number;
  neukunden: number;
  cac: number | null;
  /** Gewinn je Neukunde nach 30, 60, 90 Tagen, null wenn nicht reif */
  g30: number | null;
  g60: number | null;
  g90: number | null;
  /** reife Kunden je Fenster */
  r30: number;
  r60: number;
  r90: number;
  /** Wiederkaufrate im längsten reifen Fenster */
  wk: number | null;
}
