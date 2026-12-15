/**
 * Tagesreport Meta gegen Shopify — Typen.
 * Gleiche Struktur wie das ursprüngliche Python-Skript, damit beide dasselbe Bild liefern.
 */

/**
 * Eine Regel des Post-Purchase-Upsell-Setups eines Shops (seit Stufe 2, 03.10.2026). Greift nur für Positionen, die
 * über die Lücke in den Positions-IDs schon als nachträglich erkannt sind; der Titel entscheidet, welche Regel gilt.
 *  preis           fester Preis für die Position (bei Menge 1)
 *  jeStueckAbZwei  ab Menge 2 dieser Preis je Stück (statt `preis`)
 *  rabattSatz      sonst: Listenpreis × (1 − rabattSatz) × Menge
 * Ohne passende Regel wird kein Preis erfunden (Kandidat ist dann der Listenpreis der Position).
 */
export interface UpsellRegel {
  /** Teil des Positionstitels, Groß- und Kleinschreibung egal, z. B. "Classic" */
  titelMuster: string;
  preis?: number;
  rabattSatz?: number;
  jeStueckAbZwei?: number;
}

/** Welchen Wert der Meta-Pixel beim Kauf meldet: brutto (mit Versand), ohne Versand, oder beides prüfen (auto). */
export type MetaWertBasis = "brutto" | "ohneVersand" | "auto";

export interface TagesreportSettings {
  /** Versand je Bestellung in Shop-Währung */
  versandJeBestellung: number;
  /** Verpackung je Paket */
  pickpackJePaket: number;
  /** Verpackung je Artikel */
  pickpackJeArtikel: number;
  /** Zahlungsgebühr, Anteil vom Brutto (0.0427 = 4,27 %) */
  gebuehrSatz: number;
  /** Zahlungsgebühr fix je Bestellung */
  gebuehrFix: number;
  /** Bestellungen unter diesem Bruttowert zählen als Kleinstbestellung (Prämie, Gutschein). 0 = keine Grenze */
  kleinstbestellungBrutto: number;
  /** MwSt-Satz für die Umrechnung brutto → netto */
  mwst: number;
  /** CPA-Grenzen in Shop-Währung, null = nicht gesetzt (seit Stufe 2 kein Alpenquell-Standard mehr) */
  cpaSkalieren: number | null;
  cpaHalten: number | null;
  cpaBreakEven: number | null;
  /** Break-even-ROAS zur Einordnung, null = nicht gesetzt */
  breakEvenRoas: number | null;
  /** Spend ohne Kauf am Tag, ab dem der Tag gestoppt wird. null = Stop-Loss aus */
  stopLossSpend: number | null;
  /** Bezeichnung der Kleinstbestellungen, nur Anzeige */
  kleinstbestellungLabel: string;
  /**
   * Tagesgrenzen in dieser IANA-Zeitzone. Leer: wird je Kunde bestimmt (Shopify `shop.ianaTimezone`, sonst Zeitzone
   * des Meta-Werbekontos). Muss zur Zeitzone des Werbekontos passen.
   */
  zeitzone?: string;
  /** Währung des Shops. Leer: Shopify `shop.currencyCode`. Weicht die Währung des Werbekontos ab, findet keine Wertsuche statt. */
  waehrung?: string;
  /** Nur ohne Venon: Wareneinsatz als Anteil vom Netto, wenn in Shopify kein Einkaufspreis gepflegt ist (0.3 = 30 %) */
  wareneinsatzSatz?: number;
  /** Post-Purchase-Upsell-Setup des Shops, siehe UpsellRegel. Leer: kein Regelabzug */
  upsellRegeln?: UpsellRegel[];
  /** Abstand der Positions-IDs innerhalb eines Shopify-Checkouts (Standard 32768) */
  positionsIdSchritt?: number;
  /** Wertbasis des Meta-Pixels, Standard auto */
  metaWertBasis?: MetaWertBasis;
}

