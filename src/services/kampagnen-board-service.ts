/**
 * KAMPAGNEN-BOARD · Plan und Werbekonto nebeneinander.
 *
 * Plan: ein Dokument je Kunde (`KampagnenPlan`, Schema `PlanDokumentSchema`), gespeichert mit Versionsschutz.
 * Konto: der Meta-Import (nur gelesen) in `MetaCampaign`, `MetaAdSet`, `MetaAd`, `MetaAdInsightDay`.
 *
 * `baueBoard` gleicht beides beim Lesen ab:
 *  Anzeige   Meta-ID von Hand, sonst utm_content (url_tags oder Ziel-URL) gleich `utmContent ?? kennung`
 *            (ohne Groß/Klein, Leerzeichen egal), sonst Namensanfang „Kennung ·“ bzw. „Kennung “.
 *  Ad Set    Meta-ID von Hand, sonst gleicher Name (Leerzeichen, „·“, „|“ angeglichen), sonst das Ad Set, in dem die
 *            abgeglichenen Anzeigen laufen.
 *  Kampagne  Meta-ID von Hand, sonst gleicher Name, sonst die Kampagne der abgeglichenen Ad Sets und Anzeigen.
 * Kampagnen im Konto, die nicht im Plan stehen: aktive als `quelle: "konto"` im Baum, alle anderen im Archiv.
 *
 * Dynamische utm-Werte von Meta (`{{ad.name}}`, `{{ad.id}}`) werden vor dem Abgleich auf die Anzeige aufgelöst, alle
 * anderen Platzhalter zählen nicht als Kennung.
 *
 * Funnel: jede Zielseite (normalisiert über `funnelSchluessel`: Host, Pfad, `view`) mit den Anzeigen und Kampagnen, die
 * dorthin führen, den Folgeschritten aus `plan.funnels` und dem letzten automatischen Screenshot (`BoardBild`
 * „screenshot:<schluessel>“, aufgenommen von `funnel-screenshot-service.ts`).
 *
 * Nichts wird geschätzt. Fehlende Werte sind null. Gegen Meta wird hier nichts aufgerufen; einzig die Winkel
 * frisch live gegangener Plan-Anzeigen werden als `AnzeigenAngle` (Quelle manuell) eingetragen, damit die
 * Angle-Bilanz sofort rechnet.
 */
import { createHash, randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { seitenNamen } from "@/lib/meta-seiten";
import { libraryUrlFuer } from "@/lib/meta-ad-library";
import { BLOB_HOST, istGrosseVorschauKopie } from "@/lib/meta-vorschau";
import { parseAdLibraryLinks, tageZwischen } from "@/services/radar-service";
import { heuteIn, tagVerschieben } from "@/services/tagesreport-service";
import {
  PlanDokumentSchema,
  type Abgleich,
  type Abweichung,
  type AdSetAnsicht,
  type AnzeigeAnsicht,
  type ArchivZeile,
  type BoardAnsicht,
  type Bucket,
  type Einstellung,
  type EinstellungAnsicht,
  type FunnelAnsicht,
  type FunnelDurchlauf,
  type FunnelLeistung,
  type AnzeigeLeben,
  type KampagneAnsicht,
  type PlanAnzeige,
  type PlanDokument,
  type Vorbild,
  type Zahlen,
  type Zielseite,
} from "@/types/kampagnen-board";

export type BoardZeitraum = "7" | "28" | "seit_start";
export const BOARD_ZEITRAEUME: readonly BoardZeitraum[] = ["7", "28", "seit_start"];

/** Fehler mit HTTP-Status für die Routen. */
export class BoardFehler extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
    this.name = "BoardFehler";
  }
}

/** Der Plan wurde inzwischen von jemand anderem gespeichert. */
export class PlanKonflikt extends BoardFehler {
  constructor(public aktuelleVersion: number) {
    super("Der Plan wurde inzwischen geändert. Bitte neu laden und die Änderung noch einmal machen.", 409);
    this.name = "PlanKonflikt";
  }
}

// ─────────────────────────────── Kleine Helfer (rein, getestet) ───────────────────────────────

type Json = Record<string, unknown>;
const obj = (x: unknown): Json | null => (x && typeof x === "object" && !Array.isArray(x) ? (x as Json) : null);
const arr = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const str = (x: unknown): string | null => (typeof x === "string" && x.trim().length > 0 ? x : null);
const strListe = (x: unknown): string[] => arr(x).filter((e): e is string => typeof e === "string" && e.trim().length > 0);
const num = (x: unknown): number | null => {
  const v = typeof x === "string" ? parseFloat(x) : typeof x === "number" ? x : NaN;
  return Number.isFinite(v) ? v : null;
};
const tag = (d: Date | null | undefined): string | null => (d ? d.toISOString().slice(0, 10) : null);
const iso = (d: Date | null | undefined): string | null => (d ? d.toISOString() : null);
const alsDatum = (t: string): Date => new Date(`${t}T00:00:00.000Z`);
const rund = (x: number, stellen = 2): number => Math.round(x * 10 ** stellen) / 10 ** stellen;

/** Name für den Abgleich: klein, „·“, „|“ und „•“ als Leerzeichen, Leerzeichen zusammengezogen. */
export function normName(s: string | null | undefined): string {
  return (s ?? "").toLowerCase().replace(/[·|•]/g, " ").replace(/\s+/g, " ").trim();
}

/** utm-Wert für den Abgleich: klein, ohne Leerzeichen. */
export function normUtm(s: string | null | undefined): string {
  return (s ?? "").toLowerCase().replace(/\s+/g, "");
}

function queryParams(q: string | null | undefined): URLSearchParams | null {
  if (!q) return null;
  try {
    return new URLSearchParams(q.trim().replace(/^\?/, ""));
  } catch {
    return null;
  }
}

function urlParams(u: string | null | undefined): URLSearchParams | null {
  if (!u) return null;
  try {
    return new URL(u).searchParams;
  } catch {
    return null;
  }
}

const PLATZHALTER = /\{\{\s*([^{}]*?)\s*\}\}/g;

/**
 * Dynamische Werte von Meta in einem utm-Wert auflösen: `{{ad.name}}` wird der Name der Anzeige, `{{ad.id}}` ihre ID.
 * Bleibt ein anderer Platzhalter übrig (`{{adset.name}}`, `{{campaign.name}}`, `{{placement}}` …) oder fehlt der Wert
 * der Anzeige, ist das keine Kennung: null.
 */
export function loeseUtmAuf(wert: string | null | undefined, ad?: { name?: string | null; adId?: string | null } | null): string | null {
  const w = str(wert);
  if (!w) return null;
  if (!w.includes("{") && !w.includes("}")) return w.trim();
  let offen = false;
  const aufgeloest = w.replace(PLATZHALTER, (_, feld: string) => {
    const f = feld.toLowerCase().replace(/\s+/g, "");
    const ersatz = f === "ad.name" ? str(ad?.name) : f === "ad.id" ? str(ad?.adId) : null;
    if (ersatz === null) offen = true;
    return ersatz ?? "";
  });
  if (offen || /[{}]/.test(aufgeloest)) return null;
  return str(aufgeloest)?.trim() ?? null;
}

/**
 * utm_content aus den url_tags des Creatives, sonst aus der Ziel-URL. Dynamische Werte werden über `ad` aufgelöst
 * (`loeseUtmAuf`); ein nicht auflösbarer Platzhalter in den url_tags gibt der Ziel-URL den Vortritt.
 */
export function utmContentAus(
  urlTags: string | null | undefined,
  linkUrl: string | null | undefined,
  ad?: { name?: string | null; adId?: string | null } | null,
): string | null {
  return loeseUtmAuf(queryParams(urlTags)?.get("utm_content"), ad) ?? loeseUtmAuf(urlParams(linkUrl)?.get("utm_content"), ad);
}

/** Beginnt der Anzeigenname mit der Kennung, gefolgt von Leerzeichen, „·“, „|“ oder Ende? */
export function nameBeginntMit(name: string | null | undefined, kennung: string | null | undefined): boolean {
  const n = (name ?? "").trim().toLowerCase();
  const k = (kennung ?? "").trim().toLowerCase();
  if (!k || !n.startsWith(k)) return false;
  const rest = n.slice(k.length);
  return rest === "" || /^[\s·|]/.test(rest);
}

export type MetaStatus = "live" | "pausiert" | "archiviert";
const LIVE_STATI = new Set(["ACTIVE", "IN_PROCESS", "WITH_ISSUES", "PENDING_REVIEW", "PREAPPROVED", "PENDING_BILLING_INFO"]);
const PAUSE_STATI = new Set(["PAUSED", "CAMPAIGN_PAUSED", "ADSET_PAUSED", "DISAPPROVED"]);
const ARCHIV_STATI = new Set(["ARCHIVED", "DELETED"]);
const RANG: Record<MetaStatus, number> = { live: 0, pausiert: 1, archiviert: 2 };

/**
 * effective_status → Board-Status. ACTIVE (auch in Prüfung) ist live, PAUSED/CAMPAIGN_PAUSED/ADSET_PAUSED (und abgelehnt)
 * pausiert, ARCHIVED/DELETED archiviert. Ohne bekannten Status (Stub aus den Tageszahlen, nicht mehr gelistet): archiviert.
 */
export function statusAusMeta(effective: string | null | undefined, konfiguriert?: string | null): MetaStatus {
  const s = (str(effective) ?? str(konfiguriert) ?? "").toUpperCase();
  if (LIVE_STATI.has(s)) return "live";
  if (PAUSE_STATI.has(s)) return "pausiert";
  return "archiviert";
}

const schlechter = (a: MetaStatus, b: MetaStatus): MetaStatus => (RANG[a] >= RANG[b] ? a : b);
const besser = (a: MetaStatus, b: MetaStatus): MetaStatus => (RANG[a] <= RANG[b] ? a : b);

/**
 * Status einer Anzeige aus ihrem eigenen Schalter und dem ihrer Eltern. Der tägliche Import liest Anzeigen nur,
 * wenn sie sich geändert haben; pausiert jemand die Kampagne, bleibt der effektive Status der Anzeige stehen. Die
 * Eltern werden bei jedem Import vollständig gelesen, deshalb zählen sie hier.
 */
export function anzeigenStatus(ad: { status: string; effectiveStatus: string | null }, eltern: MetaStatus | null): MetaStatus {
  const eigen = (ad.status ?? "").toUpperCase();
  if (ARCHIV_STATI.has(eigen)) return "archiviert";
  if (eigen === "PAUSED") return "pausiert";
  if (eltern === null) return statusAusMeta(ad.effectiveStatus, ad.status);
  if (eltern !== "live") return eltern;
  if ((ad.effectiveStatus ?? "").toUpperCase() === "DISAPPROVED") return "pausiert";
  if (eigen === "ACTIVE") return "live";
  return statusAusMeta(ad.effectiveStatus, ad.status);
}

/** Summen einer Anzeige im Zeitraum. */
export interface Summe {
  spend: number;
  impressions: number;
  linkClicks: number;
  kaeufeKlick: number;
  kaeufeView: number;
  umsatzKlick: number;
}

export function zahlenAus(s: Summe, von: string, bis: string): Zahlen {
  return {
    von,
    bis,
    spend: rund(s.spend),
    impressions: s.impressions,
    linkClicks: s.linkClicks,
    kaeufeKlick: s.kaeufeKlick,
    kaeufeView: s.kaeufeView,
    umsatzKlick: rund(s.umsatzKlick),
    cpaKlick: s.kaeufeKlick > 0 ? rund(s.spend / s.kaeufeKlick) : null,
  };
}

/** Summe mehrerer Zahlen; null, wenn keine einzige vorliegt. */
export function addiereZahlen(liste: (Zahlen | null)[], von: string, bis: string): Zahlen | null {
  const da = liste.filter((z): z is Zahlen => !!z);
  if (da.length === 0) return null;
  const s: Summe = { spend: 0, impressions: 0, linkClicks: 0, kaeufeKlick: 0, kaeufeView: 0, umsatzKlick: 0 };
  for (const z of da) {
    s.spend += z.spend;
    s.impressions += z.impressions;
    s.linkClicks += z.linkClicks;
    s.kaeufeKlick += z.kaeufeKlick;
    s.kaeufeView += z.kaeufeView;
    s.umsatzKlick += z.umsatzKlick;
  }
  return zahlenAus(s, von, bis);
}

/** Zielseite aus einer Ziel-URL: Label ist der `view`-Parameter (Shopify-Vorlage), sonst der letzte Pfadteil, sonst der Host. */
export function zielseiteAus(linkUrl: string | null | undefined): Zielseite | null {
  if (!linkUrl) return null;
  try {
    const u = new URL(linkUrl);
    const view = u.searchParams.get("view");
    const teil = u.pathname.split("/").filter(Boolean).pop();
    return { label: view || teil || u.hostname, url: linkUrl };
  } catch {
    return { label: linkUrl, url: linkUrl };
  }
}

