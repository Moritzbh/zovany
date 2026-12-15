// AI cost configuration — real provider prices in USD cents
// Sources (March 2026):
//   Gemini 2.5 Flash Lite (Vertex AI): cloud.google.com/vertex-ai/pricing
//     $0.075/1M input, $0.30/1M output
//   Manus AI Pro Standard: manus.im/pricing — $20/4000 credits, avg ~250 credits/task
//   NanoBanana: nanobanana.com — $0.134/image (2K resolution)
//   Anthropic Claude (June 2026): platform.claude.com/docs/en/about-claude/pricing
//     Opus 5 $5/1M input, $25/1M output; Sonnet 5 $2/$10; Haiku 4.5 $1/$5
//     Cache write 1.25 x input, cache read 0.10 x input
//
// Users are billed 1:1 based on actual usage x these unit prices.
// Update when provider pricing changes.
export const AI_COST_CONFIG = {
  gemini: {
    // $0.075/1M input = $0.000075/1K = 0.0075 USD cents per 1K tokens
    costPer1kInputTokens: 0.0075,
    // $0.30/1M output = $0.0003/1K = 0.03 USD cents per 1K tokens
    costPer1kOutputTokens: 0.03,
  },
  manus: {
    // $20/4000 credits = $0.005/credit = 0.5 USD cents per credit
    // Cost is calculated from actual credit_usage returned by the Manus API
    costPerCredit: 0.5,
    // Fallback if API doesn't return credit_usage (should not happen)
    fallbackCostPerTask: 125,
  },
  nanobanana: {
    // $0.134/image (2K) = 13 USD cents
    costPerImage: 13,
  },
  claude: {
    // USD cents per 1K tokens, keyed by exact model id (no date suffixes).
    // Unknown model ids fall back to Opus 5 pricing (most expensive, conservative).
    models: {
      "claude-opus-5": {
        costPer1kInputTokens: 0.5,
        costPer1kOutputTokens: 2.5,
        costPer1kCacheWriteTokens: 0.625,
        costPer1kCacheReadTokens: 0.05,
      },
      "claude-sonnet-5": {
        costPer1kInputTokens: 0.2,
        costPer1kOutputTokens: 1.0,
        costPer1kCacheWriteTokens: 0.25,
        costPer1kCacheReadTokens: 0.02,
      },
      "claude-haiku-4-5": {
        costPer1kInputTokens: 0.1,
        costPer1kOutputTokens: 0.5,
        costPer1kCacheWriteTokens: 0.125,
        costPer1kCacheReadTokens: 0.01,
      },
    },
  },
} as const;

/** Model used by the Claude layer when the caller passes none. Overridable via CLAUDE_MODEL. */
export const CLAUDE_DEFAULT_MODEL: string = process.env.CLAUDE_MODEL || "claude-opus-5";

export type ClaudeModelPricing = (typeof AI_COST_CONFIG.claude.models)[keyof typeof AI_COST_CONFIG.claude.models];

export function claudeModelPricing(model: string): ClaudeModelPricing {
  const table = AI_COST_CONFIG.claude.models as Record<string, ClaudeModelPricing>;
  return table[model] ?? AI_COST_CONFIG.claude.models["claude-opus-5"];
}

export interface ClaudeTokenCounts {
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
}

/**
 * Cost of one Claude call in USD cents, rounded up once on the total.
 * Cache tokens are priced separately; input_tokens from the API already
 * exclude cached tokens, so the four buckets add up without overlap.
 */
export function claudeCostCents(t: ClaudeTokenCounts): number {
  const p = claudeModelPricing(t.model);
  const raw =
    (t.inputTokens / 1000) * p.costPer1kInputTokens +
    (t.outputTokens / 1000) * p.costPer1kOutputTokens +
    (t.cacheReadTokens / 1000) * p.costPer1kCacheReadTokens +
    (t.cacheWriteTokens / 1000) * p.costPer1kCacheWriteTokens;
  return Math.ceil(raw);
}

export type AiProvider = "gemini" | "manus" | "nanobanana" | "claude" | "knightvision";

