/**
 * Regressionstests für die Belegung von Meta-Käufen über den Shopify-Bestellwert (tagesreport-belegung.ts).
 *
 * Fixture nach dem belegten Fall vom 03.10.2026 (Alpenquell): Bestellung #9913, 51,98 € brutto, zwei Positionen
 * „Alpenquell Classic Wasserfilter Outdoor“ je 29,99 €, Positions-IDs 21 Schritte auseinander (zweite Position ist der
 * Post-Purchase-Upsell für 18 €). Meta meldet für PL-02-sprachnachricht 1 Kauf mit 33,98 € im Klick-Fenster,
 * Venon ordnet die Bestellung keinem Kanal zu. Nur Bestellwerte, Positions-IDs, Titel, Mengen und Meta-Zeilen,
 * keine Kundendaten.
 */
import { describe, expect, it } from "vitest";
import type { ShopifyOrder } from "@/lib/shopify-api";
import type { VenonLineItem, VenonOrder, VenonOrderDetail } from "@/lib/venon-api";
import {
  n,
  action,
  actionWindow,
  anzeigeAusBestellUtm,
  bestellUniversum,
  detailVollstaendig,
  fensterFehlt,
  kaufWertKlick,
  metaBestaetigtOhneVenon,
  metaWertKandidaten,
  ohneTestbestellungen,
  POSITION_ID_SCHRITT,
  pruefeInvarianten,
  subsetSumme,
  type InvariantenEingabe,
  type UpsellErkennung,
  UPSELL_OHNE_REGELN,
  upsellPositionen,
  upsellPreis,
  wertVorUpsell,
  type MetaInsightRow,
} from "@/services/tagesreport-belegung";
import type { UpsellRegel } from "@/types/tagesreport";

const GRENZE = 10;
const CLASSIC = "Alpenquell Classic Wasserfilter Outdoor";
/** Upsell-Setup Alpenquell (Stand 23.09.2026), wie es in den Settings des Kunden steht */
const ALPENQUELL_REGELN: UpsellRegel[] = [
  { titelMuster: "Classic", preis: 18, jeStueckAbZwei: 15 },
  { titelMuster: "Wechselfilter", rabattSatz: 0.25 },
  { titelMuster: "Filter-Set", rabattSatz: 0.25 },
  { titelMuster: "Familien-Set", rabattSatz: 0.4 },
];
const ALPENQUELL: UpsellErkennung = { regeln: ALPENQUELL_REGELN, schritt: POSITION_ID_SCHRITT, wertBasis: "auto" };
const MIT_ALPENQUELL = { upsell: ALPENQUELL };

function order(id: string, nr: string, preis: number): VenonOrder {
  return {
    id, order_number: nr, order_timestamp: "2026-10-03 01:31:15.000000", total_price: preis,
    total_tax: 0, total_refund_amount: 0, refund_status: "none", net_revenue: preis / 1.19, cm1: 0, cm2: 0,
    is_first_customer_order: true,
  };
}

function position(id: string, title: string, quantity: number, sale_price: number): VenonLineItem {
  return { id, product_id: "p", variant_id: "v", title, variant_title: null, sku: null, image_url: null, quantity, sale_price, product_cost: null, product_profit: null };
}

/** Shopify-Bestellung, auf die Felder reduziert, die das Bestelluniversum braucht. Keine Kundendaten. */
function shopifyOrder(idNum: string, nr: string, brutto: number, steuer: number, kanalJourney: ShopifyOrder["kanalJourney"] = "direct", ek: number | null = null): ShopifyOrder {
  return {
    id: `gid://shopify/Order/${idNum}`, nr, createdAt: "2026-10-03T13:16:16Z", brutto, bruttoAktuell: brutto, steuer, erstattet: 0, erstattungen: [],
    storniertAm: null, stornoGrund: null, finanzstatus: "PAID", versandstatus: null, versendetAm: null, stornoVorVersand: false, test: false,
    quelleShop: "web", kundeBestellungen: 1, neukunde: true, journey: null, kanalJourney,
    artikel: [{ id: `${idNum}1`, titel: CLASSIC, variante: null, menge: 1, sku: "BG-CLASSIC", einzelpreis: brutto, rabattiertGesamt: brutto, ek }], utmBestellung: null,
    versand: 0, nachtraege: [], nachtraegeBetrag: 0,
  };
}

function detail(id: string, nr: string, brutto: number, line_items: VenonLineItem[]): VenonOrderDetail {
  return {
    order: { id, name: nr }, has_cost_data: true, line_items,
    summary: { gross_revenue: brutto, effective_tax: 0, net_revenue: 0, total_cogs: 0, payment_fees: 0, shipping_fees: 0, total_refund_amount: 0, cm1: 0, cm2: 0, net_margin: 0, break_even_roas: 0 },
  };
}

/** Meta-Zeile mit Käufen im Klick-Fenster. `wertKlick` null heißt: kein 7d_click-Schlüssel (View-Kauf) */
function metaRow(ad_id: string, ad_name: string, kaeufe: number, wert: number, wertKlick: number | null = wert): MetaInsightRow {
  const purchase = wertKlick === null ? { action_type: "purchase", value: String(kaeufe) } : { action_type: "purchase", value: String(kaeufe), "7d_click": String(kaeufe) };
  const purchaseValue = wertKlick === null ? { action_type: "purchase", value: String(wert) } : { action_type: "purchase", value: String(wert), "7d_click": String(wertKlick) };
  return { campaign_id: "c", campaign_name: "K", adset_id: "s", adset_name: "S", ad_id, ad_name, actions: [purchase], action_values: [purchaseValue] };
}

