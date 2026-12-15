/**
 * POSTHOG CREDENTIALS · Personal API Key je Kunde, AES-256-GCM verschlüsselt in PosthogConnection.apiKey
 * (token-encryption.ts). Der Seiten-Funnel liest damit per HogQL, nie schreibend. Beim Speichern wird der Schlüssel
 * mit einer kleinen Abfrage geprüft (Ereignisse der letzten 24 Stunden zählen).
 */

import { prisma } from "@/lib/prisma";
import { decryptToken, encryptToken } from "@/lib/token-encryption";
import { createPosthogClient, PosthogApiError, type PosthogClient, type PosthogRegion } from "@/lib/posthog-api";

export interface PosthogCredentials {
  region: PosthogRegion;
  projektId: string;
  apiKey: string;
  zeitzone: string;
  agencyId: string;
  status: string;
}

/** Zeitzonen, die ClickHouse unter altem Namen führt oder die Meta so meldet, auf den kanonischen Namen gebracht. */
const ZONEN_ALIAS: Record<string, string> = {
  "US/Central": "America/Chicago",
  "US/Eastern": "America/New_York",
  "US/Pacific": "America/Los_Angeles",
  "US/Mountain": "America/Denver",
  "US/Arizona": "America/Phoenix",
  "US/Alaska": "America/Anchorage",
  "US/Hawaii": "Pacific/Honolulu",
};

/** Gültige IANA-Zeitzone (kanonisch) oder null. */
export function pruefeZeitzone(zone: string | null | undefined): string | null {
  const z = (zone ?? "").trim();
  if (!z) return null;
  const kanonisch = ZONEN_ALIAS[z] ?? z;
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: kanonisch }).format(new Date());
    return kanonisch;
  } catch {
    return null;
  }
}

/**
 * Zeitzone des Tagesreports eines Kunden, damit Seiten-Funnel-Tage und Report-Tage dieselben Grenzen haben:
 * eigene Angabe in Venon- bzw. Shopify-Einstellungen, sonst die des zuletzt gespeicherten Reports, sonst Europe/Berlin.
 */
export async function zeitzoneDesTagesreports(clientId: string): Promise<string> {
  const [venon, shop, report] = await Promise.all([
    prisma.venonConnection.findUnique({ where: { clientId }, select: { settings: true } }).catch(() => null),
    prisma.shopifyConnection.findUnique({ where: { clientId }, select: { settings: true } }).catch(() => null),
    prisma.dailyReport
      .findFirst({ where: { clientId, reportType: "META_SHOPIFY" }, orderBy: { date: "desc" }, select: { keyMetrics: true } })
      .catch(() => null),
  ]);
  const aus = (j: unknown): string | null => {
    const o = j && typeof j === "object" ? (j as Record<string, unknown>) : null;
    return typeof o?.zeitzone === "string" ? o.zeitzone : null;
  };
  const km = report?.keyMetrics && typeof report.keyMetrics === "object" ? (report.keyMetrics as Record<string, unknown>) : null;
  return pruefeZeitzone(aus(venon?.settings)) ?? pruefeZeitzone(aus(shop?.settings)) ?? pruefeZeitzone(aus(km?.settings)) ?? "Europe/Berlin";
}

export async function getPosthogCredentials(clientId: string): Promise<PosthogCredentials | null> {
  const conn = await prisma.posthogConnection.findUnique({ where: { clientId } }).catch(() => null);
  if (!conn) return null;
  try {
    return {
      region: conn.region === "us" ? "us" : "eu",
      projektId: conn.projectId,
      apiKey: decryptToken(conn.apiKey),
      zeitzone: pruefeZeitzone(conn.zeitzone) ?? "Europe/Berlin",
      agencyId: conn.agencyId,
      status: conn.status,
    };
  } catch {
    return null;
  }
}

export function posthogClientAus(c: Pick<PosthogCredentials, "region" | "projektId" | "apiKey">, f?: typeof fetch): PosthogClient {
  return createPosthogClient({ region: c.region, projektId: c.projektId, apiKey: c.apiKey, fetch: f });
}

/** Ereignisse der letzten 24 Stunden: zeigt, dass der Schlüssel das Projekt lesen darf und der Shop sendet. */
export const PRUEF_ABFRAGE = "SELECT count() AS ereignisse FROM events WHERE timestamp >= now() - INTERVAL 1 DAY LIMIT 1";

/** Schlüssel mit einer kleinen HogQL-Abfrage prüfen, dann verschlüsselt speichern. */
export async function connectPosthog(params: {
  clientId: string;
  agencyId: string;
  region: PosthogRegion;
  projektId: string;
  apiKey: string;
  zeitzone?: string | null;
  fetch?: typeof fetch;
}): Promise<{ ok: true; ereignisse24h: number; zeitzone: string } | { ok: false; error: string }> {
  const key = params.apiKey.trim();
  if (!/^phx_[A-Za-z0-9]{20,}$/.test(key)) return { ok: false, error: "Das ist kein Personal API Key (er beginnt mit phx_)." };
  if (params.zeitzone && !pruefeZeitzone(params.zeitzone)) return { ok: false, error: "Unbekannte Zeitzone." };
  let ereignisse = 0;
  try {
    const pc = createPosthogClient({ region: params.region, projektId: params.projektId, apiKey: key, fetch: params.fetch });
    const r = await pc.hogql(PRUEF_ABFRAGE, "zovany: Verbindung prüfen");
    ereignisse = Number(r.zeilen[0]?.[0] ?? 0) || 0;
  } catch (err) {
    return { ok: false, error: err instanceof PosthogApiError ? err.message : "PostHog nicht erreichbar." };
  }
  const zeitzone = pruefeZeitzone(params.zeitzone) ?? (await zeitzoneDesTagesreports(params.clientId));
  const daten = {
    region: params.region,
    projectId: params.projektId,
    apiKey: encryptToken(key),
    zeitzone,
    status: "active",
    lastError: null,
  };
  await prisma.posthogConnection.upsert({
    where: { clientId: params.clientId },
    create: { clientId: params.clientId, agencyId: params.agencyId, ...daten },
    update: { ...daten, connectedAt: new Date() },
  });
  return { ok: true, ereignisse24h: ereignisse, zeitzone };
}
