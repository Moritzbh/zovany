/**
 * KREIS · Vorschlag → Creative → Meta → Testrunde → Urteil → Brain.
 *
 * - Herkunft: Ein Creative, das aus einem Vorschlag stammt (`Vorschlag.uebernommenAls.creativeId`), bekommt beim
 *   Upload einen Anzeigennamen mit Kennung und Angle (`ZV-ab12cd · Krisenvorsorge · Hook`).
 * - Nach dem Upload (`nachUpload`): `AnzeigenAngle` mit Quelle `vorschlag` und automatisch eine Testrunde über sieben
 *   Tage mit Hypothese und Aufbau aus dem Vorschlag.
 * - Nach dem Fenster (`urteileNachFenster`): Urteil je Anzeige aus den Zahlen der Runde, mit denselben Grenzen wie der
 *   Tagesreport. Menschliche Urteile bleiben unangetastet.
 * - Testbilanz je Angle (`angleTestbilanz`) und als Learning ins Brain (`angleBilanzInsBrain`).
 */
import { prisma } from "@/lib/prisma";
import type { Tagesreport } from "@/types/tagesreport";
import type { ProfitEbene } from "@/types/profitabilitaet";
import type { TestUrteil } from "@/types/testrunden";
import type { VorschlagAnsicht } from "@/types/growth-loop";
import { baumAusReports } from "@/services/profitabilitaet-service";
import { ladeReports, loadTestrunden, speichereRunde } from "@/services/testrunden-service";
import { mergeSettings, tagVerschieben } from "@/services/tagesreport-service";
import { gesternFuer } from "@/services/growth-loop-service";
import { enrichClientBrain } from "@/services/intelligence-layer";
import { ladeProfilAngles, normalisiereAngle } from "@/services/angle-einordnung";
import { SONSTIGES } from "@/lib/prompts/angle-einordnung";

const tagAlsDate = (tag: string): Date => new Date(`${tag}T00:00:00.000Z`);
const dateAlsTag = (d: Date): string => d.toISOString().slice(0, 10);

/** Fenster einer automatisch angelegten Testrunde: Uploadtag plus sieben Tage. */
export const FENSTER_TAGE = 7;
/** Meta erlaubt lange Namen, im Tagesreport und im Ads Manager lesbar bleibt es bis etwa hier. */
const MAX_ANZEIGENNAME = 120;

async function heuteFuer(clientId: string): Promise<string> {
  return tagVerschieben(await gesternFuer(clientId), 1);
}

function kuerze(text: string | null | undefined, max: number): string | null {
  const t = (text ?? "").replace(/\s+/g, " ").trim();
  if (!t) return null;
  if (t.length <= max) return t;
  const schnitt = t.slice(0, max + 1);
  const leer = schnitt.lastIndexOf(" ");
  return `${(leer > max * 0.5 ? schnitt.slice(0, leer) : t.slice(0, max)).replace(/[,.;:!?]+$/, "")}…`;
}

// ---------- Herkunft ----------

export interface Herkunft {
  vorschlagId: string;
  /** Letzte sechs Zeichen der Vorschlags-ID, der Anfang einer cuid ist nur der Zeitstempel */
  kurz: string;
  titel: string;
  angle: string | null;
  hook: string | null;
  hypothese: string | null;
  aufbau: string | null;
  /** Name der Anzeige auf Meta */
  adName: string;
}

type VorschlagBeleg = { angle?: string | null; brief?: VorschlagAnsicht["brief"] } | null;

/** Kurzkennung eines Vorschlags für Anzeigennamen und Testrunden-Schlüssel. */
export function vorschlagKurz(vorschlagId: string): string {
  return vorschlagId.slice(-6).toLowerCase();
}

