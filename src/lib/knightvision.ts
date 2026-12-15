/**
 * KnightVision Partner API (https://knightvision.tech/docs/api)
 *
 * Wofür Zovany KnightVision nutzt:
 * - Video aus einem Vorschlag: Startbild (aus NanoBanana oder dem Creative) plus Bewegung, `generate-video`.
 * - Analyse fremder Anzeigen für das Wettbewerbs-Radar, `analyze` (Ad-Library-Link rein, Zusammenfassung,
 *   Transkript, Analyse und UGC-Skript raus).
 *
 * Regeln aus dem Betrieb (siehe ~/.claude/skills/knightvision/LEARNINGS.md):
 * - Alles ist asynchron: absenden liefert eine job_id, danach Status abfragen.
 * - Nie blind wiederholen. Ein Absenden kostet sofort Credits, es gibt keine Idempotenz.
 *   Bei einem Netzwerkfehler nach dem Absenden erst die Liste prüfen (`listeVideos`, `listeAnalysen`).
 * - Preise kommen live aus `/credits`. Die dortigen Werte sind der Standardsatz, abgerechnet wird
 *   rund 10 % darüber (`api_plus10`), deshalb rechnet `schaetzeVideoCredits` mit Aufschlag.
 * - Bei `status: "error"` hat KnightVision die Credits bereits erstattet.
 *
 * Schlüssel: je Agentur über die BYOK-Tabelle (`AiProvider.KNIGHTVISION`), sonst `KNIGHTVISION_API_KEY`.
 */

import { getApiKey, MissingCredentialError } from "@/lib/ai-credentials";

const BASE = "https://knightvision.tech/api/v1/partner";
/** Abgerechnet wird der Standardsatz aus /credits mal 1,1, einmal auf ganze Credits aufgerundet. */
export const KV_AUFSCHLAG = 1.1;

/** Aufrunden ohne Gleitkomma-Rest (50 × 1,1 ergibt 55, nicht 56). */
function aufgerundet(x: number): number {
  return Math.ceil(Math.round(x * 1000) / 1000);
}

export class KnightVisionUnavailableError extends Error {
  constructor(message = "Kein KnightVision-Schlüssel hinterlegt. Unter Einstellungen, eigene Schlüssel, eintragen.") {
    super(message);
    this.name = "KnightVisionUnavailableError";
  }
}

export class KnightVisionApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public body?: unknown,
  ) {
    super(message);
    this.name = "KnightVisionApiError";
  }
}

// ── Test-Hook: fetch austauschen ──

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;
let fetchImpl: FetchLike = (url, init) => fetch(url, init);

/** TEST ONLY: fetch für KnightVision durch eine Attrappe ersetzen. null stellt das echte fetch wieder her. */
export function __setKnightVisionFetch(f: FetchLike | null): void {
  fetchImpl = f ?? ((url, init) => fetch(url, init));
}

// ── Schlüssel ──

const KEY_CACHE_TTL_MS = 60_000;
const keyCache = new Map<string, { key: string; expiresAt: number }>();

/** TEST ONLY */
export function __clearKnightVisionKeyCache(): void {
  keyCache.clear();
}

async function resolveKey(agencyId: string): Promise<string | null> {
  const cached = keyCache.get(agencyId);
  if (cached && cached.expiresAt > Date.now()) return cached.key;
  try {
    const cred = await getApiKey(agencyId, "KNIGHTVISION");
    if (!cred.value) return null;
    keyCache.set(agencyId, { key: cred.value, expiresAt: Date.now() + KEY_CACHE_TTL_MS });
    return cred.value;
  } catch (err) {
    if (err instanceof MissingCredentialError) return null;
    throw err;
  }
}

export async function isKnightVisionConfigured(agencyId: string): Promise<boolean> {
  return (await resolveKey(agencyId)) !== null;
}

