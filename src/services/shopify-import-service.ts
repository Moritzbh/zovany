/**
 * SHOPIFY IMPORT (E-Com-Motor): zieht aus einem verbundenen Shop alles, was Markenprofil und Gewinnrechnung brauchen:
 * Shop-Stammdaten (Name, Domains, Währung, Zeitzone, Sprache, Richtlinien, Seiten), Produkte mit Varianten, Bildern,
 * Einkaufspreis und Kollektionen, Kollektionen mit Produktliste, Bestellungen der letzten 60 Tage mit Positionen,
 * Rabatten, Erstattungen, Kundenkennung und UTM. Tabellen: ShopProfile, ShopProduct, ShopVariant, ShopCollection,
 * ShopOrder, ShopOrderLine; je Lauf ein ShopifyImportRun.
 *
 * Läufe halten ein Zeitbudget ein (Standard 240 s). Ist es aufgebraucht, wird der Stand als `cursor` gesichert und der
 * Lauf steht auf `partial`; der Cron (/api/cron/shopify-import) setzt ihn fort. Alle Schreibzugriffe sind Upserts,
 * ein Lauf darf jederzeit wiederholt werden. Bei Shopify wird nur gelesen.
 *
 * Kosten: die Admin API rechnet je Abfrage Punkte (extensions.cost), höchstens 1000 je Abfrage, geprüft an der
 * angeforderten Größe (first). Die Seitengrößen stehen im Cursor und halbieren sich bei MAX_COST_EXCEEDED, bei
 * Drosselung wartet der Transport (queryWithCost in shopify-api.ts).
 *
 * Datenschutz: aus Bestellungen werden keine Namen, Adressen oder E-Mails gelesen, nur die Kundenkennung
 * (customer.id) und die Anzahl Bestellungen des Kunden für das Neukunden-Kennzeichen.
 */
import { prisma } from "@/lib/prisma";
import { getShopifyCredentials } from "@/lib/shopify-credentials";
import { createShopifyClient, ShopifyGraphqlError, type ShopifyQueryCost } from "@/lib/shopify-api";
import { utmAusAttributen } from "@/lib/bestell-utm";
import type { Prisma } from "@prisma/client";

export type ShopifyImportScope = "initial" | "daily" | "manual";

/** Transport einer GraphQL-Abfrage; im Betrieb queryWithCost des Shopify-Clients, in Tests ein Stub. */
export type ShopifyQueryFn = <T>(
  query: string,
  variables?: Record<string, unknown>,
) => Promise<{ data: T; cost: ShopifyQueryCost | null; accessDenied: string[] }>;

export interface ShopifyImportOptions {
  scope: ShopifyImportScope;
  /** Zeitraum der Bestellungen in Tagen (Standard 60, ohne read_all_orders gibt Shopify nicht mehr her) */
  orderDays?: number;
  /** Zeitbudget je Aufruf in Millisekunden (Standard 240000) */
  budgetMs?: number;
  /** Offenen Lauf (partial, abgestürzt) fortsetzen statt neu anzufangen; Standard: ja beim Tageslauf, sonst nein */
  resume?: boolean;
  /** Nur für Tests: eigener Transport statt der Admin API */
  query?: ShopifyQueryFn;
  /** Sprache notfalls aus dem Storefront-HTML lesen (Standard ja, in Tests aus) */
  fetchStorefront?: boolean;
}

export interface ShopifyImportResult {
  runId: string;
  status: "done" | "partial" | "error" | "running";
  products: number;
  collections: number;
  orders: number;
  /** Hinweise, z. B. übersprungene Teile wegen fehlender Rechte */
  notes: string[];
  missingScopes: string[];
  error: string | null;
}

type Phase = "shop" | "products" | "variants" | "collections" | "orders" | "metrics" | "done";

interface PageSizes {
  products: number;
  variants: number;
  collections: number;
  collectionProducts: number;
  orders: number;
  lineItems: number;
}

/** Stand eines Laufs, liegt als JSON in ShopifyImportRun.cursor. */
interface ImportCursor {
  phase: Phase;
  /** GraphQL-Cursor innerhalb der Phase */
  after: string | null;
  /** innerhalb der Kollektions-Phase: Kollektion, deren Produktliste gerade weiter paginiert wird */
  collectionAfter: { shopifyId: string; after: string } | null;
  orderDays: number;
  /** Beginn des Bestellfensters (ISO), beim Anlegen des Laufs festgelegt */
  since: string;
  /** Tageslauf: Bestellungen mit updated_at ab hier (ISO), sonst null */
  updatedSince: string | null;
  pageSizes: PageSizes;
  counts: { products: number; variants: number; variantsWithCost: number; collections: number; orders: number; lines: number };
  linesTruncated: number;
  scopes: string[];
  missingScopes: string[];
  notes: string[];
  attempts: number;
  /** letzter Schreibzeitpunkt (ISO), unterscheidet abgestürzte von laufenden Läufen */
  touchedAt: string;
}

const BUDGET_DEFAULT_MS = 240_000;
const ORDER_DAYS_DEFAULT = 60;
const DAILY_ORDER_DAYS = 3;
/** Nach dieser Zeit ohne Fortschritt gilt ein „running“-Lauf als abgestürzt und wird fortgesetzt oder ersetzt */
const STALE_RUN_MS = 6 * 60 * 1000;
const MAX_RESUME_ATTEMPTS = 3;
const DESCRIPTION_MAX = 4000;
const PAGE_TEXT_MAX = 6000;
const POLICY_TEXT_MAX = 8000;
const PAGE_SIZES_DEFAULT: PageSizes = { products: 50, variants: 100, collections: 10, collectionProducts: 250, orders: 50, lineItems: 100 };
const PAGE_SIZE_MIN: PageSizes = { products: 5, variants: 10, collections: 1, collectionProducts: 50, orders: 1, lineItems: 25 };

/** Rechte, die der Import nutzt, und was ohne sie fehlt */
const SCOPE_HINWEIS: Record<string, string> = {
  read_products: "Produkte, Varianten und Kollektionen",
  read_inventory: "Einkaufspreis je Variante (Kosten pro Artikel)",
  read_content: "Seiten (Über uns, FAQ)",
  read_legal_policies: "Richtlinien (Widerruf, Datenschutz, AGB)",
  read_orders: "Bestellungen",
  read_customers: "Kundenkennung und Neukunden-Kennzeichen",
};

class BudgetExhausted extends Error {
  constructor() {
    super("Zeitbudget aufgebraucht");
    this.name = "BudgetExhausted";
  }
}

// ── Hilfen ──────────────────────────────────────────────────────────────────────────────────────────────

function n(x: string | number | null | undefined): number {
  const v = typeof x === "number" ? x : parseFloat(String(x ?? 0));
  return Number.isFinite(v) ? v : 0;
}

function nOrNull(x: string | number | null | undefined): number | null {
  if (x === null || x === undefined || x === "") return null;
  const v = typeof x === "number" ? x : parseFloat(String(x));
  return Number.isFinite(v) ? v : null;
}

/** Numerischer Teil einer gid, z. B. gid://shopify/Product/8123 → "8123" */
export function gidNumber(gid: string | null | undefined): string | null {
  if (!gid) return null;
  const m = String(gid).match(/\/(\d+)(?:\?.*)?$/);
  return m ? m[1] : String(gid);
}

