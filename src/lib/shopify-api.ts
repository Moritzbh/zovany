/**
 * SHOPIFY ADMIN API — Bestellungen direkt aus Shopify, je Kunde über eine Custom App.
 *
 * Vorgabe 12.09.2026: „lass mit Shopify verbinden und dann direkt von da ziehen."
 * Shopify ist die Wahrheit über Käufe. Von hier kommen Bestellung, Betrag, Erstattung mit Zeitpunkt,
 * Storno und Versandstatus (ob vor dem Versand storniert) und die Journey je Bestellung (Quelle, UTM,
 * Landing-Seite des letzten und ersten Besuchs). Venon bleibt für COGS und das Attributionsmodell.
 *
 * Zugang: Custom App im Shopify-Admin (Einstellungen → Apps → Apps entwickeln), Admin-API-Token `shpat_…`.
 * Scopes: read_orders, read_all_orders (älter als 60 Tage), read_customers,
 * read_fulfillments, read_reports (für Sitzungen über ShopifyQL, wenn der Shop das freigibt).
 */

import { utmAusAttributen, type BestellUtm } from "@/lib/bestell-utm";
import { offsetAnTagesgrenze } from "@/lib/zeitzone";

const API_VERSION = "2026-04";

export class ShopifyApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ShopifyApiError";
    this.status = status;
  }
}

/** GraphQL-Fehler mit Shopify-Code (THROTTLED, ACCESS_DENIED, MAX_COST_EXCEEDED …), für den Import (queryWithCost). */
export class ShopifyGraphqlError extends ShopifyApiError {
  code: string | null;
  constructor(message: string, code: string | null) {
    super(message, 200);
    this.name = "ShopifyGraphqlError";
    this.code = code;
  }
}

/** Kostenangaben aus extensions.cost der Admin API (Punkte je Abfrage, Stand des Eimers). */
export interface ShopifyQueryCost {
  requestedQueryCost: number;
  actualQueryCost: number | null;
  throttleStatus: { maximumAvailable: number; currentlyAvailable: number; restoreRate: number } | null;
}

export interface ShopifyMoney {
  amount: string;
  currencyCode?: string;
}

interface Visit {
  source: string | null;
  sourceType: string | null;
  referrerUrl: string | null;
  landingPage: string | null;
  occurredAt: string | null;
  utmParameters: { source: string | null; medium: string | null; campaign: string | null; content: string | null; term: string | null } | null;
}

interface OrderNode {
  id: string;
  name: string;
  createdAt: string;
  processedAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  test: boolean;
  sourceName: string | null;
  tags: string[];
  displayFinancialStatus: string | null;
  displayFulfillmentStatus: string | null;
  currentTotalPriceSet: { shopMoney: ShopifyMoney };
  totalPriceSet: { shopMoney: ShopifyMoney };
  totalTaxSet: { shopMoney: ShopifyMoney };
  totalRefundedSet: { shopMoney: ShopifyMoney };
  refunds: Array<{ createdAt: string; totalRefundedSet: { shopMoney: ShopifyMoney } }>;
  fulfillments: Array<{ createdAt: string; status: string }>;
  customer: { id: string; numberOfOrders: string } | null;
  customerJourneySummary: {
    customerOrderIndex: number | null;
    /** Seit API 2026-04 ein Count-Objekt */
    momentsCount: { count: number | null; precision?: string } | null;
    firstVisit: Visit | null;
    lastVisit: Visit | null;
  } | null;
  totalShippingPriceSet: { shopMoney: ShopifyMoney } | null;
  lineItems: { nodes: Array<{ id: string; title: string; variantTitle: string | null; quantity: number; sku: string | null; originalUnitPriceSet: { shopMoney: ShopifyMoney }; discountedTotalSet: { shopMoney: ShopifyMoney } | null; variant?: { inventoryItem?: { unitCost?: ShopifyMoney | null } | null } | null }> };
  /**
   * Verträge der Bestellung: der Checkout (OrderAgreement) und jede spätere Bearbeitung (OrderEditAgreement) mit ihren
   * Verkäufen. Post-Purchase-Upsells laufen über die Order-Edit-API und stehen hier mit Betrag und Position
   * (geprüft 03.10.2026 am Klangwerk-Shop, #1075: zweiter Kit nachträglich, Betrag 54,00).
   */
  agreements: { nodes: Array<{ __typename: string; happenedAt: string | null; reason: string | null; sales?: { nodes: Array<{ __typename: string; actionType: string | null; lineType: string | null; totalAmount: { shopMoney: ShopifyMoney } | null; lineItem?: { id: string; title: string; quantity: number } | null }> } }> } | null;
  /** Notiz-Attribute der Bestellung, darin bei Alpenquell die UTM der Anzeige (_ppuh_utm_*) */
  customAttributes: Array<{ key: string; value: string | null }> | null;
}

