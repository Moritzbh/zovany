/**
 * E-COM-MOTOR · Morgenlauf und Markenprofil.
 *
 * Der Morgenlauf nimmt den gestrigen Tagesreport, die Profitabilität der letzten 7 und 28 Tage und die Testrunden,
 * lässt Claude auswerten (Zusammenfassung, Learnings mit Beleg, Warnungen), schreibt die Learnings ins Brain und
 * lässt Claude danach Vorschläge machen (Angles, Hooks, Briefs, Testrunden, Stop, Skalieren). Nichts davon greift
 * auf Meta zu. Umgesetzt wird erst, wenn der Mensch einen Vorschlag übernimmt (`uebernehmeVorschlag`).
 *
 * Das Markenprofil entsteht aus Shop-Daten (Shopify-Import) und Anzeigen (Meta-Import) und wird in Styleguide,
 * ClientBrain und Client gespiegelt, damit die bestehenden Pfade (Creatives, Chat) es finden.
 */
import { prisma } from "@/lib/prisma";
import { claudeJSON, isClaudeConfigured, type ClaudeImage, type ClaudeSystemBlock, type ClaudeUsage } from "@/lib/claude";
import {
  SYSTEM_AUSWERTUNG,
  SYSTEM_MARKENPROFIL,
  SYSTEM_VORSCHLAEGE,
  kontextBlock,
  userAuswertung,
  userMarkenprofil,
  userVorschlaege,
} from "@/lib/prompts/growth-loop";
import {
  BrandProfileDataSchema,
  MorgenAuswertungSchema,
  MorgenVorschlaegeSchema,
  type Beleg,
  type BrandProfileData,
  type BrandProfileInputStats,
  type Learning,
  type MorgenAuswertung,
  type MorgenbriefAnsicht,
  type MorgenlaufErgebnis,
  type VorschlagAnsicht,
  type VorschlagEntwurf,
  type VorschlagTyp,
  type Warnung,
} from "@/types/growth-loop";
import type { Tagesreport, TagesreportAd } from "@/types/tagesreport";
import type { ProfitEbene } from "@/types/profitabilitaet";
import type { Testrunden } from "@/types/testrunden";
import { heuteIn, loadTagesreport, tagVerschieben } from "@/services/tagesreport-service";
import { loadProfitabilitaet } from "@/services/profitabilitaet-service";
import { loadTestrunden, speichereRunde } from "@/services/testrunden-service";
import { enrichClientBrain, recordTestResult, type ClientBrainEnrichment } from "@/services/intelligence-layer";
import { approveAction, createBrainAction } from "@/services/approval-service";
import { createNotification } from "@/services/notification-service";
import { holdRate } from "@/lib/creative-metriken";

const prozent = (v: number | null) => (v === null ? null : v * 100);

const MAX_ANZEIGEN_IM_PROMPT = 60;
const MAX_VORSCHLAEGE = 8;

const r2 = (x: number | null | undefined): number | null => (x === null || x === undefined || !Number.isFinite(x) ? null : Math.round(x * 100) / 100);
const tagAlsDate = (tag: string): Date => new Date(`${tag}T00:00:00.000Z`);
const dateAlsTag = (d: Date): string => d.toISOString().slice(0, 10);

// ---------- Zeit ----------

async function zeitzoneFuer(clientId: string): Promise<string> {
  const [meta, shop] = await Promise.all([
    prisma.metaConnection.findUnique({ where: { clientId }, select: { timezone: true } }),
    prisma.shopifyConnection.findUnique({ where: { clientId }, select: { timezone: true, settings: true } }),
  ]);
  const settings = (shop?.settings ?? null) as { zeitzone?: string } | null;
  return meta?.timezone || shop?.timezone || settings?.zeitzone || "Europe/Berlin";
}

/** Der Tag, den der Morgenlauf auswertet: gestern in der Zeitzone des Kunden. */
export async function gesternFuer(clientId: string): Promise<string> {
  return tagVerschieben(heuteIn(await zeitzoneFuer(clientId)), -1);
}

// ---------- Kompakte Sichten für den Prompt ----------

function adKompakt(a: TagesreportAd) {
  return {
    kampagne: a.kampagne,
    gruppe: a.adset,
    anzeige: a.anzeige,
    adId: a.adId,
    werbung: r2(a.spend),
    kaeufe: a.conversions ?? a.venonBestellungen,
    metaKaeufe: a.metaKaeufe,
    umsatz: r2(a.venonUmsatz),
    gewinnVorWerbung: r2(a.db1),
    gewinn: a.db1 !== undefined ? r2(a.db1 - a.spend) : null,
    marge: a.db1 !== undefined && a.netto ? r2((a.db1 - a.spend) / a.netto) : null,
    kostenProKauf: r2(a.cpa),
    erstattungsquote: r2(a.erstattungsquote),
    klickrate: r2(a.ctr !== null && a.ctr !== undefined ? a.ctr * 100 : null),
    cpm: r2(a.cpm),
    frequenz: r2(a.frequency),
    hook: r2(a.hookRate !== null && a.hookRate !== undefined ? a.hookRate * 100 : null),
    // aus den Rohwerten, damit alte gespeicherte Reports dieselbe Hold-Definition bekommen (ThruPlays ÷ 3-Sek.-Views)
    hold: r2(prozent(holdRate(a.thruplays ?? 0, a.video3s ?? 0))),
    warenkorbRate: r2(a.atcRate !== null && a.atcRate !== undefined ? a.atcRate * 100 : null),
    seitenaufrufe: a.lpv,
    warenkorb: a.atc,
    checkout: a.ic,
    alt: a.alt || undefined,
  };
}

