/**
 * SHOPIFY OAUTH — Zovany als Shopify-App (Partner Dashboard), Stufe 1: Connector per Install-Link.
 *
 * Ablauf: Agentur klickt „Über die Zovany-App installieren" → /api/shopify/install legt einen State an und
 * leitet zu https://{shop}/admin/oauth/authorize → Händler bestätigt → /api/shopify/callback prüft HMAC und
 * State, tauscht den Code gegen einen dauerhaften Admin-API-Token, speichert ihn verschlüsselt in
 * ShopifyConnection (installVia oauth) und registriert die Bestell-Webhooks.
 *
 * Env: SHOPIFY_API_KEY (Client ID), SHOPIFY_API_SECRET (Client Secret), optional SHOPIFY_APP_SCOPES.
 * Optional SHOPIFY_CUSTOM_APPS: JSON {"shop.myshopify.com": {"key": "...", "secret": "...", "scopes": ["..."]}} für Shops mit eigener
 * App (individuelle Verteilung im Dev Dashboard, ohne App-Store-Review). Gleicher Ablauf, nur andere Zugangsdaten.
 * Die Pflicht-Webhooks (customers/data_request, customers/redact, shop/redact) werden im Partner Dashboard
 * auf /api/webhooks/shopify eingetragen, die Bestell-Webhooks registriert der Callback per API.
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma";

const STATE_TTL_MS = 10 * 60 * 1000;
const API_VERSION = "2026-04";

/**
 * Scopes, die die Zovany-App anfordert. read_all_orders erst nach Freigabe durch Shopify (60-Tage-Grenze sonst).
 * Seit 24.09.2026 zusätzlich read_products, read_inventory (Einkaufspreis), read_content (Seiten) und
 * read_legal_policies (Richtlinien) für den Shopify-Import (E-Com-Motor, docs/SHOPIFY-IMPORT.md).
 */
export const SHOPIFY_APP_SCOPES_DEFAULT = ["read_orders", "read_customers", "read_fulfillments", "read_reports", "read_products", "read_inventory", "read_content", "read_legal_policies"];

export function shopifyAppScopes(shopDomain?: string | null): string[] {
  const eigene = shopDomain ? customApps()[shopDomain.trim().toLowerCase()]?.scopes : undefined;
  if (eigene && eigene.length > 0) return eigene;
  const env = process.env.SHOPIFY_APP_SCOPES?.split(",").map((s) => s.trim()).filter(Boolean);
  return env && env.length > 0 ? env : SHOPIFY_APP_SCOPES_DEFAULT;
}

interface ShopifyAppZugang {
  key: string;
  secret: string;
  /** Eigene Apps dürfen mehr anfordern als die öffentliche, z. B. read_products und read_inventory für den Einkaufspreis */
  scopes?: string[];
}

function customApps(): Record<string, ShopifyAppZugang> {
  const roh = process.env.SHOPIFY_CUSTOM_APPS;
  if (!roh) return {};
  try {
    const obj = JSON.parse(roh) as Record<string, Partial<ShopifyAppZugang>>;
    const out: Record<string, ShopifyAppZugang> = {};
    for (const [shop, z] of Object.entries(obj)) {
      if (z && typeof z.key === "string" && typeof z.secret === "string" && z.key && z.secret) {
        const scopes = Array.isArray(z.scopes) ? z.scopes.filter((x): x is string => typeof x === "string" && !!x) : undefined;
        out[shop.trim().toLowerCase()] = { key: z.key, secret: z.secret, scopes };
      }
    }
    return out;
  } catch {
    console.error("[Shopify OAuth] SHOPIFY_CUSTOM_APPS ist kein gültiges JSON");
    return {};
  }
}

/** Zugangsdaten der App für diesen Shop: eigene App aus SHOPIFY_CUSTOM_APPS, sonst die öffentliche Zovany-App. */
function appZugang(shopDomain: string | null | undefined): ShopifyAppZugang {
  const eigene = shopDomain ? customApps()[shopDomain.trim().toLowerCase()] : undefined;
  return eigene || { key: process.env.SHOPIFY_API_KEY || "", secret: process.env.SHOPIFY_API_SECRET || "" };
}

/** Hat dieser Shop eine eigene App (individuelle Verteilung)? */
export function hatEigeneApp(shopDomain: string): boolean {
  return !!customApps()[shopDomain.trim().toLowerCase()];
}

export function shopifyAppKonfiguriert(shopDomain?: string | null): boolean {
  const z = appZugang(shopDomain);
  return !!(z.key && z.secret && process.env.TOKEN_ENCRYPTION_KEY);
}

export function appBaseUrl(): string {
  return (process.env.NEXTAUTH_URL || process.env.NEXT_PUBLIC_APP_URL || "http://127.0.0.1:3194").replace(/\/$/, "");
}

