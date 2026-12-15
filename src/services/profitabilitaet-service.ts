/**
 * PROFITABILITÄT · Rechenkern.
 *
 * Addiert gespeicherte Tagesreports über einen Zeitraum. Keine eigene Datenquelle, keine Neuberechnung:
 * was hier steht, steht so auch im jeweiligen Tagesreport. Deshalb reproduzierbar, für jeden Kunden gleich.
 * Lücken (vergangene Tage ohne Report) können auf Wunsch nachgezogen werden, das läuft über denselben Rechenkern
 * wie der Cron und speichert den Tag dauerhaft.
 */
import { prisma } from "@/lib/prisma";
import type { Tagesreport, TagesreportAd } from "@/types/tagesreport";
import { ampelGewinn } from "@/types/tagesreport";
import type {
  Profitabilitaet,
  ProfitAbgleich,
  ProfitBestellung,
  ProfitDiagnose,
  ProfitEbene,
  ProfitKampagnenWoche,
  ProfitZelle,
  ProfitFunnel,
  ProfitKanal,
  ProfitSumme,
  ProfitTag,
  ProfitWoche,
  ProfitZahlen,
} from "@/types/profitabilitaet";
import {
  DEFAULT_SETTINGS,
  REPORT_TYPE,
  buildTagesreport,
  heuteBerlin,
  istGueltigerTag,
  saveTagesreport,
  tagVerschieben,
} from "@/services/tagesreport-service";

const MAX_TAGE = 366;
const MAX_NACHZIEHEN = 10;

const div = (a: number, b: number): number | null => (b > 0 ? a / b : null);
const n = (x: unknown): number => {
  const v = typeof x === "number" ? x : parseFloat(String(x ?? 0));
  return Number.isFinite(v) ? v : 0;
};

function tagAlsDate(tag: string): Date {
  return new Date(`${tag}T00:00:00.000Z`);
}