function gesternKompakt(r: Tagesreport) {
  const ads = [...(r.ads ?? [])].filter((a) => a.spend >= 0.5).sort((a, b) => b.spend - a.spend).slice(0, MAX_ANZEIGEN_IM_PROMPT);
  return {
    tag: r.tag,
    quelle: r.quelle ?? "venon",
    waehrung: r.settings?.waehrung ?? "EUR",
    konto: {
      werbung: r2(r.spend),
      kaeufeUeberMeta: r.nMeta,
      metaMeldung: r.metaPurchases,
      umsatzMeta: r2(r.metaUmsatz),
      nettoNachErstattung: r2(r.metaNetto),
      gewinnVorWerbung: r2(r.metaDb1),
      gewinn: r2(r.db2Meta),
      marge: r2(r.db2Marge),
      roasEcht: r2(r.roasEcht),
      kostenProKauf: r2(r.cpa),
      ampel: r.ampel,
      stopLoss: r.stopLoss,
      neukundenAnteil: r2(r.metaNeuAnteil),
      erstattungsquote: r2(r.metaErstattungsquote),
      klickrate: r2(r.ctr !== null ? r.ctr * 100 : null),
      cpm: r2(r.cpm),
      frequenz: r2(r.frequency),
      hook: r2(r.hookRate !== null && r.hookRate !== undefined ? r.hookRate * 100 : null),
      hold: r2(prozent(holdRate(r.thruplays ?? 0, r.video3s ?? 0))),
      shopBestellungen: r.shopOrdersEcht,
      shopGewinn: r2(r.shopDb2),
      grenzen: { cpaSkalieren: r.settings?.cpaSkalieren, cpaHalten: r.settings?.cpaHalten, cpaBreakEven: r.settings?.cpaBreakEven, breakEvenRoas: r.settings?.breakEvenRoas, stopLossSpend: r.settings?.stopLossSpend },
    },
    kampagnen: (r.kampagnen ?? []).map((k) => ({ name: k.name, werbung: r2(k.spend), kaeufe: k.conversions ?? k.venonBestellungen, gewinn: r2(k.db2), marge: r2(k.db2Marge), kostenProKauf: r2(k.cpa), ampel: k.ampel })),
    anzeigen: ads.map(adKompakt),
    anzeigenOhneNennenswertenSpend: (r.ads ?? []).length - ads.length,
  };
}

interface BaumZeile {
  ebene: string;
  kampagne: string;
  gruppe: string | null;
  anzeige: string | null;
  adId: string | null;
  werbung: number | null;
  kaeufe: number;
  umsatz: number | null;
  gewinn: number | null;
  marge: number | null;
  kostenProKauf: number | null;
  ampel: string;
  tage: number;
  klickrate?: number | null;
  hook?: number | null;
  hold?: number | null;
  warenkorbRate?: number | null;
}

function baumKompakt(baum: ProfitEbene[]): { kampagnen: BaumZeile[]; anzeigen: BaumZeile[] } {
  const zeile = (e: ProfitEbene): BaumZeile => ({
    ebene: e.ebene,
    kampagne: e.kampagne,
    gruppe: e.ebene === "kampagne" ? null : e.adset,
    anzeige: e.ebene === "anzeige" ? e.name : null,
    adId: e.adId ?? null,
    werbung: r2(e.spend),
    kaeufe: e.conversions,
    umsatz: r2(e.umsatz),
    gewinn: r2(e.db2),
    marge: r2(e.db2Marge),
    kostenProKauf: r2(e.cpa),
    ampel: e.ampel,
    tage: e.tage,
    klickrate: r2(e.diagnose?.ctr !== undefined && e.diagnose?.ctr !== null ? e.diagnose.ctr * 100 : null),
    hook: r2(e.diagnose?.hookRate !== undefined && e.diagnose?.hookRate !== null ? e.diagnose.hookRate * 100 : null),
    hold: r2(e.diagnose?.holdRate !== undefined && e.diagnose?.holdRate !== null ? e.diagnose.holdRate * 100 : null),
    warenkorbRate: r2(e.diagnose?.atcRate !== undefined && e.diagnose?.atcRate !== null ? e.diagnose.atcRate * 100 : null),
  });
  const kampagnen = baum.filter((k) => k.ebene !== "rest").map(zeile);
  const rest = baum.find((k) => k.ebene === "rest");
  if (rest) kampagnen.push(zeile(rest));
  const anzeigen = baum
    .flatMap((k) => k.kinder.flatMap((g) => g.kinder))
    .filter((a) => a.spend >= 0.5)
    .sort((a, b) => b.spend - a.spend)
    .slice(0, MAX_ANZEIGEN_IM_PROMPT)
    .map(zeile);
  return { kampagnen, anzeigen };
}

function testrundenKompakt(t: Testrunden) {
  return {
    von: t.von,
    bis: t.bis,
    gesamt: { werbung: r2(t.gesamt.spend), kaeufe: t.gesamt.conversions, gewinn: r2(t.gesamt.db2), marge: r2(t.gesamt.db2Marge), ampel: t.gesamt.ampel },
    runden: t.runden.map((r) => ({
      id: r.id,
      name: r.name,
      von: r.von,
      bis: r.bis,
      laeuft: r.laeuft,
      kampagnen: r.kampagnen,
      hypothese: r.hypothese,
      aufbau: r.aufbau,
      ergebnis: r.ergebnis,
      learning: r.learning,
      summe: { werbung: r2(r.summe.spend), kaeufe: r.summe.conversions, gewinn: r2(r.summe.db2), marge: r2(r.summe.db2Marge), ampel: r.summe.ampel, kostenProKauf: r2(r.summe.cpa) },
      anzeigenMitSpend: r.anzeigenMitSpend,
      anzeigenImPlus: r.anzeigenImPlus,
      urteile: Object.values(r.urteile).map((u) => ({ anzeige: u.anzeige, adId: u.adId, urteil: u.urteil, learning: u.learning })),
      anzeigen: r.baum
        .flatMap((k) => k.kinder.flatMap((g) => g.kinder))
        .filter((a) => a.spend >= 0.5)
        .sort((a, b) => b.db2 - a.db2)
        .slice(0, 25)
        .map((a) => ({ anzeige: a.name, adId: a.adId ?? null, werbung: r2(a.spend), kaeufe: a.conversions, gewinn: r2(a.db2), marge: r2(a.db2Marge), ampel: a.ampel })),
    })),
    signale: t.signale.slice(0, 12).map((s) => ({ runde: s.runde, anzeige: s.anzeige, adId: s.adId, werbung: r2(s.spend), kaeufe: s.conversions, gewinn: r2(s.db2), marge: r2(s.db2Marge), urteil: s.urteil })),
    ohneRunde: { werbung: r2(t.ohneRunde.spend), gewinn: r2(t.ohneRunde.db2), kampagnen: t.ohneRunde.kampagnen.slice(0, 10) },
    warnungen: t.warnungen,
  };
}

interface Katalog {
  shop: Record<string, unknown> | null;
  produkte: Record<string, unknown>[];
  kollektionen: { titel: string; produkte: number }[];
  bestellungen60d: Record<string, unknown> | null;
}