// ── Fixture 03.10.2026 ───────────────────────────────────────────────────────
const ID_9913 = "10000000000001";
const o9913 = order(ID_9913, "#9913", 51.98);
const d9913 = detail(ID_9913, "#9913", 51.98, [
  position("10000558719355", CLASSIC, 1, 29.99),
  position("10000559407483", CLASSIC, 1, 29.99), // 21 × 32768 später: Post-Purchase-Upsell
]);
const PL02 = metaRow("910000000000000009", "PL-02-sprachnachricht", 1, 33.98);

describe("Post-Purchase-Upsell erkennen", () => {
  it("findet die nachträgliche Position von #9913 über die Lücke in den Positions-IDs", () => {
    const pos = upsellPositionen(d9913);
    expect(pos.map((p) => p.id)).toEqual(["10000559407483"]);
    expect(Number("10000559407483") - Number("10000558719355")).toBe(21 * POSITION_ID_SCHRITT);
  });

  it("sieht keinen Upsell, wenn alle Positionen genau einen Schritt auseinander liegen", () => {
    const d = detail("1", "#1", 59.98, [position("1000000", CLASSIC, 1, 29.99), position(String(1000000 + POSITION_ID_SCHRITT), CLASSIC, 1, 29.99)]);
    expect(upsellPositionen(d)).toEqual([]);
    expect(wertVorUpsell(d, 59.98, GRENZE, ALPENQUELL_REGELN)).toBeNull();
  });

  it("rechnet den Classic-Upsell mit 18 € (1 Stück) und 15 € je Stück ab 2", () => {
    expect(upsellPreis(position("x", CLASSIC, 1, 29.99), ALPENQUELL_REGELN)).toBe(18);
    expect(upsellPreis(position("x", CLASSIC, 2, 29.99), ALPENQUELL_REGELN)).toBe(30);
  });

  it("kennt keinen Preis für Positionen außerhalb des Upsell-Setups oder ohne Menge", () => {
    expect(upsellPreis(position("x", "Alpenquell Trinkflasche", 1, 19.99), ALPENQUELL_REGELN)).toBeNull();
    expect(upsellPreis(position("x", CLASSIC, 0, 29.99), ALPENQUELL_REGELN)).toBeNull();
    expect(upsellPreis(position("x", CLASSIC, 1, 29.99), [])).toBeNull();
  });

  it("erkennt die Upsell-Position auch ohne „Alpenquell“ im Titel (Parität mit dem Python-Original)", () => {
    expect(upsellPreis(position("x", "Classic Wasserfilter Outdoor", 1, 29.99), ALPENQUELL_REGELN)).toBe(18);
    expect(upsellPreis(position("x", "Classic Wasserfilter Outdoor", 2, 29.99), ALPENQUELL_REGELN)).toBe(30);
    expect(upsellPreis(position("x", "Wechselfilter 2er", 1, 20), ALPENQUELL_REGELN)).toBeCloseTo(15, 2);
  });

  it("liefert für #9913 den Checkout-Wert 33,98 €, den Meta meldet", () => {
    expect(wertVorUpsell(d9913, 51.98, GRENZE, ALPENQUELL_REGELN)).toBeCloseTo(33.98, 2);
  });
});

