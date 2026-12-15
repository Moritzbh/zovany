/**
 * EVENT-KALENDER · Dienst.
 *
 * 1. Markt bestimmen: von Hand festgelegt, sonst aus dem Meta-Spend je Land der letzten 30 Tage, sonst aus dem Land
 *    des Shops, sonst Deutschland. Ein zweites Land zählt mit, wenn es mindestens ein Fünftel des Spends trägt.
 * 2. Termine aus dem Katalog rechnen (Vorjahr, dieses Jahr, nächstes Jahr) und auf zwölf Monate vor und zurück schneiden.
 * 3. Gespeicherte Entscheidungen und eigene Anlässe dazulegen.
 *
 * Die Rechnung selbst liegt in src/lib/event-kalender-logik.ts und wird ohne Datenbank geprüft.
 */
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { plusTage } from "@/config/ecom-anlaesse";
import { CREATIVE_FENSTER_TAGE, MARKT_FENSTER_TAGE, baueKalender, bestimmeMarkt, istStatic, katalogTermin, medianProTag, parseLaender, pruefeKongruenz, videoKennzahlen, type GespeicherterAnlass } from "@/lib/event-kalender-logik";
import { leseZielseite } from "@/lib/zielseite-lesen";
import { Prisma } from "@prisma/client";
import { PlanKonflikt, ladePlan, speicherePlan } from "@/services/kampagnen-board-service";
import { mischeAnlassKampagnen } from "@/lib/event-kalender-logik";
import type { AnlassEingabe, AnlassKampagneEingabe, BrandCreative, BrandDaten, BrandProdukt, EventKalender, KongruenzBegriffe, KongruenzSeite, Markt } from "@/types/event-kalender";

export { eventKalenderMarkdown } from "@/lib/event-kalender-logik";

export class EventKalenderFehler extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

// ── Datenbank ──

const tagVon = (d: Date | null): string | null => (d ? d.toISOString().slice(0, 10) : null);
const alsDatum = (t: string): Date => new Date(`${t}T00:00:00Z`);

function heuteIn(zeitzone: string | null | undefined): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: zeitzone || "Europe/Berlin" }).format(new Date());
  } catch {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(new Date());
  }
}

export async function ladeMarkt(clientId: string, heute?: string): Promise<{ markt: Markt; heute: string }> {
  const [client, shop] = await Promise.all([
    prisma.client.findUnique({ where: { id: clientId }, select: { marktLaender: true } }),
    prisma.shopProfile.findUnique({ where: { clientId }, select: { countryCode: true, timezone: true } }),
  ]);
  const tag = heute ?? heuteIn(shop?.timezone);
  const rows = await prisma.metaAdInsightBreakdown.groupBy({
    by: ["key"],
    where: { clientId, kind: "country", date: { gte: alsDatum(plusTage(tag, -MARKT_FENSTER_TAGE)), lte: alsDatum(tag) } },
    _sum: { spend: true },
  });
  const spendJeLand: Record<string, number> = {};
  for (const r of rows) {
    const land = r.key.trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(land)) continue;
    spendJeLand[land] = (spendJeLand[land] ?? 0) + (r._sum.spend ?? 0);
  }
  return { heute: tag, markt: bestimmeMarkt({ vonHand: parseLaender(client?.marktLaender), spendJeLand, shopLand: shop?.countryCode ?? null }) };
}

async function ladeGespeicherte(clientId: string): Promise<GespeicherterAnlass[]> {
  const rows = await prisma.brandAnlass.findMany({ where: { clientId } });
  return rows.map((r) => ({
    id: r.id,
    schluessel: r.schluessel,
    jahr: r.jahr,
    terminVon: tagVon(r.terminVon)!,
    terminBis: tagVon(r.terminBis)!,
    eigen: r.eigen,
    name: r.name,
    kaufanlass: r.kaufanlass,
    entscheidung: r.entscheidung,
    angebot: r.angebot,
    notiz: r.notiz,
    angebotVon: tagVon(r.angebotVon),
    angebotBis: tagVon(r.angebotBis),
    vorlaufTage: r.vorlaufTage,
    plan: r.plan,
  }));
}

