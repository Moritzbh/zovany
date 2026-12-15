/**
 * VENON CREDENTIALS — Key je Kunde lesen und schreiben.
 * Der Key liegt AES-256-GCM verschlüsselt in VenonConnection.apiKey (token-encryption.ts).
 */

import { prisma } from "@/lib/prisma";
import { decryptToken, encryptToken } from "@/lib/token-encryption";
import { createVenonClient, VenonApiError } from "@/lib/venon-api";
import type { TagesreportSettings } from "@/types/tagesreport";

export interface VenonCredentials {
  apiKey: string;
  shopHandle: string | null;
  settings: Partial<TagesreportSettings>;
  status: string;
}

export async function getVenonCredentials(clientId: string): Promise<VenonCredentials | null> {
  const conn = await prisma.venonConnection.findUnique({ where: { clientId } });
  if (!conn || conn.status !== "active") return null;
  try {
    return {
      apiKey: decryptToken(conn.apiKey),
      shopHandle: conn.shopHandle,
      settings: (conn.settings as Partial<TagesreportSettings> | null) || {},
      status: conn.status,
    };
  } catch {
    return null;
  }
}

export class VenonCredentialError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "VenonCredentialError";
  }
}

export async function requireVenonCredentials(clientId: string): Promise<VenonCredentials> {
  const creds = await getVenonCredentials(clientId);
  if (!creds) {
    throw new VenonCredentialError(
      "Venon ist für diesen Kunden nicht verbunden. Key unter Tagesreport → Venon verbinden hinterlegen."
    );
  }
  return creds;
}

/**
 * Key prüfen und speichern. Prüft den Key live gegen Venon, bevor er gespeichert wird.
 */
export async function connectVenon(params: {
  clientId: string;
  agencyId: string;
  apiKey: string;
  shopHandle?: string | null;
  settings?: Partial<TagesreportSettings> | null;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const key = params.apiKey.trim();
  if (!key) return { ok: false, error: "Kein Key übergeben." };
  try {
    await createVenonClient(key).ping();
  } catch (err) {
    const msg =
      err instanceof VenonApiError
        ? err.status === 401 || err.status === 403
          ? "Venon lehnt den Key ab. Scopes analytics:read und cost:read prüfen."
          : err.message
        : "Venon nicht erreichbar.";
    return { ok: false, error: msg };
  }
  await prisma.venonConnection.upsert({
    where: { clientId: params.clientId },
    create: {
      clientId: params.clientId,
      agencyId: params.agencyId,
      apiKey: encryptToken(key),
      shopHandle: params.shopHandle || null,
      settings: params.settings ? (params.settings as object) : undefined,
      status: "active",
      lastError: null,
    },
    update: {
      apiKey: encryptToken(key),
      shopHandle: params.shopHandle ?? undefined,
      settings: params.settings ? (params.settings as object) : undefined,
      status: "active",
      lastError: null,
      connectedAt: new Date(),
    },
  });
  return { ok: true };
}