/** `ZV-ab12cd · Angle · Hook kurz`, ohne Angle `ZV-ab12cd · Titel kurz`. */
export function anzeigenName(h: { kurz: string; angle: string | null; hook: string | null; titel: string }): string {
  const teile = [`ZV-${h.kurz}`];
  if (h.angle) teile.push(kuerze(h.angle, 40) as string);
  const rest = h.hook ?? (h.angle ? null : h.titel);
  const platz = MAX_ANZEIGENNAME - teile.join(" · ").length - 3;
  if (rest && platz > 8) teile.push(kuerze(rest, Math.min(48, platz)) as string);
  return teile.join(" · ").slice(0, MAX_ANZEIGENNAME);
}

/**
 * Stammt das Creative aus einem Vorschlag? Dann Kennung, Angle, Hook und der Anzeigenname für den Upload.
 * Angle: `beleg.angle`, sonst bei Typ `angle` der Titel, sonst der Angle des Briefs, jeweils auf den Namen im
 * Markenprofil gebracht. Kein Angle: null (dann ordnet `ordneAnzeigenEin` die Anzeige später ein).
 */
export async function herkunftFuerCreative(creativeId: string): Promise<Herkunft | null> {
  const v = await prisma.vorschlag.findFirst({
    where: { uebernommenAls: { path: ["creativeId"], equals: creativeId } },
    orderBy: { createdAt: "desc" },
  });
  if (!v) return null;
  const beleg = (v.beleg ?? null) as VorschlagBeleg;
  const brief = beleg?.brief ?? null;
  const profil = (await ladeProfilAngles(v.clientId)) ?? [];
  const roh = beleg?.angle?.trim() || (v.typ === "angle" ? v.titel : null) || brief?.angle || null;
  const angle = normalisiereAngle(roh, profil);
  const hook = brief?.hook?.trim() || (v.typ === "hook" ? v.titel : null) || null;
  const kurz = vorschlagKurz(v.id);
  return {
    vorschlagId: v.id,
    kurz,
    titel: v.titel,
    angle: angle === SONSTIGES ? null : angle,
    hook,
    hypothese: v.hypothese ?? (angle && hook ? `${angle}: ${hook}` : null),
    aufbau: v.aufbau,
    adName: anzeigenName({ kurz, angle: angle === SONSTIGES ? null : angle, hook, titel: v.titel }),
  };
}

// ---------- Nach dem Upload ----------

export interface UploadInfo {
  metaAdId: string;
  metaCampaignId?: string | null;
  /** Name, unter dem die Kampagne angelegt wurde (Rückfall, wenn nichts Genaueres bekannt ist) */
  kampagnenName?: string | null;
  /** Uploadtag JJJJ-MM-TT, Standard heute in der Zeitzone des Kunden */
  tag?: string;
}

export interface NachUploadErgebnis {
  vorschlagId: string;
  angle: string | null;
  angleGespeichert: boolean;
  testrundeId: string;
  kampagne: string | null;
}

/**
 * Name der Kampagne, wie er im Tagesreport stehen wird: zuerst aus dem Meta-Import (aktueller Name bei Meta), dann
 * aus der eigenen Kampagnentabelle, zuletzt der Name, mit dem hochgeladen wurde.
 */
async function kampagnenNameFuer(clientId: string, u: UploadInfo): Promise<string | null> {
  if (u.metaCampaignId) {
    const ad = await prisma.metaAd.findFirst({ where: { clientId, campaignId: u.metaCampaignId }, select: { campaignName: true } });
    if (ad?.campaignName) return ad.campaignName;
    const c = await prisma.campaign.findFirst({ where: { clientId, metaCampaignId: u.metaCampaignId }, select: { name: true }, orderBy: { createdAt: "asc" } });
    if (c?.name) return c.name;
  }
  return u.kampagnenName?.trim() || null;
}

/**
 * Nach erfolgreichem Upload eines Creatives (metaAdId steht). Macht nichts, wenn das Creative nicht aus einem
 * Vorschlag stammt. Schreibt den Angle (Quelle `vorschlag`, überschreibt nur eine Claude-Einordnung) und legt die
 * Testrunde `zv-<kurz>` an; gibt es sie schon (zweites Creative desselben Vorschlags), kommt die Kampagne dazu.
 */