export type OperationType =
  | "styleguide" | "competitor_identify" | "competitor_analyze"
  | "market_analysis" | "strategy" | "trend_research"
  | "ad_texts" | "creative_suggest" | "creative_batch_briefs"
  | "daily_standup" | "weekly_insight" | "auto_optimize"
  | "hypothesis" | "brain_decision" | "creative_iteration"
  | "image_generate" | "image_edit" | "creative_regen"
  | "global_brain" | "website_refresh" | "note_draft"
  | "video_analysis"
  | "document_structure_extraction" | "document_semantic_compression"
  | "industry_brain_generate"
  | "brain_chat"
  | "strategic_insights"
  | "ai_report"
  | "memory_compression"
  | "campaign_intelligence"
  | "brain_enrichment"
  | "brand_profile"
  | "morgenbrief_auswertung"
  | "morgenbrief_vorschlaege"
  | "angle_einordnung"
  | "creative_matrix"
  | "video_generate"
  | "claude_test";

export const OPERATION_LABELS: Record<string, string> = {
  styleguide: "KI-Markenanalyse",
  competitor_identify: "KI-Wettbewerbersuche",
  competitor_analyze: "KI-Wettbewerberanalyse",
  market_analysis: "KI-Marktanalyse",
  strategy: "KI-Strategieentwicklung",
  trend_research: "KI-Trendrecherche",
  ad_texts: "KI-Texte",
  creative_suggest: "KI-Kreativplanung",
  creative_batch_briefs: "KI-Kreativ-Briefs",
  daily_standup: "KI-Tagesbericht",
  weekly_insight: "KI-Wochenbericht",
  auto_optimize: "KI-Optimierung",
  hypothesis: "KI-Hypothesentest",
  brain_decision: "KI-Brain-Entscheidung",
  creative_iteration: "KI-Kreativ-Iteration",
  image_generate: "Bildgenerierung",
  image_edit: "Bildbearbeitung",
  creative_regen: "Kreativ-Regenerierung",
  global_brain: "Globale Analyse",
  website_refresh: "Website-Aktualisierung",
  note_draft: "KI-Notizentwurf",
  video_analysis: "KI-Videoanalyse",
  document_structure_extraction: "Dokument-Strukturextraktion",
  document_semantic_compression: "Semantische Komprimierung",
  industry_brain_generate: "Branchen-Brain generieren",
  brain_chat: "Brain-Chat",
  strategic_insights: "Strategische Insights",
  ai_report: "KI-Report",
  brand_profile: "Markenprofil",
  morgenbrief_auswertung: "Morgenbrief: Auswertung",
  morgenbrief_vorschlaege: "Morgenbrief: Vorschläge",
  angle_einordnung: "Angle-Einordnung",
  creative_matrix: "Creative-Matrix ausfüllen",
  video_generate: "Videogenerierung",
  claude_test: "Claude-Test",
};

export const PROVIDER_LABELS: Record<string, string> = {
  gemini: "KI-Analyse",
  manus: "KI-Recherche",
  nanobanana: "Bildgenerierung",
  claude: "Claude",
  knightvision: "Videogenerierung",
};

/**
 * KnightVision rechnet in eigenen Credits. Ein Centbetrag entsteht nur, wenn KNIGHTVISION_CENTS_PER_CREDIT gesetzt ist
 * (Einkaufspreis je Credit in Cent). Ohne den Wert gibt es keinen Preis, statt einen zu erfinden.
 */
export function knightVisionCentsPerCredit(): number | null {
  const v = Number(process.env.KNIGHTVISION_CENTS_PER_CREDIT);
  return Number.isFinite(v) && v > 0 ? v : null;
}

export function formatCostCents(cents: number): string {
  // 1 cent = 1 credit. Display as credits for user-facing UI.
  return `${Math.round(cents).toLocaleString("de-DE")} Credits`;
}

export function formatCostEur(cents: number): string {
  // Convert cents to EUR for cost display
  return `${(cents / 100).toFixed(2).replace(".", ",")} €`;
}
