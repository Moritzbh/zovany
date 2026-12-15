/**
 * Zeitzone je Shop (Stufe 2): Venon-Tagesfenster, Umrechnung UTC → Zone, Tagesgrenzen am Umstelltag, Invarianten 8 und 9.
 */
import { describe, expect, it } from "vitest";
import type { VenonOrder } from "@/lib/venon-api";
import { shopifyTagesabfrage } from "@/lib/shopify-api";
import { heuteIn, lokalNachUtc, offsetAnTagesgrenze, offsetZu, utcNachZone } from "@/lib/zeitzone";
import { attributedImTag, pruefeInvarianten, venonOrdersImTag, type InvariantenEingabe } from "@/services/tagesreport-belegung";

function order(id: string, tsUtc: string, preis = 50): VenonOrder {
  return {
    id, order_number: `#${id}`, order_timestamp: tsUtc, total_price: preis, total_tax: 0, total_refund_amount: 0, refund_status: "none",
    net_revenue: preis / 1.19, cm1: 0, cm2: 0, is_first_customer_order: true,
  };
}

describe("Zeit in der Zone des Shops", () => {
  it("rechnet Venons UTC-Stempel in die Zone um", () => {
    expect(utcNachZone("2026-10-02 22:30:15.000000", "Europe/Berlin")).toBe("2026-10-03 00:30:15");
    expect(utcNachZone("2026-10-03 03:00:00", "America/Chicago")).toBe("2026-10-02 22:00:00");
    expect(utcNachZone("kein datum", "Europe/Berlin")).toBe("kein datum");
  });

  it("bestimmt „heute“ in der Zone, nicht in Berlin", () => {
    const jetzt = new Date("2026-10-03T23:30:00Z"); // 01:30 Berlin am 04.10., 18:30 Chicago am 03.10.
    expect(heuteIn("Europe/Berlin", jetzt)).toBe("2026-10-04");
    expect(heuteIn("America/Chicago", jetzt)).toBe("2026-10-03");
    expect(heuteIn("Mars/Olympus", jetzt)).toBe("2026-10-04"); // Rückfall Berlin
  });
});

describe("Venon-Tagesfenster", () => {
  it("behält eine Bestellung um 00:30 lokal (22:30 UTC am Vortag) am richtigen Tag und lässt den Folgetag weg", () => {
    const roh = [
      order("a", "2026-10-02 22:30:00.000000"), // 03.10. 00:30 Berlin
      order("b", "2026-10-03 21:30:00.000000"), // 03.10. 23:30 Berlin
      order("c", "2026-10-03 22:30:00.000000"), // 04.10. 00:30 Berlin: nicht mehr dieser Tag
      order("d", "2026-10-02 21:59:59.000000"), // 02.10. 23:59:59 Berlin: Vortag
      order("a", "2026-10-02 22:30:00.000000"), // Dublette aus dem Dreitagesfenster
    ];
    const tag = venonOrdersImTag(roh, "2026-10-03", "Europe/Berlin");
    expect(tag.map((o) => o.id)).toEqual(["a", "b"]);
    expect(tag[0].order_timestamp).toBe("2026-10-03 00:30:00"); // lokal, nicht mehr UTC
  });

  it("beschränkt attribution/orders (lokale Zeit) auf den Tag, jede ID einmal", () => {
    const roh = [
      { order_id: "1", order_timestamp: "2026-10-03 00:30:00.000000" },
      { order_id: "2", order_timestamp: "2026-10-02 23:59:00.000000" },
      { order_id: "1", order_timestamp: "2026-10-03 00:30:00.000000" },
    ];
    expect(attributedImTag(roh, "2026-10-03").map((o) => o.order_id)).toEqual(["1"]);
  });
});

