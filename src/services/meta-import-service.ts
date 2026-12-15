/**
 * META IMPORT (E-Com-Motor, seit 24.09.2026)
 *
 * Zieht aus einem verbundenen Werbekonto alles, was der Motor später braucht: jede Anzeige mit Creative,
 * eine Medienkopie in Vercel Blob, Tageszahlen je Anzeige inklusive Funnel und Video, dazu Aufschlüsselungen.
 *
 * Ein Lauf (MetaImportRun) arbeitet in Schritten und ist über `cursor` fortsetzbar:
 *   A structure   Kampagnen → MetaCampaign, Anzeigengruppen → MetaAdSet, Anzeigen mit Creative → MetaAd
 *   A2 lifetime   Laufzeitwerte je Kampagne, ein Insights-Aufruf auf Kontoebene (level=campaign) → MetaCampaign.leben*
 *   C insights    Tageszahlen je Anzeige in 30-Tage-Blöcken → MetaAdInsightDay
 *   D breakdowns  age_gender, placement, country je Anzeige und Tag → MetaAdInsightBreakdown
 *   B media       Bild, Thumbnail, Video (bis 100 MB) nach Vercel Blob; seit 30.09.2026 nach den Zahlen
 *   E totals      Summen je Anzeige, Status der Verbindung
 *
 * Scope `konto` (Knopf „Konto neu lesen“ im Kampagnen-Board) ist die schnelle Variante: Struktur, Laufzeitwerte und
 * Tageszahlen der letzten 7 Tage inklusive heute, ohne Medien und ohne Aufschlüsselungen.
 *
 * Nur GET gegen die Graph API. Der In-Process-Rate-Limiter aus meta-api.ts (15 Calls, dann 1 pro Minute)
 * passt nicht zu einem Vollimport mit hunderten Lesezugriffen, deshalb eigener Fetch mit Backoff auf Metas
 * echte Limit-Codes, wie im Tagesreport (tagesreport-service.ts). Zählweise der Tageszahlen ist dieselbe:
 * Käufe aus `7d_click`, View-Käufe aus `1d_view`, 3-Sekunden-Views aus `video_view` Feld `value`.
 */

import { randomBytes } from "node:crypto";
import { put } from "@vercel/blob";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getMetaCredentials } from "@/lib/meta-credentials";
import { logMetaAction } from "@/lib/meta-audit-log";
import { creativeSchluessel } from "@/lib/creative-schluessel";
import { BLOB_HOST, VORSCHAU_KANTE, VORSCHAU_PRAEFIX, istGrosseVorschauKopie } from "@/lib/meta-vorschau";

const GRAPH = "https://graph.facebook.com/v25.0";
const FETCH_TIMEOUT_MS = 60_000;
const DEFAULT_BUDGET_MS = 240_000;
const DEFAULT_DAYS = 365;
const BLOCK_DAYS = 30;
const MAX_VIDEO_BYTES = 100 * 1024 * 1024;
const MAX_IMAGE_BYTES = 25 * 1024 * 1024;

/** Meta-Fehlercodes, bei denen Warten hilft (App-, Nutzer-, Konto- und Insights-Limits) */
const RATE_LIMIT_CODES = new Set([4, 17, 32, 613, 80000, 80003, 80004, 80014]);

// ── Typen ────────────────────────────────────────────────────────────────────

/** konto: schnelle Variante für das Kampagnen-Board (Struktur, Laufzeitwerte, 7 Tage inklusive heute) */
/** metriken: nur Tageszahlen neu lesen (z. B. nach neuen Feldern), ohne Struktur, Medien und Aufschlüsselungen */
export type MetaImportScope = "initial" | "daily" | "manual" | "konto" | "metriken";

export interface RunMetaImportOptions {
  scope: MetaImportScope;
  /** Rückwirkende Tage bei initial/manual (Standard 365). daily zieht immer die letzten 3 Tage, konto die letzten 7 inklusive heute. */
  days?: number;
  /** Zeitbudget je Aufruf, danach wird der Cursor gesichert und `partial` zurückgegeben (Standard 240 s). */
  budgetMs?: number;
}

export interface MetaImportResult {
  runId: string;
  status: "done" | "partial";
  adsImported: number;
  daysImported: number;
  mediaCopied: number;
}

/** Ein anderer Aufruf arbeitet gerade an diesem Kunden. */
export class MetaImportBusyError extends Error {
  constructor(message = "Für diesen Kunden läuft bereits ein Meta-Import.") {
    super(message);
    this.name = "MetaImportBusyError";
  }
}

/** Keine nutzbare Meta-Verbindung. */
export class MetaImportConnectionError extends Error {
  constructor(message = "Meta ist für diesen Kunden nicht verbunden.") {
    super(message);
    this.name = "MetaImportConnectionError";
  }
}

type Step = "structure" | "lifetime" | "media" | "insights" | "breakdowns" | "totals";
type BreakdownKind = "age_gender" | "placement" | "country";
const BREAKDOWN_ORDER: BreakdownKind[] = ["age_gender", "placement", "country"];

interface ImportCursor {
  step: Step;
  since: string;
  until: string;
  /** Solange gesetzt und in der Zukunft, hält ein Aufruf den Lauf. */
  lockedUntil?: string | null;
  /** Paging der Anzeigenliste (Schritt A) */
  adsAfter?: string | null;
  /** Letzte im Medienschritt bearbeitete Anzeige (Schritt B) */
  mediaAfterAdId?: string | null;
  /** Aktueller Block und Paging darin (Schritte C und D) */
  blockStart?: string;
  blockDays?: number;
  pageAfter?: string | null;
  breakdownKind?: BreakdownKind;
  /** daily: nur Anzeigen mit updated_time ab diesem Unix-Zeitpunkt neu lesen */
  updatedSince?: number;
  mediaErrors?: number;
  errors?: string[];
  /** Scope konto: Medien und Aufschlüsselungen auslassen */
  schnell?: boolean;
  /** Tageszahlen und Aufschlüsselungen sind durch (seit 30.09.2026 laufen sie vor den Medien) */
  zahlenFertig?: boolean;
  /** Medienschritt ist durch */
  medienFertig?: boolean;
}

interface Ctx {
  clientId: string;
  agencyId: string | null;
  token: string;
  act: string;
  tz: string;
  /** Kontowährung, bestimmt den Teiler für Budgets (Meta liefert die kleinste Einheit) */
  currency: string | null;
  runId: string;
  cursor: ImportCursor;
  deadline: number;
  counters: { adsImported: number; daysImported: number; mediaCopied: number };
  /** Meta-adId → MetaAd.id, wird lazy aus der DB gefüllt */
  adIds: Map<string, string> | null;
}

class BudgetExceeded extends Error {
  constructor() {
    super("Zeitbudget aufgebraucht");
    this.name = "BudgetExceeded";
  }
}

class MetaRequestError extends Error {
  code: number;
  subcode?: number;
  tooMuchData: boolean;
  constructor(message: string, code: number, subcode?: number, tooMuchData = false) {
    super(message);
    this.name = "MetaRequestError";
    this.code = code;
    this.subcode = subcode;
    this.tooMuchData = tooMuchData;
  }
}

interface MetaAction {
  action_type: string;
  value?: string;
  "7d_click"?: string;
  "1d_view"?: string;
}

interface InsightRow {
  ad_id: string;
  ad_name?: string;
  adset_id?: string;
  adset_name?: string;
  campaign_id?: string;
  campaign_name?: string;
  date_start: string;
  date_stop: string;
  spend?: string;
  impressions?: string;
  reach?: string;
  frequency?: string;
  clicks?: string;
  inline_link_clicks?: string;
  outbound_clicks?: MetaAction[];
  actions?: MetaAction[];
  action_values?: MetaAction[];
  video_thruplay_watched_actions?: MetaAction[];
  video_p25_watched_actions?: MetaAction[];
  video_p50_watched_actions?: MetaAction[];
  video_p75_watched_actions?: MetaAction[];
  video_p95_watched_actions?: MetaAction[];
  video_p100_watched_actions?: MetaAction[];
  video_play_actions?: MetaAction[];
  video_30_sec_watched_actions?: MetaAction[];
  video_avg_time_watched_actions?: MetaAction[];
  video_play_curve_actions?: Array<{ action_type?: string; value?: unknown }>;
  age?: string;
  gender?: string;
  publisher_platform?: string;
  platform_position?: string;
  country?: string;
}

type Json = Record<string, unknown>;

interface GraphPage {
  data?: Json[];
  paging?: { cursors?: { after?: string }; next?: string };
}

// ── Kleine Helfer ────────────────────────────────────────────────────────────

const n = (x: unknown): number => {
  const v = typeof x === "string" ? parseFloat(x) : Number(x);
  return Number.isFinite(v) ? v : 0;
};
const str = (x: unknown): string | null => (typeof x === "string" && x.length > 0 ? x : null);
const obj = (x: unknown): Json | null => (x && typeof x === "object" && !Array.isArray(x) ? (x as Json) : null);
const arr = (x: unknown): Json[] => (Array.isArray(x) ? (x.filter((e) => e && typeof e === "object") as Json[]) : []);