export function bildUrlFuer(clientId: string, bildId: string): string {
  return `/api/clients/${clientId}/kampagnen-board/bilder/${bildId}`;
}

// ─────────────────────────────── Bilder aus Meta, Creative-Schlüssel (rein, getestet) ───────────────────────────────

/** Ab dieser Kantenlänge gilt ein Meta-Vorschaubild als groß (der Import fordert 1080 px an, alt sind 64 px) */
export const GROSSE_VORSCHAU_AB = 400;

/** Ablauf einer Meta-CDN-URL: Parameter `oe`, Unix-Sekunden in Hex. null, wenn die URL keinen hat. */
export function metaUrlAblauf(url: string | null | undefined): Date | null {
  const oe = urlParams(url)?.get("oe");
  if (!oe || !/^[0-9a-f]{6,12}$/i.test(oe)) return null;
  return new Date(parseInt(oe, 16) * 1000);
}

/** Noch mindestens fünf Minuten gültig (oder ohne Ablaufdatum)? */
export function metaUrlFrisch(url: string | null | undefined, jetzt = Date.now()): boolean {
  if (!url) return false;
  const ablauf = metaUrlAblauf(url);
  return !ablauf || ablauf.getTime() > jetzt + 5 * 60_000;
}

/** Kantenlänge eines Meta-Vorschaubilds aus `stp` (…_p64x64_… oder …_s1080x1080_…); null, wenn nicht erkennbar. */
export function vorschauKante(url: string | null | undefined): number | null {
  const stp = urlParams(url)?.get("stp");
  const m = stp?.match(/(?:^|_)[ps](\d+)x(\d+)(?:_|$)/);
  return m ? Math.max(Number(m[1]), Number(m[2])) : null;
}

export interface MetaBildQuelle {
  /** Blob-Kopie des vollen Bildes */
  imageUrl: string | null;
  /** Vorschaubild: Blob-Kopie (`vorschau-…` groß, `thumb-…` alt und meist 64 px) oder Meta-URL */
  thumbnailUrl: string | null;
  /** volles Bild bei Meta (adimages bzw. image_url des Creatives), läuft ab */
  imageSourceUrl: string | null;
}

/**
 * Bild einer Meta-Anzeige, schärfstes zuerst: 1 Blob-Kopie (volles Bild, dann großes Vorschaubild), 2 volles Bild bei
 * Meta, 3 großes Vorschaubild bei Meta (ab 400 px oder ohne Größenangabe), 4 kleine Vorschaubilder. Abgelaufene
 * Meta-URLs zählen nicht. `rang` sagt, woher das Bild kommt (1 bis 4), null ohne Bild.
 */
export function metaBild(ad: MetaBildQuelle, jetzt = Date.now()): { url: string; rang: 1 | 2 | 3 | 4 } | null {
  const thumb = str(ad.thumbnailUrl);
  const thumbBlob = !!thumb && thumb.includes(BLOB_HOST);
  if (str(ad.imageUrl)) return { url: ad.imageUrl as string, rang: 1 };
  if (thumb && istGrosseVorschauKopie(thumb)) return { url: thumb, rang: 1 };
  if (str(ad.imageSourceUrl) && metaUrlFrisch(ad.imageSourceUrl, jetzt)) return { url: ad.imageSourceUrl as string, rang: 2 };
  if (thumb && !thumbBlob && metaUrlFrisch(thumb, jetzt) && (vorschauKante(thumb) ?? GROSSE_VORSCHAU_AB) >= GROSSE_VORSCHAU_AB) return { url: thumb, rang: 3 };
  if (thumb && (thumbBlob || metaUrlFrisch(thumb, jetzt))) return { url: thumb, rang: 4 };
  return null;
}

/** Bild einer Meta-Anzeige (siehe `metaBild`). */
export function bildAusMeta(ad: MetaBildQuelle, jetzt = Date.now()): string | null {
  return metaBild(ad, jetzt)?.url ?? null;
}

/**
 * Bild einer Plan-Anzeige mit Treffer im Konto: Blob-Kopie und volles Meta-Bild vor dem Plan-Bild (das Plan-Bild ist oft
 * verkleinert), das Plan-Bild vor Metas Vorschaubildern.
 */
export function bildFuerPlanAnzeige(ad: MetaBildQuelle | null, planBild: string | null, jetzt = Date.now()): string | null {
  const m = ad ? metaBild(ad, jetzt) : null;
  if (m && m.rang <= 2) return m.url;
  return planBild ?? m?.url ?? null;
}

/**
 * Gleiches Creative erkennen: Bild-Hash, sonst Video-ID, sonst Beitrags-ID (effective_object_story_id), sonst Creative-ID.
 * Bei Video-Anzeigen zuerst die Video-ID, weil ihr Bild-Hash nur das Vorschaubild ist.
 */
export function creativeKeyAus(
  ad: { imageHash?: string | null; videoId?: string | null; creativeId?: string | null; mediaType?: string | null },
  beitragsId?: string | null,
): string | null {
  const video = str(ad.videoId) ? `video:${ad.videoId}` : null;
  const hash = str(ad.imageHash) ? `bild:${ad.imageHash}` : null;
  if (ad.mediaType === "video" && video) return video;
  return hash ?? video ?? (str(beitragsId) ? `beitrag:${beitragsId}` : null) ?? (str(ad.creativeId) ? `creative:${ad.creativeId}` : null);
}

/**
 * Creative-Schlüssel einer Plan-Anzeige ohne Treffer: eigenes Bild (BoardBild), sonst die Bild-URL als Hash (16 Zeichen
 * SHA-1), damit der Schlüssel keine Zeichen einer URL enthält.
 */
export function creativeKeyPlan(pa: { bildId?: string | null; bildUrl?: string | null }): string | null {
  if (str(pa.bildId)) return `boardbild:${pa.bildId}`;
  const url = str(pa.bildUrl)?.trim();
  if (url) return `url:${createHash("sha1").update(url).digest("hex").slice(0, 16)}`;
  return null;
}

// ─────────────────────────────── Funnel (rein, getestet) ───────────────────────────────

/** http(s)-URL aus einem Link oder einem Schlüssel ohne Protokoll; andere Schemata (mailto:, ftp://) ergeben null. */
function alsWebUrl(url: string | null | undefined): URL | null {
  const roh = str(url)?.trim();
  if (!roh) return null;
  const schema = roh.match(/^([a-z][a-z0-9+.-]*):/i);
  // „shop.example:443/…“ und „localhost:3000“ sind Host mit Port, „mailto:“ oder „tel:“ ein anderes Schema
  const mitSchema = /^[a-z][a-z0-9+.-]*:\/\//i.test(roh) || (!!schema && !schema[1].includes(".") && schema[1].toLowerCase() !== "localhost");
  try {
    const u = new URL(mitSchema ? roh : `https://${roh}`);
    return (u.protocol === "https:" || u.protocol === "http:") && u.hostname ? u : null;
  } catch {
    return null;
  }
}

/**
 * Zielseite normalisiert: Host (klein, ohne „www.“), Pfad (ohne Schrägstrich am Ende) und der Parameter `view`
 * (Shopify-Vorlage). Protokoll, UTM, fbclid und alle anderen Parameter fallen weg. Beispiel:
 * `klangwerk-shop.example/products/klangwerk-produkt?view=lp-presell`. null ohne gültige http(s)-URL.
 */
export function funnelSchluessel(url: string | null | undefined): string | null {
  const u = alsWebUrl(url);
  if (!u) return null;
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  if (!host) return null;
  const pfad = seitenPfad(u.pathname);
  const view = str(u.searchParams.get("view"))?.trim();
  return `${host}${pfad}${view ? `?view=${encodeURIComponent(view)}` : ""}`;
}

/**
 * Pfad einer Zielseite: dekodiert (`%C2%AE` wird ®), ohne Schrägstrich am Ende. Shopify zeigt dieselbe Produktseite
 * auch unter `/collections/<sammlung>/products/<handle>`, das zählt als `/products/<handle>`.
 */
function seitenPfad(pathname: string): string {
  let pfad = pathname;
  try {
    pfad = decodeURIComponent(pathname);
  } catch {
    // halb kodierte Pfade bleiben, wie sie sind
  }
  pfad = pfad.replace(/^\/collections\/[^/]+(\/products\/)/i, "$1");
  return pfad.replace(/\/+$/, "") || "/";
}

/** Zielseite ohne Tracking: gleicher Host (mit „www.“, falls da), Pfad und nur der Parameter `view`. */
export function funnelUrl(url: string | null | undefined): string | null {
  const u = alsWebUrl(url);
  if (!u || !u.hostname) return null;
  const pfad = encodeURI(seitenPfad(u.pathname));
  const view = str(u.searchParams.get("view"))?.trim();
  return `${u.protocol}//${u.host.toLowerCase()}${pfad}${view ? `?view=${encodeURIComponent(view)}` : ""}`;
}

/** Name des Screenshots einer Zielseite in `BoardBild.name` */
export const screenshotName = (schluessel: string): string => `screenshot:${schluessel}`;
/** Ergebnis des automatischen Funnel-Durchlaufs einer Zielseite (funnel-durchlauf-service) */
export const durchlaufJsonName = (schluessel: string): string => `durchlauf-json:${schluessel}`;

/** Alle gespeicherten Durchläufe eines Kunden, je Zielseite der jüngste */
export async function ladeDurchlaeufe(clientId: string): Promise<Map<string, FunnelDurchlauf>> {
  const out = new Map<string, FunnelDurchlauf>();
  const zeilen = await prisma.boardBild.findMany({ where: { clientId, name: { startsWith: durchlaufJsonName("") } }, select: { daten: true }, orderBy: { createdAt: "desc" } });
  for (const z of zeilen) {
    try {
      const d = JSON.parse(Buffer.from(z.daten).toString("utf8")) as FunnelDurchlauf;
      if (d?.schluessel && Array.isArray(d.schritte) && !out.has(d.schluessel)) out.set(d.schluessel, d);
    } catch {
      // kaputte Zeile überspringen
    }
  }
  return out;
}

/** Plan-Schritte, die ein Durchlauf nie erreicht: alles nach dem Kauf */
const NACH_DEM_KAUF = /(upsell|post.?purchase|nach dem kauf|danke|thank|bestätigung|confirmation|one.?click)/i;

/** Label einer Zielseite ohne Plan-Label: `view`, sonst der letzte Teil des Pfads, auf der Startseite „Startseite“. */
export function funnelLabel(schluessel: string): string {
  const [ohneView, view] = schluessel.split("?view=");
  if (view) return decodeURIComponent(view);
  const i = ohneView.indexOf("/");
  const teile = (i >= 0 ? ohneView.slice(i) : "/").split("/").filter(Boolean);
  return teile.length ? teile[teile.length - 1] : "Startseite";
}

// ─────────────────────────────── Einstellungen prüfen (rein, getestet) ───────────────────────────────

/** Was die Prüfung von einem live Ad Set braucht. */
export interface PruefAdset {
  key: string;
  name: string;
  kampagne: { key: string; name: string; dailyBudget: number | null; lifetimeBudget: number | null; bidStrategy: string | null } | null;
  bucket: Bucket | null;
  /** null: Ad Set nur aus den Anzeigen bekannt, keine Einstellungen gelesen */
  adset: {
    bidStrategy: string | null;
    promotedObject: unknown;
    attributionSpec: unknown;
    targeting: unknown;
    optimizationGoal: string | null;
  } | null;
  anzeigen: { name: string; urlTags: string | null; linkUrl: string | null; advantageCreative: unknown }[];
}

interface IstEintrag {
  objekt: string;
  wert: string;
  passt: boolean | null;
  /** Ad-Set-Keys, an denen eine Abweichung hängt */
  adsetKeys: string[];
}

const setGleich = (a: string[], b: string[]): boolean => {
  const x = new Set(a.map((s) => s.toLowerCase()));
  const y = new Set(b.map((s) => s.toLowerCase()));
  return x.size === y.size && [...x].every((s) => y.has(s));
};

const tageText = (n: number, art: string): string => `${n} ${n === 1 ? "Tag" : "Tage"} ${art}`;
const ATTR_ART: Record<string, string> = { CLICK_THROUGH: "Klick", VIEW_THROUGH: "View", ENGAGED_VIDEO_VIEW: "Engaged View" };

export function attributionText(spec: unknown): string | null {
  const liste = arr(spec).map(obj).filter((e): e is Json => !!e);
  if (liste.length === 0) return null;
  const ordnung = ["CLICK_THROUGH", "VIEW_THROUGH", "ENGAGED_VIDEO_VIEW"];
  return liste
    .map((e) => ({ typ: str(e.event_type) ?? "?", tage: num(e.window_days) ?? 0 }))
    .sort((a, b) => ordnung.indexOf(a.typ) - ordnung.indexOf(b.typ))
    .map((e) => tageText(e.tage, ATTR_ART[e.typ] ?? e.typ))
    .join(", ");
}

function attributionTage(spec: unknown, typ: string): number {
  const e = arr(spec).map(obj).find((x) => x && str(x.event_type) === typ);
  return e ? num(e.window_days) ?? 0 : 0;
}