export async function ladeEventKalender(clientId: string, heute?: string): Promise<EventKalender> {
  const [{ markt, heute: tag }, gespeichert, plan, shop] = await Promise.all([
    ladeMarkt(clientId, heute),
    ladeGespeicherte(clientId),
    // ein kaputter Board-Plan darf den Kalender nicht mitreißen
    ladePlan(clientId).catch(() => null),
    prisma.shopProfile.findUnique({ where: { clientId }, select: { currency: true } }),
  ]);
  const brand = await ladeBrandDaten(clientId, tag);
  return baueKalender(tag, markt, gespeichert, { kampagnen: plan?.dokument.kampagnen ?? [], waehrung: shop?.currency, brand });
}

export async function speichereAnlass(clientId: string, e: AnlassEingabe): Promise<string> {
  const felder = {
    ...(e.entscheidung ? { entscheidung: e.entscheidung } : {}),
    ...(e.angebot !== undefined ? { angebot: e.angebot } : {}),
    ...(e.notiz !== undefined ? { notiz: e.notiz } : {}),
    ...(e.angebotVon !== undefined ? { angebotVon: e.angebotVon ? alsDatum(e.angebotVon) : null } : {}),
    ...(e.angebotBis !== undefined ? { angebotBis: e.angebotBis ? alsDatum(e.angebotBis) : null } : {}),
    ...(e.vorlaufTage !== undefined ? { vorlaufTage: e.vorlaufTage } : {}),
    ...(e.plan !== undefined ? { plan: e.plan as unknown as Prisma.InputJsonValue } : {}),
  };

  // eigener Anlass, vorhanden
  if (e.eigenId) {
    const row = await prisma.brandAnlass.findFirst({ where: { id: e.eigenId, clientId, eigen: true } });
    if (!row) throw new EventKalenderFehler("Anlass nicht gefunden", 404);
    const von = e.von ?? tagVon(row.terminVon)!;
    const bis = e.bis === undefined ? tagVon(row.terminBis)! : (e.bis ?? von);
    if (bis < von) throw new EventKalenderFehler("Das Ende liegt vor dem Start");
    await prisma.brandAnlass.update({
      where: { id: row.id },
      data: {
        ...felder,
        ...(e.name ? { name: e.name } : {}),
        ...(e.kaufanlass !== undefined ? { kaufanlass: e.kaufanlass } : {}),
        terminVon: alsDatum(von),
        terminBis: alsDatum(bis),
        jahr: Number(von.slice(0, 4)),
      },
    });
    return row.id;
  }

  // Katalogeintrag
  if (e.schluessel) {
    if (!e.jahr || !e.von) throw new EventKalenderFehler("Jahr und Termin fehlen");
    const t = katalogTermin(e.schluessel, e.jahr, e.von);
    if (!t) throw new EventKalenderFehler("Diesen Termin gibt es im Katalog nicht");
    const row = await prisma.brandAnlass.upsert({
      where: { clientId_schluessel_jahr_terminVon: { clientId, schluessel: e.schluessel, jahr: e.jahr, terminVon: alsDatum(t.von) } },
      create: { clientId, schluessel: e.schluessel, jahr: e.jahr, terminVon: alsDatum(t.von), terminBis: alsDatum(t.bis), ...felder },
      update: felder,
    });
    return row.id;
  }

  // eigener Anlass, neu
  if (!e.name) throw new EventKalenderFehler("Name fehlt");
  if (!e.von) throw new EventKalenderFehler("Termin fehlt");
  const row = await prisma.brandAnlass.create({
    data: {
      clientId,
      schluessel: `eigen-${randomBytes(6).toString("hex")}`,
      jahr: Number(e.von.slice(0, 4)),
      terminVon: alsDatum(e.von),
      terminBis: alsDatum(e.bis ?? e.von),
      eigen: true,
      name: e.name,
      kaufanlass: e.kaufanlass ?? null,
      ...felder,
    },
  });
  return row.id;
}

/** Löst die Kampagnen eines Anlasses von ihm. Sie bleiben als Entwürfe im Kampagnen-Board stehen. */
async function loeseKampagnen(clientId: string, anlassId: string, userId: string | null): Promise<void> {
  for (let versuch = 0; versuch < 2; versuch++) {
    const plan = await ladePlan(clientId);
    if (!plan.dokument.kampagnen.some((k) => k.anlass === anlassId)) return;
    const kampagnen = plan.dokument.kampagnen.map((k) => (k.anlass === anlassId ? { ...k, anlass: null, anlassPhase: null } : k));
    try {
      await speicherePlan(clientId, plan.version, { ...plan.dokument, kampagnen }, userId);
      return;
    } catch (err) {
      if (err instanceof PlanKonflikt && versuch === 0) continue;
      throw err;
    }
  }
}

