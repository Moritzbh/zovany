/**
 * CREATIVE-METRIKEN
 *
 * Eine Stelle für die Definitionen, die überall gleich gerechnet werden müssen (Tagesreport, Profitabilität,
 * Creative-Einheiten, Angle-Analyse). Maßstab ist die Marktdefinition, wie sie Motion und Meta-Praktiker nutzen:
 *   Hook Rate            3-Sekunden-Views ÷ Impressionen
 *   Hold Rate            ThruPlays ÷ 3-Sekunden-Views (bis 30.09.2026 rechnete Zovany ÷ Impressionen)
 *   Retention nach 1 s   Wert der Wiedergabekurve bei Sekunde 1 (Prozent der Wiedergaben)
 *   Watch Time           Summe Wiedergabezeit ÷ Wiedergaben
 *   Durchgesehen         100-%-Views ÷ 3-Sekunden-Views
 *   Klick je Stopp       Link-Klicks ÷ 3-Sekunden-Views (Motion: Thumbstop CTR)
 *
 * Kontoschnitte: Quoten immer Summe durch Summe über alle Creatives (summenZusammen, dann kennzahlen), nie als Mittel
 * von Quoten. Video-Kennzahlen nur über Video-Creatives, weil Bilder dort null statt 0 haben. gewichteterSchnitt bleibt
 * für Werte ohne Zähler und Nenner (z. B. Scores) und lässt nur fehlende Werte weg, eine echte 0 zählt mit.
 */

export function quote(zaehler: number | null | undefined, nenner: number | null | undefined): number | null {
  const z = Number(zaehler) || 0;
  const n = Number(nenner) || 0;
  return n > 0 ? z / n : null;
}

export const hookRate = (video3s: number, impressions: number) => quote(video3s, impressions);
export const holdRate = (thruPlays: number, video3s: number) => quote(thruPlays, video3s);

/** Richtwerte für Ampeln (Quelle: Motion-Doku und -Blog; Hold neu auf die Marktdefinition) */
export const RICHTWERTE = {
  hookRate: 0.3,
  holdRate: 0.25,
  linkCtr: 0.015,
  retention1s: 0.9,
} as const;

/** Summierbare Tageswerte einer Anzeige (entspricht den Spalten von MetaAdInsightDay). */
export interface TagesSumme {
  spend: number;
  impressions: number;
  clicks: number;
  linkClicks: number;
  outboundClicks: number;
  landingPageViews: number;
  viewContent: number;
  addToCart: number;
  initiateCheckout: number;
  purchases: number;
  purchaseValue: number;
  purchasesView: number;
  video3s: number;
  thruPlays: number;
  videoP25: number;
  videoP50: number;
  videoP75: number;
  videoP95: number;
  videoP100: number;
  videoPlays: number;
  video30s: number;
  videoWatchSec: number;
  /** Impressionen nur der Tage mit Video-Signal, Nenner für Hook Rate */
  videoImpressions: number;
  /** Kurve × Wiedergaben aufsummiert, je Index geteilt durch kurveGewicht[i] ergibt die gewichtete Kurve */
  kurveSumme: number[];
  /** Wiedergaben je Index: kurze Kurven zählen nur dort, wo sie Werte haben (sonst fällt das Ende künstlich ab) */
  kurveGewicht: number[];
}

export function leereSumme(): TagesSumme {
  return {
    spend: 0, impressions: 0, clicks: 0, linkClicks: 0, outboundClicks: 0, landingPageViews: 0, viewContent: 0,
    addToCart: 0, initiateCheckout: 0, purchases: 0, purchaseValue: 0, purchasesView: 0, video3s: 0, thruPlays: 0,
    videoP25: 0, videoP50: 0, videoP75: 0, videoP95: 0, videoP100: 0, videoPlays: 0, video30s: 0, videoWatchSec: 0,
    videoImpressions: 0, kurveSumme: [], kurveGewicht: [],
  };
}

type TagesZeile = Partial<Record<Exclude<keyof TagesSumme, "kurveSumme" | "kurveGewicht" | "videoImpressions">, number>> & {
  videoCurve?: unknown;
};

const SUMMIERBAR = [
  "spend", "impressions", "clicks", "linkClicks", "outboundClicks", "landingPageViews", "viewContent", "addToCart",
  "initiateCheckout", "purchases", "purchaseValue", "purchasesView", "video3s", "thruPlays", "videoP25", "videoP50",
  "videoP75", "videoP95", "videoP100", "videoPlays", "video30s", "videoWatchSec",
] as const;

/** Eine Tageszeile in die Summe aufnehmen. */
export function addiere(s: TagesSumme, z: TagesZeile): TagesSumme {
  for (const k of SUMMIERBAR) s[k] += Number(z[k]) || 0;
  if ((Number(z.video3s) || 0) > 0 || (Number(z.thruPlays) || 0) > 0) s.videoImpressions += Number(z.impressions) || 0;
  kurveAufnehmen(s, z.videoCurve, Number(z.videoPlays) || 0);
  return s;
}