/** Eine Position oder Leistung, die erst nach dem Checkout auf die Bestellung kam (Order-Edit-Agreement). */
export interface ShopifyNachtrag {
  /** Positions-ID numerisch (ohne gid-Präfix), null bei Versand- oder Gebührenzeilen */
  positionId: string | null;
  titel: string | null;
  menge: number;
  /** Betrag, den der Nachtrag der Bestellung hinzufügt (Verkaufspreis nach Rabatt, Rücknahmen negativ) */
  betrag: number;
  art: string;
}

/** Eine Shopify-Bestellung, auf das reduziert, was der Tagesreport braucht. */
export interface ShopifyOrder {
  id: string;
  /** Bestellnummer mit Raute, z. B. "#9727", passt zu Venon order_number */
  nr: string;
  createdAt: string;
  brutto: number;
  bruttoAktuell: number;
  steuer: number;
  erstattet: number;
  erstattungen: Array<{ zeit: string; betrag: number }>;
  storniertAm: string | null;
  stornoGrund: string | null;
  finanzstatus: string | null;
  versandstatus: string | null;
  versendetAm: string | null;
  /** storniert, ohne dass je eine Lieferung angelegt wurde: Ware nicht verloren */
  stornoVorVersand: boolean;
  test: boolean;
  quelleShop: string | null;
  kundeBestellungen: number | null;
  neukunde: boolean | null;
  journey: {
    besuche: number | null;
    erster: JourneyBesuch | null;
    letzter: JourneyBesuch | null;
  } | null;
  /** Kanal aus der Journey des letzten Besuchs: meta, google, email, direct, organic, andere, unbekannt */
  kanalJourney: JourneyKanal;
  /**
   * id: Positions-ID numerisch (Lücke zwischen den IDs zeigt nachträgliche Positionen). rabattiertGesamt: Zeilensumme
   * nach Rabatt (discountedTotalSet), der Betrag, den der Kunde für die Position zahlt.
   * ek: Einkaufspreis je Stück aus Shopify („Kosten pro Artikel“), nur wenn mit EK gezogen (Scopes read_products, read_inventory) und gepflegt
   */
  artikel: Array<{ id: string; titel: string; variante: string | null; menge: number; sku: string | null; einzelpreis: number; rabattiertGesamt: number; ek?: number | null }>;
  /** Versandkosten der Bestellung (Kundenpreis), für die Wertbasis des Meta-Pixels ohne Versand */
  versand: number;
  /** Nachträge aus Order-Edit-Agreements (Post-Purchase-Upsell, Nachbestellung durch den Support) */
  nachtraege: ShopifyNachtrag[];
  /** Σ Beträge der Nachträge. brutto minus nachtraegeBetrag ist der Wert des Checkouts, den der Meta-Pixel meldet */
  nachtraegeBetrag: number;
  /** UTM aus den Notiz-Attributen der Bestellung (_ppuh_utm_* oder utm_*), unabhängig von der Journey */
  utmBestellung: BestellUtm | null;
}

export interface JourneyBesuch {
  quelle: string | null;
  typ: string | null;
  referrer: string | null;
  landing: string | null;
  zeit: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  utmContent: string | null;
}

export type JourneyKanal = "meta" | "google" | "email" | "direct" | "organic" | "andere" | "unbekannt";

function besuch(v: Visit | null): JourneyBesuch | null {
  if (!v) return null;
  return {
    quelle: v.source,
    typ: v.sourceType,
    referrer: v.referrerUrl,
    landing: v.landingPage,
    zeit: v.occurredAt,
    utmSource: v.utmParameters?.source ?? null,
    utmMedium: v.utmParameters?.medium ?? null,
    utmCampaign: v.utmParameters?.campaign ?? null,
    utmContent: v.utmParameters?.content ?? null,
  };
}