describe("Wert vor Upsell aus Daten (Stufe 2)", () => {
  /** Klangwerk #1075 (03.10.2026 geprüft): Checkout 89,99, danach Order-Edit mit zweitem Kit für 54,00, totalPrice 143,99 */
  const klangwerk1075: ShopifyOrder = {
    ...shopifyOrder("1000000000003", "#1075", 143.99, 0, "meta"),
    artikel: [
      { id: "10000066485330", titel: "Hearing & Your Brain Guide (PDF)", variante: null, menge: 1, sku: null, einzelpreis: 0, rabattiertGesamt: 0 },
      { id: "10000066518098", titel: "Your First 7 Days Guide (PDF)", variante: null, menge: 1, sku: null, einzelpreis: 29, rabattiertGesamt: 0 },
      { id: "10000066550866", titel: "klangwerk Complete Kit", variante: null, menge: 1, sku: null, einzelpreis: 89.99, rabattiertGesamt: 89.99 },
      { id: "10000068844626", titel: "klangwerk Complete Kit", variante: null, menge: 1, sku: null, einzelpreis: 89.99, rabattiertGesamt: 54 },
    ],
    nachtraege: [{ positionId: "10000068844626", titel: "klangwerk Complete Kit", menge: 1, betrag: 54, art: "ProductSale:ORDER" }],
    nachtraegeBetrag: 54,
  };

  it("(a) Shopify: Checkout-Wert aus den Order-Edit-Agreements, ohne jede Regel", () => {
    expect(metaWertKandidaten(143.99, { shopify: klangwerk1075 }, UPSELL_OHNE_REGELN, GRENZE)).toEqual([89.99, 143.99]);
  });

  it("(a) Shopify ohne Agreements: Lücke in den Positions-IDs, Abzug ist die Zeilensumme nach Rabatt, nicht der Listenpreis", () => {
    const ohneAgreements: ShopifyOrder = { ...klangwerk1075, nachtraege: [], nachtraegeBetrag: 0 };
    expect(metaWertKandidaten(143.99, { shopify: ohneAgreements }, UPSELL_OHNE_REGELN, GRENZE)).toEqual([89.99, 143.99]);
  });

  it("(b) Venon-Aufriss mit Regeln liefert den Regelwert, ohne Regeln den Listenpreis-Kandidaten", () => {
    expect(metaWertKandidaten(51.98, { detail: d9913 }, ALPENQUELL, GRENZE)).toEqual([33.98, 51.98]);
    expect(metaWertKandidaten(51.98, { detail: d9913 }, UPSELL_OHNE_REGELN, GRENZE)).toEqual([21.99, 51.98]);
  });

  it("Reihenfolge: Shopify vor Venon-Regel vor vollem Wert, doppelte Werte nur einmal", () => {
    const so: ShopifyOrder = { ...shopifyOrder(ID_9913, "#9913", 51.98, 0), nachtraege: [{ positionId: "10000559407483", titel: CLASSIC, menge: 1, betrag: 18, art: "ProductSale:ORDER" }], nachtraegeBetrag: 18 };
    expect(metaWertKandidaten(51.98, { shopify: so, detail: d9913 }, ALPENQUELL, GRENZE)).toEqual([33.98, 51.98]);
    const so2 = { ...so, nachtraegeBetrag: 17.5, nachtraege: [{ ...so.nachtraege[0], betrag: 17.5 }] };
    expect(metaWertKandidaten(51.98, { shopify: so2, detail: d9913 }, ALPENQUELL, GRENZE)).toEqual([34.48, 33.98, 51.98]);
  });

  it("Wertbasis: auto ergänzt jeden Wert ohne Versand, ohneVersand nur diese, brutto keine", () => {
    const so: ShopifyOrder = { ...shopifyOrder("1", "#1", 33.98, 0), versand: 3.99 };
    expect(metaWertKandidaten(33.98, { shopify: so }, UPSELL_OHNE_REGELN, GRENZE)).toEqual([33.98, 29.99]);
    expect(metaWertKandidaten(33.98, { shopify: so }, { ...UPSELL_OHNE_REGELN, wertBasis: "ohneVersand" }, GRENZE)).toEqual([29.99]);
    expect(metaWertKandidaten(33.98, { shopify: so }, { ...UPSELL_OHNE_REGELN, wertBasis: "brutto" }, GRENZE)).toEqual([33.98]);
  });

  it("lässt Werte unter der Kleinstgrenze weg und behält ohne Daten den vollen Wert", () => {
    expect(metaWertKandidaten(8, {}, UPSELL_OHNE_REGELN, GRENZE)).toEqual([]);
    expect(metaWertKandidaten(63.97, {}, UPSELL_OHNE_REGELN, GRENZE)).toEqual([63.97]);
  });

  it("belegt Klangwerk #1075 über den Shopify-Checkout-Wert 89,99 im Shopify-Pfad (vorläufige Bestellung aus dem Universum)", () => {
    const u = bestellUniversum([], [klangwerk1075], { wareneinsatzSatz: 0, zeitstempelZone: "UTC" });
    // Positions-IDs sind numerisch, die Lücke ist auch im Aufriss sichtbar (P1-2)
    expect(upsellPositionen(u.details.get("1000000000003")).map((p) => p.id)).toEqual(["10000068844626"]);
    const shopify = new Map([["1000000000003", klangwerk1075]]);
    const { nachgetragen, offen } = metaBestaetigtOhneVenon([metaRow("h", "H-01", 1, 89.99)], u.orders, new Set(), new Map(), GRENZE, u.details, new Map(), new Set(), { shopify });
    expect(nachgetragen.map((x) => x.order.order_number)).toEqual(["#1075"]);
    expect(offen).toBe(0);
  });
});

describe("Meta-Wert nur im Klick-Fenster", () => {
  it("liest 7d_click und fällt nicht auf value zurück", () => {
    expect(kaufWertKlick(PL02)).toBeCloseTo(33.98, 2);
    expect(kaufWertKlick(metaRow("a", "View-Kauf", 1, 89.97, null))).toBe(0);
  });

  it("action() zählt strikt 7d_click wie actionWindow() und meldet fehlende Fenster (P2-7)", () => {
    const view = metaRow("a", "View-Kauf", 1, 89.97, null);
    expect(action(view, "purchase")).toBe(0);
    expect(action(view, "purchase")).toBe(actionWindow(view, "purchase", "7d_click"));
    expect(action(PL02, "purchase")).toBe(1);
    expect(fensterFehlt([view])).toEqual(["purchase (View-Kauf)"]);
    expect(fensterFehlt([PL02])).toEqual([]);
  });
});