/** Merkmale, die ein Targeting nicht mehr broad machen. */
export function targetingMerkmale(targeting: unknown): string[] {
  const t = obj(targeting) ?? {};
  const out: string[] = [];
  const zaehle = (liste: unknown, text: string) => {
    const n = arr(liste).length;
    if (n > 0) out.push(`${n} ${text}`);
  };
  zaehle(t.interests, "Interessen");
  zaehle(t.behaviors, "Verhalten");
  zaehle(t.life_events, "Lebensereignisse");
  zaehle(t.custom_audiences, n1(arr(t.custom_audiences).length, "Custom Audience", "Custom Audiences (auch Lookalikes)"));
  let flex = 0;
  for (const f of arr(t.flexible_spec)) for (const v of Object.values(obj(f) ?? {})) flex += arr(v).length;
  if (flex > 0) out.push(`${flex} Merkmale im Detail-Targeting`);
  return out;
}

function n1(n: number, eins: string, mehr: string): string {
  return n === 1 ? eins : mehr;
}

export function ausschluesse(targeting: unknown): string[] {
  const t = obj(targeting) ?? {};
  return arr(t.excluded_custom_audiences)
    .map(obj)
    .filter((e): e is Json => !!e)
    .map((e) => str(e.name) ?? str(e.id) ?? "?");
}

const POSITIONS_FELD: Record<string, string> = {
  facebook: "facebook_positions",
  instagram: "instagram_positions",
  audience_network: "audience_network_positions",
  messenger: "messenger_positions",
  threads: "threads_positions",
};
const PLATTFORM_NAME: Record<string, string> = {
  facebook: "Facebook",
  instagram: "Instagram",
  audience_network: "Audience Network",
  messenger: "Messenger",
  threads: "Threads",
};

export function platzierungen(targeting: unknown): { automatisch: boolean; plattformen: string[]; positionen: string[]; alle: string[]; text: string } {
  const t = obj(targeting) ?? {};
  const plattformen = strListe(t.publisher_platforms);
  if (plattformen.length === 0) return { automatisch: true, plattformen: [], positionen: [], alle: [], text: "automatisch (Advantage+ Platzierungen)" };
  const positionen: string[] = [];
  const alle: string[] = [];
  const teile: string[] = [];
  for (const p of plattformen) {
    const feld = POSITIONS_FELD[p];
    const pos = feld ? strListe(t[feld]) : [];
    if (pos.length === 0) {
      alle.push(p);
      teile.push(`${PLATTFORM_NAME[p] ?? p}: alle`);
    } else {
      positionen.push(...pos);
      teile.push(`${PLATTFORM_NAME[p] ?? p}: ${pos.join(", ")}`);
    }
  }
  return { automatisch: false, plattformen, positionen: [...new Set(positionen)], alle, text: teile.join(" · ") };
}

/** Advantage+ Creative: an, sobald im degrees_of_freedom_spec ein Merkmal OPT_IN steht. null, wenn Meta nichts liefert. */
export function advantageCreativeAn(dof: unknown): { an: boolean; merkmale: string[] } | null {
  const d = obj(dof);
  if (!d) return null;
  const spec = obj(d.creative_features_spec) ?? {};
  const merkmale = Object.entries(spec)
    .filter(([, v]) => str(obj(v)?.enroll_status)?.toUpperCase() === "OPT_IN")
    .map(([k]) => k);
  return { an: merkmale.length > 0, merkmale };
}

export function targetingKurz(targeting: unknown): string | null {
  const t = obj(targeting);
  if (!t) return null;
  const teile: string[] = [];
  const geo = obj(t.geo_locations) ?? {};
  const laender = strListe(geo.countries);
  if (laender.length) teile.push(laender.join(", "));
  else if (arr(geo.regions).length || arr(geo.cities).length || arr(geo.zips).length) teile.push("Regionen");
  const min = num(t.age_min);
  const max = num(t.age_max);
  if (min !== null || max !== null) teile.push(max === null || max >= 65 ? `${min ?? 18}+` : `${min ?? 18} bis ${max}`);
  const merkmale = targetingMerkmale(t);
  teile.push(merkmale.length ? merkmale.join(", ") : "broad");
  if (num(obj(t.targeting_automation)?.advantage_audience) === 1) teile.push("Advantage+ Zielgruppe");
  const aus = ausschluesse(t).length;
  if (aus) teile.push(`${aus} ${aus === 1 ? "Ausschluss" : "Ausschlüsse"}`);
  return teile.join(", ");
}

/** Das Soll einer Einstellung in Worten, für Abweichungen. */
export function sollText(e: Einstellung): string {
  const s = e.soll ?? {};
  switch (e.schluessel) {
    case "ziel":
      return s.event ?? "";
    case "budgetEbene":
      return [s.testing ? `Testing ${s.testing}` : null, s.umsatz ? `Umsatz ${s.umsatz}` : null].filter(Boolean).join(", ");
    case "gebot":
      return s.bidStrategy ?? "";
    case "attribution":
      return [
        s.klickTage !== undefined ? (s.klickTage ? tageText(s.klickTage, "Klick") : "kein Klick") : null,
        s.viewTage !== undefined ? (s.viewTage ? tageText(s.viewTage, "View") : "kein View") : null,
        s.engagedViewTage !== undefined ? (s.engagedViewTage ? tageText(s.engagedViewTage, "Engaged View") : "kein Engaged View") : null,
      ]
        .filter(Boolean)
        .join(", ");
    case "land":
      return (s.laender ?? []).join(", ");
    case "alter":
      return s.alterMax !== undefined ? `${s.alterMin ?? 18} bis ${s.alterMax}` : `ab ${s.alterMin ?? 18}`;
    case "targeting":
      return s.broad ? "broad" : "mit Interessen oder Zielgruppen";
    case "ausschluss":
      return "mindestens eine ausgeschlossene Zielgruppe";
    case "platzierungen":
      return [(s.plattformen ?? []).join(", "), (s.positionen ?? []).join(", ")].filter(Boolean).join(" · ");
    case "advantageCreative":
      return s.aktiv ? "an" : "aus";
    case "utm":
      return (s.pflicht ?? []).join(", ");
    default:
      return "";
  }
}

function hatSoll(e: Einstellung): boolean {
  const s = e.soll;
  if (!s) return false;
  if (e.schluessel === "musik" || e.schluessel === "sonstiges") return false;
  if (e.schluessel === "ausschluss") return s.ausschlussNoetig === true;
  return Object.values(s).some((v) => v !== undefined && v !== null && !(Array.isArray(v) && v.length === 0));
}

/**
 * Prüft einen Punkt gegen alle live Ad Sets (bzw. deren Kampagne und Anzeigen).
 * passt: mindestens ein Objekt geprüft und keins weicht ab; abweichung: mindestens eins weicht ab;
 * nicht_pruefbar: kein Soll oder Meta liefert den Wert nicht; keine_live_daten: nichts live.
 */
export function pruefeEinstellung(e: Einstellung, live: PruefAdset[]): { ansicht: EinstellungAnsicht; abweichungen: Map<string, Abweichung> } {
  const basis = { id: e.id, schluessel: e.schluessel, label: e.label, text: e.text };
  const abweichungen = new Map<string, Abweichung>();
  if (!hatSoll(e)) return { ansicht: { ...basis, status: "nicht_pruefbar", ist: [] }, abweichungen };
  if (live.length === 0) return { ansicht: { ...basis, status: "keine_live_daten", ist: [] }, abweichungen };
  const s = e.soll ?? {};
  const ist: IstEintrag[] = [];
  const ohneDaten = (a: PruefAdset) => ist.push({ objekt: a.name, wert: "keine Einstellungen gelesen", passt: null, adsetKeys: [a.key] });

  switch (e.schluessel) {
    case "ziel":
      for (const a of live) {
        if (!a.adset) {
          ohneDaten(a);
          continue;
        }
        const ev = str(obj(a.adset.promotedObject)?.custom_event_type);
        ist.push({
          objekt: a.name,
          wert: ev ?? `kein Conversion-Event${a.adset.optimizationGoal ? ` (Optimierung ${a.adset.optimizationGoal})` : ""}`,
          passt: ev ? ev.toUpperCase() === (s.event ?? "").toUpperCase() : false,
          adsetKeys: [a.key],
        });
      }
      break;
    case "budgetEbene": {
      const jeKampagne = new Map<string, { k: NonNullable<PruefAdset["kampagne"]>; bucket: Bucket | null; keys: string[] }>();
      for (const a of live) {
        if (!a.kampagne) {
          ist.push({ objekt: a.name, wert: "Kampagne unbekannt", passt: null, adsetKeys: [a.key] });
          continue;
        }
        const x = jeKampagne.get(a.kampagne.key) ?? { k: a.kampagne, bucket: a.bucket, keys: [] };
        x.keys.push(a.key);
        jeKampagne.set(a.kampagne.key, x);
      }
      for (const { k, bucket, keys } of jeKampagne.values()) {
        const ebene = k.dailyBudget || k.lifetimeBudget ? "CBO" : "ABO";
        const soll = bucket === "testing" ? s.testing : bucket === "umsatz" ? s.umsatz : undefined;
        ist.push({
          objekt: k.name,
          wert: soll ? ebene : `${ebene} (kein Soll für ${bucket ? `Bucket ${bucket}` : "Kampagnen außerhalb des Plans"})`,
          passt: soll ? ebene === soll : null,
          adsetKeys: keys,
        });
      }
      break;
    }
    case "gebot":
      for (const a of live) {
        if (!a.adset) {
          ohneDaten(a);
          continue;
        }
        const bs = a.adset.bidStrategy ?? a.kampagne?.bidStrategy ?? null;
        ist.push({
          objekt: a.name,
          wert: bs ?? "LOWEST_COST_WITHOUT_CAP (Meta-Standard, nicht ausdrücklich gesetzt)",
          passt: (bs ?? "LOWEST_COST_WITHOUT_CAP").toUpperCase() === (s.bidStrategy ?? "").toUpperCase(),
          adsetKeys: [a.key],
        });
      }
      break;
    case "attribution":
      for (const a of live) {
        if (!a.adset) {
          ohneDaten(a);
          continue;
        }
        const spec = a.adset.attributionSpec;
        const text = attributionText(spec);
        if (text === null) {
          ist.push({ objekt: a.name, wert: "von Meta nicht geliefert", passt: null, adsetKeys: [a.key] });
          continue;
        }
        const passt =
          (s.klickTage === undefined || attributionTage(spec, "CLICK_THROUGH") === s.klickTage) &&
          (s.viewTage === undefined || attributionTage(spec, "VIEW_THROUGH") === s.viewTage) &&
          (s.engagedViewTage === undefined || attributionTage(spec, "ENGAGED_VIDEO_VIEW") === s.engagedViewTage);
        ist.push({ objekt: a.name, wert: text, passt, adsetKeys: [a.key] });
      }
      break;
    case "land":
      for (const a of live) {
        if (!a.adset) {
          ohneDaten(a);
          continue;
        }
        const geo = obj(obj(a.adset.targeting)?.geo_locations) ?? {};
        const laender = strListe(geo.countries);
        const sonst = ["regions", "cities", "zips", "places", "custom_locations"].filter((k) => arr(geo[k]).length > 0);
        ist.push({
          objekt: a.name,
          wert: [laender.join(", "), sonst.length ? `dazu ${sonst.join(", ")}` : ""].filter(Boolean).join(", ") || "kein Land",
          passt: setGleich(laender, s.laender ?? []) && sonst.length === 0,
          adsetKeys: [a.key],
        });
      }
      break;
    case "alter":
      for (const a of live) {
        if (!a.adset) {
          ohneDaten(a);
          continue;
        }
        const t = obj(a.adset.targeting) ?? {};
        const min = num(t.age_min) ?? 18;
        const max = num(t.age_max) ?? 65;
        ist.push({
          objekt: a.name,
          wert: max >= 65 ? `${min} bis 65+` : `${min} bis ${max}`,
          passt: (s.alterMin === undefined || min === s.alterMin) && (s.alterMax === undefined || max === s.alterMax),
          adsetKeys: [a.key],
        });
      }
      break;
    case "targeting":
      for (const a of live) {
        if (!a.adset) {
          ohneDaten(a);
          continue;
        }
        const merkmale = targetingMerkmale(a.adset.targeting);
        const broad = merkmale.length === 0;
        const aPlus = num(obj(obj(a.adset.targeting)?.targeting_automation)?.advantage_audience) === 1;
        ist.push({
          objekt: a.name,
          wert: `${broad ? "broad" : merkmale.join(", ")}${aPlus ? ", Advantage+ Zielgruppe an" : ""}`,
          passt: broad === (s.broad ?? true),
          adsetKeys: [a.key],
        });
      }
      break;
    case "ausschluss":
      for (const a of live) {
        if (!a.adset) {
          ohneDaten(a);
          continue;
        }
        const aus = ausschluesse(a.adset.targeting);
        ist.push({
          objekt: a.name,
          wert: aus.length ? `${aus.length} ausgeschlossen: ${aus.join(", ")}` : "kein Ausschluss",
          passt: aus.length > 0,
          adsetKeys: [a.key],
        });
      }
      break;
    case "platzierungen":
      for (const a of live) {
        if (!a.adset) {
          ohneDaten(a);
          continue;
        }
        const p = platzierungen(a.adset.targeting);
        const passtPlattform = !s.plattformen?.length || (!p.automatisch && setGleich(p.plattformen, s.plattformen));
        const passtPosition = !s.positionen?.length || (!p.automatisch && p.alle.length === 0 && setGleich(p.positionen, s.positionen));
        ist.push({ objekt: a.name, wert: p.text, passt: passtPlattform && passtPosition, adsetKeys: [a.key] });
      }
      break;
    case "advantageCreative":
      for (const a of live) {
        for (const ad of a.anzeigen) {
          const dof = advantageCreativeAn(ad.advantageCreative);
          if (!dof) {
            ist.push({ objekt: ad.name, wert: "keine Angabe von Meta", passt: null, adsetKeys: [a.key] });
            continue;
          }
          ist.push({
            objekt: ad.name,
            wert: dof.an ? `an: ${dof.merkmale.join(", ")}` : "aus",
            passt: dof.an === (s.aktiv ?? false),
            adsetKeys: [a.key],
          });
        }
      }
      break;
    case "utm":
      for (const a of live) {
        for (const ad of a.anzeigen) {
          const tags = queryParams(ad.urlTags);
          const link = urlParams(ad.linkUrl);
          const fehlt = (s.pflicht ?? []).filter((p) => !str(tags?.get(p)) && !str(link?.get(p)));
          ist.push({
            objekt: ad.name,
            wert: ad.urlTags ?? (link && [...link.keys()].some((k) => k.startsWith("utm_")) ? `in der Ziel-URL: ${ad.linkUrl}` : "keine url_tags"),
            passt: fehlt.length === 0,
            adsetKeys: [a.key],
          });
        }
      }
      break;
    default:
      return { ansicht: { ...basis, status: "nicht_pruefbar", ist: [] }, abweichungen };
  }

  const soll = sollText(e);
  for (const x of ist) {
    if (x.passt !== false) continue;
    for (const k of x.adsetKeys) {
      if (!abweichungen.has(k)) abweichungen.set(k, { schluessel: e.schluessel, label: e.label, soll, ist: x.wert });
    }
  }
  const status: EinstellungAnsicht["status"] = ist.some((x) => x.passt === false)
    ? "abweichung"
    : ist.some((x) => x.passt === true)
      ? "passt"
      : ist.length === 0
        ? "keine_live_daten"
        : "nicht_pruefbar";
  return { ansicht: { ...basis, status, ist: ist.map(({ objekt, wert, passt }) => ({ objekt, wert, passt })) }, abweichungen };
}