/** Eine Wiedergabekurve (Prozent je Sekunde) mit ihren Wiedergaben gewichtet aufnehmen. */
export function kurveAufnehmen(s: TagesSumme, roh: unknown, plays: number): void {
  if (!Array.isArray(roh) || plays <= 0) return;
  (roh as unknown[]).forEach((v, i) => {
    s.kurveSumme[i] = (s.kurveSumme[i] ?? 0) + (Number(v) || 0) * plays;
    s.kurveGewicht[i] = (s.kurveGewicht[i] ?? 0) + plays;
  });
}

/** Zwei Summen zusammenlegen (Anzeigen zu Creative, Creatives zu Konto). */
export function summenZusammen(ziel: TagesSumme, q: TagesSumme): TagesSumme {
  for (const k of SUMMIERBAR) ziel[k] += q[k];
  ziel.videoImpressions += q.videoImpressions;
  q.kurveSumme.forEach((v, i) => {
    ziel.kurveSumme[i] = (ziel.kurveSumme[i] ?? 0) + v;
    ziel.kurveGewicht[i] = (ziel.kurveGewicht[i] ?? 0) + (q.kurveGewicht[i] ?? 0);
  });
  return ziel;
}

export interface Kennzahlen {
  spend: number;
  impressions: number;
  purchases: number;
  purchaseValue: number;
  cpm: number | null;
  linkCtr: number | null;
  cpc: number | null;
  cpa: number | null;
  roas: number | null;
  aov: number | null;
  lpvJeKlick: number | null;
  warenkorbJeKlick: number | null;
  kaufJeKlick: number | null;
  kaufJeWarenkorb: number | null;
  hookRate: number | null;
  holdRate: number | null;
  retention1s: number | null;
  watchSec: number | null;
  durchgesehen: number | null;
  klickJeStopp: number | null;
  /** Wiedergabekurve in Prozent (gewichtet), null ohne Video */
  kurve: number[] | null;
  istVideo: boolean;
}

export function kennzahlen(s: TagesSumme): Kennzahlen {
  const kurve = s.kurveSumme.length && (s.kurveGewicht[0] ?? 0) > 0 ? s.kurveSumme.map((v, i) => (s.kurveGewicht[i] ? v / s.kurveGewicht[i] : 0)) : null;
  const istVideo = s.video3s > 0 || s.videoPlays > 0;
  return {
    spend: s.spend,
    impressions: s.impressions,
    purchases: s.purchases,
    purchaseValue: s.purchaseValue,
    cpm: s.impressions > 0 ? (s.spend / s.impressions) * 1000 : null,
    linkCtr: quote(s.linkClicks, s.impressions),
    cpc: quote(s.spend, s.linkClicks),
    cpa: quote(s.spend, s.purchases),
    roas: quote(s.purchaseValue, s.spend),
    aov: quote(s.purchaseValue, s.purchases),
    lpvJeKlick: quote(s.landingPageViews, s.linkClicks),
    warenkorbJeKlick: quote(s.addToCart, s.linkClicks),
    kaufJeKlick: quote(s.purchases, s.linkClicks),
    kaufJeWarenkorb: quote(s.purchases, s.addToCart),
    hookRate: istVideo ? hookRate(s.video3s, s.videoImpressions || s.impressions) : null,
    holdRate: istVideo ? holdRate(s.thruPlays, s.video3s) : null,
    retention1s: kurve && kurve.length > 1 ? kurve[1] / 100 : null,
    watchSec: quote(s.videoWatchSec, s.videoPlays),
    durchgesehen: istVideo ? quote(s.videoP100, s.video3s) : null,
    klickJeStopp: istVideo ? quote(s.linkClicks, s.video3s) : null,
    kurve,
    istVideo,
  };
}

/**
 * Durchschnitt einer Kennzahl über mehrere Einheiten, nach Spend gewichtet. Nur fehlende Werte (null, NaN) fallen
 * heraus, eine echte 0 zählt mit. Für Quoten lieber summenZusammen und kennzahlen nehmen. `spend`: einfacher Mittelwert.
 */
export function gewichteterSchnitt<T extends { spend: number }>(einheiten: T[], wert: (e: T) => number | null | undefined, feld?: string): number | null {
  if (feld === "spend") {
    return einheiten.length ? einheiten.reduce((a, e) => a + e.spend, 0) / einheiten.length : null;
  }
  let summe = 0;
  let gewicht = 0;
  for (const e of einheiten) {
    const v = wert(e);
    if (v === null || v === undefined || !Number.isFinite(v) || e.spend <= 0) continue;
    summe += v * e.spend;
    gewicht += e.spend;
  }
  return gewicht > 0 ? summe / gewicht : null;
}
