/**
 * META AD LIBRARY API (`GET /ads_archive`, Graph v25.0) für das Wettbewerbs-Radar.
 *
 * Wer darf lesen: nur der Token einer Person, die eine Rolle in der Zovany-App hat, ihre Identität bei Meta
 * bestätigt hat (facebook.com/ID) und den Bedingungen der Ad Library API zugestimmt hat. Die System-User-Tokens
 * aus `MetaConnection` bekommen `code 10, error_subcode 2332004` („App-Rolle erforderlich“). Deshalb:
 * - zuerst der Plattform-Token aus `META_AD_LIBRARY_TOKEN`, danach alle Tokens der Meta-Verbindungen der Agentur;
 * - „gesperrt“ wird je Agentur 30 Minuten gemerkt, damit nicht jede Anfrage alle Tokens durchprobiert;
 * - der Radar-Weg „Links von Hand einfügen“ braucht nichts davon und geht immer.
 *
 * Reichweite: für Länder der EU liefert die API alle Anzeigen (Digital Services Act), für alle anderen Länder
 * nur Anzeigen zu Politik und gesellschaftlichen Themen. Für US-Wettbewerber bleibt der Weg über Links.
 *
 * Nur lesend, kostenlos. `ad_snapshot_url` trägt den Zugangstoken im Link, `bereinigeSnapshotUrl` entfernt ihn,
 * bevor irgendetwas gespeichert oder angezeigt wird.
 */

import { prisma } from "@/lib/prisma";
import { decryptToken } from "@/lib/token-encryption";

const BASE = "https://graph.facebook.com/v25.0";
const TIMEOUT_MS = 20_000;
const SPERRE_MERKEN_MS = 30 * 60_000;
const FREI_MERKEN_MS = 6 * 60 * 60_000;

export const AD_LIBRARY_FELDER = [
  "id",
  "page_id",
  "page_name",
  "ad_delivery_start_time",
  "ad_delivery_stop_time",
  "ad_creative_bodies",
  "ad_creative_link_titles",
  "ad_creative_link_descriptions",
  "ad_creative_link_captions",
  "ad_snapshot_url",
  "publisher_platforms",
  "languages",
].join(",");

/** Länder, für die `ads_archive` auch kommerzielle Anzeigen liefert (EU, Digital Services Act). */
export const EU_LAENDER = new Set(["AT", "BE", "BG", "CY", "CZ", "DE", "DK", "EE", "ES", "FI", "FR", "GR", "HR", "HU", "IE", "IT", "LT", "LU", "LV", "MT", "NL", "PL", "PT", "RO", "SE", "SI", "SK"]);

export interface AdLibraryAnzeige {
  id: string;
  page_id?: string;
  page_name?: string;
  ad_delivery_start_time?: string;
  ad_delivery_stop_time?: string;
  ad_creative_bodies?: string[];
  ad_creative_link_titles?: string[];
  ad_creative_link_descriptions?: string[];
  ad_creative_link_captions?: string[];
  ad_snapshot_url?: string;
  publisher_platforms?: string[];
  languages?: string[];
}

// ── Fehler ──

export type AdLibrarySperrGrund = "app_rolle" | "kein_token" | "token_ungueltig";

export const SPERR_MELDUNG: Record<AdLibrarySperrGrund, string> = {
  app_rolle:
    "Die Meta Ad Library API ist für Zovany noch nicht freigeschaltet: Meta verlangt den Token einer Person mit Rolle in der Zovany-App und bestätigter Identität. Bis dahin Ad-Library-Links von Hand einfügen.",
  kein_token: "Für die Ad Library API gibt es keinen Token: weder META_AD_LIBRARY_TOKEN noch eine aktive Meta-Verbindung der Agentur. Bis dahin Ad-Library-Links von Hand einfügen.",
  token_ungueltig: "Alle Tokens für die Ad Library API sind abgelaufen oder ungültig. META_AD_LIBRARY_TOKEN erneuern. Bis dahin Ad-Library-Links von Hand einfügen.",
};

