/**
 * POSTHOG API · HogQL-Abfragen je Projekt, nur lesend.
 *
 * Belegt aus der PostHog-Doku (posthog.com/docs/api/queries, Stand 28.09.2026):
 *  - `POST {host}/api/projects/{projekt}/query/` mit `{"query":{"kind":"HogQLQuery","query":"…"},"name":"…"}`,
 *    Anmeldung `Authorization: Bearer <Personal API Key>` mit dem Recht „Query Read“.
 *  - Ohne eigenes LIMIT kommen höchstens 100 Zeilen, mit LIMIT bis 50 000. OFFSET wird bei Personal API Keys mit 400
 *    abgelehnt, weiterblättern nur über einen Schlüssel (Keyset). Jede Abfrage hier setzt deshalb ein LIMIT.
 *  - Grenzen je Projekt: 240 Abfragen je Minute, 2400 je Stunde, 3 gleichzeitig, 10 s Rechenzeit; eine volle
 *    Warteschlange hält bis zu 30 s. Ist das stündliche Lese-Budget aufgebraucht, antwortet PostHog mit 429
 *    (`api_queries_budget_exceeded`) und `Retry-After`.
 *  - Datums-Literale gelten in der Zeitzone des Projekts, außer die Zone steht dabei: `toDateTime('…', 'UTC')`.
 *    Die Abfragen hier nennen die Zone immer ausdrücklich.
 *  - `refresh: "force_blocking"` rechnet immer neu und wartet auf das Ergebnis (kein Zwischenspeicher, damit ein
 *    zweiter Import desselben Tages spät eingetroffene Ereignisse sieht).
 *
 * Fehlertexte enthalten nie den Schlüssel: PostHogs Antwort wird gekürzt und alles, was wie ein Schlüssel aussieht,
 * ersetzt.
 */

export type PosthogRegion = "eu" | "us";

/** App und API liegen unter derselben Adresse (eu.posthog.com bzw. us.posthog.com). */
export const POSTHOG_HOST: Record<PosthogRegion, string> = {
  eu: "https://eu.posthog.com",
  us: "https://us.posthog.com",
};

/** Zeitlimit je Anfrage: 10 s Rechenzeit bei PostHog plus bis zu 30 s Warteschlange, dazu Netz. */
export const POSTHOG_ZEITLIMIT_MS = 45_000;

/** Höchstens so viele Zeilen je Abfrage (PostHog erlaubt 50 000) */
export const POSTHOG_MAX_ZEILEN = 50_000;

export class PosthogApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code: string | null = null,
    public retryAfterSek: number | null = null,
  ) {
    super(message);
    this.name = "PosthogApiError";
  }
}

export interface HogqlErgebnis {
  spalten: string[];
  zeilen: unknown[][];
  /** Zeilen als Objekte, Schlüssel = Spaltenname */
  objekte: Record<string, unknown>[];
  /** X-PostHog-Query-Bytes-Read, falls PostHog es mitschickt */
  bytesGelesen: number | null;
  /** X-PostHog-Query-Budget-Remaining-Bytes */
  budgetRest: number | null;
}

export interface PosthogClientOptionen {
  region: PosthogRegion;
  projektId: string;
  apiKey: string;
  /** für Tests */
  fetch?: typeof fetch;
  zeitlimitMs?: number;
  /** Wartezeit vor dem einen Wiederholversuch bei 429, 5xx oder Zeitüberschreitung (Tests setzen 0) */
  wiederholungNachMs?: number;
}

export interface PosthogClient {
  region: PosthogRegion;
  projektId: string;
  host: string;
  /** Eine HogQL-Abfrage. `name` landet in PostHogs query_log. */
  hogql(query: string, name: string): Promise<HogqlErgebnis>;
}

/** Alles, was wie ein PostHog-Schlüssel aussieht, unkenntlich machen (phx_, phc_, phs_ …). */
export function ohneSchluessel(text: string, key?: string): string {
  let t = text;
  if (key && key.length >= 8) t = t.split(key).join("[Schlüssel]");
  return t.replace(/\bph[a-z]_[A-Za-z0-9]{8,}/g, "[Schlüssel]");
}

