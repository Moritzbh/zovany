import { prisma } from "@/lib/prisma";
import { trackAiUsage } from "@/lib/ai-usage-tracker";
import type { AiCallContext } from "@/lib/gemini";
import { checkBalance, ESTIMATED_COSTS } from "@/lib/balance-guard";
import { sanitizeExternalPrompt } from "@/lib/ai-data-sanitizer";
import { getApiKey } from "@/lib/ai-credentials";

const NANOBANANA_BASE_URL = "https://api.nanobananaapi.ai/api/v1/nanobanana";
const _POLL_INTERVAL_MS = 10_000; // 10 seconds
const _MAX_POLL_ATTEMPTS = 60; // 10 minutes max

export interface NanoBananaClient {
  apiKey: string;
}

export interface NanoBananaResult {
  taskId: string;
  imageUrl: string;
}

/**
 * Legacy env-only Nano Banana client. Kept for non-creative-pipeline paths.
 * For creative routes use getNanoBananaClientForAgency(agencyId) instead.
 */
export function getNanoBananaClient(): NanoBananaClient {
  const apiKey = process.env.NANOBANANA_API_KEY;
  if (!apiKey) {
    throw new Error("NANOBANANA_API_KEY ist nicht in den Umgebungsvariablen gesetzt.");
  }
  return { apiKey };
}

/**
 * Agency-aware Nano Banana client with BYOK support.
 * Resolves AiCredential first, env fallback for paid plans.
 * Throws MissingCredentialError on DEMO plan when no key is set.
 */
export async function getNanoBananaClientForAgency(agencyId: string): Promise<NanoBananaClient> {
  const cred = await getApiKey(agencyId, "NANOBANANA");
  return { apiKey: cred.value };
}

/**
 * @deprecated Use getNanoBananaClientForAgency(agencyId) instead.
 */
export async function getNanoBananaClientOrThrow(agencyId?: string): Promise<NanoBananaClient> {
  if (agencyId) return getNanoBananaClientForAgency(agencyId);
  return getNanoBananaClient();
}

function _sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Generate an image using the Nano Banana API.
 * Submits a task and polls for completion.
 */
/**
 * Submit an image generation task to Nano Banana (fire-and-forget).
 * Does NOT poll — relies on webhook callback to update the creative.
 * Returns the taskId immediately for tracking.
 */
export async function submitImageTask(
  client: NanoBananaClient,
  prompt: string,
  options?: {
    numImages?: number;
    callBackUrl?: string;
  }
): Promise<{ taskId: string }> {
  const callBackUrl = options?.callBackUrl || `${process.env.NEXTAUTH_URL || "http://127.0.0.1:3194"}/api/webhooks/nanobanana`;

  const createRes = await fetch(`${NANOBANANA_BASE_URL}/generate`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${client.apiKey}`,
    },
    body: JSON.stringify({
      prompt,
      type: "TEXTTOIAMGE", // Note: API expects this exact spelling
      callBackUrl,
      numImages: options?.numImages ?? 1,
    }),
  });

  if (!createRes.ok) {
    const errorText = await createRes.text().catch(() => "");
    throw new Error(`Nano Banana API Fehler: ${createRes.status} ${createRes.statusText} — ${errorText}`);
  }

  const createData = await createRes.json();

  if (createData.code !== 200 || !createData.data?.taskId) {
    throw new Error(`Nano Banana Task-Erstellung fehlgeschlagen: ${JSON.stringify(createData)}`);
  }

  return { taskId: createData.data.taskId };
}

/**
 * @deprecated Use submitImageTask + webhook instead. Polling doesn't work on Vercel.
 */
export async function generateImage(
  client: NanoBananaClient,
  prompt: string,
  options?: {
    numImages?: number;
    callBackUrl?: string;
  }
): Promise<NanoBananaResult> {
  // On serverless: just submit and return taskId, webhook handles the rest
  const { taskId } = await submitImageTask(client, prompt, options);
  return { taskId, imageUrl: "" };
}

/**
 * Check if a creative already has an image (e.g. set by webhook callback).
 * Returns true if image was already set.
 */
export async function checkCreativeImageStatus(creativeId: string): Promise<boolean> {
  const creative = await prisma.generatedCreative.findUnique({
    where: { id: creativeId },
    select: { imageUrl: true, status: true },
  });
  return !!creative?.imageUrl;
}

/**
 * Tracked version of submitImageTask — deducts credits at submission time.
 */
export async function trackedSubmitImageTask(
  client: NanoBananaClient,
  prompt: string,
  context: AiCallContext,
  options?: { numImages?: number; callBackUrl?: string }
): Promise<{ taskId: string }> {
  const imageCount = options?.numImages ?? 1;
  const agencyId = context.agencyId || await resolveAgencyIdForBalance(context.clientId);
  await checkBalance(agencyId, ESTIMATED_COSTS.nanobanana * imageCount);

  const sanitizedPrompt = sanitizeExternalPrompt(prompt);

  const startTime = Date.now();
  try {
    const result = await submitImageTask(client, sanitizedPrompt, options);
    await trackAiUsage({
      clientId: context.clientId,
      agencyId,
      provider: "nanobanana",
      operationType: context.operationType,
      imageCount,
      durationMs: Date.now() - startTime,
      success: true,
    });
    return result;
  } catch (error) {
    await trackAiUsage({
      clientId: context.clientId,
      agencyId,
      provider: "nanobanana",
      operationType: context.operationType,
      imageCount,
      durationMs: Date.now() - startTime,
      success: false,
      errorMessage: error instanceof Error ? error.message : "Unknown error",
    });
    throw error;
  }
}

// ── Balance Helper ──

async function resolveAgencyIdForBalance(clientId: string): Promise<string> {
  const client = await prisma.client.findUnique({ where: { id: clientId }, select: { agencyId: true } });
  if (!client) throw new Error(`Client ${clientId} not found`);
  return client.agencyId;
}

// ── Tracked Wrappers ──

export async function trackedGenerateImage(
  client: NanoBananaClient,
  prompt: string,
  context: AiCallContext,
  options?: { numImages?: number; callBackUrl?: string }
): Promise<NanoBananaResult> {
  // Pre-check balance
  const imageCount = options?.numImages ?? 1;
  const agencyId = context.agencyId || await resolveAgencyIdForBalance(context.clientId);
  await checkBalance(agencyId, ESTIMATED_COSTS.nanobanana * imageCount);

  // Sanitize prompt — strip PII before sending to external provider
  const sanitizedPrompt = sanitizeExternalPrompt(prompt);

  const startTime = Date.now();
  try {
    const result = await generateImage(client, sanitizedPrompt, options);
    await trackAiUsage({
      clientId: context.clientId,
      agencyId: context.agencyId,
      provider: "nanobanana",
      operationType: context.operationType,
      imageCount,
      durationMs: Date.now() - startTime,
      success: true,
    });
    return result;
  } catch (error) {
    await trackAiUsage({
      clientId: context.clientId,
      agencyId: context.agencyId,
      provider: "nanobanana",
      operationType: context.operationType,
      imageCount,
      durationMs: Date.now() - startTime,
      success: false,
      errorMessage: error instanceof Error ? error.message : "Unknown error",
    });
    throw error;
  }
}