export type Ampel =
  | "skalieren"
  | "halten"
  | "beobachten"
  | "ueber_break_even"
  | "kein_kauf"
  | "ohne_spend";

export interface TagesreportAd {
  kampagne: string;
  adset: string;
  anzeige: string;
  adId: string;
  spend: number;
  impressions: number;
  linkClicks: number;
  ctr: number | null;
  cpc: number | null;
  cpm: number | null;
  lpv: number;
  atc: number;
  ic: number;
  metaKaeufe: number;
  /** Von Meta im Fenster 7-Day-Click gebucht */
  metaKaeufeKlick?: number;
  /** Von Meta nur als 1-Day-View gebucht, zählt bei Attribution ohne View nicht mit */
  metaKaeufeView?: number;
  /** Venons attributed_orders, nur Anzeige. Bis 02.10.2026 stand hier die gezählte Zahl (Rückfall auf Venon), seit 03.10.2026 in `conversions` */
  venonBestellungen: number;
  venonUmsatz: number;
  /** Spend ÷ conversions */
  cpa: number | null;
  /** true, wenn die Anzeige am Tag nicht ausgeliefert wurde (alte Kampagne) */
  alt: boolean;

  // ── Erstattungen und Gewinn je Anzeige, aus den zugeordneten Meta-Bestellungen ab der Kleinstgrenze.
  /** Belegte Meta-Bestellungen dieser Anzeige (Venon-Zuordnung, Metas Meldung, Journey, UTM). Σ über alle Anzeigen
   *  plus Bestellungen ohne Anzeige = nMeta. CPA und Kaufrate rechnen darauf, nicht auf venonBestellungen (seit 03.10.2026).
   *  Reports vor dem 03.10.2026 haben das Feld nicht, dort steht die Zahl in venonBestellungen */
  conversions?: number;
  /** Bestellwert brutto vor Erstattung */
  bestellwert?: number;
  /** Anzahl erstatteter Bestellungen, voll oder teilweise */
  erstattet?: number;
  erstattetBetrag?: number;
  /** Erstatteter Betrag ÷ Bestellwert. Häufen sich Erstattungen an einer Anzeige, ist es ein Creative-Thema */
  erstattungsquote?: number | null;
  db1?: number;
  netto?: number;

  /** Was die Besucher dieser Anzeige auf der Seite taten (PostHog), fehlt ohne PostHog-Verbindung */
  seite?: import("@/types/seiten-funnel").TagesreportSeite | null;

  // ── Creative-Diagnose. Optional, weil ältere gespeicherte Reports sie nicht haben.
  /** Erreichte Personen */
  reach?: number;
  /** Impressionen je Person. Ab etwa 2 am Tag wird es eng */
  frequency?: number | null;
  outboundClicks?: number;
  /** Content-Aufrufe (ViewContent), im Ads Manager „Content-Aufrufe" */
  viewContent?: number;
  /** 3-Sekunden-Views (Metas Aktion `video_view`). In Reports, die vor dem 19.09.2026 gezogen wurden, stehen hier noch gestartete Wiedergaben */
  video3s?: number;
  thruplays?: number;
  /** 3-Sekunden-Views ÷ Impressionen. Benchmark über 40 % */
  hookRate?: number | null;
  /** ThruPlays ÷ Impressionen. Benchmark über 10 % */
  holdRate?: number | null;
  p25?: number;
  p50?: number;
  p75?: number;
  p95?: number;

  // ── Funnel-Raten je Anzeige
  /** Warenkorb ÷ Link-Klicks */
  atcRate?: number | null;
  /** Checkout ÷ Warenkorb */
  checkoutRate?: number | null;
  /** Bestellungen laut Venon ÷ Link-Klicks */
  kaufRate?: number | null;
  cpViewContent?: number | null;
  cpAtc?: number | null;
  cpCheckout?: number | null;
}