/** Eigenen Anlass löschen oder die Entscheidung zu einem Katalogtermin zurücksetzen. `id` wie in Anlass.id. */
export async function loescheAnlass(clientId: string, id: string, userId: string | null = null): Promise<void> {
  if (id.startsWith("eigen:")) {
    await loeseKampagnen(clientId, id, userId);
    await prisma.brandAnlass.deleteMany({ where: { clientId, id: id.slice(6), eigen: true } });
    return;
  }
  const [schluessel, jahr, von] = id.split(":");
  if (!schluessel || !/^\d{4}$/.test(jahr ?? "") || !/^\d{4}-\d{2}-\d{2}$/.test(von ?? "")) throw new EventKalenderFehler("Ungültiger Anlass");
  await loeseKampagnen(clientId, id, userId);
  await prisma.brandAnlass.deleteMany({ where: { clientId, schluessel, jahr: Number(jahr), terminVon: alsDatum(von), eigen: false } });
}

export async function speichereMarkt(clientId: string, laender: string[]): Promise<void> {
  const sauber = parseLaender(laender.join(","));
  await prisma.client.update({ where: { id: clientId }, data: { marktLaender: sauber.length ? sauber.join(",") : null } });
}


/**
 * Schreibt die Kampagnen eines Anlasses in den Plan des Kampagnen-Boards (dort sind sie Entwürfe wie alle anderen).
 * Bei einem Versionskonflikt einmal neu lesen und erneut mischen.
 */
export async function speichereAnlassKampagnen(clientId: string, anlassId: string, kampagnen: AnlassKampagneEingabe[], userId: string | null): Promise<void> {
  const shop = await prisma.shopProfile.findUnique({ where: { clientId }, select: { currency: true } });
  const waehrung = (shop?.currency || "EUR").toUpperCase();
  for (let versuch = 0; versuch < 2; versuch++) {
    const plan = await ladePlan(clientId);
    let gemischt;
    try {
      gemischt = mischeAnlassKampagnen(plan.dokument.kampagnen, anlassId, kampagnen, waehrung);
    } catch (err) {
      throw new EventKalenderFehler(err instanceof Error ? err.message : "Die Kampagnen konnten nicht übernommen werden");
    }
    try {
      await speicherePlan(clientId, plan.version, { ...plan.dokument, kampagnen: gemischt }, userId);
      return;
    } catch (err) {
      if (err instanceof PlanKonflikt && versuch === 0) continue;
      if (err instanceof PlanKonflikt) throw new EventKalenderFehler("Das Kampagnen-Board wurde gerade woanders geändert. Bitte noch einmal speichern.", 409);
      throw err;
    }
  }
}

// ── Brand-Daten: Produkte mit Bestand und Abverkauf, Anzeigen mit Zahlen im Fenster ──

const MAX_PRODUKTE = 300;
const MAX_CREATIVES = 40;