async function katalogKompakt(clientId: string): Promise<Katalog> {
  const [profil, produkte, kollektionen, orders] = await Promise.all([
    prisma.shopProfile.findUnique({ where: { clientId } }),
    prisma.shopProduct.findMany({
      where: { clientId },
      orderBy: [{ revenue60d: "desc" }, { title: "asc" }],
      take: 40,
      include: { variants: { select: { title: true, price: true, compareAtPrice: true, unitCost: true, sku: true }, take: 12 } },
    }),
    prisma.shopCollection.findMany({ where: { clientId }, select: { title: true, productCount: true }, orderBy: { productCount: "desc" }, take: 20 }),
    prisma.shopOrder.aggregate({ where: { clientId, cancelledAtShop: null }, _count: { _all: true }, _sum: { total: true, refunded: true, discounts: true }, _avg: { total: true } }),
  ]);
  const neu = await prisma.shopOrder.count({ where: { clientId, cancelledAtShop: null, isNewCustomer: true } });
  return {
    shop: profil
      ? { name: profil.shopName, domain: profil.primaryDomain ?? profil.myshopifyDomain, waehrung: profil.currency, zeitzone: profil.timezone, sprache: profil.locale, land: profil.countryCode, produkte: profil.productCount, kollektionen: profil.collectionCount, ueberUns: profil.aboutText?.slice(0, 1500) ?? null }
      : null,
    produkte: produkte.map((p) => ({
      shopifyId: p.shopifyId,
      name: p.title,
      typ: p.productType,
      tags: Array.isArray(p.tags) ? (p.tags as string[]).slice(0, 6) : [],
      status: p.status,
      preis: p.priceMin === p.priceMax ? r2(p.priceMin) : { von: r2(p.priceMin), bis: r2(p.priceMax) },
      einkaufspreis: p.unitCostMin === p.unitCostMax ? r2(p.unitCostMin) : { von: r2(p.unitCostMin), bis: r2(p.unitCostMax) },
      einheiten60d: p.units60d,
      umsatz60d: r2(p.revenue60d),
      bestellungen60d: p.orders60d,
      kollektionen: Array.isArray(p.collections) ? (p.collections as { title?: string }[]).map((c) => c.title).filter(Boolean).slice(0, 5) : [],
      beschreibung: p.descriptionText?.slice(0, 600) ?? null,
      varianten: p.variants.map((v) => ({ name: v.title, preis: r2(v.price), streichpreis: r2(v.compareAtPrice), einkaufspreis: r2(v.unitCost), sku: v.sku })),
    })),
    kollektionen: kollektionen.map((k) => ({ titel: k.title, produkte: k.productCount })),
    bestellungen60d: orders._count._all
      ? { bestellungen: orders._count._all, umsatz: r2(orders._sum.total), erstattet: r2(orders._sum.refunded), rabatte: r2(orders._sum.discounts), aov: r2(orders._avg.total), neukundenAnteil: r2(neu / orders._count._all) }
      : null,
  };
}

interface Learnings {
  gewinnerMuster: { text: string; konfidenz: number }[];
  verliererMuster: { text: string; konfidenz: number }[];
  angles: { text: string; konfidenz: number }[];
  hooks: { text: string; konfidenz: number }[];
  einsichten: { text: string; konfidenz: number }[];
}

function learningsParse(json: string | null | undefined, n: number): { text: string; konfidenz: number }[] {
  try {
    const arr = JSON.parse(json || "[]") as unknown[];
    return arr
      .map((x) => (typeof x === "string" ? { text: x, konfidenz: 0.5 } : { text: String((x as { text?: string }).text ?? ""), konfidenz: Number((x as { confidence?: number }).confidence ?? 0.5) }))
      .filter((x) => x.text)
      .sort((a, b) => b.konfidenz - a.konfidenz)
      .slice(0, n)
      .map((x) => ({ text: x.text, konfidenz: Math.round(x.konfidenz * 100) / 100 }));
  } catch {
    return [];
  }
}

async function brainLearnings(clientId: string): Promise<Learnings> {
  const b = await prisma.clientBrain.findUnique({ where: { clientId }, select: { winningPatterns: true, losingPatterns: true, creativeAngles: true, topHooks: true, strategicInsights: true } });
  return {
    gewinnerMuster: learningsParse(b?.winningPatterns, 10),
    verliererMuster: learningsParse(b?.losingPatterns, 8),
    angles: learningsParse(b?.creativeAngles, 10),
    hooks: learningsParse(b?.topHooks, 10),
    einsichten: learningsParse(b?.strategicInsights, 6),
  };
}

async function anzeigenTexte(clientId: string, adIds: string[]) {
  if (!adIds.length) return [];
  const rows = await prisma.metaAd.findMany({
    where: { clientId, adId: { in: adIds } },
    select: { adId: true, name: true, campaignName: true, headline: true, primaryText: true, description: true, callToAction: true, linkUrl: true, mediaType: true, imageUrl: true },
  });
  return rows.map((a) => ({ adId: a.adId, anzeige: a.name, kampagne: a.campaignName, format: a.mediaType, headline: a.headline, primaryText: a.primaryText?.slice(0, 1200) ?? null, beschreibung: a.description, cta: a.callToAction, ziel: a.linkUrl, bild: !!a.imageUrl }));
}

async function kundenKontext(clientId: string): Promise<{ block: ClaudeSystemBlock; profil: BrandProfileData | null; profilSummary: string | null; katalog: Katalog }> {
  const [profilRow, katalog, learnings] = await Promise.all([prisma.brandProfile.findUnique({ where: { clientId } }), katalogKompakt(clientId), brainLearnings(clientId)]);
  const profil = profilRow ? (profilRow.data as unknown as BrandProfileData) : null;
  const profilSummary = profilRow?.summary ?? null;
  return { block: kontextBlock({ profilSummary, profil, katalog, brainLearnings: learnings }), profil, profilSummary, katalog };
}

// ---------- Markenprofil ----------

export interface BrandProfileErgebnis {
  clientId: string;
  version: number;
  summary: string;
  data: BrandProfileData;
  inputStats: BrandProfileInputStats;
  usage: ClaudeUsage;
}

/**
 * Leitet das Markenprofil aus Shop und Anzeigen ab und spiegelt es in Styleguide, ClientBrain und Client.
 * Braucht mindestens Produkte oder Anzeigen; ohne beides gibt es nichts zu lesen.
 */