function datum(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", shy: "", euro: "€", ndash: "-", mdash: "-", hellip: "…", copy: "©", reg: "®", trade: "™" };

/** HTML zu lesbarem Text: Skripte und Styles raus, Blockenden als Zeilenumbruch, Entities auflösen, Whitespace glätten. */
export function htmlToText(html: string | null | undefined, max = DESCRIPTION_MAX): string | null {
  if (!html) return null;
  let t = String(html)
    .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6]|tr|section|article|blockquote|ul|ol|table|pre)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "• ")
    // Inline-Tags ohne Leerzeichen entfernen, sonst steht „Handarbeit ." mit Lücke vor dem Punkt
    .replace(/<\/?(?:b|i|u|em|strong|span|a|small|sup|sub|mark|abbr|code|s|del|ins|font)(?:\s[^>]*)?>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#(\d+);/g, (_, c: string) => String.fromCodePoint(Number(c)))
    .replace(/&#x([0-9a-f]+);/gi, (_, c: string) => String.fromCodePoint(parseInt(c, 16)))
    .replace(/&([a-z]+);/gi, (m, e: string) => (e.toLowerCase() in ENTITIES ? ENTITIES[e.toLowerCase()] : m));
  t = t
    .split("\n")
    .map((z) => z.replace(/[ \t ]+/g, " ").trim())
    .filter((z, i, arr) => z !== "" || (i > 0 && arr[i - 1] !== ""))
    .join("\n")
    .trim();
  if (!t) return null;
  return t.length > max ? t.slice(0, max - 1).trimEnd() + "…" : t;
}

function istAboutSeite(handle: string, title: string): boolean {
  const s = `${handle} ${title}`.toLowerCase();
  return /about|ueber-uns|über uns|uber-uns|ueber uns|unsere-geschichte|our-story|wer-wir-sind|story/.test(s);
}

/** Notiz-Attribute der Bestellung: nur Tracking-Schlüssel, keine Freitexte (Geschenknachrichten o. ä.). */
function trackingAttribute(attrs: Array<{ key: string; value: string | null }> | null | undefined): Array<{ key: string; value: string }> | null {
  if (!Array.isArray(attrs)) return null;
  const out: Array<{ key: string; value: string }> = [];
  for (const a of attrs) {
    if (!a || typeof a.key !== "string" || typeof a.value !== "string" || !a.value) continue;
    if (!/utm|fbclid|gclid|ttclid|landing|referr|source|campaign|adset|_ad|ad_id|click|channel|attribution/i.test(a.key)) continue;
    out.push({ key: a.key.slice(0, 80), value: a.value.slice(0, 200) });
    if (out.length >= 30) break;
  }
  return out.length ? out : null;
}

function istMaxCost(err: unknown): boolean {
  if (err instanceof ShopifyGraphqlError && err.code === "MAX_COST_EXCEEDED") return true;
  const msg = err instanceof Error ? err.message : String(err);
  return /exceeds the single query max cost|max cost limit|MAX_COST_EXCEEDED/i.test(msg);
}

function istUngueltigerCursor(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /cursor/i.test(msg) && /invalid|ungültig|not found|expired/i.test(msg);
}

function jsonIn(v: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(v ?? null)) as Prisma.InputJsonValue;
}

function chunks<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

// ── GraphQL-Typen (nur die gelesenen Felder) ──────────────────────────────────────────────────────────────

interface Money {
  amount: string;
}
interface MoneyBag {
  shopMoney: Money;
}
interface PageInfo {
  hasNextPage: boolean;
  endCursor: string | null;
}
interface ShopNode {
  name: string;
  myshopifyDomain: string;
  primaryDomain: { host: string | null } | null;
  currencyCode: string | null;
  ianaTimezone: string | null;
  billingAddress: { countryCodeV2: string | null } | null;
  email: string | null;
}
interface ProductNode {
  id: string;
  handle: string;
  title: string;
  descriptionHtml: string | null;
  productType: string | null;
  vendor: string | null;
  tags: string[];
  status: string | null;
  onlineStoreUrl: string | null;
  createdAt: string;
  updatedAt: string;
  featuredImage: { url: string; altText: string | null } | null;
  media: { nodes: Array<{ image?: { url: string; altText: string | null } | null }> } | null;
  priceRangeV2: { minVariantPrice: Money; maxVariantPrice: Money } | null;
}
interface VariantNode {
  id: string;
  title: string;
  sku: string | null;
  barcode: string | null;
  price: string;
  compareAtPrice: string | null;
  inventoryQuantity: number | null;
  image: { url: string } | null;
  selectedOptions: Array<{ name: string; value: string }>;
  product: { id: string };
  inventoryItem?: { unitCost: Money | null } | null;
}
interface PagesResult {
  pages: { pageInfo: PageInfo; nodes: Array<{ handle: string; title: string; body: string; isPublished: boolean }> };
}
interface CollectionNode {
  id: string;
  handle: string;
  title: string;
  descriptionHtml: string | null;
  image: { url: string } | null;
  productsCount: { count: number } | null;
  products: { pageInfo: PageInfo; nodes: Array<{ id: string }> };
}
interface Visit {
  landingPage: string | null;
  referrerUrl: string | null;
  source: string | null;
  utmParameters: { source: string | null; medium: string | null; campaign: string | null; content: string | null; term: string | null } | null;
}
interface LineItemNode {
  id: string;
  title: string;
  variantTitle: string | null;
  sku: string | null;
  quantity: number;
  originalUnitPriceSet: MoneyBag;
  totalDiscountSet: MoneyBag;
  product?: { id: string } | null;
  variant?: { id: string; inventoryItem?: { unitCost: Money | null } | null } | null;
}
interface OrderNode {
  id: string;
  name: string;
  createdAt: string;
  processedAt: string | null;
  cancelledAt: string | null;
  test: boolean;
  currencyCode: string | null;
  subtotalPriceSet: MoneyBag | null;
  totalDiscountsSet: MoneyBag | null;
  totalShippingPriceSet: MoneyBag | null;
  totalTaxSet: MoneyBag | null;
  totalPriceSet: MoneyBag | null;
  totalRefundedSet: MoneyBag | null;
  refunds: Array<{ createdAt: string }> | null;
  displayFinancialStatus: string | null;
  displayFulfillmentStatus: string | null;
  customer: { id: string; numberOfOrders: string | number | null } | null;
  customerJourneySummary: { firstVisit: Visit | null; lastVisit: Visit | null } | null;
  sourceName: string | null;
  customAttributes: Array<{ key: string; value: string | null }> | null;
  lineItems: { pageInfo: PageInfo; nodes: LineItemNode[] };
}

// ── Abfragen ─────────────────────────────────────────────────────────────────────────────────────────────

const SCOPES_QUERY = `{ currentAppInstallation { accessScopes { handle } } }`;

const SHOP_QUERY = `{ shop { name myshopifyDomain primaryDomain { host } currencyCode ianaTimezone billingAddress { countryCodeV2 } email } }`;

const LOCALES_QUERY = `{ shopLocales { locale primary published } }`;

const POLICIES_QUERY = `{ shop { shopPolicies { type title body } } }`;

const PAGES_QUERY = `query Pages($first: Int!, $after: String) {
  pages(first: $first, after: $after) { pageInfo { hasNextPage endCursor } nodes { id handle title body isPublished } }
}`;

