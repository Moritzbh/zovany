/**
 * KLAVIYO CREDENTIALS — privater Schlüssel je Kunde, AES-256-GCM verschlüsselt in KlaviyoConnection.apiKey
 * (token-encryption.ts). Der Tagesreport ruft damit die Kauf-Ereignisse ab; Klaviyo liefert das ganze Ereignis,
 * Zovany übernimmt daraus nur Bestellnummer und UTM-Werte und verwirft den Rest sofort.
 * Angenommen werden nur Schlüssel, die Metriken und Events lesen dürfen, aber keine Profile und keine Listen.
 */

import { prisma } from "@/lib/prisma";
import { decryptToken, encryptToken } from "@/lib/token-encryption";
import { createKlaviyoClient, KlaviyoApiError } from "@/lib/klaviyo-api";

const KEY_FORMAT = /^pk_[A-Za-z0-9]{10,120}$/;

export interface KlaviyoCredentials {
  apiKey: string;
  metricId: string | null;
  agencyId: string;
}

export async function getKlaviyoCredentials(clientId: string): Promise<KlaviyoCredentials | null> {
  // Klaviyo ist eine Zusatzquelle: ist die Verbindung nicht lesbar, läuft der Tagesreport ohne sie weiter
  const conn = await prisma.klaviyoConnection.findUnique({ where: { clientId } }).catch(() => null);
  if (!conn || conn.status !== "active") return null;
  try {
    return { apiKey: decryptToken(conn.apiKey), metricId: conn.metricId, agencyId: conn.agencyId };
  } catch {
    return null;
  }
}

/** Schlüssel live prüfen (Metrik „Placed Order“ vorhanden, keine weitergehenden Rechte), dann verschlüsselt speichern. */
export async function connectKlaviyo(params: {
  clientId: string;
  agencyId: string;
  apiKey: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const key = params.apiKey.trim();
  if (!key) return { ok: false, error: "Kein Schlüssel übergeben." };
  if (!KEY_FORMAT.test(key)) return { ok: false, error: "Das ist kein privater Klaviyo-Schlüssel (er beginnt mit pk_)." };
  let metricId: string | null;
  let zuViel = false;
  try {
    const kc = createKlaviyoClient(key);
    metricId = await kc.placedOrderMetricId();
    if (metricId) zuViel = await kc.zuVieleRechte();
  } catch (err) {
    const msg =
      err instanceof KlaviyoApiError
        ? err.status === 401 || err.status === 403
          ? "Klaviyo lehnt den Schlüssel ab. Einen privaten Schlüssel mit den Rechten Metriken: Lesen und Events: Lesen verwenden."
          : "Klaviyo antwortet mit einem Fehler, bitte später erneut versuchen."
        : "Klaviyo nicht erreichbar.";
    return { ok: false, error: msg };
  }
  if (!metricId) return { ok: false, error: "In Klaviyo gibt es keine Metrik „Placed Order“ aus der Shopify-Integration." };
  if (zuViel) {
    return {
      ok: false,
      error: "Der Schlüssel darf mehr als nötig (Profile oder Listen lesen). Bitte einen Schlüssel nur mit „Metriken: Lesen“ und „Events: Lesen“ anlegen.",
    };
  }
  await prisma.klaviyoConnection.upsert({
    where: { clientId: params.clientId },
    create: {
      clientId: params.clientId,
      agencyId: params.agencyId,
      apiKey: encryptToken(key),
      metricId,
      status: "active",
      lastError: null,
    },
    update: {
      apiKey: encryptToken(key),
      metricId,
      status: "active",
      lastError: null,
      connectedAt: new Date(),
    },
  });
  return { ok: true };
}