export async function buildBrandProfile(clientId: string): Promise<BrandProfileErgebnis> {
  const client = await prisma.client.findUniqueOrThrow({ where: { id: clientId }, select: { id: true, name: true, agencyId: true, website: true, industry: true, targetAudience: true, businessType: true, geoTargeting: true } });
  const [katalog, ads, breakdowns, connection, vorhanden] = await Promise.all([
    katalogKompakt(clientId),
    prisma.metaAd.findMany({
      where: { clientId },
      orderBy: [{ spendTotal: "desc" }],
      take: 40,
      select: { adId: true, name: true, campaignName: true, adsetName: true, status: true, headline: true, primaryText: true, description: true, callToAction: true, linkUrl: true, mediaType: true, imageUrl: true, thumbnailUrl: true, spendTotal: true, purchasesTotal: true, purchaseValueTotal: true, firstDay: true, lastDay: true, rawTargeting: true },
    }),
    prisma.metaAdInsightBreakdown.groupBy({ by: ["kind", "key"], where: { clientId }, _sum: { spend: true, purchases: true }, orderBy: { _sum: { spend: "desc" } }, take: 40 }),
    prisma.metaConnection.findUnique({ where: { clientId }, select: { currency: true, timezone: true, accountName: true } }),
    prisma.brandProfile.findUnique({ where: { clientId }, select: { version: true } }),
  ]);
  const [produktCount, variantCount, orderCount] = await Promise.all([
    prisma.shopProduct.count({ where: { clientId } }),
    prisma.shopVariant.count({ where: { clientId } }),
    prisma.shopOrder.count({ where: { clientId } }),
  ]);
  if (!produktCount && !ads.length) throw new Error("Kein Katalog und keine Anzeigen importiert. Erst Shopify und Meta verbinden und den Import laufen lassen.");

  // Gewinn je Anzeige aus dem Tagesreport, letzte 28 Tage
  const bis = await gesternFuer(clientId);
  const von = tagVerschieben(bis, -27);
  let gewinn: BaumZeile[] = [];
  let tageMitReport = 0;
  try {
    const p = await loadProfitabilitaet(clientId, von, bis, { luecken: false });
    gewinn = baumKompakt(p.baum).anzeigen.slice(0, 30);
    tageMitReport = p.tage.length;
  } catch {
    // ohne Reports geht das Profil nur aus Katalog und Anzeigen hervor
  }

  const targetingProben = ads
    .map((a) => a.rawTargeting as { age_min?: number; age_max?: number; genders?: number[]; geo_locations?: { countries?: string[] } } | null)
    .filter((t): t is NonNullable<typeof t> => !!t)
    .slice(0, 8)
    .map((t) => ({ alter: t.age_min || t.age_max ? `${t.age_min ?? "?"} bis ${t.age_max ?? "?"}` : null, geschlecht: t.genders?.length === 1 ? (t.genders[0] === 1 ? "männlich" : "weiblich") : "alle", laender: t.geo_locations?.countries ?? null }));

  const hinweise: string[] = [];
  if (!produktCount) hinweise.push("Es ist kein Shopify-Katalog importiert, Produkte nur aus den Anzeigen ableiten und das unter offeneFragen nennen.");
  if (!ads.length) hinweise.push("Es sind keine Anzeigen importiert, wasLaeuft bleibt leer.");
  if (client.industry) hinweise.push(`Bisher hinterlegte Branche: ${client.industry}.`);
  if (client.targetAudience) hinweise.push(`Bisher hinterlegte Zielgruppe: ${client.targetAudience}.`);

  const bilder: ClaudeImage[] = ads.filter((a) => a.imageUrl).slice(0, 6).map((a) => ({ url: a.imageUrl as string }));

  const { data, usage } = await claudeJSON(
    { agencyId: client.agencyId, clientId, operationType: "brand_profile" },
    {
      system: SYSTEM_MARKENPROFIL,
      user: userMarkenprofil({
        shop: { ...(katalog.shop ?? {}), kundeName: client.name, website: client.website, werbekonto: connection ? { name: connection.accountName, waehrung: connection.currency, zeitzone: connection.timezone } : null },
        produkte: katalog.produkte,
        kollektionen: katalog.kollektionen,
        bestellungen: katalog.bestellungen60d,
        anzeigen: ads.map((a) => ({ adId: a.adId, anzeige: a.name, kampagne: a.campaignName, gruppe: a.adsetName, status: a.status, format: a.mediaType, headline: a.headline, primaryText: a.primaryText?.slice(0, 1500) ?? null, beschreibung: a.description, cta: a.callToAction, ziel: a.linkUrl, werbungGesamt: r2(a.spendTotal), metaKaeufeGesamt: a.purchasesTotal, zeitraum: { von: a.firstDay ? dateAlsTag(a.firstDay) : null, bis: a.lastDay ? dateAlsTag(a.lastDay) : null }, bildLiegtBei: !!a.imageUrl && bilder.some((b) => b.url === a.imageUrl) })),
        zielgruppen: { targetingProben, aufschluesselung: breakdowns.map((b) => ({ art: b.kind, schluessel: b.key, werbung: r2(b._sum.spend), kaeufe: b._sum.purchases })) },
        gewinnJeAnzeige: gewinn,
        hinweise,
      }),
      images: bilder,
      schema: BrandProfileDataSchema,
      effort: "high",
      maxTokens: 12000,
    },
  );

  const inputStats: BrandProfileInputStats = { produkte: produktCount, varianten: variantCount, bestellungen60d: orderCount, anzeigen: ads.length, anzeigenMitBild: ads.filter((a) => a.imageUrl).length, tageMitReport, zeitraum: { von: tageMitReport ? von : null, bis: tageMitReport ? bis : null } };
  const summary = `${data.marke.name}: ${data.marke.nische}. ${data.marke.positionierung} Avatar: ${data.avatar.beschreibung}`;
  const version = (vorhanden?.version ?? 0) + 1;

  await prisma.brandProfile.upsert({
    where: { clientId },
    create: { clientId, version, source: "claude", model: usage.model, summary, data: data as object, inputStats: inputStats as object, costCents: usage.costCents },
    update: { version, source: "claude", model: usage.model, summary, data: data as object, inputStats: inputStats as object, costCents: usage.costCents },
  });
  await spiegleProfil(clientId, data, client);

  return { clientId, version, summary, data, inputStats, usage };
}