export async function nachUpload(clientId: string, creativeId: string, u: UploadInfo): Promise<NachUploadErgebnis | null> {
  const h = await herkunftFuerCreative(creativeId);
  if (!h) return null;
  const creative = await prisma.generatedCreative.findUnique({ where: { id: creativeId }, select: { mediaType: true, format: true, hypothesis: true } });
  const tag = u.tag ?? (await heuteFuer(clientId));

  let angleGespeichert = false;
  if (h.angle) {
    const vorhanden = await prisma.anzeigenAngle.findUnique({ where: { clientId_adId: { clientId, adId: u.metaAdId } }, select: { quelle: true } });
    if (!vorhanden || vorhanden.quelle === "claude") {
      const format = creative?.mediaType === "video" ? "video" : /carousel|karussell/i.test(creative?.format ?? "") ? "karussell" : "bild";
      const daten = { angle: h.angle, hook: h.hook, format, quelle: "vorschlag", konfidenz: null, begruendung: `Aus Vorschlag „${h.titel}“`, vorschlagId: h.vorschlagId, creativeId };
      await prisma.anzeigenAngle.upsert({ where: { clientId_adId: { clientId, adId: u.metaAdId } }, create: { clientId, adId: u.metaAdId, ...daten }, update: daten });
      angleGespeichert = true;
    }
  }

  const kampagne = await kampagnenNameFuer(clientId, u);
  const schluessel = `zv-${h.kurz}`;
  const bestehend = await prisma.testrunde.findUnique({ where: { clientId_schluessel: { clientId, schluessel } } });
  const alteKampagnen = Array.isArray(bestehend?.kampagnen) ? (bestehend.kampagnen as unknown[]).filter((k): k is string => typeof k === "string") : [];
  const kampagnen = [...new Set([...alteKampagnen, ...(kampagne ? [kampagne] : [])])];
  const testrundeId = await speichereRunde(clientId, {
    schluessel,
    name: bestehend?.name ?? h.titel,
    von: bestehend ? dateAlsTag(bestehend.von) : tag,
    bis: bestehend ? (bestehend.bis ? dateAlsTag(bestehend.bis) : null) : tagVerschieben(tag, FENSTER_TAGE),
    kampagnen,
    hypothese: bestehend?.hypothese ?? h.hypothese ?? creative?.hypothesis ?? null,
    aufbau: bestehend?.aufbau ?? h.aufbau ?? `Neue Anzeige „${h.adName}“${kampagne ? ` in ${kampagne}` : ""}, pausiert hochgeladen am ${tag}. Fenster ${FENSTER_TAGE} Tage ab Upload.`,
    ergebnis: bestehend?.ergebnis ?? null,
    learning: bestehend?.learning ?? null,
    sortierung: bestehend?.sortierung ?? 0,
  });

  // Die Runde am Vorschlag vermerken, damit der Morgenbrief sie zeigt
  const v = await prisma.vorschlag.findUnique({ where: { id: h.vorschlagId }, select: { uebernommenAls: true } });
  const als = (v?.uebernommenAls ?? {}) as Record<string, unknown>;
  if (als.testrundeId !== testrundeId) {
    await prisma.vorschlag.update({ where: { id: h.vorschlagId }, data: { uebernommenAls: { ...als, testrundeId } } });
  }
  return { vorschlagId: h.vorschlagId, angle: h.angle, angleGespeichert, testrundeId, kampagne };
}

// ---------- Urteil nach dem Fenster ----------

const WAEHRUNG_ZEICHEN: Record<string, string> = { EUR: "€", USD: "$", GBP: "£", CHF: "CHF" };

function geld(x: number, waehrung: string, vorzeichen = false): string {
  const z = WAEHRUNG_ZEICHEN[waehrung] ?? waehrung;
  const r = Math.round(x);
  return `${vorzeichen && r > 0 ? "+" : ""}${r.toLocaleString("de-DE")} ${z}`;
}

export interface AutoUrteil {
  urteil: TestUrteil;
  grund: string;
}

