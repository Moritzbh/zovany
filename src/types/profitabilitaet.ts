/**
 * PROFITABILITÄT · Media Buying über einen Zeitraum.
 *
 * Eine Zeile je Tag, Summen je Kalenderwoche und über den Zeitraum. Quelle sind ausschließlich die gespeicherten
 * Tagesreports (`DailyReport`, reportType META_SHOPIFY). Die Ansicht rechnet nichts neu, sie addiert. Ein Tag hat genau
 * einen Stand (`gezogen`); ein zweiter Abruf morgen liefert dieselben Zahlen, solange der Tag nicht neu gezogen wurde
 * (Cron: gestern und vorgestern, oder Live-Refresh im Tagesreport). Zählregel und Doppelzählschutz stehen im Tagesreport.
 */
import type { Ampel, Erstattung, Zuordnung } from "./tagesreport";

export interface ProfitZahlen {
  spend: number;
  /** Käufe laut Meta selbst (7-Day-Click), nur zum Abgleich, zählt nirgends */
  metaPurchases: number;
  /** Conversions über Meta: Shopify-Bestellungen, Venon-Zuordnung oder von Meta bestätigt, jede genau einmal */
  nMeta: number;
  /** davon nur über Metas Meldung belegt */
  nMetaNurMeta: number;
  /** Bestellwert brutto vor Erstattung */
  metaBestellwert: number;
  metaErstattetBetrag: number;
  /** Umsatz brutto nach Erstattung */
  metaUmsatz: number;
  /** Netto nach Erstattung, Nenner der Marge */
  metaNetto: number;
  metaCogs: number;
  /** Versand, Verpackung, Zahlungsgebühr aus dem Kostenmodell */
  metaBetriebskosten: number;
  metaDb1: number;
  /** DB1 minus Spend */
  db2Meta: number;
  /** Shop gesamt im selben Zeitraum, blended, zur Einordnung */
  shopOrdersEcht: number;
  shopUmsatzEcht: number;
  shopDb1: number;
  shopSpendAlle: number;
  shopDb2: number;
  /** Positionen ohne Einkaufspreis (COGS 0 gerechnet, DB zu hoch) */
  ohneEk: number;
  // ── Verhalten der Meta-Besucher (Meta-Pixel, Konto gesamt)
  impressions: number;
  linkClicks: number;
  lpv: number;
  atc: number;
  ic: number;
  // ── Alle Besucher (Shopify-Sitzungen, nur an Tagen mit Shopify-Anbindung und Sitzungsdaten)
  sitzungen: number;
  sitzungenWarenkorb: number;
  sitzungenCheckout: number;
  sitzungenKauf: number;
  tageMitSitzungen: number;
  // ── Amazon-Halo (Sellerboard), nur an Tagen mit Feed
  amazonUmsatz: number;
  tageMitAmazon: number;
}

/** AOV und Bestellungen je Kanal über den Zeitraum. Quelle: Venon-Zuordnung je Bestellung, ab der Kleinstgrenze. */
export interface ProfitKanal {
  kanal: string;
  /** „blended" = Shop gesamt (echte Bestellungen), sonst der Venon-Kanal, meta-ads = gezählte Conversions */
  label: string;
  spend: number;
  bestellungen: number;
  bestellwert: number;
  aov: number | null;
  neukunden: number;
  neukundenAnteil: number | null;
  /** Anteil an den echten Shop-Bestellungen */
  anteilBestellungen: number | null;
  /** Tage, an denen der Kanal die echten Werte hat (ältere Reports ohne) */
  tageMitDaten: number;
}

/** Funnel der Meta-Besucher über den Zeitraum mit Raten und Kosten je Schritt. */
export interface ProfitFunnel {
  impressions: number;
  linkClicks: number;
  lpv: number;
  atc: number;
  ic: number;
  conversions: number;
  ctr: number | null;
  lpvRate: number | null;
  atcRate: number | null;
  checkoutRate: number | null;
  kaufRateLpv: number | null;
  kaufRateKlick: number | null;
  cpc: number | null;
  cpLpv: number | null;
  cpAtc: number | null;
  cpCheckout: number | null;
  cpa: number | null;
}

export interface ProfitAbgeleitet {
  cpa: number | null;
  aovMeta: number | null;
  roasEcht: number | null;
  db2Marge: number | null;
  ampel: Ampel;
}

export interface ProfitTag extends ProfitZahlen, ProfitAbgeleitet {
  tag: string;
  /** Zeitpunkt des Ziehens, null wenn kein Report vorliegt */
  gezogen: string | null;
  /** Report für den laufenden Tag, unvollständig */
  intraday: boolean;
  /** Kein gespeicherter Report. Zeile zählt in keiner Summe */
  fehlt: boolean;
  stopLoss: boolean;
}

export interface ProfitSumme extends ProfitZahlen, ProfitAbgeleitet {
  von: string;
  bis: string;
  tage: number;
  tageMitReport: number;
  tageFehlend: number;
  tageIntraday: number;
}

export interface ProfitWoche extends ProfitSumme {
  /** ISO-Woche, z. B. 2026-W37 */
  kw: string;
}

/**
 * Eine Ebene im Kampagnenbaum, aufsummiert über den Zeitraum (seit 16.09.2026 Vorgabe: nie nur blended).
 * Quelle sind die Anzeigen der gespeicherten Tagesreports; `rest` ist die Differenz zur Bilanz (Käufe ohne
 * eindeutige Anzeige, Stornokorrektur), damit die Summe aller Zeilen genau der Bilanz entspricht.
 */
