import { describe, expect, it } from "vitest";
import type { AnzeigeAnsicht, KampagneAnsicht } from "@/types/kampagnen-board";
import { alleKarten, laufzeitTage, nachSeite, ordnen, seitenIn } from "../ordnen";

function anzeige(id: string, x: { seite?: string; winkel?: string; spend?: number; kaeufe?: number; von?: string; bis?: string }): AnzeigeAnsicht {
  return {
    key: `meta-a:${id}`, planId: null, kennung: null, name: id, status: "live", abgleich: null, bildUrl: null, winkel: x.winkel ?? null, hook: null,
    headline: null, primaryText: null, creativeKey: `i:${id}`, cta: null, zielseite: null, utm: null, vorbild: null, meta: null,
    zahlen: { von: "2026-10-01", bis: "2026-10-06", spend: x.spend ?? 0, impressions: 0, linkClicks: 0, kaeufeKlick: x.kaeufe ?? 0, kaeufeView: 0, umsatzKlick: 0, cpaKlick: null },
    leben: x.von ? { von: x.von, bis: x.bis ?? x.von, spend: x.spend ?? 0, impressions: 0, linkClicks: 0, kaeufe: x.kaeufe ?? 0, umsatz: 0 } : null,
    seite: x.seite ? { id: x.seite, name: x.seite === "1" ? "Alpenquell" : "Gut vorgesorgt" } : null,
  };
}

function kampagne(key: string, anzeigen: AnzeigeAnsicht[]): KampagneAnsicht {
  return {
    key, planId: null, quelle: "konto", name: key, bucket: null, strecke: null, status: "live", abgleich: null,
    budget: { plan: null, istTag: null, istLaufzeit: null, ebene: "CBO" }, zweck: null, meta: null, zahlen: null,
    adsets: [{ key: `${key}-s`, planId: null, name: "s", status: "live", abgleich: null, budget: { plan: null, istTag: null, istLaufzeit: null }, stufe: null, zielseite: null, leerText: null, meta: null, abweichungen: [], zahlen: null, anzeigen }],
  };
}

const k = [
  kampagne("A", [anzeige("a1", { seite: "1", winkel: "Angst", spend: 100, kaeufe: 2 }), anzeige("a2", { seite: "2", winkel: "Familie", spend: 300, kaeufe: 0 })]),
  kampagne("B", [anzeige("b1", { seite: "2", winkel: "Angst", spend: 90, kaeufe: 3 }), anzeige("b2", { spend: 0 })]),
];

describe("Seiten", () => {
  it("zählt Anzeigen je Seite, meiste zuerst", () => {
    expect(seitenIn(k).map((s) => [s.name, s.anzahl])).toEqual([["Gut vorgesorgt", 2], ["Alpenquell", 1]]);
  });
  it("filtert und lässt leere Kampagnen weg", () => {
    expect(nachSeite(k, "1").map((x) => x.key)).toEqual(["A"]);
    expect(nachSeite(k, null)).toBe(k);
  });
});

describe("Ordnen", () => {
  const karten = alleKarten(k);
  it("Spend: höchster zuerst", () => {
    expect(ordnen(karten, "spend", "zeitraum")[0].eintraege.map((e) => e.a.name)).toEqual(["a2", "a1", "b1", "b2"]);
  });
  it("CPA: bester zuerst, ohne Kauf danach, ohne Spend zuletzt", () => {
    expect(ordnen(karten, "cpa", "zeitraum")[0].eintraege.map((e) => e.a.name)).toEqual(["b1", "a1", "a2", "b2"]);
  });
  it("Angle: Gruppen nach Spend, ohne Angle am Ende", () => {
    const g = ordnen(karten, "angle", "zeitraum");
    expect(g.map((x) => [x.titel, x.summe.spend])).toEqual([["Familie", 300], ["Angst", 190], ["ohne Angle", 0]]);
    expect(g[1].summe.cpa).toBe(38);
  });
  it("Seite: ohne Seite am Ende", () => {
    expect(ordnen(karten, "seite", "zeitraum").map((x) => x.titel)).toEqual(["Gut vorgesorgt", "Alpenquell", "ohne Seite"]);
  });
});

describe("Laufzeit", () => {
  it("zählt erste bis letzte Spend-Tage mit", () => {
    const [e] = alleKarten([kampagne("C", [anzeige("c", { von: "2026-10-01", bis: "2026-10-06" })])]);
    expect(laufzeitTage(e)).toBe(6);
  });
});