// ─────────────────────────────── Plan laden und speichern ───────────────────────────────

export interface GeladenerPlan {
  version: number;
  dokument: PlanDokument;
  geaendertAm: string | null;
  geaendertVon: string | null;
}

function zodText(err: { issues: { path: PropertyKey[]; message: string }[] }): string {
  return err.issues
    .slice(0, 5)
    .map((i) => `${i.path.map(String).join(".") || "Dokument"}: ${i.message}`)
    .join("; ");
}

/** Plan des Kunden; ohne gespeicherten Plan ein leeres Dokument mit Version 0. */
export async function ladePlan(clientId: string): Promise<GeladenerPlan> {
  const row = await prisma.kampagnenPlan.findUnique({ where: { clientId } });
  if (!row) return { version: 0, dokument: PlanDokumentSchema.parse({}), geaendertAm: null, geaendertVon: null };
  const p = PlanDokumentSchema.safeParse(row.data);
  if (!p.success) throw new BoardFehler(`Der gespeicherte Plan ist ungültig: ${zodText(p.error)}`, 500);
  return { version: row.version, dokument: p.data, geaendertAm: row.updatedAt.toISOString(), geaendertVon: row.geaendertVon };
}

/** Doppelte IDs brechen die Schlüssel der Ansicht, deshalb wird so ein Plan abgelehnt. */
function doppelteIds(d: PlanDokument): string[] {
  const out: string[] = [];
  const pruefe = (art: string, ids: string[]) => {
    const seen = new Set<string>();
    for (const id of ids) {
      if (seen.has(id)) out.push(`${art} ${id}`);
      seen.add(id);
    }
  };
  pruefe("Phase", d.phasen.map((x) => x.id));
  pruefe("Kampagne", d.kampagnen.map((x) => x.id));
  pruefe("Ad Set", d.kampagnen.flatMap((k) => k.adsets.map((s) => s.id)));
  pruefe("Anzeige", d.kampagnen.flatMap((k) => k.adsets.flatMap((s) => s.anzeigen.map((a) => a.id))));
  pruefe("Einstellung", d.einstellungen.map((x) => x.id));
  pruefe("Checkpunkt", d.checkliste.map((x) => x.id));
  pruefe("Vorbild", d.vorbilder.map((x) => x.id));
  pruefe("Funnel", d.funnels.map((x) => x.id));
  pruefe("Funnel-Schritt", d.funnels.flatMap((f) => f.schritte.map((x) => x.id)));
  pruefe("Funnel-Zielseite", d.funnels.map((f) => funnelSchluessel(f.schluessel) ?? f.schluessel));
  return out;
}

/** Prüft ein Plan-Dokument gegen das Schema; wirft BoardFehler 400 mit den ersten Fehlern. */
export function pruefePlan(dokument: unknown): PlanDokument {
  const p = PlanDokumentSchema.safeParse(dokument);
  if (!p.success) throw new BoardFehler(`Plan ungültig: ${zodText(p.error)}`, 400);
  const doppelt = doppelteIds(p.data);
  if (doppelt.length) throw new BoardFehler(`Plan ungültig, doppelte IDs: ${doppelt.slice(0, 5).join(", ")}`, 400);
  return p.data;
}

/**
 * Speichert den Plan, wenn `version` die aktuelle ist (0 = noch kein Plan). Sonst PlanKonflikt mit der aktuellen Version.
 * Das Update ist ein bedingtes UPDATE … WHERE version = x, zwei gleichzeitige Speicherungen können sich nicht überschreiben.
 */
export async function speicherePlan(clientId: string, version: number, dokument: unknown, userId: string | null): Promise<{ version: number }> {
  const daten = pruefePlan(dokument) as unknown as Prisma.InputJsonValue;
  const vorhanden = await prisma.kampagnenPlan.findUnique({ where: { clientId }, select: { version: true } });
  if (!vorhanden) {
    if (version !== 0) throw new PlanKonflikt(0);
    try {
      await prisma.kampagnenPlan.create({ data: { clientId, version: 1, data: daten, geaendertVon: userId } });
      return { version: 1 };
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
        const jetzt = await prisma.kampagnenPlan.findUnique({ where: { clientId }, select: { version: true } });
        throw new PlanKonflikt(jetzt?.version ?? 0);
      }
      throw e;
    }
  }
  const res = await prisma.kampagnenPlan.updateMany({
    where: { clientId, version },
    data: { data: daten, version: version + 1, geaendertVon: userId, updatedAt: new Date() },
  });
  if (res.count === 0) {
    const jetzt = await prisma.kampagnenPlan.findUnique({ where: { clientId }, select: { version: true } });
    throw new PlanKonflikt(jetzt?.version ?? 0);
  }
  return { version: version + 1 };
}

// ─────────────────────────────── Bilder ───────────────────────────────

export const BILD_TYPEN = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
export const BILD_MAX_BYTES = 2 * 1024 * 1024;

/** Die ersten Bytes müssen zum angegebenen Typ passen, sonst wird nichts gespeichert. */
function signaturPasst(b: Buffer, mime: string): boolean {
  if (mime === "image/jpeg") return b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  if (mime === "image/png") return b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (mime === "image/gif") return b.length > 6 && (b.subarray(0, 6).toString("ascii") === "GIF87a" || b.subarray(0, 6).toString("ascii") === "GIF89a");
  if (mime === "image/webp") return b.length > 12 && b.subarray(0, 4).toString("ascii") === "RIFF" && b.subarray(8, 12).toString("ascii") === "WEBP";
  return false;
}

export async function speichereBild(clientId: string, e: { daten: Buffer; mime: string; name?: string | null }): Promise<{ bildId: string; url: string }> {
  const mime = (e.mime || "").toLowerCase().split(";")[0].trim();
  if (!(BILD_TYPEN as readonly string[]).includes(mime)) throw new BoardFehler("Nur JPEG, PNG, WebP oder GIF.", 415);
  if (e.daten.length === 0) throw new BoardFehler("Die Datei ist leer.", 400);
  if (e.daten.length > BILD_MAX_BYTES) throw new BoardFehler("Das Bild ist größer als 2 MB.", 413);
  if (!signaturPasst(e.daten, mime)) throw new BoardFehler("Der Inhalt passt nicht zum Bildtyp.", 415);
  const name = e.name ? e.name.replace(/[\r\n]/g, " ").slice(0, 200) : null;
  const bild = await prisma.boardBild.create({
    data: { clientId, name, mime, bytes: e.daten.length, daten: new Uint8Array(e.daten) },
    select: { id: true },
  });
  return { bildId: bild.id, url: bildUrlFuer(clientId, bild.id) };
}

export async function ladeBild(clientId: string, bildId: string): Promise<{ daten: Uint8Array; mime: string; name: string | null } | null> {
  const b = await prisma.boardBild.findFirst({ where: { id: bildId, clientId }, select: { daten: true, mime: true, name: true } });
  return b ? { daten: b.daten, mime: b.mime, name: b.name } : null;
}

// ─────────────────────────────── Vorbilder ───────────────────────────────

export interface VorbildEingabe {
  url?: string | null;
  wettbewerbsAnzeigeId?: string | null;
  notiz?: string | null;
  bildId?: string | null;
}

type WaRow = Prisma.WettbewerbsAnzeigeGetPayload<{ include: { wettbewerber: { select: { name: true } } } }>;

function aktivTageAus(r: WaRow, jetzt = new Date()): number | null {
  if (r.seit) {
    if (r.aktiv) return tageZwischen(r.seit, jetzt);
    return r.bis ? tageZwischen(r.seit, r.bis) : r.aktivTage;
  }
  return r.aktivTage > 0 ? r.aktivTage : null;
}

function texteAus(j: unknown): { bodies: string[]; titles: string[] } {
  const t = obj(j) ?? {};
  return { bodies: strListe(t.bodies), titles: strListe(t.titles) };
}

/**
 * Merkt eine Anzeige als Vorbild im Plan (Version +1). Aus einem Link wird die Ad-Library-ID gelesen (Parser des Radars);
 * liegt die Anzeige im Radar, kommen Texte, Angle, Hook, Format, Laufzeit und Seite von dort. Kein Aufruf nach außen.
 * Ist dieselbe Anzeige schon gemerkt, kommt das vorhandene Vorbild zurück und nichts wird gespeichert.
 */