/** Was der Betreiber tun muss, damit der automatische Weg läuft. Steht auch in docs/RADAR.md. */
export const FREISCHALT_SCHRITTE: string[] = [
  "Identität bei Meta bestätigen: facebook.com/ID mit dem Konto, das den Token stellt (Ausweis, Prüfung dauert meist ein bis zwei Tage).",
  "Diesem Konto in Meta for Developers eine Rolle in der Zovany-App geben (App-Einstellungen, App-Rollen: Administrator, Entwickler oder Tester).",
  "Mit demselben Konto facebook.com/ads/library/api öffnen und den Bedingungen der Ad Library API zustimmen.",
  "Im Graph API Explorer mit der Zovany-App einen Nutzer-Token erzeugen, in einen langlebigen Token (60 Tage) tauschen und in Vercel als META_AD_LIBRARY_TOKEN hinterlegen. Vor Ablauf erneuern.",
];

export class AdLibraryGesperrtError extends Error {
  constructor(
    public grund: AdLibrarySperrGrund,
    public metaMeldung?: string,
  ) {
    super(SPERR_MELDUNG[grund]);
    this.name = "AdLibraryGesperrtError";
  }
}

export class AdLibraryApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: number,
    public subcode?: number,
  ) {
    super(message);
    this.name = "AdLibraryApiError";
  }
}

/** Fehler eines einzelnen Tokens: `gesperrt` (App-Rolle, Rechte) oder `ungueltig` (abgelaufen). Intern, der Aufrufer sieht nur AdLibraryGesperrtError. */
class TokenFehler extends Error {
  constructor(
    public art: "gesperrt" | "ungueltig",
    message: string,
  ) {
    super(message);
  }
}

interface GraphFehler {
  message?: string;
  code?: number;
  error_subcode?: number;
  error_user_msg?: string;
  error_user_title?: string;
}

function einordnenFehler(status: number, e: GraphFehler | undefined): Error {
  const code = e?.code;
  const sub = e?.error_subcode;
  const text = e?.error_user_msg || e?.message || `Meta antwortet mit Status ${status}.`;
  if (sub === 2332004 || code === 10 || code === 200) return new TokenFehler("gesperrt", text);
  if (code === 190 || code === 102 || code === 463 || code === 467) return new TokenFehler("ungueltig", text);
  if (code === 4 || code === 17 || code === 32 || code === 613) return new AdLibraryApiError("Meta drosselt die Ad Library gerade. In ein paar Minuten noch einmal.", status, code, sub);
  return new AdLibraryApiError(`Ad Library: ${text}`, status, code, sub);
}

// ── Test-Hook: fetch austauschen ──

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;
const echtesFetch: FetchLike = (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
let fetchImpl: FetchLike = echtesFetch;

/** TEST ONLY: fetch für die Ad Library durch eine Attrappe ersetzen. null stellt das echte fetch wieder her. */
export function __setAdLibraryFetch(f: FetchLike | null): void {
  fetchImpl = f ?? echtesFetch;
}

async function graph<T>(url: string): Promise<T> {
  const res = await fetchImpl(url);
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  const fehler = data && typeof data === "object" && "error" in data ? (data as { error: GraphFehler }).error : undefined;
  if (!res.ok || fehler) throw einordnenFehler(res.status, fehler);
  return data as T;
}

// ── Hilfen ──

/** Öffentlicher Link zur Anzeige in der Ad Library (funktioniert ohne Token). */
export function libraryUrlFuer(libraryId: string): string {
  return `https://www.facebook.com/ads/library/?id=${encodeURIComponent(libraryId)}`;
}

/** Öffentlicher Link zu allen Anzeigen einer Seite in der Ad Library. */
export function seitenLibraryUrl(pageId: string, land = "ALL"): string {
  return `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=${encodeURIComponent(land)}&view_all_page_id=${encodeURIComponent(pageId)}`;
}

/** Entfernt den Zugangstoken aus `ad_snapshot_url`. Ohne Token rendert der Link nicht mehr, verrät aber auch nichts. */
export function bereinigeSnapshotUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    u.searchParams.delete("access_token");
    return u.toString();
  } catch {
    return null;
  }
}

