/**
 * CLAUDE LAYER (Anthropic API)
 *
 * Tracked, schema-checked calls for the morning run: brand profile, evaluation,
 * suggestions. Images stay with NanoBanana, Gemini callers stay untouched.
 *
 * Key resolution: agency BYOK first (AiCredential ANTHROPIC), then the platform
 * key ANTHROPIC_API_KEY (paid plans only, DEMO must bring its own key). The
 * resolved key is kept in memory for 60 seconds per agency so a morning run
 * with many calls does not write one access-log row per call.
 *
 * Every call: checkBalance before, trackAiUsage after (provider "claude",
 * cache tokens included). Thrown SDK errors, refusals and truncated answers
 * are logged with success:false and not debited.
 *
 * Structured output: the request carries zodOutputFormat(schema) in
 * output_config.format. We call messages.create (not messages.parse) so that
 * stop_reason and usage are inspected and booked before parsing; the SDK's
 * parse() would throw on a truncated answer before either is visible. The
 * text is then checked with the same parse function the helper builds.
 */
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { z } from "zod";
import { trackAiUsage } from "@/lib/ai-usage-tracker";
import { checkBalance, estimateClaudeCents } from "@/lib/balance-guard";
import { getApiKey, MissingCredentialError } from "@/lib/ai-credentials";
import {
  CLAUDE_DEFAULT_MODEL,
  claudeCostCents,
  type OperationType,
} from "@/config/ai-cost-config";

export { CLAUDE_DEFAULT_MODEL };

// ── Public types ──

export type ClaudeEffort = "low" | "medium" | "high";

export interface ClaudeCallContext {
  agencyId: string;
  clientId: string;
  operationType: OperationType;
}

/** One system block. cache:true marks the stable part (brand profile, catalog). */
export interface ClaudeSystemBlock {
  text: string;
  cache?: boolean;
}

export interface ClaudeImage {
  url?: string;
  base64?: string;
  mediaType?: "image/jpeg" | "image/png" | "image/webp" | "image/gif";
}

export interface ClaudeUsage {
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  costCents: number;
  durationMs: number;
}

export interface ClaudeBaseOptions {
  system: string | ClaudeSystemBlock[];
  user: string;
  images?: ClaudeImage[];
  effort?: ClaudeEffort;
  maxTokens?: number;
  model?: string;
}

export interface ClaudeJSONOptions<T> extends ClaudeBaseOptions {
  schema: z.ZodType<T>;
}

// ── Errors ──

/** No key for the agency and no platform key (or DEMO plan without BYOK). */
export class ClaudeUnavailableError extends Error {
  constructor(public agencyId: string) {
    super(
      "Claude ist nicht verfügbar: Für die Agentur ist kein Anthropic-Schlüssel hinterlegt und es gibt keinen Plattformschlüssel (ANTHROPIC_API_KEY).",
    );
    this.name = "ClaudeUnavailableError";
  }
}

/** stop_reason "refusal": the model declined. category comes from stop_details. */
export class ClaudeRefusalError extends Error {
  category?: string;
  explanation?: string;
  constructor(category?: string | null, explanation?: string | null) {
    super(
      `Claude hat die Anfrage abgelehnt${category ? ` (Kategorie ${category})` : ""}.${explanation ? ` ${explanation}` : ""}`,
    );
    this.name = "ClaudeRefusalError";
    if (category) this.category = category;
    if (explanation) this.explanation = explanation;
  }
}

/** stop_reason "max_tokens": the answer was cut off. */
export class ClaudeTruncatedError extends Error {
  constructor(public maxTokens: number) {
    super(
      `Claude-Antwort wurde bei ${maxTokens} Tokens abgeschnitten. maxTokens erhöhen oder die Aufgabe teilen.`,
    );
    this.name = "ClaudeTruncatedError";
  }
}

// ── SDK client factory (replaceable in tests) ──

/** The slice of the SDK client this layer uses. A stub only needs messages.create. */
export interface ClaudeClientLike {
  messages: {
    create(params: Anthropic.MessageCreateParamsNonStreaming): Promise<Anthropic.Message>;
  };
}

type ClaudeClientFactory = (apiKey: string) => ClaudeClientLike;

const defaultClientFactory: ClaudeClientFactory = (apiKey) =>
  new Anthropic({ apiKey, timeout: 120_000, maxRetries: 1 });

let clientFactory: ClaudeClientFactory = defaultClientFactory;