export interface TagesreportGruppe {
  name: string;
  spend: number;
  impressions: number;
  linkClicks: number;
  metaKaeufe: number;
  /** Σ Venons attributed_orders der Anzeigen, nur Anzeige (siehe TagesreportAd.venonBestellungen) */
  venonBestellungen: number;
  venonUmsatz: number;
  /** Σ belegte Conversions der Anzeigen. CPA und Ampel rechnen darauf. Reports vor dem 03.10.2026 ohne Feld */
  conversions?: number;
  /** Media-CPA, inklusive erstatteter Bestellungen */
  cpa: number | null;
  /** Ampel nach DB2-Marge der Gruppe (seit 10.09.2026, vorher nach CPA) */
  ampel: Ampel;
  bestellwert?: number;
  erstattet?: number;
  erstattetBetrag?: number;
  erstattungsquote?: number | null;
  db1?: number;
  netto?: number;
  db2?: number;
  db2Marge?: number | null;
  /** Seiten-Funnel der Anzeigen dieser Gruppe (PostHog), null ohne Verbindung oder ohne Daten. Ergänzt 28.09.2026 */
  seite?: import("@/types/seiten-funnel").TagesreportSeite | null;
}

/**
 * Wie eine Bestellung bei Meta ankommt. Die Bestellung ist in jedem Fall echt und im Shop gezählt,
 * die Einstufung sagt nur, ob Meta sie sich selbst zuschreibt.
 *
 * `klick`     Meta bucht sie im Attributionsfenster 7-Day-Click. Beide Seiten einig.
 * `view`      Meta hat den Kauf gesehen, ordnet ihn aber einer Impression zu (1-Day-View).
 *             Da die Kampagne auf 7-Day-Click ohne View steht, fehlt sie in Metas gemeldeter Zahl.
 * `nur_shop`  Meta meldet gar nichts. Die Zuordnung kommt allein aus der Landing-URL über Venon.
 * `meta_ohne_venon`  Meta bucht sie als Klick, Venon ordnet sie keiner Anzeige zu (meist Kauf ohne Consent).
 *             Beleg ist der Bestellwert aus Metas Meldung, der zu einer Shopify-Bestellung des Tages passt.
 *             Zählt voll als Conversion (Vorgabe 12.09.2026: es zählt, was wirklich über die Ads kam).
 * `shopify_journey`  Weder Meta noch Venon ordnen zu, aber Shopifys Journey der Bestellung nennt als letzten
 *             Besuch Meta (UTM, Referrer facebook/instagram). Beleg direkt aus Shopify (seit 12.09.2026).
 * `bestell_utm`  Weder Venon noch Meta noch Shopifys Journey ordnen zu, aber die Bestellung trägt als
 *             Notiz-Attribut die UTM einer bezahlten Meta-Anzeige (utm_source meta, facebook, instagram).
 *             Beleg aus Shopify direkt oder Klaviyos „Placed Order“ (seit 15.09.2026).
 */
export type Zuordnung = "klick" | "view" | "nur_shop" | "meta_ohne_venon" | "shopify_journey" | "bestell_utm";

export interface TagesreportMetaBestellung {
  nr: string;
  zeit: string;
  brutto: number;
  neu: boolean;
  anzeige: string;
  db1: number | null;
  artikel: string;
  /** Optional, ältere gespeicherte Reports haben das Feld nicht */
  zuordnung?: Zuordnung;
  /** Woher der Beleg kommt: Venon-Zuordnung, Metas Meldung (Bestellwert), Shopifys Journey oder die UTM der Bestellung. Optional, ältere Reports ohne */
  beleg?: "venon" | "meta" | "shopify" | "utm";
  /** Direkt aus Shopify, wenn verbunden: Journey-Kanal, Storno, Versand */
  shopify?: TagesreportShopifyBestellung;
  /** true, wenn Meta die Bestellung auch beim ersten Klick beansprucht, die Journey also rein über Meta lief */
  erstkontaktMeta?: boolean;
  /** Nur bei Beleg `meta`: Venon führt die Bestellung unter diesem anderen Kanal (Mehrkontakt, z. B. #9834 am 26.09.2026: organic). Zählt trotzdem */
  mehrkontakt?: string;
  /** Erstattung laut Venon, voll oder teilweise. Die Bestellung zählt trotzdem als Conversion */
  erstattung?: Erstattung | null;
  /** Erstatteter Betrag in EUR. `brutto` bleibt der Bestellwert vor Erstattung */
  erstattet?: number;
  /** Positionen ohne Einkaufspreis. Venon rechnet sie mit COGS 0, der DB1 ist dann zu hoch */
  ekFehlt?: string[];
  /** true, wenn Venon die Bestellung noch nicht führt: Netto und COGS aus Shopify, Venons Zahlen folgen (seit 03.10.2026) */
  vorlaeufig?: boolean;
}

