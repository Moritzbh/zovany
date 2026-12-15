/**
 * VENON KOSTEN · Kosten lesen (Einkauf, Zahlungsarten, Versand) und Einkaufspreise schreiben.
 *
 * Basis wie `venon-api.ts` (https://developer.venon.io/v1, Bearer-Key), eigener Client, weil der Kosten-Check
 * andere Endpunkte braucht und schreiben kann (nur `POST /v1/cost/cogs/bulk`). Lesen braucht `cost:read`,
 * `analytics:read` und `orders:read`, Schreiben einen eigenen Schlüssel mit `cost:write` (VenonConnection.costKey).
 *
 * `fetchImpl` lässt sich ersetzen (Attrappe im Test), `protokoll` sammelt jede Anfrage als „METHODE pfad“.
 * Gemessen am 24.09.2026 (Shop alpenquell-demo): Antworten wie unten typisiert, 60 Anfragen je Minute.
 */

const VENON_BASE = "https://developer.venon.io/v1";

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export interface VenonCogsGlobal {
  fallbackPercent: number | null;
  fallbackBasis: "selling" | "compare_at" | string;
  chargeCogsOnReturns: boolean;
}

export type VenonCogsModus = "shopify" | "constant" | "percent";

export interface VenonCogsRegel {
  id: number;
  productId: number | null;
  variantId: number | null;
  mode: VenonCogsModus;
  /** constant: Betrag je Stück, percent: 0 bis 100 */
  value: number | null;
  basis: "selling" | "compare_at" | null;
  recoverOnReturn: boolean | null;
  effectiveTo: string | null;
}

export interface VenonCogsScope {
  scope: { productId: number | null; variantId: number | null };
  effectiveAt: string;
  effective: VenonCogsRegel | null;
  current: VenonCogsRegel | null;
  /** `effectiveFrom` ist bei Venon das ENDE der Periode (Altname), `current` die offene letzte */
  history: Array<{ id: number; effectiveFrom: string; mode: VenonCogsModus; value: number | null; basis: string | null; recoverOnReturn: boolean | null }>;
}

export interface VenonZahlart {
  id: number;
  name: string;
  shopify_shop?: string;
  /** fix je Transaktion */
  cost: number | null;
  /** Prozent vom Bestellwert (5.31 = 5,31 %) */
  fee: number | null;
  effective_to: string | null;
}

export interface VenonVersandprofil {
  id: string;
  name: string;
  isDefault: boolean;
  countryCodes: string[];
  shippingMethods: string[];
  products: unknown[];
  currency: string;
}

interface VenonWert {
  current: number | null;
}

export interface VenonVersandprofilDetail extends VenonVersandprofil {
  current?: {
    perOrderShipping?: { type: "flat" | string; value?: VenonWert | null; tiers?: unknown[] } | null;
    packagingFee?: VenonWert | null;
    pickingFirstItemFee?: VenonWert | null;
    pickingFollowingItemsFee?: VenonWert | null;
    [k: string]: unknown;
  };
}

export interface VenonKatalogProdukt {
  product_id: string;
  product_name: string;
  product_type: string | null;
  variants: Array<{ variant_id: string; variant_title: string | null; sku: string | null; price: number | null }>;
}

export interface VenonProduktZeile {
  product_id: string | null;
  product_name: string | null;
  variant_id: string | null;
  variant_title: string | null;
  sku: string | null;
  units: number;
  orders: number;
  gross_revenue: number;
  /** Venons aufgelöster Einkauf. Achtung: am 24.09.2026 bei Alpenquell mit Rückfall-Prozent statt Regel gerechnet */
  cogs: number;
  margin: number;
  margin_pct: number | null;
}

export interface VenonBestellung {
  id: string;
  order_number: string;
  order_timestamp: string;
  total_price: number | null;
  total_tax: number | null;
  total_refund_amount: number | null;
  refund_status: string;
  net_revenue: number | null;
  cm1: number | null;
  cm2: number | null;
  is_first_customer_order: boolean | null;
  payment_gateway: string | null;
}

export interface VenonBestellDetail {
  order: { id: string; name: string };
  has_cost_data: boolean;
  line_items: Array<{ title: string; variant_title: string | null; variant_id: string | null; quantity: number; sale_price: number | null; product_cost: number | null }>;
}

export interface VenonCogsBulkEingabe {
  targets: Array<{ variant_id: number } | { product_id: number }>;
  mode: VenonCogsModus;
  value?: number;
  dry_run?: boolean;
}

export class VenonKostenError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
  ) {
    super(message);
    this.name = "VenonKostenError";
  }
}

interface Envelope<T> {
  success: boolean;
  data: T;
  error?: { code?: string; message?: string } | string;
}

interface Seite {
  has_next?: boolean;
}

type Params = Record<string, string | number | boolean | undefined>;