export async function merkeVorbild(clientId: string, userId: string | null, e: VorbildEingabe): Promise<{ vorbild: Vorbild; version: number; neu: boolean }> {
  const notiz = (e.notiz ?? "").trim().slice(0, 2000);
  let wa: WaRow | null = null;
  let libraryId: string | null = null;
  let url = (e.url ?? "").trim();

  if (e.wettbewerbsAnzeigeId) {
    wa = await prisma.wettbewerbsAnzeige.findFirst({ where: { id: e.wettbewerbsAnzeigeId, clientId }, include: { wettbewerber: { select: { name: true } } } });
    if (!wa) throw new BoardFehler("Diese Anzeige gibt es im Radar nicht.", 404);
    libraryId = wa.libraryId;
    url = wa.libraryUrl;
  } else {
    if (!url) throw new BoardFehler("Link oder Radar-Anzeige fehlt.", 400);
    if (url.length > 2000) throw new BoardFehler("Der Link ist zu lang.", 400);
    const p = parseAdLibraryLinks(url);
    libraryId = p.anzeigen[0]?.libraryId ?? null;
    if (!libraryId) {
      let gueltig = false;
      try {
        const u = new URL(url);
        gueltig = u.protocol === "https:" || u.protocol === "http:";
      } catch {
        gueltig = false;
      }
      if (!gueltig) throw new BoardFehler("Das ist weder ein Link noch eine Ad-Library-ID.", 400);
    }
    if (libraryId) {
      url = libraryUrlFuer(libraryId);
      wa = await prisma.wettbewerbsAnzeige.findUnique({
        where: { clientId_libraryId: { clientId, libraryId } },
        include: { wettbewerber: { select: { name: true } } },
      });
    }
  }

  if (e.bildId) {
    const bild = await prisma.boardBild.findFirst({ where: { id: e.bildId, clientId }, select: { id: true } });
    if (!bild) throw new BoardFehler("Das Bild gibt es nicht.", 400);
  }

  const texte = wa ? texteAus(wa.texte) : { bodies: [], titles: [] };
  const vorbild: Vorbild = {
    id: `v-${randomUUID()}`,
    quelle: e.wettbewerbsAnzeigeId ? "radar" : libraryId ? "ad_library" : "link",
    url,
    libraryId,
    seite: wa?.wettbewerber.name ?? "",
    bildId: e.bildId ?? null,
    bildUrl: null,
    ...(texte.bodies[0] ? { text: texte.bodies[0] } : {}),
    ...(texte.titles[0] ? { headline: texte.titles[0] } : {}),
    ...(wa?.angle ? { angle: wa.angle } : {}),
    ...(wa?.hook ? { hook: wa.hook } : {}),
    ...(wa?.format ? { format: wa.format } : {}),
    aktivTage: wa ? aktivTageAus(wa) : null,
    wettbewerbsAnzeigeId: wa?.id ?? null,
    notiz,
    status: "gemerkt",
    gemerktAm: new Date().toISOString(),
  };

  for (let versuch = 0; versuch < 3; versuch++) {
    const plan = await ladePlan(clientId);
    const doppelt = plan.dokument.vorbilder.find(
      (v) => (libraryId && v.libraryId === libraryId) || (wa && v.wettbewerbsAnzeigeId === wa.id) || (!libraryId && v.url === url),
    );
    if (doppelt) return { vorbild: doppelt, version: plan.version, neu: false };
    const dokument: PlanDokument = { ...plan.dokument, vorbilder: [...plan.dokument.vorbilder, vorbild] };
    try {
      const { version } = await speicherePlan(clientId, plan.version, dokument, userId);
      return { vorbild, version, neu: true };
    } catch (err) {
      if (err instanceof PlanKonflikt && versuch < 2) continue;
      throw err;
    }
  }
  throw new BoardFehler("Plan konnte nicht gespeichert werden.", 409);
}

// ─────────────────────────────── Winkel beim Livegang ───────────────────────────────

/**
 * Trägt den Winkel geplanter Anzeigen, die im Konto aufgetaucht sind, als AnzeigenAngle ein (Quelle manuell).
 * Überschreibt nie eine Zuordnung von Hand oder aus einem Vorschlag, nur eine Einordnung durch Claude. Idempotent.
 */
export async function trageWinkelEin(clientId: string, treffer: { adId: string; winkel: string; hook?: string | null; kennung: string }[]): Promise<number> {
  const liste = treffer.filter((t) => t.winkel.trim().length > 0);
  if (liste.length === 0) return 0;
  const vorhanden = new Map(
    (await prisma.anzeigenAngle.findMany({ where: { clientId, adId: { in: liste.map((t) => t.adId) } }, select: { adId: true, quelle: true } })).map((a) => [a.adId, a.quelle]),
  );
  let n = 0;
  for (const t of liste) {
    const q = vorhanden.get(t.adId);
    if (q && q !== "claude") continue;
    const daten = {
      angle: t.winkel.trim().slice(0, 200),
      hook: t.hook?.trim().slice(0, 200) || null,
      quelle: "manuell",
      konfidenz: null,
      begruendung: `Aus dem Kampagnen-Board (${t.kennung})`,
    };
    await prisma.anzeigenAngle.upsert({
      where: { clientId_adId: { clientId, adId: t.adId } },
      create: { clientId, adId: t.adId, ...daten },
      update: daten,
    });
    n++;
  }
  return n;
}

// ─────────────────────────────── Board bauen ───────────────────────────────

const AD_SELECT = {
  adId: true, adsetId: true, adsetName: true, campaignId: true, campaignName: true, name: true, status: true,
  effectiveStatus: true, createdTime: true, headline: true, primaryText: true, callToAction: true, linkUrl: true,
  imageUrl: true, thumbnailUrl: true, imageSourceUrl: true, urlTags: true, advantageCreative: true,
  mediaType: true, videoUrl: true, videoSourceUrl: true, description: true, imageHash: true, videoId: true, creativeId: true,
} satisfies Prisma.MetaAdSelect;
type AdRow = Prisma.MetaAdGetPayload<{ select: typeof AD_SELECT }>;

interface KRow {
  campaignId: string;
  name: string;
  objective: string | null;
  status: string;
  effectiveStatus: string | null;
  dailyBudget: number | null;
  lifetimeBudget: number | null;
  bidStrategy: string | null;
  startTime: Date | null;
  stopTime: Date | null;
  createdTime: Date | null;
  lebenVon: Date | null;
  lebenBis: Date | null;
  lebenSpend: number | null;
  lebenImpressions: number | null;
  lebenLinkClicks: number | null;
  lebenKaeufeKlick: number | null;
  lebenKaeufeView: number | null;
  lebenStand: Date | null;
  /** nur aus MetaAd bekannt (Import ohne Kampagnenzeile) */
  pseudo: boolean;
}

interface SRow {
  adsetId: string;
  campaignId: string;
  name: string;
  status: string;
  effectiveStatus: string | null;
  dailyBudget: number | null;
  lifetimeBudget: number | null;
  bidStrategy: string | null;
  optimizationGoal: string | null;
  promotedObject: Prisma.JsonValue | null;
  attributionSpec: Prisma.JsonValue | null;
  targeting: Prisma.JsonValue | null;
  startTime: Date | null;
  endTime: Date | null;
  pseudo: boolean;
}

interface Treffer {
  id: string;
  abgleich: Exclude<Abgleich, null>;
}

/** Häufigster Wert, bei Gleichstand der erste. */
function haeufigster<T>(werte: T[]): T | null {
  const zaehler = new Map<T, number>();
  for (const w of werte) zaehler.set(w, (zaehler.get(w) ?? 0) + 1);
  let best: T | null = null;
  let n = 0;
  for (const [w, c] of zaehler) {
    if (c > n) {
      best = w;
      n = c;
    }
  }
  return best;
}

export async function baueBoard(clientId: string, opt: { zeitraum?: BoardZeitraum } = {}): Promise<BoardAnsicht> {
  return (await baueBoardIntern(clientId, { zeitraum: opt.zeitraum, vergangenheit: false })).board;
}

/**
 * Wie `baueBoard`, dazu die beendeten Kampagnen des Kontos (die sonst nur als Zeilen im Archiv stehen) mit voller
 * Struktur: alle Ad Sets und alle Anzeigen, die kein Plan-Element für sich beansprucht, neueste zuerst (wie das Archiv).
 * Für das Whiteboard, das die Kampagnenstruktur wie bei Meta zeigt.
 */
export async function baueBoardMitVergangenheit(
  clientId: string,
  opt: { zeitraum?: BoardZeitraum } = {},
): Promise<{ board: BoardAnsicht; vergangenheit: KampagneAnsicht[] }> {
  return baueBoardIntern(clientId, { zeitraum: opt.zeitraum, vergangenheit: true });
}