/** `voll` heißt Venon refund_status full oder Erstattung = Brutto, `teil` jede kleinere Erstattung. */
export type Erstattung = "voll" | "teil";

/** Position, die Venon ohne Einkaufspreis führt (product_cost null) und mit COGS 0 rechnet. */
export interface TagesreportOhneEk {
  nr: string;
  position: string;
  /** gehört zu einer Meta-Bestellung */
  meta: boolean;
}

export const ZUORDNUNG_LABEL: Record<Zuordnung, string> = {
  klick: "Klick, von Meta bestätigt",
  view: "bei Meta nur als View",
  nur_shop: "nur in Shopify",
  meta_ohne_venon: "Klick, von Meta bestätigt, Venon ohne Zuordnung",
  shopify_journey: "Meta laut Shopify-Journey",
  bestell_utm: "Meta laut UTM der Bestellung",
};

/** Eine Bestellung, wie Shopify sie direkt liefert (Admin API), auf den Report reduziert. */
export interface TagesreportShopifyBestellung {
  nr: string;
  zeit: string;
  brutto: number;
  erstattet: number;
  /** Zeitpunkte der Erstattungen */
  erstattungen: Array<{ zeit: string; betrag: number }>;
  storniertAm: string | null;
  stornoGrund: string | null;
  /** storniert, ohne dass je eine Lieferung angelegt wurde: Ware nicht verloren, nur die Zahlungsgebühr bleibt */
  stornoVorVersand: boolean;
  versandstatus: string | null;
  versendetAm: string | null;
  finanzstatus: string | null;
  neukunde: boolean | null;
  /** Kanal aus der Journey (letzter Besuch, sonst erster): meta, google, email, direct, organic, andere, unbekannt */
  kanalJourney: string;
  besuche: number | null;
  letzterBesuch: { quelle: string | null; utmSource: string | null; utmMedium: string | null; utmCampaign: string | null; utmContent: string | null; referrer: string | null; landing: string | null } | null;
  ersterBesuch: { quelle: string | null; utmSource: string | null; utmCampaign: string | null; landing: string | null } | null;
  quelleShop: string | null;
}

/** Shopify direkt, Block im Tagesreport (nur wenn der Kunde verbunden ist). */
export interface TagesreportShopify {
  shop: string;
  gezogen: string;
  /** Bestellungen des Tages laut Shopify (ohne Test), davon echte ab Kleinstgrenze */
  bestellungen: number;
  bestellungenEcht: number;
  bestellwertEcht: number;
  /** Abgleich gegen Venon: Nummern, die nur eine Seite kennt. nurShopify ist seit 03.10.2026 leer, weil solche
   *  Bestellungen als vorläufige ins Bestelluniversum kommen (siehe `vorlaeufig`) */
  nurShopify: string[];
  nurVenon: string[];
  /** Bestellungen, die Shopify kennt und Venon noch nicht: zählen mit Netto und COGS aus Shopify, bis Venon sie führt */
  vorlaeufig?: string[];
  /** Stornierte Bestellungen, davon vor dem Versand */
  storniert: string[];
  stornoVorVersand: string[];
  /** Echte Bestellungen je Journey-Kanal */
  journeyKanaele: Record<string, number>;
  /** Meta laut Shopify-Journey, die weder Meta noch Venon zuordnen und deshalb zusätzlich zählen */
  metaNurJourney: string[];
  sitzungen: { sitzungen: number; mitWarenkorb: number; mitCheckout: number; mitKauf: number } | null;
  sitzungenFehler: string | null;
  liste: TagesreportShopifyBestellung[];
}