const PRODUCTS_QUERY = `query Products($first: Int!, $after: String) {
  products(first: $first, after: $after) {
    pageInfo { hasNextPage endCursor }
    nodes {
      id handle title descriptionHtml productType vendor tags status onlineStoreUrl createdAt updatedAt
      featuredImage { url altText }
      media(first: 12) { nodes { ... on MediaImage { image { url altText } } } }
      priceRangeV2 { minVariantPrice { amount } maxVariantPrice { amount } }
    }
  }
}`;

const variantsQuery = (mitEk: boolean) => `query Variants($first: Int!, $after: String) {
  productVariants(first: $first, after: $after) {
    pageInfo { hasNextPage endCursor }
    nodes {
      id title sku barcode price compareAtPrice inventoryQuantity image { url } selectedOptions { name value } product { id }
      ${mitEk ? "inventoryItem { unitCost { amount } }" : ""}
    }
  }
}`;

const COLLECTIONS_QUERY = `query Collections($first: Int!, $after: String, $pFirst: Int!) {
  collections(first: $first, after: $after) {
    pageInfo { hasNextPage endCursor }
    nodes {
      id handle title descriptionHtml image { url } productsCount { count }
      products(first: $pFirst) { pageInfo { hasNextPage endCursor } nodes { id } }
    }
  }
}`;

const COLLECTION_PRODUCTS_QUERY = `query CollectionProducts($id: ID!, $first: Int!, $after: String) {
  collection(id: $id) { products(first: $first, after: $after) { pageInfo { hasNextPage endCursor } nodes { id } } }
}`;

const ordersQuery = (mitProdukten: boolean, mitEk: boolean) => `query Orders($first: Int!, $after: String, $q: String!, $lines: Int!) {
  orders(first: $first, after: $after, query: $q, sortKey: CREATED_AT) {
    pageInfo { hasNextPage endCursor }
    nodes {
      id name createdAt processedAt cancelledAt test currencyCode
      subtotalPriceSet { shopMoney { amount } } totalDiscountsSet { shopMoney { amount } } totalShippingPriceSet { shopMoney { amount } }
      totalTaxSet { shopMoney { amount } } totalPriceSet { shopMoney { amount } } totalRefundedSet { shopMoney { amount } }
      refunds { createdAt }
      displayFinancialStatus displayFulfillmentStatus
      customer { id numberOfOrders }
      customerJourneySummary {
        firstVisit { landingPage referrerUrl source utmParameters { source medium campaign content term } }
        lastVisit { landingPage referrerUrl source utmParameters { source medium campaign content term } }
      }
      sourceName customAttributes { key value }
      lineItems(first: $lines) {
        pageInfo { hasNextPage }
        nodes {
          id title variantTitle sku quantity originalUnitPriceSet { shopMoney { amount } } totalDiscountSet { shopMoney { amount } }
          ${mitProdukten ? `product { id } variant { id ${mitEk ? "inventoryItem { unitCost { amount } }" : ""} }` : ""}
        }
      }
    }
  }
}`;

// ── Lauf ─────────────────────────────────────────────────────────────────────────────────────────────────

interface RunCtx {
  clientId: string;
  runId: string;
  scope: ShopifyImportScope;
  cursor: ImportCursor;
  query: ShopifyQueryFn;
  deadline: number;
  fetchStorefront: boolean;
  /** Produkt-ID im Shop → Zeilen-ID in ShopProduct, wird je Lauf gefüllt */
  productIds: Map<string, string> | null;
}

function hat(ctx: RunCtx, scope: string): boolean {
  return ctx.cursor.scopes.includes(scope);
}

function note(ctx: RunCtx, text: string) {
  if (!ctx.cursor.notes.includes(text)) ctx.cursor.notes.push(text);
}

async function sichern(ctx: RunCtx, status: "running" | "partial" | "done" | "error" = "running", error: string | null = null) {
  ctx.cursor.touchedAt = new Date().toISOString();
  await prisma.shopifyImportRun.update({
    where: { id: ctx.runId },
    data: {
      status,
      products: ctx.cursor.counts.products,
      collections: ctx.cursor.counts.collections,
      orders: ctx.cursor.counts.orders,
      cursor: jsonIn(ctx.cursor),
      error,
      finishedAt: status === "running" ? null : new Date(),
    },
  });
}

function budgetPruefen(ctx: RunCtx) {
  if (Date.now() > ctx.deadline) throw new BudgetExhausted();
}

/**
 * Seite laden; bei MAX_COST_EXCEEDED die Seitengröße halbieren (bis zum Minimum) und erneut versuchen.
 * `nested` ist die Seitengröße der verschachtelten Verbindung (Positionen, Kollektionsprodukte), die erst
 * schrumpft, wenn die äußere am Minimum ist.
 */
async function seiteLaden<T>(
  ctx: RunCtx,
  key: keyof PageSizes,
  nested: keyof PageSizes | null,
  run: (sizes: PageSizes) => Promise<T>,
): Promise<T> {
  for (;;) {
    try {
      return await run(ctx.cursor.pageSizes);
    } catch (err) {
      if (!istMaxCost(err)) throw err;
      const sizes = ctx.cursor.pageSizes;
      if (sizes[key] > PAGE_SIZE_MIN[key]) {
        sizes[key] = Math.max(PAGE_SIZE_MIN[key], Math.floor(sizes[key] / 2));
      } else if (nested && sizes[nested] > PAGE_SIZE_MIN[nested]) {
        sizes[nested] = Math.max(PAGE_SIZE_MIN[nested], Math.floor(sizes[nested] / 2));
      } else {
        throw err;
      }
      note(ctx, `Seitengröße ${key} auf ${sizes[key]}${nested ? `, ${nested} auf ${sizes[nested]}` : ""} gesenkt (Kostenlimit der Admin API)`);
    }
  }
}