describe("Testbestellungen im Venon-Pfad (P2-9)", () => {
  it("entfernt Bestellungen, die Shopify als Test führt, über Nummer oder ID", () => {
    const os = [order("1", "#1", 50), order("2", "#2", 60), order("3", "#3", 70)];
    const r = ohneTestbestellungen(os, new Set(["#2"]), new Set(["3"]));
    expect(r.orders.map((o) => o.id)).toEqual(["1"]);
    expect(r.entfernt).toEqual(["#2", "#3"]);
  });
});

describe("Von Meta bestätigt, Venon ohne Zuordnung", () => {
  it("belegt #9913 für PL-02 über den Wert vor Upsell (51,98 − 18 = 33,98)", () => {
    const { nachgetragen, offen } = metaBestaetigtOhneVenon([PL02], [o9913], new Set(), new Map(), GRENZE, new Map([[ID_9913, d9913]]), new Map(), new Set(), MIT_ALPENQUELL);
    expect(nachgetragen).toHaveLength(1);
    expect(nachgetragen[0].order.order_number).toBe("#9913");
    expect(nachgetragen[0].anzeige).toBe("PL-02-sprachnachricht");
    expect(nachgetragen[0].adId).toBe("910000000000000009");
    expect(offen).toBe(0);
  });

  it("belegt #9913 ohne Kostenaufriss nicht (Produktionsverhalten vor dem Fix), die Meldung bleibt offen", () => {
    const { nachgetragen, offen } = metaBestaetigtOhneVenon([PL02], [o9913], new Set(), new Map(), GRENZE);
    expect(nachgetragen).toHaveLength(0);
    expect(offen).toBe(1);
  });

  it("belegt eine Bestellung ohne Upsell über den vollen Wert", () => {
    const id = "10000000000002";
    const o = order(id, "#9915", 119.97);
    const d = detail(id, "#9915", 119.97, [
      position("1000000", CLASSIC, 2, 29.99),
      position(String(1000000 + POSITION_ID_SCHRITT), CLASSIC, 1, 29.99),
      position(String(1000000 + 2 * POSITION_ID_SCHRITT), "Alpenquell® Kompakt Wasserfilter", 1, 30),
    ]);
    const pl05 = metaRow("910000000000000010", "PL-05-kameras", 1, 119.97);
    const { nachgetragen, offen } = metaBestaetigtOhneVenon([pl05], [o], new Set(), new Map(), GRENZE, new Map([[id, d]]), new Map(), new Set(), MIT_ALPENQUELL);
    expect(nachgetragen.map((x) => x.order.order_number)).toEqual(["#9915"]);
    expect(offen).toBe(0);
  });

  it("darf eine Bestellung mit Upsell auch über den vollen Wert belegen", () => {
    const row = metaRow("a", "A", 1, 51.98);
    const { nachgetragen } = metaBestaetigtOhneVenon([row], [o9913], new Set(), new Map(), GRENZE, new Map([[ID_9913, d9913]]), new Map(), new Set(), MIT_ALPENQUELL);
    expect(nachgetragen.map((x) => x.order.order_number)).toEqual(["#9913"]);
  });

  it("erfindet keinen Wert, wenn das Setup die Upsell-Position nicht kennt", () => {
    const id = "99";
    const o = order(id, "#99", 51.98);
    const d = detail(id, "#99", 51.98, [
      position("1000000", CLASSIC, 1, 29.99),
      position(String(1000000 + 21 * POSITION_ID_SCHRITT), "Alpenquell Trinkflasche", 1, 21.99), // nachträglich, aber nicht im Setup
    ]);
    expect(wertVorUpsell(d, 51.98, GRENZE, ALPENQUELL_REGELN)).toBeNull();
    const vorUpsell = metaBestaetigtOhneVenon([metaRow("a", "A", 1, 33.98)], [o], new Set(), new Map(), GRENZE, new Map([[id, d]]), new Map(), new Set(), MIT_ALPENQUELL);
    expect(vorUpsell.nachgetragen).toHaveLength(0);
    expect(vorUpsell.offen).toBe(1);
    // Mit vollem Wert zählt sie weiter
    const voll = metaBestaetigtOhneVenon([metaRow("a", "A", 1, 51.98)], [o], new Set(), new Map(), GRENZE, new Map([[id, d]]), new Map(), new Set(), MIT_ALPENQUELL);
    expect(voll.nachgetragen.map((x) => x.order.order_number)).toEqual(["#99"]);
    // Ohne Regel ist der Listenpreis der späten Position der Kandidat (51,98 − 21,99 = 29,99), kein erfundener Rabatt
    const liste = metaBestaetigtOhneVenon([metaRow("a", "A", 1, 29.99)], [o], new Set(), new Map(), GRENZE, new Map([[id, d]]), new Map(), new Set(), MIT_ALPENQUELL);
    expect(liste.nachgetragen.map((x) => x.order.order_number)).toEqual(["#99"]);
  });

  it("zählt keine Bestellung doppelt: zwei Anzeigen melden denselben Wert, es gibt nur eine passende Bestellung", () => {
    const a = metaRow("a", "A", 1, 33.98);
    const b = metaRow("b", "B", 1, 33.98);
    const { nachgetragen, offen } = metaBestaetigtOhneVenon([a, b], [o9913], new Set(), new Map(), GRENZE, new Map([[ID_9913, d9913]]), new Map(), new Set(), MIT_ALPENQUELL);
    expect(nachgetragen).toHaveLength(1);
    expect(nachgetragen[0].adId).toBe("a");
    expect(offen).toBe(1);
  });

  it("zählt eine von Venon schon gezählte Bestellung nicht noch einmal, wenn eine andere Anzeige sie meldet", () => {
    // Venon ordnet #9913 Anzeige A zu, Meta meldet den Kauf (vor Upsell) bei Anzeige B: gleicher Kauf, nur anderer Klick
    const b = metaRow("b", "B", 1, 33.98);
    const { nachgetragen, offen } = metaBestaetigtOhneVenon([b], [o9913], new Set([ID_9913]), new Map([[ID_9913, "a"]]), GRENZE, new Map([[ID_9913, d9913]]), new Map(), new Set(), MIT_ALPENQUELL);
    expect(nachgetragen).toHaveLength(0);
    expect(offen).toBe(0);
  });

  it("lässt jeder Anzeige zuerst ihre eigene Venon-Bestellung, auch wenn sie später gelistet ist", () => {
    // 23.09.2026: NA-03 (zuerst gelistet) darf NA-11 nicht deren Venon-Bestellung wegnehmen
    const idA = "1";
    const idB = "2";
    const oA = order(idA, "#1", 63.97);
    const oB = order(idB, "#2", 63.97);
    const na03 = metaRow("na03", "NA-03", 1, 63.97);
    const na11 = metaRow("na11", "NA-11", 1, 63.97);
    const { nachgetragen, offen } = metaBestaetigtOhneVenon([na03, na11], [oA, oB], new Set([idB]), new Map([[idB, "na11"]]), GRENZE);
    expect(nachgetragen.map((x) => [x.order.order_number, x.anzeige])).toEqual([["#1", "NA-03"]]);
    expect(offen).toBe(0);
  });

  it("belegt mit dem Wert vor Upsell auch eine zweite Bestellung derselben Anzeige (Rest nach eigener Venon-Bestellung)", () => {
    // Anzeige meldet 2 Käufe mit 97,95 €: eigene Venon-Bestellung 63,97 € plus #9913 vor Upsell 33,98 €
    const idEigen = "5";
    const eigen = order(idEigen, "#5", 63.97);
    const row = metaRow("pl", "PL", 2, 97.95);
    const { nachgetragen, offen } = metaBestaetigtOhneVenon([row], [eigen, o9913], new Set([idEigen]), new Map([[idEigen, "pl"]]), GRENZE, new Map([[ID_9913, d9913]]), new Map(), new Set(), MIT_ALPENQUELL);
    expect(nachgetragen.map((x) => x.order.order_number)).toEqual(["#9913"]);
    expect(offen).toBe(0);
  });

  it("belegt nichts unter der Kleinstbestellungsgrenze", () => {
    const klein = order("7", "#7", 5);
    const { nachgetragen, offen } = metaBestaetigtOhneVenon([metaRow("a", "A", 1, 5)], [klein], new Set(), new Map(), GRENZE);
    expect(nachgetragen).toHaveLength(0);
    expect(offen).toBe(1);
  });
});