/** Datum aus `ad_delivery_start_time` („2026-07-15“ oder „2026-07-15T07:00:00+0000“). */
export function adLibraryDatum(s: string | null | undefined): Date | null {
  if (!s) return null;
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T00:00:00Z` : s.replace(/([+-]\d{2})(\d{2})$/, "$1:$2");
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

// ── Aufrufe mit einem Token ──

export interface AdLibrarySuche {
  /** höchstens 10 Seiten-IDs je Aufruf (Grenze der API) */
  pageIds?: string[];
  begriffe?: string;
  laender: string[];
  aktiv?: "ACTIVE" | "INACTIVE" | "ALL";
  /** Obergrenze je Aufruf über alle Seiten hinweg */
  max?: number;
  seitenGroesse?: number;
}

export interface AdLibraryErgebnis {
  anzeigen: AdLibraryAnzeige[];
  /** false, wenn die Obergrenze erreicht wurde und es weitere Seiten gab */
  vollstaendig: boolean;
}

export async function sucheAnzeigen(token: string, s: AdLibrarySuche): Promise<AdLibraryErgebnis> {
  if (!s.pageIds?.length && !s.begriffe?.trim()) throw new Error("Suche braucht Seiten-IDs oder Suchbegriffe.");
  const max = Math.max(1, s.max ?? 250);
  const u = new URL(`${BASE}/ads_archive`);
  u.searchParams.set("ad_reached_countries", JSON.stringify(s.laender.length ? s.laender : ["DE"]));
  u.searchParams.set("ad_active_status", s.aktiv ?? "ACTIVE");
  u.searchParams.set("ad_type", "ALL");
  if (s.pageIds?.length) u.searchParams.set("search_page_ids", JSON.stringify(s.pageIds.slice(0, 10)));
  if (s.begriffe?.trim()) {
    u.searchParams.set("search_terms", s.begriffe.trim().slice(0, 100));
    u.searchParams.set("search_type", "KEYWORD_UNORDERED");
  }
  u.searchParams.set("fields", AD_LIBRARY_FELDER);
  u.searchParams.set("limit", String(Math.min(s.seitenGroesse ?? 100, max, 500)));
  u.searchParams.set("access_token", token);

  const anzeigen: AdLibraryAnzeige[] = [];
  let naechste: string | null = u.toString();
  let seiten = 0;
  while (naechste && anzeigen.length < max && seiten < 20) {
    const d: { data?: AdLibraryAnzeige[]; paging?: { next?: string } } = await graph(naechste);
    anzeigen.push(...(d.data ?? []));
    naechste = d.paging?.next ?? null;
    seiten++;
  }
  return { anzeigen: anzeigen.slice(0, max), vollstaendig: !naechste && anzeigen.length <= max };
}

/** Details zu einzelnen Ad-Library-IDs. Unbekannte IDs fallen still heraus. */
export async function holeAnzeigenNachId(token: string, ids: string[]): Promise<AdLibraryAnzeige[]> {
  const out: AdLibraryAnzeige[] = [];
  for (const id of ids.slice(0, 50)) {
    const u = new URL(`${BASE}/${encodeURIComponent(id)}`);
    u.searchParams.set("fields", AD_LIBRARY_FELDER);
    u.searchParams.set("access_token", token);
    try {
      out.push(await graph<AdLibraryAnzeige>(u.toString()));
    } catch (err) {
      if (err instanceof AdLibraryApiError && (err.code === 100 || err.status === 404)) continue;
      throw err;
    }
  }
  return out;
}

// ── Tokens der Agentur und „gesperrt“ merken ──

interface TokenKandidat {
  /** „plattform“ oder die MetaConnection-ID */
  schluessel: string;
  token: string;
}

async function tokensFuer(agencyId: string): Promise<TokenKandidat[]> {
  const out: TokenKandidat[] = [];
  const plattform = process.env.META_AD_LIBRARY_TOKEN?.trim();
  if (plattform) out.push({ schluessel: "plattform", token: plattform });
  const conns = await prisma.metaConnection.findMany({
    where: { agencyId, status: "active", accessToken: { not: null } },
    select: { id: true, accessToken: true },
    orderBy: { updatedAt: "desc" },
  });
  for (const c of conns) {
    try {
      out.push({ schluessel: c.id, token: decryptToken(c.accessToken as string) });
    } catch {
      // nicht entschlüsselbar: überspringen
    }
  }
  return out;
}

interface Merker {
  frei: boolean;
  grund?: AdLibrarySperrGrund;
  metaMeldung?: string;
  schluessel?: string;
  geprueftAm: number;
  bis: number;
}

const merker = new Map<string, Merker>();

/** TEST ONLY */
export function __clearAdLibraryCache(): void {
  merker.clear();
}

/**
 * Führt `fn` mit dem ersten Token aus, der die Ad Library lesen darf. Ein zuletzt funktionierender Token kommt zuerst.
 * Ist alles gesperrt, wird das 30 Minuten je Agentur gemerkt und `AdLibraryGesperrtError` geworfen.
 * Andere Fehler (Drosselung, Netz) gehen unverändert durch und ändern den Merker nicht.
 */
export async function mitAdLibrary<T>(agencyId: string, fn: (token: string) => Promise<T>, opt: { pruefen?: boolean } = {}): Promise<T> {
  const m = merker.get(agencyId);
  if (m && !m.frei && m.bis > Date.now() && !opt.pruefen) throw new AdLibraryGesperrtError(m.grund ?? "app_rolle", m.metaMeldung);

  const tokens = await tokensFuer(agencyId);
  if (m?.frei && m.schluessel) tokens.sort((a, b) => (a.schluessel === m.schluessel ? -1 : b.schluessel === m.schluessel ? 1 : 0));

  let gesperrt = 0;
  let ungueltig = 0;
  let letzteMeldung: string | undefined;
  for (const t of tokens) {
    try {
      const ergebnis = await fn(t.token);
      merker.set(agencyId, { frei: true, schluessel: t.schluessel, geprueftAm: Date.now(), bis: Date.now() + FREI_MERKEN_MS });
      return ergebnis;
    } catch (err) {
      if (!(err instanceof TokenFehler)) throw err;
      if (err.art === "gesperrt") gesperrt++;
      else ungueltig++;
      letzteMeldung = err.message;
    }
  }
  const grund: AdLibrarySperrGrund = tokens.length === 0 ? "kein_token" : gesperrt > 0 ? "app_rolle" : ungueltig > 0 ? "token_ungueltig" : "app_rolle";
  merker.set(agencyId, { frei: false, grund, metaMeldung: letzteMeldung, geprueftAm: Date.now(), bis: Date.now() + SPERRE_MERKEN_MS });
  throw new AdLibraryGesperrtError(grund, letzteMeldung);
}

export interface AdLibraryStatus {
  status: "frei" | "gesperrt" | "fehler";
  grund: AdLibrarySperrGrund | null;
  meldung: string | null;
  /** Originaltext von Meta, z. B. „App-Rolle erforderlich …“ */
  metaMeldung: string | null;
  schritte: string[];
  geprueftAm: string;
}

/**
 * Kann die Agentur die Ad Library lesen? Nutzt den Merker, sonst eine kleine Probe (ein Treffer, Suchbegriff „shop“ in DE).
 * `pruefen: true` probiert unabhängig vom Merker neu.
 */
export async function adLibraryStatus(agencyId: string, opt: { pruefen?: boolean } = {}): Promise<AdLibraryStatus> {
  const m = merker.get(agencyId);
  if (m && m.bis > Date.now() && !opt.pruefen) {
    return m.frei
      ? { status: "frei", grund: null, meldung: null, metaMeldung: null, schritte: [], geprueftAm: new Date(m.geprueftAm).toISOString() }
      : { status: "gesperrt", grund: m.grund ?? "app_rolle", meldung: SPERR_MELDUNG[m.grund ?? "app_rolle"], metaMeldung: m.metaMeldung ?? null, schritte: FREISCHALT_SCHRITTE, geprueftAm: new Date(m.geprueftAm).toISOString() };
  }
  try {
    await mitAdLibrary(agencyId, (t) => sucheAnzeigen(t, { begriffe: "shop", laender: ["DE"], max: 1, seitenGroesse: 1 }), { pruefen: true });
    return { status: "frei", grund: null, meldung: null, metaMeldung: null, schritte: [], geprueftAm: new Date().toISOString() };
  } catch (err) {
    if (err instanceof AdLibraryGesperrtError) {
      return { status: "gesperrt", grund: err.grund, meldung: err.message, metaMeldung: err.metaMeldung ?? null, schritte: FREISCHALT_SCHRITTE, geprueftAm: new Date().toISOString() };
    }
    return { status: "fehler", grund: null, meldung: err instanceof Error ? err.message : String(err), metaMeldung: null, schritte: [], geprueftAm: new Date().toISOString() };
  }
}