/** Nur echte myshopify-Domains, sonst kann ein Angreifer den Callback auf fremde Hosts lenken. */
export function istShopDomain(shop: string): boolean {
  return /^[a-zA-Z0-9][a-zA-Z0-9-]*\.myshopify\.com$/.test(shop);
}

export function normalisiereShop(input: string): string {
  const s = input.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  return s.includes(".") ? s : `${s}.myshopify.com`;
}

export async function generateShopifyState(params: { clientId: string | null; agencyId: string | null; userId: string | null; shopDomain: string }): Promise<string> {
  await prisma.shopifyOAuthState.deleteMany({ where: { expiresAt: { lt: new Date() } } }).catch(() => {});
  const state = randomBytes(32).toString("hex");
  await prisma.shopifyOAuthState.create({
    data: { state, ...params, expiresAt: new Date(Date.now() + STATE_TTL_MS) },
  });
  return state;
}

export async function consumeShopifyState(state: string): Promise<{ clientId: string | null; agencyId: string | null; userId: string | null; shopDomain: string }> {
  const rec = await prisma.shopifyOAuthState.findUnique({ where: { state } });
  if (!rec) throw new Error("Ungültiger State (nicht gefunden).");
  await prisma.shopifyOAuthState.delete({ where: { id: rec.id } }).catch(() => {});
  if (rec.expiresAt < new Date()) throw new Error("State abgelaufen, bitte erneut verbinden.");
  return { clientId: rec.clientId, agencyId: rec.agencyId, userId: rec.userId, shopDomain: rec.shopDomain };
}

export function buildInstallUrl(shopDomain: string, state: string): string {
  const q = new URLSearchParams({
    client_id: appZugang(shopDomain).key,
    scope: shopifyAppScopes(shopDomain).join(","),
    redirect_uri: `${appBaseUrl()}/api/shopify/callback`,
    state,
  });
  return `https://${shopDomain}/admin/oauth/authorize?${q}`;
}

/** HMAC der OAuth-Callback-Query prüfen: alle Parameter außer hmac, sortiert, key=value mit &, SHA-256 hex. */
export function verifyOAuthHmac(searchParams: URLSearchParams): boolean {
  const secret = appZugang(searchParams.get("shop")).secret;
  const hmac = searchParams.get("hmac") || "";
  if (!secret) return false;
  const pairs: string[] = [];
  for (const [k, v] of [...searchParams.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    if (k === "hmac") continue;
    pairs.push(`${k}=${v}`);
  }
  const digest = createHmac("sha256", secret).update(pairs.join("&")).digest("hex");
  const a = Buffer.from(digest, "utf8");
  const b = Buffer.from(hmac, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

/** HMAC eines Webhook-Bodys prüfen (Header X-Shopify-Hmac-Sha256, base64). */
export function verifyWebhookHmac(rawBody: string, header: string | null, shopDomain?: string | null): boolean {
  if (!header) return false;
  const secret = appZugang(shopDomain).secret;
  if (!secret) return false;
  const digest = createHmac("sha256", secret).update(rawBody, "utf8").digest("base64");
  const a = Buffer.from(digest, "utf8");
  const b = Buffer.from(header, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

export interface ShopifyTokenSet {
  accessToken: string;
  scope: string[];
  /** Ablauf des Access-Tokens (Shopify: 1 Stunde), null bei nicht ablaufenden Tokens */
  accessTokenExpiresAt: Date | null;
  refreshToken: string | null;
  /** Ablauf des Refresh-Tokens (Shopify: 90 Tage) */
  refreshTokenExpiresAt: Date | null;
}

interface TokenAntwort {
  access_token?: string;
  scope?: string;
  expires_in?: number;
  refresh_token?: string;
  refresh_token_expires_in?: number;
  error?: string;
  error_description?: string;
  errors?: string;
}

function tokenSet(body: TokenAntwort): ShopifyTokenSet {
  const jetzt = Date.now();
  return {
    accessToken: body.access_token || "",
    scope: (body.scope || "").split(",").map((s) => s.trim()).filter(Boolean),
    accessTokenExpiresAt: body.expires_in ? new Date(jetzt + body.expires_in * 1000) : null,
    refreshToken: body.refresh_token || null,
    refreshTokenExpiresAt: body.refresh_token_expires_in ? new Date(jetzt + body.refresh_token_expires_in * 1000) : null,
  };
}

/**
 * Code gegen Token tauschen. `expiring: 1` ist Pflicht: Shopify nimmt seit 2026 keine nicht ablaufenden
 * Offline-Tokens mehr an (Admin API antwortet sonst 403). Access-Token gilt 1 Stunde, Refresh-Token 90 Tage.
 */
export async function exchangeCodeForToken(shopDomain: string, code: string): Promise<ShopifyTokenSet> {
  const res = await fetch(`https://${shopDomain}/admin/oauth/access_token`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ client_id: appZugang(shopDomain).key, client_secret: appZugang(shopDomain).secret, code, expiring: 1 }),
    cache: "no-store",
  });
  const body = (await res.json().catch(() => ({}))) as TokenAntwort;
  if (!res.ok || !body.access_token) {
    throw new Error(body.error_description || body.error || body.errors || `Token-Tausch fehlgeschlagen (${res.status})`);
  }
  return tokenSet(body);
}

/** Access-Token mit dem Refresh-Token erneuern. Liefert einen neuen Access- UND Refresh-Token, beide ersetzen die alten. */
export async function refreshAccessToken(shopDomain: string, refreshToken: string): Promise<ShopifyTokenSet> {
  const res = await fetch(`https://${shopDomain}/admin/oauth/access_token`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ client_id: appZugang(shopDomain).key, client_secret: appZugang(shopDomain).secret, grant_type: "refresh_token", refresh_token: refreshToken }),
    cache: "no-store",
  });
  const body = (await res.json().catch(() => ({}))) as TokenAntwort;
  if (!res.ok || !body.access_token) {
    throw new Error(body.error_description || body.error || body.errors || `Token-Erneuerung fehlgeschlagen (${res.status})`);
  }
  const t = tokenSet(body);
  if (!t.refreshToken) t.refreshToken = refreshToken;
  return t;
}