async function phaseShop(ctx: RunCtx) {
  const { data: sc } = await ctx.query<{ currentAppInstallation: { accessScopes: Array<{ handle: string }> } }>(SCOPES_QUERY);
  ctx.cursor.scopes = sc.currentAppInstallation.accessScopes.map((s) => s.handle);
  ctx.cursor.missingScopes = Object.keys(SCOPE_HINWEIS).filter((s) => !ctx.cursor.scopes.includes(s));
  for (const s of ctx.cursor.missingScopes) note(ctx, `Recht ${s} fehlt: ${SCOPE_HINWEIS[s]} werden übersprungen`);

  const { data: sd, accessDenied } = await ctx.query<{ shop: ShopNode }>(SHOP_QUERY);
  if (accessDenied.length) note(ctx, `Shop-Info teilweise gesperrt: ${accessDenied.join("; ").slice(0, 200)}`);
  const shop = sd.shop;
  const primaryDomain = shop.primaryDomain?.host ?? null;

  let locale: string | null = null;
  try {
    const { data } = await ctx.query<{ shopLocales: Array<{ locale: string; primary: boolean; published: boolean }> }>(LOCALES_QUERY);
    const list = data.shopLocales ?? [];
    locale = list.find((l) => l.primary)?.locale ?? list[0]?.locale ?? null;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (ctx.fetchStorefront && primaryDomain) locale = await localeVomStorefront(primaryDomain);
    note(ctx, locale ? `Sprache aus dem Storefront gelesen (shopLocales: ${msg.slice(0, 80)})` : `Sprache nicht lesbar (shopLocales: ${msg.slice(0, 120)})`);
  }

  let policies: Array<{ type: string; title: string; body: string | null }> | null = null;
  if (hat(ctx, "read_legal_policies")) {
    try {
      const { data } = await ctx.query<{ shop: { shopPolicies: Array<{ type: string; title: string; body: string }> } }>(POLICIES_QUERY);
      policies = (data.shop.shopPolicies ?? []).map((p) => ({ type: p.type, title: p.title, body: htmlToText(p.body, POLICY_TEXT_MAX) }));
    } catch (err) {
      note(ctx, `Richtlinien nicht lesbar: ${(err instanceof Error ? err.message : String(err)).slice(0, 120)}`);
    }
  }

  let pages: Array<{ handle: string; title: string; bodyText: string | null }> | null = null;
  let aboutText: string | null = null;
  if (hat(ctx, "read_content")) {
    try {
      pages = [];
      let after: string | null = null;
      for (let i = 0; i < 4; i++) {
        const antwort: { data: PagesResult } = await ctx.query<PagesResult>(PAGES_QUERY, { first: 50, after });
        const data = antwort.data;
        for (const p of data.pages.nodes) {
          if (!p.isPublished) continue;
          const bodyText = htmlToText(p.body, PAGE_TEXT_MAX);
          pages.push({ handle: p.handle, title: p.title, bodyText });
          if (!aboutText && bodyText && istAboutSeite(p.handle, p.title)) aboutText = bodyText;
        }
        if (!data.pages.pageInfo.hasNextPage) break;
        after = data.pages.pageInfo.endCursor;
      }
    } catch (err) {
      note(ctx, `Seiten nicht lesbar: ${(err instanceof Error ? err.message : String(err)).slice(0, 120)}`);
    }
  }

  const profil = {
    shopName: shop.name,
    myshopifyDomain: shop.myshopifyDomain,
    primaryDomain,
    currency: shop.currencyCode,
    timezone: shop.ianaTimezone,
    locale,
    countryCode: shop.billingAddress?.countryCodeV2 ?? null,
    email: shop.email,
    aboutText,
    policies: policies ? jsonIn(policies) : undefined,
    pages: pages ? jsonIn(pages) : undefined,
    lastSyncedAt: new Date(),
  };
  await prisma.shopProfile.upsert({
    where: { clientId: ctx.clientId },
    create: { clientId: ctx.clientId, ...profil },
    update: profil,
  });
  await prisma.shopifyConnection.update({
    where: { clientId: ctx.clientId },
    data: { shopName: shop.name, currency: shop.currencyCode, timezone: shop.ianaTimezone, primaryDomain, scopes: jsonIn(ctx.cursor.scopes) },
  });
}

