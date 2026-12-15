/**
 * AI CREDENTIALS RESOLVER — Bring Your Own Key (BYOK)
 *
 * Resolves API keys for AI providers in this order:
 *   1. Agency-owned credential (AiCredential table, encrypted)
 *   2. Platform env-var fallback (paid plans only — DEMO plan must use BYOK)
 *
 * Every access is audit-logged in AiCredentialAccessLog (DSGVO).
 *
 * Public surface used by gemini.ts, nanobanana.ts, openai.ts, claude.ts:
 *   - getApiKey(agencyId, provider) → { source: "agency" | "env", value, metadata? }
 *   - setApiKey(agencyId, provider, plaintext, metadata?)
 *   - deleteApiKey(agencyId, provider)
 *   - listAgencyCredentials(agencyId)
 */

import { prisma } from "@/lib/prisma";
import type { AiProvider, SubscriptionPlan } from "@prisma/client";
import { decryptCredential, encryptCredential } from "./ai-credentials-crypto";

export type ResolvedCredential =
  | {
      source: "agency";
      value: string;
      provider: AiProvider;
      projectId: string | null;
      location: string | null;
    }
  | {
      source: "env";
      value: string;
      provider: AiProvider;
    };

export class MissingCredentialError extends Error {
  constructor(public provider: AiProvider, public agencyId: string) {
    super(
      `No credential for provider ${provider} on agency ${agencyId}. ` +
        "DEMO plan requires the agency to add their own key in Settings → API-Keys.",
    );
    this.name = "MissingCredentialError";
  }
}

const ENV_FALLBACK: Record<AiProvider, () => { value?: string; projectId?: string; location?: string }> = {
  GEMINI_API: () => ({ value: process.env.GEMINI_API_KEY }),
  VERTEX_AI: () => ({
    value: process.env.GOOGLE_SERVICE_ACCOUNT_KEY,
    projectId: process.env.GOOGLE_CLOUD_PROJECT,
    location: process.env.GOOGLE_CLOUD_LOCATION,
  }),
  NANOBANANA: () => ({ value: process.env.NANOBANANA_API_KEY }),
  OPENAI: () => ({ value: process.env.OPENAI_API_KEY }),
  ANTHROPIC: () => ({ value: process.env.ANTHROPIC_API_KEY }),
  KNIGHTVISION: () => ({ value: process.env.KNIGHTVISION_API_KEY }),
};

async function logAccess(
  agencyId: string,
  provider: AiProvider,
  action: string,
  success: boolean,
  errorMessage?: string,
): Promise<void> {
  try {
    await prisma.aiCredentialAccessLog.create({
      data: { agencyId, provider, action, success, errorMessage },
    });
  } catch {
    // Audit-log write must never break the calling flow. Failures are
    // intentionally swallowed; consider routing to monitoring later.
  }
}

/**
 * Resolves the active credential for a provider. Throws MissingCredentialError
 * when no agency-owned key is set AND no env fallback is allowed for the plan.
 *
 * The caller (gemini.ts etc.) decides how to surface the error to the UI.
 */
export async function getApiKey(
  agencyId: string,
  provider: AiProvider,
): Promise<ResolvedCredential> {
  if (process.env.ZOVANY_LOCAL_DB === "1") throw new MissingCredentialError(provider, agencyId);
  const agency = await prisma.agency.findUnique({
    where: { id: agencyId },
    select: { subscriptionPlan: true },
  });
  if (!agency) {
    await logAccess(agencyId, provider, "decrypt", false, "agency_not_found");
    throw new MissingCredentialError(provider, agencyId);
  }

  const stored = await prisma.aiCredential.findUnique({
    where: { agencyId_provider: { agencyId, provider } },
  });

  if (stored?.isActive) {
    try {
      const value = decryptCredential(stored.encryptedPayload);
      // Defensive: scope by agencyId too — even though id is unique, this
      // guards future code paths (e.g. cache layer) from cross-agency writes.
      await prisma.aiCredential.updateMany({
        where: { id: stored.id, agencyId },
        data: { lastUsedAt: new Date() },
      });
      await logAccess(agencyId, provider, "decrypt", true);
      return {
        source: "agency",
        value,
        provider,
        projectId: stored.projectId,
        location: stored.location,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "decryption_failed";
      await logAccess(agencyId, provider, "decrypt", false, msg);
      // Decryption failure on agency key is fatal — DO NOT silently fall back
      // to env, since the agency expects their key to be used (cost / quota
      // attribution, data isolation).
      throw new Error(`Failed to decrypt ${provider} credential for agency ${agencyId}: ${msg}`);
    }
  }

  // No agency key. Demo plan MUST use BYOK — no env fallback.
  if (isDemoPlan(agency.subscriptionPlan)) {
    await logAccess(agencyId, provider, "decrypt", false, "demo_plan_no_byok");
    throw new MissingCredentialError(provider, agencyId);
  }

  // Paid plan: try env fallback.
  if (process.env.ZOVANY_ALLOW_SERVER_AI !== "1") throw new MissingCredentialError(provider, agencyId);
  const fallback = ENV_FALLBACK[provider]();
  if (!fallback.value) {
    await logAccess(agencyId, provider, "decrypt", false, "no_env_fallback");
    throw new MissingCredentialError(provider, agencyId);
  }
  await logAccess(agencyId, provider, "fallback_to_env", true);
  return { source: "env", value: fallback.value, provider };
}

export async function setApiKey(
  agencyId: string,
  provider: AiProvider,
  plaintext: string,
  metadata?: { projectId?: string; location?: string },
): Promise<void> {
  const encrypted = encryptCredential(plaintext);
  const isUpdate = await prisma.aiCredential.findUnique({
    where: { agencyId_provider: { agencyId, provider } },
    select: { id: true },
  });

  await prisma.aiCredential.upsert({
    where: { agencyId_provider: { agencyId, provider } },
    create: {
      agencyId,
      provider,
      encryptedPayload: encrypted,
      projectId: metadata?.projectId ?? null,
      location: metadata?.location ?? null,
      isActive: true,
    },
    update: {
      encryptedPayload: encrypted,
      projectId: metadata?.projectId ?? null,
      location: metadata?.location ?? null,
      isActive: true,
      lastTestedAt: null,
      lastTestResult: null,
      lastTestError: null,
    },
  });

  await logAccess(agencyId, provider, isUpdate ? "update" : "create", true);
}

export async function deleteApiKey(
  agencyId: string,
  provider: AiProvider,
): Promise<void> {
  await prisma.aiCredential.delete({
    where: { agencyId_provider: { agencyId, provider } },
  });
  await logAccess(agencyId, provider, "delete", true);
}

/**
 * UI-facing list — never returns plaintext, only metadata + status.
 */
export async function listAgencyCredentials(agencyId: string) {
  const rows = await prisma.aiCredential.findMany({
    where: { agencyId },
    select: {
      provider: true,
      isActive: true,
      projectId: true,
      location: true,
      lastUsedAt: true,
      lastTestedAt: true,
      lastTestResult: true,
      lastTestError: true,
      updatedAt: true,
    },
  });
  return rows;
}

export function isDemoPlan(plan: SubscriptionPlan): boolean {
  return plan === "DEMO";
}
