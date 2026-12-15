/**
 * META-DATEN AUS DER DATENBANK
 *
 * Der Meta-Import (meta-import-service.ts) legt jede Anzeige und ihre Tageszahlen in MetaAd und MetaAdInsightDay ab.
 * Ansichten lesen von hier statt live aus Meta: schneller, keine Limits, und dieselbe Zahl sieht überall gleich aus.
 * Live gelesen wird nur noch, wenn der Import den Zeitraum nicht abdeckt (Konto neu verbunden, Import läuft noch).
 *
 * Außerdem die Creative-Einheiten: Anzeigen mit demselben creativeKey (gleiches Medium) zusammengefasst.
 */

import { prisma } from "@/lib/prisma";
import { addiere, kennzahlen, kurveAufnehmen, leereSumme, summenZusammen, type Kennzahlen, type TagesSumme } from "@/lib/creative-metriken";
import { sichereMedienUrl, sichereUrl } from "@/lib/sichere-url";

const tag = (d: string) => new Date(`${d}T00:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Deckt der Import den Zeitraum ab? Verlangt einen abgeschlossenen Voll-Import, der mindestens bis `von` zurückreicht,
 * und Tageszahlen bis `bis` (der tägliche Lauf ist durch). Sonst lieber live lesen als Lücken zeigen.
 */
export async function importDecktAb(clientId: string, von: string, bis: string): Promise<boolean> {
  const [voll, letzter] = await Promise.all([
    prisma.metaImportRun.findFirst({
      where: { clientId, status: "done", scope: { in: ["initial", "manual", "metriken"] }, von: { lte: tag(von) } },
      select: { id: true },
    }),
    prisma.metaAdInsightDay.findFirst({ where: { clientId }, orderBy: { date: "desc" }, select: { date: true } }),
  ]);
  return Boolean(voll && letzter && iso(letzter.date) >= bis);
}

export interface AnzeigenSumme {
  adId: string;
  name: string;
  kampagne: string;
  kampagneId: string;
  anzeigengruppe: string;
  creativeKey: string | null;
  summe: TagesSumme;
}

const SUMMEN_SPALTEN = {
  spend: true, impressions: true, clicks: true, linkClicks: true, outboundClicks: true, landingPageViews: true,
  viewContent: true, addToCart: true, initiateCheckout: true, purchases: true, purchaseValue: true, purchasesView: true,
  video3s: true, thruPlays: true, videoP25: true, videoP50: true, videoP75: true, videoP95: true, videoP100: true,
  videoPlays: true, video30s: true, videoWatchSec: true,
} as const;

/**
 * Tageszahlen je Anzeige über einen Zeitraum summiert, nur Anzeigen mit Auslieferung.
 * `mitKurve` liest zusätzlich die Wiedergabekurven (eine Zeile je Tag und Video-Anzeige).
 */
export async function anzeigenSummen(clientId: string, von: string, bis: string, mitKurve = false): Promise<AnzeigenSumme[]> {
  const where = { clientId, date: { gte: tag(von), lte: tag(bis) } };
  const [gruppen, ads, kurven] = await Promise.all([
    prisma.metaAdInsightDay.groupBy({ by: ["adId"], where, _sum: SUMMEN_SPALTEN }),
    prisma.metaAd.findMany({ where: { clientId }, select: { adId: true, name: true, campaignId: true, campaignName: true, adsetName: true, creativeKey: true } }),
    mitKurve
      ? prisma.metaAdInsightDay.findMany({ where: { ...where, videoPlays: { gt: 0 } }, select: { adId: true, videoPlays: true, videoCurve: true } })
      : Promise.resolve([]),
  ]);
  const adInfo = new Map(ads.map((a) => [a.adId, a]));
  const kurvenJeAnzeige = new Map<string, { videoPlays: number; videoCurve: unknown }[]>();
  for (const k of kurven) {
    const liste = kurvenJeAnzeige.get(k.adId);
    if (liste) liste.push(k);
    else kurvenJeAnzeige.set(k.adId, [k]);
  }

  const out: AnzeigenSumme[] = [];
  for (const g of gruppen) {
    const s = g._sum;
    if (!(Number(s.spend) > 0) && !(Number(s.impressions) > 0)) continue;
    const summe = leereSumme();
    // Summen als eine Zeile aufnehmen; videoImpressions nur, wenn Video-Signal da ist (wie je Tag)
    addiere(summe, Object.fromEntries(Object.keys(SUMMEN_SPALTEN).map((k) => [k, Number(s[k as keyof typeof s]) || 0])));
    // Kurven tageweise gewichten (addiere hat videoPlays schon summiert, deshalb nur die Kurve nachtragen)
    for (const k of kurvenJeAnzeige.get(g.adId) ?? []) kurveAufnehmen(summe, k.videoCurve, k.videoPlays);
    const a = adInfo.get(g.adId);
    out.push({
      adId: g.adId,
      name: a?.name ?? g.adId,
      kampagne: a?.campaignName ?? "",
      kampagneId: a?.campaignId ?? "",
      anzeigengruppe: a?.adsetName ?? "",
      creativeKey: a?.creativeKey ?? null,
      summe,
    });
  }
  return out;
}

/** Summe der Ausgaben im Zeitraum (ganzes Konto). */
export async function ausgabenSumme(clientId: string, von: string, bis: string): Promise<number> {
  const r = await prisma.metaAdInsightDay.aggregate({ where: { clientId, date: { gte: tag(von), lte: tag(bis) } }, _sum: { spend: true } });
  return Number(r._sum.spend) || 0;
}

// ── Creative-Einheiten ───────────────────────────────────────────────────────

export interface CreativeEinheit {
  creativeKey: string;
  /** Anzeigen dieses Creatives mit Auslieferung im Zeitraum */
  anzeigen: { adId: string; name: string; kampagne: string; kampagneId: string; spend: number }[];
  kampagnen: string[];
  /** Kampagne (ID und Name) mit den meisten Ausgaben dieses Creatives, summiert über seine Anzeigen */
  hauptKampagne: { id: string; name: string };
  mediaType: string | null;
  vorschauBild: string | null;
  videoUrl: string | null;
  headline: string | null;
  primaryText: string | null;
  linkUrl: string | null;
  /** Erster Tag mit Ausgaben über alle importierten Tage (Launch), letzter Tag mit Ausgaben */
  ersterTag: string | null;
  letzterTag: string | null;
  aktiv: boolean;
  /** Anteil an den Ausgaben aller Creatives im Zeitraum */
  spendAnteil: number;
  kennzahlen: Kennzahlen;
  /** Rohsummen, damit Kontoschnitte Summe durch Summe gerechnet werden können */
  summe: TagesSumme;
}

/**
 * Anzeigen zu Creatives zusammengefasst. Anzeigen ohne Schlüssel (Import vor dem 30.09.2026, noch nicht nachgetragen)
 * bleiben einzeln unter `a:<adId>`.
 */
export async function creativeEinheiten(clientId: string, von: string, bis: string, mitKurve = true): Promise<CreativeEinheit[]> {
  const summen = await anzeigenSummen(clientId, von, bis, mitKurve);
  const schluessel = (s: AnzeigenSumme) => s.creativeKey ?? `a:${s.adId}`;
  const jeKey = new Map<string, AnzeigenSumme[]>();
  for (const s of summen) {
    const liste = jeKey.get(schluessel(s));
    if (liste) liste.push(s);
    else jeKey.set(schluessel(s), [s]);
  }

  const adIds = summen.map((s) => s.adId);
  const [ads, launch] = await Promise.all([
    prisma.metaAd.findMany({
      where: { clientId, adId: { in: adIds } },
      select: {
        adId: true, mediaType: true, imageUrl: true, thumbnailUrl: true, videoUrl: true, headline: true, primaryText: true,
        linkUrl: true, effectiveStatus: true, createdTime: true,
      },
    }),
    prisma.metaAdInsightDay.groupBy({ by: ["adId"], where: { clientId, adId: { in: adIds }, spend: { gt: 0 } }, _min: { date: true }, _max: { date: true } }),
  ]);
  const adInfo = new Map(ads.map((a) => [a.adId, a]));
  const launchJe = new Map(launch.map((l) => [l.adId, l]));
  const gesamt = summen.reduce((a, s) => a + s.summe.spend, 0);

  const out: CreativeEinheit[] = [];
  for (const [creativeKey, liste] of jeKey) {
    const summe = leereSumme();
    const jeKampagne = new Map<string, { name: string; spend: number }>();
    for (const s of liste) {
      summenZusammen(summe, s.summe);
      const k = jeKampagne.get(s.kampagneId) ?? { name: s.kampagne, spend: 0 };
      k.spend += s.summe.spend;
      jeKampagne.set(s.kampagneId, k);
    }
    const [hauptId, haupt] = [...jeKampagne.entries()].sort((a, b) => b[1].spend - a[1].spend)[0] ?? ["", { name: "" }];
    // Stellvertreter: die Anzeige mit den meisten Ausgaben liefert Bild und Texte
    const sortiert = [...liste].sort((a, b) => b.summe.spend - a.summe.spend);
    const vertreter = adInfo.get(sortiert[0].adId);
    const tage = liste.map((s) => launchJe.get(s.adId)).filter(Boolean);
    const erster = tage.map((t) => t!._min.date).filter((d): d is Date => d !== null).sort((a, b) => +a - +b)[0];
    const letzter = tage.map((t) => t!._max.date).filter((d): d is Date => d !== null).sort((a, b) => +b - +a)[0];
    out.push({
      creativeKey,
      anzeigen: sortiert.map((s) => ({ adId: s.adId, name: s.name, kampagne: s.kampagne, kampagneId: s.kampagneId, spend: s.summe.spend })),
      kampagnen: [...new Set(liste.map((s) => s.kampagne).filter(Boolean))],
      hauptKampagne: { id: hauptId, name: haupt.name },
      mediaType: vertreter?.mediaType ?? null,
      vorschauBild: sichereMedienUrl(vertreter?.imageUrl ?? vertreter?.thumbnailUrl),
      videoUrl: sichereMedienUrl(vertreter?.videoUrl),
      headline: vertreter?.headline ?? null,
      primaryText: vertreter?.primaryText ?? null,
      linkUrl: sichereUrl(vertreter?.linkUrl),
      ersterTag: erster ? iso(erster) : null,
      letzterTag: letzter ? iso(letzter) : null,
      aktiv: liste.some((s) => adInfo.get(s.adId)?.effectiveStatus === "ACTIVE"),
      spendAnteil: gesamt > 0 ? summe.spend / gesamt : 0,
      kennzahlen: kennzahlen(summe),
      summe,
    });
  }
  return out.sort((a, b) => b.kennzahlen.spend - a.kennzahlen.spend);
}