/**
 * Urteil aus den Zahlen einer Anzeige in ihrer Runde. Grenzen wie im Tagesreport:
 * - im Plus (DB2 über 0 mit mindestens einem Kauf, dieselbe Regel wie „Anzeigen im Plus“ der Testrunden): gewinner,
 * - Verlust mindestens so groß wie ein Break-even-CPA (`TagesreportSettings.cpaBreakEven`): verlierer. Ohne Kauf
 *   heißt das Werbung über dem Break-even-CPA; mit Käufen, dass ein weiterer Kauf die Anzeige nicht ins Plus gebracht hätte,
 * - sonst offen.
 */
export function urteilAusZahlen(a: Pick<ProfitEbene, "spend" | "conversions" | "db2">, breakEvenCpa: number | null, waehrung = "EUR"): AutoUrteil {
  if (a.db2 > 0 && a.conversions > 0) return { urteil: "gewinner", grund: "im Plus" };
  if (breakEvenCpa && breakEvenCpa > 0 && a.db2 <= -breakEvenCpa) {
    return a.conversions === 0
      ? { urteil: "verlierer", grund: `kein Kauf bei mehr Werbung als ein Break-even-CPA (${geld(breakEvenCpa, waehrung)})` }
      : { urteil: "verlierer", grund: `Verlust größer als ein Break-even-CPA (${geld(breakEvenCpa, waehrung)}), ein weiterer Kauf hätte nicht gereicht` };
  }
  return { urteil: "offen", grund: a.conversions === 0 ? "kein Kauf, Werbung unter dem Break-even-CPA" : "knapp unter null, zu wenig für ein Urteil" };
}

function zahlenText(a: ProfitEbene, waehrung: string): string {
  const teile = [`${geld(a.spend, waehrung)} Werbung`, `${a.conversions} ${a.conversions === 1 ? "Kauf" : "Käufe"}`, `DB2 ${geld(a.db2, waehrung, true)}`];
  if (a.db2Marge !== null && a.conversions > 0) teile.push(`Marge ${Math.round(a.db2Marge * 100)} %`);
  if (a.cpa !== null && a.conversions > 0) teile.push(`CPA ${geld(a.cpa, waehrung)}`);
  return teile.join(", ");
}

export interface UrteilVorschau {
  rundeId: string;
  runde: string;
  adId: string;
  anzeige: string;
  urteil: TestUrteil;
  learning: string;
}

export interface UrteilErgebnis {
  gesetzt: number;
  /** Runden, deren letzter Tag noch keinen vollständigen Tagesreport hat */
  wartenAufReport: number;
  /** Bei `trocken`: was gesetzt würde */
  vorschau?: UrteilVorschau[];
}

/**
 * Für Testrunden mit `bis` vor heute (Zeitzone des Kunden) setzt jede Anzeige mit Werbung, die noch kein Urteil hat,
 * ein Urteil aus den Zahlen der Runde. Das Learning beginnt mit „Automatisch nach Fenster:“. Vorhandene Urteile
 * (vom Menschen oder aus einem früheren Lauf) bleiben, wie sie sind. Runden, deren letzter Tag noch keinen
 * vollständigen Report hat, warten auf den nächsten Lauf.
 */