export interface ProfitEbene {
  ebene: "kampagne" | "adset" | "anzeige" | "rest";
  name: string;
  kampagne: string;
  adset: string | null;
  spend: number;
  /** Anteil am Spend des Zeitraums */
  anteilSpend: number | null;
  /** Gezählte Conversions (Zählregel des Tagesreports, jede Bestellung genau einmal) */
  conversions: number;
  bestellwert: number;
  erstattetBetrag: number;
  /** Umsatz brutto nach Erstattung */
  umsatz: number;
  netto: number;
  db1: number;
  /** DB1 minus Spend */
  db2: number;
  db2Marge: number | null;
  cpa: number | null;
  roasEcht: number | null;
  ampel: Ampel;
  /** Tage mit Spend */
  tage: number;
  kinder: ProfitEbene[];
  /** Meta-ID der Anzeige, nur auf der Ebene `anzeige` (Schlüssel für Urteile in den Testrunden) */
  adId?: string | null;
  /** Creative-Diagnose aus denselben Tagesreports; fehlt bei der Restzeile */
  diagnose?: ProfitDiagnose;
}

/**
 * Creative-Diagnose einer Baumzeile (seit 19.09.2026, Testrunden). Summen aus den Anzeigen der gespeicherten
 * Tagesreports, Raten immer aus den Summen gerechnet, nie als Mittel von Tagesraten.
 */
export interface ProfitDiagnose {
  impressions: number;
  linkClicks: number;
  /** Seitenaufrufe der Zielseite */
  lpv: number;
  /** Produktseite erreicht (ViewContent); bei Anzeigen auf eine Vorstufe ist das die Übergabe zur Produktseite */
  viewContent: number;
  atc: number;
  ic: number;
  ctr: number | null;
  cpm: number | null;
  cpc: number | null;
  /** Seitenaufrufe je Link-Klick */
  lpvRate: number | null;
  /** Warenkörbe je Seitenaufruf */
  atcRate: number | null;
  /** Kosten je Warenkorb */
  cpAtc: number | null;
  /** 3-Sekunden-Views je Impression, nur über Video-Anzeigen gerechnet */
  hookRate: number | null;
  /** ThruPlays je Impression, nur über Video-Anzeigen gerechnet */
  holdRate: number | null;
}

/** Kennzahlen einer Kampagne in einer Kalenderwoche oder über den Zeitraum. */
export interface ProfitZelle {
  spend: number;
  conversions: number;
  db2: number;
  db2Marge: number | null;
  cpa: number | null;
  ampel: Ampel;
}

/** DB2 je Kampagne und Kalenderwoche (Schlüssel ISO-Woche wie in `wochen`). */
export interface ProfitKampagnenWoche {
  kampagne: string;
  /** Differenz zur Wochensumme der Bilanz, keiner Anzeige zugeordnet */
  rest: boolean;
  wochen: Record<string, ProfitZelle>;
  summe: ProfitZelle;
}

export interface ProfitBestellung {
  tag: string;
  nr: string;
  brutto: number;
  erstattung: Erstattung | null;
  erstattet: number;
  neu: boolean;
  anzeige: string;
  beleg: "venon" | "meta" | "shopify" | "utm";
  /** Wie die Bestellung bei Meta ankommt (klick, view, nur_shop, meta_ohne_venon, shopify_journey, bestell_utm); null bei alten Reports */
  zuordnung: Zuordnung | null;
  db1: number | null;
  ekFehlt: boolean;
}

/** Warum die gezählten Conversions von Metas eigener Zahl abweichen. Summen über den Zeitraum. */
export interface ProfitAbgleich {
  /** Käufe laut Meta (7-Day-Click) */
  metaMeldet: number;
  /** Gezählte Conversions (Shopify-Bestellungen, jede genau einmal) */
  gezaehlt: number;
  /** davon auch in Metas Zahl enthalten: klick und meta_ohne_venon */
  inMetasZahl: number;
  /** davon bei Meta nicht enthalten: view, nur_shop, shopify_journey und bestell_utm */
  fehltBeiMeta: number;
  klick: number;
  view: number;
  nurShop: number;
  metaOhneVenon: number;
  /** Meta laut Shopify-Journey, weder Meta noch Venon ordnen zu */
  shopifyJourney: number;
  /** Meta laut UTM der Bestellung, weder Meta noch Venon noch Shopify-Journey ordnen zu (seit 15.09.2026) */
  bestellUtm: number;
  ohneEinstufung: number;
  /** Käufe, die Meta meldet und die keine Bestellung belegt. Nicht gezählt */
  offen: number;
}

export interface Profitabilitaet {
  von: string;
  bis: string;
  /** Erster Tag mit gespeichertem Report für diesen Kunden, für den Preset „seit Beginn" */
  ersterTag: string | null;
  summe: ProfitSumme;
  wochen: ProfitWoche[];
  tage: ProfitTag[];
  /** Kampagne → Anzeigengruppe → Anzeige, sortiert nach DB2, letzte Zeile ggf. der Rest zur Bilanz (seit 16.09.2026) */
  baum: ProfitEbene[];
  /** DB2 je Kampagne und Kalenderwoche, Reihenfolge wie im Baum, letzte Zeile ggf. der Rest (seit 16.09.2026) */
  kampagnenWochen: ProfitKampagnenWoche[];
  bestellungen: ProfitBestellung[];
  abgleich: ProfitAbgleich;
  /** AOV je Kanal, blended zuerst, dann meta-ads, dann nach Bestellwert */
  kanaele: ProfitKanal[];
  funnel: ProfitFunnel;
  /** Tage ohne Report im Zeitraum (vergangene Tage) */
  fehlend: string[];
  /** In diesem Abruf nachgezogen und gespeichert */
  nachgezogen: string[];
  /** Grenzwerte, wie im jüngsten Report des Zeitraums */
  breakEvenRoas: number | null;
  cpaBreakEven: number | null;
}