/** Schreibt das Profil dorthin, wo die bestehenden Pfade lesen: Styleguide (Status fertig), ClientBrain, Client. */
async function spiegleProfil(clientId: string, d: BrandProfileData, client: { industry: string | null; targetAudience: string | null; businessType: string | null; geoTargeting: unknown }) {
  const zielgruppe = JSON.stringify({ primary: d.avatar.beschreibung, situation: d.avatar.situation, schmerzpunkte: d.avatar.schmerzpunkte, wuensche: d.avatar.wuensche });
  const structured = JSON.stringify({
    tone: d.marke.tonalitaet,
    addressForm: d.marke.ansprache === "unklar" ? null : d.marke.ansprache,
    brandPersonality: d.marke.positionierung,
    keyMessages: [d.marke.markenversprechen, ...d.hooks.slice(0, 5)],
    visualRules: d.bildsprache,
    quelle: "brand_profile",
  });
  const styleguide = {
    positioning: d.marke.positionierung,
    targetAudience: zielgruppe,
    toneOfVoice: d.marke.tonalitaet || "Klar und direkt",
    addressForm: d.marke.ansprache === "unklar" ? null : d.marke.ansprache,
    imageryStyle: d.bildsprache || null,
    brandMission: d.marke.markenversprechen || null,
    structuredData: structured,
    status: "COMPLETED" as const,
  };
  await prisma.styleguide.upsert({
    where: { clientId },
    create: { clientId, ...styleguide, typography: JSON.stringify({}), colors: [] },
    update: styleguide,
  });

  const held = d.produkte.find((p) => p.rolle === "held") ?? d.produkte[0];
  const enrichment: ClientBrainEnrichment = {
    source: "brand_profile",
    coreOffer: d.angebote[0] ? `${d.angebote[0].name}: ${d.angebote[0].beschreibung} (${d.angebote[0].preis})` : held ? `${held.name}: ${held.nutzen}` : undefined,
    tone: d.marke.tonalitaet || undefined,
    positioning: d.marke.positionierung || undefined,
    targetAudience: d.avatar.beschreibung || undefined,
    creativeAngles: d.angles.map((a) => `${a.name}: ${a.beschreibung} (${a.status}, Beleg: ${a.beleg})`),
    topHooks: d.hooks,
    productInsights: d.produkte.slice(0, 8).map((p) => `${p.name} (${p.rolle}${p.preis !== null ? `, ${p.preis} ${d.preisanker.waehrung}` : ""}${p.margeProzent !== null ? `, Marge ${p.margeProzent} %` : ""}): ${p.nutzen}`).join("\n"),
    audienceInsights: [`Schmerzpunkte: ${d.avatar.schmerzpunkte.join("; ")}`, `Wünsche: ${d.avatar.wuensche.join("; ")}`, `Einwände: ${d.avatar.einwaende.join("; ")}`, `Kaufauslöser: ${d.avatar.kaufausloeser.join("; ")}`].join("\n"),
    sampleSize: 3,
  };
  await enrichClientBrain(clientId, enrichment);

  const update: Record<string, unknown> = {};
  if (!client.industry && (d.marke.kategorie || d.marke.nische)) update.industry = d.marke.kategorie || d.marke.nische;
  if (!client.targetAudience && d.avatar.beschreibung) update.targetAudience = d.avatar.beschreibung;
  if (!client.businessType) update.businessType = "ecommerce";
  if (!client.geoTargeting && /^[A-Z]{2}$/.test(d.marke.land.trim())) update.geoTargeting = { countries: [d.marke.land.trim()] };
  if (Object.keys(update).length) await prisma.client.update({ where: { id: clientId }, data: update });
}

// ---------- Morgenlauf ----------

function belegText(b: Beleg): string {
  const zahlen = Object.entries(b.zahlen)
    .filter(([, v]) => v !== null)
    .map(([k, v]) => `${k} ${v}`)
    .join(", ");
  return `[Beleg ${b.zeitraum.von} bis ${b.zeitraum.bis}${b.adIds.length ? `, Anzeigen ${b.adIds.slice(0, 4).join(", ")}` : ""}${zahlen ? `: ${zahlen}` : ""}]`;
}

/** Learnings des Morgenlaufs ins Brain, nach Art sortiert, nur mit hoher oder mittlerer Konfidenz. */
async function learningsInsBrain(clientId: string, learnings: Learning[]) {
  const sicher = learnings.filter((l) => l.konfidenz !== "niedrig");
  if (!sicher.length) return 0;
  const mit = (art: Learning["art"][]) => sicher.filter((l) => art.includes(l.art)).map((l) => `${l.text} ${belegText(l.beleg)}`);
  const kaeufe = sicher.reduce((acc, l) => acc + (l.beleg.zahlen.kaeufe ?? 0), 0);
  const enrichment: ClientBrainEnrichment = {
    source: "morgenlauf",
    winningPatterns: mit(["gewinner_muster"]),
    losingPatterns: mit(["verlierer_muster"]),
    creativeAngles: mit(["angle"]),
    topHooks: mit(["hook"]),
    strategicInsights: mit(["zielgruppe", "funnel", "hypothese"]),
    sampleSize: Math.max(1, Math.round(kaeufe)),
  };
  await enrichClientBrain(clientId, enrichment);
  return sicher.length;
}

/** Urteile abgeschlossener Testrunden als Testergebnis ins Brain (idempotent über die Hypothese). */
async function testrundenInsBrain(clientId: string, t: Testrunden) {
  let n = 0;
  for (const r of t.runden) {
    const urteile = Object.values(r.urteile);
    const gewinner = urteile.filter((u) => u.urteil === "gewinner");
    const verlierer = urteile.filter((u) => u.urteil === "verlierer");
    if (!r.hypothese && !r.learning) continue;
    if (!gewinner.length && !verlierer.length && !r.bis) continue;
    const result = gewinner.length ? "CONFIRMED" : verlierer.length ? "REJECTED" : "INCONCLUSIVE";
    const learning = r.learning || [...gewinner, ...verlierer].map((u) => u.learning).filter(Boolean).join(" ") || r.ergebnis || r.name;
    await recordTestResult(
      clientId,
      {
        hypothesis: r.hypothese || r.name,
        testedAt: (r.bis ?? r.bisGerechnet) + "T00:00:00.000Z",
        result,
        metric: "DB2-Marge",
        variantAMetric: Math.round((r.summe.db2Marge ?? 0) * 1000) / 10,
        variantBMetric: 0,
        sampleSize: r.summe.conversions,
        delta: `${Math.round(r.summe.db2)} Gewinn nach Werbung bei ${Math.round(r.summe.spend)} Werbung`,
        learning: `${learning} (Runde ${r.name}, ${gewinner.length} Gewinner, ${verlierer.length} Verlierer)`,
      },
      "testrunde",
    );
    n++;
  }
  return n;
}

async function warnungenMelden(clientId: string, agencyId: string, clientName: string, tag: string, warnungen: Warnung[]) {
  for (const w of warnungen.slice(0, 5)) {
    await createNotification({
      agencyId,
      clientId,
      type: "morgenbrief_warnung",
      category: w.art === "daten" ? "info" : "warning",
      title: `${clientName}: ${w.art === "verlust" ? "Verlust" : w.art === "stop_loss" ? "Stop-Loss" : w.art === "frequenz" ? "Frequenz" : w.art === "erstattung" ? "Erstattungen" : "Daten"} am ${tag}`,
      message: w.text,
      metadata: { adId: w.adId, kampagne: w.kampagne, tag },
      link: `/api/aktive-brand?brand=${clientId}&weiter=/morgenbrief`,
    }).catch(() => undefined);
  }
}

