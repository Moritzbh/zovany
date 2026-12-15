/**
 * META LESEN (Live-Ansichten)
 *
 * Gemeinsamer GET gegen die Graph API für alles, was außerhalb des Imports live liest (Tagesreport, Angle-Analyse,
 * Historie). Der Import hat seinen eigenen Fetch mit Zeitbudget (meta-import-service.ts), die Regeln sind dieselben:
 *   - Token nur im Authorization-Header, nie in der URL (sonst steht er in Logs und in den `paging.next`-Links)
 *   - Auslastung aus x-business-use-case-usage, x-ad-account-usage und x-fb-ads-insights-throttle lesen
 *   - bei Metas Limit-Codes warten, solange Meta es nennt und die Ansicht es verträgt, sonst sauber abbrechen
 *   - nie eng im Loop wiederholen: jeder Fehlversuch zählt bei Meta mit
 */

const GRAPH = "https://graph.facebook.com/v25.0";
const FETCH_TIMEOUT_MS = 60_000;

/** Meta-Fehlercodes, bei denen Warten hilft (App-, Nutzer-, Konto- und Insights-Limits) */
const LIMIT_CODES = new Set([4, 17, 32, 613, 80000, 80003, 80004, 80014]);

/** Ab dieser Auslastung (Prozent) wird vor dem nächsten Aufruf kurz gebremst. */
const BREMSE_AB_PCT = 75;

type Json = Record<string, unknown>;

export class MetaLeseFehler extends Error {
  constructor(
    message: string,
    public readonly code: number,
    /** true: Meta drosselt, später erneut versuchen */
    public readonly gedrosselt = false,
    /** Minuten bis Meta wieder freigibt, falls genannt */
    public readonly wiederInMin = 0
  ) {
    super(message);
    this.name = "MetaLeseFehler";
  }
}

export interface MetaLesenOptionen {
  /** Höchste Gesamtwartezeit bei Limits, danach Abbruch mit MetaLeseFehler (Standard 20 s, Ansichten sollen nicht hängen) */
  maxWarteMs?: number;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const num = (v: unknown): number => (typeof v === "number" ? v : Number(v) || 0);

function jsonHeader(res: Response, name: string): unknown {
  const h = res.headers.get(name);
  if (!h) return null;
  try {
    return JSON.parse(h);
  } catch {
    return null;
  }
}

/** Höchste gemeldete Auslastung in Prozent über alle drei Header. */
export function auslastungPct(res: Response): number {
  let max = 0;
  const buc = jsonHeader(res, "x-business-use-case-usage") as Record<string, Json[]> | null;
  if (buc) for (const list of Object.values(buc)) for (const e of list ?? []) max = Math.max(max, num(e.call_count), num(e.total_cputime), num(e.total_time));
  const acc = jsonHeader(res, "x-ad-account-usage") as Json | null;
  if (acc) max = Math.max(max, num(acc.acc_id_util_pct));
  const ins = jsonHeader(res, "x-fb-ads-insights-throttle") as Json | null;
  if (ins) max = Math.max(max, num(ins.app_id_util_pct), num(ins.acc_id_util_pct));
  return max;
}

function wiederInMin(res: Response): number {
  const buc = jsonHeader(res, "x-business-use-case-usage") as Record<string, Json[]> | null;
  let m = 0;
  if (buc) for (const list of Object.values(buc)) for (const e of list ?? []) m = Math.max(m, num(e.estimated_time_to_regain_access));
  return m;
}

/** Vollständige URL aus Pfad und Parametern, ohne Token. */
export function metaUrl(pfad: string, params: Record<string, string> = {}): string {
  const q = new URLSearchParams(params).toString();
  return `${GRAPH}/${pfad}${q ? `?${q}` : ""}`;
}

/** Ein GET. `url` ist eine volle Graph-URL (auch ein `paging.next`-Link). */
export async function metaLesen(url: string, token: string, opt: MetaLesenOptionen = {}): Promise<Json> {
  const maxWarte = opt.maxWarteMs ?? 20_000;
  let gewartet = 0;
  for (let versuch = 0; ; versuch++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
    let res: Response;
    let body: Json;
    try {
      res = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: ctrl.signal });
      body = ((await res.json().catch(() => ({}))) ?? {}) as Json;
    } catch {
      clearTimeout(timer);
      if (versuch < 2) {
        await sleep(2_000 * (versuch + 1));
        continue;
      }
      throw new MetaLeseFehler(ctrl.signal.aborted ? "Meta hat zu lange gebraucht." : "Meta nicht erreichbar.", 0);
    }
    clearTimeout(timer);

    const err = body.error as Json | undefined;
    if (err) {
      const code = num(err.code);
      const text = `${typeof err.message === "string" ? err.message : "Meta-Fehler"} (Code ${code})`;
      if (LIMIT_CODES.has(code)) {
        const minuten = wiederInMin(res);
        const warte = minuten ? minuten * 60_000 : 5_000 * 2 ** versuch;
        if (gewartet + warte > maxWarte) {
          console.warn(`[MetaLesen] Limit (Code ${code}), Abbruch statt ${Math.round(warte / 1000)} s Wartezeit`);
          throw new MetaLeseFehler(
            minuten ? `Meta drosselt gerade. In etwa ${minuten} Minuten erneut versuchen.` : "Meta drosselt gerade. Bitte gleich erneut versuchen.",
            code,
            true,
            minuten
          );
        }
        console.warn(`[MetaLesen] Limit (Code ${code}), warte ${Math.round(warte / 1000)} s`);
        gewartet += warte;
        await sleep(warte);
        continue;
      }
      const voruebergehend = code === 1 || code === 2 || res.status >= 500;
      if (voruebergehend && versuch < 2) {
        await sleep(3_000 * (versuch + 1));
        continue;
      }
      throw new MetaLeseFehler(`Meta: ${text}`, code);
    }

    // Vor Metas harter Grenze bremsen: bei hoher Auslastung kurz Luft lassen, statt weiter zu feuern
    const pct = auslastungPct(res);
    if (pct >= BREMSE_AB_PCT) {
      const warte = pct >= 90 ? 10_000 : 3_000;
      console.warn(`[MetaLesen] Auslastung ${pct} %, bremse ${warte / 1000} s`);
      await sleep(warte);
    }
    return body;
  }
}

/** Alle Seiten einer Liste, höchstens `maxSeiten`. */
export async function metaLesenAlle<T = Json>(url: string, token: string, maxSeiten = 40, opt?: MetaLesenOptionen): Promise<T[]> {
  const out: T[] = [];
  let next: string | undefined = url;
  for (let seite = 0; next && seite < maxSeiten; seite++) {
    const body = await metaLesen(next, token, opt);
    if (Array.isArray(body.data)) out.push(...(body.data as T[]));
    const paging = body.paging as Json | undefined;
    next = typeof paging?.next === "string" ? paging.next : undefined;
    // Den Token nur an Meta schicken: ein Paging-Link zu einem anderen Host wird nicht verfolgt
    if (next && new URL(next).origin !== new URL(GRAPH).origin) {
      console.warn("[MetaLesen] Paging-Link zu fremdem Host verworfen");
      next = undefined;
    }
  }
  return out;
}

/** Aufgaben mit begrenzter Parallelität ausführen (statt Promise.all über alles). */
export async function begrenztParallel<T, R>(items: T[], parallel: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  const worker = async () => {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await fn(items[idx]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(parallel, items.length) }, worker));
  return out;
}
