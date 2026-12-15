import { trackAiUsage } from "@/lib/ai-usage-tracker";
import type { AiCallContext } from "@/lib/gemini";
import { checkBalance, ESTIMATED_COSTS } from "@/lib/balance-guard";
import { sanitizeExternalPrompt } from "@/lib/ai-data-sanitizer";

const MANUS_BASE_URL = "https://api.manus.ai";
const POLL_INTERVAL_MS = 15_000; // 15 seconds
const INLINE_POLL_ATTEMPTS = 17; // ~4.25 minutes inline polling (within Vercel Pro's 5-min maxDuration)
export const MAX_CRON_POLL_ATTEMPTS = 120; // 30 minutes max (used by cron poller)

/**
 * Error thrown when inline polling times out but the task is still running.
 * Contains the taskId so callers can hand it off to the cron poller.
 */
export class ManusTaskDeferredError extends Error {
  constructor(public readonly taskId: string, public readonly taskUrl: string | null) {
    super(`Manus Task ${taskId} still running after inline polling — deferred to cron poller`);
    this.name = "ManusTaskDeferredError";
  }
}

export interface ManusClient {
  apiKey: string;
}

export interface ManusTaskResult {
  text: string;
  taskUrl: string | null;
  taskId: string;
  creditUsage: number | null; // Actual credits consumed (from Manus API)
  fileUrls: string[];
}

/**
 * Get the platform-level Manus client. Reads from environment variable.
 */
export function getManusClient(): ManusClient {
  const apiKey = process.env.MANUS_API_KEY;
  if (!apiKey) {
    throw new Error("MANUS_API_KEY ist nicht in den Umgebungsvariablen gesetzt.");
  }
  return { apiKey };
}

/**
 * @deprecated Use getManusClient() without arguments instead.
 */
