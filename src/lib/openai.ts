import { prisma } from "@/lib/prisma";
import { getManusClientOrThrow, type ManusClient } from "@/lib/manus";

/**
 * Get the AI client for an agency.
 * Uses Manus AI as the provider.
 */
export async function getAIClient(agencyId: string): Promise<ManusClient> {
  return getManusClientOrThrow(agencyId);
}

/**
 * @deprecated Use getAIClient() instead.
 */
export async function getOpenAIClient(agencyId: string): Promise<ManusClient> {
  return getAIClient(agencyId);
}

/**
 * Helper to get agencyId from a client record.
 */
export async function getAgencyIdFromClient(clientId: string): Promise<string> {
  const client = await prisma.client.findUniqueOrThrow({
    where: { id: clientId },
    select: { agencyId: true },
  });
  return client.agencyId;
}