async function baueBoardIntern(
  clientId: string,
  opt: { zeitraum?: BoardZeitraum; vergangenheit: boolean },
): Promise<{ board: BoardAnsicht; vergangenheit: KampagneAnsicht[] }> {
  const art: BoardZeitraum = opt.zeitraum ?? "7";
  // Nacheinander statt Promise.all: schont den Verbindungspool (Supabase-Pooler in Dev erlaubt 15)
  const client = await prisma.client.findUnique({ where: { id: clientId }, select: { id: true, name: true } });
  if (!client) throw new BoardFehler("Kunde nicht gefunden", 404);
  const conn = await prisma.metaConnection.findUnique({
    where: { clientId },
    select: { status: true, adAccountId: true, accountName: true, currency: true, timezone: true, lastImportAt: true, importStatus: true, importError: true },
  });
  const plan = await ladePlan(clientId);
  const dok = plan.dokument;
  const tz = conn?.timezone || "Europe/Berlin";

  const kampagnenDb = await prisma.metaCampaign.findMany({
    where: { clientId },
    select: {
      campaignId: true, name: true, objective: true, status: true, effectiveStatus: true, dailyBudget: true, lifetimeBudget: true,
      bidStrategy: true, startTime: true, stopTime: true, createdTime: true, lebenVon: true, lebenBis: true, lebenSpend: true,
      lebenImpressions: true, lebenLinkClicks: true, lebenKaeufeKlick: true, lebenKaeufeView: true, lebenStand: true,
    },
  });
  const adsetsDb = await prisma.metaAdSet.findMany({
    where: { clientId },
    select: {
      adsetId: true, campaignId: true, name: true, status: true, effectiveStatus: true, dailyBudget: true, lifetimeBudget: true,
      bidStrategy: true, optimizationGoal: true, promotedObject: true, attributionSpec: true, targeting: true, startTime: true, endTime: true,
    },
  });
  const adsDb: AdRow[] = await prisma.metaAd.findMany({ where: { clientId }, select: AD_SELECT });
  const angles = new Map(
    (await prisma.anzeigenAngle.findMany({ where: { clientId }, select: { adId: true, angle: true, hook: true, quelle: true } })).map((a) => [a.adId, a]),
  );
  // Beitrags-ID nur für Anzeigen ohne Bild-Hash und Video-ID (Creative-Schlüssel), ohne die ganze Rohantwort zu laden
  const beitragJeAd = new Map(
    (
      await prisma.$queryRaw<{ adId: string; beitrag: string | null }[]>`
        SELECT "adId" AS "adId", "rawCreative"->'creative'->>'effective_object_story_id' AS "beitrag"
        FROM "MetaAd"
        WHERE "clientId" = ${clientId} AND "imageHash" IS NULL AND "videoId" IS NULL AND "rawCreative" IS NOT NULL
      `
    )
      .filter((r) => !!r.beitrag)
      .map((r) => [r.adId, r.beitrag]),
  );
  // Absender je Anzeige: Seiten-ID aus dem Creative, sonst der erste Teil der Beitrags-ID („<Seite>_<Beitrag>“)
  const seiteJeAd = new Map(
    (
      await prisma.$queryRaw<{ adId: string; seite: string | null }[]>`
        SELECT "adId" AS "adId",
          COALESCE(
            "objectStorySpec"->>'page_id',
            split_part("rawCreative"->'creative'->>'effective_object_story_id', '_', 1)
          ) AS "seite"
        FROM "MetaAd"
        WHERE "clientId" = ${clientId}
      `
    )
      .filter((r) => !!r.seite && /^\d+$/.test(r.seite))
      .map((r) => [r.adId, r.seite as string]),
  );
  const seitenName = await seitenNamen(clientId, seiteJeAd.values());
  const seiteVon = (adId: string): AnzeigeAnsicht["seite"] => {
    const id = seiteJeAd.get(adId);
    return id ? { id, name: seitenName.get(id) ?? null } : null;
  };
  const screenshots = new Map<string, { id: string; stand: string }>();
  for (const b of await prisma.boardBild.findMany({
    where: { clientId, name: { startsWith: screenshotName("") } },
    select: { id: true, name: true, createdAt: true },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  })) {
    const schluessel = (b.name ?? "").slice(screenshotName("").length);
    if (schluessel && !screenshots.has(schluessel)) screenshots.set(schluessel, { id: b.id, stand: b.createdAt.toISOString() });
  }

  // ── Zeitraum ──
  const heute = heuteIn(tz);
  const heuteDaten = await prisma.metaAdInsightDay.findFirst({ where: { clientId, date: alsDatum(heute) }, select: { id: true } });
  const bis = heuteDaten ? heute : tagVerschieben(heute, -1);
  let von: string;
  if (art === "seit_start") {
    const erster = await prisma.metaAdInsightDay.aggregate({ where: { clientId }, _min: { date: true } });
    const t = tag(erster._min.date);
    von = t && t <= bis ? t : bis;
  } else {
    von = tagVerschieben(bis, -(Number(art) - 1));
  }
  const summen = await prisma.metaAdInsightDay.groupBy({
    by: ["adId"],
    where: { clientId, date: { gte: alsDatum(von), lte: alsDatum(bis) } },
    _sum: { spend: true, impressions: true, linkClicks: true, purchases: true, purchasesView: true, purchaseValue: true },
  });
  const zahlenJeAd = new Map<string, Zahlen>();
  for (const s of summen) {
    zahlenJeAd.set(
      s.adId,
      zahlenAus(
        {
          spend: s._sum.spend ?? 0,
          impressions: s._sum.impressions ?? 0,
          linkClicks: s._sum.linkClicks ?? 0,
          kaeufeKlick: s._sum.purchases ?? 0,
          kaeufeView: s._sum.purchasesView ?? 0,
          umsatzKlick: s._sum.purchaseValue ?? 0,
        },
        von,
        bis,
      ),
    );
  }
  // Ganze Laufzeit je Anzeige, für das Ergebnis je Funnel (alle Tage mit Spend)
  const lebenJeAd = new Map<string, Omit<FunnelLeistung, "cpa"> & { impressions: number }>();
  for (const s of await prisma.metaAdInsightDay.groupBy({
    by: ["adId"],
    where: { clientId, spend: { gt: 0 } },
    _sum: { spend: true, impressions: true, linkClicks: true, landingPageViews: true, addToCart: true, initiateCheckout: true, purchases: true, purchaseValue: true },
    _min: { date: true },
    _max: { date: true },
  })) {
    lebenJeAd.set(s.adId, {
      von: tag(s._min.date),
      bis: tag(s._max.date),
      spend: s._sum.spend ?? 0,
      impressions: s._sum.impressions ?? 0,
      linkClicks: s._sum.linkClicks ?? 0,
      landingPageViews: s._sum.landingPageViews ?? 0,
      addToCart: s._sum.addToCart ?? 0,
      initiateCheckout: s._sum.initiateCheckout ?? 0,
      kaeufe: s._sum.purchases ?? 0,
      umsatz: s._sum.purchaseValue ?? 0,
    });
  }
  const letzteSpendTage = new Map(
    (
      await prisma.$queryRaw<{ campaignId: string; letzter: Date }[]>`
        SELECT m."campaignId" AS "campaignId", MAX(d."date") AS "letzter"
        FROM "MetaAdInsightDay" d JOIN "MetaAd" m ON m."id" = d."metaAdId"
        WHERE d."clientId" = ${clientId} AND d."spend" > 0
        GROUP BY m."campaignId"
      `
    ).map((r) => [r.campaignId, tag(r.letzter)]),
  );
  const anzeigenJeKampagne = new Map(
    (await prisma.metaAd.groupBy({ by: ["campaignId"], where: { clientId }, _count: { _all: true } })).map((r) => [r.campaignId, r._count._all]),
  );

  // ── Konto als Baum: Kampagnen, Ad Sets, Anzeigen; fehlende Eltern aus den Anzeigen (pseudo) ──
  const kampagnen = new Map<string, KRow>(kampagnenDb.map((k) => [k.campaignId, { ...k, pseudo: false }]));
  const adsets = new Map<string, SRow>(adsetsDb.map((a) => [a.adsetId, { ...a, pseudo: false }]));
  for (const ad of adsDb) {
    if (ad.campaignId && !kampagnen.has(ad.campaignId)) {
      kampagnen.set(ad.campaignId, {
        campaignId: ad.campaignId, name: ad.campaignName || ad.campaignId, objective: null, status: "UNKNOWN", effectiveStatus: null,
        dailyBudget: null, lifetimeBudget: null, bidStrategy: null, startTime: null, stopTime: null, createdTime: null, lebenVon: null,
        lebenBis: null, lebenSpend: null, lebenImpressions: null, lebenLinkClicks: null, lebenKaeufeKlick: null, lebenKaeufeView: null,
        lebenStand: null, pseudo: true,
      });
    }
    if (ad.adsetId && !adsets.has(ad.adsetId)) {
      adsets.set(ad.adsetId, {
        adsetId: ad.adsetId, campaignId: ad.campaignId, name: ad.adsetName || ad.adsetId, status: "UNKNOWN", effectiveStatus: null,
        dailyBudget: null, lifetimeBudget: null, bidStrategy: null, optimizationGoal: null, promotedObject: null, attributionSpec: null,
        targeting: null, startTime: null, endTime: null, pseudo: true,
      });
    }
  }
  const adsJeAdset = new Map<string, AdRow[]>();
  for (const ad of adsDb) adsJeAdset.set(ad.adsetId, [...(adsJeAdset.get(ad.adsetId) ?? []), ad]);
  const adsetsJeKampagne = new Map<string, SRow[]>();
  for (const s of adsets.values()) adsetsJeKampagne.set(s.campaignId, [...(adsetsJeKampagne.get(s.campaignId) ?? []), s]);
  const adsById = new Map(adsDb.map((a) => [a.adId, a]));

  // Status: echte Eltern zählen, pseudo Eltern nehmen den besten Status ihrer Anzeigen
  const kStatus = new Map<string, MetaStatus>();
  for (const k of kampagnen.values()) if (!k.pseudo) kStatus.set(k.campaignId, statusAusMeta(k.effectiveStatus, k.status));
  const sStatus = new Map<string, MetaStatus>();
  for (const s of adsets.values()) {
    if (s.pseudo) continue;
    const eigen = statusAusMeta(s.effectiveStatus, s.status);
    const k = kStatus.get(s.campaignId);
    sStatus.set(s.adsetId, k ? schlechter(k, eigen) : eigen);
  }
  const adStatus = new Map<string, MetaStatus>();
  for (const ad of adsDb) {
    const eltern = sStatus.get(ad.adsetId) ?? kStatus.get(ad.campaignId) ?? null;
    adStatus.set(ad.adId, anzeigenStatus(ad, eltern));
  }
  for (const s of adsets.values()) {
    if (!s.pseudo) continue;
    const st = (adsJeAdset.get(s.adsetId) ?? []).map((a) => adStatus.get(a.adId) ?? "archiviert");
    sStatus.set(s.adsetId, st.length ? st.reduce(besser) : "archiviert");
  }
  for (const k of kampagnen.values()) {
    if (!k.pseudo) continue;
    const st = (adsetsJeKampagne.get(k.campaignId) ?? []).map((s) => sStatus.get(s.adsetId) ?? "archiviert");
    kStatus.set(k.campaignId, st.length ? st.reduce(besser) : "archiviert");
  }
  const kSt = (id: string): MetaStatus => kStatus.get(id) ?? "archiviert";
  const sSt = (id: string): MetaStatus => sStatus.get(id) ?? "archiviert";
  const aSt = (id: string): MetaStatus => adStatus.get(id) ?? "archiviert";
  const zeitVon = (d: Date | null) => (d ? d.getTime() : Number.MAX_SAFE_INTEGER);

  // ── Abgleich ──
  const genutztK = new Set<string>();
  const genutztS = new Set<string>();
  const genutztA = new Set<string>();
  const kTreffer = new Map<string, Treffer>();
  const sTreffer = new Map<string, Treffer>();
  const aTreffer = new Map<string, Treffer>();

  // 1 Kampagnen von Hand oder über den Namen
  for (const pk of dok.kampagnen) {
    if (pk.metaCampaignId && kampagnen.has(pk.metaCampaignId) && !genutztK.has(pk.metaCampaignId)) {
      kTreffer.set(pk.id, { id: pk.metaCampaignId, abgleich: "manuell" });
      genutztK.add(pk.metaCampaignId);
      continue;
    }
    const kandidaten = [...kampagnen.values()]
      .filter((k) => !genutztK.has(k.campaignId) && normName(k.name) === normName(pk.name))
      .sort((a, b) => RANG[kSt(a.campaignId)] - RANG[kSt(b.campaignId)] || zeitVon(b.createdTime) - zeitVon(a.createdTime));
    if (kandidaten[0]) {
      kTreffer.set(pk.id, { id: kandidaten[0].campaignId, abgleich: "name" });
      genutztK.add(kandidaten[0].campaignId);
    }
  }
  // 2 Ad Sets von Hand oder über den Namen (zuerst in der eigenen Kampagne)
  for (const pk of dok.kampagnen) {
    const kId = kTreffer.get(pk.id)?.id ?? null;
    for (const ps of pk.adsets) {
      if (ps.metaAdsetId && adsets.has(ps.metaAdsetId) && !genutztS.has(ps.metaAdsetId)) {
        sTreffer.set(ps.id, { id: ps.metaAdsetId, abgleich: "manuell" });
        genutztS.add(ps.metaAdsetId);
        continue;
      }
      const kandidaten = [...adsets.values()]
        .filter((s) => !genutztS.has(s.adsetId) && normName(s.name) === normName(ps.name))
        .sort((a, b) => (a.campaignId === kId ? 0 : 1) - (b.campaignId === kId ? 0 : 1) || RANG[sSt(a.adsetId)] - RANG[sSt(b.adsetId)]);
      if (kandidaten[0]) {
        sTreffer.set(ps.id, { id: kandidaten[0].adsetId, abgleich: "name" });
        genutztS.add(kandidaten[0].adsetId);
      }
    }
  }
  // 3 Anzeigen: von Hand, utm_content, Namensanfang
  const utmJeAd = new Map(adsDb.map((a) => [a.adId, normUtm(utmContentAus(a.urlTags, a.linkUrl, a))]));
  for (const pk of dok.kampagnen) {
    const kId = kTreffer.get(pk.id)?.id ?? null;
    for (const ps of pk.adsets) {
      const sId = sTreffer.get(ps.id)?.id ?? null;
      const rang = (a: AdRow) => [a.adsetId === sId ? 0 : 1, a.campaignId === kId ? 0 : 1, RANG[aSt(a.adId)], zeitVon(a.createdTime)];
      const vergleiche = (a: AdRow, b: AdRow) => {
        const x = rang(a);
        const y = rang(b);
        for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i];
        return 0;
      };
      for (const pa of ps.anzeigen) {
        if (pa.metaAdId && adsById.has(pa.metaAdId) && !genutztA.has(pa.metaAdId)) {
          aTreffer.set(pa.id, { id: pa.metaAdId, abgleich: "manuell" });
          genutztA.add(pa.metaAdId);
          continue;
        }
        const utm = normUtm(pa.utmContent || pa.kennung);
        const perUtm = utm ? adsDb.filter((a) => !genutztA.has(a.adId) && utmJeAd.get(a.adId) === utm).sort(vergleiche) : [];
        if (perUtm[0]) {
          aTreffer.set(pa.id, { id: perUtm[0].adId, abgleich: "utm" });
          genutztA.add(perUtm[0].adId);
          continue;
        }
        const perName = adsDb.filter((a) => !genutztA.has(a.adId) && nameBeginntMit(a.name, pa.kennung)).sort(vergleiche);
        if (perName[0]) {
          aTreffer.set(pa.id, { id: perName[0].adId, abgleich: "name" });
          genutztA.add(perName[0].adId);
        }
      }
    }
  }
  // 4 Ad Sets über ihre Anzeigen
  for (const pk of dok.kampagnen) {
    for (const ps of pk.adsets) {
      if (sTreffer.has(ps.id)) continue;
      const treffer = ps.anzeigen.map((pa) => aTreffer.get(pa.id)).filter((t): t is Treffer => !!t);
      const id = haeufigster(treffer.map((t) => adsById.get(t.id)?.adsetId).filter((x): x is string => !!x && !genutztS.has(x)));
      if (id) {
        sTreffer.set(ps.id, { id, abgleich: treffer[0].abgleich });
        genutztS.add(id);
      }
    }
  }
  // 5 Kampagnen über ihre Ad Sets und Anzeigen
  for (const pk of dok.kampagnen) {
    if (kTreffer.has(pk.id)) continue;
    const ids: string[] = [];
    let abgleich: Treffer["abgleich"] | null = null;
    for (const ps of pk.adsets) {
      const st = sTreffer.get(ps.id);
      if (st) {
        const c = adsets.get(st.id)?.campaignId;
        if (c) ids.push(c);
        abgleich ??= st.abgleich;
      }
      for (const pa of ps.anzeigen) {
        const at = aTreffer.get(pa.id);
        const c = at ? adsById.get(at.id)?.campaignId : null;
        if (c) ids.push(c);
        if (at) abgleich ??= at.abgleich;
      }
    }
    const id = haeufigster(ids.filter((x) => !genutztK.has(x)));
    if (id && abgleich) {
      kTreffer.set(pk.id, { id, abgleich });
      genutztK.add(id);
    }
  }

  // ── Ansichten ──
  const vorbilder = new Map(dok.vorbilder.map((v) => [v.id, v]));
  const jetzt = Date.now();
  const creativeKeyMeta = (ad: AdRow): string | null => creativeKeyAus(ad, beitragJeAd.get(ad.adId));
  /** Video der Anzeige (Blob-Kopie, sonst die Meta-Quelle, die nach einigen Tagen abläuft) */
  const videoAusMeta = (ad: AdRow): string | null => (ad.mediaType === "video" || ad.videoUrl || ad.videoSourceUrl ? ad.videoUrl ?? ad.videoSourceUrl ?? null : null);
  const metaTeil = (ad: AdRow): AnzeigeAnsicht["meta"] => ({
    adId: ad.adId,
    effectiveStatus: ad.effectiveStatus,
    linkUrl: ad.linkUrl,
    urlTags: ad.urlTags,
    createdTime: iso(ad.createdTime),
  });
  const winkelNeu: { adId: string; winkel: string; hook?: string | null; kennung: string }[] = [];

  const planAnzeige = (pa: PlanAnzeige): AnzeigeAnsicht => {
    const t = aTreffer.get(pa.id);
    const ad = t ? adsById.get(t.id) ?? null : null;
    const planBild = pa.bildId ? bildUrlFuer(clientId, pa.bildId) : pa.bildUrl ?? null;
    const ang = ad ? angles.get(ad.adId) : undefined;
    const vb = pa.vorbildId ? vorbilder.get(pa.vorbildId) : undefined;
    if (ad && pa.winkel.trim()) winkelNeu.push({ adId: ad.adId, winkel: pa.winkel, hook: pa.hook ?? null, kennung: pa.kennung });
    return {
      key: `plan-a:${pa.id}`,
      planId: pa.id,
      kennung: pa.kennung,
      name: pa.name,
      status: ad ? aSt(ad.adId) : pa.status,
      abgleich: t?.abgleich ?? null,
      bildUrl: bildFuerPlanAnzeige(ad, planBild, jetzt),
      videoUrl: ad ? videoAusMeta(ad) : null,
      winkel: pa.winkel || ang?.angle || null,
      hook: pa.hook || ang?.hook || null,
      headline: pa.headline || ad?.headline || null,
      primaryText: pa.primaryText || ad?.primaryText || null,
      beschreibung: pa.beschreibung || ad?.description || null,
      creativeKey: ad ? creativeKeyMeta(ad) : creativeKeyPlan(pa),
      cta: pa.cta || ad?.callToAction || null,
      zielseite: pa.zielseite ?? zielseiteAus(ad?.linkUrl),
      utm: ad ? ad.urlTags : `utm_content=${pa.utmContent || pa.kennung}`,
      vorbild: vb ? { id: vb.id, url: vb.url, seite: vb.seite } : null,
      meta: ad ? metaTeil(ad) : null,
      zahlen: ad ? zahlenJeAd.get(ad.adId) ?? null : null,
      leben: ad ? leben(lebenJeAd.get(ad.adId)) : null,
      seite: ad ? seiteVon(ad.adId) : null,
    };
  };

  const kontoAnzeige = (ad: AdRow): AnzeigeAnsicht => {
    const ang = angles.get(ad.adId);
    return {
      key: `meta-a:${ad.adId}`,
      planId: null,
      kennung: utmContentAus(ad.urlTags, ad.linkUrl, ad),
      name: ad.name,
      status: aSt(ad.adId),
      abgleich: null,
      bildUrl: bildAusMeta(ad, jetzt),
      videoUrl: videoAusMeta(ad),
      winkel: ang?.angle ?? null,
      hook: ang?.hook ?? null,
      headline: ad.headline,
      primaryText: ad.primaryText,
      beschreibung: ad.description,
      creativeKey: creativeKeyMeta(ad),
      cta: ad.callToAction,
      zielseite: zielseiteAus(ad.linkUrl),
      utm: ad.urlTags,
      vorbild: null,
      meta: metaTeil(ad),
      zahlen: zahlenJeAd.get(ad.adId) ?? null,
      leben: leben(lebenJeAd.get(ad.adId)),
      seite: seiteVon(ad.adId),
    };
  };

  /** Anzeigen und Ad Sets außerhalb des Plans: live und pausiert immer, archiviert nur mit Zahlen im Zeitraum. */
  const zeigeAd = (ad: AdRow) => !genutztA.has(ad.adId) && (aSt(ad.adId) !== "archiviert" || zahlenJeAd.has(ad.adId));
  const kontoAnzeigenIn = (adsetId: string): AnzeigeAnsicht[] => (adsJeAdset.get(adsetId) ?? []).filter(zeigeAd).map(kontoAnzeige);
  /** Vergangenheit: alle Anzeigen des Ad Sets, die kein Plan-Element beansprucht, auch archivierte ohne Zahlen */
  const alleKontoAnzeigenIn = (adsetId: string): AnzeigeAnsicht[] =>
    (adsJeAdset.get(adsetId) ?? []).filter((ad) => !genutztA.has(ad.adId)).map(kontoAnzeige);

  const adsetMeta = (s: SRow): AdSetAnsicht["meta"] => {
    const k = kampagnen.get(s.campaignId);
    return {
      adsetId: s.adsetId,
      effectiveStatus: s.effectiveStatus,
      optimizationGoal: s.optimizationGoal,
      event: str(obj(s.promotedObject)?.custom_event_type),
      bidStrategy: s.bidStrategy ?? k?.bidStrategy ?? null,
      attribution: attributionText(s.attributionSpec),
      targetingKurz: targetingKurz(s.targeting),
      platzierungen: s.targeting ? platzierungen(s.targeting).text : null,
      start: iso(s.startTime),
      ende: iso(s.endTime),
    };
  };

  const pruefListe: PruefAdset[] = [];
  const merkePruefung = (ansicht: AdSetAnsicht, s: SRow | null, bucket: Bucket | null, planKampagne: KRow | null = null) => {
    if (ansicht.status !== "live") return;
    const k = s ? kampagnen.get(s.campaignId) : planKampagne ?? undefined;
    pruefListe.push({
      key: ansicht.key,
      name: ansicht.name,
      kampagne: k && !k.pseudo ? { key: k.campaignId, name: k.name, dailyBudget: k.dailyBudget, lifetimeBudget: k.lifetimeBudget, bidStrategy: k.bidStrategy } : null,
      bucket,
      adset: s && !s.pseudo ? { bidStrategy: s.bidStrategy, promotedObject: s.promotedObject, attributionSpec: s.attributionSpec, targeting: s.targeting, optimizationGoal: s.optimizationGoal } : null,
      anzeigen: ansicht.anzeigen
        .filter((a) => a.status === "live" && a.meta)
        .map((a) => {
          const ad = adsById.get(a.meta!.adId);
          return { name: a.name, urlTags: ad?.urlTags ?? null, linkUrl: ad?.linkUrl ?? null, advantageCreative: ad?.advantageCreative ?? null };
        }),
    });
  };

  const kontoAdset = (s: SRow, bucket: Bucket | null, alle = false): AdSetAnsicht => {
    const anzeigen = alle ? alleKontoAnzeigenIn(s.adsetId) : kontoAnzeigenIn(s.adsetId);
    const ansicht: AdSetAnsicht = {
      key: `meta-s:${s.adsetId}`,
      planId: null,
      name: s.name,
      status: sSt(s.adsetId),
      abgleich: null,
      budget: { plan: null, istTag: s.dailyBudget, istLaufzeit: s.lifetimeBudget },
      stufe: null,
      zielseite: null,
      leerText: null,
      meta: adsetMeta(s),
      abweichungen: [],
      zahlen: addiereZahlen(anzeigen.map((a) => a.zahlen), von, bis),
      anzeigen,
    };
    merkePruefung(ansicht, s, bucket);
    return ansicht;
  };

  const kampagneBudget = (k: KRow | null, adsetAnsichten: AdSetAnsicht[]) => {
    if (!k || k.pseudo) return { istTag: null, istLaufzeit: null, ebene: null };
    const cbo = !!(k.dailyBudget || k.lifetimeBudget);
    let istTag = k.dailyBudget;
    if (!cbo) {
      const live = adsetAnsichten.filter((s) => s.status === "live" && s.budget.istTag);
      istTag = live.length ? rund(live.reduce((x, s) => x + (s.budget.istTag ?? 0), 0)) : null;
    }
    return { istTag, istLaufzeit: k.lifetimeBudget, ebene: cbo ? ("CBO" as const) : ("ABO" as const) };
  };

  const kampagnenMeta = (k: KRow): KampagneAnsicht["meta"] => ({
    campaignId: k.campaignId,
    objective: k.objective,
    effectiveStatus: k.effectiveStatus,
    bidStrategy: k.bidStrategy,
    start: iso(k.startTime),
    stop: iso(k.stopTime),
  });

  const baum: KampagneAnsicht[] = [];
  for (const pk of dok.kampagnen) {
    const kt = kTreffer.get(pk.id);
    const k = kt ? kampagnen.get(kt.id) ?? null : null;
    const adsetAnsichten: AdSetAnsicht[] = [];
    for (const ps of pk.adsets) {
      const st = sTreffer.get(ps.id);
      const s = st ? adsets.get(st.id) ?? null : null;
      const anzeigen = [...ps.anzeigen.map(planAnzeige), ...(s ? kontoAnzeigenIn(s.adsetId) : [])];
      const kinder = anzeigen.filter((a) => a.meta).map((a) => a.status as MetaStatus);
      const ansicht: AdSetAnsicht = {
        key: `plan-s:${ps.id}`,
        planId: ps.id,
        name: ps.name,
        status: s ? sSt(s.adsetId) : kinder.length ? kinder.reduce(besser) : ps.status,
        abgleich: st?.abgleich ?? null,
        budget: { plan: ps.budget || null, istTag: s?.dailyBudget ?? null, istLaufzeit: s?.lifetimeBudget ?? null },
        stufe: ps.stufe || null,
        zielseite: ps.zielseite,
        leerText: ps.leerText ?? null,
        meta: s ? adsetMeta(s) : null,
        abweichungen: [],
        zahlen: addiereZahlen(anzeigen.map((a) => a.zahlen), von, bis),
        anzeigen,
      };
      merkePruefung(ansicht, s, pk.bucket, k);
      adsetAnsichten.push(ansicht);
    }
    if (k) {
      for (const s of adsetsJeKampagne.get(k.campaignId) ?? []) {
        if (genutztS.has(s.adsetId)) continue;
        const ansicht = kontoAdset(s, pk.bucket);
        if (ansicht.status !== "archiviert" || ansicht.zahlen || ansicht.anzeigen.length) adsetAnsichten.push(ansicht);
      }
    }
    const kinder = adsetAnsichten.filter((s) => s.meta).map((s) => s.status as MetaStatus);
    baum.push({
      key: `plan-k:${pk.id}`,
      planId: pk.id,
      quelle: "plan",
      name: pk.name,
      bucket: pk.bucket,
      strecke: pk.strecke?.trim() || null,
      status: k ? kSt(k.campaignId) : kinder.length ? kinder.reduce(besser) : pk.status,
      abgleich: kt?.abgleich ?? null,
      budget: { plan: pk.budget || null, ...kampagneBudget(k, adsetAnsichten) },
      zweck: pk.zweck || null,
      meta: k ? kampagnenMeta(k) : null,
      zahlen: addiereZahlen(adsetAnsichten.map((s) => s.zahlen), von, bis),
      adsets: adsetAnsichten,
    });
  }

  // Kampagnen im Konto, die nicht im Plan stehen: aktive in den Baum, alle anderen ins Archiv
  // (und mit opt.vergangenheit zusätzlich mit voller Struktur in die Vergangenheit)
  const archiv: ArchivZeile[] = [];
  const vergangenheit: { ansicht: KampagneAnsicht; sortierung: string }[] = [];
  const pseudoMeta = (k: KRow): KampagneAnsicht["meta"] =>
    k.pseudo ? { campaignId: k.campaignId, objective: null, effectiveStatus: null, bidStrategy: null, start: null, stop: null } : kampagnenMeta(k);
  const kontoKampagnen = [...kampagnen.values()]
    .filter((k) => !genutztK.has(k.campaignId))
    .sort((a, b) => zeitVon(b.createdTime) - zeitVon(a.createdTime) || a.name.localeCompare(b.name));
  for (const k of kontoKampagnen) {
    if (kSt(k.campaignId) === "live") {
      const adsetAnsichten = (adsetsJeKampagne.get(k.campaignId) ?? [])
        .filter((s) => !genutztS.has(s.adsetId))
        .map((s) => kontoAdset(s, null))
        .filter((s) => s.status !== "archiviert" || s.zahlen || s.anzeigen.length);
      baum.push({
        key: `meta-k:${k.campaignId}`,
        planId: null,
        quelle: "konto",
        name: k.name,
        bucket: null,
        strecke: null,
        status: "live",
        abgleich: null,
        budget: { plan: null, ...kampagneBudget(k, adsetAnsichten) },
        zweck: null,
        meta: pseudoMeta(k),
        zahlen: addiereZahlen(adsetAnsichten.map((s) => s.zahlen), von, bis),
        adsets: adsetAnsichten,
      });
      continue;
    }
    const spend = k.lebenSpend;
    const kaeufe = k.lebenKaeufeKlick;
    const archivVon = tag(k.lebenVon ?? k.startTime ?? k.createdTime);
    const archivBis = letzteSpendTage.get(k.campaignId) ?? tag(k.lebenBis);
    // Immer gebaut (die Funnels zählen auch vergangene Anzeigen), zurückgegeben nur mit opt.vergangenheit
    const adsetAnsichten = (adsetsJeKampagne.get(k.campaignId) ?? [])
      .filter((s) => !genutztS.has(s.adsetId))
      .map((s) => kontoAdset(s, null, true));
    vergangenheit.push({
      sortierung: archivBis ?? archivVon ?? "",
      ansicht: {
        key: `meta-k:${k.campaignId}`,
        planId: null,
        quelle: "konto",
        name: k.name,
        bucket: null,
        strecke: null,
        status: kSt(k.campaignId),
        abgleich: null,
        budget: { plan: null, ...kampagneBudget(k, adsetAnsichten) },
        zweck: null,
        meta: pseudoMeta(k),
        zahlen: addiereZahlen(adsetAnsichten.map((s) => s.zahlen), von, bis),
        adsets: adsetAnsichten,
      },
    });
    archiv.push({
      campaignId: k.campaignId,
      name: k.name,
      status: k.effectiveStatus ?? k.status,
      von: archivVon,
      bis: archivBis,
      spend: spend === null ? null : rund(spend),
      impressions: k.lebenImpressions,
      linkClicks: k.lebenLinkClicks,
      kaeufeKlick: kaeufe,
      kaeufeView: k.lebenKaeufeView,
      cpaKlick: spend !== null && kaeufe ? rund(spend / kaeufe) : null,
      anzeigen: anzeigenJeKampagne.get(k.campaignId) ?? 0,
      stand: iso(k.lebenStand),
    });
  }
  archiv.sort((a, b) => (b.bis ?? b.von ?? "").localeCompare(a.bis ?? a.von ?? ""));
  vergangenheit.sort((a, b) => b.sortierung.localeCompare(a.sortierung));

  // ── Funnel: Zielseiten aller Anzeigen (Baum und Vergangenheit) plus Folgeschritte und Screenshots ──
  const funnels = baueFunnels({
    clientId,
    dokument: dok,
    kampagnen: [...baum, ...vergangenheit.map((v) => v.ansicht)],
    screenshots,
    durchlaeufe: await ladeDurchlaeufe(clientId),
    lebenJeAd,
  });

  // ── Einstellungen gegen alle live Ad Sets ──
  const abweichungenJeAdset = new Map<string, Abweichung[]>();
  const einstellungen: EinstellungAnsicht[] = dok.einstellungen.map((e) => {
    const { ansicht, abweichungen } = pruefeEinstellung(e, pruefListe);
    for (const [key, a] of abweichungen) abweichungenJeAdset.set(key, [...(abweichungenJeAdset.get(key) ?? []), a]);
    return ansicht;
  });
  for (const k of baum) for (const s of k.adsets) s.abweichungen = abweichungenJeAdset.get(s.key) ?? [];

  // ── Kopf ──
  let budgetSumme = 0;
  let budgetGefunden = false;
  for (const k of kampagnen.values()) {
    if (k.pseudo || kSt(k.campaignId) !== "live") continue;
    if (k.dailyBudget) {
      budgetSumme += k.dailyBudget;
      budgetGefunden = true;
      continue;
    }
    if (k.lifetimeBudget) continue; // Laufzeitbudget ist kein Tagesbudget
    for (const s of adsetsJeKampagne.get(k.campaignId) ?? []) {
      if (!s.pseudo && sSt(s.adsetId) === "live" && s.dailyBudget) {
        budgetSumme += s.dailyBudget;
        budgetGefunden = true;
      }
    }
  }
  let archivSpend = 0;
  let archivKaeufe = 0;
  for (const z of archiv) {
    if (z.spend === null || z.kaeufeKlick === null) continue;
    archivSpend += z.spend;
    archivKaeufe += z.kaeufeKlick;
  }

  // ── Zähler über alle Anzeigen im Baum, Archiv zählt Kampagnen ──
  const zaehler = { live: 0, pausiert: 0, geplant: 0, entwurf: 0, archiviert: archiv.length, vorbilder: dok.vorbilder.length };
  for (const k of baum) {
    for (const s of k.adsets) {
      for (const a of s.anzeigen) {
        if (a.status === "live") zaehler.live++;
        else if (a.status === "pausiert") zaehler.pausiert++;
        else if (a.status === "geplant") zaehler.geplant++;
        else if (a.status === "entwurf") zaehler.entwurf++;
      }
    }
  }

  // Winkel frisch live gegangener Plan-Anzeigen für die Angle-Bilanz eintragen (idempotent)
  const offen = winkelNeu.filter((w) => {
    const q = angles.get(w.adId)?.quelle;
    return !q || q === "claude";
  });
  if (offen.length) {
    try {
      await trageWinkelEin(clientId, offen);
    } catch (e) {
      console.error("[Kampagnen-Board] Winkel nicht eingetragen", clientId, e instanceof Error ? e.message : String(e));
    }
  }

  let geaendertVon = plan.geaendertVon;
  if (geaendertVon) {
    const u = await prisma.user.findUnique({ where: { id: geaendertVon }, select: { name: true, email: true } });
    if (u) geaendertVon = u.name || u.email;
  }

  const board: BoardAnsicht = {
    client: { id: client.id, name: client.name, waehrung: conn?.currency ?? null, kontoName: conn?.accountName ?? null, kontoId: conn?.adAccountId ?? null },
    meta: {
      verbunden: conn?.status === "active",
      letzterImport: iso(conn?.lastImportAt),
      importStatus: conn?.importStatus ?? null,
      importFehler: conn?.importError ?? null,
    },
    plan: { version: plan.version, geaendertAm: plan.geaendertAm, geaendertVon, dokument: dok },
    zeitraum: { von, bis, art },
    kopf: {
      tagesbudgetPlan: dok.kopf.tagesbudget,
      tagesbudgetLive: budgetGefunden ? rund(budgetSumme) : null,
      zielCpa: dok.kopf.zielCpa,
      zielCpaUpsell: dok.kopf.zielCpaUpsell,
      altCpaPlan: dok.kopf.altCpa,
      altCpaArchiv: archivKaeufe > 0 ? rund(archivSpend / archivKaeufe) : null,
    },
    phasen: dok.phasen,
    kampagnen: baum,
    einstellungen,
    checkliste: dok.checkliste,
    archiv,
    vorbilder: dok.vorbilder.map((v) => ({ ...v, bildUrl: v.bildUrl ?? (v.bildId ? bildUrlFuer(clientId, v.bildId) : null) })),
    funnels,
    zaehler,
  };
  return { board, vergangenheit: opt.vergangenheit ? vergangenheit.map((v) => v.ansicht) : [] };
}

