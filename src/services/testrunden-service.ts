/**
 * TESTRUNDEN · Rechenkern.
 *
 * Eine Testrunde legt ein festes Fenster und die Kampagnen fest, mehr nicht. Gerechnet wird mit demselben Baum wie in
 * der Profitabilität (`baumAusReports`) aus denselben gespeicherten Tagesreports. Es gibt also keine zweite Wahrheit:
 * eine Anzeige hat in der Runde dieselben Zahlen wie in der Profitabilität über dasselbe Fenster.
 *
 * `berechneTestrunden` ist rein (keine Datenbank), damit sie sich mit echten Reports prüfen lässt, bevor die Tabellen
 * existieren (`scripts/test-testrunden.ts`).
 */
import { prisma } from "@/lib/prisma";
import type { Tagesreport, TagesreportAd } from "@/types/tagesreport";
import { ampelGewinn } from "@/types/tagesreport";
import type { ProfitEbene } from "@/types/profitabilitaet";
import type {
  TestOhneRunde,
  Testrunde,
  TestrundeDefinition,
  TestrundeSumme,
  Testrunden,
  TestSignal,
  TestUrteil,
  TestUrteilEintrag,
} from "@/types/testrunden";
import { TEST_URTEILE } from "@/types/testrunden";
import { baumAusReports } from "@/services/profitabilitaet-service";
import { REPORT_TYPE, heuteBerlin, tagVerschieben } from "@/services/tagesreport-service";

const div = (a: number, b: number): number | null => (b > 0 ? a / b : null);
const n = (x: unknown): number => {
  const v = typeof x === "number" ? x : parseFloat(String(x ?? 0));
  return Number.isFinite(v) ? v : 0;
};
const tagAlsDate = (tag: string): Date => new Date(`${tag}T00:00:00.000Z`);
const dateAlsTag = (d: Date): string => d.toISOString().slice(0, 10);

function summeAus(zeilen: { spend: number; conversions: number; umsatz: number; netto: number; db1: number }[]): TestrundeSumme {
  const s = zeilen.reduce(
    (acc, e) => ({
      spend: acc.spend + e.spend,
      conversions: acc.conversions + e.conversions,
      umsatz: acc.umsatz + e.umsatz,
      netto: acc.netto + e.netto,
      db1: acc.db1 + e.db1,
    }),
    { spend: 0, conversions: 0, umsatz: 0, netto: 0, db1: 0 },
  );
  const db2 = s.db1 - s.spend;
  const db2Marge = s.netto > 0 ? div(db2, s.netto) : null;
  return { ...s, db2, db2Marge, cpa: s.spend > 0 ? div(s.spend, s.conversions) : null, ampel: ampelGewinn(db2Marge, s.conversions, s.spend) };
}

const imPlus = (e: ProfitEbene) => e.db2 > 0 && e.conversions > 0;
const mitSpend = (e: ProfitEbene) => e.spend >= 0.5;

/**
 * Rechnet alle Runden eines Kunden. `reports` dürfen mehr Tage enthalten als nötig, jede Runde nimmt nur ihr Fenster.
 * Laufende Runden (ohne `bis`) rechnen bis zum jüngsten vorhandenen Report.
 */
