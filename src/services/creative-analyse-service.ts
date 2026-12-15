/**
 * CREATIVE-ANALYSE · Rechnung der Seite „Creatives“.
 *
 * Frage der Seite: Welche Creatives tragen, welche nicht, und was ist neu? Alles aus dem Meta-Import in der Datenbank
 * (MetaAd, MetaAdInsightDay), kein Live-Aufruf. Profit aus den gespeicherten Tagesreports.
 *
 * Scores (1 bis 100) sind Perzentile innerhalb einer Vergleichsgruppe, offen gerechnet (Motion hält seine Gewichtung
 * geheim). Vergleichsgruppe ist die Kampagne mit den meisten Ausgaben des Creatives (nach Kampagnen-ID), weil
 * Zielgruppe und Gebot dort gleich sind; hat die Kampagne für eine Kennzahl weniger als drei Werte, gilt für diese
 * Kennzahl das ganze Konto. Bewertbar ab Mindestspend im Zeitraum.
 *   Hook     Retention nach 1 s, Hook Rate                   (nur Video)
 *   Watch    Hold Rate, Durchgesehen, Watch Time             (nur Video)
 *   Klick    Link-CTR, bei Video zusätzlich Klick je Stopp
 *   Kauf     Kauf je Klick, CPA (niedriger ist besser)
 *   Profit   DB2 nach Werbekosten je Euro Spend, bei negativem DB2 höchstens 49 (nur mit Tagesreports)
 * Jeder Score ist der Mittelwert der Perzentile seiner vorhandenen Eingänge.
 *
 * Lebenszyklus nach Ausgaben seit dem ersten Tag, Schwellen relativ zum Konto (Methodik aus Motions Creative Benchmark
 * 2026: Winner ab 10 × Median-Spend und mindestens 500):
 *   Neu        jünger als 7 Tage und noch kein Winner
 *   Im Test    unter der Skalierungsschwelle (3 × Median, mindestens 250)
 *   Skaliert   ab Skalierungsschwelle
 *   Winner     ab Winner-Schwelle
 * Hit Rate je Woche = Winner ÷ in der Woche gestartete Creatives. Wochen jünger als 28 Tage gelten als offen, Wochen vor
 * dem Importstart fallen weg (sonst bekämen alte Creatives den Importstart als ersten Tag).
 *
 * Kontoschnitte immer Summe durch Summe über alle Creatives im Zeitraum, nie als Mittel von Quoten.
 */

import { unstable_cache } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { kennzahlen, leereSumme, quote, summenZusammen } from "@/lib/creative-metriken";
import { creativeEinheiten, type CreativeEinheit } from "@/services/meta-daten-service";
import { db2JeAnzeige } from "@/services/profitabilitaet-service";
import { heuteIn } from "@/services/tagesreport-service";
import type {
  CreativeAnalyse,
  CreativeErmuedung,
  CreativeScores,
  CreativeStufe,
  CreativeZeile,
  HitRateWoche,
  LeaderboardZeile,
} from "@/types/creatives";
import { CREATIVE_ZEITRAEUME } from "@/types/creatives";

export class CreativeAnalyseFehler extends Error {
  constructor(message: string, public readonly status = 400) {
    super(message);
    this.name = "CreativeAnalyseFehler";
  }
}

/** Unter diesem Spend im Zeitraum gibt es keine Scores (Motion: 50 USD). */
const MINDEST_SPEND = 50;
const MIN_GRUPPE = 3;
const WOCHEN = 12;
/** DB2 und Profit Score erst, wenn Tagesreports so viele Tage des Zeitraums abdecken */
const PROFIT_ABDECKUNG = 0.8;
/** Lebenszyklus und Leaderboard lesen höchstens so weit zurück */
const HISTORIE_TAGE = 400;