/** Wert als SQL-Text in einfachen Anführungszeichen (HogQL wie ClickHouse: \ und ' maskieren). */
export function sqlText(wert: string): string {
  return `'${wert.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
}

const warte = (ms: number) => new Promise((r) => setTimeout(r, ms));

function zahlAusHeader(h: Headers, name: string): number | null {
  const v = h.get(name);
  if (v === null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function fehlerText(status: number, body: unknown, key: string): { text: string; code: string | null } {
  const o = body && typeof body === "object" ? (body as Record<string, unknown>) : null;
  const code = typeof o?.code === "string" ? o.code : null;
  const detail = typeof o?.detail === "string" ? o.detail : typeof o?.error === "string" ? o.error : typeof body === "string" ? body : "";
  const kurz = ohneSchluessel(detail, key).replace(/\s+/g, " ").trim().slice(0, 300);
  const grund =
    status === 401
      ? "PostHog lehnt den Schlüssel ab (ungültig oder gelöscht)"
      : status === 403
        ? "Dem Schlüssel fehlt das Recht Query Read für dieses Projekt"
        : status === 404
          ? "Projekt nicht gefunden (Projekt-ID und Region prüfen)"
          : status === 429
            ? "PostHog drosselt die Abfragen (Grenze je Stunde oder Lese-Budget erreicht)"
            : status >= 500
              ? `PostHog antwortet mit Fehler ${status}`
              : `PostHog lehnt die Abfrage ab (${status})`;
  return { text: kurz ? `${grund}: ${kurz}` : grund, code };
}

export function createPosthogClient(opt: PosthogClientOptionen): PosthogClient {
  const host = POSTHOG_HOST[opt.region];
  if (!host) throw new PosthogApiError("Unbekannte PostHog-Region", 400);
  if (!/^\d+$/.test(opt.projektId)) throw new PosthogApiError("Projekt-ID muss eine Zahl sein", 400);
  const f = opt.fetch ?? fetch;
  const zeitlimit = opt.zeitlimitMs ?? POSTHOG_ZEITLIMIT_MS;
  const pause = opt.wiederholungNachMs ?? 2_000;
  const url = `${host}/api/projects/${opt.projektId}/query/`;

  async function einmal(query: string, name: string): Promise<HogqlErgebnis> {
    let res: Response;
    try {
      res = await f(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${opt.apiKey}` },
        body: JSON.stringify({ query: { kind: "HogQLQuery", query }, name, refresh: "force_blocking" }),
        signal: AbortSignal.timeout(zeitlimit),
      });
    } catch (err) {
      const e = err as { name?: string; message?: string };
      if (e?.name === "TimeoutError" || e?.name === "AbortError") {
        throw new PosthogApiError(`PostHog hat nicht innerhalb von ${Math.round(zeitlimit / 1000)} s geantwortet`, 504, "zeitlimit");
      }
      throw new PosthogApiError(`PostHog nicht erreichbar: ${ohneSchluessel(e?.message ?? "Netzfehler", opt.apiKey).slice(0, 200)}`, 502, "netz");
    }
    const roh = await res.text();
    let body: unknown = roh;
    try {
      body = roh ? JSON.parse(roh) : null;
    } catch {
      // kein JSON, Text bleibt
    }
    if (!res.ok) {
      const { text, code } = fehlerText(res.status, body, opt.apiKey);
      throw new PosthogApiError(text, res.status, code, zahlAusHeader(res.headers, "Retry-After"));
    }
    const o = body && typeof body === "object" ? (body as Record<string, unknown>) : null;
    if (!o) throw new PosthogApiError("PostHog liefert keine lesbare Antwort", 502);
    if (typeof o.error === "string" && o.error) {
      throw new PosthogApiError(`HogQL-Fehler: ${ohneSchluessel(o.error, opt.apiKey).slice(0, 300)}`, 400, "hogql");
    }
    const status = o.query_status as { complete?: boolean } | undefined;
    if (status && status.complete === false && !Array.isArray(o.results)) {
      throw new PosthogApiError("PostHog hat die Abfrage nur eingereiht, nicht gerechnet", 502, "async");
    }
    const spalten = Array.isArray(o.columns) ? o.columns.map((c) => String(c)) : [];
    const zeilen = Array.isArray(o.results) ? (o.results as unknown[]).filter(Array.isArray) as unknown[][] : [];
    const objekte = zeilen.map((z) => Object.fromEntries(spalten.map((s, i) => [s, z[i]])));
    return {
      spalten,
      zeilen,
      objekte,
      bytesGelesen: zahlAusHeader(res.headers, "X-PostHog-Query-Bytes-Read"),
      budgetRest: zahlAusHeader(res.headers, "X-PostHog-Query-Budget-Remaining-Bytes"),
    };
  }

  return {
    region: opt.region,
    projektId: opt.projektId,
    host,
    async hogql(query, name) {
      try {
        return await einmal(query, name);
      } catch (err) {
        // Ein Wiederholversuch bei Drosselung (Retry-After bis 30 s), Serverfehler oder Zeitüberschreitung
        if (!(err instanceof PosthogApiError)) throw err;
        const drossel = err.status === 429 && (err.retryAfterSek ?? 0) <= 30;
        const voruebergehend = err.status >= 500 || err.code === "netz";
        if (!drossel && !voruebergehend) throw err;
        await warte(drossel && err.retryAfterSek ? err.retryAfterSek * 1000 : pause);
        return einmal(query, name);
      }
    },
  };
}