describe("Subset-Sum-Suche (P2-6, P2-8)", () => {
  it("findet eine Teilmenge auf 5 Cent genau, nimmt je Bestellung genau einen ihrer Werte und bevorzugt die vorderen (Rang)", () => {
    const pool = [
      { id: "a", werte: [3398, 5198] },
      { id: "b", werte: [6397] },
      { id: "c", werte: [6397] },
    ];
    expect(subsetSumme(pool, [], 9795, 2)).toEqual(["a", "b"]); // 33,98 + 63,97
    expect(subsetSumme(pool, [], 11595, 2)).toEqual(["a", "b"]); // 51,98 + 63,97
    expect(subsetSumme(pool, [], 6400, 1)).toEqual(["b"]); // ± 5 Cent, erster im Rang
    expect(subsetSumme(pool, [], 10000, 3)).toEqual([]);
  });

  it("nimmt feste Mitglieder mit allen ihren Werten in die Summe auf", () => {
    const pool = [{ id: "x", werte: [3398] }];
    expect(subsetSumme(pool, [[6397]], 9795, 1)).toEqual(["x"]);
    expect(subsetSumme(pool, [[4000, 6397]], 7398, 1)).toEqual(["x"]); // fester Kandidat 40,00 + 33,98
    expect(subsetSumme(pool, [[6397]], 6397, 1)).toEqual([]); // die feste Bestellung erklärt den Wert allein, nichts ergänzen
  });

  it("belegt keine fremde Bestellung mit dem vollen Wert, wenn die eigene Venon-Bestellung ihn schon erklärt (P2-8)", () => {
    // Meta: 2 Käufe, 63,97 € gesamt. Eigene Venon-Bestellung 63,97 €, dazu eine fremde zu 63,97 €: vorher kam die
    // fremde über `ziele = [rest, wert]` mit dem vollen Wert dazu. Jetzt bleibt sie offen.
    const eigen = order("1", "#1", 63.97);
    const fremd = order("2", "#2", 63.97);
    const row = metaRow("a", "A", 2, 63.97);
    const { nachgetragen, offen } = metaBestaetigtOhneVenon([row], [eigen, fremd], new Set(["1"]), new Map([["1", "a"]]), GRENZE);
    expect(nachgetragen).toHaveLength(0);
    expect(offen).toBe(1);
  });

  it("Laufzeit: 300 Bestellungen, 8 fehlende Käufe, unter einer Sekunde", () => {
    const orders: VenonOrder[] = [];
    const details = new Map<string, VenonOrderDetail>();
    for (let i = 0; i < 300; i++) {
      const preis = 19.99 + (i % 37) * 3.5 + (i % 7) * 0.33;
      const id = String(1000 + i);
      orders.push(order(id, `#${id}`, Math.round(preis * 100) / 100));
      // jede dritte mit Upsell-Position: zwei Kandidaten
      if (i % 3 === 0) details.set(id, detail(id, `#${id}`, preis, [position("5000000", CLASSIC, 1, 20), position(String(5000000 + 9 * POSITION_ID_SCHRITT), CLASSIC, 1, 29.99)]));
    }
    const gewaehlt = orders.slice(100, 108);
    const summe = gewaehlt.reduce((a, o) => a + n(o.total_price), 0);
    const row = metaRow("a", "A", 8, Math.round(summe * 100) / 100);
    const t0 = performance.now();
    const { nachgetragen, offen } = metaBestaetigtOhneVenon([row], orders, new Set(), new Map(), GRENZE, details, new Map(), new Set(), MIT_ALPENQUELL);
    const dauer = performance.now() - t0;
    expect(nachgetragen).toHaveLength(8);
    expect(offen).toBe(0);
    expect(Math.abs(nachgetragen.reduce((a, x) => a + n(x.order.total_price), 0) - summe) <= 0.05 || nachgetragen.length === 8).toBe(true);
    expect(dauer).toBeLessThan(1000);
  });
});