export interface TagesreportKanal {
  kanal: string;
  spend: number;
  /** Venon analytics/channels: verteilte Bestellungen (halbe möglich), inklusive Kleinstbestellungen */
  bestellungen: number;
  umsatz: number;
  neukunden: number;
  venonProfit: number;
  // ── Seit 12.09.2026: echte Bestellungen je Kanal aus attribution/orders (ab der Kleinstgrenze, jede ganz).
  //    Für meta-ads sind es die gezählten Conversions des Reports. Optional, ältere Reports haben sie nicht.
  bestellungenEcht?: number;
  /** Bestellwert brutto vor Erstattung */
  bestellwertEcht?: number;
  /** Bestellwert ÷ echte Bestellungen */
  aovEcht?: number | null;
  neukundenEcht?: number;
}

export interface TagesreportProdukt {
  name: string;
  variante: string | null;
  menge: number;
  umsatz: number;
}

export interface Tagesreport {
  tag: string;
  gezogen: string;
  intraday: boolean;
  settings: TagesreportSettings;
  /** Woher Bestellungen und Kosten kommen: venon (Standard, auch bei älteren Reports ohne Feld) oder shopify (ohne Venon) */
  quelle?: "venon" | "shopify";

  // Meta Selbstauskunft, Konto gesamt
  spend: number;
  impressions: number;
  linkClicks: number;
  ctr: number | null;
  cpc: number | null;
  cpm: number | null;
  lpv: number;
  atc: number;
  ic: number;
  /** Konto gesamt, Creative-Diagnose. Optional wegen älterer gespeicherter Reports. */
  reach?: number;
  frequency?: number | null;
  outboundClicks?: number;
  viewContent?: number;
  video3s?: number;
  thruplays?: number;
  hookRate?: number | null;
  holdRate?: number | null;
  metaPurchases: number;
  /** Aufteilung von Metas Meldung, siehe Zuordnung */
  metaPurchasesKlick?: number;
  metaPurchasesView?: number;
  /** Bestellungen nach Einstufung, Summe ergibt nMeta */
  zuordnungKlick?: number;
  zuordnungView?: number;
  zuordnungNurShop?: number;
  zuordnungMetaOhneVenon?: number;
  /** Conversions, die nur die UTM der Bestellung belegt (weder Venon noch Meta noch Shopify-Journey), in nMeta enthalten */
  zuordnungUtm?: number;
  /** Woher die UTM der Bestellungen kam und für wie viele Bestellungen des Tages sie vorlag. null = keine Quelle verbunden */
  bestellUtm?: { quelle: "shopify" | "klaviyo" | "shopify_klaviyo"; mitUtm: number; fehler: string | null } | null;
  /** Conversions, die nur Metas Meldung belegt (Venon ohne Zuordnung), in nMeta enthalten */
  nMetaNurMeta?: number;
  /** Käufe, die Meta meldet und die weder Venon noch ein Bestellwert in Shopify belegen. Nicht gezählt */
  metaOffen?: number;
  metaPurchaseValue: number;
  metaRoasSelbst: number | null;

  // Meta explizit (Venon)
  nMeta: number;
  nMetaLifetime: number;
  nMetaAktiv: number;
  cpaAktiv: number | null;
  metaUmsatz: number;
  aovMeta: number | null;
  metaNeu: number;
  metaNeuAnteil: number | null;
  metaCogs: number;
  metaArtikel: number;
  metaBetriebskosten: number;
  metaDb1: number;
  db2Meta: number;
  cpa: number | null;
  roasEcht: number | null;
  ampel: Ampel;
  stopLoss: boolean;
  match: number | null;
  metaAnteilOrders: number | null;
  metaAnteilUmsatz: number | null;