/** Sprache aus dem Storefront: <html lang="de">. Ohne read_locales gibt die Admin API keine Sprache her. */
async function localeVomStorefront(host: string): Promise<string | null> {
  try {
    const res = await fetch(`https://${host}/`, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; Zovany/1.0)", Accept: "text/html" },
      signal: AbortSignal.timeout(8000),
      redirect: "follow",
    });
    if (!res.ok) return null;
    const html = (await res.text()).slice(0, 20000);
    const m = html.match(/<html[^>]*\slang=["']?([a-zA-Z]{2,3}(?:-[a-zA-Z]{2,4})?)/);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

async function ladeProduktIds(ctx: RunCtx): Promise<Map<string, string>> {
  if (ctx.productIds) return ctx.productIds;
  const rows = await prisma.shopProduct.findMany({ where: { clientId: ctx.clientId }, select: { id: true, shopifyId: true } });
  ctx.productIds = new Map(rows.map((r) => [r.shopifyId, r.id]));
  return ctx.productIds;
}

async function phaseProducts(ctx: RunCtx) {
  const ids = await ladeProduktIds(ctx);
  for (;;) {
    budgetPruefen(ctx);
    const page = await seiteLaden(ctx, "products", null, async (sizes) => {
      const { data } = await ctx.query<{ products: { pageInfo: PageInfo; nodes: ProductNode[] } }>(PRODUCTS_QUERY, { first: sizes.products, after: ctx.cursor.after });
      return data.products;
    });
    for (const p of page.nodes) {
      const shopifyId = gidNumber(p.id)!;
      const bilder = (p.media?.nodes ?? []).map((m) => m.image).filter((i): i is { url: string; altText: string | null } => !!i?.url).map((i) => ({ url: i.url, alt: i.altText }));
      const data = {
        handle: p.handle,
        title: p.title,
        descriptionText: htmlToText(p.descriptionHtml, DESCRIPTION_MAX),
        productType: p.productType || null,
        vendor: p.vendor || null,
        tags: jsonIn(p.tags ?? []),
        status: p.status,
        imageUrl: p.featuredImage?.url ?? bilder[0]?.url ?? null,
        images: jsonIn(bilder),
        priceMin: nOrNull(p.priceRangeV2?.minVariantPrice?.amount),
        priceMax: nOrNull(p.priceRangeV2?.maxVariantPrice?.amount),
        onlineStoreUrl: p.onlineStoreUrl,
        createdAtShop: datum(p.createdAt),
        updatedAtShop: datum(p.updatedAt),
        lastSyncedAt: new Date(),
      };
      const row = await prisma.shopProduct.upsert({
        where: { clientId_shopifyId: { clientId: ctx.clientId, shopifyId } },
        create: { clientId: ctx.clientId, shopifyId, ...data },
        update: data,
        select: { id: true },
      });
      ids.set(shopifyId, row.id);
      ctx.cursor.counts.products++;
    }
    if (!page.pageInfo.hasNextPage) break;
    ctx.cursor.after = page.pageInfo.endCursor;
    await sichern(ctx);
  }
}

async function phaseVariants(ctx: RunCtx) {
  const ids = await ladeProduktIds(ctx);
  const mitEk = hat(ctx, "read_inventory");
  for (;;) {
    budgetPruefen(ctx);
    const page = await seiteLaden(ctx, "variants", null, async (sizes) => {
      const { data, accessDenied } = await ctx.query<{ productVariants: { pageInfo: PageInfo; nodes: VariantNode[] } }>(variantsQuery(mitEk), { first: sizes.variants, after: ctx.cursor.after });
      if (accessDenied.length) note(ctx, `Varianten teilweise gesperrt: ${accessDenied[0].slice(0, 160)}`);
      return data.productVariants;
    });
    for (const v of page.nodes) {
      const productId = ids.get(gidNumber(v.product?.id) ?? "");
      if (!productId) continue;
      const shopifyId = gidNumber(v.id)!;
      const unitCost = nOrNull(v.inventoryItem?.unitCost?.amount);
      const data = {
        productId,
        title: v.title,
        sku: v.sku || null,
        barcode: v.barcode || null,
        price: n(v.price),
        compareAtPrice: nOrNull(v.compareAtPrice),
        unitCost,
        inventoryQuantity: typeof v.inventoryQuantity === "number" ? v.inventoryQuantity : null,
        imageUrl: v.image?.url ?? null,
        selectedOptions: jsonIn(v.selectedOptions ?? []),
        lastSyncedAt: new Date(),
      };
      await prisma.shopVariant.upsert({
        where: { clientId_shopifyId: { clientId: ctx.clientId, shopifyId } },
        create: { clientId: ctx.clientId, shopifyId, ...data },
        update: data,
        select: { id: true },
      });
      ctx.cursor.counts.variants++;
      if (unitCost !== null) ctx.cursor.counts.variantsWithCost++;
    }
    if (!page.pageInfo.hasNextPage) break;
    ctx.cursor.after = page.pageInfo.endCursor;
    await sichern(ctx);
  }
}

/** Produktliste einer Kollektion zu Ende paginieren (ab `after`), höchstens 40 Seiten. */
async function kollektionsProdukte(ctx: RunCtx, collectionGid: string, start: string[], after: string | null): Promise<string[]> {
  const out = [...start];
  let cursor = after;
  for (let i = 0; i < 40 && cursor; i++) {
    budgetPruefen(ctx);
    const page = await seiteLaden(ctx, "collectionProducts", null, async (sizes) => {
      const { data } = await ctx.query<{ collection: { products: { pageInfo: PageInfo; nodes: Array<{ id: string }> } } | null }>(COLLECTION_PRODUCTS_QUERY, {
        id: collectionGid,
        first: sizes.collectionProducts,
        after: cursor,
      });
      return data.collection?.products ?? { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [] };
    });
    for (const p of page.nodes) out.push(gidNumber(p.id)!);
    cursor = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
  }
  return out;
}

async function kollektionSpeichern(ctx: RunCtx, c: Omit<CollectionNode, "products">, productShopifyIds: string[]) {
  const shopifyId = gidNumber(c.id)!;
  const data = {
    handle: c.handle,
    title: c.title,
    descriptionText: htmlToText(c.descriptionHtml, DESCRIPTION_MAX),
    imageUrl: c.image?.url ?? null,
    productCount: c.productsCount?.count ?? productShopifyIds.length,
    productShopifyIds: jsonIn(productShopifyIds),
    lastSyncedAt: new Date(),
  };
  await prisma.shopCollection.upsert({
    where: { clientId_shopifyId: { clientId: ctx.clientId, shopifyId } },
    create: { clientId: ctx.clientId, shopifyId, ...data },
    update: data,
    select: { id: true },
  });
  ctx.cursor.counts.collections++;
}

async function phaseCollections(ctx: RunCtx) {
  // Fortsetzung mitten in einer großen Kollektion: erst deren Produktliste zu Ende holen
  if (ctx.cursor.collectionAfter) {
    const { shopifyId, after } = ctx.cursor.collectionAfter;
    const vorhanden = await prisma.shopCollection.findUnique({ where: { clientId_shopifyId: { clientId: ctx.clientId, shopifyId } } });
    if (vorhanden) {
      const start = (vorhanden.productShopifyIds as string[] | null) ?? [];
      const alle = await kollektionsProdukte(ctx, `gid://shopify/Collection/${shopifyId}`, start, after);
      await prisma.shopCollection.update({ where: { id: vorhanden.id }, data: { productShopifyIds: jsonIn(alle), lastSyncedAt: new Date() } });
    }
    ctx.cursor.collectionAfter = null;
    await sichern(ctx);
  }
  for (;;) {
    budgetPruefen(ctx);
    const page = await seiteLaden(ctx, "collections", "collectionProducts", async (sizes) => {
      const { data } = await ctx.query<{ collections: { pageInfo: PageInfo; nodes: CollectionNode[] } }>(COLLECTIONS_QUERY, {
        first: sizes.collections,
        after: ctx.cursor.after,
        pFirst: sizes.collectionProducts,
      });
      return data.collections;
    });
    for (const c of page.nodes) {
      const { products, ...rest } = c;
      const ids = products.nodes.map((p) => gidNumber(p.id)!);
      if (products.pageInfo.hasNextPage && products.pageInfo.endCursor) {
        // erst den Teil sichern, dann weiter paginieren: bricht das Budget dazwischen ab, geht es an dieser Kollektion weiter
        await kollektionSpeichern(ctx, rest, ids);
        ctx.cursor.counts.collections--;
        ctx.cursor.collectionAfter = { shopifyId: gidNumber(c.id)!, after: products.pageInfo.endCursor };
        await sichern(ctx);
        const alle = await kollektionsProdukte(ctx, c.id, ids, products.pageInfo.endCursor);
        await kollektionSpeichern(ctx, rest, alle);
        ctx.cursor.collectionAfter = null;
      } else {
        await kollektionSpeichern(ctx, rest, ids);
      }
    }
    if (!page.pageInfo.hasNextPage) break;
    ctx.cursor.after = page.pageInfo.endCursor;
    await sichern(ctx);
  }
}

function besuchUtm(v: Visit | null | undefined) {
  const u = v?.utmParameters;
  return u ? { source: u.source, medium: u.medium, campaign: u.campaign, content: u.content, term: u.term } : null;
}

async function bestellungSpeichern(ctx: RunCtx, o: OrderNode, variantProdukt: Map<string, { productShopifyId: string; unitCost: number | null }>) {
  const shopifyId = gidNumber(o.id)!;
  const lines = o.lineItems?.nodes ?? [];
  if (o.lineItems?.pageInfo?.hasNextPage) ctx.cursor.linesTruncated++;
  const letzter = o.customerJourneySummary?.lastVisit ?? null;
  const erster = o.customerJourneySummary?.firstVisit ?? null;
  const besuch = letzter ?? erster;
  const utmJourney = besuchUtm(letzter) ?? besuchUtm(erster);
  const utmAttr = utmAusAttributen(o.customAttributes);
  const utm = utmJourney ?? (utmAttr ? { source: utmAttr.source, medium: utmAttr.medium, campaign: utmAttr.campaign, content: utmAttr.content, term: utmAttr.term } : null);
  const kundeBestellungen = o.customer?.numberOfOrders != null ? Math.round(n(o.customer.numberOfOrders)) : null;
  const refundDates = (o.refunds ?? []).map((r) => r.createdAt).filter(Boolean).sort();
  const refunded = n(o.totalRefundedSet?.shopMoney?.amount);
  const itemCount = lines.reduce((a, l) => a + (l.quantity || 0), 0);

  const raw = {
    processedAt: o.processedAt,
    test: o.test,
    refunds: refundDates,
    journey: o.customerJourneySummary
      ? {
          first: erster ? { landingPage: erster.landingPage, referrerUrl: erster.referrerUrl, source: erster.source, utm: besuchUtm(erster) } : null,
          last: letzter ? { landingPage: letzter.landingPage, referrerUrl: letzter.referrerUrl, source: letzter.source, utm: besuchUtm(letzter) } : null,
        }
      : null,
    utmAttribute: utmAttr,
    lineCount: lines.length,
    linesTruncated: !!o.lineItems?.pageInfo?.hasNextPage,
  };

  const data = {
    name: o.name,
    createdAtShop: datum(o.createdAt) ?? new Date(),
    processedAtShop: datum(o.processedAt),
    cancelledAtShop: datum(o.cancelledAt),
    currency: o.currencyCode,
    subtotal: n(o.subtotalPriceSet?.shopMoney?.amount),
    discounts: n(o.totalDiscountsSet?.shopMoney?.amount),
    shipping: n(o.totalShippingPriceSet?.shopMoney?.amount),
    tax: n(o.totalTaxSet?.shopMoney?.amount),
    total: n(o.totalPriceSet?.shopMoney?.amount),
    refunded,
    refundedAtShop: refundDates.length ? datum(refundDates[refundDates.length - 1]) : null,
    financialStatus: o.displayFinancialStatus,
    fulfillmentStatus: o.displayFulfillmentStatus,
    customerId: gidNumber(o.customer?.id),
    customerOrdersCount: kundeBestellungen,
    isNewCustomer: kundeBestellungen === null ? null : kundeBestellungen <= 1,
    itemCount,
    landingPage: besuch?.landingPage?.slice(0, 1000) ?? null,
    referrer: besuch?.referrerUrl?.slice(0, 1000) ?? null,
    sourceName: o.sourceName,
    utmSource: utm?.source?.slice(0, 200) ?? null,
    utmMedium: utm?.medium?.slice(0, 200) ?? null,
    utmCampaign: utm?.campaign?.slice(0, 200) ?? null,
    utmContent: utm?.content?.slice(0, 200) ?? null,
    utmTerm: utm?.term?.slice(0, 200) ?? null,
    noteAttributes: jsonIn(trackingAttribute(o.customAttributes)),
    raw: jsonIn(raw),
    lastSyncedAt: new Date(),
  };

  const order = await prisma.shopOrder.upsert({
    where: { clientId_shopifyId: { clientId: ctx.clientId, shopifyId } },
    create: { clientId: ctx.clientId, shopifyId, ...data },
    update: data,
    select: { id: true },
  });

  const lineRows = lines.map((l) => {
    const variantShopifyId = gidNumber(l.variant?.id);
    const bekannt = variantShopifyId ? variantProdukt.get(variantShopifyId) : undefined;
    const ek = nOrNull(l.variant?.inventoryItem?.unitCost?.amount);
    return {
      clientId: ctx.clientId,
      orderId: order.id,
      shopifyId: gidNumber(l.id),
      productShopifyId: gidNumber(l.product?.id) ?? bekannt?.productShopifyId ?? null,
      variantShopifyId,
      title: l.title,
      variantTitle: l.variantTitle,
      sku: l.sku,
      quantity: l.quantity || 0,
      price: n(l.originalUnitPriceSet?.shopMoney?.amount),
      discount: n(l.totalDiscountSet?.shopMoney?.amount),
      unitCost: ek ?? bekannt?.unitCost ?? null,
    };
  });
  await prisma.$transaction([
    prisma.shopOrderLine.deleteMany({ where: { orderId: order.id } }),
    ...(lineRows.length ? [prisma.shopOrderLine.createMany({ data: lineRows })] : []),
  ]);
  ctx.cursor.counts.orders++;
  ctx.cursor.counts.lines += lineRows.length;
}

async function phaseOrders(ctx: RunCtx) {
  const mitProdukten = hat(ctx, "read_products");
  const mitEk = mitProdukten && hat(ctx, "read_inventory");
  const q = ctx.cursor.updatedSince ? `updated_at:>='${ctx.cursor.updatedSince}'` : `created_at:>='${ctx.cursor.since}'`;
  const variantRows = await prisma.shopVariant.findMany({
    where: { clientId: ctx.clientId },
    select: { shopifyId: true, unitCost: true, product: { select: { shopifyId: true } } },
  });
  const variantProdukt = new Map(variantRows.map((v) => [v.shopifyId, { productShopifyId: v.product.shopifyId, unitCost: v.unitCost }]));
  let zugriffGemeldet = false;
  for (;;) {
    budgetPruefen(ctx);
    const page = await seiteLaden(ctx, "orders", "lineItems", async (sizes) => {
      const { data, accessDenied } = await ctx.query<{ orders: { pageInfo: PageInfo; nodes: OrderNode[] } }>(ordersQuery(mitProdukten, mitEk), {
        first: sizes.orders,
        after: ctx.cursor.after,
        q,
        lines: sizes.lineItems,
      });
      if (accessDenied.length && !zugriffGemeldet) {
        zugriffGemeldet = true;
        note(ctx, `Bestellfelder gesperrt (geschützte Kundendaten?): ${accessDenied[0].slice(0, 160)}`);
      }
      return data.orders;
    });
    for (const o of page.nodes) {
      if (o.test) continue;
      await bestellungSpeichern(ctx, o, variantProdukt);
    }
    if (!page.pageInfo.hasNextPage) break;
    ctx.cursor.after = page.pageInfo.endCursor;
    await sichern(ctx);
  }
  if (ctx.cursor.linesTruncated > 0) note(ctx, `${ctx.cursor.linesTruncated} Bestellungen haben mehr als ${ctx.cursor.pageSizes.lineItems} Positionen, nur die ersten wurden übernommen`);
}

/** Kennzahlen aus den gespeicherten Zeilen rechnen: je Produkt Verkäufe im Fenster, je Shop Summen, Kollektionen und EK am Produkt. */
async function phaseMetrics(ctx: RunCtx) {
  const clientId = ctx.clientId;
  const since = new Date(Date.now() - ctx.cursor.orderDays * 86400_000);

  const verkauf = await prisma.$queryRaw<Array<{ pid: string; units: number; revenue: number; orders: number }>>`
    SELECT l."productShopifyId" AS pid, SUM(l.quantity)::int AS units, SUM(l.price * l.quantity - l.discount)::float AS revenue, COUNT(DISTINCT l."orderId")::int AS orders
    FROM "ShopOrderLine" l JOIN "ShopOrder" o ON o.id = l."orderId"
    WHERE l."clientId" = ${clientId} AND o."createdAtShop" >= ${since} AND o."cancelledAtShop" IS NULL AND l."productShopifyId" IS NOT NULL
    GROUP BY l."productShopifyId"`;
  const verkaufJeProdukt = new Map(verkauf.map((v) => [v.pid, v]));

  const ek = await prisma.shopVariant.groupBy({ by: ["productId"], where: { clientId, unitCost: { not: null } }, _min: { unitCost: true }, _max: { unitCost: true } });
  const ekJeProdukt = new Map(ek.map((e) => [e.productId, { min: e._min.unitCost, max: e._max.unitCost }]));

  const kollektionen = await prisma.shopCollection.findMany({ where: { clientId }, select: { shopifyId: true, title: true, handle: true, productShopifyIds: true } });
  const kollJeProdukt = new Map<string, Array<{ shopifyId: string; title: string; handle: string }>>();
  for (const k of kollektionen) {
    for (const pid of (k.productShopifyIds as string[] | null) ?? []) {
      const list = kollJeProdukt.get(pid) ?? [];
      list.push({ shopifyId: k.shopifyId, title: k.title, handle: k.handle });
      kollJeProdukt.set(pid, list);
    }
  }

  const produkte = await prisma.shopProduct.findMany({ where: { clientId }, select: { id: true, shopifyId: true } });
  for (const block of chunks(produkte, 25)) {
    await prisma.$transaction(
      block.map((p) => {
        const v = verkaufJeProdukt.get(p.shopifyId);
        const e = ekJeProdukt.get(p.id);
        return prisma.shopProduct.update({
          where: { id: p.id },
          data: {
            units60d: v?.units ?? 0,
            revenue60d: Math.round((v?.revenue ?? 0) * 100) / 100,
            orders60d: v?.orders ?? 0,
            unitCostMin: e?.min ?? null,
            unitCostMax: e?.max ?? null,
            collections: jsonIn(kollJeProdukt.get(p.shopifyId) ?? []),
          },
        });
      }),
    );
    budgetPruefen(ctx);
  }

  const [summe, productCount, collectionCount] = await prisma.$transaction([
    prisma.shopOrder.aggregate({ where: { clientId, createdAtShop: { gte: since }, cancelledAtShop: null }, _count: { _all: true }, _sum: { total: true } }),
    prisma.shopProduct.count({ where: { clientId } }),
    prisma.shopCollection.count({ where: { clientId } }),
  ]);
  await prisma.shopProfile.upsert({
    where: { clientId },
    create: { clientId, productCount, collectionCount, orderCount60d: summe._count._all, revenue60d: Math.round((summe._sum.total ?? 0) * 100) / 100 },
    update: { productCount, collectionCount, orderCount60d: summe._count._all, revenue60d: Math.round((summe._sum.total ?? 0) * 100) / 100, lastSyncedAt: new Date() },
  });
}

const PHASEN: Phase[] = ["shop", "products", "variants", "collections", "orders", "metrics", "done"];

function naechstePhase(ctx: RunCtx) {
  const i = PHASEN.indexOf(ctx.cursor.phase);
  ctx.cursor.phase = PHASEN[Math.min(i + 1, PHASEN.length - 1)];
  ctx.cursor.after = null;
  ctx.cursor.collectionAfter = null;
}

function phaseErlaubt(ctx: RunCtx, phase: Phase): boolean {
  if (phase === "products" || phase === "variants" || phase === "collections") return hat(ctx, "read_products");
  if (phase === "orders") return hat(ctx, "read_orders");
  return true;
}

async function phasenLaufen(ctx: RunCtx) {
  while (ctx.cursor.phase !== "done") {
    budgetPruefen(ctx);
    const phase = ctx.cursor.phase;
    if (!phaseErlaubt(ctx, phase)) {
      naechstePhase(ctx);
      continue;
    }
    try {
      if (phase === "shop") await phaseShop(ctx);
      else if (phase === "products") await phaseProducts(ctx);
      else if (phase === "variants") await phaseVariants(ctx);
      else if (phase === "collections") await phaseCollections(ctx);
      else if (phase === "orders") await phaseOrders(ctx);
      else if (phase === "metrics") await phaseMetrics(ctx);
    } catch (err) {
      if (err instanceof BudgetExhausted) throw err;
      // Ein alter GraphQL-Cursor gilt nicht mehr (Lauf lag lange): Phase von vorn, Upserts machen das ungefährlich
      if (istUngueltigerCursor(err) && (ctx.cursor.after || ctx.cursor.collectionAfter)) {
        note(ctx, `Cursor der Phase ${phase} ungültig, Phase neu begonnen`);
        ctx.cursor.after = null;
        ctx.cursor.collectionAfter = null;
        await sichern(ctx);
        continue;
      }
      throw err;
    }
    naechstePhase(ctx);
    await sichern(ctx);
  }
}

function neuerCursor(scope: ShopifyImportScope, orderDays: number): ImportCursor {
  const jetzt = Date.now();
  return {
    phase: "shop",
    after: null,
    collectionAfter: null,
    orderDays,
    since: new Date(jetzt - orderDays * 86400_000).toISOString(),
    updatedSince: scope === "daily" ? new Date(jetzt - DAILY_ORDER_DAYS * 86400_000).toISOString() : null,
    pageSizes: { ...PAGE_SIZES_DEFAULT },
    counts: { products: 0, variants: 0, variantsWithCost: 0, collections: 0, orders: 0, lines: 0 },
    linesTruncated: 0,
    scopes: [],
    missingScopes: [],
    notes: [],
    attempts: 0,
    touchedAt: new Date(jetzt).toISOString(),
  };
}

function cursorLesen(raw: unknown): ImportCursor | null {
  if (!raw || typeof raw !== "object") return null;
  const c = raw as Partial<ImportCursor>;
  if (!c.phase || !PHASEN.includes(c.phase) || !c.since || !c.pageSizes || !c.counts) return null;
  return {
    ...neuerCursor("manual", c.orderDays ?? ORDER_DAYS_DEFAULT),
    ...c,
    pageSizes: { ...PAGE_SIZES_DEFAULT, ...c.pageSizes },
    notes: Array.isArray(c.notes) ? c.notes : [],
    scopes: Array.isArray(c.scopes) ? c.scopes : [],
    missingScopes: Array.isArray(c.missingScopes) ? c.missingScopes : [],
  } as ImportCursor;
}

function ergebnis(runId: string, status: ShopifyImportResult["status"], cursor: ImportCursor, error: string | null): ShopifyImportResult {
  return {
    runId,
    status,
    products: cursor.counts.products,
    collections: cursor.counts.collections,
    orders: cursor.counts.orders,
    notes: cursor.notes,
    missingScopes: cursor.missingScopes,
    error,
  };
}

/**
 * Import für einen Kunden ausführen. Ein offener Lauf (partial, oder abgestürzt mit Cursor) wird fortgesetzt,
 * sonst ein neuer angelegt. Ein ausdrücklich angeforderter Erst- oder Handlauf ersetzt offene Läufe.
 */
export async function runShopifyImport(clientId: string, opts: ShopifyImportOptions): Promise<ShopifyImportResult> {
  const started = Date.now();
  const budgetMs = Math.max(10_000, opts.budgetMs ?? BUDGET_DEFAULT_MS);
  const orderDays = Math.min(Math.max(Math.round(opts.orderDays ?? ORDER_DAYS_DEFAULT), 1), 365);

  const conn = await prisma.shopifyConnection.findUnique({ where: { clientId }, select: { status: true } });
  if (!conn || conn.status !== "active") throw new Error("Shopify ist nicht verbunden");

  // Offenen Lauf suchen
  const letzter = await prisma.shopifyImportRun.findFirst({ where: { clientId }, orderBy: { startedAt: "desc" } });
  let runId: string;
  let scope = opts.scope;
  let cursor: ImportCursor;
  const alterCursor = letzter ? cursorLesen(letzter.cursor) : null;
  const stale = alterCursor ? Date.now() - new Date(alterCursor.touchedAt).getTime() > STALE_RUN_MS : true;
  const fortsetzbar =
    !!letzter && !!alterCursor && alterCursor.phase !== "done" &&
    (letzter.status === "partial" || (letzter.status === "running" && stale) || (letzter.status === "error" && alterCursor.attempts < MAX_RESUME_ATTEMPTS));

  if (letzter && letzter.status === "running" && !stale) {
    return ergebnis(letzter.id, "running", alterCursor ?? neuerCursor(opts.scope, orderDays), null);
  }
  const resume = opts.resume ?? opts.scope === "daily";
  if (fortsetzbar && letzter && alterCursor && resume) {
    runId = letzter.id;
    scope = letzter.scope as ShopifyImportScope;
    cursor = alterCursor;
    cursor.attempts += 1;
  } else {
    if (letzter && (letzter.status === "partial" || letzter.status === "running")) {
      await prisma.shopifyImportRun.update({ where: { id: letzter.id }, data: { status: "error", error: "Abgelöst durch einen neuen Lauf", finishedAt: new Date() } });
    }
    cursor = neuerCursor(scope, orderDays);
    const run = await prisma.shopifyImportRun.create({ data: { clientId, scope, status: "running", cursor: jsonIn(cursor) } });
    runId = run.id;
  }

  let query = opts.query;
  if (!query) {
    const creds = await getShopifyCredentials(clientId);
    if (!creds) {
      await prisma.shopifyImportRun.update({ where: { id: runId }, data: { status: "error", error: "Kein gültiger Shopify-Zugang", finishedAt: new Date() } });
      throw new Error("Kein gültiger Shopify-Zugang");
    }
    query = createShopifyClient(creds.shopDomain, creds.accessToken).queryWithCost;
  }

  const ctx: RunCtx = { clientId, runId, scope, cursor, query, deadline: started + budgetMs, fetchStorefront: opts.fetchStorefront ?? true, productIds: null };
  await prisma.shopifyConnection.update({ where: { clientId }, data: { importStatus: "running", importError: null } }).catch(() => {});
  await sichern(ctx);

  try {
    await phasenLaufen(ctx);
    await sichern(ctx, "done");
    await prisma.shopifyConnection.update({ where: { clientId }, data: { importStatus: "done", importError: null, lastImportAt: new Date(), lastSyncAt: new Date() } }).catch(() => {});
    return ergebnis(runId, "done", cursor, null);
  } catch (err) {
    if (err instanceof BudgetExhausted) {
      await sichern(ctx, "partial");
      await prisma.shopifyConnection.update({ where: { clientId }, data: { importStatus: "running", importError: null } }).catch(() => {});
      return ergebnis(runId, "partial", cursor, null);
    }
    const msg = (err instanceof Error ? err.message : String(err)).slice(0, 1000);
    console.error("[Shopify Import]", clientId, cursor.phase, msg);
    await sichern(ctx, "error", msg);
    await prisma.shopifyConnection.update({ where: { clientId }, data: { importStatus: "error", importError: msg.slice(0, 500) } }).catch(() => {});
    return ergebnis(runId, "error", cursor, msg);
  }
}

/**
 * Nach dem Verbinden: Stammdaten (Währung, Zeitzone, Domain) sofort in die Verbindung schreiben und den Erstimport
 * anstoßen. Für after() aus next/server gedacht, wirft nie.
 */
export async function importNachVerbinden(clientId: string, budgetMs = 200_000): Promise<void> {
  try {
    await shopStammdatenLesen(clientId);
  } catch (err) {
    console.error("[Shopify Import] Stammdaten nach dem Verbinden", clientId, err instanceof Error ? err.message : String(err));
  }
  try {
    const r = await runShopifyImport(clientId, { scope: "initial", budgetMs });
    console.log("[Shopify Import] Erstimport", clientId, r.status, { products: r.products, collections: r.collections, orders: r.orders });
  } catch (err) {
    console.error("[Shopify Import] Erstimport", clientId, err instanceof Error ? err.message : String(err));
  }
}

/** Shop-Stammdaten lesen und in ShopifyConnection (currency, timezone, primaryDomain, shopName) ablegen. */
export async function shopStammdatenLesen(clientId: string): Promise<{ name: string; currency: string | null; timezone: string | null; primaryDomain: string | null } | null> {
  const creds = await getShopifyCredentials(clientId);
  if (!creds) return null;
  const client = createShopifyClient(creds.shopDomain, creds.accessToken);
  const { data } = await client.queryWithCost<{ shop: ShopNode }>(SHOP_QUERY);
  const s = data.shop;
  const primaryDomain = s.primaryDomain?.host ?? null;
  await prisma.shopifyConnection.update({
    where: { clientId },
    data: { shopName: s.name, currency: s.currencyCode, timezone: s.ianaTimezone, primaryDomain },
  });
  return { name: s.name, currency: s.currencyCode, timezone: s.ianaTimezone, primaryDomain };
}

export interface ShopifyImportStatus {
  connected: boolean;
  importStatus: string | null;
  importError: string | null;
  lastImportAt: Date | null;
  shop: { shopDomain: string; shopName: string | null; currency: string | null; timezone: string | null; primaryDomain: string | null } | null;
  lastRun: {
    id: string;
    scope: string;
    status: string;
    phase: string | null;
    startedAt: Date;
    finishedAt: Date | null;
    products: number;
    collections: number;
    orders: number;
    variants: number;
    lines: number;
    notes: string[];
    missingScopes: string[];
    error: string | null;
  } | null;
  counts: { products: number; variants: number; variantsWithCost: number; collections: number; orders: number; lines: number };
  profile: { productCount: number; collectionCount: number; orderCount60d: number; revenue60d: number; locale: string | null; countryCode: string | null; lastSyncedAt: Date } | null;
}

/** Status für die Oberfläche: Verbindung, letzter Lauf, was in der Datenbank liegt, welche Rechte fehlen. */
export async function shopifyImportStatus(clientId: string): Promise<ShopifyImportStatus> {
  // Eine Transaktion statt Promise.all: alle Lesezugriffe auf einer Verbindung (Pooler im Session-Modus ist knapp)
  const [conn, run, profile, products, variants, variantsWithCost, collections, orders, lines] = await prisma.$transaction([
    prisma.shopifyConnection.findUnique({
      where: { clientId },
      select: { status: true, shopDomain: true, shopName: true, currency: true, timezone: true, primaryDomain: true, importStatus: true, importError: true, lastImportAt: true },
    }),
    prisma.shopifyImportRun.findFirst({ where: { clientId }, orderBy: { startedAt: "desc" } }),
    prisma.shopProfile.findUnique({
      where: { clientId },
      select: { productCount: true, collectionCount: true, orderCount60d: true, revenue60d: true, locale: true, countryCode: true, lastSyncedAt: true },
    }),
    prisma.shopProduct.count({ where: { clientId } }),
    prisma.shopVariant.count({ where: { clientId } }),
    prisma.shopVariant.count({ where: { clientId, unitCost: { not: null } } }),
    prisma.shopCollection.count({ where: { clientId } }),
    prisma.shopOrder.count({ where: { clientId } }),
    prisma.shopOrderLine.count({ where: { clientId } }),
  ]);
  const cursor = run ? cursorLesen(run.cursor) : null;
  return {
    connected: !!conn && conn.status === "active",
    importStatus: conn?.importStatus ?? null,
    importError: conn?.importError ?? null,
    lastImportAt: conn?.lastImportAt ?? null,
    shop: conn ? { shopDomain: conn.shopDomain, shopName: conn.shopName, currency: conn.currency, timezone: conn.timezone, primaryDomain: conn.primaryDomain } : null,
    lastRun: run
      ? {
          id: run.id,
          scope: run.scope,
          status: run.status,
          phase: cursor?.phase ?? null,
          startedAt: run.startedAt,
          finishedAt: run.finishedAt,
          products: run.products,
          collections: run.collections,
          orders: run.orders,
          variants: cursor?.counts.variants ?? 0,
          lines: cursor?.counts.lines ?? 0,
          notes: cursor?.notes ?? [],
          missingScopes: cursor?.missingScopes ?? [],
          error: run.error,
        }
      : null,
    counts: { products, variants, variantsWithCost, collections, orders, lines },
    profile,
  };
}

/** Kunden mit aktiver Shopify-Verbindung, für den Cron. */
export async function clientsMitShopify(): Promise<Array<{ id: string; name: string }>> {
  const rows = await prisma.shopifyConnection.findMany({
    where: { status: "active" },
    select: { clientId: true, client: { select: { name: true } } },
    orderBy: { connectedAt: "asc" },
  });
  return rows.map((r) => ({ id: r.clientId, name: r.client.name }));
}