export async function getManusClientOrThrow(_agencyId?: string): Promise<ManusClient> {
  return getManusClient();
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Make a request to the Manus API.
 */
async function manusRequest(
  client: ManusClient,
  method: string,
  path: string,
  body?: Record<string, unknown>
// eslint-disable-next-line @typescript-eslint/no-explicit-any
): Promise<any> {
  const url = `${MANUS_BASE_URL}${path}`;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
    API_KEY: client.apiKey,
  };

  const res = await fetch(url, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Manus API Fehler: ${res.status} ${res.statusText} — ${text}`);
  }

  return res.json();
}

/**
 * Create a Manus task (without polling). Returns taskId and initial status.
 * Used by trackedExecuteManusTaskFull to create a safety-net PendingManusTask
 * before starting inline polling.
 */
export async function createManusTask(
  client: ManusClient,
  prompt: string,
  options?: { shareable?: boolean; mode?: "speed" | "quality" }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): Promise<{ taskId: string; taskUrl: string | null; initialResult: ManusTaskResult | null; rawTask: any }> {
  // Kill-Switch: Prevents new Manus tasks when credits are exhausted
  if (process.env.MANUS_DISABLED === "true") {
    throw new Error("Manus ist vorübergehend deaktiviert (MANUS_DISABLED=true). Keine neuen Tasks werden erstellt.");
  }

  const task = await manusRequest(client, "POST", "/v1/tasks", {
    prompt,
    agent_profile: "manus-1.6",
    ...(options?.shareable ? { create_shareable_link: true } : {}),
    ...(options?.mode ? { mode: options.mode } : {}),
  });

  const taskId = task.task_id;
  const taskUrl = task.task_url || task.share_url || null;

  if (!taskId) {
    throw new Error(`Manus hat keine task_id zurueckgegeben: ${JSON.stringify(task)}`);
  }

  // If already completed, return result immediately
  if (task.status === "completed") {
    return { taskId, taskUrl, initialResult: buildResult(task, taskId, taskUrl), rawTask: task };
  }

  if (task.status === "error" || task.status === "failed") {
    throw new Error(`Manus Task fehlgeschlagen: ${JSON.stringify(task)}`);
  }

  return { taskId, taskUrl, initialResult: null, rawTask: task };
}

/**
 * Poll a Manus task inline for up to ~12 minutes.
 * Returns the result if completed, throws ManusTaskDeferredError if still running.
 */
export async function pollManusTaskInline(
  client: ManusClient,
  taskId: string,
  taskUrl: string | null
): Promise<ManusTaskResult> {
  for (let attempt = 0; attempt < INLINE_POLL_ATTEMPTS; attempt++) {
    await sleep(POLL_INTERVAL_MS);

    const status = await manusRequest(client, "GET", `/v1/tasks/${taskId}`);
    const url = status.task_url || status.share_url || taskUrl;

    if (status.status === "completed") {
      const result = buildResult(status, taskId, url);
      if (!result.text && result.fileUrls.length === 0) {
        console.warn(`[Manus] Task ${taskId} marked "completed" but has no text and no fileUrls — possible premature completion (e.g. paused at step 3/4)`);
      }
      return result;
    }

    if (status.status === "error" || status.status === "failed") {
      throw new Error(`Manus Task fehlgeschlagen: ${JSON.stringify(status)}`);
    }
  }

  throw new ManusTaskDeferredError(taskId, taskUrl);
}

/**
 * Execute a Manus AI task and wait for completion.
 * Returns full result including task URL and file URLs.
 */
export async function executeManusTaskFull(
  client: ManusClient,
  prompt: string,
  options?: { shareable?: boolean; mode?: "speed" | "quality" }
): Promise<ManusTaskResult> {
  const { taskId, taskUrl, initialResult } = await createManusTask(client, prompt, options);

  // If already completed at creation, return immediately
  if (initialResult) return initialResult;

  // Poll for completion — inline for ~12 minutes, then defer to cron
  return pollManusTaskInline(client, taskId, taskUrl);
}

/**
 * Poll a single Manus task by ID (used by cron poller for deferred tasks).
 * Returns the result if completed, null if still running, throws on failure.
 */
export async function pollManusTask(
  client: ManusClient,
  taskId: string
): Promise<ManusTaskResult | null> {
  const status = await manusRequest(client, "GET", `/v1/tasks/${taskId}`);
  const url = status.task_url || status.share_url || null;

  if (status.status === "completed") {
    const result = buildResult(status, taskId, url);
    if (!result.text && result.fileUrls.length === 0) {
      console.warn(`[Manus Cron] Task ${taskId} marked "completed" but has no text and no fileUrls — treating as incomplete`);
    }
    return result;
  }

  if (status.status === "error" || status.status === "failed") {
    throw new Error(`Manus Task fehlgeschlagen: ${JSON.stringify(status)}`);
  }

  return null; // Still running
}

/**
 * Simple text-only version of executeManusTask (for backward compat).
 */
export async function executeManusTask(
  client: ManusClient,
  prompt: string
): Promise<string> {
  const result = await executeManusTaskFull(client, prompt);
  return result.text;
}

/**
 * Execute a Manus task and parse the result as JSON.
 */
export async function executeManusTaskJSON<T>(
  client: ManusClient,
  prompt: string
): Promise<T> {
  const text = await executeManusTask(client, prompt);

  let jsonStr = text;

  // Remove markdown code block wrapping if present
  const jsonMatch = text.match(/```(?:json)?\s*\n?([\s\S]*?)\n?```/);
  if (jsonMatch) {
    jsonStr = jsonMatch[1];
  }

  // Try to find JSON object/array in the text
  const objectMatch = jsonStr.match(/(\{[\s\S]*\})/);
  const arrayMatch = jsonStr.match(/(\[[\s\S]*\])/);
  jsonStr = objectMatch?.[1] || arrayMatch?.[1] || jsonStr;

  try {
    return JSON.parse(jsonStr.trim()) as T;
  } catch {
    throw new Error(
      `Manus Antwort konnte nicht als JSON geparst werden. Antwort: ${text.substring(0, 500)}`
    );
  }
}

// ── Internal Helpers ──

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function buildResult(task: any, taskId: string, taskUrl: string | null): ManusTaskResult {
  const text = extractManusText(task);
  const fileUrls = extractFileUrls(task);

  // Try to find the real .manus.space output URL from text or file URLs
  let outputUrl = taskUrl;

  // Check fileUrls for .manus.space links
  const spaceUrl = fileUrls.find(u => u.includes(".manus.space") || u.includes("manus.space"));
  if (spaceUrl) {
    outputUrl = spaceUrl;
  }

  // Check text for .manus.space links
  if (!spaceUrl) {
    const spaceMatch = text.match(/https?:\/\/[^\s"'<>]*\.manus\.space[^\s"'<>]*/i);
    if (spaceMatch) {
      outputUrl = spaceMatch[0];
    }
  }

  // Check for any deployed URL in the task object
  if (!spaceUrl && task.deployed_url) {
    outputUrl = task.deployed_url;
  }

  // Extract credit usage from task response
  const creditUsage = typeof task.credit_usage === "number" ? task.credit_usage : null;

  return { text, taskUrl: outputUrl, taskId, fileUrls, creditUsage };
}

/**
 * Extract text content from a completed Manus task response.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function extractManusText(task: any): string {
  // Try output array format (messages with role/content)
  if (task.output && Array.isArray(task.output)) {
    const texts: string[] = [];
    for (const item of task.output) {
      if (item.role === "assistant" && item.content) {
        for (const block of item.content) {
          if (block.text) texts.push(block.text);
        }
      }
      if (item.type === "output_text" && item.text) {
        texts.push(item.text);
      }
    }
    if (texts.length > 0) return texts.join("\n");
  }

  // Fallback fields
  if (task.output_text) return task.output_text;
  if (task.result) return typeof task.result === "string" ? task.result : JSON.stringify(task.result);
  if (typeof task.output === "string") return task.output;

  // Last resort — return empty string instead of throwing (for URL-based tasks)
  return "";
}

/**
 * Extract file URLs from a completed Manus task response.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function extractFileUrls(task: any): string[] {
  const urls: string[] = [];
  if (task.output && Array.isArray(task.output)) {
    for (const item of task.output) {
      // output_file format: { type: "output_file", fileName, fileUrl }
      if (item.type === "output_file" && item.fileUrl) {
        urls.push(item.fileUrl);
      }
      if (item.type === "output_file" && item.url) {
        urls.push(item.url);
      }
      // Check inside content blocks
      if (item.content && Array.isArray(item.content)) {
        for (const block of item.content) {
          if (block.type === "output_file" && (block.fileUrl || block.url)) {
            urls.push(block.fileUrl || block.url);
          }
        }
      }
    }
  }
  // Also check task-level fields
  if (task.files && Array.isArray(task.files)) {
    for (const f of task.files) {
      if (f.url) urls.push(f.url);
      if (f.fileUrl) urls.push(f.fileUrl);
    }
  }
  if (task.artifacts && Array.isArray(task.artifacts)) {
    for (const a of task.artifacts) {
      if (a.url) urls.push(a.url);
      if (a.fileUrl) urls.push(a.fileUrl);
    }
  }
  return urls;
}

// ── Balance Helper ──

async function resolveAgencyIdForBalance(clientId: string): Promise<string> {
  const { prisma } = await import("@/lib/prisma");
  const client = await prisma.client.findUnique({ where: { id: clientId }, select: { agencyId: true } });
  if (!client) throw new Error(`Client ${clientId} not found`);
  return client.agencyId;
}

// ── Tracked Wrappers ──

export async function trackedExecuteManusTaskFull(
  client: ManusClient,
  prompt: string,
  context: AiCallContext & { targetRecordId?: string },
  options?: { shareable?: boolean; mode?: "speed" | "quality" }
): Promise<ManusTaskResult> {
  // Pre-check balance
  const resolvedAgencyId = context.agencyId || await resolveAgencyIdForBalance(context.clientId);
  await checkBalance(resolvedAgencyId, ESTIMATED_COSTS.manus);

  // Sanitize prompt — strip PII before sending to external provider
  const sanitizedPrompt = sanitizeExternalPrompt(prompt);

  const startTime = Date.now();
  const { prisma } = await import("@/lib/prisma");

  // Step 1: Create the Manus task (no polling yet)
  const { taskId, taskUrl, initialResult } = await createManusTask(client, sanitizedPrompt, options);

  // If already completed at creation, return immediately
  if (initialResult) {
    await trackAiUsage({
      clientId: context.clientId,
      agencyId: context.agencyId,
      provider: "manus",
      operationType: context.operationType,
      taskCount: 1,
      creditUsage: initialResult.creditUsage,
      durationMs: Date.now() - startTime,
      success: true,
    });
    return initialResult;
  }

  // Step 2: Create safety-net PendingManusTask BEFORE starting inline polling.
  // If the serverless function gets killed during polling (Vercel timeout),
  // the cron poller will find this record and continue polling.
  let safetyNetId: string | null = null;
  try {
    const safetyNet = await prisma.pendingManusTask.create({
      data: {
        manusTaskId: taskId,
        clientId: context.clientId,
        operationType: context.operationType,
        targetRecordId: context.targetRecordId || null,
        status: "POLLING",
      },
    });
    safetyNetId = safetyNet.id;
    console.log(`[Safety Net] PendingManusTask created for ${taskId} before inline polling`);
  } catch (err) {
    // Unique constraint violation = safety net already exists (e.g. retry)
    console.warn(`[Safety Net] Could not create PendingManusTask for ${taskId}:`, err instanceof Error ? err.message : err);
  }

  // Step 3: Inline polling — try to complete within the function's lifetime
  try {
    const result = await pollManusTaskInline(client, taskId, taskUrl);

    // Step 4a: Inline success — delete the safety net, it's no longer needed
    if (safetyNetId) {
      await prisma.pendingManusTask.delete({ where: { id: safetyNetId } }).catch(() => {});
      console.log(`[Safety Net] Deleted PendingManusTask ${safetyNetId} — task completed inline`);
    }

    await trackAiUsage({
      clientId: context.clientId,
      agencyId: context.agencyId,
      provider: "manus",
      operationType: context.operationType,
      taskCount: 1,
      creditUsage: result.creditUsage,
      durationMs: Date.now() - startTime,
      success: true,
    });
    return result;
  } catch (error) {
    if (error instanceof ManusTaskDeferredError) {
      // Step 4b: Inline polling timed out — safety net already exists, cron will pick it up
      console.log(`Manus task ${taskId} deferred to cron poller (${context.operationType}) — safety net already in place`);
      return {
        text: "",
        taskUrl: error.taskUrl,
        taskId: error.taskId,
        creditUsage: null,
        fileUrls: [],
      };
    }

    // Step 4c: Real error — delete safety net and track failure
    if (safetyNetId) {
      await prisma.pendingManusTask.delete({ where: { id: safetyNetId } }).catch(() => {});
    }

    await trackAiUsage({
      clientId: context.clientId,
      agencyId: context.agencyId,
      provider: "manus",
      operationType: context.operationType,
      taskCount: 1,
      durationMs: Date.now() - startTime,
      success: false,
      errorMessage: error instanceof Error ? error.message : "Unknown error",
    });
    throw error;
  }
}

export async function trackedExecuteManusTaskJSON<T>(
  client: ManusClient,
  prompt: string,
  context: AiCallContext & { targetRecordId?: string }
): Promise<T> {
  // Pre-check balance
  const resolvedAgencyId = context.agencyId || await resolveAgencyIdForBalance(context.clientId);
  await checkBalance(resolvedAgencyId, ESTIMATED_COSTS.manus);

  // Sanitize prompt — strip PII before sending to external provider
  const sanitizedPrompt = sanitizeExternalPrompt(prompt);

  const startTime = Date.now();
  try {
    const result = await executeManusTaskJSON<T>(client, sanitizedPrompt);
    await trackAiUsage({
      clientId: context.clientId,
      agencyId: context.agencyId,
      provider: "manus",
      operationType: context.operationType,
      taskCount: 1,
      durationMs: Date.now() - startTime,
      success: true,
    });
    return result;
  } catch (error) {
    // If the task was deferred to cron poller, don't track as failed —
    // the cron poller + manus-finalizer will track costs when it completes
    if (error instanceof ManusTaskDeferredError) {
      const { prisma: db } = await import("@/lib/prisma");
      await db.pendingManusTask.create({
        data: {
          manusTaskId: error.taskId,
          clientId: context.clientId,
          operationType: context.operationType,
          targetRecordId: context.targetRecordId || null,
          status: "POLLING",
        },
      });
      console.log(`Manus JSON task ${error.taskId} deferred to cron poller (${context.operationType})`);
      // Re-throw so callers know the task isn't done yet
      throw error;
    }

    await trackAiUsage({
      clientId: context.clientId,
      agencyId: context.agencyId,
      provider: "manus",
      operationType: context.operationType,
      taskCount: 1,
      durationMs: Date.now() - startTime,
      success: false,
      errorMessage: error instanceof Error ? error.message : "Unknown error",
    });
    throw error;
  }
}