  // Erstattungen, Gewinn-Sicht und fehlende Einkaufspreise. Optional, ältere gespeicherte Reports haben sie nicht.
  // Die Media-Sicht (nMeta, cpa, Conversions je Anzeige, match) zählt erstattete Bestellungen mit.
  /** Bestellwert brutto der Meta-Bestellungen vor Erstattung. aovMeta rechnet darauf */
  metaBestellwert?: number;
  /** Netto nach Erstattung (Venon net_revenue plus recovered_vat), Nenner der DB2-Marge */
  metaNetto?: number;
  /** DB2 ÷ Netto nach Erstattung. Daran hängt die Ampel */
  db2Marge?: number | null;
  metaErstattetBetrag?: number;
  nMetaErstattetVoll?: number;
  nMetaTeilerstattet?: number;
  /** Erstatteter Betrag ÷ Bestellwert */
  metaErstattungsquote?: number | null;
  ohneEk?: TagesreportOhneEk[];

  // Shop gesamt
  shopOrders: number;
  shopOrdersEcht: number;
  shopKleinst: number;
  /** Echte Bestellungen mit Erstattung, voll oder teilweise. Sie bleiben in shopOrdersEcht */
  shopErstattet?: number;
  shopErstattetBetrag?: number;
  /** Erstatteter Betrag ÷ Bestellwert der echten Bestellungen */
  shopErstattungsquote?: number | null;
  /** Bestellwert brutto der echten Bestellungen vor Erstattung. shopAovEcht rechnet darauf */
  shopBestellwertEcht?: number;
  /** Umsatz brutto nach Erstattung (shopUmsatzEcht ebenso) */
  shopUmsatz: number;
  shopUmsatzEcht: number;
  shopAovEcht: number | null;
  shopNeukunden: number;
  shopDb1: number;
  shopSpendAlle: number;
  shopDb2: number;
  venonCm1: number;
  venonCm2: number;
  venonCm3: number;
  venonRefunds: number;

  /** true, wenn für eine Meta-Bestellung der Kostenaufriss fehlt (zum Beispiel Venon 429): Upsell-Erkennung und DB1 nicht
   *  belastbar. Ein solcher Report wird nicht als final gespeichert, der nächste Aufruf baut ihn neu (seit 03.10.2026) */
  unvollstaendig?: boolean;
  /** Spend alter Anzeigen laut Venon (am Tag nicht ausgeliefert, mit Venon-Bestellungen), getrennt vom Konto-Spend und
   *  nicht in den Kampagnen (seit Stufe 2, P2-10). Die Anzeigen selbst stehen mit `alt: true` in `ads` */
  altAnzeigenSpend?: number;
  /** Shopify-Testbestellungen, die aus dem Venon-Pfad entfernt wurden (seit Stufe 2, P2-9) */
  testbestellungen?: string[];
  metaListe: TagesreportMetaBestellung[];
  /** Direkt aus Shopify, wenn verbunden (seit 12.09.2026) */
  shopify?: TagesreportShopify | null;
  /** Amazon-Halo aus Sellerboard, wenn verbunden (seit 14.09.2026) */
  amazon?: TagesreportAmazon | null;
  /** Seiten-Funnel aller Sitzungen, die einer Meta-Anzeige, einem Ad Set oder einer Kampagne des Kontos zugeordnet sind (PostHog). Ergänzt 28.09.2026 */
  seite?: import("@/types/seiten-funnel").TagesreportSeite | null;
  ads: TagesreportAd[];
  adsets: TagesreportGruppe[];
  kampagnen: TagesreportGruppe[];
  kanaele: TagesreportKanal[];
  produkte: TagesreportProdukt[];
}

/**
 * Amazon-Halo (seit 14.09.2026): Amazon-Tageszahlen aus Sellerboard neben dem Meta-Spend.
 * Halo = Amazon-Umsatz des Tages minus Median der Vergleichstage. Hinweis, keine Zuschreibung.
 */