function verschieben(tag: string, tage: number): string {
  const d = new Date(`${tag}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + tage);
  return d.toISOString().slice(0, 10);
}

function tageZwischen(von: string, bis: string): number {
  return Math.round((Date.parse(`${bis}T00:00:00Z`) - Date.parse(`${von}T00:00:00Z`)) / 86_400_000);
}

function montag(tag: string): string {
  const d = new Date(`${tag}T00:00:00Z`);
  const wd = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - wd);
  return d.toISOString().slice(0, 10);
}

function median(xs: number[]): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Erster Index mit Wert >= x (bzw. > x bei `strikt`) in einem aufsteigend sortierten Array. */
function grenzeIndex(sortiert: number[], x: number, strikt: boolean): number {
  let lo = 0;
  let hi = sortiert.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (strikt ? sortiert[mid] <= x : sortiert[mid] < x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Perzentil (1 bis 100) mit Mittelrang bei Gleichstand, gegen einen aufsteigend sortierten Pool. */
export function perzentil(wert: number, sortiert: number[], hoeherIstBesser = true): number {
  const n = sortiert.length;
  if (n === 0) return 50;
  const kleiner = grenzeIndex(sortiert, wert, false);
  const gleich = grenzeIndex(sortiert, wert, true) - kleiner;
  const p = ((kleiner + gleich / 2) / n) * 100;
  const roh = hoeherIstBesser ? p : 100 - p;
  return Math.max(1, Math.min(100, Math.round(roh)));
}

const mittel = (xs: (number | null)[]): number | null => {
  const v = xs.filter((x): x is number => x !== null);
  return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
};

interface TagesZeile {
  k: string;
  tag: string;
  spend: number;
  kaeufe: number;
  impressions: number;
  linkClicks: number;
  /** Summe Tagesfrequenz × Impressionen; geteilt durch freqBasis ergibt die nach Impressionen gewichtete Tagesfrequenz */
  freqImpr: number;
  /** Impressionen der Tage, für die Meta eine Frequenz geliefert hat */
  freqBasis: number;
}

/** Ausgaben und Käufe je Creative und Tag der letzten 400 Tage (Lebenszyklus, Hit Rate, Leaderboard). */
export async function tageJeCreative(clientId: string, ab: string): Promise<TagesZeile[]> {
  const rows = await prisma.$queryRaw<{ k: string; tag: Date; spend: number; kaeufe: bigint; impressions: bigint; klicks: bigint; fi: number; fb: bigint }[]>(Prisma.sql`
    SELECT COALESCE(a."creativeKey", 'a:' || a."adId") AS k, d."date" AS tag,
           SUM(d."spend")::float8 AS spend, SUM(d."purchases") AS kaeufe,
           SUM(d."impressions") AS impressions, SUM(d."linkClicks") AS klicks,
           SUM(COALESCE(d."frequency", 0) * d."impressions")::float8 AS fi,
           SUM(CASE WHEN d."frequency" IS NULL THEN 0 ELSE d."impressions" END) AS fb
    FROM "MetaAdInsightDay" d JOIN "MetaAd" a ON a."id" = d."metaAdId"
    WHERE d."clientId" = ${clientId} AND d."spend" > 0 AND d."date" >= ${ab}::date
    GROUP BY 1, 2
  `);
  return rows.map((r) => ({
    k: r.k,
    tag: r.tag.toISOString().slice(0, 10),
    spend: Number(r.spend) || 0,
    kaeufe: Number(r.kaeufe) || 0,
    impressions: Number(r.impressions) || 0,
    linkClicks: Number(r.klicks) || 0,
    freqImpr: Number(r.fi) || 0,
    freqBasis: Number(r.fb) || 0,
  }));
}

/** Ab diesen Werten gilt ein Creative als ermüdend (Veränderung letzte 7 Tage gegen die 7 davor) */
export const ERMUEDUNG = { ctrFall: -0.2, cpcAnstieg: 0.2, minSpend7: 100, minTage: 14 };

/**
 * Ermüdung je Creative: läuft seit mindestens 14 Tagen, hat in den letzten 7 Tagen mindestens 100 ausgegeben, und
 * die Link-CTR fällt um mindestens 20 % gegenüber den 7 Tagen davor. Deutlich, wenn dazu der CPC um mindestens 20 %
 * steigt (nach Motions Methodik); beginnend, wenn der CPC das noch nicht tut (günstigere Impressionen fangen den
 * CTR-Verlust noch auf). Die Frequenz ist nur Kontext: Meta liefert sie je Tag, eine echte 7-Tage-Frequenz ergibt sich
 * aus Tageswerten nicht. Nur Zahlen aus dem Import, nichts geschätzt.
 */
export function ermuedungJe(tagesZeilen: TagesZeile[], bis: string, erster: Map<string, { erster: string }>): Map<string, CreativeErmuedung> {
  const fenster = (von: number, bisAlter: number) => {
    const je = new Map<string, { spend: number; impr: number; klicks: number; fi: number; fb: number }>();
    for (const z of tagesZeilen) {
      const alter = tageZwischen(z.tag, bis);
      if (alter < von || alter > bisAlter) continue;
      const x = je.get(z.k) ?? { spend: 0, impr: 0, klicks: 0, fi: 0, fb: 0 };
      x.spend += z.spend;
      x.impr += z.impressions;
      x.klicks += z.linkClicks;
      x.fi += z.freqImpr;
      x.fb += z.freqBasis;
      je.set(z.k, x);
    }
    return je;
  };
  const jetzt = fenster(0, 6);
  const vorher = fenster(7, 13);
  const out = new Map<string, CreativeErmuedung>();
  const aenderung = (a: number | null, b: number | null) => (a !== null && b !== null && b > 0 ? a / b - 1 : null);
  for (const [k, j] of jetzt) {
    const v = vorher.get(k);
    const start = erster.get(k)?.erster;
    if (!v || !start || tageZwischen(start, bis) < ERMUEDUNG.minTage || j.spend < ERMUEDUNG.minSpend7) continue;
    const ctr = aenderung(quote(j.klicks, j.impr), quote(v.klicks, v.impr));
    const cpc = aenderung(quote(j.spend, j.klicks), quote(v.spend, v.klicks));
    const cpm = aenderung(quote(j.spend * 1000, j.impr), quote(v.spend * 1000, v.impr));
    const frequenz = quote(j.fi, j.fb);
    if (ctr === null || ctr > ERMUEDUNG.ctrFall) continue;
    const deutlich = cpc !== null && cpc >= ERMUEDUNG.cpcAnstieg;
    out.set(k, { stufe: deutlich ? "deutlich" : "beginnt", ctrVeraenderung: ctr, cpcVeraenderung: cpc, cpmVeraenderung: cpm, frequenz, spend7: j.spend });
  }
  return out;
}

function titelVon(c: CreativeEinheit): string {
  const erste = c.primaryText?.split("\n").map((s) => s.trim()).find(Boolean);
  return c.headline?.trim() || erste || c.anzeigen[0]?.name || c.creativeKey;
}

function stufeFuer(tageSeitLaunch: number | null, spendGesamt: number, g: { skaliertAb: number; winnerAb: number }): CreativeStufe {
  if (spendGesamt >= g.winnerAb) return "winner";
  if (tageSeitLaunch !== null && tageSeitLaunch < 7) return "neu";
  if (spendGesamt >= g.skaliertAb) return "skaliert";
  return "test";
}

type ScoreQuelle = { key: string; gruppe: string; werte: Record<string, number | null> };
type Eingaenge = Record<keyof CreativeScores, [string, boolean][]>;

/**
 * Perzentile je Eingang: gegen die Werte der eigenen Kampagne, bei weniger als drei Werten für diese Kennzahl gegen das
 * Konto. Pools werden je Gruppe und Feld einmal sortiert, das Ranking läuft per Binärsuche.
 */
function scoresRechnen(quellen: ScoreQuelle[], eingaenge: Eingaenge) {
  const felder = [...new Set(Object.values(eingaenge).flat().map(([f]) => f))];
  const gueltig = (x: number | null | undefined): x is number => x !== null && x !== undefined && Number.isFinite(x);
  const konto = new Map<string, number[]>();
  const jeGruppe = new Map<string, Map<string, number[]>>();
  for (const f of felder) konto.set(f, quellen.map((q) => q.werte[f]).filter(gueltig).sort((a, b) => a - b));
  for (const q of quellen) {
    let g = jeGruppe.get(q.gruppe);
    if (!g) {
      g = new Map(felder.map((f) => [f, [] as number[]]));
      jeGruppe.set(q.gruppe, g);
    }
    for (const f of felder) {
      const w = q.werte[f];
      if (gueltig(w)) g.get(f)!.push(w);
    }
  }
  for (const g of jeGruppe.values()) for (const arr of g.values()) arr.sort((a, b) => a - b);

  const out = new Map<string, { scores: CreativeScores; vergleich: "kampagne" | "konto" }>();
  for (const q of quellen) {
    const gruppe = jeGruppe.get(q.gruppe)!;
    let nutztKonto = false;
    let nutztKampagne = false;
    const scores = {} as CreativeScores;
    for (const [score, liste] of Object.entries(eingaenge) as [keyof CreativeScores, [string, boolean][]][]) {
      scores[score] = mittel(
        liste.map(([feld, hoeher]) => {
          const w = q.werte[feld];
          if (!gueltig(w)) return null;
          const eigen = gruppe.get(feld)!;
          const pool = eigen.length >= MIN_GRUPPE ? eigen : konto.get(feld)!;
          if (pool.length < 2) return null;
          if (pool === eigen) nutztKampagne = true;
          else nutztKonto = true;
          return perzentil(w, pool, hoeher);
        }),
      );
    }
    out.set(q.key, { scores, vergleich: nutztKampagne && !nutztKonto ? "kampagne" : "konto" });
  }
  return out;
}

async function rechne(clientId: string, tage: number): Promise<CreativeAnalyse> {
  const verbindung = await prisma.metaConnection.findUnique({ where: { clientId }, select: { timezone: true, currency: true } });
  if (!verbindung) throw new CreativeAnalyseFehler("Meta ist für diese Brand nicht verbunden.", 409);
  const heute = heuteIn(verbindung.timezone ?? undefined);
  const bis = verschieben(heute, -1);
  const von = verschieben(heute, -tage);
  const vorBis = verschieben(von, -1);
  const vorVon = verschieben(von, -tage);

  const [einheiten, vorEinheiten, tagesZeilen, profit, videos] = await Promise.all([
    creativeEinheiten(clientId, von, bis),
    creativeEinheiten(clientId, vorVon, vorBis, false),
    tageJeCreative(clientId, verschieben(heute, -HISTORIE_TAGE)),
    db2JeAnzeige(clientId, von, bis),
    prisma.creativeVideoAnalyse.findMany({ where: { clientId, status: "ok" }, select: { creativeKey: true, hookText: true, hookTyp: true, format: true } }),
  ]);
  const videoJe = new Map(videos.map((v) => [v.creativeKey, v]));

  // Lebenszyklus: erster Tag und Ausgaben seit Beginn je Creative
  const leben = new Map<string, { erster: string; spend: number }>();
  let ersterImportTag: string | null = null;
  for (const z of tagesZeilen) {
    const l = leben.get(z.k) ?? { erster: z.tag, spend: 0 };
    if (z.tag < l.erster) l.erster = z.tag;
    l.spend += z.spend;
    leben.set(z.k, l);
    if (!ersterImportTag || z.tag < ersterImportTag) ersterImportTag = z.tag;
  }
  const juengere = [...leben.values()].filter((l) => l.erster >= verschieben(heute, -180)).map((l) => l.spend);
  const medianSpend = median(juengere.length >= 5 ? juengere : [...leben.values()].map((l) => l.spend));
  const grenzen = {
    mindestSpend: MINDEST_SPEND,
    skaliertAb: Math.max(250, 3 * medianSpend),
    winnerAb: Math.max(500, 10 * medianSpend),
    medianSpend,
  };

  // Profit je Creative: nur bei ausreichender Abdeckung, DB2 je Euro gegen den Spend derselben Report-Tage
  const mitProfit = profit.tageMitReport >= Math.ceil(tage * PROFIT_ABDECKUNG);
  const profitJe = new Map<string, { db2: number; spend: number }>();
  if (mitProfit) {
    for (const c of einheiten) {
      let db2 = 0;
      let spend = 0;
      let gefunden = false;
      for (const a of c.anzeigen) {
        const p = profit.jeAnzeige.get(a.adId);
        if (p) {
          db2 += p.db2;
          spend += p.spend;
          gefunden = true;
        }
      }
      if (gefunden) profitJe.set(c.creativeKey, { db2, spend });
    }
  }

  // Scores
  const quellen: ScoreQuelle[] = einheiten
    .filter((c) => c.kennzahlen.spend >= MINDEST_SPEND)
    .map((c) => {
      const k = c.kennzahlen;
      const p = profitJe.get(c.creativeKey);
      return {
        key: c.creativeKey,
        gruppe: c.hauptKampagne.id || c.hauptKampagne.name,
        werte: {
          retention1s: k.retention1s,
          hookRate: k.hookRate,
          holdRate: k.holdRate,
          durchgesehen: k.durchgesehen,
          watchSec: k.watchSec,
          linkCtr: k.linkCtr,
          klickJeStopp: k.klickJeStopp,
          kaufJeKlick: k.kaufJeKlick,
          cpa: k.cpa,
          db2JeEuro: p ? quote(p.db2, p.spend) : null,
        },
      };
    });
  const scores = scoresRechnen(quellen, {
    hook: [["retention1s", true], ["hookRate", true]],
    watch: [["holdRate", true], ["durchgesehen", true], ["watchSec", true]],
    click: [["linkCtr", true], ["klickJeStopp", true]],
    convert: [["kaufJeKlick", true], ["cpa", false]],
    profit: [["db2JeEuro", true]],
  });
  // Wer Geld verliert, liegt nie über der Mitte: bei negativem DB2 höchstens 49, auch wenn die ganze Kampagne verliert
  for (const [key, s] of scores) {
    const p = profitJe.get(key);
    if (s.scores.profit !== null && p && p.db2 < 0) s.scores.profit = Math.min(49, s.scores.profit);
  }

  const ermuedung = ermuedungJe(tagesZeilen, bis, leben);

  const vorJe = new Map(vorEinheiten.map((c) => [c.creativeKey, c.kennzahlen]));
  const leer: CreativeScores = { hook: null, watch: null, click: null, convert: null, profit: null };

  const zeilen: CreativeZeile[] = einheiten.map((c) => {
    const k = c.kennzahlen;
    const l = leben.get(c.creativeKey);
    const ersterTag = l?.erster ?? c.ersterTag;
    const tageSeitLaunch = ersterTag ? tageZwischen(ersterTag, heute) : null;
    const spendGesamt = Math.max(l?.spend ?? 0, k.spend);
    const s = scores.get(c.creativeKey);
    const v = vorJe.get(c.creativeKey);
    return {
      creativeKey: c.creativeKey,
      format: c.mediaType,
      titel: titelVon(c),
      text: c.primaryText,
      vorschauBild: c.vorschauBild,
      videoUrl: c.videoUrl,
      linkUrl: c.linkUrl,
      anzeigen: c.anzeigen.map(({ adId, name, kampagne, spend }) => ({ adId, name, kampagne, spend })),
      kampagnen: c.kampagnen,
      hauptKampagne: c.hauptKampagne.name,
      vergleich: s?.vergleich ?? "konto",
      aktiv: c.aktiv,
      ersterTag,
      letzterTag: c.letzterTag,
      tageSeitLaunch,
      stufe: stufeFuer(tageSeitLaunch, spendGesamt, grenzen),
      spendGesamt,
      spend: k.spend,
      spendAnteil: c.spendAnteil,
      kaeufe: k.purchases,
      umsatz: k.purchaseValue,
      cpa: k.cpa,
      roas: k.roas,
      linkCtr: k.linkCtr,
      cpm: k.cpm,
      kaufJeKlick: k.kaufJeKlick,
      hookRate: k.hookRate,
      holdRate: k.holdRate,
      retention1s: k.retention1s,
      watchSec: k.watchSec,
      durchgesehen: k.durchgesehen,
      klickJeStopp: k.klickJeStopp,
      kurve: k.kurve,
      db2: profitJe.get(c.creativeKey)?.db2 ?? null,
      vorperiode: v ? { spend: v.spend, cpa: v.cpa, roas: v.roas } : null,
      scores: s?.scores ?? leer,
      bewertbar: !!s,
      // Nur aktive Creatives: ein pausiertes ermüdet nicht mehr
      ermuedung: c.aktiv ? (ermuedung.get(c.creativeKey) ?? null) : null,
      video: (() => {
        const v = videoJe.get(c.creativeKey);
        return v ? { hookText: v.hookText, hookTyp: v.hookTyp, format: v.format } : null;
      })(),
    };
  });

  // Hit Rate je Woche (Wochen nach Start des Creatives), ohne Wochen vor dem Importstart
  const dieseWoche = montag(heute);
  const aussagekraeftigAb = ersterImportTag ? verschieben(ersterImportTag, 7) : heute;
  const startJeWoche = new Map<string, { gestartet: number; winner: number }>();
  for (const l of leben.values()) {
    const w = montag(l.erster);
    const x = startJeWoche.get(w) ?? { gestartet: 0, winner: 0 };
    x.gestartet++;
    if (l.spend >= grenzen.winnerAb) x.winner++;
    startJeWoche.set(w, x);
  }
  const hitRate: HitRateWoche[] = [];
  for (let i = WOCHEN; i >= 1; i--) {
    const woche = verschieben(dieseWoche, -7 * i);
    if (woche < aussagekraeftigAb) continue;
    const ende = verschieben(woche, 6);
    const x = startJeWoche.get(woche) ?? { gestartet: 0, winner: 0 };
    hitRate.push({ woche, gestartet: x.gestartet, winner: x.winner, hitRate: x.gestartet ? x.winner / x.gestartet : null, offen: ende > verschieben(heute, -28) });
  }
  const reif = hitRate.filter((w) => !w.offen);
  const reifGestartet = reif.reduce((a, w) => a + w.gestartet, 0);

  // Leaderboard: Tageszeilen einmal in 7-Tage-Fenster (0 = letzte sieben Tage bis gestern) einsortieren
  const fenster = Array.from({ length: WOCHEN }, () => new Map<string, { spend: number; kaeufe: number }>());
  for (const z of tagesZeilen) {
    const alter = tageZwischen(z.tag, bis);
    if (alter < 0) continue;
    const idx = Math.floor(alter / 7);
    if (idx >= WOCHEN) continue;
    const x = fenster[idx].get(z.k) ?? { spend: 0, kaeufe: 0 };
    x.spend += z.spend;
    x.kaeufe += z.kaeufe;
    fenster[idx].set(z.k, x);
  }
  const top = fenster.map((f) => [...f.entries()].sort((a, b) => b[1].spend - a[1].spend).slice(0, 10).map(([k]) => k));
  const infoJe = new Map(einheiten.map((c) => [c.creativeKey, c]));
  const leaderboard: LeaderboardZeile[] = top[0].map((k, i) => {
    const s7 = fenster[0].get(k) ?? { spend: 0, kaeufe: 0 };
    const vor = fenster[1].get(k)?.spend ?? 0;
    const ratio = vor > 0 ? s7.spend / vor : null;
    const c = infoJe.get(k);
    const rv = top[1].indexOf(k);
    return {
      rang: i + 1,
      rangVorwoche: rv >= 0 ? rv + 1 : null,
      creativeKey: k,
      titel: c ? titelVon(c) : k,
      vorschauBild: c?.vorschauBild ?? null,
      spend7: s7.spend,
      spendVorwoche: vor,
      wochenImBoard: top.filter((t) => t.includes(k)).length,
      trend: ratio === null ? "neu" : ratio > 1.2 ? "steigt" : ratio < 0.8 ? "faellt" : "stabil",
      cpa7: quote(s7.spend, s7.kaeufe),
    };
  });

  // Summen und Kontoschnitte (Summe durch Summe)
  const konto = einheiten.reduce((acc, c) => summenZusammen(acc, c.summe), leereSumme());
  const kk = kennzahlen(konto);
  // Klick je 3-Sekunden-View nur über Video-Creatives, sonst zählen die Link-Klicks der Bilder im Zähler mit
  const kkVideo = kennzahlen(einheiten.filter((c) => c.kennzahlen.istVideo).reduce((acc, c) => summenZusammen(acc, c.summe), leereSumme()));
  const vorSpend = vorEinheiten.reduce((a, c) => a + c.kennzahlen.spend, 0);
  const vorKaeufe = vorEinheiten.reduce((a, c) => a + c.kennzahlen.purchases, 0);
  const traeger = zeilen.filter((z) => z.stufe === "winner" || z.stufe === "skaliert");
  const teuer = zeilen.filter((z) => z.spend >= MINDEST_SPEND && (z.kaeufe === 0 || (kk.cpa !== null && z.cpa !== null && z.cpa > kk.cpa)));
  const mitDb2 = [...profitJe.values()];

  return {
    zeitraum: { tage, von, bis, vorVon, vorBis },
    waehrung: verbindung.currency ?? "EUR",
    quelle: "datenbank",
    mitProfit,
    tageMitReport: profit.tageMitReport,
    grenzen,
    summe: {
      creatives: zeilen.length,
      spend: kk.spend,
      spendVorperiode: vorSpend,
      kaeufe: kk.purchases,
      cpa: kk.cpa,
      cpaVorperiode: quote(vorSpend, vorKaeufe),
      roas: kk.roas,
      neu: zeilen.filter((z) => z.ersterTag !== null && z.ersterTag >= von).length,
      winner: zeilen.filter((z) => z.stufe === "winner").length,
      anteilTraeger: kk.spend > 0 ? traeger.reduce((a, z) => a + z.spend, 0) / kk.spend : null,
      traeger: traeger.length,
      hitRate: reifGestartet ? reif.reduce((a, w) => a + w.winner, 0) / reifGestartet : null,
      teuerSpend: teuer.reduce((a, z) => a + z.spend, 0),
      teuerAnzahl: teuer.length,
      ermuedet: zeilen.filter((z) => z.ermuedung).length,
    },
    schnitt: {
      cpa: kk.cpa,
      roas: kk.roas,
      linkCtr: kk.linkCtr,
      kaufJeKlick: kk.kaufJeKlick,
      hookRate: kk.hookRate,
      holdRate: kk.holdRate,
      retention1s: kk.retention1s,
      watchSec: kk.watchSec,
      durchgesehen: kk.durchgesehen,
      klickJeStopp: kkVideo.klickJeStopp,
      db2JeEuro: mitDb2.length ? quote(mitDb2.reduce((a, p) => a + p.db2, 0), mitDb2.reduce((a, p) => a + p.spend, 0)) : null,
      kurve: kk.kurve,
    },
    zeilen,
    leaderboard,
    hitRate,
    gelesenAm: new Date().toISOString(),
  };
}

export function istCreativeZeitraum(t: number): boolean {
  return (CREATIVE_ZEITRAEUME as readonly number[]).includes(t);
}

/** Eine Stunde je Brand und Zeitraum zwischengespeichert (der Import läuft täglich). */
export function creativeAnalyse(clientId: string, tage: number, ohneCache = false): Promise<CreativeAnalyse> {
  if (!istCreativeZeitraum(tage)) return Promise.reject(new CreativeAnalyseFehler(`Zeitraum muss ${CREATIVE_ZEITRAEUME.join(", ")} Tage sein.`));
  if (ohneCache) return rechne(clientId, tage);
  return unstable_cache(() => rechne(clientId, tage), ["creative-analyse-v3", clientId, String(tage)], {
    revalidate: 3600,
    tags: [`creatives-${clientId}`],
  })().catch((e: unknown) => {
    // Außerhalb von Next (Skripte, Tests) gibt es keinen Zwischenspeicher: dann direkt rechnen
    if (e instanceof Error && /incrementalCache missing/.test(e.message)) return rechne(clientId, tage);
    throw e;
  });
}