/** Topics, die der Tagesreport braucht. Datenschutz-Webhooks werden im Partner Dashboard konfiguriert. */
export const WEBHOOK_TOPICS = ["ORDERS_CREATE", "ORDERS_UPDATED", "REFUNDS_CREATE", "APP_UNINSTALLED", "APP_SUBSCRIPTIONS_UPDATE"] as const;

/** Bestell-Webhooks registrieren, idempotent: vorhandene Abos auf unsere URL werden übersprungen. */
export async function registerWebhooks(shopDomain: string, accessToken: string): Promise<{ angelegt: string[]; vorhanden: string[]; fehler: string[] }> {
  const endpoint = `https://${shopDomain}/admin/api/${API_VERSION}/graphql.json`;
  const callbackUrl = `${appBaseUrl()}/api/webhooks/shopify`;
  const gql = async <T,>(query: string, variables: Record<string, unknown> = {}): Promise<T> => {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": accessToken },
      body: JSON.stringify({ query, variables }),
      cache: "no-store",
    });
    const text = await res.text();
    let body: { data?: T; errors?: Array<{ message: string }> | string } = {};
    try {
      body = JSON.parse(text);
    } catch {
      throw new Error(`Shopify ${res.status}: ${text.slice(0, 200)}`);
    }
    const fehler = Array.isArray(body.errors) ? body.errors.map((e) => e.message).join("; ") : typeof body.errors === "string" ? body.errors : "";
    if (!res.ok || fehler) throw new Error(fehler || `Shopify ${res.status}: ${text.slice(0, 200)}`);
    return body.data as T;
  };

  const vorhanden = new Set<string>();
  try {
    const d = await gql<{ webhookSubscriptions: { nodes: Array<{ topic: string; endpoint: { __typename: string; callbackUrl?: string } }> } }>(
      `{ webhookSubscriptions(first: 50) { nodes { topic endpoint { __typename ... on WebhookHttpEndpoint { callbackUrl } } } } }`
    );
    for (const w of d.webhookSubscriptions.nodes) if (w.endpoint?.callbackUrl === callbackUrl) vorhanden.add(w.topic);
  } catch {
    // Liste nicht lesbar: trotzdem anlegen, Shopify lehnt Doppelte ab
  }

  const angelegt: string[] = [];
  const fehler: string[] = [];
  for (const topic of WEBHOOK_TOPICS) {
    if (vorhanden.has(topic)) continue;
    try {
      const d = await gql<{ webhookSubscriptionCreate: { userErrors: Array<{ message: string }> } }>(
        `mutation W($topic: WebhookSubscriptionTopic!, $url: URL!) {
          webhookSubscriptionCreate(topic: $topic, webhookSubscription: { callbackUrl: $url, format: JSON }) {
            userErrors { message }
          }
        }`,
        { topic, url: callbackUrl }
      );
      const ue = d.webhookSubscriptionCreate.userErrors;
      if (ue.length) fehler.push(`${topic}: ${ue.map((e) => e.message).join(", ")}`);
      else angelegt.push(topic);
    } catch (err) {
      fehler.push(`${topic}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return { angelegt, vorhanden: [...vorhanden], fehler };
}

/** Bestelltag in Europe/Berlin aus einem ISO-Zeitstempel. */
export function tagBerlin(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(d);
}
