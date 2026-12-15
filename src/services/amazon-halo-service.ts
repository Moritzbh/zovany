/**
 * AMAZON-HALO — Amazon-Tagesumsatz aus Sellerboard neben dem Meta-Spend.
 *
 * Warum: Bei manchen Marken ist Amazon größer als der eigene Shop. Jeder Euro Meta-Spend zahlt auch dort ein,
 * der Tagesreport sah davon bisher nichts.
 *
 * Was hier gerechnet wird, und was nicht:
 *   Halo-Umsatz  = Amazon-Umsatz des Tages minus Median der Vergleichstage (28 Tage davor, bevorzugt Tage ohne Meta-Spend).
 *   Halo-DB2     = Halo-Umsatz × Gewinnmarge laut Sellerboard (Σ Gewinn ÷ Σ Umsatz der 28 Tage). Ohne Gewinnspalte: null.
 *   Ampel mit Halo = DB2 Meta plus Halo-DB2, geteilt durch Netto Meta plus Halo-Netto, gleiche Grenzen wie die strenge Ampel.
 * Das ist ein Hinweis, keine Zuschreibung. Amazon schwankt mit PPC, Rang, Saison und Wochentag. Die strenge Ampel bleibt
 * die Entscheidungsgrundlage (Konto-Historie: Entscheidungen nur auf belegten Zahlen).
 */

import { prisma } from "@/lib/prisma";
import { getSellerboardCredentials } from "@/lib/sellerboard-credentials";
import { fetchSellerboardTage, SellerboardApiError } from "@/lib/sellerboard-api";
import { ampelGewinn, type TagesreportAmazon } from "@/types/tagesreport";

export interface AmazonTagZeile {
  tag: string;
  umsatz: number;
  einheiten: number;
  bestellungen: number;
  erstattungen: number;
  ppc: number;
  gewinn: number | null;
}

const REPORT_TYPE = "META_SHOPIFY";

function tagAlsDate(tag: string): Date {
  return new Date(`${tag}T00:00:00.000Z`);
}