/** Kanal aus einem Besuch lesen. Meta zuerst, weil das die Frage ist, die der Report beantwortet. */
export function kanalAusBesuch(b: JourneyBesuch | null): JourneyKanal {
  if (!b) return "unbekannt";
  const s = `${b.utmSource ?? ""} ${b.quelle ?? ""} ${b.referrer ?? ""} ${b.landing ?? ""}`.toLowerCase();
  if (/facebook|instagram|\bfb\b|\big\b|\bmeta\b|fbclid|l\.facebook|lm\.facebook|l\.instagram/.test(s)) return "meta";
  if (/klaviyo|newsletter|\bemail\b|\be-mail\b|_kx=/.test(s) || (b.utmMedium ?? "").toLowerCase() === "email") return "email";
  if (/google|gclid|\bbing\b|\bduckduckgo\b|\becosia\b/.test(s)) {
    return (b.utmMedium ?? "").toLowerCase().includes("cpc") || /gclid/.test(s) ? "google" : "organic";
  }
  if ((b.typ ?? "").toLowerCase() === "direct" || (b.quelle ?? "").toLowerCase() === "direct") return "direct";
  if ((b.typ ?? "").toLowerCase() === "search") return "organic";
  return b.quelle || b.referrer ? "andere" : "unbekannt";
}

function n(x: string | number | null | undefined): number {
  const v = typeof x === "number" ? x : parseFloat(String(x ?? 0));
  return Number.isFinite(v) ? v : 0;
}

function normalisieren(o: OrderNode): ShopifyOrder {
  const erstattungen = (o.refunds || []).map((r) => ({ zeit: r.createdAt, betrag: n(r.totalRefundedSet?.shopMoney?.amount) }));
  const lieferungen = (o.fulfillments || []).filter((f) => f.status !== "CANCELLED");
  const letzter = besuch(o.customerJourneySummary?.lastVisit ?? null);
  const erster = besuch(o.customerJourneySummary?.firstVisit ?? null);
  const kanal = kanalAusBesuch(letzter) === "unbekannt" ? kanalAusBesuch(erster) : kanalAusBesuch(letzter);
  const kundeBestellungen = o.customer ? n(o.customer.numberOfOrders) : null;
  const idx = o.customerJourneySummary?.customerOrderIndex ?? null;
  const nachtraege: ShopifyNachtrag[] = (o.agreements?.nodes || [])
    .filter((a) => a.__typename === "OrderEditAgreement")
    .flatMap((a) => (a.sales?.nodes || []).map((sale) => ({
      positionId: sale.lineItem?.id ? gidNumerisch(sale.lineItem.id) : null,
      titel: sale.lineItem?.title ?? null,
      menge: sale.lineItem?.quantity ?? 0,
      betrag: n(sale.totalAmount?.shopMoney?.amount),
      art: `${sale.__typename}:${sale.actionType ?? ""}`,
    })));
  return {
    id: o.id,
    nr: o.name,
    createdAt: o.createdAt,
    brutto: n(o.totalPriceSet?.shopMoney?.amount),
    bruttoAktuell: n(o.currentTotalPriceSet?.shopMoney?.amount),
    steuer: n(o.totalTaxSet?.shopMoney?.amount),
    erstattet: n(o.totalRefundedSet?.shopMoney?.amount),
    erstattungen,
    storniertAm: o.cancelledAt,
    stornoGrund: o.cancelReason,
    finanzstatus: o.displayFinancialStatus,
    versandstatus: o.displayFulfillmentStatus,
    versendetAm: lieferungen[0]?.createdAt ?? null,
    stornoVorVersand: !!o.cancelledAt && lieferungen.length === 0,
    test: !!o.test,
    quelleShop: o.sourceName,
    kundeBestellungen,
    neukunde: idx !== null ? idx === 1 : kundeBestellungen !== null ? kundeBestellungen <= 1 : null,
    journey: o.customerJourneySummary
      ? { besuche: o.customerJourneySummary.momentsCount?.count ?? null, erster, letzter }
      : null,
    kanalJourney: kanal,
    utmBestellung: utmAusAttributen(o.customAttributes),
    artikel: (o.lineItems?.nodes || []).map((li) => ({
      id: gidNumerisch(li.id),
      titel: li.title,
      variante: li.variantTitle,
      menge: li.quantity,
      sku: li.sku,
      einzelpreis: n(li.originalUnitPriceSet?.shopMoney?.amount),
      rabattiertGesamt: li.discountedTotalSet ? n(li.discountedTotalSet.shopMoney?.amount) : n(li.originalUnitPriceSet?.shopMoney?.amount) * li.quantity,
      ek: li.variant?.inventoryItem?.unitCost?.amount != null ? n(li.variant.inventoryItem.unitCost.amount) : null,
    })),
    versand: n(o.totalShippingPriceSet?.shopMoney?.amount),
    nachtraege,
    nachtraegeBetrag: nachtraege.reduce((a, x) => a + x.betrag, 0),
  };
}

