/**
 * RATE LIMITER — Meta API Rate Limiting
 *
 * Protects against hitting Meta's rate limits.
 * Uses a simple token bucket algorithm per ad account.
 *
 * Meta Rate Limits (approximate):
 * - Marketing API: ~200 calls per hour per ad account
 * - Insights: ~60 calls per hour per ad account
 * - Batch: lower limits
 */

interface BucketState {
  tokens: number;
  lastRefill: number;
}

// In-memory store (resets on server restart — acceptable for rate limiting)
const buckets = new Map<string, BucketState>();

interface RateLimiterConfig {
  maxTokens: number;     // Max burst capacity
  refillRate: number;    // Tokens per second
  refillInterval: number; // Ms between refills
}

const CONFIGS: Record<string, RateLimiterConfig> = {
  // Meta Marketing API — 200/hour = ~3.3/min
  meta_write: {
    maxTokens: 10,
    refillRate: 3,
    refillInterval: 60_000, // 3 tokens per minute
  },
  // Meta Insights API — 60/hour = 1/min
  meta_read: {
    maxTokens: 15,
    refillRate: 1,
    refillInterval: 60_000,
  },
  // General API (for internal endpoints)
  api_general: {
    maxTokens: 30,
    refillRate: 10,
    refillInterval: 60_000,
  },
  // Tracking Sheet: cell edits arrive at typing speed
  sheet_edit: {
    maxTokens: 120,
    refillRate: 60,
    refillInterval: 60_000,
  },
  // Tracking Sheet: loading a month sheet
  sheet_read: {
    maxTokens: 30,
    refillRate: 20,
    refillInterval: 60_000,
  },
  // Integrationen verbinden (Klaviyo): jeder Versuch prüft einen Schlüssel live beim Anbieter
  integration_connect: {
    maxTokens: 5,
    refillRate: 5,
    refillInterval: 60_000,
  },
};

function getBucket(key: string, config: RateLimiterConfig): BucketState {
  const existing = buckets.get(key);
  const now = Date.now();

  if (!existing) {
    const bucket = { tokens: config.maxTokens, lastRefill: now };
    buckets.set(key, bucket);
    return bucket;
  }

  // Refill tokens
  const elapsed = now - existing.lastRefill;
  const refills = Math.floor(elapsed / config.refillInterval);
  if (refills > 0) {
    existing.tokens = Math.min(config.maxTokens, existing.tokens + refills * config.refillRate);
    existing.lastRefill = now;
  }

  return existing;
}

/**
 * Try to consume a token. Returns true if allowed, false if rate limited.
 */
export function tryConsume(
  identifier: string,
  type: "meta_write" | "meta_read" | "api_general" | "sheet_edit" | "sheet_read" | "integration_connect" = "api_general"
): { allowed: boolean; retryAfterMs: number; remaining: number } {
  const config = CONFIGS[type];
  const key = `${type}:${identifier}`;
  const bucket = getBucket(key, config);

  if (bucket.tokens > 0) {
    bucket.tokens--;
    return { allowed: true, retryAfterMs: 0, remaining: bucket.tokens };
  }

  // Calculate when next token will be available
  const elapsed = Date.now() - bucket.lastRefill;
  const retryAfterMs = Math.max(0, config.refillInterval - elapsed);

  return { allowed: false, retryAfterMs, remaining: 0 };
}

/**
 * Middleware-style rate limit check for Meta API calls.
 * Throws if rate limited.
 */
export function assertMetaRateLimit(adAccountId: string, isWrite: boolean): void {
  const type = isWrite ? "meta_write" : "meta_read";
  const result = tryConsume(adAccountId, type);

  if (!result.allowed) {
    throw new MetaRateLimitError(
      `Meta API Rate Limit erreicht für Account ${adAccountId}. Retry in ${Math.ceil(result.retryAfterMs / 1000)}s.`,
      result.retryAfterMs
    );
  }
}

export class MetaRateLimitError extends Error {
  retryAfterMs: number;

  constructor(message: string, retryAfterMs: number) {
    super(message);
    this.name = "MetaRateLimitError";
    this.retryAfterMs = retryAfterMs;
  }
}

/**
 * Get current rate limit status for an account.
 */
export function getRateLimitStatus(adAccountId: string): {
  write: { remaining: number; maxTokens: number };
  read: { remaining: number; maxTokens: number };
} {
  const writeKey = `meta_write:${adAccountId}`;
  const readKey = `meta_read:${adAccountId}`;

  const writeBucket = getBucket(writeKey, CONFIGS.meta_write);
  const readBucket = getBucket(readKey, CONFIGS.meta_read);

  return {
    write: { remaining: writeBucket.tokens, maxTokens: CONFIGS.meta_write.maxTokens },
    read: { remaining: readBucket.tokens, maxTokens: CONFIGS.meta_read.maxTokens },
  };
}