/** cuid-ähnliche ID für Raw-Inserts (Prisma vergibt cuid nur über den Client, nicht in der DB). */
function newId(): string {
  return `c${Date.now().toString(36)}${randomBytes(9).toString("base64url").replace(/[-_]/g, "x").toLowerCase()}`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function timeLeft(ctx: Ctx): number {
  return ctx.deadline - Date.now();
}

function ensureBudget(ctx: Ctx, needMs: number): void {
  if (timeLeft(ctx) < needMs) throw new BudgetExceeded();
}

/** Warten, aber nie über das Budget hinaus. Reicht die Zeit nicht, wird der Lauf sauber unterbrochen. */
async function pause(ctx: Ctx, ms: number): Promise<void> {
  if (ms > timeLeft(ctx) - 10_000) throw new BudgetExceeded();
  await sleep(ms);
}

function safeTz(tz: string | null | undefined): string {
  if (tz) {
    try {
      new Intl.DateTimeFormat("en-CA", { timeZone: tz });
      return tz;
    } catch {
      /* ungültige Zone, Standard */
    }
  }
  return "Europe/Berlin";
}

/** Kalendertag (JJJJ-MM-TT) in einer Zeitzone */
function dayIn(tz: string, d: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

function addDays(day: string, delta: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

function minDay(a: string, b: string): string {
  return a < b ? a : b;
}

function dateOf(day: string): Date {
  return new Date(`${day}T00:00:00Z`);
}

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function noteError(ctx: Ctx, msg: string): void {
  const list = ctx.cursor.errors ?? [];
  list.push(msg.slice(0, 300));
  ctx.cursor.errors = list.slice(-20);
}

// ── Meta lesen ───────────────────────────────────────────────────────────────

/**
 * GET gegen die Graph API mit Timeout, Wiederholung bei Netzfehlern und Backoff bei Rate-Limits.
 * Ein Limit, das länger dauert als das Restbudget, unterbricht den Lauf (Cursor bleibt, nächster Aufruf setzt fort).
 */
async function metaGet(ctx: Ctx, url: string): Promise<Json> {
  const waits = [15_000, 45_000, 90_000, 180_000];
  for (let attempt = 0; ; attempt++) {
    ensureBudget(ctx, 5_000);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    let res: Response;
    let body: Json;
    try {
      res = await fetch(url, {
        headers: { Authorization: `Bearer ${ctx.token}` },
        cache: "no-store",
        signal: controller.signal,
      });
      body = (await res.json()) as Json;
    } catch (e) {
      clearTimeout(timer);
      if (attempt < 3) {
        await pause(ctx, 3_000 * (attempt + 1));
        continue;
      }
      throw new MetaRequestError(`Meta nicht erreichbar: ${errMsg(e)}`, 0);
    }
    clearTimeout(timer);

    const error = obj(body.error);
    if (error) {
      const code = n(error.code);
      const subcode = error.error_subcode === undefined ? undefined : n(error.error_subcode);
      const message = `${str(error.message) ?? "Meta-Fehler"}${error.error_user_msg ? `: ${error.error_user_msg}` : ""} (Code ${code}${subcode ? `/${subcode}` : ""})`;
      const tooMuchData = (code === 1 && subcode === 99) || /reduce the amount of data/i.test(message);
      if (tooMuchData) throw new MetaRequestError(message, code, subcode, true);
      if (code === 190) throw new MetaRequestError(`Meta-Token ungültig oder abgelaufen: ${message}`, code, subcode);
      const transient = code === 1 || code === 2 || res.status >= 500;
      if (RATE_LIMIT_CODES.has(code)) {
        // Meta nennt manchmal, wann es weitergeht (Minuten). Sonst gestaffelt warten.
        const regain = regainMinutesFromHeaders(res);
        const wait = regain ? Math.min(regain * 60_000, 300_000) : waits[Math.min(attempt, waits.length - 1)];
        console.warn(`[MetaImport] Rate-Limit (Code ${code}), warte ${Math.round(wait / 1000)} s`);
        await pause(ctx, wait);
        continue;
      }
      if (transient && attempt < 2) {
        await pause(ctx, 5_000 * (attempt + 1));
        continue;
      }
      throw new MetaRequestError(message, code, subcode);
    }

    // Auslastung über 90 %: kurz drosseln, bevor Meta hart abriegelt
    if (usagePctFromHeaders(res) >= 90) {
      const wait = Math.min(30_000, Math.max(0, timeLeft(ctx) - 15_000));
      if (wait > 0) await sleep(wait);
    }
    return body;
  }
}

function usagePctFromHeaders(res: Response): number {
  let max = 0;
  const buc = res.headers.get("x-business-use-case-usage");
  if (buc) {
    try {
      const parsed = JSON.parse(buc) as Record<string, Array<Record<string, unknown>>>;
      for (const list of Object.values(parsed)) {
        for (const e of list) max = Math.max(max, n(e.call_count), n(e.total_cputime), n(e.total_time));
      }
    } catch {
      /* Header unlesbar, ignorieren */
    }
  }
  const acc = res.headers.get("x-ad-account-usage");
  if (acc) {
    try {
      max = Math.max(max, n((JSON.parse(acc) as Record<string, unknown>).acc_id_util_pct));
    } catch {
      /* ignorieren */
    }
  }
  return max;
}

function regainMinutesFromHeaders(res: Response): number {
  const buc = res.headers.get("x-business-use-case-usage");
  if (!buc) return 0;
  try {
    const parsed = JSON.parse(buc) as Record<string, Array<Record<string, unknown>>>;
    let m = 0;
    for (const list of Object.values(parsed)) for (const e of list) m = Math.max(m, n(e.estimated_time_to_regain_access));
    return m;
  } catch {
    return 0;
  }
}

/** Alle Seiten einer Liste lesen (Kampagnen, Anzeigengruppen). */
async function metaListAll(ctx: Ctx, url: string): Promise<Json[]> {
  const out: Json[] = [];
  let next: string | undefined = url;
  while (next) {
    const page = (await metaGet(ctx, next)) as GraphPage;
    out.push(...(page.data ?? []));
    next = page.paging?.next;
  }
  return out;
}

/** Name, Währung und Zeitzone des Werbekontos. */
export async function fetchMetaAccountInfo(
  accessToken: string,
  adAccountId: string,
): Promise<{ accountName: string | null; currency: string | null; timezone: string | null }> {
  const act = adAccountId.startsWith("act_") ? adAccountId : `act_${adAccountId}`;
  const res = await fetch(`${GRAPH}/${act}?fields=name,currency,timezone_name`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });
  const d = (await res.json()) as Json;
  const error = obj(d.error);
  if (error) throw new Error(`Werbekonto nicht lesbar: ${str(error.message) ?? "Meta-Fehler"} (Code ${n(error.code)})`);
  const timezone = str(d.timezone_name);
  return { accountName: str(d.name), currency: str(d.currency), timezone: timezone && safeTz(timezone) === timezone ? timezone : null };
}

/** Kontodaten vom Werbekonto lesen und in MetaConnection ablegen. Fehler werden zurückgegeben, nicht geworfen. */
export async function refreshMetaAccountInfo(clientId: string): Promise<{ ok: boolean; error?: string }> {
  const creds = await getMetaCredentials(clientId);
  if (!creds) return { ok: false, error: "Meta ist nicht verbunden." };
  try {
    const info = await fetchMetaAccountInfo(creds.accessToken, creds.adAccountId);
    await prisma.metaConnection.updateMany({ where: { clientId }, data: info });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: errMsg(e) };
  }
}

// ── Creative auslesen ────────────────────────────────────────────────────────

interface CarouselCard {
  headline: string | null;
  body: string | null;
  description: string | null;
  linkUrl: string | null;
  callToAction: string | null;
  imageHash: string | null;
  imageUrl: string | null;
  videoId: string | null;
  videoUrl: string | null;
}

interface ParsedCreative {
  creativeId: string | null;
  headline: string | null;
  primaryText: string | null;
  description: string | null;
  callToAction: string | null;
  linkUrl: string | null;
  displayUrl: string | null;
  mediaType: "image" | "video" | "carousel" | "dynamic" | "unknown";
  imageHash: string | null;
  imageUrl: string | null;
  thumbnailUrl: string | null;
  videoId: string | null;
  carousel: CarouselCard[];
  objectStorySpec: Json | null;
  assetFeedSpec: Json | null;
  /** creative.url_tags, z. B. utm_campaign=HE-T1&utm_content=HE-03 */
  urlTags: string | null;
  /** creative.degrees_of_freedom_spec (Advantage+ Creative), roh */
  degreesOfFreedom: Json | null;
  raw: Json | null;
  /** Alle Bild-Hashes und Video-IDs, die für diese Anzeige aufgelöst werden müssen */
  hashes: string[];
  videoIds: string[];
}

function ctaOf(x: unknown): string | null {
  const c = obj(x);
  return c ? str(c.type) : str(x);
}

function ctaLink(x: unknown): string | null {
  const v = obj(obj(x)?.value);
  return v ? str(v.link) ?? str(v.link_caption) : null;
}

function parseCreative(creative: Json | null): ParsedCreative {
  const p: ParsedCreative = {
    creativeId: null, headline: null, primaryText: null, description: null, callToAction: null, linkUrl: null,
    displayUrl: null, mediaType: "unknown", imageHash: null, imageUrl: null, thumbnailUrl: null, videoId: null,
    carousel: [], objectStorySpec: null, assetFeedSpec: null, urlTags: null, degreesOfFreedom: null, raw: creative,
    hashes: [], videoIds: [],
  };
  if (!creative) return p;
  p.creativeId = str(creative.id);
  p.urlTags = str(creative.url_tags);
  p.degreesOfFreedom = obj(creative.degrees_of_freedom_spec);
  p.headline = str(creative.title);
  p.primaryText = str(creative.body);
  p.callToAction = str(creative.call_to_action_type);
  p.linkUrl = str(creative.link_url);
  p.imageHash = str(creative.image_hash);
  p.imageUrl = str(creative.image_url);
  p.thumbnailUrl = str(creative.thumbnail_url);
  p.videoId = str(creative.video_id);

  const oss = obj(creative.object_story_spec);
  p.objectStorySpec = oss;
  const link = obj(oss?.link_data);
  const video = obj(oss?.video_data);
  const photo = obj(oss?.photo_data);
  if (link) {
    p.primaryText = str(link.message) ?? p.primaryText;
    p.headline = str(link.name) ?? p.headline;
    p.description = str(link.description) ?? p.description;
    p.linkUrl = str(link.link) ?? p.linkUrl;
    p.displayUrl = str(link.caption);
    p.callToAction = ctaOf(link.call_to_action) ?? p.callToAction;
    p.imageHash = str(link.image_hash) ?? p.imageHash;
    p.imageUrl = str(link.picture) ?? p.imageUrl;
    p.videoId = str(link.video_id) ?? p.videoId;
    for (const child of arr(link.child_attachments)) {
      p.carousel.push({
        headline: str(child.name), body: str(child.description), description: str(child.description),
        linkUrl: str(child.link), callToAction: ctaOf(child.call_to_action), imageHash: str(child.image_hash),
        imageUrl: str(child.picture), videoId: str(child.video_id), videoUrl: null,
      });
    }
  }
  if (video) {
    p.primaryText = str(video.message) ?? p.primaryText;
    p.headline = str(video.title) ?? p.headline;
    p.description = str(video.link_description) ?? p.description;
    p.videoId = str(video.video_id) ?? p.videoId;
    p.imageHash = str(video.image_hash) ?? p.imageHash;
    p.thumbnailUrl = str(video.image_url) ?? p.thumbnailUrl;
    p.callToAction = ctaOf(video.call_to_action) ?? p.callToAction;
    p.linkUrl = ctaLink(video.call_to_action) ?? p.linkUrl;
  }
  if (photo) {
    p.primaryText = str(photo.caption) ?? str(photo.message) ?? p.primaryText;
    p.imageHash = str(photo.image_hash) ?? p.imageHash;
    p.imageUrl = str(photo.url) ?? p.imageUrl;
  }

  // Dynamische Creatives: erste Variante in die Hauptfelder, alles bleibt in assetFeedSpec
  const afs = obj(creative.asset_feed_spec);
  p.assetFeedSpec = afs;
  let afsImages = 0;
  let afsVideos = 0;
  if (afs) {
    const bodies = arr(afs.bodies);
    const titles = arr(afs.titles);
    const descriptions = arr(afs.descriptions);
    const links = arr(afs.link_urls);
    const ctas = Array.isArray(afs.call_to_action_types) ? (afs.call_to_action_types as unknown[]) : [];
    const images = arr(afs.images);
    const videos = arr(afs.videos);
    afsImages = images.length;
    afsVideos = videos.length;
    p.primaryText = p.primaryText ?? str(bodies[0]?.text);
    p.headline = p.headline ?? str(titles[0]?.text);
    p.description = p.description ?? str(descriptions[0]?.text);
    p.linkUrl = p.linkUrl ?? str(links[0]?.website_url);
    p.displayUrl = p.displayUrl ?? str(links[0]?.display_url);
    p.callToAction = p.callToAction ?? str(ctas[0]);
    p.imageHash = p.imageHash ?? str(images[0]?.hash);
    p.videoId = p.videoId ?? str(videos[0]?.video_id);
    p.thumbnailUrl = p.thumbnailUrl ?? str(videos[0]?.thumbnail_url);
    for (const img of images) if (str(img.hash)) p.hashes.push(str(img.hash) as string);
    for (const v of videos) if (str(v.video_id)) p.videoIds.push(str(v.video_id) as string);
  }

  // Medientyp
  const formats = Array.isArray(afs?.ad_formats) ? (afs?.ad_formats as unknown[]) : [];
  if (p.carousel.length > 0 || formats.includes("CAROUSEL")) p.mediaType = "carousel";
  else if (afsImages + afsVideos > 1) p.mediaType = "dynamic";
  else if (p.videoId || video || creative.object_type === "VIDEO") p.mediaType = "video";
  else if (p.imageHash || p.imageUrl || photo) p.mediaType = "image";

  if (p.imageHash) p.hashes.push(p.imageHash);
  if (p.videoId) p.videoIds.push(p.videoId);
  for (const c of p.carousel) {
    if (c.imageHash) p.hashes.push(c.imageHash);
    if (c.videoId) p.videoIds.push(c.videoId);
  }
  p.hashes = [...new Set(p.hashes)];
  p.videoIds = [...new Set(p.videoIds)];
  return p;
}

interface ImageInfo { hash: string; url: string | null; permalink_url: string | null }
/** thumbnails: Vorschaubilder des Videos, bevorzugtes zuerst, dann nach Fläche absteigend */
interface VideoInfo { id: string; source: string | null; picture: string | null; thumbnails: string[]; length: number | null }

/** Bild-URLs zu Hashes über /adimages?hashes=[…], in Paketen von 50. */
async function resolveImages(ctx: Ctx, hashes: string[]): Promise<Map<string, ImageInfo>> {
  const out = new Map<string, ImageInfo>();
  for (let i = 0; i < hashes.length; i += 50) {
    const chunk = hashes.slice(i, i + 50);
    const url = `${GRAPH}/${ctx.act}/adimages?hashes=${encodeURIComponent(JSON.stringify(chunk))}&fields=hash,url,permalink_url&limit=100`;
    try {
      for (const img of await metaListAll(ctx, url)) {
        const hash = str(img.hash);
        if (hash) out.set(hash, { hash, url: str(img.url), permalink_url: str(img.permalink_url) });
      }
    } catch (e) {
      if (e instanceof BudgetExceeded) throw e;
      noteError(ctx, `adimages: ${errMsg(e)}`);
    }
  }
  return out;
}

/** Videoquelle und Vorschaubild je Video-ID. Erst gebündelt über ?ids=, bei Fehler einzeln (ein kaputtes Video sperrt sonst alle). */
async function resolveVideos(ctx: Ctx, ids: string[]): Promise<Map<string, VideoInfo>> {
  const out = new Map<string, VideoInfo>();
  const fields = "source,picture,thumbnails{uri,width,height,is_preferred},length";
  const parse = (id: string, v: Json): VideoInfo => ({
    id,
    source: str(v.source),
    picture: str(v.picture),
    thumbnails: arr(obj(v.thumbnails)?.data)
      .map((t) => ({ uri: str(t.uri), flaeche: n(t.width) * n(t.height), bevorzugt: t.is_preferred === true }))
      .filter((t): t is { uri: string; flaeche: number; bevorzugt: boolean } => !!t.uri)
      .sort((a, b) => Number(b.bevorzugt) - Number(a.bevorzugt) || b.flaeche - a.flaeche)
      .map((t) => t.uri),
    length: v.length === undefined ? null : n(v.length),
  });
  for (let i = 0; i < ids.length; i += 25) {
    const chunk = ids.slice(i, i + 25);
    try {
      const d = await metaGet(ctx, `${GRAPH}/?ids=${chunk.join(",")}&fields=${fields}`);
      for (const id of chunk) {
        const v = obj(d[id]);
        if (v) out.set(id, parse(id, v));
      }
    } catch (e) {
      if (e instanceof BudgetExceeded) throw e;
      for (const id of chunk) {
        try {
          out.set(id, parse(id, await metaGet(ctx, `${GRAPH}/${id}?fields=${fields}`)));
        } catch (e2) {
          if (e2 instanceof BudgetExceeded) throw e2;
          noteError(ctx, `video ${id}: ${errMsg(e2)}`);
        }
      }
    }
  }
  return out;
}

// ── Schritt A: Struktur ──────────────────────────────────────────────────────

const STATUS_FILTER_CAMPAIGN = ["ACTIVE", "PAUSED", "DELETED", "ARCHIVED", "IN_PROCESS", "WITH_ISSUES"];
const STATUS_FILTER_ADSET = [...STATUS_FILTER_CAMPAIGN, "CAMPAIGN_PAUSED"];
const STATUS_FILTER_AD = [
  ...STATUS_FILTER_ADSET, "ADSET_PAUSED", "PENDING_REVIEW", "DISAPPROVED", "PREAPPROVED", "PENDING_BILLING_INFO",
];
// Vorschaubild in VORSCHAU_KANTE px über die Feldexpansion; ohne sie ist thumbnail_url 64 × 64 px (gemessen 26.09.2026 an
// Klangwerk: 64 × 64 ohne, 1080 × 1080 mit Expansion)
const AD_FIELDS = [
  "id", "name", "status", "effective_status", "adset_id", "campaign_id", "created_time", "updated_time",
  `creative.thumbnail_width(${VORSCHAU_KANTE}).thumbnail_height(${VORSCHAU_KANTE}){id,name,title,body,object_story_spec,asset_feed_spec,image_hash,image_url,thumbnail_url,video_id,call_to_action_type,link_url,effective_object_story_id,object_type,url_tags,degrees_of_freedom_spec}`,
].join(",");
const CAMPAIGN_FIELDS = [
  "id", "name", "objective", "status", "effective_status", "buying_type", "daily_budget", "lifetime_budget", "bid_strategy",
  "created_time", "start_time", "stop_time",
].join(",");
const ADSET_FIELDS = [
  "id", "name", "campaign_id", "status", "effective_status", "daily_budget", "lifetime_budget", "bid_strategy", "bid_amount",
  "optimization_goal", "billing_event", "promoted_object", "attribution_spec", "targeting", "start_time", "end_time", "created_time",
].join(",");

/**
 * Währungen, die Meta ohne Nachkommastellen führt (Offset 1 laut Metas Währungstabelle). Alle anderen haben Offset 100:
 * ein daily_budget von "4000" in USD sind 40 $.
 */
const OFFSET_EINS = new Set(["CLP", "COP", "CRC", "HUF", "ISK", "IDR", "JPY", "KRW", "PYG", "TWD", "VND"]);

export function waehrungsOffset(currency: string | null | undefined): number {
  return currency && OFFSET_EINS.has(currency.toUpperCase()) ? 1 : 100;
}

/** Budget aus Metas kleinster Einheit in die Kontowährung. Fehlt es oder ist es 0, ist es nicht gesetzt (null). */
export function metaBetrag(x: unknown, offset: number): number | null {
  const v = typeof x === "string" ? parseFloat(x) : typeof x === "number" ? x : NaN;
  if (!Number.isFinite(v) || v <= 0) return null;
  return v / offset;
}

function zeit(x: unknown): Date | null {
  const s = str(x);
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

const jsonOderNull = (x: Json | null): Prisma.InputJsonValue | typeof Prisma.DbNull => (x ? (x as Prisma.InputJsonValue) : Prisma.DbNull);

function filterParam(statuses: string[]): string {
  return encodeURIComponent(JSON.stringify([{ field: "effective_status", operator: "IN", value: statuses }]));
}

interface CampaignInfo { name: string; objective: string | null }
interface AdsetInfo { name: string; campaignId: string | null; targeting: Json | null }

async function stepStructure(ctx: Ctx): Promise<void> {
  ensureBudget(ctx, 20_000);
  // Kampagnen und Gruppen sind klein und werden je Aufruf frisch gelesen, nur die Anzeigenliste hat einen Cursor.
  const campaigns = new Map<string, CampaignInfo>();
  const campaignRows = await metaListAll(ctx, `${GRAPH}/${ctx.act}/campaigns?fields=${CAMPAIGN_FIELDS}&filtering=${filterParam(STATUS_FILTER_CAMPAIGN)}&limit=200`);
  for (const c of campaignRows) {
    const id = str(c.id);
    if (id) campaigns.set(id, { name: str(c.name) ?? id, objective: str(c.objective) });
  }
  const adsets = new Map<string, AdsetInfo>();
  const adsetRows = await metaListAll(ctx, `${GRAPH}/${ctx.act}/adsets?fields=${ADSET_FIELDS}&filtering=${filterParam(STATUS_FILTER_ADSET)}&limit=100`);
  for (const a of adsetRows) {
    const id = str(a.id);
    if (id) adsets.set(id, { name: str(a.name) ?? id, campaignId: str(a.campaign_id), targeting: obj(a.targeting) });
  }
  // Kampagnen und Ad Sets für das Kampagnen-Board spiegeln (vollständig bei jedem Aufruf, kein updated_since)
  await upsertCampaigns(ctx, campaignRows);
  await upsertAdsets(ctx, adsetRows);

  const buildUrl = (after: string | null | undefined, withUpdatedSince: boolean): string => {
    let url = `${GRAPH}/${ctx.act}/ads?fields=${AD_FIELDS}&filtering=${filterParam(STATUS_FILTER_AD)}&limit=50`;
    if (withUpdatedSince && ctx.cursor.updatedSince) url += `&updated_since=${ctx.cursor.updatedSince}`;
    if (after) url += `&after=${encodeURIComponent(after)}`;
    return url;
  };

  let useUpdatedSince = !!ctx.cursor.updatedSince;
  let next: string | undefined = buildUrl(ctx.cursor.adsAfter, useUpdatedSince);
  while (next) {
    ensureBudget(ctx, 20_000);
    let page: GraphPage;
    try {
      page = (await metaGet(ctx, next)) as GraphPage;
    } catch (e) {
      if (e instanceof MetaRequestError && e.code === 100 && useUpdatedSince) {
        // updated_since nicht akzeptiert: dann alle Anzeigen lesen
        useUpdatedSince = false;
        noteError(ctx, `updated_since abgelehnt, lese alle Anzeigen: ${e.message}`);
        next = buildUrl(ctx.cursor.adsAfter, false);
        continue;
      }
      if (e instanceof MetaRequestError && e.code === 100 && ctx.cursor.adsAfter) {
        // Paging-Cursor abgelaufen: von vorn, Upserts sind idempotent
        ctx.cursor.adsAfter = null;
        await saveProgress(ctx);
        next = buildUrl(null, useUpdatedSince);
        continue;
      }
      throw e;
    }
    const ads = page.data ?? [];
    if (ads.length > 0) await upsertAdsPage(ctx, ads, campaigns, adsets);
    ctx.counters.adsImported += ads.length;
    ctx.cursor.adsAfter = page.paging?.next ? page.paging.cursors?.after ?? null : null;
    await saveProgress(ctx);
    next = page.paging?.next;
  }

  ctx.cursor.step = "lifetime";
  ctx.cursor.adsAfter = null;
  ctx.cursor.mediaAfterAdId = null;
  await saveProgress(ctx);
}

async function upsertCampaigns(ctx: Ctx, rows: Json[]): Promise<void> {
  const offset = waehrungsOffset(ctx.currency);
  const jetzt = new Date();
  for (const c of rows) {
    const campaignId = str(c.id);
    if (!campaignId) continue;
    const data = {
      name: str(c.name) ?? campaignId,
      objective: str(c.objective),
      status: str(c.status) ?? "UNKNOWN",
      effectiveStatus: str(c.effective_status),
      buyingType: str(c.buying_type),
      dailyBudget: metaBetrag(c.daily_budget, offset),
      lifetimeBudget: metaBetrag(c.lifetime_budget, offset),
      bidStrategy: str(c.bid_strategy),
      createdTime: zeit(c.created_time),
      startTime: zeit(c.start_time),
      stopTime: zeit(c.stop_time),
      raw: c as Prisma.InputJsonValue,
      lastSyncedAt: jetzt,
    };
    await prisma.metaCampaign.upsert({
      where: { clientId_campaignId: { clientId: ctx.clientId, campaignId } },
      create: { clientId: ctx.clientId, campaignId, ...data },
      update: data,
    });
  }
}

async function upsertAdsets(ctx: Ctx, rows: Json[]): Promise<void> {
  const offset = waehrungsOffset(ctx.currency);
  const jetzt = new Date();
  for (const a of rows) {
    const adsetId = str(a.id);
    if (!adsetId) continue;
    const attribution = Array.isArray(a.attribution_spec) ? (a.attribution_spec as Prisma.InputJsonValue) : Prisma.DbNull;
    const data = {
      campaignId: str(a.campaign_id) ?? "",
      name: str(a.name) ?? adsetId,
      status: str(a.status) ?? "UNKNOWN",
      effectiveStatus: str(a.effective_status),
      dailyBudget: metaBetrag(a.daily_budget, offset),
      lifetimeBudget: metaBetrag(a.lifetime_budget, offset),
      bidStrategy: str(a.bid_strategy),
      bidAmount: metaBetrag(a.bid_amount, offset),
      optimizationGoal: str(a.optimization_goal),
      billingEvent: str(a.billing_event),
      promotedObject: jsonOderNull(obj(a.promoted_object)),
      attributionSpec: attribution,
      targeting: jsonOderNull(obj(a.targeting)),
      startTime: zeit(a.start_time),
      endTime: zeit(a.end_time),
      createdTime: zeit(a.created_time),
      raw: a as Prisma.InputJsonValue,
      lastSyncedAt: jetzt,
    };
    await prisma.metaAdSet.upsert({
      where: { clientId_adsetId: { clientId: ctx.clientId, adsetId } },
      create: { clientId: ctx.clientId, adsetId, ...data },
      update: data,
    });
  }
}

// ── Schritt A2: Laufzeitwerte je Kampagne ────────────────────────────────────

const LIFETIME_FIELDS = "campaign_id,campaign_name,spend,impressions,inline_link_clicks,actions,action_values";
/** Meta liefert Insights höchstens 37 Monate zurück. */
const MAX_MONATE = 37;

/** Frühester Tag, den Meta noch liefert: heute minus 37 Monate, einen Tag Puffer. */
export function fruehesterInsightsTag(heute: string): string {
  const d = new Date(`${heute}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - MAX_MONATE);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/**
 * Ein Insights-Aufruf auf Kontoebene (`level=campaign`, ohne `time_increment`, mit Paging) vom frühesten Start einer
 * Kampagne bis heute, höchstens 37 Monate. Nie `date_preset=maximum` je Objekt: das hängt bei Meta minutenlang.
 * Ein Fehler hier stoppt den Import nicht, er steht in den Hinweisen des Laufs.
 */
async function stepLifetime(ctx: Ctx): Promise<void> {
  try {
    await leseLaufzeitwerte(ctx);
  } catch (e) {
    if (e instanceof BudgetExceeded) throw e;
    noteError(ctx, `Laufzeitwerte: ${errMsg(e)}`);
  }
  ctx.cursor.mediaAfterAdId = null;
  // Zahlen vor Medien: Der Medienschritt kann bei vielen Videos mehrere Läufe dauern und darf die Tageszahlen nicht
  // aufhalten (Alpenquell hing vom 28. bis 30.09.2026 drei Tage im Medienschritt, ohne neue Tageszahlen).
  ctx.cursor.step = "insights";
  ctx.cursor.blockStart = ctx.cursor.since;
  ctx.cursor.blockDays = BLOCK_DAYS;
  ctx.cursor.pageAfter = null;
  await saveProgress(ctx);
}

async function leseLaufzeitwerte(ctx: Ctx): Promise<void> {
  const kampagnen = await prisma.metaCampaign.findMany({
    where: { clientId: ctx.clientId },
    select: { campaignId: true, createdTime: true, startTime: true, stopTime: true },
  });
  const heute = dayIn(ctx.tz);
  const grenze = fruehesterInsightsTag(heute);
  const beginnVon = (k: { createdTime: Date | null; startTime: Date | null }): Date | null => {
    const t = [k.createdTime, k.startTime].filter((x): x is Date => !!x).map((x) => x.getTime());
    return t.length ? new Date(Math.min(...t)) : null;
  };
  const anfaenge = kampagnen.map(beginnVon).filter((x): x is Date => !!x).map((d) => dayIn(ctx.tz, d));
  if (anfaenge.length === 0) return;
  let since = anfaenge.reduce((a, b) => (a < b ? a : b));
  if (since < grenze) since = grenze;
  if (since > heute) since = heute;

  const params = new URLSearchParams({
    level: "campaign",
    time_range: JSON.stringify({ since, until: heute }),
    fields: LIFETIME_FIELDS,
    action_attribution_windows: JSON.stringify(["7d_click", "1d_view"]),
    limit: "500",
  });
  const mitFilter = new URLSearchParams(params);
  mitFilter.set("filtering", JSON.stringify([{ field: "campaign.effective_status", operator: "IN", value: STATUS_FILTER_CAMPAIGN }]));
  let rows: InsightRow[];
  try {
    rows = (await metaListAll(ctx, `${GRAPH}/${ctx.act}/insights?${mitFilter}`)) as unknown as InsightRow[];
  } catch (e) {
    if (!(e instanceof MetaRequestError) || e.code !== 100) throw e;
    noteError(ctx, `Laufzeitwerte ohne Statusfilter gelesen: ${e.message}`);
    rows = (await metaListAll(ctx, `${GRAPH}/${ctx.act}/insights?${params}`)) as unknown as InsightRow[];
  }

  const jeKampagne = new Map<string, InsightRow>();
  for (const r of rows) if (r.campaign_id) jeKampagne.set(r.campaign_id, r);
  const bekannt = new Set(kampagnen.map((k) => k.campaignId));
  const liste = [...kampagnen];
  for (const [campaignId, r] of jeKampagne) {
    if (bekannt.has(campaignId)) continue;
    // Kampagne mit Zahlen, die in der Liste fehlt (gelöscht): Stub, damit Spend und Käufe im Archiv zählen
    await prisma.metaCampaign.upsert({
      where: { clientId_campaignId: { clientId: ctx.clientId, campaignId } },
      create: { clientId: ctx.clientId, campaignId, name: r.campaign_name ?? campaignId, status: "UNKNOWN" },
      update: {},
    });
    liste.push({ campaignId, createdTime: null, startTime: null, stopTime: null });
  }

  const stand = new Date();
  for (const k of liste) {
    const r = jeKampagne.get(k.campaignId);
    const beginn = beginnVon(k);
    // Ohne Zeile hat die Kampagne im Zeitraum nichts ausgeliefert. 0 nur, wenn sie ganz im Zeitraum liegt.
    const ganzImZeitraum = !!beginn && dayIn(ctx.tz, beginn) >= since;
    const werte = r
      ? {
          lebenSpend: n(r.spend),
          lebenImpressions: Math.round(n(r.impressions)),
          lebenLinkClicks: Math.round(n(r.inline_link_clicks)),
          lebenKaeufeKlick: Math.round(actionWindow(r, "purchase", "7d_click")),
          lebenKaeufeView: Math.round(actionWindow(r, "purchase", "1d_view")),
          lebenUmsatzKlick: action(r, "purchase", true),
          lebenStand: stand,
        }
      : ganzImZeitraum
        ? { lebenSpend: 0, lebenImpressions: 0, lebenLinkClicks: 0, lebenKaeufeKlick: 0, lebenKaeufeView: 0, lebenUmsatzKlick: 0, lebenStand: stand }
        : {};
    await prisma.metaCampaign.update({
      where: { clientId_campaignId: { clientId: ctx.clientId, campaignId: k.campaignId } },
      data: {
        lebenVon: beginn ? dateOf(dayIn(ctx.tz, beginn)) : null,
        lebenBis: k.stopTime && k.stopTime.getTime() <= stand.getTime() ? dateOf(dayIn(ctx.tz, k.stopTime)) : null,
        ...werte,
      },
    });
  }
}

async function upsertAdsPage(ctx: Ctx, ads: Json[], campaigns: Map<string, CampaignInfo>, adsets: Map<string, AdsetInfo>): Promise<void> {
  const parsed = ads.map((ad) => ({ ad, creative: parseCreative(obj(ad.creative)) }));
  const hashes = [...new Set(parsed.flatMap((p) => p.creative.hashes))];
  const videoIds = [...new Set(parsed.flatMap((p) => p.creative.videoIds))];
  const images = hashes.length ? await resolveImages(ctx, hashes) : new Map<string, ImageInfo>();
  const videos = videoIds.length ? await resolveVideos(ctx, videoIds) : new Map<string, VideoInfo>();

  const adIds = parsed.map((p) => str(p.ad.id)).filter((x): x is string => !!x);
  const existing = new Map(
    (await prisma.metaAd.findMany({
      where: { clientId: ctx.clientId, adId: { in: adIds } },
      select: { id: true, adId: true, imageHash: true, videoId: true, imageUrl: true, videoUrl: true, thumbnailUrl: true },
    })).map((e) => [e.adId, e]),
  );

  for (const { ad, creative: c } of parsed) {
    const adId = str(ad.id);
    if (!adId) continue;
    const adsetId = str(ad.adset_id) ?? "";
    const campaignId = str(ad.campaign_id) ?? adsets.get(adsetId)?.campaignId ?? "";
    const adset = adsets.get(adsetId);
    const campaign = campaigns.get(campaignId);
    const video = c.videoId ? videos.get(c.videoId) ?? null : null;
    const imageSourceUrl = (c.imageHash ? images.get(c.imageHash)?.url : null) ?? c.imageUrl ?? null;
    const videoSourceUrl = video?.source ?? null;
    // Großes Vorschaubild: thumbnail_url in 1080 px (bzw. das Vorschaubild aus video_data), sonst das bevorzugte bzw.
    // größte Vorschaubild des Videos, erst zuletzt `picture` (160 px)
    const thumbnailSource = c.thumbnailUrl ?? video?.thumbnails[0] ?? video?.picture ?? null;
    const carousel = c.carousel.map((card) => ({
      ...card,
      imageUrl: (card.imageHash ? images.get(card.imageHash)?.url : null) ?? card.imageUrl,
      videoUrl: card.videoId ? videos.get(card.videoId)?.source ?? null : null,
    }));
    const rawCreative = {
      creative: c.raw,
      adimages: c.hashes.map((h) => images.get(h)).filter((x): x is ImageInfo => !!x),
      video,
    };
    const prev = existing.get(adId);
    const imageChanged = !prev || prev.imageHash !== c.imageHash;
    const videoChanged = !prev || prev.videoId !== c.videoId;
    // Nur große Kopien (Pfad `vorschau-…`) bleiben stehen; ältere Kopien des 64-px-Vorschaubilds (`thumb-…`) werden durch
    // die große Meta-URL ersetzt und im nächsten Medienschritt neu kopiert. So hat auch der Scope konto das große Bild.
    const thumbIsCopy = istGrosseVorschauKopie(prev?.thumbnailUrl);

    const base = {
      adsetId,
      adsetName: adset?.name ?? str(ad.adset_name) ?? adsetId,
      campaignId,
      campaignName: campaign?.name ?? campaignId,
      campaignObjective: campaign?.objective ?? null,
      name: str(ad.name) ?? adId,
      status: str(ad.status) ?? "UNKNOWN",
      effectiveStatus: str(ad.effective_status),
      createdTime: str(ad.created_time) ? new Date(str(ad.created_time) as string) : null,
      updatedTime: str(ad.updated_time) ? new Date(str(ad.updated_time) as string) : null,
      creativeId: c.creativeId,
      creativeKey: creativeSchluessel({
        adId, creativeId: c.creativeId, mediaType: c.mediaType, imageHash: c.imageHash, videoId: c.videoId,
        carousel: c.carousel, assetFeedSpec: c.assetFeedSpec,
      }),
      headline: c.headline,
      primaryText: c.primaryText,
      description: c.description,
      callToAction: c.callToAction,
      linkUrl: c.linkUrl,
      displayUrl: c.displayUrl,
      mediaType: c.mediaType,
      imageHash: c.imageHash,
      imageSourceUrl,
      videoId: c.videoId,
      videoSourceUrl,
      carousel: carousel.length ? (carousel as unknown as Prisma.InputJsonValue) : Prisma.DbNull,
      objectStorySpec: c.objectStorySpec ? (c.objectStorySpec as Prisma.InputJsonValue) : Prisma.DbNull,
      assetFeedSpec: c.assetFeedSpec ? (c.assetFeedSpec as Prisma.InputJsonValue) : Prisma.DbNull,
      rawCreative: rawCreative as unknown as Prisma.InputJsonValue,
      rawTargeting: adset?.targeting ? (adset.targeting as Prisma.InputJsonValue) : Prisma.DbNull,
      urlTags: c.urlTags,
      advantageCreative: jsonOderNull(c.degreesOfFreedom),
      lastSyncedAt: new Date(),
    };
    await prisma.metaAd.upsert({
      where: { clientId_adId: { clientId: ctx.clientId, adId } },
      create: { ...base, clientId: ctx.clientId, adId, imageUrl: null, videoUrl: null, thumbnailUrl: thumbnailSource },
      update: {
        ...base,
        // Kopien nur verwerfen, wenn sich das Medium geändert hat; sonst bleibt die Blob-URL stehen
        ...(imageChanged ? { imageUrl: null } : {}),
        ...(videoChanged ? { videoUrl: null } : {}),
        ...(thumbIsCopy && !imageChanged && !videoChanged ? {} : { thumbnailUrl: thumbnailSource }),
      },
    });
  }
}

// ── Schritt B: Medien nach Blob ──────────────────────────────────────────────

type MediaAd = Prisma.MetaAdGetPayload<{
  select: { id: true; adId: true; imageHash: true; imageSourceUrl: true; imageUrl: true; videoId: true; videoSourceUrl: true; videoUrl: true; thumbnailUrl: true };
}>;

interface Downloaded { buffer: Buffer; contentType: string }

/** Lädt eine Datei bis maxBytes; darüber (laut Content-Length oder beim Lesen) kommt null zurück. */
async function download(ctx: Ctx, url: string, maxBytes: number): Promise<Downloaded | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.min(FETCH_TIMEOUT_MS * 2, Math.max(10_000, timeLeft(ctx) - 10_000)));
  try {
    const res = await fetch(url, { signal: controller.signal, cache: "no-store" });
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
    const len = n(res.headers.get("content-length"));
    if (len > maxBytes) {
      controller.abort();
      return null;
    }
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        controller.abort();
        return null;
      }
      chunks.push(value);
    }
    return { buffer: Buffer.concat(chunks), contentType: res.headers.get("content-type")?.split(";")[0] ?? "application/octet-stream" };
  } finally {
    clearTimeout(timer);
  }
}

function extFor(contentType: string, fallback: string): string {
  if (contentType.includes("png")) return "png";
  if (contentType.includes("gif")) return "gif";
  if (contentType.includes("webp")) return "webp";
  if (contentType.includes("jpeg") || contentType.includes("jpg")) return "jpg";
  if (contentType.includes("mp4")) return "mp4";
  if (contentType.includes("quicktime")) return "mov";
  if (contentType.includes("webm")) return "webm";
  return fallback;
}

async function copyToBlob(ctx: Ctx, sourceUrl: string, pathBase: string, maxBytes: number, fallbackExt: string): Promise<string | null> {
  const file = await download(ctx, sourceUrl, maxBytes);
  if (!file) return null;
  const blob = await put(`${pathBase}.${extFor(file.contentType, fallbackExt)}`, file.buffer, {
    access: "public",
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: file.contentType,
  });
  return blob.url;
}

async function stepMedia(ctx: Ctx): Promise<void> {
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    noteError(ctx, "BLOB_READ_WRITE_TOKEN fehlt, Medien nicht kopiert");
  } else {
    for (;;) {
      ensureBudget(ctx, 25_000);
      const ads: MediaAd[] = await prisma.metaAd.findMany({
        where: {
          clientId: ctx.clientId,
          adId: { gt: ctx.cursor.mediaAfterAdId ?? "" },
          OR: [
            { imageSourceUrl: { not: null }, imageUrl: null },
            { videoSourceUrl: { not: null }, videoUrl: null },
            { thumbnailUrl: { not: null }, NOT: { thumbnailUrl: { contains: BLOB_HOST } } },
          ],
        },
        orderBy: { adId: "asc" },
        take: 10,
        select: { id: true, adId: true, imageHash: true, imageSourceUrl: true, imageUrl: true, videoId: true, videoSourceUrl: true, videoUrl: true, thumbnailUrl: true },
      });
      if (ads.length === 0) break;
      for (const ad of ads) {
        ensureBudget(ctx, 25_000);
        await copyMediaForAd(ctx, ad);
        ctx.cursor.mediaAfterAdId = ad.adId;
      }
      await saveProgress(ctx);
    }
  }
  ctx.cursor.medienFertig = true;
  ctx.cursor.mediaAfterAdId = null;
  if (ctx.cursor.zahlenFertig) {
    ctx.cursor.step = "totals";
  } else {
    // Lauf aus der Zeit vor dem 30.09.2026 (Medien vor Zahlen): Zahlen jetzt nachholen
    ctx.cursor.step = "insights";
    ctx.cursor.blockStart = ctx.cursor.since;
    ctx.cursor.blockDays = BLOCK_DAYS;
    ctx.cursor.pageAfter = null;
  }
  await saveProgress(ctx);
}

/** Ein Fehler je Datei zählt und wird notiert, der Import läuft weiter. */
async function copyMediaForAd(ctx: Ctx, ad: MediaAd): Promise<void> {
  const base = `meta/${ctx.clientId}/${ad.adId}`;
  const data: Prisma.MetaAdUpdateInput = {};
  if (ad.imageSourceUrl && !ad.imageUrl) {
    try {
      const url = await copyToBlob(ctx, ad.imageSourceUrl, `${base}/${ad.imageHash ?? "image"}`, MAX_IMAGE_BYTES, "jpg");
      if (url) {
        data.imageUrl = url;
        ctx.counters.mediaCopied++;
      }
    } catch (e) {
      if (e instanceof BudgetExceeded) throw e;
      ctx.cursor.mediaErrors = (ctx.cursor.mediaErrors ?? 0) + 1;
      noteError(ctx, `Bild ${ad.adId}: ${errMsg(e)}`);
    }
  }
  if (ad.thumbnailUrl && !ad.thumbnailUrl.includes(BLOB_HOST)) {
    try {
      const url = await copyToBlob(ctx, ad.thumbnailUrl, `${base}/${VORSCHAU_PRAEFIX}${ad.videoId ?? ad.imageHash ?? "bild"}`, MAX_IMAGE_BYTES, "jpg");
      if (url) {
        data.thumbnailUrl = url;
        ctx.counters.mediaCopied++;
      }
    } catch (e) {
      if (e instanceof BudgetExceeded) throw e;
      ctx.cursor.mediaErrors = (ctx.cursor.mediaErrors ?? 0) + 1;
      noteError(ctx, `Thumbnail ${ad.adId}: ${errMsg(e)}`);
    }
  }
  if (ad.videoSourceUrl && !ad.videoUrl) {
    try {
      const url = await copyToBlob(ctx, ad.videoSourceUrl, `${base}/${ad.videoId ?? "video"}`, MAX_VIDEO_BYTES, "mp4");
      if (url) {
        data.videoUrl = url;
        ctx.counters.mediaCopied++;
      } else {
        // größer als 100 MB: bleibt nur als Quelle gemerkt
        noteError(ctx, `Video ${ad.adId} über 100 MB, nicht kopiert`);
      }
    } catch (e) {
      if (e instanceof BudgetExceeded) throw e;
      ctx.cursor.mediaErrors = (ctx.cursor.mediaErrors ?? 0) + 1;
      noteError(ctx, `Video ${ad.adId}: ${errMsg(e)}`);
    }
  }
  if (Object.keys(data).length > 0) await prisma.metaAd.update({ where: { id: ad.id }, data });
}

// ── Schritt C: Tageszahlen ───────────────────────────────────────────────────

const DAY_FIELDS = [
  "campaign_id", "campaign_name", "adset_id", "adset_name", "ad_id", "ad_name",
  "spend", "impressions", "reach", "frequency", "clicks", "inline_link_clicks",
  "outbound_clicks", "actions", "action_values",
  "video_thruplay_watched_actions",
  "video_p25_watched_actions", "video_p50_watched_actions",
  "video_p75_watched_actions", "video_p95_watched_actions",
  // Stufe 1 (30.09.2026): Watch Time, 100 %, 30 s und die Wiedergabekurve je Sekunde
  "video_p100_watched_actions", "video_play_actions", "video_30_sec_watched_actions",
  "video_avg_time_watched_actions", "video_play_curve_actions",
].join(",");

function insightsUrl(ctx: Ctx, since: string, until: string, extra: Record<string, string>, after: string | null | undefined): string {
  const p = new URLSearchParams({
    level: "ad",
    time_increment: "1",
    time_range: JSON.stringify({ since, until }),
    limit: "500",
    ...extra,
  });
  if (after) p.set("after", after);
  return `${GRAPH}/${ctx.act}/insights?${p}`;
}

/**
 * Conversions im 7-Tage-Klick-Fenster. Meta lässt `7d_click` weg, wenn es im Klickfenster nichts gab; steht dann ein
 * anderes Fenster da (`1d_view`), ist der Wert 0 und nicht `value` (sonst zählen View-Käufe mit, bis 30.09.2026 ein
 * Fehler: Umsatz und Warenkörbe lagen dadurch über der Live-Lesung). `value` nur, wenn Meta gar keine Fenster liefert.
 */
function action(row: InsightRow, kind: string, values = false): number {
  const a = ((values ? row.action_values : row.actions) ?? []).find((x) => x.action_type === kind);
  if (!a) return 0;
  if (a["7d_click"] !== undefined) return n(a["7d_click"]);
  return a["1d_view"] !== undefined ? 0 : n(a.value);
}

function actionWindow(row: InsightRow, kind: string, window: "7d_click" | "1d_view"): number {
  const a = (row.actions ?? []).find((x) => x.action_type === kind);
  return a ? n(a[window]) : 0;
}

/** Engagement (Video, ausgehende Klicks): immer `value`, nie ein Klickfenster. */
function listSum(list: MetaAction[] | undefined): number {
  return (list ?? []).reduce((s, a) => s + n(a.value), 0);
}

function video3s(row: InsightRow): number {
  const a = (row.actions ?? []).find((x) => x.action_type === "video_view");
  return a ? n(a.value) : 0;
}

/** Wiedergabekurve: Prozent der Wiedergaben, die Sekunde i noch laufen (Meta: 0 bis 14 s, danach Stufen). */
function videoCurve(row: InsightRow): number[] | null {
  const eintrag = (row.video_play_curve_actions ?? []).find((x) => Array.isArray(x.value));
  if (!eintrag || !Array.isArray(eintrag.value)) return null;
  const werte = (eintrag.value as unknown[]).map((v) => n(v));
  return werte.some((v) => v > 0) ? werte : null;
}

/** Meta-adId → MetaAd.id, für Anzeigen ohne Struktur-Zeile (gelöscht, nicht gelistet) wird ein Stub angelegt. */
async function metaAdIdFor(ctx: Ctx, row: InsightRow): Promise<string> {
  if (!ctx.adIds) {
    const rows = await prisma.metaAd.findMany({ where: { clientId: ctx.clientId }, select: { id: true, adId: true } });
    ctx.adIds = new Map(rows.map((r) => [r.adId, r.id]));
  }
  const known = ctx.adIds.get(row.ad_id);
  if (known) return known;
  const stub = await prisma.metaAd.upsert({
    where: { clientId_adId: { clientId: ctx.clientId, adId: row.ad_id } },
    create: {
      clientId: ctx.clientId, adId: row.ad_id, name: row.ad_name ?? row.ad_id,
      adsetId: row.adset_id ?? "", adsetName: row.adset_name ?? "", campaignId: row.campaign_id ?? "", campaignName: row.campaign_name ?? "",
      status: "UNKNOWN", mediaType: "unknown",
    },
    update: {},
    select: { id: true },
  });
  ctx.adIds.set(row.ad_id, stub.id);
  return stub.id;
}

async function upsertInsightDays(ctx: Ctx, rows: InsightRow[]): Promise<void> {
  const values: Prisma.Sql[] = [];
  for (const r of rows) {
    if (!r.ad_id || !r.date_start) continue;
    const metaAdId = await metaAdIdFor(ctx, r);
    values.push(Prisma.sql`(
      ${newId()}, ${ctx.clientId}, ${metaAdId}, ${r.ad_id}, ${r.date_start}::date,
      ${n(r.spend)}, ${Math.round(n(r.impressions))}, ${Math.round(n(r.reach))}, ${r.frequency === undefined ? null : n(r.frequency)},
      ${Math.round(n(r.clicks))}, ${Math.round(n(r.inline_link_clicks))}, ${Math.round(listSum(r.outbound_clicks))},
      ${Math.round(action(r, "landing_page_view"))}, ${Math.round(action(r, "view_content"))}, ${Math.round(action(r, "add_to_cart"))},
      ${Math.round(action(r, "initiate_checkout"))}, ${Math.round(actionWindow(r, "purchase", "7d_click"))}, ${action(r, "purchase", true)},
      ${Math.round(actionWindow(r, "purchase", "1d_view"))}, ${Math.round(video3s(r))}, ${Math.round(listSum(r.video_thruplay_watched_actions))},
      ${Math.round(listSum(r.video_p25_watched_actions))}, ${Math.round(listSum(r.video_p50_watched_actions))},
      ${Math.round(listSum(r.video_p75_watched_actions))}, ${Math.round(listSum(r.video_p95_watched_actions))},
      ${Math.round(listSum(r.video_p100_watched_actions))}, ${Math.round(listSum(r.video_play_actions))},
      ${Math.round(listSum(r.video_30_sec_watched_actions))},
      ${listSum(r.video_avg_time_watched_actions) * listSum(r.video_play_actions)},
      ${videoCurve(r) ? JSON.stringify(videoCurve(r)) : null}::jsonb,
      ${JSON.stringify(r)}::jsonb, now(), now()
    )`);
  }
  for (let i = 0; i < values.length; i += 200) {
    await prisma.$executeRaw`
      INSERT INTO "MetaAdInsightDay" (
        "id", "clientId", "metaAdId", "adId", "date",
        "spend", "impressions", "reach", "frequency",
        "clicks", "linkClicks", "outboundClicks",
        "landingPageViews", "viewContent", "addToCart",
        "initiateCheckout", "purchases", "purchaseValue",
        "purchasesView", "video3s", "thruPlays",
        "videoP25", "videoP50", "videoP75", "videoP95",
        "videoP100", "videoPlays", "video30s", "videoWatchSec", "videoCurve",
        "raw", "createdAt", "updatedAt"
      ) VALUES ${Prisma.join(values.slice(i, i + 200))}
      ON CONFLICT ("clientId", "adId", "date") DO UPDATE SET
        "metaAdId" = EXCLUDED."metaAdId", "spend" = EXCLUDED."spend", "impressions" = EXCLUDED."impressions",
        "reach" = EXCLUDED."reach", "frequency" = EXCLUDED."frequency", "clicks" = EXCLUDED."clicks",
        "linkClicks" = EXCLUDED."linkClicks", "outboundClicks" = EXCLUDED."outboundClicks",
        "landingPageViews" = EXCLUDED."landingPageViews", "viewContent" = EXCLUDED."viewContent",
        "addToCart" = EXCLUDED."addToCart", "initiateCheckout" = EXCLUDED."initiateCheckout",
        "purchases" = EXCLUDED."purchases", "purchaseValue" = EXCLUDED."purchaseValue",
        "purchasesView" = EXCLUDED."purchasesView", "video3s" = EXCLUDED."video3s", "thruPlays" = EXCLUDED."thruPlays",
        "videoP25" = EXCLUDED."videoP25", "videoP50" = EXCLUDED."videoP50", "videoP75" = EXCLUDED."videoP75",
        "videoP95" = EXCLUDED."videoP95", "videoP100" = EXCLUDED."videoP100", "videoPlays" = EXCLUDED."videoPlays",
        "video30s" = EXCLUDED."video30s", "videoWatchSec" = EXCLUDED."videoWatchSec", "videoCurve" = EXCLUDED."videoCurve",
        "raw" = EXCLUDED."raw", "updatedAt" = now()
    `;
  }
}

/**
 * Blockweise über den Zeitraum. Verlangt Meta weniger Daten (Code 1/99), wird der Block halbiert.
 * Ein abgelaufener Paging-Cursor startet den Block neu, Upserts sind idempotent.
 */
async function runBlocks(
  ctx: Ctx,
  extra: Record<string, string>,
  onRows: (rows: InsightRow[]) => Promise<void>,
): Promise<void> {
  let blockStart = ctx.cursor.blockStart ?? ctx.cursor.since;
  while (blockStart <= ctx.cursor.until) {
    const blockDays = Math.max(1, ctx.cursor.blockDays ?? BLOCK_DAYS);
    const blockEnd = minDay(addDays(blockStart, blockDays - 1), ctx.cursor.until);
    let next: string | undefined = insightsUrl(ctx, blockStart, blockEnd, extra, ctx.cursor.pageAfter);
    let restart = false;
    while (next) {
      ensureBudget(ctx, 20_000);
      let page: GraphPage;
      try {
        page = (await metaGet(ctx, next)) as GraphPage;
      } catch (e) {
        if (e instanceof MetaRequestError && e.tooMuchData && blockDays > 1) {
          ctx.cursor.blockDays = Math.max(1, Math.floor(blockDays / 2));
          ctx.cursor.pageAfter = null;
          await saveProgress(ctx);
          restart = true;
          break;
        }
        if (e instanceof MetaRequestError && e.code === 100 && ctx.cursor.pageAfter) {
          ctx.cursor.pageAfter = null;
          await saveProgress(ctx);
          restart = true;
          break;
        }
        throw e;
      }
      const rows = (page.data ?? []) as unknown as InsightRow[];
      if (rows.length > 0) await onRows(rows);
      ctx.cursor.blockStart = blockStart;
      ctx.cursor.pageAfter = page.paging?.next ? page.paging.cursors?.after ?? null : null;
      await saveProgress(ctx);
      next = page.paging?.next;
    }
    if (restart) continue;
    blockStart = addDays(blockEnd, 1);
    ctx.cursor.blockStart = blockStart;
    ctx.cursor.pageAfter = null;
    await saveProgress(ctx);
  }
}

async function stepInsights(ctx: Ctx): Promise<void> {
  await runBlocks(
    ctx,
    { fields: DAY_FIELDS, action_attribution_windows: JSON.stringify(["7d_click", "1d_view"]) },
    async (rows) => {
      await upsertInsightDays(ctx, rows);
      ctx.counters.daysImported += rows.length;
    },
  );
  if (ctx.cursor.schnell) {
    ctx.cursor.step = "totals";
    ctx.cursor.pageAfter = null;
    await saveProgress(ctx);
    return;
  }
  ctx.cursor.step = "breakdowns";
  ctx.cursor.breakdownKind = BREAKDOWN_ORDER[0];
  ctx.cursor.blockStart = ctx.cursor.since;
  ctx.cursor.blockDays = BLOCK_DAYS;
  ctx.cursor.pageAfter = null;
  await saveProgress(ctx);
}

// ── Schritt D: Aufschlüsselungen ─────────────────────────────────────────────

const BREAKDOWN_PARAMS: Record<BreakdownKind, string> = {
  age_gender: "age,gender",
  placement: "publisher_platform,platform_position",
  country: "country",
};
const BREAKDOWN_FIELDS = "ad_id,spend,impressions,clicks,inline_link_clicks,actions,action_values";

function breakdownKey(kind: BreakdownKind, r: InsightRow): string {
  if (kind === "age_gender") return `${r.age ?? "unknown"}|${r.gender ?? "unknown"}`;
  if (kind === "placement") return `${r.publisher_platform ?? "unknown"}|${r.platform_position ?? "unknown"}`;
  return r.country ?? "unknown";
}

async function upsertBreakdowns(ctx: Ctx, kind: BreakdownKind, rows: InsightRow[]): Promise<void> {
  const values: Prisma.Sql[] = [];
  for (const r of rows) {
    if (!r.ad_id || !r.date_start) continue;
    values.push(Prisma.sql`(
      ${newId()}, ${ctx.clientId}, ${r.ad_id}, ${r.date_start}::date, ${kind}, ${breakdownKey(kind, r)},
      ${n(r.spend)}, ${Math.round(n(r.impressions))}, ${Math.round(n(r.clicks))}, ${Math.round(n(r.inline_link_clicks))},
      ${Math.round(action(r, "purchase"))}, ${action(r, "purchase", true)}, now()
    )`);
  }
  for (let i = 0; i < values.length; i += 500) {
    await prisma.$executeRaw`
      INSERT INTO "MetaAdInsightBreakdown" (
        "id", "clientId", "adId", "date", "kind", "key",
        "spend", "impressions", "clicks", "linkClicks", "purchases", "purchaseValue", "createdAt"
      ) VALUES ${Prisma.join(values.slice(i, i + 500))}
      ON CONFLICT ("clientId", "adId", "date", "kind", "key") DO UPDATE SET
        "spend" = EXCLUDED."spend", "impressions" = EXCLUDED."impressions", "clicks" = EXCLUDED."clicks",
        "linkClicks" = EXCLUDED."linkClicks", "purchases" = EXCLUDED."purchases", "purchaseValue" = EXCLUDED."purchaseValue"
    `;
  }
}

async function stepBreakdowns(ctx: Ctx): Promise<void> {
  let idx = Math.max(0, BREAKDOWN_ORDER.indexOf(ctx.cursor.breakdownKind ?? BREAKDOWN_ORDER[0]));
  while (idx < BREAKDOWN_ORDER.length) {
    const kind = BREAKDOWN_ORDER[idx];
    ctx.cursor.breakdownKind = kind;
    await runBlocks(
      ctx,
      { fields: BREAKDOWN_FIELDS, breakdowns: BREAKDOWN_PARAMS[kind], action_attribution_windows: JSON.stringify(["7d_click"]) },
      (rows) => upsertBreakdowns(ctx, kind, rows),
    );
    idx++;
    ctx.cursor.breakdownKind = BREAKDOWN_ORDER[idx] ?? kind;
    ctx.cursor.blockStart = ctx.cursor.since;
    ctx.cursor.blockDays = BLOCK_DAYS;
    ctx.cursor.pageAfter = null;
    await saveProgress(ctx);
  }
  ctx.cursor.zahlenFertig = true;
  ctx.cursor.step = ctx.cursor.medienFertig ? "totals" : "media";
  await saveProgress(ctx);
}

// ── Schritt E: Summen ────────────────────────────────────────────────────────

async function stepTotals(ctx: Ctx): Promise<void> {
  await prisma.$executeRaw`
    UPDATE "MetaAd" m SET
      "spendTotal" = s.spend, "purchasesTotal" = s.purchases, "purchaseValueTotal" = s.value,
      "firstDay" = s.first, "lastDay" = s.last, "updatedAt" = now()
    FROM (
      SELECT "metaAdId", COALESCE(SUM("spend"), 0) AS spend, COALESCE(SUM("purchases"), 0)::int AS purchases,
             COALESCE(SUM("purchaseValue"), 0) AS value, MIN("date") AS first, MAX("date") AS last
      FROM "MetaAdInsightDay" WHERE "clientId" = ${ctx.clientId} GROUP BY "metaAdId"
    ) s
    WHERE m."id" = s."metaAdId" AND m."clientId" = ${ctx.clientId}
  `;
}

// ── Lauf verwalten ───────────────────────────────────────────────────────────

async function saveProgress(ctx: Ctx): Promise<void> {
  await prisma.metaImportRun.update({
    where: { id: ctx.runId },
    data: {
      cursor: ctx.cursor as unknown as Prisma.InputJsonValue,
      adsImported: ctx.counters.adsImported,
      daysImported: ctx.counters.daysImported,
      mediaCopied: ctx.counters.mediaCopied,
    },
  });
}

function rangeFor(scope: MetaImportScope, days: number | undefined, tz: string): { since: string; until: string } {
  const yesterday = addDays(dayIn(tz), -1);
  if (scope === "daily") return { since: addDays(yesterday, -2), until: yesterday };
  // konto: heute ist unvollständig und wird vom nächsten täglichen Lauf (bis gestern) überschrieben
  if (scope === "konto") return { since: addDays(dayIn(tz), -6), until: dayIn(tz) };
  const d = Math.max(1, Math.min(days ?? DEFAULT_DAYS, 3 * 365));
  return { since: addDays(dayIn(tz), -d), until: yesterday };
}

interface OpenRun { id: string; cursor: ImportCursor; scope: string; resumed: boolean }

/**
 * Offenen Lauf (running mit abgelaufener Sperre oder partial) fortsetzen, sonst neuen anlegen.
 * Ein gerade laufender, gesperrter Lauf wirft MetaImportBusyError.
 * Scope konto setzt nur einen offenen konto-Lauf fort; ein offener Lauf anderer Art bleibt liegen (der Cron setzt ihn fort).
 */
async function openOrCreateRun(clientId: string, scope: MetaImportScope, days: number | undefined, tz: string, lastImportAt: Date | null): Promise<OpenRun> {
  const open = await prisma.metaImportRun.findFirst({
    where: { clientId, status: { in: ["running", "partial"] } },
    orderBy: { startedAt: "desc" },
  });
  if (open) {
    const cursor = open.cursor as unknown as ImportCursor | null;
    if (open.status === "running" && cursor?.lockedUntil && new Date(cursor.lockedUntil) > new Date()) {
      throw new MetaImportBusyError();
    }
    const fremd = scope === "konto" && open.scope !== "konto";
    if (!fremd) {
      if (cursor?.step && cursor.since && cursor.until) return { id: open.id, cursor, scope: open.scope, resumed: true };
      await prisma.metaImportRun.update({
        where: { id: open.id },
        data: { status: "error", error: "Lauf ohne Cursor, neu gestartet", finishedAt: new Date() },
      });
    }
  }
  const { since, until } = rangeFor(scope, days, tz);
  const cursor: ImportCursor = {
    step: "structure",
    since,
    until,
    blockDays: BLOCK_DAYS,
    // daily: Struktur nur für Anzeigen, die sich seit dem letzten Import geändert haben (ein Tag Puffer)
    updatedSince: scope === "daily" && lastImportAt ? Math.floor(lastImportAt.getTime() / 1000) - 86_400 : undefined,
    ...(scope === "konto" ? { schnell: true } : {}),
    ...(scope === "metriken" ? { schnell: true, step: "insights" as const, blockStart: since } : {}),
  };
  const run = await prisma.metaImportRun.create({
    data: { clientId, scope, status: "running", von: dateOf(since), bis: dateOf(until), cursor: cursor as unknown as Prisma.InputJsonValue },
  });
  return { id: run.id, cursor, scope, resumed: false };
}

/**
 * Lauf für diesen Kunden anlegen oder den offenen übernehmen, ohne zu arbeiten.
 * Für Routen, die den Import per `after()` im Hintergrund starten und sofort die Lauf-ID zurückgeben.
 */
export async function prepareMetaImportRun(clientId: string, scope: MetaImportScope, days?: number): Promise<{ runId: string; resumed: boolean }> {
  const creds = await getMetaCredentials(clientId);
  if (!creds) throw new MetaImportConnectionError();
  const connection = await prisma.metaConnection.findUnique({ where: { clientId }, select: { timezone: true, lastImportAt: true } });
  const run = await openOrCreateRun(clientId, scope, days, safeTz(connection?.timezone), connection?.lastImportAt ?? null);
  return { runId: run.id, resumed: run.resumed };
}

/**
 * Einen Import-Lauf ausführen oder fortsetzen. Arbeitet bis `budgetMs` erreicht ist, sichert den Cursor und
 * gibt `partial` zurück; der nächste Aufruf (Cron oder manuell) setzt am Cursor fort. Alles idempotent.
 */
export async function runMetaImport(clientId: string, opts: RunMetaImportOptions): Promise<MetaImportResult> {
  const budgetMs = Math.max(30_000, opts.budgetMs ?? DEFAULT_BUDGET_MS);
  const deadline = Date.now() + budgetMs;
  const creds = await getMetaCredentials(clientId);
  if (!creds) throw new MetaImportConnectionError();
  const act = creds.adAccountId.startsWith("act_") ? creds.adAccountId : `act_${creds.adAccountId}`;

  let connection = await prisma.metaConnection.findUnique({ where: { clientId } });
  if (connection && (!connection.timezone || !connection.currency || !connection.accountName)) {
    const info = await refreshMetaAccountInfo(clientId);
    if (info.ok) connection = await prisma.metaConnection.findUnique({ where: { clientId } });
  }
  const tz = safeTz(connection?.timezone);

  const open = await openOrCreateRun(clientId, opts.scope, opts.days, tz, connection?.lastImportAt ?? null);
  const runRow = await prisma.metaImportRun.findUniqueOrThrow({ where: { id: open.id } });
  const cursor: ImportCursor = { ...open.cursor, lockedUntil: new Date(deadline + 60_000).toISOString() };
  const ctx: Ctx = {
    clientId,
    agencyId: connection?.agencyId ?? null,
    token: creds.accessToken,
    act,
    tz,
    currency: connection?.currency ?? null,
    runId: open.id,
    cursor,
    deadline,
    counters: { adsImported: runRow.adsImported, daysImported: runRow.daysImported, mediaCopied: runRow.mediaCopied },
    adIds: null,
  };
  await prisma.metaImportRun.update({ where: { id: open.id }, data: { status: "running", cursor: cursor as unknown as Prisma.InputJsonValue } });
  await prisma.metaConnection.updateMany({ where: { clientId }, data: { importStatus: "running" } });

  const result = (status: "done" | "partial"): MetaImportResult => ({
    runId: open.id,
    status,
    adsImported: ctx.counters.adsImported,
    daysImported: ctx.counters.daysImported,
    mediaCopied: ctx.counters.mediaCopied,
  });

  try {
    if (cursor.step === "structure") await stepStructure(ctx);
    if (cursor.step === "lifetime") await stepLifetime(ctx);
    // Alter Lauf (vor dem 30.09.2026) steht womöglich im Medienschritt, dann erst die Medien, danach die Zahlen
    if (cursor.step === "media" && !cursor.zahlenFertig) await stepMedia(ctx);
    if (cursor.step === "insights") await stepInsights(ctx);
    if (cursor.step === "breakdowns") await stepBreakdowns(ctx);
    if (cursor.step === "media") await stepMedia(ctx);
    if (cursor.step === "totals") await stepTotals(ctx);

    cursor.lockedUntil = null;
    const errorNote = cursor.errors?.length ? `${cursor.errors.length} Hinweise, letzter: ${cursor.errors[cursor.errors.length - 1]}` : null;
    await prisma.metaImportRun.update({
      where: { id: open.id },
      data: {
        status: "done", finishedAt: new Date(), cursor: cursor as unknown as Prisma.InputJsonValue, error: errorNote,
        adsImported: ctx.counters.adsImported, daysImported: ctx.counters.daysImported, mediaCopied: ctx.counters.mediaCopied,
      },
    });
    await prisma.metaConnection.updateMany({
      where: { clientId },
      // metriken liest keine Struktur: lastImportAt bleibt, sonst übersähe der nächste tägliche Lauf geänderte Anzeigen
      data: { ...(open.scope === "metriken" ? {} : { lastImportAt: new Date() }), importStatus: "done", importError: null },
    });
    void logMetaAction({
      action: "META_IMPORT_RUN", source: opts.scope === "daily" ? "SYSTEM_CRON" : "USER_MANUAL", clientId,
      agencyId: ctx.agencyId ?? undefined, targetId: open.id, success: true,
      details: { scope: open.scope, since: cursor.since, until: cursor.until, ...ctx.counters, hinweise: cursor.errors?.length ?? 0 },
    });
    return result("done");
  } catch (e) {
    cursor.lockedUntil = null;
    if (e instanceof BudgetExceeded) {
      await prisma.metaImportRun.update({
        where: { id: open.id },
        data: {
          status: "partial", cursor: cursor as unknown as Prisma.InputJsonValue,
          adsImported: ctx.counters.adsImported, daysImported: ctx.counters.daysImported, mediaCopied: ctx.counters.mediaCopied,
        },
      });
      await prisma.metaConnection.updateMany({ where: { clientId }, data: { importStatus: "running", importError: null } });
      return result("partial");
    }
    const message = errMsg(e).slice(0, 500);
    await prisma.metaImportRun.update({
      where: { id: open.id },
      data: {
        status: "error", error: message, finishedAt: new Date(), cursor: cursor as unknown as Prisma.InputJsonValue,
        adsImported: ctx.counters.adsImported, daysImported: ctx.counters.daysImported, mediaCopied: ctx.counters.mediaCopied,
      },
    });
    await prisma.metaConnection.updateMany({ where: { clientId }, data: { importStatus: "error", importError: message } });
    void logMetaAction({
      action: "META_IMPORT_RUN", source: opts.scope === "daily" ? "SYSTEM_CRON" : "USER_MANUAL", clientId,
      agencyId: ctx.agencyId ?? undefined, targetId: open.id, success: false, errorMessage: message,
    });
    throw e;
  }
}

/** Kennzahlen zum Stand des Imports für einen Kunden (Statusroute). */
export async function getMetaImportStatus(clientId: string) {
  // Nacheinander statt Promise.all: schont den Verbindungspool (Supabase-Pooler in Dev erlaubt 15)
  const connection = await prisma.metaConnection.findUnique({
    where: { clientId },
    select: { status: true, adAccountId: true, accountName: true, currency: true, timezone: true, lastImportAt: true, importStatus: true, importError: true },
  });
  const lastRun = await prisma.metaImportRun.findFirst({ where: { clientId }, orderBy: { startedAt: "desc" } });
  const adsTotal = await prisma.metaAd.count({ where: { clientId } });
  const byType = await prisma.metaAd.groupBy({ by: ["mediaType"], where: { clientId }, _count: { _all: true } });
  const withImage = await prisma.metaAd.count({ where: { clientId, imageUrl: { not: null } } });
  const withVideo = await prisma.metaAd.count({ where: { clientId, videoUrl: { not: null } } });
  const days = await prisma.metaAdInsightDay.aggregate({ where: { clientId }, _count: { _all: true }, _min: { date: true }, _max: { date: true }, _sum: { spend: true, purchases: true } });
  const breakdowns = await prisma.metaAdInsightBreakdown.groupBy({ by: ["kind"], where: { clientId }, _count: { _all: true } });
  const cursor = (lastRun?.cursor ?? null) as unknown as ImportCursor | null;
  return {
    connection,
    lastRun: lastRun
      ? {
          id: lastRun.id, scope: lastRun.scope, status: lastRun.status, startedAt: lastRun.startedAt, finishedAt: lastRun.finishedAt,
          von: lastRun.von, bis: lastRun.bis, adsImported: lastRun.adsImported, daysImported: lastRun.daysImported,
          mediaCopied: lastRun.mediaCopied, error: lastRun.error, step: cursor?.step ?? null, hinweise: cursor?.errors ?? [],
        }
      : null,
    ads: {
      total: adsTotal,
      byMediaType: Object.fromEntries(byType.map((t) => [t.mediaType ?? "unknown", t._count._all])),
      withImageCopy: withImage,
      withVideoCopy: withVideo,
    },
    days: {
      rows: days._count._all,
      from: days._min.date,
      to: days._max.date,
      spend: days._sum.spend ?? 0,
      purchases: days._sum.purchases ?? 0,
    },
    breakdowns: Object.fromEntries(breakdowns.map((b) => [b.kind, b._count._all])),
  };
}