export function berechneTestrunden(
  clientId: string,
  definitionen: TestrundeDefinition[],
  urteile: Map<string, TestUrteilEintrag[]>,
  reports: Tagesreport[],
  heute: string,
): Testrunden {
  const nachTag = new Map(reports.map((r) => [r.tag, r]));
  const juengster = reports.reduce((acc, r) => (r.tag > acc ? r.tag : acc), "");
  const warnungen: string[] = [];
  const belegt = new Map<string, string>(); // "kampagne|tag" → Name der Runde

  const runden: Testrunde[] = [...definitionen]
    .sort((a, b) => b.von.localeCompare(a.von) || a.sortierung - b.sortierung)
    .map((d) => {
      const laeuft = d.bis === null;
      const ende = d.bis ?? (juengster && juengster >= d.von ? juengster : heute);
      const tage: string[] = [];
      for (let t = d.von; t <= ende; t = tagVerschieben(t, 1)) tage.push(t);
      const imFenster = tage.map((t) => nachTag.get(t)).filter((r): r is Tagesreport => !!r);
      const kampagnen = new Set(d.kampagnen);
      const nimmt = (a: TagesreportAd) => kampagnen.has(a.kampagne);

      for (const r of imFenster) {
        for (const k of new Set((r.ads ?? []).filter(nimmt).map((a) => a.kampagne))) {
          const schluessel = `${k}|${r.tag}`;
          const andere = belegt.get(schluessel);
          if (andere && andere !== d.name) warnungen.push(`${k} am ${r.tag} liegt in zwei Runden: „${andere}“ und „${d.name}“. Der Tag würde doppelt zählen.`);
          belegt.set(schluessel, d.name);
        }
      }

      const baum = baumAusReports(imFenster, null, nimmt);
      const gruppen = baum.flatMap((k) => k.kinder);
      const anzeigen = gruppen.flatMap((g) => g.kinder);
      const eintraege = Object.fromEntries((urteile.get(d.id) ?? []).map((u) => [u.adId, u]));
      return {
        ...d,
        laeuft,
        bisGerechnet: ende,
        tage: tage.length,
        tageMitReport: imFenster.length,
        tageFehlend: tage.filter((t) => t < heute && !nachTag.has(t)),
        summe: summeAus(baum),
        gruppenMitSpend: gruppen.filter(mitSpend).length,
        gruppenImPlus: gruppen.filter(imPlus).length,
        anzeigenMitSpend: anzeigen.filter(mitSpend).length,
        anzeigenImPlus: anzeigen.filter(imPlus).length,
        baum,
        urteile: eintraege,
      };
    });

  const signale: TestSignal[] = runden
    .flatMap((r) =>
      r.baum.flatMap((k) =>
        k.kinder.flatMap((g) =>
          g.kinder.filter(imPlus).map((a) => ({
            rundeId: r.id,
            runde: r.name,
            kampagne: k.name,
            adset: g.name,
            anzeige: a.name,
            adId: a.adId ?? null,
            spend: a.spend,
            conversions: a.conversions,
            cpa: a.cpa,
            db2: a.db2,
            db2Marge: a.db2Marge,
            urteil: (a.adId && r.urteile[a.adId]?.urteil) || null,
          })),
        ),
      ),
    )
    .sort((a, b) => b.db2 - a.db2);

  // Was im Gesamtzeitraum Spend hatte und in keiner Runde liegt
  const von = definitionen.length ? definitionen.reduce((acc, d) => (d.von < acc ? d.von : acc), definitionen[0].von) : null;
  const offen = new Map<string, { spend: number; db1: number; conversions: number; von: string; bis: string }>();
  if (von) {
    for (const r of reports) {
      if (r.tag < von) continue;
      for (const a of r.ads ?? []) {
        if (belegt.has(`${a.kampagne}|${r.tag}`) || n(a.spend) < 0.005) continue;
        const o = offen.get(a.kampagne) ?? { spend: 0, db1: 0, conversions: 0, von: r.tag, bis: r.tag };
        o.spend += n(a.spend);
        o.db1 += n(a.db1);
        o.conversions += n((a as TagesreportAd & { conversions?: number }).conversions ?? a.venonBestellungen);
        o.von = r.tag < o.von ? r.tag : o.von;
        o.bis = r.tag > o.bis ? r.tag : o.bis;
        offen.set(a.kampagne, o);
      }
    }
  }
  const ohneRunde: TestOhneRunde = {
    spend: [...offen.values()].reduce((acc, o) => acc + o.spend, 0),
    db2: [...offen.values()].reduce((acc, o) => acc + o.db1 - o.spend, 0),
    conversions: [...offen.values()].reduce((acc, o) => acc + o.conversions, 0),
    kampagnen: [...offen.entries()].map(([name, o]) => ({ name, spend: o.spend, von: o.von, bis: o.bis })).sort((a, b) => b.spend - a.spend),
  };

  return {
    clientId,
    stand: new Date().toISOString(),
    von,
    bis: juengster || null,
    gesamt: summeAus(runden.map((r) => r.summe)),
    runden,
    signale,
    ohneRunde,
    warnungen,
  };
}

// ---------- Datenbank ----------

