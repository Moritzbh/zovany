/**
 * VENON API — Shopify-Bestellungen, Attribution je Bestellung, Profit.
 *
 * Basis: https://developer.venon.io/v1, Bearer-Key je Shop.
 * OpenAPI-Spec: https://developerdocs.venon.io/openapi.json
 *
 * Venon hat Shopify, Meta, Google und Klaviyo bereits verbunden und liefert je Bestellung
 * die Zuordnung zum letzten bezahlten Klick. Damit ist Venon die Brücke zu Shopify, ohne
 * dass ein Shopify-Admin-Token nötig ist.
 *
 * Bekannte Grenzen (gemessen 08.09.2026, Shop alpenquell-demo):
 *  - per_page maximal 50, mehr wird abgelehnt
 *  - Versand und Zahlungsgebühr je Bestellung stehen auf 0 (nur COGS je Position ist gepflegt)
 *  - Zeitstempel weichen zwischen /orders und /attribution/orders um bis zu 2 h ab (UTC gegen lokal)
 *  - Default-Attributionsfenster ist lifetime, das rechnet alten Kampagnen Bestellungen zu
 */

const VENON_BASE = "https://developer.venon.io/v1";

export type VenonChannel =
  | "meta-ads"
  | "google-ads"
  | "taboola"
  | "tiktok-ads"
  | "outbrain"
  | "microsoft-ads";

export type VenonAttributionModel =
  | "linear_paid"
  | "linear_all"
  | "first_click"
  | "last_click"
  | "last_paid_click"
  | "all_clicks";

export type VenonAttributionWindow =
  | "1_day"
  | "7_day"
  | "14_day"
  | "28_day"
  | "90_day"
  | "lifetime";

export interface VenonOrder {
  id: string;
  order_number: string;
  order_timestamp: string;
  total_price: number;
  total_tax: number;
  total_refund_amount: number;
  refund_status: string;
  net_revenue: number;
  cm1: number;
  cm2: number;
  is_first_customer_order: boolean;
  customer_first_name?: string;
  customer_last_name?: string;
  payment_gateway?: string;
  shipping_country?: string;
  /** true, wenn die Bestellung nur aus Shopify stammt und Venon sie noch nicht führt (Tagesreport, Bestelluniversum) */
  vorlaeufig?: boolean;
}

export interface VenonAttributedOrder {
  order_id: string;
  order_number: string;
  order_timestamp: string;
  total_price: number;
  is_first_customer_order: boolean;
}

export interface VenonLineItem {
  id: string;
  product_id: string;
  variant_id: string;
  title: string;
  variant_title: string | null;
  sku: string | null;
  image_url: string | null;
  quantity: number;
  sale_price: number;
  /** null, wenn in Venon kein Einkaufspreis gepflegt ist. Venon rechnet die Position dann mit COGS 0 */
  product_cost: number | null;
  product_profit: number | null;
}

export interface VenonOrderDetail {
  order: { id: string; name: string };
  has_cost_data: boolean;
  line_items: VenonLineItem[];
  summary: {
    gross_revenue: number;
    effective_tax: number;
    net_revenue: number;
    total_cogs: number;
    payment_fees: number;
    shipping_fees: number;
    total_refund_amount: number;
    /** COGS, die über eine Erstattung mit Rückbuchung ins Lager zurückkommen */
    recovered_cogs?: number | null;
    /** MwSt, die über eine Erstattung zurückkommt. Venons net_revenue enthält sie bei voller Erstattung nicht */
    recovered_vat?: number | null;
    cm1: number;
    cm2: number;
    net_margin: number;
    break_even_roas: number;
  };
}

export interface VenonAdMetrics {
  impressions: number;
  clicks: number;
  ad_spend: number;
  attributed_orders: number;
  attributed_revenue: number;
  roas: number;
  net_profit: number;
  first_time_customer_orders: number;
  first_time_customer_revenue: number;
  first_time_customer_roas: number;
}

export interface VenonAd {
  ad_id: string;
  ad_name: string;
  channel: string;
  campaign_id: string;
  ad_set_id: string;
  active: boolean;
  metrics: VenonAdMetrics;
}

export interface VenonAttributedProduct {
  product_id: string;
  product_name: string;
  variant_id: string;
  variant_name: string | null;
  sku: string | null;
  image_url: string | null;
  quantity: number;
  revenue: number;
}

export interface VenonChannelRow {
  channel: string;
  metrics: {
    ad_spend: number;
    attributed_orders: number;
    attributed_revenue: number;
    roas: number;
    net_profit: number;
    first_time_customer_orders: number;
    first_time_customer_revenue: number;
    first_time_customer_roas: number;
  };
}

export interface VenonSummary {
  orders: number;
  gross_revenue: number;
  refunds: number;
  net_revenue: number;
  tax: number;
  cogs: number;
  payment_fees: number;
  shipping_fees: number;
  ad_spend: number;
  cm1: number;
  cm2: number;
  cm3: number;
  roas: number;
  mer: number;
  poas: number;
  aov: number;
  new_customers: number;
  new_customer_revenue: number;
  cac: number;
}

export interface VenonTimeseriesRow {
  timestamp: string;
  total_orders: number;
  total_revenue: number;
  total_refunds: number;
  total_cogs: number;
  total_ad_spend: number;
  net_revenue: number;
  cm1: number;
  cm2: number;
  profit: number;
  new_customer_count: number;
  new_customer_revenue: number;
}