// ─────────────────────────────── Funnel bauen ───────────────────────────────

/** Schlüssel eines Plan-Funnels, tolerant (auch als volle URL eingetragen) */
/** Laufzeitwerte einer Anzeige für die Ansicht */
function leben(l: (Omit<FunnelLeistung, "cpa"> & { impressions: number }) | undefined): AnzeigeLeben | null {
  return l ? { von: l.von, bis: l.bis, spend: rund(l.spend), impressions: l.impressions, linkClicks: l.linkClicks, kaeufe: l.kaeufe, umsatz: rund(l.umsatz) } : null;
}

/** Summe über die Anzeigen eines Funnels; null ohne Spend */
export function funnelLeistung(liste: Omit<FunnelLeistung, "cpa">[]): FunnelLeistung | null {
  if (!liste.length) return null;
  const sum = (k: "spend" | "linkClicks" | "landingPageViews" | "addToCart" | "initiateCheckout" | "kaeufe" | "umsatz") => liste.reduce((n, l) => n + l[k], 0);
  const von = liste.map((l) => l.von).filter((x): x is string => !!x).sort()[0] ?? null;
  const bis = liste.map((l) => l.bis).filter((x): x is string => !!x).sort().at(-1) ?? null;
  const spend = rund(sum("spend"));
  const kaeufe = sum("kaeufe");
  return { von, bis, spend, linkClicks: sum("linkClicks"), landingPageViews: sum("landingPageViews"), addToCart: sum("addToCart"), initiateCheckout: sum("initiateCheckout"), kaeufe, umsatz: rund(sum("umsatz")), cpa: kaeufe ? rund(spend / kaeufe) : null };
}

