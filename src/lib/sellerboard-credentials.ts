/**
 * SELLERBOARD CREDENTIALS — Feed-Link je Kunde lesen und schreiben.
 * Der Link enthält ein persönliches Token und liegt AES-256-GCM verschlüsselt in
 * SellerboardConnection.feedUrl (token-encryption.ts), wie Venon-Key und Shopify-Token.
 */

import { prisma } from "@/lib/prisma";
import { decryptToken, encryptToken } from "@/lib/token-encryption";
import { fetchSellerboardTage, istSellerboardUrl, SellerboardApiError } from "@/lib/sellerboard-api";

export interface SellerboardCredentials {
  feedUrl: string;
  status: string;
  agencyId: string;
}

export async function getSellerboardCredentials(clientId: string): Promise<SellerboardCredentials | null> {
  const conn = await prisma.sellerboardConnection.findUnique({ where: { clientId } });
  if (!conn || conn.status !== "active") return null;
  try {
    return { feedUrl: decryptToken(conn.feedUrl), status: conn.status, agencyId: conn.agencyId };
  } catch {
    return null;
  }
}

/**
 * Link prüfen und speichern: der Feed wird einmal live gezogen, damit falsche Links oder eine falsche
 * Gruppierung (ohne Datumsspalte) sofort auffallen. Liefert die Zahl der Tage im Feed zurück.
 */
export async function connectSellerboard(params: {
  clientId: string;
  agencyId: string;
  feedUrl: string;
}): Promise<{ ok: true; tage: number; von: string | null; bis: string | null } | { ok: false; error: string }> {
  const url = params.feedUrl.trim();
  if (!url) return { ok: false, error: "Kein Link übergeben." };
  if (!istSellerboardUrl(url)) return { ok: false, error: "Das ist kein Sellerboard-Link (https://…sellerboard.com/…)." };
  let tage;
  try {
    tage = (await fetchSellerboardTage(url)).tage;
  } catch (err) {
    return { ok: false, error: err instanceof SellerboardApiError ? err.message : "Sellerboard nicht erreichbar." };
  }
  if (tage.length === 0) return { ok: false, error: "Der Feed enthält keine Tageszeilen. Zeitraum im Report auf „letzte 30 Tage“ stellen." };
  await prisma.sellerboardConnection.upsert({
    where: { clientId: params.clientId },
    create: { clientId: params.clientId, agencyId: params.agencyId, feedUrl: encryptToken(url), status: "active", lastError: null },
    update: { feedUrl: encryptToken(url), status: "active", lastError: null, connectedAt: new Date() },
  });
  return { ok: true, tage: tage.length, von: tage[0]?.tag ?? null, bis: tage[tage.length - 1]?.tag ?? null };
}

export async function disconnectSellerboard(clientId: string): Promise<void> {
  await prisma.sellerboardConnection.deleteMany({ where: { clientId } });
}
