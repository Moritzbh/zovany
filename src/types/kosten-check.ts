/**
 * KOSTEN-CHECK · Stimmen die Kosten, mit denen Venon (und damit der Tagesreport) den Gewinn rechnet?
 *
 * Anlass: fehlen in Venon Versandkosten, Zahlungsgebühren oder Einkaufspreise, ist der gezeigte Gewinn zu hoch.
 * Der Check liest Venons Kosten und gleicht sie mit Shopify und den Bestellungen ab.
 * Schreiben kann er nur Einkaufspreise, und nur auf Klick („In Venon übernehmen“) mit einem Schlüssel mit cost:write.
 */

export type KostenBefundArt =
  /** Variante verkauft, in Venon ohne Einkaufsregel (Venon rechnet Rückfall-Prozent oder 0), ohne Venon: kein EK in Shopify */
  | "ek_fehlt"
  /** Einkaufsregel in Venon weicht vom Einkaufspreis in Shopify ab */
  | "ek_abweichung"
  /** Gespeicherte Tagesreports rechnen Positionen ohne Einkauf, die Venon inzwischen kennt: Tage neu ziehen */
  | "report_ohne_ek"
  /** Zahlungsart der letzten 30 Tage ohne Gebühr in Venon */
  | "zahlart_ohne_gebuehr"
  /** Kein Versandprofil oder Versand 0 */
  | "versand_fehlt"
  /** Eigenes Kostenmodell (ohne Venon) nicht gepflegt oder mit 0 */
  | "kostenmodell"
  /** Auffälligkeit ohne Wirkung auf den Tagesreport */
  | "hinweis";

export type KostenSchwere = "hoch" | "mittel" | "info";

export interface KostenBefund {
  /** stabil je Objekt, z. B. "ek_fehlt:variant:40000000000001" */
  id: string;
  art: KostenBefundArt;
  schwere: KostenSchwere;
  /** Produkt und Variante, Zahlungsart, Versandprofil, Feld des Kostenmodells */
  objekt: string;
  /** Zahl in der Shopwährung oder Text */
  venonWert: number | string | null;
  shopifyWert: number | string | null;
  vorschlag: string;
  /** betroffene Bestellungen der letzten 30 Tage, null wenn nicht bekannt */
  bestellungen30: number | null;
  /** bis zu acht Bestellnummern als Beleg */
  beispiele: string[];
  /**
   * Um so viel liegt der Gewinn in Venon (und im Tagesreport) über die letzten 30 Tage zu hoch, in der Shopwährung.
   * Negativ: zu niedrig. Aus echten Positionen oder Bestellungen gerechnet, null wenn nicht rechenbar.
   */
  wirkung30: number | null;
  /** woraus die Wirkung gerechnet ist */
  wirkungBasis: string | null;
  /** nur Einkaufspreise mit bekanntem Zielwert lassen sich in Venon übernehmen */
  uebernehmbar: boolean;
  ziel: { variantId: string; wert: number } | null;
}

export interface KostenCheck {
  clientId: string;
  stand: string;
  /** venon: Venons Kosten gegen Shopify · kostenmodell: ohne Venon, eigenes Kostenmodell und Shopify-Einkaufspreise */
  quelle: "venon" | "kostenmodell";
  waehrung: string;
  venon: {
    verbunden: boolean;
    /** Schlüssel mit cost:write hinterlegt (nötig für „In Venon übernehmen“) */
    costKey: boolean;
    shop: string | null;
    /** gelesene Venon-Endpunkte */
    gelesen: string[];
    fehler: string[];
  };
  shopify: { verbunden: boolean; variantenMitEk: number; varianten: number };
  zeitraum: { von: string; bis: string };
  bestellungen30: number | null;
  befunde: KostenBefund[];
  /** Summe der bekannten Wirkungen (nur Befunde mit Zahl) */
  summeWirkung30: number | null;
  hinweise: string[];
}

export interface KostenUebernahmeErgebnis {
  id: string;
  variantId: string;
  objekt: string;
  soll: number;
  /** nach dem Schreiben aus Venon zurückgelesen */
  ist: number | null;
  ok: boolean;
  fehler: string | null;
}

export interface KostenUebernahme {
  stand: string;
  geschrieben: number;
  bestaetigt: number;
  ergebnisse: KostenUebernahmeErgebnis[];
  /** Befund-IDs, die nicht übernehmbar waren (kein Einkaufspreis, kein Zielwert, unbekannt) */
  uebersprungen: string[];
  hinweis: string;
}