const planFunnelSchluessel = (s: string): string => funnelSchluessel(s) ?? s.trim();

/**
 * Funnel je Zielseite. Zielseite einer Anzeige ist die Ziel-URL im Konto (bei Plan-Anzeigen mit Treffer), sonst die
 * Zielseite aus dem Plan. Label: Name des Plan-Funnels, sonst das Label der Zielseite im Plan (Anzeige oder Ad Set),
 * sonst `view`, sonst der Pfad. Plan-Funnels ohne Anzeigen stehen mit leerer Liste am Ende. Sortierung: meiste
 * Anzeigen, dann meiste live, dann Label.
 */
export function baueFunnels(e: {
  clientId: string;
  dokument: PlanDokument;
  kampagnen: KampagneAnsicht[];
  screenshots: Map<string, { id: string; stand: string }>;
  durchlaeufe?: Map<string, FunnelDurchlauf>;
  lebenJeAd?: Map<string, Omit<FunnelLeistung, "cpa">>;
}): FunnelAnsicht[] {
  const planLabel = new Map<string, string>();
  const merkeLabel = (z: Zielseite | null | undefined) => {
    const k = funnelSchluessel(z?.url);
    if (k && z?.label?.trim() && !planLabel.has(k)) planLabel.set(k, z.label.trim());
  };
  for (const k of e.dokument.kampagnen) {
    for (const s of k.adsets) {
      for (const a of s.anzeigen) merkeLabel(a.zielseite);
      merkeLabel(s.zielseite);
    }
  }
  const planFunnels = new Map<string, PlanDokument["funnels"][number]>();
  for (const f of e.dokument.funnels) {
    const k = planFunnelSchluessel(f.schluessel);
    if (!planFunnels.has(k)) planFunnels.set(k, f);
  }

  interface Sammler {
    url: string;
    anzeigen: Map<string, FunnelAnsicht["anzeigen"][number]>;
    kampagnen: Map<string, FunnelAnsicht["kampagnen"][number]>;
    adIds: Set<string>;
  }
  const je = new Map<string, Sammler>();
  for (const k of e.kampagnen) {
    for (const s of k.adsets) {
      for (const a of s.anzeigen) {
        const ziel = a.meta?.linkUrl ?? a.zielseite?.url ?? null;
        const schluessel = funnelSchluessel(ziel);
        if (!schluessel) continue;
        let x = je.get(schluessel);
        if (!x) {
          x = { url: funnelUrl(ziel) ?? `https://${schluessel}`, anzeigen: new Map(), kampagnen: new Map(), adIds: new Set() };
          je.set(schluessel, x);
        }
        if (a.meta?.adId) x.adIds.add(a.meta.adId);
        if (!x.anzeigen.has(a.key)) x.anzeigen.set(a.key, { key: a.key, name: a.name, status: a.status, bildUrl: a.bildUrl, creativeKey: a.creativeKey ?? null });
        if (!x.kampagnen.has(k.key)) x.kampagnen.set(k.key, { key: k.key, name: k.name, status: k.status });
      }
    }
  }
  for (const k of planFunnels.keys()) {
    if (!je.has(k)) je.set(k, { url: funnelUrl(k) ?? `https://${k}`, anzeigen: new Map(), kampagnen: new Map(), adIds: new Set() });
  }

  const screenshotFuer = (schluessel: string | null) => (schluessel ? e.screenshots.get(schluessel) ?? null : null);
  const liste: (FunnelAnsicht & { live: number })[] = [];
  for (const [schluessel, x] of je) {
    const plan = planFunnels.get(schluessel) ?? null;
    const shot = screenshotFuer(schluessel);
    const lauf = e.durchlaeufe?.get(schluessel) ?? null;
    const anzeigen = [...x.anzeigen.values()];
    liste.push({
      schluessel,
      planId: plan?.id ?? null,
      label: plan?.name?.trim() || planLabel.get(schluessel) || funnelLabel(schluessel),
      url: x.url,
      screenshotUrl: shot ? bildUrlFuer(e.clientId, shot.id) : null,
      screenshotStand: shot?.stand ?? null,
      anzeigen,
      kampagnen: [...x.kampagnen.values()],
      schritte: [
        // Durchlauf zuerst (so ist der Funnel wirklich), Schritt 0 ist die Zielseite selbst
        ...(lauf?.schritte.slice(1).map((st, i) => ({ id: `auto-${i + 1}`, label: st.label, url: st.url, bildUrl: bildUrlFuer(e.clientId, st.bildId), notiz: null, art: st.art, auto: true })) ?? []),
        // Plan-Schritte: ohne Durchlauf alle, mit Durchlauf nur, was er nicht erreicht (nach dem Kauf)
        ...(plan?.schritte ?? [])
          .filter((st) => !lauf || NACH_DEM_KAUF.test(st.label) || NACH_DEM_KAUF.test(st.notiz ?? ""))
          .map((st) => {
            const eigen = str(st.bildId);
            const auto = eigen ? null : screenshotFuer(funnelSchluessel(st.url));
            return {
              id: st.id,
              label: st.label,
              url: str(st.url),
              bildUrl: eigen ? bildUrlFuer(e.clientId, eigen) : auto ? bildUrlFuer(e.clientId, auto.id) : null,
              notiz: str(st.notiz),
            };
          }),
      ],
      durchlauf: lauf ? { stand: lauf.stand, abbruch: lauf.abbruch, ziel: lauf.schritte[0]?.label ?? "Zielseite" } : null,
      leistung: funnelLeistung([...x.adIds].map((id) => e.lebenJeAd?.get(id)).filter((l): l is Omit<FunnelLeistung, "cpa"> => !!l)),
      live: anzeigen.filter((a) => a.status === "live").length,
    });
  }
  liste.sort((a, b) => b.anzeigen.length - a.anzeigen.length || b.live - a.live || a.label.localeCompare(b.label));
  return liste.map(({ live: _live, ...f }) => f);
}