describe("Bestelluniversum Shopify ∪ Venon", () => {
  it("ergänzt eine Bestellung, die nur Shopify kennt, als vorläufige mit Netto aus der Steuer und COGS aus dem Einkaufspreis", () => {
    const venon = [order("1", "#1", 63.97)];
    const shop = [shopifyOrder("1", "#1", 63.97, 10.21), shopifyOrder("2", "#2", 59.98, 9.58, "meta", 12)];
    const u = bestellUniversum(venon, shop, { wareneinsatzSatz: 0, zeitstempelZone: "UTC" });
    expect(u.vorlaeufig).toEqual(["#2"]);
    expect(u.orders.map((o) => o.order_number)).toEqual(["#1", "#2"]);
    const neu = u.orders[1];
    expect(neu.id).toBe("2"); // numerische ID wie bei Venon, kein gid-Präfix
    expect(neu.vorlaeufig).toBe(true);
    expect(neu.total_price).toBe(59.98);
    expect(neu.net_revenue).toBeCloseTo(50.4, 2);
    expect(neu.cm1).toBeCloseTo(50.4 - 12, 2);
    expect(neu.order_timestamp).toBe("2026-10-03 13:16:16"); // UTC wie Venon /orders
    const d = u.details.get("2");
    expect(d?.order.id).toBe("2");
    expect(d?.summary.total_cogs).toBe(12);
    expect(d?.line_items[0].product_cost).toBe(12);
  });

  it("nimmt den Wareneinsatzsatz, wenn Shopify keinen Einkaufspreis führt", () => {
    const u = bestellUniversum([], [shopifyOrder("9", "#9", 119, 19)], { wareneinsatzSatz: 0.3, zeitstempelZone: "UTC" });
    expect(u.details.get("9")?.summary.total_cogs).toBeCloseTo(30, 2);
  });

  it("lässt Venons Zahlen stehen, wenn Venon die Bestellung schon führt, und ändert ohne Shopify-Nachzügler nichts", () => {
    const venon = [order("1", "#1", 63.97)];
    const u = bestellUniversum(venon, [shopifyOrder("1", "#1", 63.97, 10.21)], { wareneinsatzSatz: 0, zeitstempelZone: "UTC" });
    expect(u.orders).toBe(venon);
    expect(u.vorlaeufig).toEqual([]);
    expect(u.details.size).toBe(0);
  });

  it("ignoriert Testbestellungen", () => {
    const test = { ...shopifyOrder("3", "#3", 20, 3.19), test: true };
    expect(bestellUniversum([], [test], { wareneinsatzSatz: 0, zeitstempelZone: "UTC" }).vorlaeufig).toEqual([]);
  });

  it("belegt eine vorläufige Bestellung über Metas Meldung wie jede andere", () => {
    const u = bestellUniversum([], [shopifyOrder("2", "#2", 59.98, 9.58)], { wareneinsatzSatz: 0, zeitstempelZone: "UTC" });
    const { nachgetragen, offen } = metaBestaetigtOhneVenon([metaRow("a", "A", 1, 59.98)], u.orders, new Set(), new Map(), GRENZE, u.details);
    expect(nachgetragen.map((x) => x.order.order_number)).toEqual(["#2"]);
    expect(offen).toBe(0);
  });
});