export function createVenonKostenClient(apiKey: string, opts: { fetchImpl?: FetchLike; protokoll?: string[] } = {}) {
  const f: FetchLike = opts.fetchImpl ?? ((url, init) => fetch(url, init));

  async function anfrage<T>(methode: "GET" | "POST", pfad: string, params: Params = {}, body?: unknown, versuch = 1): Promise<T> {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null) qs.set(k, String(v));
    const url = `${VENON_BASE}/${pfad}${qs.toString() ? `?${qs}` : ""}`;
    opts.protokoll?.push(`${methode} ${pfad}${qs.toString() ? `?${qs}` : ""}`);
    const res = await f(url, {
      method: methode,
      headers: { Authorization: `Bearer ${apiKey}`, ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
    // 60 Anfragen je Minute: kurz vor der Grenze bis zum Reset warten
    const rest = Number(res.headers.get("ratelimit-remaining"));
    const reset = Number(res.headers.get("ratelimit-reset"));
    if (Number.isFinite(rest) && res.headers.get("ratelimit-remaining") !== null && rest <= 3 && res.status < 400) {
      await new Promise((r) => setTimeout(r, (Number.isFinite(reset) && reset > 0 ? reset : 60) * 1000 + 500));
    }
    // Wiederholen nur, wenn Venon die Anfrage sicher nicht verarbeitet hat (429), beim Lesen auch bei 5xx
    if ((res.status === 429 || (methode === "GET" && res.status >= 500)) && versuch < 4) {
      const warte = Number(res.headers.get("retry-after")) || 0;
      await new Promise((r) => setTimeout(r, Math.max(warte * 1000, 5000 * 3 ** (versuch - 1))));
      return anfrage<T>(methode, pfad, params, body, versuch + 1);
    }
    let env: Envelope<T>;
    try {
      env = (await res.json()) as Envelope<T>;
    } catch {
      throw new VenonKostenError(`Venon antwortet nicht mit JSON (${res.status})`, res.status);
    }
    if (!res.ok || !env.success) {
      const e = typeof env.error === "string" ? { message: env.error } : env.error;
      // Nur Status, Code und Venons Kurztext, gekürzt
      throw new VenonKostenError(`Venon ${methode} ${pfad}: ${(e?.message || `Fehler ${res.status}`).slice(0, 200)}`, res.status, e?.code);
    }
    return env.data;
  }

  async function seiten<T>(pfad: string, schluessel: string, params: Params = {}): Promise<T[]> {
    const out: T[] = [];
    for (let page = 1; page <= 100; page++) {
      const d = await anfrage<Record<string, unknown>>("GET", pfad, { ...params, page, per_page: 100 });
      out.push(...(((d[schluessel] as T[]) || [])));
      if (!(d.pagination as Seite | undefined)?.has_next) break;
    }
    return out;
  }

  return {
    cogsGlobal: () => anfrage<VenonCogsGlobal>("GET", "cost/cogs/global"),

    async cogsRegeln(filter: { variantId?: string } = {}): Promise<VenonCogsScope[]> {
      const out: VenonCogsScope[] = [];
      for (let offset = 0; offset < 20000; offset += 100) {
        const d = await anfrage<{ scopes: VenonCogsScope[]; totalCount?: number }>("GET", "cost/cogs/rules", {
          limit: 100, offset, variant_id: filter.variantId,
        });
        out.push(...(d.scopes || []));
        if ((d.scopes || []).length < 100 || (d.totalCount !== undefined && out.length >= d.totalCount)) break;
      }
      return out;
    },

    zahlarten: () => anfrage<VenonZahlart[]>("GET", "cost/payment-gateways"),

    versandprofile: () => anfrage<VenonVersandprofil[]>("GET", "cost/shipping-profiles"),

    versandprofil: (id: string) => anfrage<VenonVersandprofilDetail>("GET", `cost/shipping-profiles/${encodeURIComponent(id)}`),

    katalog: () => seiten<VenonKatalogProdukt>("products/catalog", "products"),

    produkte: (von: string, bis: string) => seiten<VenonProduktZeile>("products", "products", { start_date: von, end_date: bis, level: "variant" }),

    bestellungen: (von: string, bis: string) => seiten<VenonBestellung>("orders", "orders", { start_date: von, end_date: bis }),

    /** Kostenaufriss einer Bestellung (Venon-ID = Shopify-Bestell-ID), `product_cost` je Position zum Bestellzeitpunkt */
    bestellung: (id: string) => anfrage<VenonBestellDetail>("GET", `orders/${encodeURIComponent(id)}`),

    /** Einkaufspreis für viele Varianten setzen. Höchstens 100 Ziele, ein Wert je Aufruf. Gilt in Venon ab jetzt. */
    cogsBulk: (eingabe: VenonCogsBulkEingabe) => anfrage<Record<string, unknown>>("POST", "cost/cogs/bulk", {}, eingabe),
  };
}

export type VenonKostenClient = ReturnType<typeof createVenonKostenClient>;

/**
 * Schlüssel prüfen, bevor er gespeichert wird: 401 heißt ungültig. 403 (Schlüssel ohne cost:read, nur cost:write)
 * gilt als gültig, Venon kennt ihn.
 */
export async function pruefeVenonSchluessel(apiKey: string, fetchImpl?: FetchLike): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await createVenonKostenClient(apiKey, { fetchImpl }).cogsGlobal();
    return { ok: true };
  } catch (err) {
    if (err instanceof VenonKostenError && err.status === 403) return { ok: true };
    if (err instanceof VenonKostenError && err.status === 401) return { ok: false, error: "Venon lehnt den Schlüssel ab." };
    return { ok: false, error: err instanceof VenonKostenError ? err.message : "Venon nicht erreichbar." };
  }
}