/** Shopify-ID ohne gid-Präfix ("gid://shopify/LineItem/123" → "123") */
export function gidNumerisch(id: string | null | undefined): string {
  if (!id) return "";
  return id.split("/").pop() || id;
}

/** Zeitzonen-Offset von Europe/Berlin an einem Tag, z. B. "+02:00". */
export function berlinOffset(day: string): string {
  return zonenOffset(day, "Europe/Berlin");
}

/**
 * Zeitzonen-Offset einer IANA-Zone um 12:00 eines Tages, z. B. "-05:00" für America/Chicago im Sommer.
 * Für Tagesgrenzen seit Stufe 2 nicht mehr benutzt (am Umstelltag hat jede Grenze ihren eigenen Offset, siehe
 * `offsetAnTagesgrenze`), bleibt für Klaviyo (`berlinOffset`) und ältere Skripte.
 */
export function zonenOffset(day: string, zeitzone: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat("en-US", { timeZone: zeitzone, timeZoneName: "longOffset" }).formatToParts(d);
  } catch {
    parts = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Berlin", timeZoneName: "longOffset" }).formatToParts(d);
  }
  const tz = parts.find((p) => p.type === "timeZoneName")?.value || "GMT+02:00";
  if (tz === "GMT") return "+00:00";
  const m = tz.match(/([+-])(\d{1,2}):?(\d{2})?/);
  if (!m) return "+02:00";
  return `${m[1]}${m[2].padStart(2, "0")}:${m[3] ?? "00"}`;
}

/** Suchausdruck für alle Bestellungen eines lokalen Tages, je Grenze mit eigenem Offset. */
export function shopifyTagesabfrage(day: string, zeitzone: string): string {
  const start = offsetAnTagesgrenze(day, "00:00:00", zeitzone);
  const ende = offsetAnTagesgrenze(day, "23:59:59", zeitzone);
  return `created_at:>='${day}T00:00:00${start}' AND created_at:<='${day}T23:59:59${ende}'`;
}

const ordersQuery = (mitEk: boolean) => `
query TagesreportOrders($q: String!, $after: String) {
  orders(first: 100, query: $q, after: $after, sortKey: CREATED_AT) {
    pageInfo { hasNextPage endCursor }
    nodes {
      id name createdAt processedAt cancelledAt cancelReason test sourceName tags
      displayFinancialStatus displayFulfillmentStatus
      currentTotalPriceSet { shopMoney { amount currencyCode } }
      totalPriceSet { shopMoney { amount currencyCode } }
      totalTaxSet { shopMoney { amount } }
      totalRefundedSet { shopMoney { amount } }
      refunds { createdAt totalRefundedSet { shopMoney { amount } } }
      fulfillments { createdAt status }
      customer { id numberOfOrders }
      customAttributes { key value }
      customerJourneySummary {
        customerOrderIndex momentsCount { count precision }
        firstVisit { source sourceType referrerUrl landingPage occurredAt utmParameters { source medium campaign content term } }
        lastVisit { source sourceType referrerUrl landingPage occurredAt utmParameters { source medium campaign content term } }
      }
      totalShippingPriceSet { shopMoney { amount } }
      agreements(first: 20) { nodes { __typename happenedAt reason ... on OrderEditAgreement { sales(first: 50) { nodes { __typename actionType lineType totalAmount { shopMoney { amount } } ... on ProductSale { lineItem { id title quantity } } } } } } }
      lineItems(first: 50) { nodes { id title variantTitle quantity sku originalUnitPriceSet { shopMoney { amount } } discountedTotalSet { shopMoney { amount } }${mitEk ? " variant { inventoryItem { unitCost { amount } } }" : ""} } }
    }
  }
}`;

export interface ShopifySessions {
  sitzungen: number;
  mitWarenkorb: number;
  mitCheckout: number;
  mitKauf: number;
}

