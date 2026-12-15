/**
 * KAMPAGNEN-BOARD · A/B-Tests erkennen (rein, ohne React).
 *
 * Innerhalb einer Kampagne, über alle Ad Sets:
 * - Funnel-Test: dieselbe Anzeige (gleiches Creative, gleiche Headline, gleicher Textanfang ohne Links), verschiedene
 *   Zielseiten. Links im Text und Kleinigkeiten weiter unten dürfen abweichen. Fall WB-02-B (Produktseite)
 *   gegen WB-02-C (Advertorial).
 * - Copy-Test: gleiches Creative, gleiche Zielseite, verschiedener Text (ohne Links verglichen).
 * Je Variante die Summe ihrer Anzeigen über die GANZE Laufzeit (alle Tage mit Spend), nicht nur im Zeitraum der Seite. Ein Urteil gibt es erst ab genug Käufen; vorher „noch offen“. Keine
 * Signifikanz-Behauptung: die Zahlen stehen nebeneinander, der Vergleich nennt nur, wer vorne liegt.
 */

import type { AnzeigeAnsicht, KampagneAnsicht } from "@/types/kampagnen-board";
import { textFingerabdruck, textKern, zielSchluessel } from "../whiteboard/eintraege";

export type TestArt = "funnel" | "copy";

export interface TestVariante {
  buchstabe: string;
  /** erster und letzter Tag mit Spend über alle Anzeigen der Variante */
  von: string | null;
  bis: string | null;
  anzeigen: AnzeigeAnsicht[];
  spend: number;
  impressions: number;
  linkClicks: number;
  kaeufe: number;
  umsatz: number;
  cpa: number | null;
  /** Käufe je Link-Klick, null ohne Klick */
  klickZuKauf: number | null;
}

export interface AbTest {
  key: string;
  art: TestArt;
  /** Die Anzeige, die für alle Varianten steht (Creative oben im Test) */
  vertreter: AnzeigeAnsicht;
  varianten: TestVariante[];
  /** Urteil: wer vorne liegt, oder warum noch offen */
  stand: { art: "offen" | "vorne"; text: string; buchstabe?: string };
}

/** Ab so vielen Käufen über alle Varianten nennt der Test, wer vorne liegt */
export const KAEUFE_FUER_URTEIL = 10;

const BUCHSTABEN = "ABCDEFGH";

function variante(buchstabe: string, anzeigen: AnzeigeAnsicht[]): TestVariante {
  const sum = (f: (a: AnzeigeAnsicht) => number) => anzeigen.reduce((n, a) => n + f(a), 0);
  // Ganze Laufzeit; nur wenn die Laufzeit fehlt (z. B. geplante Anzeige), der Zeitraum der Seite
  const spend = sum((a) => a.leben?.spend ?? a.zahlen?.spend ?? 0);
  const kaeufe = sum((a) => a.leben?.kaeufe ?? a.zahlen?.kaeufeKlick ?? 0);
  const linkClicks = sum((a) => a.leben?.linkClicks ?? a.zahlen?.linkClicks ?? 0);
  const tage = anzeigen.flatMap((a) => [a.leben?.von, a.leben?.bis]).filter((x): x is string => !!x).sort();
  return {
    buchstabe,
    anzeigen,
    von: tage[0] ?? null,
    bis: tage.at(-1) ?? null,
    spend,
    impressions: sum((a) => a.leben?.impressions ?? a.zahlen?.impressions ?? 0),
    linkClicks,
    kaeufe,
    umsatz: sum((a) => a.leben?.umsatz ?? a.zahlen?.umsatzKlick ?? 0),
    cpa: kaeufe ? spend / kaeufe : null,
    klickZuKauf: linkClicks ? kaeufe / linkClicks : null,
  };
}

function urteil(art: TestArt, v: TestVariante[]): AbTest["stand"] {
  const kaeufe = v.reduce((n, x) => n + x.kaeufe, 0);
  if (v.some((x) => x.spend <= 0)) return { art: "offen", text: "noch offen, nicht jede Variante hat Spend" };
  if (kaeufe < KAEUFE_FUER_URTEIL) return { art: "offen", text: `noch offen, ${kaeufe === 1 ? "1 Kauf" : `${kaeufe} Käufe`} gesamt (Urteil ab ${KAEUFE_FUER_URTEIL})` };
  // Funnel-Test: gleiche Anzeige, also zählt, was nach dem Klick passiert (Klick zu Kauf); Copy-Test: CPA
  const wert = (x: TestVariante) => (art === "funnel" ? x.klickZuKauf ?? 0 : x.cpa === null ? Number.POSITIVE_INFINITY : -x.cpa);
  const sortiert = [...v].sort((a, b) => wert(b) - wert(a));
  const kennzahl = art === "funnel" ? "Klick zu Kauf" : "CPA";
  return { art: "vorne", buchstabe: sortiert[0].buchstabe, text: `${sortiert[0].buchstabe} vorne bei ${kennzahl} (${kaeufe} Käufe gesamt)` };
}

/** Tests einer Kampagne; jede Anzeige steht höchstens in einem Test */
export function erkenneTests(k: KampagneAnsicht): AbTest[] {
  const anzeigen = k.adsets.flatMap((s) => s.anzeigen).filter((a) => !!a.creativeKey);
  const tests: AbTest[] = [];
  const vergeben = new Set<string>();

  const gruppiere = (schluessel: (a: AnzeigeAnsicht) => string, unter: (a: AnzeigeAnsicht) => string, art: TestArt) => {
    const gruppen = new Map<string, AnzeigeAnsicht[]>();
    for (const a of anzeigen) {
      if (vergeben.has(a.key)) continue;
      const g = schluessel(a);
      gruppen.set(g, [...(gruppen.get(g) ?? []), a]);
    }
    for (const [g, liste] of gruppen) {
      const teile = new Map<string, AnzeigeAnsicht[]>();
      for (const a of liste) teile.set(unter(a), [...(teile.get(unter(a)) ?? []), a]);
      if (teile.size < 2) continue;
      const varianten = [...teile.values()].slice(0, BUCHSTABEN.length).map((t, i) => variante(BUCHSTABEN[i], t));
      for (const v of varianten) for (const a of v.anzeigen) vergeben.add(a.key);
      tests.push({ key: `${art}:${k.key}:${g}`, art, vertreter: varianten[0].anzeigen[0], varianten, stand: urteil(art, varianten) });
    }
  };

  // Erst Funnel-Tests (gleiche Anzeige, andere Zielseite), dann Copy-Tests (gleiches Bild und Ziel, anderer Text)
  gruppiere((a) => `${a.creativeKey}#${textKern(a)}`, zielSchluessel, "funnel");
  gruppiere((a) => `${a.creativeKey}@${zielSchluessel(a)}`, textFingerabdruck, "copy");
  return tests;
}

/** Je Anzeige: in welchem Test und als welche Variante */
export function testJeAnzeige(tests: AbTest[]): Map<string, { test: AbTest; buchstabe: string }> {
  const m = new Map<string, { test: AbTest; buchstabe: string }>();
  for (const t of tests) for (const v of t.varianten) for (const a of v.anzeigen) m.set(a.key, { test: t, buchstabe: v.buchstabe });
  return m;
}