function tagVerschieben(tag: string, delta: number): string {
  const d = tagAlsDate(tag);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

function median(xs: number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function r2(x: number): number {
  return Math.round(x * 100) / 100;
}

/**
 * Feed ziehen und alle Tage des Feeds upserten. Ohne Verbindung: { verbunden: false }.
 * Fehler landen in SellerboardConnection.lastError und kommen als error zurück, werfen aber nicht.
 */
export async function syncAmazonTage(clientId: string): Promise<{ verbunden: boolean; tage: number; error?: string }> {
  const creds = await getSellerboardCredentials(clientId);
  if (!creds) return { verbunden: false, tage: 0, error: "nicht verbunden" };
  try {
    const { tage } = await fetchSellerboardTage(creds.feedUrl);
    await prisma.$transaction(
      tage.map((t) =>
        prisma.amazonTag.upsert({
          where: { clientId_tag: { clientId, tag: t.tag } },
          create: { clientId, tag: t.tag, umsatz: t.umsatz, einheiten: t.einheiten, bestellungen: t.bestellungen, erstattungen: t.erstattungen, ppc: t.ppc, gewinn: t.gewinn, quelle: "sellerboard" },
          update: { umsatz: t.umsatz, einheiten: t.einheiten, bestellungen: t.bestellungen, erstattungen: t.erstattungen, ppc: t.ppc, gewinn: t.gewinn, gezogen: new Date() },
        })
      )
    );
    await prisma.sellerboardConnection.update({ where: { clientId }, data: { lastSyncAt: new Date(), lastError: null } });
    return { verbunden: true, tage: tage.length };
  } catch (err) {
    const msg = err instanceof SellerboardApiError ? err.message : err instanceof Error ? err.message : "Sellerboard nicht erreichbar";
    await prisma.sellerboardConnection.update({ where: { clientId }, data: { lastError: msg.slice(0, 500) } }).catch(() => undefined);
    return { verbunden: true, tage: 0, error: msg };
  }
}

/** Amazon-Tage eines Zeitraums, Map nach Tag. Leer, wenn nichts gespeichert ist. */
export async function loadAmazonTage(clientId: string, von: string, bis: string): Promise<Map<string, AmazonTagZeile>> {
  const rows = await prisma.amazonTag.findMany({
    where: { clientId, tag: { gte: von, lte: bis } },
    orderBy: { tag: "asc" },
    select: { tag: true, umsatz: true, einheiten: true, bestellungen: true, erstattungen: true, ppc: true, gewinn: true },
  });
  return new Map(rows.map((r) => [r.tag, r]));
}

/**
 * Halo für einen Tag rechnen. null, wenn der Tag nicht im Feed ist (Sellerboard liefert den laufenden Tag oft erst am Folgetag).
 */
export async function amazonHalo(
  clientId: string,
  day: string,
  meta: { spend: number; db2Meta: number; metaNetto: number; nMeta: number; mwst: number }
): Promise<TagesreportAmazon | null> {
  const start = tagVerschieben(day, -28);
  const amazon = await loadAmazonTage(clientId, start, day);
  const heute = amazon.get(day);
  if (!heute) return null;
  const vergleich = [...amazon.values()].filter((t) => t.tag < day);

  // Meta-Spend der Vergleichstage aus den gespeicherten Reports, für „Tage ohne Spend“
  const reports = await prisma.dailyReport.findMany({
    where: { clientId, reportType: REPORT_TYPE, date: { gte: tagAlsDate(start), lt: tagAlsDate(day) } },
    select: { keyMetrics: true },
  });
  const spendJeTag = new Map<string, number>();
  for (const r of reports) {
    const k = r.keyMetrics as { tag?: string; spend?: number } | null;
    if (k?.tag) spendJeTag.set(k.tag, Number(k.spend ?? 0));
  }
  const ohneSpend = vergleich.filter((t) => (spendJeTag.get(t.tag) ?? 0) <= 0);
  const basisTage = ohneSpend.length >= 3 ? ohneSpend : vergleich;
  const baselineArt: TagesreportAmazon["baselineArt"] = basisTage.length === 0 ? null : ohneSpend.length >= 3 ? "ohne_spend" : "alle";
  const baseline = median(basisTage.map((t) => t.umsatz));

  const mitGewinn = [...amazon.values()].filter((t) => t.gewinn !== null);
  const umsatzSumme = mitGewinn.reduce((a, t) => a + t.umsatz, 0);
  const gewinnMarge = mitGewinn.length > 0 && umsatzSumme > 0 ? mitGewinn.reduce((a, t) => a + (t.gewinn ?? 0), 0) / umsatzSumme : null;

  const haloUmsatz = baseline === null ? null : r2(heute.umsatz - baseline);
  const haloDb2 = haloUmsatz === null || gewinnMarge === null ? null : r2(haloUmsatz * gewinnMarge);
  const db2MitHalo = haloDb2 === null ? null : r2(meta.db2Meta + haloDb2);
  const haloNetto = haloUmsatz === null ? 0 : Math.max(haloUmsatz, 0) / (1 + meta.mwst);
  const nenner = meta.metaNetto + haloNetto;
  const margeMitHalo = db2MitHalo === null || nenner <= 0 ? null : db2MitHalo / nenner;
  const ampelMitHalo = db2MitHalo === null ? null : ampelGewinn(margeMitHalo, meta.nMeta, meta.spend);

  return {
    tag: day,
    umsatz: heute.umsatz,
    einheiten: heute.einheiten,
    bestellungen: heute.bestellungen,
    erstattungen: heute.erstattungen,
    ppc: heute.ppc,
    gewinn: heute.gewinn,
    baseline: baseline === null ? null : r2(baseline),
    baselineTage: basisTage.length,
    baselineArt,
    haloUmsatz,
    gewinnMarge: gewinnMarge === null ? null : Math.round(gewinnMarge * 10000) / 10000,
    haloDb2,
    db2MitHalo,
    margeMitHalo,
    ampelMitHalo,
    tageImFeed: amazon.size,
    gezogen: new Date().toISOString(),
  };
}