function dateAlsTag(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** ISO-Kalenderwoche eines Tages, Montag bis Sonntag. */
export function isoWoche(tag: string): { kw: string; montag: string; sonntag: string } {
  const d = tagAlsDate(tag);
  const wt = (d.getUTCDay() + 6) % 7; // Montag 0
  const montag = tagVerschieben(tag, -wt);
  const sonntag = tagVerschieben(montag, 6);
  const donnerstag = new Date(d);
  donnerstag.setUTCDate(d.getUTCDate() - wt + 3);
  const jahr = donnerstag.getUTCFullYear();
  const erster = new Date(Date.UTC(jahr, 0, 4));
  const ersterWt = (erster.getUTCDay() + 6) % 7;
  const woche = 1 + Math.round(((donnerstag.getTime() - erster.getTime()) / 86400000 - 3 + ersterWt) / 7);
  return { kw: `${jahr}-W${String(woche).padStart(2, "0")}`, montag, sonntag };
}

const NULL_ZAHLEN: ProfitZahlen = {
  spend: 0, metaPurchases: 0, nMeta: 0, nMetaNurMeta: 0, metaBestellwert: 0, metaErstattetBetrag: 0, metaUmsatz: 0, metaNetto: 0,
  metaCogs: 0, metaBetriebskosten: 0, metaDb1: 0, db2Meta: 0,
  shopOrdersEcht: 0, shopUmsatzEcht: 0, shopDb1: 0, shopSpendAlle: 0, shopDb2: 0, ohneEk: 0,
  impressions: 0, linkClicks: 0, lpv: 0, atc: 0, ic: 0,
  sitzungen: 0, sitzungenWarenkorb: 0, sitzungenCheckout: 0, sitzungenKauf: 0, tageMitSitzungen: 0,
  amazonUmsatz: 0, tageMitAmazon: 0,
};

function abgeleitet(z: ProfitZahlen) {
  const db2Marge = z.metaNetto > 0 ? div(z.db2Meta, z.metaNetto) : null;
  return {
    cpa: z.spend > 0 ? div(z.spend, z.nMeta) : null,
    aovMeta: div(z.metaBestellwert, z.nMeta),
    roasEcht: div(z.metaUmsatz, z.spend),
    db2Marge,
    ampel: ampelGewinn(db2Marge, z.nMeta, z.spend),
  };
}

/** Eine Zeile aus einem gespeicherten Tagesreport. Ältere Reports ohne Erstattungsfelder: gleiche Fallbacks wie der Verlauf. */
function zeileAusReport(r: Tagesreport): ProfitTag {
  const mwst = r.settings?.mwst ?? DEFAULT_SETTINGS.mwst;
  const z: ProfitZahlen = {
    spend: n(r.spend),
    metaPurchases: n(r.metaPurchases),
    nMeta: n(r.nMeta),
    nMetaNurMeta: n(r.nMetaNurMeta),
    metaBestellwert: n(r.metaBestellwert ?? r.metaUmsatz),
    metaErstattetBetrag: n(r.metaErstattetBetrag),
    metaUmsatz: n(r.metaUmsatz),
    metaNetto: n(r.metaNetto ?? r.metaUmsatz / (1 + mwst)),
    metaCogs: n(r.metaCogs),
    metaBetriebskosten: n(r.metaBetriebskosten),
    metaDb1: n(r.metaDb1),
    db2Meta: n(r.db2Meta),
    shopOrdersEcht: n(r.shopOrdersEcht),
    shopUmsatzEcht: n(r.shopUmsatzEcht),
    shopDb1: n(r.shopDb1),
    shopSpendAlle: n(r.shopSpendAlle),
    shopDb2: n(r.shopDb2),
    ohneEk: (r.ohneEk ?? []).length,
    impressions: n(r.impressions),
    linkClicks: n(r.linkClicks),
    lpv: n(r.lpv),
    atc: n(r.atc),
    ic: n(r.ic),
    sitzungen: n(r.shopify?.sitzungen?.sitzungen),
    sitzungenWarenkorb: n(r.shopify?.sitzungen?.mitWarenkorb),
    sitzungenCheckout: n(r.shopify?.sitzungen?.mitCheckout),
    sitzungenKauf: n(r.shopify?.sitzungen?.mitKauf),
    tageMitSitzungen: r.shopify?.sitzungen ? 1 : 0,
    amazonUmsatz: n(r.amazon?.umsatz),
    tageMitAmazon: r.amazon ? 1 : 0,
  };
  return { tag: r.tag, gezogen: r.gezogen ?? null, intraday: !!r.intraday, fehlt: false, stopLoss: !!r.stopLoss, ...z, ...abgeleitet(z) };
}

function leereZeile(tag: string): ProfitTag {
  return { tag, gezogen: null, intraday: false, fehlt: true, stopLoss: false, ...NULL_ZAHLEN, ...abgeleitet(NULL_ZAHLEN) };
}

function summe(zeilen: ProfitTag[], von: string, bis: string): ProfitSumme {
  const mit = zeilen.filter((z) => !z.fehlt);
  const z: ProfitZahlen = { ...NULL_ZAHLEN };
  for (const t of mit) for (const k of Object.keys(NULL_ZAHLEN) as (keyof ProfitZahlen)[]) z[k] += t[k];
  return {
    von,
    bis,
    tage: zeilen.length,
    tageMitReport: mit.length,
    tageFehlend: zeilen.length - mit.length,
    tageIntraday: mit.filter((t) => t.intraday).length,
    ...z,
    ...abgeleitet(z),
  };
}

// ── Kampagnenbaum (seit 16.09.2026) ─────────────────────────────────────────────
// Vorgabe: Reports nie nur blended. Je Kampagne, Anzeigengruppe und Anzeige, damit man sieht, welche Kampagne
// trägt und welcher Test das Ergebnis runterzieht. Addiert die Anzeigen der gespeicherten Tagesreports.

interface EbeneSumme {
  spend: number;
  conversions: number;
  bestellwert: number;
  erstattetBetrag: number;
  netto: number;
  db1: number;
  tage: Set<string>;
  /** Creative-Diagnose, reine Zusatzsummen: sie gehen in keine Geldzahl und in keine Invariante ein */
  impressions: number;
  linkClicks: number;
  lpv: number;
  viewContent: number;
  atc: number;
  ic: number;
  video3s: number;
  thruplays: number;
  /** Impressionen nur der Tage, an denen die Anzeige als Video lief (Nenner für Hook und Hold) */
  videoImpressions: number;
}

const leereEbene = (): EbeneSumme => ({
  spend: 0, conversions: 0, bestellwert: 0, erstattetBetrag: 0, netto: 0, db1: 0, tage: new Set(),
  impressions: 0, linkClicks: 0, lpv: 0, viewContent: 0, atc: 0, ic: 0, video3s: 0, thruplays: 0, videoImpressions: 0,
});

/** Gezählte Conversions der Anzeige (Feld aus adGewinn im gespeicherten Report), bei älteren Reports Venons Zuordnung */
const conversionsDerAnzeige = (a: TagesreportAd): number => n((a as TagesreportAd & { conversions?: number }).conversions ?? a.venonBestellungen);

function aufaddieren(s: EbeneSumme, a: TagesreportAd, tag: string) {
  s.spend += n(a.spend);
  s.conversions += conversionsDerAnzeige(a);
  s.bestellwert += n(a.bestellwert);
  s.erstattetBetrag += n(a.erstattetBetrag);
  s.netto += n(a.netto);
  s.db1 += n(a.db1);
  if (n(a.spend) > 0) s.tage.add(tag);
  s.impressions += n(a.impressions);
  s.linkClicks += n(a.linkClicks);
  s.lpv += n(a.lpv);
  s.viewContent += n(a.viewContent);
  s.atc += n(a.atc);
  s.ic += n(a.ic);
  s.video3s += n(a.video3s);
  s.thruplays += n(a.thruplays);
  if (n(a.video3s) > 0 || n(a.thruplays) > 0) s.videoImpressions += n(a.impressions);
}

function diagnoseAus(s: EbeneSumme): ProfitDiagnose {
  return {
    impressions: s.impressions,
    linkClicks: s.linkClicks,
    lpv: s.lpv,
    viewContent: s.viewContent,
    atc: s.atc,
    ic: s.ic,
    ctr: div(s.linkClicks, s.impressions),
    cpm: s.impressions > 0 ? (s.spend / s.impressions) * 1000 : null,
    cpc: div(s.spend, s.linkClicks),
    lpvRate: div(s.lpv, s.linkClicks),
    atcRate: div(s.atc, s.lpv),
    cpAtc: div(s.spend, s.atc),
    // Stimmt nur für Tage, die seit dem 19.09.2026 gezogen wurden: seitdem steht unter `video3s` die Aktion `video_view`
    // (3-Sekunden-Views). Ältere gespeicherte Reports führen dort gestartete Wiedergaben und müssen neu gezogen werden.
    hookRate: div(s.video3s, s.videoImpressions),
    // ThruPlays ÷ 3-Sekunden-Views (Marktdefinition, seit 30.09.2026)
    holdRate: div(s.thruplays, s.video3s),
  };
}

function ebeneAus(
  s: EbeneSumme,
  kopf: { ebene: ProfitEbene["ebene"]; name: string; kampagne: string; adset: string | null; adId?: string | null },
  spendGesamt: number,
  kinder: ProfitEbene[] = [],
): ProfitEbene {
  const db2 = s.db1 - s.spend;
  const db2Marge = s.netto > 0 ? div(db2, s.netto) : null;
  const umsatz = s.bestellwert - s.erstattetBetrag;
  return {
    ...kopf,
    spend: s.spend,
    anteilSpend: div(s.spend, spendGesamt),
    conversions: s.conversions,
    bestellwert: s.bestellwert,
    erstattetBetrag: s.erstattetBetrag,
    umsatz,
    netto: s.netto,
    db1: s.db1,
    db2,
    db2Marge,
    cpa: s.spend > 0 ? div(s.spend, s.conversions) : null,
    roasEcht: div(umsatz, s.spend),
    ampel: ampelGewinn(db2Marge, s.conversions, s.spend),
    tage: s.tage.size,
    kinder,
    ...(kopf.ebene === "rest" ? {} : { diagnose: diagnoseAus(s) }),
  };
}

/**
 * Oben trägt, unten zieht runter; bei gleichem DB2 der größere Spend zuerst. Zeilen ohne Spend im Zeitraum (Kauf nach
 * einem Klick davor) stehen danach, sonst stünde eine pausierte Anzeige mit einem nachlaufenden Kauf als „trägt“ oben.
 */
const ohneSpend = (e: ProfitEbene) => Number(e.spend < 0.5);
const nachDb2 = (a: ProfitEbene, b: ProfitEbene) => ohneSpend(a) - ohneSpend(b) || b.db2 - a.db2 || b.spend - a.spend;

function zelleAus(s: EbeneSumme): ProfitZelle {
  const e = ebeneAus(s, { ebene: "kampagne", name: "", kampagne: "", adset: null }, 0);
  return { spend: e.spend, conversions: e.conversions, db2: e.db2, db2Marge: e.db2Marge, cpa: e.cpa, ampel: e.ampel };
}

/**
 * Der reine Baum ohne Restzeile. `nimmt` wählt Anzeigen aus (Testrunden: nur die Kampagnen der Runde), `spendGesamt`
 * ist der Nenner für den Spend-Anteil. Eine Quelle für beide Sichten: Profitabilität und Testrunden rechnen gleich.
 */
export function baumAusReports(reports: Tagesreport[], spendGesamt: number | null, nimmt?: (a: TagesreportAd) => boolean): ProfitEbene[] {
  type AdsetKnoten = { s: EbeneSumme; ads: Map<string, { s: EbeneSumme; name: string; adId: string | null }> };
  const kampagnen = new Map<string, { s: EbeneSumme; adsets: Map<string, AdsetKnoten> }>();
  for (const r of reports) {
    for (const a of r.ads ?? []) {
      if (nimmt && !nimmt(a)) continue;
      const k = kampagnen.get(a.kampagne) ?? { s: leereEbene(), adsets: new Map<string, AdsetKnoten>() };
      const g = k.adsets.get(a.adset) ?? { s: leereEbene(), ads: new Map<string, { s: EbeneSumme; name: string; adId: string | null }>() };
      const schluessel = a.adId || a.anzeige;
      const x = g.ads.get(schluessel) ?? { s: leereEbene(), name: a.anzeige, adId: a.adId || null };
      aufaddieren(k.s, a, r.tag);
      aufaddieren(g.s, a, r.tag);
      aufaddieren(x.s, a, r.tag);
      g.ads.set(schluessel, x);
      k.adsets.set(a.adset, g);
      kampagnen.set(a.kampagne, k);
    }
  }
  const sp = spendGesamt ?? [...kampagnen.values()].reduce((acc, k) => acc + k.s.spend, 0);
  return [...kampagnen.entries()]
    .map(([kName, k]) =>
      ebeneAus(
        k.s,
        { ebene: "kampagne", name: kName, kampagne: kName, adset: null },
        sp,
        [...k.adsets.entries()]
          .map(([gName, g]) =>
            ebeneAus(
              g.s,
              { ebene: "adset", name: gName, kampagne: kName, adset: gName },
              sp,
              [...g.ads.values()]
                .map((x) => ebeneAus(x.s, { ebene: "anzeige", name: x.name, kampagne: kName, adset: gName, adId: x.adId }, sp))
                .sort(nachDb2),
            ),
          )
          .sort(nachDb2),
      ),
    )
    .sort(nachDb2);
}

/**
 * Kampagne → Anzeigengruppe → Anzeige über den Zeitraum, je Ebene nach DB2 sortiert. Was keiner Anzeige zugeordnet
 * ist (Kauf ohne eindeutige Anzeige, Stornokorrektur im DB1), steht als Restzeile am Ende, damit die Summe aller Zeilen
 * genau der Bilanz entspricht.
 */
function kampagnenBaum(reports: Tagesreport[], gesamt: ProfitSumme): ProfitEbene[] {
  const sp = gesamt.spend;
  const baum = baumAusReports(reports, sp);
  const summeDer = (f: (e: ProfitEbene) => number) => baum.reduce((acc, e) => acc + f(e), 0);
  const rest: EbeneSumme = {
    ...leereEbene(),
    spend: gesamt.spend - summeDer((e) => e.spend),
    conversions: gesamt.nMeta - summeDer((e) => e.conversions),
    bestellwert: gesamt.metaBestellwert - summeDer((e) => e.bestellwert),
    erstattetBetrag: gesamt.metaErstattetBetrag - summeDer((e) => e.erstattetBetrag),
    netto: gesamt.metaNetto - summeDer((e) => e.netto),
    db1: gesamt.metaDb1 - summeDer((e) => e.db1),
    tage: new Set(),
  };
  if (rest.conversions !== 0 || Math.abs(rest.db1) >= 0.01 || Math.abs(rest.spend) >= 0.01) {
    baum.push(ebeneAus(rest, { ebene: "rest", name: "Keiner Anzeige zugeordnet", kampagne: "", adset: null }, sp));
  }
  return baum;
}

/**
 * DB2 je Kampagne und Kalenderwoche, gleiche Rechnung wie der Baum, Reihenfolge wie im Baum. Die Restzeile je Woche
 * (keiner Anzeige zugeordnet) sorgt dafür, dass jede Wochenspalte genau die Wochensumme der Bilanz ergibt.
 */
function kampagnenWochen(reports: Tagesreport[], reihenfolge: string[], wochen: ProfitWoche[]): ProfitKampagnenWoche[] {
  const je = new Map<string, { gesamt: EbeneSumme; wochen: Map<string, EbeneSumme> }>();
  const zugeordnet = new Map<string, EbeneSumme>();
  for (const r of reports) {
    const kw = isoWoche(r.tag).kw;
    for (const a of r.ads ?? []) {
      const k = je.get(a.kampagne) ?? { gesamt: leereEbene(), wochen: new Map<string, EbeneSumme>() };
      const w = k.wochen.get(kw) ?? leereEbene();
      const z = zugeordnet.get(kw) ?? leereEbene();
      aufaddieren(w, a, r.tag);
      aufaddieren(k.gesamt, a, r.tag);
      aufaddieren(z, a, r.tag);
      k.wochen.set(kw, w);
      zugeordnet.set(kw, z);
      je.set(a.kampagne, k);
    }
  }
  const liste: ProfitKampagnenWoche[] = reihenfolge
    .filter((name) => je.has(name))
    .map((name) => {
      const k = je.get(name) as { gesamt: EbeneSumme; wochen: Map<string, EbeneSumme> };
      return {
        kampagne: name,
        rest: false,
        wochen: Object.fromEntries([...k.wochen.entries()].map(([kw, s]) => [kw, zelleAus(s)])),
        summe: zelleAus(k.gesamt),
      };
    });

  const restGesamt = leereEbene();
  const restWochen: Record<string, ProfitZelle> = {};
  let restDa = false;
  for (const w of wochen) {
    const z = zugeordnet.get(w.kw) ?? leereEbene();
    const rest: EbeneSumme = {
      ...leereEbene(),
      spend: w.spend - z.spend,
      conversions: w.nMeta - z.conversions,
      bestellwert: w.metaBestellwert - z.bestellwert,
      erstattetBetrag: w.metaErstattetBetrag - z.erstattetBetrag,
      netto: w.metaNetto - z.netto,
      db1: w.metaDb1 - z.db1,
      tage: new Set(),
    };
    if (rest.conversions === 0 && Math.abs(rest.db1) < 0.01 && Math.abs(rest.spend) < 0.01) continue;
    restDa = true;
    restWochen[w.kw] = zelleAus(rest);
    restGesamt.spend += rest.spend;
    restGesamt.conversions += rest.conversions;
    restGesamt.bestellwert += rest.bestellwert;
    restGesamt.erstattetBetrag += rest.erstattetBetrag;
    restGesamt.netto += rest.netto;
    restGesamt.db1 += rest.db1;
  }
  if (restDa) liste.push({ kampagne: "Keiner Anzeige zugeordnet", rest: true, wochen: restWochen, summe: zelleAus(restGesamt) });
  return liste;
}

/** AOV je Kanal über den Zeitraum. Blended aus den Shop-Summen, meta-ads aus der Zählung, Rest aus Venon je Bestellung. */
function kanaeleZeitraum(reports: Tagesreport[], s: { shopOrdersEcht: number; nMeta: number; metaBestellwert: number; metaNeu?: number; spend: number }): ProfitKanal[] {
  const shopBestellwert = reports.reduce((a, r) => a + n(r.shopBestellwertEcht ?? r.shopUmsatzEcht), 0);
  const shopNeu = reports.reduce((a, r) => a + n(r.shopNeukunden), 0);
  const metaNeu = reports.reduce((a, r) => a + n(r.metaNeu), 0);
  const out: ProfitKanal[] = [
    {
      kanal: "blended", label: "Shop gesamt (blended)", spend: reports.reduce((a, r) => a + n(r.shopSpendAlle), 0),
      bestellungen: s.shopOrdersEcht, bestellwert: shopBestellwert, aov: div(shopBestellwert, s.shopOrdersEcht),
      neukunden: shopNeu, neukundenAnteil: div(shopNeu, s.shopOrdersEcht), anteilBestellungen: 1, tageMitDaten: reports.length,
    },
    {
      kanal: "meta-ads", label: "Meta Ads (gezählte Conversions)", spend: s.spend,
      bestellungen: s.nMeta, bestellwert: s.metaBestellwert, aov: div(s.metaBestellwert, s.nMeta),
      neukunden: metaNeu, neukundenAnteil: div(metaNeu, s.nMeta), anteilBestellungen: div(s.nMeta, s.shopOrdersEcht), tageMitDaten: reports.length,
    },
  ];
  const rest = new Map<string, ProfitKanal>();
  for (const r of reports) {
    for (const k of r.kanaele ?? []) {
      if (k.kanal === "meta-ads" || k.bestellungenEcht === undefined) continue;
      const x = rest.get(k.kanal) ?? {
        kanal: k.kanal, label: k.kanal, spend: 0, bestellungen: 0, bestellwert: 0, aov: null,
        neukunden: 0, neukundenAnteil: null, anteilBestellungen: null, tageMitDaten: 0,
      };
      x.spend += n(k.spend);
      x.bestellungen += n(k.bestellungenEcht);
      x.bestellwert += n(k.bestellwertEcht);
      x.neukunden += n(k.neukundenEcht);
      x.tageMitDaten += 1;
      rest.set(k.kanal, x);
    }
  }
  const LABEL: Record<string, string> = { organic: "Organisch", direct: "Direkt", klaviyo: "Klaviyo (E-Mail)", email: "E-Mail", "google-ads": "Google Ads", non_attributed: "Ohne Zuordnung" };
  for (const x of [...rest.values()].sort((a, b) => b.bestellwert - a.bestellwert)) {
    out.push({
      ...x, label: LABEL[x.kanal] ?? x.kanal, aov: div(x.bestellwert, x.bestellungen),
      neukundenAnteil: div(x.neukunden, x.bestellungen), anteilBestellungen: div(x.bestellungen, s.shopOrdersEcht),
    });
  }
  return out;
}

function funnelZeitraum(z: { impressions: number; linkClicks: number; lpv: number; atc: number; ic: number; nMeta: number; spend: number }): ProfitFunnel {
  return {
    impressions: z.impressions, linkClicks: z.linkClicks, lpv: z.lpv, atc: z.atc, ic: z.ic, conversions: z.nMeta,
    ctr: div(z.linkClicks, z.impressions),
    lpvRate: div(z.lpv, z.linkClicks),
    atcRate: div(z.atc, z.lpv),
    checkoutRate: div(z.ic, z.atc),
    kaufRateLpv: div(z.nMeta, z.lpv),
    kaufRateKlick: div(z.nMeta, z.linkClicks),
    cpc: div(z.spend, z.linkClicks),
    cpLpv: div(z.spend, z.lpv),
    cpAtc: div(z.spend, z.atc),
    cpCheckout: div(z.spend, z.ic),
    cpa: z.spend > 0 ? div(z.spend, z.nMeta) : null,
  };
}

export interface ProfitOptionen {
  /** Vergangene Tage ohne Report nachziehen und speichern (max. MAX_NACHZIEHEN je Abruf) */
  luecken?: boolean;
}

export function zeitraumPruefen(vonParam: string | null, bisParam: string | null): { von: string; bis: string } | { error: string } {
  const heute = heuteBerlin();
  const bis = istGueltigerTag(bisParam) ? bisParam : tagVerschieben(heute, -1);
  const von = istGueltigerTag(vonParam) ? vonParam : tagVerschieben(bis, -6);
  if (bis > heute) return { error: "Enddatum liegt in der Zukunft" };
  if (von > bis) return { error: "Startdatum liegt nach dem Enddatum" };
  const tage = Math.round((tagAlsDate(bis).getTime() - tagAlsDate(von).getTime()) / 86400000) + 1;
  if (tage > MAX_TAGE) return { error: `Zeitraum zu lang, höchstens ${MAX_TAGE} Tage` };
  return { von, bis };
}

export async function loadProfitabilitaet(clientId: string, von: string, bis: string, opt: ProfitOptionen = {}): Promise<Profitabilitaet> {
  const heute = heuteBerlin();
  const tage: string[] = [];
  for (let t = von; t <= bis; t = tagVerschieben(t, 1)) tage.push(t);

  const rows = await prisma.dailyReport.findMany({
    where: { clientId, reportType: REPORT_TYPE, date: { gte: tagAlsDate(von), lte: tagAlsDate(bis) } },
    orderBy: { date: "asc" },
    select: { date: true, keyMetrics: true },
  });
  const reports = new Map<string, Tagesreport>();
  for (const row of rows) {
    const r = row.keyMetrics as unknown as Tagesreport | null;
    if (r) reports.set(r.tag ?? dateAlsTag(row.date), r);
  }

  // Lücken nachziehen: nur vergangene Tage, begrenzt, gleicher Rechenkern wie der Cron
  const nachgezogen: string[] = [];
  if (opt.luecken) {
    for (const t of tage) {
      if (t >= heute || reports.has(t)) continue;
      if (nachgezogen.length >= MAX_NACHZIEHEN) break;
      const { report } = await buildTagesreport(clientId, t);
      await saveTagesreport(clientId, report);
      reports.set(t, report);
      nachgezogen.push(t);
    }
  }

  const zeilen: ProfitTag[] = tage.map((t) => {
    const r = reports.get(t);
    return r ? zeileAusReport(r) : leereZeile(t);
  });
  const fehlend = zeilen.filter((z) => z.fehlt && z.tag < heute).map((z) => z.tag);

  // Wochen: ISO, Montag bis Sonntag, auf den Zeitraum beschnitten
  const wochen: ProfitWoche[] = [];
  const kws = [...new Set(zeilen.map((z) => isoWoche(z.tag).kw))];
  for (const kw of kws) {
    const inWoche = zeilen.filter((z) => isoWoche(z.tag).kw === kw);
    wochen.push({ kw, ...summe(inWoche, inWoche[0].tag, inWoche[inWoche.length - 1].tag) });
  }

  const vorhanden = zeilen.filter((z) => !z.fehlt).map((z) => reports.get(z.tag) as Tagesreport);
  const bestellungen: ProfitBestellung[] = vorhanden.flatMap((r) =>
    (r.metaListe ?? []).map((o) => ({
      tag: r.tag,
      nr: o.nr,
      brutto: n(o.brutto),
      erstattung: o.erstattung ?? null,
      erstattet: n(o.erstattet),
      neu: !!o.neu,
      anzeige: o.anzeige,
      beleg: o.beleg ?? "venon",
      zuordnung: o.zuordnung ?? null,
      db1: o.db1 ?? null,
      ekFehlt: (o.ekFehlt ?? []).length > 0,
    }))
  );
  // Invariante über den Zeitraum: jede Shopify-Bestellung genau einmal
  const nrs = bestellungen.map((b) => b.nr);
  const doppelt = [...new Set(nrs.filter((x, i) => nrs.indexOf(x) !== i))];
  if (doppelt.length > 0) throw new Error(`Profitabilität: Bestellung über Tage doppelt gezählt: ${doppelt.join(", ")}`);

  // Abgleich gegen Metas eigene Zahl: warum wir mehr (oder weniger) zählen als Meta anzeigt
  const zaehle = (z: string | null) => bestellungen.filter((b) => b.zuordnung === z).length;
  const abgleich: ProfitAbgleich = {
    metaMeldet: vorhanden.reduce((a, r) => a + n(r.metaPurchases), 0),
    gezaehlt: bestellungen.length,
    inMetasZahl: zaehle("klick") + zaehle("meta_ohne_venon"),
    fehltBeiMeta: zaehle("view") + zaehle("nur_shop") + zaehle("shopify_journey") + zaehle("bestell_utm"),
    klick: zaehle("klick"),
    view: zaehle("view"),
    nurShop: zaehle("nur_shop"),
    metaOhneVenon: zaehle("meta_ohne_venon"),
    shopifyJourney: zaehle("shopify_journey"),
    bestellUtm: zaehle("bestell_utm"),
    ohneEinstufung: zaehle(null),
    offen: vorhanden.reduce((a, r) => a + n(r.metaOffen), 0),
  };

  const erster = await prisma.dailyReport.findFirst({
    where: { clientId, reportType: REPORT_TYPE },
    orderBy: { date: "asc" },
    select: { date: true, keyMetrics: true },
  });
  const juengster = vorhanden[vorhanden.length - 1];
  const gesamt = summe(zeilen, von, bis);
  const baum = kampagnenBaum(vorhanden, gesamt);

  return {
    von,
    bis,
    ersterTag: erster ? ((erster.keyMetrics as unknown as Tagesreport | null)?.tag ?? dateAlsTag(erster.date)) : null,
    summe: gesamt,
    wochen,
    tage: zeilen,
    baum,
    kampagnenWochen: kampagnenWochen(vorhanden, baum.filter((e) => e.ebene === "kampagne").map((e) => e.name), wochen),
    bestellungen,
    abgleich,
    kanaele: kanaeleZeitraum(vorhanden, gesamt),
    funnel: funnelZeitraum(gesamt),
    fehlend,
    nachgezogen,
    breakEvenRoas: juengster?.settings?.breakEvenRoas ?? null,
    cpaBreakEven: juengster?.settings?.cpaBreakEven ?? null,
  };
}

/**
 * DB2 nach Werbekosten je Anzeige über einen Zeitraum, aus den gespeicherten Tagesreports und mit derselben Zählregel
 * wie der Kampagnenbaum (jede Bestellung genau einmal). Grundlage des Profit Scores auf der Seite „Creatives“.
 * Leer, wenn für den Zeitraum kein Tagesreport vorliegt (keine Shop-Anbindung).
 */
export async function db2JeAnzeige(
  clientId: string,
  von: string,
  bis: string,
): Promise<{ tageMitReport: number; jeAnzeige: Map<string, { db2: number; umsatz: number; conversions: number; spend: number }> }> {
  const rows = await prisma.dailyReport.findMany({
    where: { clientId, reportType: REPORT_TYPE, date: { gte: tagAlsDate(von), lte: tagAlsDate(bis) } },
    select: { keyMetrics: true },
  });
  const reports = rows.map((r) => r.keyMetrics as unknown as Tagesreport | null).filter((r): r is Tagesreport => !!r);
  const jeAnzeige = new Map<string, { db2: number; umsatz: number; conversions: number; spend: number }>();
  const besuche = (e: ProfitEbene) => {
    if (e.ebene === "anzeige" && e.adId) {
      const x = jeAnzeige.get(e.adId) ?? { db2: 0, umsatz: 0, conversions: 0, spend: 0 };
      x.db2 += e.db2;
      x.umsatz += e.umsatz;
      x.conversions += e.conversions;
      x.spend += e.spend;
      jeAnzeige.set(e.adId, x);
    }
    e.kinder.forEach(besuche);
  };
  if (reports.length) baumAusReports(reports, null).forEach(besuche);
  return { tageMitReport: reports.length, jeAnzeige };
}
