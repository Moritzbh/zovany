/**
 * VENON COST-KEY · zweiter Venon-Schlüssel mit Scope cost:write, nur für „In Venon übernehmen“ im Kosten-Check.
 * Liegt AES-256-GCM verschlüsselt in VenonConnection.costKey (token-encryption.ts), wird nie ausgeliefert.
 */
import { prisma } from "@/lib/prisma";
import { decryptToken, encryptToken } from "@/lib/token-encryption";

export async function getVenonCostKey(clientId: string): Promise<string | null> {
  const conn = await prisma.venonConnection.findUnique({ where: { clientId }, select: { costKey: true, status: true } });
  if (!conn?.costKey || conn.status !== "active") return null;
  try {
    return decryptToken(conn.costKey);
  } catch {
    return null;
  }
}

export async function hatVenonCostKey(clientId: string): Promise<boolean> {
  const conn = await prisma.venonConnection.findUnique({ where: { clientId }, select: { costKey: true } });
  return !!conn?.costKey;
}

/** Speichert den Schlüssel verschlüsselt, `null` entfernt ihn. Die Verbindung muss bestehen. */
export async function setVenonCostKey(clientId: string, key: string | null): Promise<void> {
  await prisma.venonConnection.update({
    where: { clientId },
    data: { costKey: key ? encryptToken(key.trim()) : null },
  });
}