async function kv<T>(agencyId: string, path: string, init?: { method?: "GET" | "POST"; body?: unknown }): Promise<T> {
  const key = await resolveKey(agencyId);
  if (!key) throw new KnightVisionUnavailableError();
  const res = await fetchImpl(`${BASE}${path}`, {
    method: init?.method ?? "GET",
    headers: {
      Authorization: `Bearer ${key}`,
      ...(init?.body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) {
    const msg =
      (data && typeof data === "object" && "error" in data && typeof (data as { error: unknown }).error === "string"
        ? (data as { error: string }).error
        : null) ?? `KnightVision antwortet mit Status ${res.status}.`;
    const lesbar = res.status === 402 ? "Nicht genug KnightVision-Credits. Im Partner-Dashboard aufladen." : msg;
    throw new KnightVisionApiError(lesbar, res.status, data);
  }
  return data as T;
}

// ── Credits und Preise ──

/**
 * Preisform je Modell, wie `/credits` sie liefert:
 * - Kling: `{ per_clip: true, combos: { "1080p_5s_noaudio": 65, … } }`
 * - Veo: `{ per_second: false, flat: { "720p": 41, … } }`, Ausgabe immer 8 s
 * - Seedance, Motion Control: `{ per_second: true, "720p": 45, … }`, Satz je Sekunde
 */
export interface KvVideoPreis {
  per_clip?: boolean;
  per_second?: boolean;
  combos?: Record<string, number>;
  flat?: Record<string, number>;
  [qualitaet: string]: unknown;
}

export interface KvCredits {
  credits_remaining: number;
  /** z. B. "api_plus10": abgerechnet wird der Listenpreis plus 10 % */
  pricing_tier?: string;
  credit_cost_per_analysis?: number;
  costs: {
    analysis: number;
    image_models?: Record<string, Record<string, number>>;
    video: Record<string, KvVideoPreis>;
    [k: string]: unknown;
  };
}

export async function holeCredits(agencyId: string): Promise<KvCredits> {
  return kv<KvCredits>(agencyId, "/credits");
}

export interface VideoKostenAnfrage {
  sekunden: number;
  qualitaet: "720p" | "1080p" | "4K";
  ton?: boolean;
  /** true, wenn ein Startbild mitgeht (nur Modelle mit Startframe kommen in Frage) */
  mitStartbild?: boolean;
}

export interface VideoKostenOption {
  modell: string;
  /** Dauer, die tatsächlich abgerechnet und geliefert wird */
  dauer: number;
  credits: number;
  hinweis?: string;
}

/** Modelle mit Startbild laut Doku (Stand 25.09.2026). Motion Control braucht ein Bewegungsvideo, das die API nicht anbietet. */
const MIT_STARTBILD = new Set(["kling-v3-image-to-video", "kling-v3-text-to-video", "seedance-2-direct", "seedance-2-5", "veo-3.1-fast", "veo-3.1-quality"]);
const KLING_DAUERN = [5, 10];
const VEO_DAUER = 8;

/**
 * Rechnet alle Videomodelle aus der Live-Matrix für eine Ziellänge durch, billigstes zuerst.
 * Kling rundet auf die nächste erlaubte Dauer auf (5 oder 10 s), Veo liefert immer 8 s,
 * Seedance rechnet je Sekunde. Modelle ohne passende Stufe fallen raus.
 */
export function schaetzeVideoCredits(credits: KvCredits, a: VideoKostenAnfrage): VideoKostenOption[] {
  const out: VideoKostenOption[] = [];
  const ton = a.ton ? "audio" : "noaudio";
  for (const [modell, preis] of Object.entries(credits.costs.video ?? {})) {
    if (modell.includes("motion-control")) continue;
    if (a.mitStartbild && !MIT_STARTBILD.has(modell)) continue;
    if (preis.per_clip && preis.combos) {
      const dauer = KLING_DAUERN.find((d) => d >= a.sekunden) ?? null;
      if (!dauer) continue;
      const basis = preis.combos[`${a.qualitaet}_${dauer}s_${ton}`];
      if (typeof basis !== "number") continue;
      out.push({ modell, dauer, credits: aufgerundet(basis * KV_AUFSCHLAG), hinweis: dauer !== a.sekunden ? `liefert ${dauer} s` : undefined });
    } else if (preis.per_second === false && preis.flat) {
      if (a.ton) continue;
      if (a.sekunden > VEO_DAUER) continue;
      const basis = preis.flat[a.qualitaet];
      if (typeof basis !== "number") continue;
      out.push({ modell, dauer: VEO_DAUER, credits: aufgerundet(basis * KV_AUFSCHLAG), hinweis: `liefert immer ${VEO_DAUER} s` });
    } else if (preis.per_second === true) {
      if (a.ton) continue;
      const satz = preis[a.qualitaet];
      if (typeof satz !== "number") continue;
      const dauer = Math.max(4, Math.ceil(a.sekunden));
      out.push({ modell, dauer, credits: aufgerundet(satz * KV_AUFSCHLAG * dauer) });
    }
  }
  return out.sort((x, y) => x.credits - y.credits);
}

// ── Video ──

export interface VideoAuftrag {
  prompt: string;
  model: string;
  duration: number;
  aspect_ratio?: "9:16" | "16:9" | "1:1";
  quality?: "720p" | "1080p" | "4K";
  sound?: boolean;
  negative_prompt?: string;
  /** HTTPS-URL des Startbilds (öffentlich erreichbar, z. B. Vercel Blob) */
  image_url?: string;
  /** eigene Referenz, z. B. die ProduktionsJob-ID (1 bis 64 Zeichen, a-z 0-9 - / _ .) */
  partner_job_id?: string;
}

export interface KvAuftragAntwort {
  request_id?: string;
  job_id: string;
  status: string;
  credits_used?: number;
  credits_remaining?: number;
}

export interface KvVideoStatus {
  job_id: string;
  status: string; // queued | processing | complete | error
  progress?: number;
  message?: string;
  video_url?: string;
  duration?: number;
  error?: string;
}

/** Sendet einen Videoauftrag. Kostet sofort Credits. Nicht wiederholen, ohne vorher `listeVideos` zu prüfen. */
export async function starteVideo(agencyId: string, auftrag: VideoAuftrag): Promise<KvAuftragAntwort> {
  return kv<KvAuftragAntwort>(agencyId, "/generate-video", { method: "POST", body: auftrag });
}

export async function videoStatus(agencyId: string, jobId: string): Promise<KvVideoStatus> {
  return kv<KvVideoStatus>(agencyId, `/video-status/${encodeURIComponent(jobId)}`);
}

export async function listeVideos(agencyId: string, limit = 10): Promise<unknown> {
  return kv<unknown>(agencyId, `/videos?limit=${limit}`);
}

// ── Anzeigenanalyse ──

export interface KvAnalyseErgebnis {
  summary?: string;
  transcription?: string;
  analysis?: string;
  ugc_script?: string;
}

export interface KvAnalyseStatus {
  job_id: string;
  status: string; // queued | downloading | extracting_frames | transcribing | analyzing | complete | error
  message?: string;
  result?: KvAnalyseErgebnis;
  error?: string;
}

/** Erlaubt sind Links von facebook.com, instagram.com und tiktok.com, auch die numerische Ad-Library-ID. */
export function istAnalysierbarerLink(url: string): boolean {
  if (/^\d{6,}$/.test(url.trim())) return true;
  try {
    const host = new URL(url).hostname.toLowerCase();
    return /(^|\.)(facebook\.com|instagram\.com|tiktok\.com)$/.test(host);
  } catch {
    return false;
  }
}

/** Startet die Analyse einer Anzeige (Listenpreis 50 Credits, mit Partneraufschlag 55). Nicht wiederholen, ohne vorher `listeAnalysen` zu prüfen. */
export async function starteAnalyse(agencyId: string, url: string, partnerJobId?: string): Promise<KvAuftragAntwort> {
  if (!istAnalysierbarerLink(url)) {
    throw new KnightVisionApiError("Nur Links von Facebook, Instagram oder TikTok oder eine Ad-Library-ID.", 400);
  }
  return kv<KvAuftragAntwort>(agencyId, "/analyze", {
    method: "POST",
    body: partnerJobId ? { url, partner_job_id: partnerJobId } : { url },
  });
}

export async function analyseStatus(agencyId: string, jobId: string): Promise<KvAnalyseStatus> {
  return kv<KvAnalyseStatus>(agencyId, `/status/${encodeURIComponent(jobId)}`);
}

export async function listeAnalysen(agencyId: string, limit = 10): Promise<unknown> {
  return kv<unknown>(agencyId, `/analyses?limit=${limit}`);
}

/** Sammelbegriff für den Abschluss eines Auftrags, gleich für Video und Analyse. */
export function istFertig(status: string): boolean {
  return status === "complete" || status === "success";
}

export function istFehler(status: string): boolean {
  return status === "error" || status === "failed";
}