export function createShopifyClient(shopDomain: string, accessToken: string) {
  const domain = shopDomain.replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  const endpoint = `https://${domain}/admin/api/${API_VERSION}/graphql.json`;

  async function gql<T>(query: string, variables: Record<string, unknown> = {}, attempt = 1): Promise<T> {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": accessToken },
      body: JSON.stringify({ query, variables }),
      cache: "no-store",
    });
    if ((res.status === 429 || res.status >= 500) && attempt < 4) {
      const retryAfter = Number(res.headers.get("retry-after")) || 0;
      await new Promise((r) => setTimeout(r, Math.max(retryAfter * 1000, 2000 * attempt)));
      return gql<T>(query, variables, attempt + 1);
    }
    const text = await res.text();
    let body: { data?: T; errors?: Array<{ message: string; extensions?: { code?: string } }> };
    try {
      body = JSON.parse(text);
    } catch {
      throw new ShopifyApiError(`Shopify antwortet nicht mit JSON (${res.status}): ${text.slice(0, 200)}`, res.status);
    }
    if (!res.ok) throw new ShopifyApiError(`Shopify-Fehler ${res.status}: ${text.slice(0, 300)}`, res.status);
    if (body.errors?.length) {
      const throttled = body.errors.some((e) => e.extensions?.code === "THROTTLED");
      if (throttled && attempt < 4) {
        await new Promise((r) => setTimeout(r, 2000 * attempt));
        return gql<T>(query, variables, attempt + 1);
      }
      throw new ShopifyApiError(body.errors.map((e) => e.message).join("; "), 200);
    }
    if (!body.data) throw new ShopifyApiError("Shopify: leere Antwort", 200);
    return body.data;
  }

  return {
    domain,

    async shop(): Promise<{ name: string; myshopifyDomain: string; currency: string; timezone: string }> {
      const d = await gql<{ shop: { name: string; myshopifyDomain: string; currencyCode: string; ianaTimezone: string } }>(
        `{ shop { name myshopifyDomain currencyCode ianaTimezone } }`
      );
      return { name: d.shop.name, myshopifyDomain: d.shop.myshopifyDomain, currency: d.shop.currencyCode, timezone: d.shop.ianaTimezone };
    },

    async scopes(): Promise<string[]> {
      const d = await gql<{ currentAppInstallation: { accessScopes: Array<{ handle: string }> } }>(
        `{ currentAppInstallation { accessScopes { handle } } }`
      );
      return d.currentAppInstallation.accessScopes.map((s) => s.handle);
    },

    /**
     * Alle Bestellungen eines Tages. Tagesgrenzen in `zeitzone` (Standard Europe/Berlin), jede Grenze mit ihrem eigenen
     * Offset: am Umstelltag (25.10.2026, 29.03.2026) beginnt der Tag in der einen und endet in der anderen Zeit, ein
     * gemeinsamer Offset um 12:00 ließ eine Stunde fehlen oder doppelt zählen (Audit P2-4).
     * Testbestellungen sind ausgeschlossen, außer `mitTest` ist gesetzt (dann mit `test: true` markiert, damit der
     * Venon-Pfad sie ausschließen kann). `mitEk` zieht den Einkaufspreis je Position mit (braucht read_products und
     * read_inventory, sonst lehnt Shopify die Abfrage ab).
     */
    async ordersForDay(day: string, opts: { zeitzone?: string; mitEk?: boolean; mitTest?: boolean } = {}): Promise<ShopifyOrder[]> {
      const zone = opts.zeitzone || "Europe/Berlin";
      const q = shopifyTagesabfrage(day, zone);
      const out: ShopifyOrder[] = [];
      let after: string | null = null;
      for (let i = 0; i < 20; i++) {
        const d: { orders: { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: OrderNode[] } } = await gql(ordersQuery(!!opts.mitEk), { q, after });
        for (const o of d.orders.nodes) if (opts.mitTest || !o.test) out.push(normalisieren(o));
        if (!d.orders.pageInfo.hasNextPage) break;
        after = d.orders.pageInfo.endCursor;
      }
      out.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      return out;
    },

    /**
     * Sitzungen des Tages über ShopifyQL (Analytics). Shopify gibt das nur frei mit Scope read_reports UND
     * Kundendaten-Freigabe Level 2 (Name, Adresse, Telefon, E-Mail). Die beantragt Zovany bewusst nicht,
     * deshalb kommt in der Regel „nicht freigegeben" zurück. Die Abfrage bleibt, falls ein Shop es freigibt.
     */
    async sessionsForDay(day: string): Promise<{ data: ShopifySessions | null; error: string | null }> {
      const query = `FROM sessions SHOW sessions, sessions_with_cart_additions, sessions_with_checkout, sessions_that_completed_checkout SINCE ${day} UNTIL ${day}`;
      try {
        const d = await gql<{ shopifyqlQuery: { tableData: { columns: Array<{ name: string }>; rows: unknown } | null; parseErrors: string | null } }>(
          `query Q($q: String!) { shopifyqlQuery(query: $q) { tableData { columns { name } rows } parseErrors } }`,
          { q: query }
        );
        const r = d.shopifyqlQuery;
        if (!r?.tableData) return { data: null, error: r?.parseErrors || "keine Daten" };
        const cols = r.tableData.columns.map((c) => c.name);
        const rows = Array.isArray(r.tableData.rows) ? (r.tableData.rows as unknown[][]) : [];
        const row = (rows[0] || []) as Array<string | number>;
        const get = (name: string) => n(row[cols.indexOf(name)]);
        return {
          data: { sitzungen: get("sessions"), mitWarenkorb: get("sessions_with_cart_additions"), mitCheckout: get("sessions_with_checkout"), mitKauf: get("sessions_that_completed_checkout") },
          error: null,
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (/Level 2|protected customer data|ACCESS_DENIED|Access denied/i.test(msg)) {
          return { data: null, error: "Shopify gibt Sitzungen nur mit Kundendaten-Freigabe Level 2 frei (Name, Adresse, E-Mail). Zovany beantragt das nicht." };
        }
        return { data: null, error: msg };
      }
    },

    /**
     * Abfrage mit Kostenangaben (Shopify-Import). Drosselung: wartet, bis der Eimer die angeforderten Punkte
     * wieder hat (throttleStatus), dann erneut. ACCESS_DENIED auf einzelnen Feldern kommt mit Teil-Daten zurück
     * (`accessDenied`), damit der Import fehlende Rechte überspringen kann statt abzubrechen.
     */
    async queryWithCost<T>(
      query: string,
      variables: Record<string, unknown> = {},
    ): Promise<{ data: T; cost: ShopifyQueryCost | null; accessDenied: string[] }> {
      for (let attempt = 1; ; attempt++) {
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": accessToken },
          body: JSON.stringify({ query, variables }),
          cache: "no-store",
        });
        if ((res.status === 429 || res.status >= 500) && attempt < 6) {
          const retryAfter = Number(res.headers.get("retry-after")) || 0;
          await new Promise((r) => setTimeout(r, Math.max(retryAfter * 1000, 2000 * attempt)));
          continue;
        }
        const text = await res.text();
        let body: {
          data?: T | null;
          errors?: Array<{ message: string; extensions?: { code?: string } }> | string;
          extensions?: { cost?: ShopifyQueryCost };
        };
        try {
          body = JSON.parse(text);
        } catch {
          throw new ShopifyApiError(`Shopify antwortet nicht mit JSON (${res.status}): ${text.slice(0, 200)}`, res.status);
        }
        if (!res.ok) throw new ShopifyApiError(`Shopify-Fehler ${res.status}: ${text.slice(0, 300)}`, res.status);
        const cost = body.extensions?.cost ?? null;
        const errors = Array.isArray(body.errors) ? body.errors : typeof body.errors === "string" ? [{ message: body.errors }] : [];
        if (errors.length) {
          const codes = errors.map((e) => e.extensions?.code ?? null);
          if (codes.includes("THROTTLED")) {
            if (attempt >= 8) throw new ShopifyGraphqlError("Shopify drosselt dauerhaft (THROTTLED)", "THROTTLED");
            const ts = cost?.throttleStatus;
            const fehlend = ts && cost ? Math.max(0, cost.requestedQueryCost - ts.currentlyAvailable) : 0;
            const ms = ts ? Math.ceil(fehlend / Math.max(ts.restoreRate, 1)) * 1000 + 500 : 2000 * attempt;
            await new Promise((r) => setTimeout(r, Math.min(ms, 30000)));
            continue;
          }
          const nurZugriff = codes.every((c) => c === "ACCESS_DENIED");
          if (nurZugriff && body.data) {
            return { data: body.data, cost, accessDenied: errors.map((e) => e.message) };
          }
          const code = codes.find((c) => c) ?? null;
          throw new ShopifyGraphqlError(errors.map((e) => e.message).join("; "), code);
        }
        if (!body.data) throw new ShopifyApiError("Shopify: leere Antwort", 200);
        return { data: body.data, cost, accessDenied: [] };
      }
    },
  };
}

export type ShopifyClient = ReturnType<typeof createShopifyClient>;