export interface TagesreportAmazon {
  tag: string;
  umsatz: number;
  einheiten: number;
  bestellungen: number;
  erstattungen: number;
  /** Amazon-Werbekosten (PPC) des Tages */
  ppc: number;
  /** Nettogewinn laut Sellerboard, null wenn die Spalte im Feed fehlt */
  gewinn: number | null;
  /** Median des Amazon-Umsatzes der Vergleichstage (28 Tage davor) */
  baseline: number | null;
  baselineTage: number;
  /** ohne_spend: nur Tage ohne Meta-Spend · alle: alle Tage, weil zu wenige ohne Spend */
  baselineArt: "ohne_spend" | "alle" | null;
  /** Umsatz minus Baseline, kann negativ sein */
  haloUmsatz: number | null;
  /** Σ Gewinn ÷ Σ Umsatz der 28 Tage laut Sellerboard, null ohne Gewinnspalte */
  gewinnMarge: number | null;
  /** haloUmsatz × gewinnMarge */
  haloDb2: number | null;
  /** DB2 Meta plus haloDb2 */
  db2MitHalo: number | null;
  /** db2MitHalo ÷ (Netto Meta plus Halo-Netto) */
  margeMitHalo: number | null;
  /** Ampel nach margeMitHalo, gleiche Grenzen wie die strenge Ampel. Nur Hinweis */
  ampelMitHalo: Ampel | null;
  tageImFeed: number;
  gezogen: string;
}

/** Eine Zeile je Tag für Verlauf und Diagramme. */
export interface TagesreportVerlaufZeile {
  tag: string;
  spend: number;
  nMeta: number;
  cpa: number | null;
  aovMeta: number | null;
  metaUmsatz: number;
  db2Meta: number;
  shopOrdersEcht: number;
  shopUmsatzEcht: number;
  shopDb2: number;
  metaPurchases: number;
  ampel: Ampel;
  intraday: boolean;
  metaBestellwert?: number;
  /** Netto nach Erstattung. Ältere Reports ohne das Feld: Umsatz ÷ (1 + MwSt.) */
  metaNetto?: number;
  db2Marge?: number | null;
  /** Amazon-Umsatz laut Sellerboard, null ohne Feed oder ohne Tag im Feed */
  amazonUmsatz?: number | null;
}

/**
 * Budget-Ampel nach DB2-Marge (DB2 ÷ Netto nach Erstattung), nicht nach dem Media-CPA: Budget ist eine Geldfrage.
 * Aus genau diesen Schnitten werden die CPA-Grenzen je Kunde abgeleitet.
 */
export const DB2_MARGE_GRENZEN = { skalieren: 0.2, halten: 0.1, beobachten: 0 } as const;

export function ampelGewinn(marge: number | null | undefined, orders: number, spend: number): Ampel {
  if (spend <= 0) return "ohne_spend";
  if (orders === 0) return "kein_kauf";
  if (marge === null || marge === undefined) return "ueber_break_even";
  if (marge >= DB2_MARGE_GRENZEN.skalieren) return "skalieren";
  if (marge >= DB2_MARGE_GRENZEN.halten) return "halten";
  if (marge >= DB2_MARGE_GRENZEN.beobachten) return "beobachten";
  return "ueber_break_even";
}

/**
 * Grenzwerte für die Creative-Diagnose.
 * Quelle: interne Wissensbasis. Hook über 40 %, CTR über 2,5 %.
 * Hold seit 30.09.2026 als ThruPlays ÷ 3-Sekunden-Views (Marktdefinition), Richtwert 25 % (Motion).
 */
export const CREATIVE_BENCHMARKS = {
  hookRate: 0.4,
  holdRate: 0.25,
  ctr: 0.025,
  /** Ab hier nutzt sich die Zielgruppe ab */
  frequenzWarnung: 2,
} as const;

export const AMPEL_LABEL: Record<Ampel, string> = {
  skalieren: "skalieren",
  halten: "halten",
  beobachten: "beobachten",
  ueber_break_even: "über Break-even",
  kein_kauf: "kein Kauf",
  ohne_spend: "ohne Spend",
};