export interface MorgenlaufOptionen {
  tag?: string;
  /** Vorhandenen Morgenbrief für den Tag neu rechnen */
  force?: boolean;
}

export async function runMorgenlauf(clientId: string, opt: MorgenlaufOptionen = {}): Promise<MorgenlaufErgebnis> {
  const client = await prisma.client.findUniqueOrThrow({ where: { id: clientId }, select: { id: true, name: true, agencyId: true } });
  const tag = opt.tag ?? (await gesternFuer(clientId));
  const leer = (status: MorgenlaufErgebnis["status"], error: string | null = null): MorgenlaufErgebnis => ({ clientId, tag, status, morgenbriefId: null, vorschlaege: 0, learnings: 0, warnungen: 0, costCents: 0, error });

  const vorhanden = await prisma.morgenbrief.findUnique({ where: { clientId_date: { clientId, date: tagAlsDate(tag) } }, select: { id: true, status: true } });
  if (vorhanden?.status === "done" && !opt.force) return { ...leer("schon_da"), morgenbriefId: vorhanden.id };

  const report = await loadTagesreport(clientId, tag);
  if (!report) return leer("kein_report");
  if (!(await isClaudeConfigured(client.agencyId))) return leer("kein_claude");

  // Vorlauf aus dem Kreis (docs/KREIS.md): neue Anzeigen einem Angle zuordnen, Zovany-Testrunden nach
  // dem Fenster beurteilen, Angle-Testbilanz ins Brain. Nur Runden mit Schlüssel zv-… bekommen ein
  // automatisches Urteil; selbst angelegte Runden beurteilt der Mensch. Jeder Schritt ist einzeln
  // abgesichert, der Morgenlauf läuft auch, wenn einer scheitert. Dynamische Imports, weil die
  // Kreis-Dienste ihrerseits aus diesem Modul lesen.
  const vorlaufFehler: string[] = [];
  const fehlerText = (e: unknown) => (e instanceof Error ? e.message : String(e));
  const kreis = await import("@/services/kreis-service");
  const einordnung = await import("@/services/angle-einordnung");
  await einordnung.ordneAnzeigenEin(clientId).catch((e) => vorlaufFehler.push(`Angle-Einordnung: ${fehlerText(e)}`));
  const zvRunden = (await prisma.testrunde.findMany({ where: { clientId, schluessel: { startsWith: "zv-" } }, select: { id: true } })).map((r) => r.id);
  if (zvRunden.length) await kreis.urteileNachFenster(clientId, { nurRunden: zvRunden }).catch((e) => vorlaufFehler.push(`Urteile: ${fehlerText(e)}`));
  await kreis.angleBilanzInsBrain(clientId).catch((e) => vorlaufFehler.push(`Angle-Testbilanz: ${fehlerText(e)}`));

  const [sieben, achtundzwanzig, testrunden, kontext, letzte] = await Promise.all([
    loadProfitabilitaet(clientId, tagVerschieben(tag, -6), tag, { luecken: false }),
    loadProfitabilitaet(clientId, tagVerschieben(tag, -27), tag, { luecken: false }),
    loadTestrunden(clientId),
    kundenKontext(clientId),
    prisma.morgenbrief.findMany({ where: { clientId, status: "done", date: { lt: tagAlsDate(tag) } }, orderBy: { date: "desc" }, take: 3, select: { brief: true, date: true } }),
  ]);

  const hinweise: string[] = [];
  if (report.intraday) hinweise.push("Der Report ist ein Zwischenstand (intraday), der Tag ist noch nicht vollständig.");
  if (sieben.fehlend.length) hinweise.push(`Tage ohne Report in den letzten 7: ${sieben.fehlend.join(", ")}.`);
  if (!kontext.profil) hinweise.push("Ohne Markenprofil bleiben Angle- und Zielgruppen-Learnings vorsichtig.");

  let costCents = 0;
  let auswertung: MorgenAuswertung;
  let model: string | null = null;
  try {
    const res = await claudeJSON(
      { agencyId: client.agencyId, clientId, operationType: "morgenbrief_auswertung" },
      {
        system: [...SYSTEM_AUSWERTUNG, kontext.block],
        user: userAuswertung({
          tag,
          gestern: gesternKompakt(report),
          sieben: { ...baumKompakt(sieben.baum), summe: { werbung: r2(sieben.summe.spend), kaeufe: sieben.summe.nMeta, gewinn: r2(sieben.summe.db2Meta), marge: r2(sieben.summe.db2Marge), ampel: sieben.summe.ampel } },
          achtundzwanzig: { ...baumKompakt(achtundzwanzig.baum), summe: { werbung: r2(achtundzwanzig.summe.spend), kaeufe: achtundzwanzig.summe.nMeta, gewinn: r2(achtundzwanzig.summe.db2Meta), marge: r2(achtundzwanzig.summe.db2Marge), ampel: achtundzwanzig.summe.ampel }, wochen: achtundzwanzig.wochen.map((w) => ({ kw: w.kw, werbung: r2(w.spend), kaeufe: w.nMeta, gewinn: r2(w.db2Meta), marge: r2(w.db2Marge), ampel: w.ampel })) },
          testrunden: testrundenKompakt(testrunden),
          letzteBriefe: letzte.map((b) => `${dateAlsTag(b.date)}: ${b.brief}`),
          hinweise,
        }),
        schema: MorgenAuswertungSchema,
        effort: "medium",
        maxTokens: 10000,
      },
    );
    auswertung = res.data;
    costCents += res.usage.costCents;
    model = res.usage.model;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await prisma.morgenbrief.upsert({
      where: { clientId_date: { clientId, date: tagAlsDate(tag) } },
      create: { clientId, date: tagAlsDate(tag), brief: "", auswertung: {}, learnings: [], warnungen: [], status: "error", error: message },
      update: { status: "error", error: message },
    });
    return leer("error", message);
  }

  const vorlaufHinweis = vorlaufFehler.length ? `Vorlauf: ${vorlaufFehler.join(" | ")}` : null;
  const brief = await prisma.morgenbrief.upsert({
    where: { clientId_date: { clientId, date: tagAlsDate(tag) } },
    create: { clientId, date: tagAlsDate(tag), brief: auswertung.zusammenfassung, auswertung: auswertung as object, learnings: auswertung.learnings as object[], warnungen: auswertung.warnungen as object[], model, costCents, status: "done", error: vorlaufHinweis },
    update: { brief: auswertung.zusammenfassung, auswertung: auswertung as object, learnings: auswertung.learnings as object[], warnungen: auswertung.warnungen as object[], model, costCents, status: "done", error: vorlaufHinweis },
    select: { id: true },
  });

  const [nLearnings] = await Promise.all([learningsInsBrain(clientId, auswertung.learnings), testrundenInsBrain(clientId, testrunden)]);
  await warnungenMelden(clientId, client.agencyId, client.name, tag, auswertung.warnungen);

  // Vorschläge
  let vorschlaege: VorschlagEntwurf[] = [];
  try {
    const offene = await prisma.vorschlag.findMany({ where: { clientId, status: "offen" }, select: { typ: true, titel: true, text: true }, orderBy: { createdAt: "desc" }, take: 20 });
    // Zusatzkontext aus Angle-Bilanz (ohne Venon-Nachladen, das sprengt das Zeitbudget), Testbilanz je Angle und Radar
    const bilanzDienst = await import("@/services/angle-bilanz-service");
    const radarDienst = await import("@/services/radar-service");
    const [angleBilanz, angleTests, radar] = await Promise.all([
      bilanzDienst.angleBilanz(clientId, { venonMax: 0 }).then((b) => bilanzDienst.kompaktAusBilanz(b)).catch(() => null),
      kreis.angleTestbilanz(clientId).catch(() => []),
      radarDienst.radarKompakt(clientId).catch(() => null),
    ]);
    const adIds = [...new Set([...auswertung.anzeigen.map((a) => a.adId), ...auswertung.learnings.flatMap((l) => l.beleg.adIds)].filter((x): x is string => !!x))].slice(0, 20);
    const res = await claudeJSON(
      { agencyId: client.agencyId, clientId, operationType: "morgenbrief_vorschlaege" },
      {
        system: [...SYSTEM_VORSCHLAEGE, kontext.block],
        user: userVorschlaege({
          tag,
          auswertung,
          testrunden: testrundenKompakt(testrunden),
          offeneVorschlaege: offene,
          anzeigenTexte: await anzeigenTexte(clientId, adIds),
          produkte: kontext.profil?.produkte ?? kontext.katalog.produkte.slice(0, 15).map((p) => ({ name: p.name, preis: p.preis, einkaufspreis: p.einkaufspreis, umsatz60d: p.umsatz60d })),
          angleBilanz,
          angleTests: angleTests.length ? angleTests : null,
          radar,
          hinweise: kontext.profil ? [] : ["Es gibt noch kein Markenprofil. Keine Briefs vorschlagen, nur Stop, Skalieren, Testrunden und Warnungen."],
        }),
        schema: MorgenVorschlaegeSchema,
        effort: "high",
        maxTokens: 12000,
      },
    );
    vorschlaege = res.data.vorschlaege.slice(0, MAX_VORSCHLAEGE);
    costCents += res.usage.costCents;
    await prisma.morgenbrief.update({ where: { id: brief.id }, data: { costCents } });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await prisma.morgenbrief.update({ where: { id: brief.id }, data: { error: `Vorschläge fehlgeschlagen: ${message}` } });
  }

  const offeneTitel = new Set((await prisma.vorschlag.findMany({ where: { clientId, status: "offen" }, select: { titel: true } })).map((v) => v.titel.trim().toLowerCase()));
  let gespeichert = 0;
  for (const v of vorschlaege) {
    if (offeneTitel.has(v.titel.trim().toLowerCase())) continue;
    await prisma.vorschlag.create({
      data: {
        clientId,
        morgenbriefId: brief.id,
        date: tagAlsDate(tag),
        typ: v.typ,
        titel: v.titel,
        text: v.text,
        begruendung: v.begruendung,
        beleg: v.beleg || v.brief || v.angle ? ({ ...(v.beleg ?? {}), brief: v.brief ?? undefined, angle: v.angle ?? v.brief?.angle ?? undefined } as object) : undefined,
        hypothese: v.hypothese,
        aufbau: v.aufbau,
        prioritaet: v.prioritaet,
      },
    });
    gespeichert++;
  }

  return { clientId, tag, status: "done", morgenbriefId: brief.id, vorschlaege: gespeichert, learnings: nLearnings, warnungen: auswertung.warnungen.length, costCents, error: null };
}