export async function urteileNachFenster(clientId: string, opt?: { nurRunden?: string[]; trocken?: boolean }): Promise<UrteilErgebnis> {
  const gestern = await gesternFuer(clientId);
  const runden = await prisma.testrunde.findMany({
    where: { clientId, bis: { not: null, lte: tagAlsDate(gestern) }, ...(opt?.nurRunden ? { id: { in: opt.nurRunden } } : {}) },
    include: { urteile: { select: { adId: true } } },
  });
  if (!runden.length) return { gesetzt: 0, wartenAufReport: 0, ...(opt?.trocken ? { vorschau: [] } : {}) };

  const von = runden.reduce((acc, r) => (dateAlsTag(r.von) < acc ? dateAlsTag(r.von) : acc), dateAlsTag(runden[0].von));
  const bis = runden.reduce((acc, r) => (r.bis && dateAlsTag(r.bis) > acc ? dateAlsTag(r.bis) : acc), dateAlsTag(runden[0].bis as Date));
  const reports = await ladeReports(clientId, von, bis);
  const nachTag = new Map<string, Tagesreport>(reports.map((r) => [r.tag, r]));

  let gesetzt = 0;
  let wartenAufReport = 0;
  const vorschau: UrteilVorschau[] = [];
  for (const r of runden) {
    const rVon = dateAlsTag(r.von);
    const rBis = dateAlsTag(r.bis as Date);
    const letzter = nachTag.get(rBis);
    if (!letzter || letzter.intraday) {
      wartenAufReport++;
      continue;
    }
    const kampagnen = new Set(Array.isArray(r.kampagnen) ? (r.kampagnen as unknown[]).filter((k): k is string => typeof k === "string") : []);
    if (!kampagnen.size) continue;
    const imFenster = reports.filter((x) => x.tag >= rVon && x.tag <= rBis);
    const baum = baumAusReports(imFenster, null, (a) => kampagnen.has(a.kampagne));
    const settings = mergeSettings(letzter.settings);
    const waehrung = settings.waehrung || "EUR";
    const hat = new Set(r.urteile.map((u) => u.adId));
    for (const a of baum.flatMap((k) => k.kinder.flatMap((g) => g.kinder))) {
      if (!a.adId || hat.has(a.adId) || a.spend < 0.5) continue;
      const u = urteilAusZahlen(a, settings.cpaBreakEven, waehrung);
      const learning = `Automatisch nach Fenster: ${zahlenText(a, waehrung)} (${rVon} bis ${rBis}). ${u.grund.charAt(0).toUpperCase()}${u.grund.slice(1)}.`;
      if (opt?.trocken) {
        vorschau.push({ rundeId: r.id, runde: r.name, adId: a.adId, anzeige: a.name, urteil: u.urteil, learning });
        continue;
      }
      // create statt upsert: ein Urteil, das inzwischen jemand gesetzt hat, bleibt stehen
      const res = await prisma.testrundeUrteil.createMany({ data: [{ testrundeId: r.id, adId: a.adId, anzeige: a.name, urteil: u.urteil, learning }], skipDuplicates: true });
      gesetzt += res.count;
      hat.add(a.adId);
    }
  }
  return { gesetzt, wartenAufReport, ...(opt?.trocken ? { vorschau } : {}) };
}

// ---------- Testbilanz je Angle ----------

export interface AngleBilanz {
  angle: string;
  /** Anzahl Urteile (Anzeige je Runde) für Anzeigen mit diesem Angle */
  tests: number;
  gewinner: number;
  kandidat: number;
  verlierer: number;
  offen: number;
  spend: number;
  db2: number;
  conversions: number;
  anzeigen: number;
}

/** Angle je Anzeige (`AnzeigenAngle`) mal Urteil je Runde (`TestrundeUrteil`) mal Zahlen der Runde. */
export async function angleTestbilanz(clientId: string): Promise<AngleBilanz[]> {
  const angles = await prisma.anzeigenAngle.findMany({ where: { clientId }, select: { adId: true, angle: true } });
  if (!angles.length) return [];
  const angleVon = new Map(angles.map((a) => [a.adId, a.angle]));
  const t = await loadTestrunden(clientId);
  const bilanz = new Map<string, AngleBilanz & { ids: Set<string> }>();
  for (const r of t.runden) {
    const blaetter = new Map(r.baum.flatMap((k) => k.kinder.flatMap((g) => g.kinder)).filter((a) => a.adId).map((a) => [a.adId as string, a]));
    for (const u of Object.values(r.urteile)) {
      const angle = angleVon.get(u.adId);
      if (!angle) continue;
      const b = bilanz.get(angle) ?? { angle, tests: 0, gewinner: 0, kandidat: 0, verlierer: 0, offen: 0, spend: 0, db2: 0, conversions: 0, anzeigen: 0, ids: new Set<string>() };
      b.tests++;
      b[u.urteil]++;
      const z = blaetter.get(u.adId);
      if (z) {
        b.spend += z.spend;
        b.db2 += z.db2;
        b.conversions += z.conversions;
      }
      b.ids.add(u.adId);
      bilanz.set(angle, b);
    }
  }
  return [...bilanz.values()]
    .map(({ ids, ...b }) => ({ ...b, anzeigen: ids.size, spend: Math.round(b.spend * 100) / 100, db2: Math.round(b.db2 * 100) / 100 }))
    .sort((a, b) => b.tests - a.tests || b.db2 - a.db2);
}