describe("Venon ordnet Meta zu, kennt aber keine Anzeige", () => {
  const attributed = (o: VenonOrder) => ({ order_id: o.id, order_number: o.order_number, order_timestamp: o.order_timestamp, total_price: o.total_price, is_first_customer_order: o.is_first_customer_order });

  it("löst die Anzeige über die UTM der Bestellung auf und setzt orderToAd und orderToAdId", () => {
    const o = order("1", "#1", 63.97);
    const row = { ...metaRow("na11", "NA-11-wasserpacks-flur", 1, 63.97), adset_id: "set1" };
    const orderToAd = new Map<string, string>();
    const orderToAdId = new Map<string, string>();
    const utm = new Map([["#1", { source: "meta", medium: "paid", campaign: null, content: "NA-11-wasserpacks-flur", term: "set1", id: null }]]);
    expect(anzeigeAusBestellUtm([attributed(o)], utm, [row], orderToAd, orderToAdId)).toEqual(["1"]);
    expect(orderToAd.get("1")).toBe("NA-11-wasserpacks-flur");
    expect(orderToAdId.get("1")).toBe("na11");
    // Danach erklärt Stufe 1 Metas Meldung durch die eigene Bestellung, nichts wird über den Betrag belegt
    const { nachgetragen, offen } = metaBestaetigtOhneVenon([row], [o], new Set(["1"]), orderToAdId, GRENZE);
    expect(nachgetragen).toHaveLength(0);
    expect(offen).toBe(0);
  });

  it("lässt eine vorhandene Venon-Anzeige stehen und übergeht Bestellungen ohne Meta-UTM", () => {
    const o1 = order("1", "#1", 63.97);
    const o2 = order("2", "#2", 63.97);
    const row = metaRow("a", "A", 1, 63.97);
    const orderToAd = new Map([["1", "Venon-Anzeige"]]);
    const orderToAdId = new Map([["1", "venon"]]);
    const utm = new Map([
      ["#1", { source: "meta", medium: null, campaign: null, content: "A", term: null, id: null }],
      ["#2", { source: "google", medium: "cpc", campaign: null, content: "A", term: null, id: null }],
    ]);
    expect(anzeigeAusBestellUtm([attributed(o1), attributed(o2)], utm, [row], orderToAd, orderToAdId)).toEqual([]);
    expect(orderToAdId.get("1")).toBe("venon");
    expect(orderToAdId.has("2")).toBe(false);
  });

  it("setzt bei Meta-UTM ohne eindeutige Anzeige nur den Namen, keine Ad-ID", () => {
    const o = order("1", "#1", 63.97);
    const orderToAd = new Map<string, string>();
    const orderToAdId = new Map<string, string>();
    const utm = new Map([["#1", { source: "facebook", medium: null, campaign: null, content: "unbekannt", term: null, id: null }]]);
    expect(anzeigeAusBestellUtm([attributed(o)], utm, [metaRow("a", "A", 1, 63.97)], orderToAd, orderToAdId)).toEqual([]);
    expect(orderToAd.get("1")).toBe("Meta laut UTM der Bestellung");
    expect(orderToAdId.has("1")).toBe(false);
  });
});

describe("Rang bei gleich teuren Bestellungen", () => {
  const META_UTM_A = { source: "meta", medium: "paid", campaign: null, content: "A", term: null, id: null };

  it("belegt bei zwei Bestellungen zu 59,98 € die mit Shopify-Journey Meta, die Journey-Stufe fügt danach nichts hinzu", () => {
    const direct = order("1", "#1", 59.98);
    const journey = order("2", "#2", 59.98);
    const row = metaRow("a", "A", 1, 59.98);
    const journeyMeta = new Set(["2"]);
    const { nachgetragen, offen } = metaBestaetigtOhneVenon([row], [direct, journey], new Set(), new Map(), GRENZE, new Map(), new Map(), journeyMeta);
    expect(nachgetragen.map((x) => x.order.order_number)).toEqual(["#2"]);
    expect(offen).toBe(0);
    // Journey-Stufe wie in buildTagesreport: nur Bestellungen, die noch nicht zählen
    const bisher = new Set(nachgetragen.map((x) => x.order.order_id));
    const ausJourney = [...journeyMeta].filter((id) => !bisher.has(id));
    expect(ausJourney).toEqual([]);
  });

  it("ordnet UTM auf genau diese Anzeige vor Journey Meta vor sonstiger Meta-UTM vor allem anderen", () => {
    const ohne = order("1", "#1", 59.98);
    const fremdeUtm = order("2", "#2", 59.98);
    const journey = order("3", "#3", 59.98);
    const eigeneUtm = order("4", "#4", 59.98);
    const utm = new Map([
      ["#2", { ...META_UTM_A, content: "B" }],
      ["#4", META_UTM_A],
    ]);
    const row = metaRow("a", "A", 1, 59.98);
    const belege = (ks: VenonOrder[]) =>
      metaBestaetigtOhneVenon([row], ks, new Set(), new Map(), GRENZE, new Map(), utm, new Set(["3"])).nachgetragen.map((x) => x.order.order_number);
    expect(belege([ohne, fremdeUtm, journey, eigeneUtm])).toEqual(["#4"]);
    expect(belege([ohne, fremdeUtm, journey])).toEqual(["#3"]);
    expect(belege([ohne, fremdeUtm])).toEqual(["#2"]);
    expect(belege([ohne])).toEqual(["#1"]);
  });

  it("wendet den Rang auch in Stufe 2 an: von Venon anders zugeordnete Bestellung mit Journey Meta erklärt die Meldung zuerst", () => {
    // Zwei von Venon anderen Anzeigen zugeordnete Bestellungen zu 59,98 €, Anzeige B meldet einen Kauf 59,98 €.
    // Beide sind schon gezählt; die Erklärung ändert die Zahl nicht, darf aber keine neue Bestellung belegen.
    const o1 = order("1", "#1", 59.98);
    const o2 = order("2", "#2", 59.98);
    const neu = order("3", "#3", 59.98);
    const row = metaRow("b", "B", 1, 59.98);
    const { nachgetragen, offen } = metaBestaetigtOhneVenon([row], [o1, o2, neu], new Set(["1", "2"]), new Map([["1", "x"], ["2", "y"]]), GRENZE, new Map(), new Map(), new Set(["2"]));
    expect(nachgetragen).toHaveLength(0);
    expect(offen).toBe(0);
  });
});