describe("Tagesgrenzen am Umstelltag (P2-4)", () => {
  it("25.10.2026 Europe/Berlin: 00:00 noch Sommerzeit, 23:59:59 schon Winterzeit", () => {
    expect(offsetAnTagesgrenze("2026-10-25", "00:00:00", "Europe/Berlin")).toBe("+02:00");
    expect(offsetAnTagesgrenze("2026-10-25", "23:59:59", "Europe/Berlin")).toBe("+01:00");
  });

  it("29.03.2026 Europe/Berlin: 00:00 Winterzeit, 23:59:59 Sommerzeit", () => {
    expect(offsetAnTagesgrenze("2026-03-29", "00:00:00", "Europe/Berlin")).toBe("+01:00");
    expect(offsetAnTagesgrenze("2026-03-29", "23:59:59", "Europe/Berlin")).toBe("+02:00");
  });

  it("Shopify-Abfrage trägt je Grenze den eigenen Offset, an normalen Tagen denselben", () => {
    expect(shopifyTagesabfrage("2026-10-25", "Europe/Berlin")).toBe("created_at:>='2026-10-25T00:00:00+02:00' AND created_at:<='2026-10-25T23:59:59+01:00'");
    expect(shopifyTagesabfrage("2026-03-29", "Europe/Berlin")).toBe("created_at:>='2026-03-29T00:00:00+01:00' AND created_at:<='2026-03-29T23:59:59+02:00'");
    expect(shopifyTagesabfrage("2026-10-03", "America/Chicago")).toBe("created_at:>='2026-10-03T00:00:00-05:00' AND created_at:<='2026-10-03T23:59:59-05:00'");
  });

  it("lokale Wanduhrzeit nach UTC, beidseits der Umstellung", () => {
    expect(lokalNachUtc("2026-10-25", "00:00:00", "Europe/Berlin").toISOString()).toBe("2026-10-24T22:00:00.000Z");
    expect(lokalNachUtc("2026-10-25", "23:59:59", "Europe/Berlin").toISOString()).toBe("2026-10-25T22:59:59.000Z");
    expect(offsetZu(new Date("2026-07-01T12:00:00Z"), "America/Chicago")).toBe("-05:00");
    expect(offsetZu(new Date("2026-07-01T12:00:00Z"), "UTC")).toBe("+00:00");
  });
});

describe("Invarianten 8 und 9", () => {
  const basis: InvariantenEingabe = {
    nMeta: 1, spend: 10, metaBestellwert: 50, metaDb1: 20, nMetaNurMeta: 0, zuordnungKlick: 1, metaPurchasesKlick: 1, metaOffen: 0,
    ads: [{ adId: "a", anzeige: "A", spend: 10, alt: false, conversions: 1, bestellwert: 50, db1: 20 }],
    kampagnen: [{ name: "K", spend: 10 }],
    ohneAnzeige: { anzahl: 0, bestellwert: 0, db1: 0 },
    nurShopify: null, ohneDetail: [],
  };

  it("(g) warnt, wenn Werbekonto und Shop verschiedene Währungen führen; unbekannt oder gleich ist still", () => {
    expect(pruefeInvarianten({ ...basis, waehrungKonto: "USD", waehrungShop: "EUR" }).warnungen[0]).toContain("Invariante (g)");
    expect(pruefeInvarianten({ ...basis, waehrungKonto: "eur", waehrungShop: "EUR" }).warnungen).toEqual([]);
    expect(pruefeInvarianten({ ...basis, waehrungKonto: null, waehrungShop: "EUR" }).warnungen).toEqual([]);
  });

  it("(h) warnt, wenn eine Meta-Bestellung außerhalb des lokalen Tages liegt", () => {
    expect(pruefeInvarianten({ ...basis, tag: "2026-10-03", metaZeiten: ["2026-10-03 00:30:00"] }).warnungen).toEqual([]);
    expect(pruefeInvarianten({ ...basis, tag: "2026-10-03", metaZeiten: ["2026-10-02 22:30:00"] }).warnungen[0]).toContain("Invariante (h)");
  });
});
