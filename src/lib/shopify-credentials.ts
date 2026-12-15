/**
 * SHOPIFY CREDENTIALS — Admin-API-Token je Kunde lesen und schreiben.
 * Der Token liegt AES-256-GCM verschlüsselt in ShopifyConnection.accessToken (token-encryption.ts), wie bei Venon und Meta.
 */

import { prisma } from "@/lib/prisma";
import { decryptToken, encryptToken } from "@/lib/token-encryption";
import { createShopifyClient, ShopifyApiError } from "@/lib/shopify-api";
import { refreshAccessToken } from "@/lib/shopify-oauth";
import type { TagesreportSettings } from "@/types/tagesreport";

/** Scopes, die der Tagesreport braucht. read_all_orders nur für Bestellungen älter als 60 Tage, read_reports für Sitzungen. */
export const SHOPIFY_SCOPES_PFLICHT = ["read_orders", "read_customers"] as const;
/** read_all_orders (Bestellungen älter als 60 Tage) ist bewusst nicht dabei: braucht Shopify-Freigabe, der Tagesreport kommt ohne aus */
export const SHOPIFY_SCOPES_EMPFOHLEN = ["read_fulfillments", "read_reports"] as const;

export interface ShopifyCredentials {
  shopDomain: string;
  accessToken: string;
  scopes: string[];
  status: string;
  agencyId: string;
  /** Tagesreport-Einstellungen für Kunden ohne Venon (mit Venon liegen sie in VenonConnection.settings) */
  settings: Partial<TagesreportSettings>;
}

/**
 * Zugang lesen. OAuth-Tokens laufen nach einer Stunde ab: läuft der Access-Token in den nächsten fünf Minuten ab,
 * wird er mit dem Refresh-Token erneuert und der neue Stand gespeichert. Custom-App-Tokens (installVia token) laufen nicht ab.
 */
export async function getShopifyCredentials(clientId: string): Promise<ShopifyCredentials | null> {
  const conn = await prisma.shopifyConnection.findUnique({ where: { clientId } });
  if (!conn || conn.status !== "active" || !conn.accessToken) return null;
  try {
    let accessToken = decryptToken(conn.accessToken);
    const bald = Date.now() + 5 * 60 * 1000;
    if (conn.refreshToken && conn.accessTokenExpiresAt && conn.accessTokenExpiresAt.getTime() < bald) {
      try {
        const t = await refreshAccessToken(conn.shopDomain, decryptToken(conn.refreshToken));
        accessToken = t.accessToken;
        await prisma.shopifyConnection.update({
          where: { clientId },
          data: {
            accessToken: encryptToken(t.accessToken),
            refreshToken: t.refreshToken ? encryptToken(t.refreshToken) : conn.refreshToken,
            accessTokenExpiresAt: t.accessTokenExpiresAt,
            refreshTokenExpiresAt: t.refreshTokenExpiresAt ?? conn.refreshTokenExpiresAt,
            lastError: null,
          },
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        await prisma.shopifyConnection.update({ where: { clientId }, data: { lastError: `Token-Erneuerung: ${msg}`.slice(0, 500) } }).catch(() => {});
        // Mit dem alten Token weiter versuchen; ist er abgelaufen, meldet die API 401 und der Report zeigt den Fehler
      }
    }
    return {
      shopDomain: conn.shopDomain,
      accessToken,
      scopes: (conn.scopes as string[] | null) || [],
      status: conn.status,
      agencyId: conn.agencyId,
      settings: (conn.settings as Partial<TagesreportSettings> | null) || {},
    };
  } catch {
    return null;
  }
}

/**
 * Token live prüfen und speichern. Prüft Shop und Scopes, bevor gespeichert wird.
 */
export async function connectShopify(params: {
  clientId: string;
  agencyId: string;
  shopDomain: string;
  accessToken: string;
}): Promise<{ ok: true; shop: string; scopes: string[]; fehlend: string[] } | { ok: false; error: string }> {
  const token = params.accessToken.trim();
  const domain = params.shopDomain.trim().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  if (!token) return { ok: false, error: "Kein Token übergeben." };
  if (!domain.endsWith(".myshopify.com")) return { ok: false, error: "Shop-Domain muss auf .myshopify.com enden, z. B. alpenquell-demo.myshopify.com." };

  let shopName = "";
  let scopes: string[] = [];
  try {
    const client = createShopifyClient(domain, token);
    const shop = await client.shop();
    shopName = shop.name;
    scopes = await client.scopes();
  } catch (err) {
    const msg =
      err instanceof ShopifyApiError
        ? err.status === 401 || err.status === 403
          ? "Shopify lehnt den Token ab. Custom App installiert und Admin-API-Token (shpat_…) kopiert?"
          : err.message
        : "Shopify nicht erreichbar.";
    return { ok: false, error: msg };
  }
  const fehlendPflicht = SHOPIFY_SCOPES_PFLICHT.filter((s) => !scopes.includes(s));
  if (fehlendPflicht.length > 0) {
    return { ok: false, error: `Der App fehlen Pflicht-Scopes: ${fehlendPflicht.join(", ")}. In der Custom App unter Konfiguration freigeben, dann neu installieren.` };
  }
  const fehlend = SHOPIFY_SCOPES_EMPFOHLEN.filter((s) => !scopes.includes(s));

  await prisma.shopifyConnection.upsert({
    where: { clientId: params.clientId },
    create: {
      clientId: params.clientId,
      agencyId: params.agencyId,
      shopDomain: domain,
      shopName,
      accessToken: encryptToken(token),
      scopes,
      status: "active",
      lastError: null,
    },
    update: {
      shopDomain: domain,
      shopName,
      accessToken: encryptToken(token),
      scopes,
      status: "active",
      lastError: null,
      connectedAt: new Date(),
    },
  });
  return { ok: true, shop: shopName, scopes, fehlend };
}
