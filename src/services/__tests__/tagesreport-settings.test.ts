/**
 * Einstellungen je Kunde (tagesreport-settings.ts): neutrale Standardwerte, Komma-Toleranz, kein NaN, nullbare Grenzen,
 * Upsell-Regeln.
 */
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, mergeSettings, sanitizeSettings, SettingsFehler } from "@/services/tagesreport-settings";

describe("Standardwerte", () => {
  it("sind neutral: keine Kosten, keine Kleinstgrenze, Stop-Loss aus, CPA-Grenzen nicht gesetzt, Zeitzone und Währung leer", () => {
    expect(DEFAULT_SETTINGS.versandJeBestellung).toBe(0);
    expect(DEFAULT_SETTINGS.kleinstbestellungBrutto).toBe(0);
    expect(DEFAULT_SETTINGS.stopLossSpend).toBeNull();
    expect(DEFAULT_SETTINGS.cpaSkalieren).toBeNull();
    expect(DEFAULT_SETTINGS.cpaBreakEven).toBeNull();
    expect(DEFAULT_SETTINGS.zeitzone).toBeUndefined();
    expect(DEFAULT_SETTINGS.waehrung).toBeUndefined();
    expect(DEFAULT_SETTINGS.upsellRegeln).toEqual([]);
    expect(DEFAULT_SETTINGS.positionsIdSchritt).toBe(32768);
    expect(DEFAULT_SETTINGS.metaWertBasis).toBe("auto");
  });
});

describe("mergeSettings", () => {
  it("übernimmt gesetzte Werte, liest Komma als Dezimaltrenner und lässt leere Felder beim Standard", () => {
    const s = mergeSettings({ versandJeBestellung: "5,76" as unknown as number, kleinstbestellungBrutto: 10, zeitzone: "", waehrung: "EUR" });
    expect(s.versandJeBestellung).toBeCloseTo(5.76, 2);
    expect(s.kleinstbestellungBrutto).toBe(10);
    expect(s.zeitzone).toBeUndefined();
    expect(s.waehrung).toBe("EUR");
  });

  it("wirft bei einer Zahl, die keine ist, statt NaN weiterzurechnen", () => {
    expect(() => mergeSettings({ gebuehrSatz: "vier Prozent" as unknown as number })).toThrow(SettingsFehler);
  });

  it("lässt null bei nullbaren Feldern stehen (Stop-Loss aus) und übernimmt Upsell-Regeln", () => {
    const s = mergeSettings({ stopLossSpend: null, cpaBreakEven: 57.99, upsellRegeln: [{ titelMuster: "Classic", preis: 18, jeStueckAbZwei: 15 }] });
    expect(s.stopLossSpend).toBeNull();
    expect(s.cpaBreakEven).toBe(57.99);
    expect(s.upsellRegeln).toEqual([{ titelMuster: "Classic", preis: 18, jeStueckAbZwei: 15 }]);
  });

  it("gibt für jeden Aufruf eine eigene Regelliste zurück (kein geteilter Standard)", () => {
    const a = mergeSettings(null);
    a.upsellRegeln!.push({ titelMuster: "x", preis: 1 });
    expect(mergeSettings(null).upsellRegeln).toEqual([]);
    expect(DEFAULT_SETTINGS.upsellRegeln).toEqual([]);
  });
});

describe("sanitizeSettings", () => {
  it("liest Formularwerte mit Komma, macht leere nullbare Felder zu null und verwirft unbekannte Schlüssel", () => {
    const out = sanitizeSettings({ versandJeBestellung: "5,76", stopLossSpend: "", cpaSkalieren: " ", fremd: 1 } as Record<string, unknown>);
    expect(out).toEqual({ versandJeBestellung: 5.76, stopLossSpend: null, cpaSkalieren: null });
  });

  it("lehnt negative Zahlen, Text statt Zahl, unbekannte Zeitzonen und falsche Wertbasis ab", () => {
    expect(() => sanitizeSettings({ versandJeBestellung: "-1" } as Record<string, unknown>)).toThrow(SettingsFehler);
    expect(() => sanitizeSettings({ mwst: "abc" } as Record<string, unknown>)).toThrow(SettingsFehler);
    expect(() => sanitizeSettings({ zeitzone: "Mars/Olympus" } as Record<string, unknown>)).toThrow(SettingsFehler);
    expect(() => sanitizeSettings({ metaWertBasis: "netto" } as Record<string, unknown>)).toThrow(SettingsFehler);
  });

  it("prüft Upsell-Regeln: Titelmuster Pflicht, Preise als Zahl mit Komma, Rabattsatz ein Anteil, leere Liste erlaubt", () => {
    const out = sanitizeSettings({ upsellRegeln: [{ titelMuster: "Classic", preis: "18", jeStueckAbZwei: "15" }, { titelMuster: "Wechselfilter", rabattSatz: "0,25" }] } as Record<string, unknown>);
    expect(out.upsellRegeln).toEqual([
      { titelMuster: "Classic", preis: 18, jeStueckAbZwei: 15 },
      { titelMuster: "Wechselfilter", rabattSatz: 0.25 },
    ]);
    expect(sanitizeSettings({ upsellRegeln: [] } as Record<string, unknown>).upsellRegeln).toEqual([]);
    expect(() => sanitizeSettings({ upsellRegeln: [{ titelMuster: "", preis: 1 }] } as Record<string, unknown>)).toThrow(SettingsFehler);
    expect(() => sanitizeSettings({ upsellRegeln: [{ titelMuster: "X" }] } as Record<string, unknown>)).toThrow(SettingsFehler);
    expect(() => sanitizeSettings({ upsellRegeln: [{ titelMuster: "X", rabattSatz: 25 }] } as Record<string, unknown>)).toThrow(SettingsFehler);
  });

  it("normalisiert die Währung auf Großbuchstaben und akzeptiert gültige Zeitzonen", () => {
    expect(sanitizeSettings({ waehrung: "usd", zeitzone: "America/Chicago" } as Record<string, unknown>)).toEqual({ waehrung: "USD", zeitzone: "America/Chicago" });
  });
});