export class VenonApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string
  ) {
    super(message);
    this.name = "VenonApiError";
  }
}

interface VenonEnvelope<T> {
  success: boolean;
  data: T;
  error?: { code: string; message: string };
}

interface Pagination {
  page: number;
  per_page: number;
  total_items: number;
  total_pages: number;
  has_next: boolean;
}

type Params = Record<string, string | number | boolean | undefined>;

export function createVenonClient(apiKey: string) {
  async function get<T>(path: string, params: Params = {}, attempt = 1): Promise<T> {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null) qs.set(k, String(v));
    }
    const url = `${VENON_BASE}/${path}${qs.toString() ? `?${qs}` : ""}`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${apiKey}` },
      cache: "no-store",
    });
    // Venon: 60 Anfragen je 60 s je IP (Header ratelimit-*). Kurz vor der Grenze bis zum Reset warten,
    // damit ein Tag mit vielen Bestellungen nicht in 429 läuft.
    const remaining = Number(res.headers.get("ratelimit-remaining"));
    const reset = Number(res.headers.get("ratelimit-reset"));
    if (Number.isFinite(remaining) && remaining <= 3 && res.status < 400) {
      await new Promise((r) => setTimeout(r, (Number.isFinite(reset) && reset > 0 ? reset : 60) * 1000 + 500));
    }
    if ((res.status === 429 || res.status >= 500) && attempt < 4) {
      // Venon limitiert je IP. Erst 5 s, dann 15 s, dann 45 s warten.
      const retryAfter = Number(res.headers.get("retry-after")) || 0;
      await new Promise((r) => setTimeout(r, Math.max(retryAfter * 1000, 5000 * 3 ** (attempt - 1))));
      return get<T>(path, params, attempt + 1);
    }
    let body: VenonEnvelope<T>;
    try {
      body = (await res.json()) as VenonEnvelope<T>;
    } catch {
      throw new VenonApiError(`Venon antwortet nicht mit JSON (${res.status})`, res.status);
    }
    if (!res.ok || !body.success) {
      throw new VenonApiError(
        body.error?.message || `Venon-Fehler ${res.status}`,
        res.status,
        body.error?.code
      );
    }
    return body.data;
  }

  async function paged<T>(path: string, key: string, params: Params = {}): Promise<T[]> {
    const out: T[] = [];
    let page = 1;
    for (;;) {
      const data = await get<Record<string, unknown>>(path, { ...params, page, per_page: 50 });
      out.push(...((data[key] as T[]) || []));
      const pg = data.pagination as Pagination | undefined;
      if (!pg?.has_next) return out;
      page += 1;
      if (page > 200) return out; // Notbremse
    }
  }

  return {
    /** Verbindungstest: eine kleine Anfrage, wirft bei ungültigem Key. */
    async ping(): Promise<void> {
      const today = new Date().toISOString().slice(0, 10);
      await get("analytics/summary", { start_date: today, end_date: today });
    },

    orders(startDate: string, endDate: string) {
      return paged<VenonOrder>("orders", "orders", { start_date: startDate, end_date: endDate });
    },

    orderDetail(orderId: string) {
      return get<VenonOrderDetail>(`orders/${orderId}`);
    },

    attributedOrders(
      channel: VenonChannel,
      startDate: string,
      endDate: string,
      opts: { model?: VenonAttributionModel; window?: VenonAttributionWindow; adId?: string; campaignId?: string } = {}
    ) {
      return paged<VenonAttributedOrder>("attribution/orders", "orders", {
        channel,
        start_date: startDate,
        end_date: endDate,
        attribution_model: opts.model,
        attribution_window: opts.window,
        ad_id: opts.adId,
        campaign_id: opts.campaignId,
      });
    },

    attributedProducts(
      channel: VenonChannel,
      startDate: string,
      endDate: string,
      opts: { model?: VenonAttributionModel; window?: VenonAttributionWindow } = {}
    ) {
      return paged<VenonAttributedProduct>("attribution/products", "products", {
        channel,
        start_date: startDate,
        end_date: endDate,
        attribution_model: opts.model,
        attribution_window: opts.window,
      });
    },

    ads(
      channel: VenonChannel,
      startDate: string,
      endDate: string,
      opts: { model?: VenonAttributionModel; window?: VenonAttributionWindow } = {}
    ) {
      return paged<VenonAd>("analytics/ads", "ads", {
        channel,
        start_date: startDate,
        end_date: endDate,
        attribution_model: opts.model,
        attribution_window: opts.window,
      });
    },

    channels(
      startDate: string,
      endDate: string,
      opts: { model?: VenonAttributionModel; window?: VenonAttributionWindow } = {}
    ) {
      return get<{ channels: VenonChannelRow[]; totals: Record<string, number> }>("analytics/channels", {
        start_date: startDate,
        end_date: endDate,
        attribution_model: opts.model,
        attribution_window: opts.window,
      });
    },

    summary(startDate: string, endDate: string) {
      return get<VenonSummary>("analytics/summary", { start_date: startDate, end_date: endDate });
    },

    timeseries(startDate: string, endDate: string) {
      return get<{ timeseries: VenonTimeseriesRow[] }>("analytics/timeseries", {
        start_date: startDate,
        end_date: endDate,
        granularity: "daily",
      });
    },
  };
}

export type VenonClient = ReturnType<typeof createVenonClient>;