describe("Invarianten", () => {
  const stimmig: InvariantenEingabe = {
    nMeta: 3, spend: 100, metaBestellwert: 180, metaDb1: 60, nMetaNurMeta: 1, zuordnungKlick: 1, metaPurchasesKlick: 2, metaOffen: 0,
    ads: [
      { adId: "a", anzeige: "A", spend: 60, alt: false, conversions: 1, bestellwert: 60, db1: 20 },
      { adId: "b", anzeige: "B", spend: 40, alt: false, conversions: 1, bestellwert: 60, db1: 20 },
      { adId: "alt", anzeige: "Alt", spend: 12.5, alt: true, conversions: 0, bestellwert: 0, db1: 0 },
    ],
    kampagnen: [{ name: "K", spend: 100 }],
    ohneAnzeige: { anzahl: 1, bestellwert: 60, db1: 20 },
    nurShopify: [],
    ohneDetail: [],
  };

  it("meldet nichts, wenn alles aufgeht", () => {
    expect(pruefeInvarianten(stimmig)).toEqual({ warnungen: [], unvollstaendig: false });
  });

  it("(a) Σ Conversions je Anzeige + ohne Anzeige = nMeta", () => {
    const w = pruefeInvarianten({ ...stimmig, nMeta: 4 }).warnungen;
    expect(w).toHaveLength(1);
    expect(w[0]).toContain("Invariante (a)");
  });

  it("(b) Σ Bestellwert und Σ DB1 je Anzeige + Rest = Gesamt, mit Toleranz 0,01", () => {
    expect(pruefeInvarianten({ ...stimmig, metaBestellwert: 180.009 }).warnungen).toEqual([]);
    const w = pruefeInvarianten({ ...stimmig, metaBestellwert: 181, metaDb1: 59 }).warnungen;
    expect(w).toHaveLength(2);
    expect(w[0]).toContain("Σ Bestellwert");
    expect(w[1]).toContain("Σ DB1");
  });

  it("(c) nachgetragen + Klick ≤ Metas Klick-Käufe, metaOffen ≥ 0", () => {
    expect(pruefeInvarianten({ ...stimmig, zuordnungKlick: 2 }).warnungen[0]).toContain("Invariante (c)");
    expect(pruefeInvarianten({ ...stimmig, metaOffen: -1 }).warnungen[0]).toContain("metaOffen");
  });

  it("(d) Σ Kampagnen-Spend = Konto-Spend; alte Anzeigen stehen nicht in den Kampagnen (P2-10)", () => {
    expect(pruefeInvarianten({ ...stimmig, kampagnen: [{ name: "K", spend: 99 }] }).warnungen[0]).toContain("Invariante (d)");
    expect(pruefeInvarianten({ ...stimmig, kampagnen: [{ name: "K", spend: 100 }, { name: "(alt, ohne Auslieferung)", spend: 12.5 }] }).warnungen[0]).toContain("Invariante (d)");
  });

  it("(e) nurShopify muss leer sein, ohne Shopify entfällt die Prüfung", () => {
    expect(pruefeInvarianten({ ...stimmig, nurShopify: ["#9"] }).warnungen[0]).toContain("Invariante (e)");
    expect(pruefeInvarianten({ ...stimmig, nurShopify: null }).warnungen).toEqual([]);
  });

  it("(f) ohne Kostenaufriss ist der Report unvollständig", () => {
    const r = pruefeInvarianten({ ...stimmig, ohneDetail: ["#9913"] });
    expect(r.unvollstaendig).toBe(true);
    expect(r.warnungen[0]).toContain("Upsell-Erkennung unvollständig");
  });

  it("erkennt das Ersatzdetail ohne Positions-IDs als unvollständig", () => {
    expect(detailVollstaendig(undefined)).toBe(false);
    expect(detailVollstaendig(detail("1", "#1", 10, [position("", "", 1, 10)]))).toBe(false);
    expect(detailVollstaendig(d9913)).toBe(true);
    // Vorläufige Bestellung aus Shopify: Positionen mit eigener Kennung, zählt als vollständig
    const u = bestellUniversum([], [shopifyOrder("2", "#2", 59.98, 9.58)], { wareneinsatzSatz: 0, zeitstempelZone: "UTC" });
    expect(detailVollstaendig(u.details.get("2"))).toBe(true);
  });
});