/** Kunden, für die heute ein Morgenlauf ansteht: aktive Meta-Verbindung, Report für gestern vorhanden, noch kein Morgenbrief. */
export async function clientsFuerMorgenlauf(): Promise<{ id: string; name: string; agencyId: string; tag: string }[]> {
  const clients = await prisma.client.findMany({ where: { metaConnection: { status: "active" } }, select: { id: true, name: true, agencyId: true } });
  const out: { id: string; name: string; agencyId: string; tag: string }[] = [];
  for (const c of clients) {
    const tag = await gesternFuer(c.id);
    const [report, brief] = await Promise.all([
      prisma.dailyReport.findFirst({ where: { clientId: c.id, reportType: "META_SHOPIFY", date: tagAlsDate(tag) }, select: { id: true } }),
      prisma.morgenbrief.findUnique({ where: { clientId_date: { clientId: c.id, date: tagAlsDate(tag) } }, select: { status: true } }),
    ]);
    if (report && brief?.status !== "done") out.push({ ...c, tag });
  }
  return out;
}

// ---------- Ansicht und Entscheidung ----------

function vorschlagAnsicht(v: {
  id: string; date: Date; typ: string; titel: string; text: string; begruendung: string | null; beleg: unknown; hypothese: string | null; aufbau: string | null; prioritaet: number; status: string; uebernommenAls: unknown; entschiedenAt: Date | null;
}): VorschlagAnsicht {
  type GespeicherterBeleg = Beleg & { brief?: VorschlagAnsicht["brief"]; angle?: string; libraryUrl?: string; aktivTage?: number; wettbewerber?: string };
  const beleg = (v.beleg ?? null) as GespeicherterBeleg | null;
  const { brief, angle, ...rest } = beleg ?? ({} as GespeicherterBeleg);
  return {
    id: v.id,
    tag: dateAlsTag(v.date),
    typ: v.typ as VorschlagTyp,
    titel: v.titel,
    text: v.text,
    begruendung: v.begruendung,
    beleg: beleg && beleg.zeitraum ? (rest as Beleg) : null,
    hypothese: v.hypothese,
    aufbau: v.aufbau,
    brief: brief ?? null,
    angle: angle ?? brief?.angle ?? (v.typ === "angle" ? v.titel : null),
    radar: beleg?.libraryUrl ? { wettbewerber: beleg.wettbewerber ?? null, aktivTage: typeof beleg.aktivTage === "number" ? beleg.aktivTage : null, libraryUrl: beleg.libraryUrl } : null,
    prioritaet: v.prioritaet,
    status: v.status as VorschlagAnsicht["status"],
    uebernommenAls: (v.uebernommenAls ?? null) as VorschlagAnsicht["uebernommenAls"],
    entschiedenAt: v.entschiedenAt ? v.entschiedenAt.toISOString() : null,
  };
}