/** Satz fürs Brain, zum Beispiel „Angle Krisenvorsorge: 3 Tests, 2 im Plus, 1 Verlierer, DB2 +412 € bei 1.030 € Werbung“. */
export function bilanzText(b: AngleBilanz, waehrung = "EUR"): string {
  const teile = [`${b.tests} Tests`, `${b.gewinner} im Plus`];
  if (b.kandidat) teile.push(`${b.kandidat} ${b.kandidat === 1 ? "Kandidat" : "Kandidaten"}`);
  if (b.verlierer) teile.push(`${b.verlierer} Verlierer`);
  if (b.offen) teile.push(`${b.offen} offen`);
  return `Angle ${b.angle}: ${teile.join(", ")}, DB2 ${geld(b.db2, waehrung, true)} bei ${geld(b.spend, waehrung)} Werbung`;
}

const normiert = (text: string) => text.toLowerCase().trim().replace(/[.,;:!?"'()[\]{}]/g, "").replace(/\s+/g, " ");

function learningsAus(json: string | null | undefined): { text: string }[] {
  try {
    const arr = JSON.parse(json || "[]") as unknown[];
    return arr.filter((x): x is { text: string } | string => typeof x === "string" || (!!x && typeof (x as { text?: unknown }).text === "string")).map((x) => (typeof x === "string" ? { text: x } : (x as { text: string })));
  } catch {
    return [];
  }
}

/**
 * Schreibt je Angle mit mindestens zwei Tests die Bilanz als Learning ins Brain (`creativeAngles`, Quelle `testrunde`).
 * Unveränderte Bilanz: nichts. Geänderte Bilanz: die alte Fassung desselben Angles fliegt raus, die neue kommt rein,
 * damit das Brain je Angle genau einen Stand hat und die Konfidenz nicht durch tägliches Wiederholen steigt.
 * Gibt die Zahl der geschriebenen Learnings zurück.
 */
export async function angleBilanzInsBrain(clientId: string): Promise<number> {
  const bilanz = (await angleTestbilanz(clientId)).filter((b) => b.tests >= 2 && b.angle.toLowerCase() !== SONSTIGES);
  if (!bilanz.length) return 0;
  const conn = await prisma.metaConnection.findUnique({ where: { clientId }, select: { currency: true } });
  const waehrung = conn?.currency || "EUR";
  let geschrieben = 0;
  for (const b of bilanz) {
    const text = bilanzText(b, waehrung);
    const brain = await prisma.clientBrain.findUnique({ where: { clientId }, select: { creativeAngles: true } });
    const roh = (() => {
      try {
        return JSON.parse(brain?.creativeAngles || "[]") as unknown[];
      } catch {
        return [] as unknown[];
      }
    })();
    const vorhanden = learningsAus(brain?.creativeAngles);
    if (vorhanden.some((l) => normiert(l.text) === normiert(text))) continue;
    const praefix = `angle ${b.angle.toLowerCase()}:`;
    const ohneAlt = roh.filter((x) => {
      const t = typeof x === "string" ? x : (x as { text?: string } | null)?.text;
      return !(typeof t === "string" && t.toLowerCase().startsWith(praefix));
    });
    if (brain && ohneAlt.length !== roh.length) {
      await prisma.clientBrain.update({ where: { clientId }, data: { creativeAngles: JSON.stringify(ohneAlt) } });
    }
    await enrichClientBrain(clientId, { source: "testrunde", creativeAngles: [text], sampleSize: Math.max(1, b.tests) });
    geschrieben++;
  }
  return geschrieben;
}