/** TEST ONLY: swap the SDK client for a stub. Pass null to restore the real client. */
export function __setClaudeClientFactory(factory: ClaudeClientFactory | null): void {
  clientFactory = factory ?? defaultClientFactory;
}

// ── Key resolution with a short in-process cache ──

const KEY_CACHE_TTL_MS = 60_000;
const keyCache = new Map<string, { key: string; expiresAt: number }>();

/** TEST ONLY: forget cached keys (e.g. after changing the agency plan). */
export function __clearClaudeKeyCache(): void {
  keyCache.clear();
}

async function resolveApiKey(agencyId: string): Promise<string | null> {
  const cached = keyCache.get(agencyId);
  if (cached && cached.expiresAt > Date.now()) return cached.key;
  try {
    const cred = await getApiKey(agencyId, "ANTHROPIC");
    keyCache.set(agencyId, { key: cred.value, expiresAt: Date.now() + KEY_CACHE_TTL_MS });
    return cred.value;
  } catch (err) {
    if (err instanceof MissingCredentialError) return null;
    throw err;
  }
}

/** True when the agency can call Claude (own key or platform key on a paid plan). */
export async function isClaudeConfigured(agencyId: string): Promise<boolean> {
  return (await resolveApiKey(agencyId)) !== null;
}

// ── Request building ──

const MAX_TOKENS_CAP = 16_000; // above this the SDK requires streaming
const DEFAULT_MAX_TOKENS_JSON = 8_000;
const DEFAULT_MAX_TOKENS_TEXT = 4_000;

function resolveMaxTokens(requested: number | undefined, fallback: number): number {
  const wanted = requested && requested > 0 ? Math.floor(requested) : fallback;
  return Math.min(wanted, MAX_TOKENS_CAP);
}

function buildSystem(
  system: string | ClaudeSystemBlock[],
): string | Anthropic.TextBlockParam[] | undefined {
  if (typeof system === "string") return system.trim() ? system : undefined;
  const blocks: Anthropic.TextBlockParam[] = [];
  for (const block of system) {
    if (!block.text || !block.text.trim()) continue; // empty blocks are rejected by the API
    blocks.push(
      block.cache
        ? { type: "text", text: block.text, cache_control: { type: "ephemeral" } }
        : { type: "text", text: block.text },
    );
  }
  return blocks.length > 0 ? blocks : undefined;
}

function toImageBlock(image: ClaudeImage): Anthropic.ImageBlockParam {
  if (image.url) {
    return { type: "image", source: { type: "url", url: image.url } };
  }
  if (image.base64) {
    if (!image.mediaType) {
      throw new Error("Bild als base64 braucht mediaType (image/jpeg, image/png, image/webp oder image/gif).");
    }
    return {
      type: "image",
      source: { type: "base64", media_type: image.mediaType, data: image.base64 },
    };
  }
  throw new Error("Bild ohne url und ohne base64.");
}

function buildUserContent(
  user: string,
  images: ClaudeImage[] | undefined,
): string | Anthropic.ContentBlockParam[] {
  if (!images || images.length === 0) return user;
  return [...images.map(toImageBlock), { type: "text", text: user }];
}

function usageOf(response: Anthropic.Message, model: string, durationMs: number): ClaudeUsage {
  const u = response.usage;
  const inputTokens = u?.input_tokens ?? 0;
  const outputTokens = u?.output_tokens ?? 0;
  const cacheReadTokens = u?.cache_read_input_tokens ?? 0;
  const cacheWriteTokens = u?.cache_creation_input_tokens ?? 0;
  return {
    model,
    inputTokens,
    outputTokens,
    cacheReadTokens,
    cacheWriteTokens,
    costCents: claudeCostCents({ model, inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens }),
    durationMs,
  };
}

function firstText(response: Anthropic.Message): string {
  const block = response.content.find((b): b is Anthropic.TextBlock => b.type === "text");
  return block?.text?.trim() ?? "";
}

function allText(response: Anthropic.Message): string {
  return response.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("\n")
    .trim();
}

// ── Core call ──

interface ClaudeRun {
  response: Anthropic.Message;
  usage: ClaudeUsage;
}