function definitionAus(row: {
  id: string; schluessel: string; name: string; von: Date; bis: Date | null; kampagnen: unknown;
  hypothese: string | null; aufbau: string | null; ergebnis: string | null; learning: string | null; sortierung: number;
}): TestrundeDefinition {
  return {
    id: row.id,
    schluessel: row.schluessel,
    name: row.name,
    von: dateAlsTag(row.von),
    bis: row.bis ? dateAlsTag(row.bis) : null,
    kampagnen: Array.isArray(row.kampagnen) ? row.kampagnen.filter((k): k is string => typeof k === "string") : [],
    hypothese: row.hypothese,
    aufbau: row.aufbau,
    ergebnis: row.ergebnis,
    learning: row.learning,
    sortierung: row.sortierung,
  };
}

export async function ladeReports(clientId: string, von: string, bis: string): Promise<Tagesreport[]> {
  const rows = await prisma.dailyReport.findMany({
    where: { clientId, reportType: REPORT_TYPE, date: { gte: tagAlsDate(von), lte: tagAlsDate(bis) } },
    orderBy: { date: "asc" },
    select: { date: true, keyMetrics: true },
  });
  return rows
    .map((row) => {
      const r = row.keyMetrics as unknown as Tagesreport | null;
      return r ? { ...r, tag: r.tag ?? dateAlsTag(row.date) } : null;
    })
    .filter((r): r is Tagesreport => !!r);
}

export async function loadTestrunden(clientId: string): Promise<Testrunden> {
  const heute = heuteBerlin();
  const rows = await prisma.testrunde.findMany({ where: { clientId }, include: { urteile: true }, orderBy: [{ von: "desc" }, { sortierung: "asc" }] });
  const definitionen = rows.map(definitionAus);
  const urteile = new Map<string, TestUrteilEintrag[]>(
    rows.map((r) => [
      r.id,
      r.urteile
        .filter((u) => (TEST_URTEILE as readonly string[]).includes(u.urteil))
        .map((u) => ({ adId: u.adId, anzeige: u.anzeige, urteil: u.urteil as TestUrteil, learning: u.learning })),
    ]),
  );
  if (!definitionen.length) return berechneTestrunden(clientId, [], urteile, [], heute);
  const von = definitionen.reduce((acc, d) => (d.von < acc ? d.von : acc), definitionen[0].von);
  return berechneTestrunden(clientId, definitionen, urteile, await ladeReports(clientId, von, heute), heute);
}

export interface RundeEingabe {
  schluessel: string;
  name: string;
  von: string;
  bis: string | null;
  kampagnen: string[];
  hypothese?: string | null;
  aufbau?: string | null;
  ergebnis?: string | null;
  learning?: string | null;
  sortierung?: number;
}

export async function speichereRunde(clientId: string, e: RundeEingabe): Promise<string> {
  const daten = {
    name: e.name,
    von: tagAlsDate(e.von),
    bis: e.bis ? tagAlsDate(e.bis) : null,
    kampagnen: e.kampagnen,
    hypothese: e.hypothese ?? null,
    aufbau: e.aufbau ?? null,
    ergebnis: e.ergebnis ?? null,
    learning: e.learning ?? null,
    sortierung: e.sortierung ?? 0,
  };
  const row = await prisma.testrunde.upsert({
    where: { clientId_schluessel: { clientId, schluessel: e.schluessel } },
    create: { clientId, schluessel: e.schluessel, ...daten },
    update: daten,
    select: { id: true },
  });
  return row.id;
}

export async function speichereUrteil(clientId: string, testrundeId: string, u: TestUrteilEintrag): Promise<void> {
  const runde = await prisma.testrunde.findFirst({ where: { id: testrundeId, clientId }, select: { id: true } });
  if (!runde) throw new Error("Testrunde gehört nicht zu diesem Kunden");
  await prisma.testrundeUrteil.upsert({
    where: { testrundeId_adId: { testrundeId, adId: u.adId } },
    create: { testrundeId, adId: u.adId, anzeige: u.anzeige, urteil: u.urteil, learning: u.learning },
    update: { anzeige: u.anzeige, urteil: u.urteil, learning: u.learning },
  });
}