export async function ladeMorgenbriefe(clientId: string, n = 7): Promise<MorgenbriefAnsicht[]> {
  const rows = await prisma.morgenbrief.findMany({ where: { clientId }, orderBy: { date: "desc" }, take: n });
  return rows.map((m) => ({
    id: m.id,
    tag: dateAlsTag(m.date),
    brief: m.brief,
    auswertung: m.auswertung as unknown as MorgenAuswertung,
    learnings: (m.learnings ?? []) as unknown as Learning[],
    warnungen: (m.warnungen ?? []) as unknown as Warnung[],
    model: m.model,
    costCents: m.costCents,
    status: m.status,
    error: m.error,
    createdAt: m.createdAt.toISOString(),
  }));
}

export async function ladeVorschlaege(clientId: string, status: "offen" | "alle" = "offen", n = 50): Promise<VorschlagAnsicht[]> {
  const rows = await prisma.vorschlag.findMany({ where: { clientId, ...(status === "offen" ? { status: "offen" } : {}) }, orderBy: [{ status: "asc" }, { prioritaet: "asc" }, { createdAt: "desc" }], take: n });
  return rows.map(vorschlagAnsicht);
}

export interface Entscheidung {
  als: "testrunde" | "pausieren" | "creative" | "verwerfen" | "erledigt";
  /** Für testrunde: Felder überschreiben, sonst kommen sie aus dem Vorschlag */
  testrunde?: { name?: string; von?: string; bis?: string | null; kampagnen?: string[]; hypothese?: string; aufbau?: string };
  /** Für pausieren: welche Anzeige, sonst die erste aus dem Beleg */
  adId?: string;
  adName?: string;
}

/** Der Mensch entscheidet. Erst hier passiert etwas: Testrunde anlegen oder eine Anzeige zur Pause in die Freigabe geben. */
export async function uebernehmeVorschlag(clientId: string, vorschlagId: string, userId: string, e: Entscheidung): Promise<VorschlagAnsicht> {
  const v = await prisma.vorschlag.findFirst({ where: { id: vorschlagId, clientId } });
  if (!v) throw new Error("Vorschlag nicht gefunden");
  if (v.status !== "offen") throw new Error("Vorschlag ist schon entschieden");
  const beleg = (v.beleg ?? null) as Beleg | null;
  let uebernommenAls: Record<string, string> = {};

  if (e.als === "verwerfen") {
    // nichts weiter
  } else if (e.als === "erledigt") {
    uebernommenAls = { manuell: "erledigt" };
  } else if (e.als === "testrunde") {
    const heute = heuteIn(await zeitzoneFuer(clientId));
    const kampagnen = e.testrunde?.kampagnen ?? [];
    const name = e.testrunde?.name ?? v.titel;
    const schluessel = `${dateAlsTag(v.date)}-${name}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
    const id = await speichereRunde(clientId, {
      schluessel,
      name,
      von: e.testrunde?.von ?? heute,
      bis: e.testrunde?.bis ?? null,
      kampagnen,
      hypothese: e.testrunde?.hypothese ?? v.hypothese ?? v.text,
      aufbau: e.testrunde?.aufbau ?? v.aufbau ?? null,
    });
    uebernommenAls = { testrundeId: id };
  } else if (e.als === "creative") {
    // Brief als Entwurf in die Creatives: Bild entsteht dort (Generieren oder Upload), Freigabe und Meta laufen wie gehabt
    const brief = ((v.beleg ?? null) as { brief?: VorschlagAnsicht["brief"] } | null)?.brief ?? null;
    if (!brief) throw new Error("Dieser Vorschlag hat keinen Brief");
    const funnel = brief.funnel === "kalt" ? "TOFU" : brief.funnel === "warm" ? "MOFU" : "BOFU";
    const creative = await prisma.generatedCreative.create({
      data: {
        clientId,
        source: "manual",
        pillar: brief.angle,
        platform: "Instagram",
        format: brief.format === "video" ? "Video Ad" : brief.format === "karussell" ? "Carousel Ad" : "Single Image Ad",
        mediaType: brief.format === "video" ? "video" : "image",
        imagePrompt: brief.bildidee,
        headline: brief.headline,
        primaryText: brief.primaryText,
        callToAction: "Jetzt kaufen",
        funnelStage: funnel,
        hypothesis: v.hypothese ?? `${brief.angle}: ${brief.hook}`,
        lifecycleStatus: "draft",
        approvalStatus: "not_requested",
      },
      select: { id: true },
    });
    uebernommenAls = { creativeId: creative.id };
  } else if (e.als === "pausieren") {
    const adId = e.adId ?? beleg?.adIds?.[0];
    if (!adId) throw new Error("Keine Anzeige im Beleg, bitte die Anzeige angeben");
    const actionId = await createBrainAction({
      clientId,
      actionType: "PAUSE_AD",
      targetType: "AD",
      targetId: adId,
      targetName: e.adName ?? v.titel,
      reasoning: `${v.text} ${v.begruendung ?? ""}`.trim(),
      dataBasis: beleg ? { zahlen: beleg.zahlen, zeitraum: beleg.zeitraum, adIds: beleg.adIds } : undefined,
      expectedEffect: "Kein weiterer Verlust auf dieser Anzeige",
      confidenceScore: v.prioritaet === 1 ? 80 : 65,
      priority: v.prioritaet === 1 ? "HIGH" : "MEDIUM",
    });
    await approveAction(actionId, userId);
    uebernommenAls = { brainActionId: actionId };
  }

  const row = await prisma.vorschlag.update({
    where: { id: v.id },
    data: { status: e.als === "verwerfen" ? "verworfen" : "uebernommen", uebernommenAls: Object.keys(uebernommenAls).length ? uebernommenAls : undefined, entschiedenAt: new Date(), entschiedenVon: userId },
  });
  return vorschlagAnsicht(row);
}