async function trackRun(
  ctx: ClaudeCallContext,
  model: string,
  usage: ClaudeUsage | null,
  durationMs: number,
  success: boolean,
  errorMessage?: string,
): Promise<void> {
  await trackAiUsage({
    clientId: ctx.clientId,
    agencyId: ctx.agencyId,
    provider: "claude",
    operationType: ctx.operationType,
    model,
    inputTokens: usage?.inputTokens,
    outputTokens: usage?.outputTokens,
    cacheReadTokens: usage?.cacheReadTokens,
    cacheWriteTokens: usage?.cacheWriteTokens,
    totalTokens: usage
      ? usage.inputTokens + usage.outputTokens + usage.cacheReadTokens + usage.cacheWriteTokens
      : undefined,
    durationMs,
    success,
    errorMessage,
  });
}

async function runClaude(
  ctx: ClaudeCallContext,
  opts: ClaudeBaseOptions,
  defaultMaxTokens: number,
  format?: Anthropic.Messages.JSONOutputFormat,
): Promise<ClaudeRun> {
  const model = opts.model || CLAUDE_DEFAULT_MODEL;
  const maxTokens = resolveMaxTokens(opts.maxTokens, defaultMaxTokens);

  const apiKey = await resolveApiKey(ctx.agencyId);
  if (!apiKey) throw new ClaudeUnavailableError(ctx.agencyId);

  await checkBalance(ctx.agencyId, estimateClaudeCents(maxTokens, model));

  const outputConfig: Anthropic.Messages.OutputConfig = {};
  if (opts.effort) outputConfig.effort = opts.effort;
  if (format) outputConfig.format = format;

  // No temperature, no prefill, no thinking block: Opus 5 thinks adaptively by
  // default and the depth is steered via output_config.effort.
  const params: Anthropic.MessageCreateParamsNonStreaming = {
    model,
    max_tokens: maxTokens,
    system: buildSystem(opts.system),
    messages: [{ role: "user", content: buildUserContent(opts.user, opts.images) }],
    ...(Object.keys(outputConfig).length > 0 ? { output_config: outputConfig } : {}),
  };

  const client = clientFactory(apiKey);
  const startedAt = Date.now();
  let response: Anthropic.Message;
  try {
    response = await client.messages.create(params);
  } catch (error) {
    // A rejected key must not stay cached for another minute.
    if (error instanceof Anthropic.AuthenticationError) keyCache.delete(ctx.agencyId);
    await trackRun(
      ctx,
      model,
      null,
      Date.now() - startedAt,
      false,
      error instanceof Error ? error.message : "Unknown error",
    );
    throw error;
  }

  const durationMs = Date.now() - startedAt;
  const usage = usageOf(response, model, durationMs);

  if (response.stop_reason === "refusal") {
    const details = response.stop_details;
    const refusal = new ClaudeRefusalError(details?.category, details?.explanation);
    await trackRun(ctx, model, usage, durationMs, false, refusal.message);
    throw refusal;
  }
  if (response.stop_reason === "max_tokens") {
    const truncated = new ClaudeTruncatedError(maxTokens);
    await trackRun(ctx, model, usage, durationMs, false, truncated.message);
    throw truncated;
  }

  await trackRun(ctx, model, usage, durationMs, true);
  return { response, usage };
}

// ── Public calls ──

/**
 * Structured call: the answer is constrained to the Zod schema via the API's
 * structured outputs and validated with the same schema before it is returned.
 */
export async function claudeJSON<T>(
  ctx: ClaudeCallContext,
  opts: ClaudeJSONOptions<T>,
): Promise<{ data: T; usage: ClaudeUsage }> {
  const format = zodOutputFormat(opts.schema);
  const { response, usage } = await runClaude(ctx, opts, DEFAULT_MAX_TOKENS_JSON, format);

  const text = firstText(response);
  if (!text) {
    throw new Error("Claude hat keine JSON-Antwort geliefert (kein Textblock in der Antwort).");
  }
  let data: T;
  try {
    data = format.parse(text) as T;
  } catch (error) {
    throw new Error(
      `Claude-Antwort passt nicht zum Schema: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  return { data, usage };
}

/** Plain text call. Text blocks of the answer are joined. */
export async function claudeText(
  ctx: ClaudeCallContext,
  opts: ClaudeBaseOptions,
): Promise<{ text: string; usage: ClaudeUsage }> {
  const { response, usage } = await runClaude(ctx, opts, DEFAULT_MAX_TOKENS_TEXT);
  const text = allText(response);
  if (!text) throw new Error("Claude hat keine Antwort geliefert.");
  return { text, usage };
}