export async function ladeBrandDaten(clientId: string, heute: string): Promise<BrandDaten> {
  const von = alsDatum(plusTage(heute, -CREATIVE_FENSTER_TAGE));
  const [produkteRoh, shop, meta, insights, ads, angles] = await Promise.all([
    prisma.shopProduct.findMany({
      where: { clientId, OR: [{ status: "ACTIVE" }, { status: null }] },
      select: { id: true, title: true, handle: true, imageUrl: true, units60d: true, revenue60d: true, priceMin: true, unitCostMin: true, variants: { select: { inventoryQuantity: true } } },
      orderBy: { units60d: "desc" },
      take: MAX_PRODUKTE,
    }),
    prisma.shopifyConnection.findUnique({ where: { clientId }, select: { id: true } }).catch(() => null),
    prisma.metaConnection.findUnique({ where: { clientId }, select: { status: true } }).catch(() => null),
    prisma.metaAdInsightDay.groupBy({
      by: ["adId"],
      where: { clientId, date: { gte: von, lte: alsDatum(heute) } },
      _sum: { spend: true, impressions: true, purchases: true, video3s: true, thruPlays: true, videoP25: true, videoP50: true, videoP75: true, videoP95: true },
    }),
    prisma.metaAd.findMany({ where: { clientId }, select: { adId: true, name: true, mediaType: true, imageUrl: true, effectiveStatus: true, urlTags: true } }),
    prisma.anzeigenAngle.findMany({ where: { clientId }, select: { adId: true, angle: true, hook: true } }),
  ]);

  const produkte: BrandProdukt[] = produkteRoh.map((p) => {
    const mengen = p.variants.map((v) => v.inventoryQuantity).filter((x): x is number => typeof x === "number");
    const bestand = mengen.length ? mengen.reduce((a, b) => a + Math.max(0, b), 0) : null;
    const proTag = p.units60d / 60;
    return {
      id: p.id,
      titel: p.title,
      handle: p.handle,
      bild: p.imageUrl,
      bestand,
      einheiten60: p.units60d,
      proTag,
      reichweiteTage: bestand !== null && proTag > 0 ? bestand / proTag : null,
      umsatz60: p.revenue60d,
      preisMin: p.priceMin,
      ekMin: p.unitCostMin,
    };
  });

  const adInfo = new Map(ads.map((a) => [a.adId, a]));
  const angleInfo = new Map(angles.map((a) => [a.adId, a]));
  const kennungAus = (urlTags: string | null | undefined) => {
    const m = urlTags?.match(/utm_content=([^&]+)/i);
    return m ? decodeURIComponent(m[1]) : null;
  };
  let spendGesamt = 0;
  let spendStatics = 0;
  const creatives: BrandCreative[] = [];
  for (const r of insights) {
    const spend = r._sum.spend ?? 0;
    if (spend <= 0) continue;
    const info = adInfo.get(r.adId);
    spendGesamt += spend;
    if (istStatic(info?.mediaType)) spendStatics += spend;
    const z = {
      impressions: r._sum.impressions ?? 0,
      video3s: r._sum.video3s ?? 0,
      thruPlays: r._sum.thruPlays ?? 0,
      videoP25: r._sum.videoP25 ?? 0,
      videoP50: r._sum.videoP50 ?? 0,
      videoP75: r._sum.videoP75 ?? 0,
      videoP95: r._sum.videoP95 ?? 0,
    };
    const purchases = r._sum.purchases ?? 0;
    creatives.push({
      adId: r.adId,
      name: info?.name ?? r.adId,
      kennung: kennungAus(info?.urlTags),
      mediaType: info?.mediaType ?? null,
      bild: info?.imageUrl ?? null,
      winkel: angleInfo.get(r.adId)?.angle ?? null,
      hook: angleInfo.get(r.adId)?.hook ?? null,
      spend,
      impressions: z.impressions,
      purchases,
      cpa: purchases > 0 ? spend / purchases : null,
      ...videoKennzahlen(z, info?.mediaType === "video"),
      aktiv: info?.effectiveStatus === "ACTIVE",
    });
  }
  // Winner zuerst: Käufe, dann Spend
  creatives.sort((a, b) => b.purchases - a.purchases || b.spend - a.spend);

  return {
    fensterTage: CREATIVE_FENSTER_TAGE,
    produkte,
    medianProTag: medianProTag(produkte),
    creatives: creatives.slice(0, MAX_CREATIVES),
    staticsAnteil: spendGesamt > 0 ? (spendStatics / spendGesamt) * 100 : null,
    spendGesamt,
    shopVerbunden: !!shop || produkte.length > 0,
    metaVerbunden: meta?.status === "active",
  };
}

/** Liest bis zu zehn Zielseiten und prüft, ob die Begriffe des Anlasses dort stehen. */
export async function pruefeZielseiten(urls: string[], begriffe: KongruenzBegriffe): Promise<KongruenzSeite[]> {
  const jetzt = new Date().toISOString();
  return Promise.all(
    urls.slice(0, 10).map(async (url): Promise<KongruenzSeite> => {
      const leer = { gefunden: false, begriff: null, ausschnitt: null };
      const keine = { saleGrund: leer, angebot: leer, frist: leer, knappheit: leer, garantie: leer };
      const seite = await leseZielseite(url, 60_000).catch(() => null);
      if (!seite) return { url, geprueftAm: jetzt, fehler: "Seite nicht lesbar (nur öffentliche HTTPS-Seiten mit HTML)", titel: null, treffer: keine };
      const text = [seite.titel ?? "", seite.beschreibung ?? "", ...seite.ueberschriften, seite.text].join(" \n ");
      return { url: seite.url, geprueftAm: jetzt, fehler: null, titel: seite.titel, treffer: pruefeKongruenz(text, begriffe) };
    }),
  );
}
