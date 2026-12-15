/**
 * Multi-Layer Intelligence System
 *
 * 3 layers of context that inform every AI decision:
 *
 * Layer 1: GLOBAL BRAIN — Platform-wide learnings across all agencies/clients
 * Layer 2: INDUSTRY BRAIN — Industry-specific patterns (ecommerce, saas, fitness, etc.)
 * Layer 3: CLIENT BRAIN — Client-specific context, learnings, and performance data
 *
 * Usage:
 *   const ctx = await getUnifiedContext(clientId);
 *   // Pass ctx.prompt to any AI call for maximum relevance
 */

import { prisma } from "@/lib/prisma";
import { getGeminiClient, getGeminiClientForAgency, getGeminiClientForClient, trackedGeminiGenerateJSON } from "@/lib/gemini";
import { checkBalance, ESTIMATED_COSTS } from "@/lib/balance-guard";

// ── Types ──

export interface GlobalBrainData {
  topHooks: string[];
  winningPatterns: string[];
  generalInsights: string[];
  adFormats: Array<{
    format: string;
    avgCtr: string;
    bestFor: string;
  }>;
}

export interface IndustryBrainData {
  commonHooks: string[];
  commonOffers: string[];
  visualPatterns: string[];
  creativeStructures: Array<{
    name: string;
    description: string;
    bestFor: string;
  }>;
  benchmarks: {
    avgCtr: string;
    avgCpc: string;
    avgRoas: string;
  };
  // Dynamic fields (AI-generated)
  topHooks?: string[];
  winningAdFormats?: string[];
  psychologicalTriggers?: string[];
  creativeDosDonts?: Array<{ do: string; dont: string }>;
}

export interface ClientBrainData {
  coreOffer: string;
  tone: string;
  visualDirection: string;
  positioning: string;
  contentPillars: string[];
  creativeAngles: string[];
  topHooks: string[];
  winningPatterns: string[];
  losingPatterns: string[];
  audienceInsights: string;
  productInsights: string;
  targetAudience: string;
  strategicInsights: string[];
  enrichmentCount: number;
}

export interface UnifiedContext {
  global: GlobalBrainData;
  industry: IndustryBrainData | null;
  client: ClientBrainData;
  /** Pre-built prompt string ready for injection into any AI call */
  prompt: string;
}

// ── Industry Detection ──

const INDUSTRY_MAP: Record<string, string[]> = {
  ecommerce: ["e-commerce", "ecommerce", "online-shop", "onlineshop", "shop", "store", "retail", "dropshipping"],
  fashion: ["fashion", "mode", "bekleidung", "kleidung", "textil", "apparel", "clothing"],
  fitness: ["fitness", "gym", "sport", "training", "workout", "health"],
  supplements: ["supplements", "nahrungsergänzung", "vitamine", "protein", "nutrition"],
  saas: ["saas", "software", "app", "plattform", "platform", "tool", "b2b"],
  beauty: ["beauty", "kosmetik", "cosmetics", "skincare", "makeup", "pflege"],
  food: ["food", "essen", "lebensmittel", "restaurant", "gastro", "gastronomie", "lieferservice"],
  education: ["education", "bildung", "kurs", "course", "coaching", "training", "academy"],
  realestate: ["immobilien", "real estate", "wohnung", "haus", "property", "makler"],
  agency: ["agentur", "agency", "marketing", "beratung", "consulting"],
};

/**
 * Detect industry key from a client's industry string and/or website URL.
 */
export function detectIndustryKey(industry: string | null, website?: string | null): string | null {
  const searchText = [industry, website].filter(Boolean).join(" ").toLowerCase();
  for (const [key, keywords] of Object.entries(INDUSTRY_MAP)) {
    if (keywords.some((kw) => searchText.includes(kw))) {
      return key;
    }
  }
  return null;
}

// ── Core Functions ──

/**
 * Get the unified 3-layer context for a client.
 * This is the primary entry point for all AI calls.
 */
export async function getUnifiedContext(clientId: string): Promise<UnifiedContext> {
  const [globalBrain, clientBrain] = await Promise.all([
    getGlobalBrain(),
    getClientBrain(clientId),
  ]);

  let industryBrain: IndustryBrainData | null = null;
  if (clientBrain._industryBrainId) {
    industryBrain = await getIndustryBrain(clientBrain._industryBrainId);
  }

  const clientData: ClientBrainData = {
    coreOffer: clientBrain.coreOffer,
    tone: clientBrain.tone,
    visualDirection: clientBrain.visualDirection,
    positioning: clientBrain.positioning,
    contentPillars: clientBrain.contentPillars,
    creativeAngles: clientBrain.creativeAngles,
    topHooks: clientBrain.topHooks,
    winningPatterns: clientBrain.winningPatterns,
    losingPatterns: clientBrain.losingPatterns,
    audienceInsights: clientBrain.audienceInsights,
    productInsights: clientBrain.productInsights,
    targetAudience: clientBrain.targetAudience,
    strategicInsights: clientBrain.strategicInsights,
    enrichmentCount: clientBrain.enrichmentCount,
  };

  const prompt = buildUnifiedPrompt(globalBrain, industryBrain, clientData);

  return {
    global: globalBrain,
    industry: industryBrain,
    client: clientData,
    prompt,
  };
}

// ── Global Brain ──

async function getGlobalBrain(): Promise<GlobalBrainData> {
  const brain = await prisma.globalBrain.findFirst({
    orderBy: { version: "desc" },
  });
  if (!brain) return DEFAULT_GLOBAL_BRAIN;
  try {
    return JSON.parse(brain.data) as GlobalBrainData;
  } catch {
    return DEFAULT_GLOBAL_BRAIN;
  }
}

// ── Industry Brain ──

async function getIndustryBrain(industryBrainId: string): Promise<IndustryBrainData | null> {
  const brain = await prisma.industryBrain.findUnique({
    where: { id: industryBrainId },
  });
  if (!brain) return null;
  try {
    return JSON.parse(brain.data) as IndustryBrainData;
  } catch {
    return null;
  }
}

export async function getIndustryBrainByKey(key: string): Promise<{ id: string; data: IndustryBrainData } | null> {
  const brain = await prisma.industryBrain.findUnique({
    where: { industryKey: key },
  });
  if (!brain) return null;
  try {
    return { id: brain.id, data: JSON.parse(brain.data) as IndustryBrainData };
  } catch {
    return null;
  }
}

/**
 * Get or dynamically generate an IndustryBrain.
 * If the industry exists in DB → return cached.
 * If not → generate via Gemini, save to DB, return.
 *
 * @param industryKey - normalized key (e.g. "ecommerce", "fashion")
 * @param label - human-readable label (e.g. "E-Commerce", "Fashion")
 * @param agencyId - for credit tracking
 * @param clientId - for credit tracking
 */
export async function getOrGenerateIndustryBrain(
  industryKey: string,
  label: string,
  agencyId: string,
  clientId?: string,
): Promise<{ id: string; data: IndustryBrainData }> {
  // Check cache first
  const existing = await getIndustryBrainByKey(industryKey);
  if (existing) return existing;

  // Generate dynamically
  const data = await generateIndustryBrain(industryKey, label, agencyId, clientId);

  // Persist to DB
  const brain = await prisma.industryBrain.create({
    data: {
      industryKey,
      label,
      data: JSON.stringify(data),
    },
  });

  return { id: brain.id, data };
}

/**
 * Generate a complete IndustryBrain via Gemini.
 * This is AI-generated, NOT static templates.
 * Cost: ~2 Credits (single Gemini call).
 */
export async function generateIndustryBrain(
  industryKey: string,
  label: string,
  agencyId: string,
  clientId?: string,
): Promise<IndustryBrainData> {
  await checkBalance(agencyId, ESTIMATED_COSTS.gemini);

  const gemini = await getGeminiClientForAgency(agencyId);

  const result = await trackedGeminiGenerateJSON<{
    top_hooks: string[];
    winning_ad_formats: string[];
    visual_patterns: string[];
    common_offers: string[];
    psychological_triggers: string[];
    creative_do_donts: Array<{ do: string; dont: string }>;
    creative_structures: Array<{ name: string; description: string; bestFor: string }>;
    benchmarks: { avgCtr: string; avgCpc: string; avgRoas: string };
  }>(
    gemini,
    INDUSTRY_BRAIN_SYSTEM_PROMPT,
    buildIndustryBrainPrompt(industryKey, label),
    {
      clientId: clientId || "system",
      agencyId,
      operationType: "industry_brain_generate",
    },
  );

  return {
    commonHooks: result.top_hooks,
    commonOffers: result.common_offers,
    visualPatterns: result.visual_patterns,
    creativeStructures: result.creative_structures,
    benchmarks: result.benchmarks,
    topHooks: result.top_hooks,
    winningAdFormats: result.winning_ad_formats,
    psychologicalTriggers: result.psychological_triggers,
    creativeDosDonts: result.creative_do_donts,
  };
}

/**
 * Regenerate an existing IndustryBrain with fresh AI data.
 * Overwrites the existing data.
 */
export async function refreshIndustryBrain(
  industryKey: string,
  agencyId: string,
): Promise<IndustryBrainData> {
  const existing = await prisma.industryBrain.findUnique({
    where: { industryKey },
  });
  if (!existing) throw new Error(`IndustryBrain "${industryKey}" not found`);

  const data = await generateIndustryBrain(industryKey, existing.label, agencyId);

  await prisma.industryBrain.update({
    where: { industryKey },
    data: { data: JSON.stringify(data) },
  });

  return data;
}

const INDUSTRY_BRAIN_SYSTEM_PROMPT = `Du bist ein Senior Performance Marketing Analyst mit 10+ Jahren Erfahrung in Meta/Instagram/TikTok Ads. Deine Aufgabe: Erstelle ein vollstaendiges Branchen-Wissenspaket fuer eine bestimmte Branche. Dieses Paket wird verwendet, um hochperformante Ad-Creatives zu generieren.

Regeln:
- Alle Hooks muessen als echte Ad-Headlines funktionieren (kurz, emotional, aufmerksamkeitsstark)
- Visual Patterns muessen konkret beschrieben sein (nicht abstrakt)
- Psychological Triggers muessen auf der Branche basieren (nicht generisch)
- Do/Dont Paare muessen spezifisch und praxisnah sein
- Benchmarks muessen realistisch fuer deutsche Meta Ads sein (2025/2026)
- Antworte ausschliesslich in validem JSON`;

function buildIndustryBrainPrompt(industryKey: string, label: string): string {
  return `Erstelle ein vollstaendiges Branchen-Brain fuer die Branche "${label}" (Key: ${industryKey}).

Antworte im folgenden JSON-Format:
{
  "top_hooks": ["10 bewährte Ad-Hooks die in dieser Branche funktionieren — als echte Headlines"],
  "winning_ad_formats": ["5-7 Ad-Formate die in dieser Branche am besten performen, z.B. 'Carousel mit Produkt-Vergleich', 'Video Testimonial unter 15s'"],
  "visual_patterns": ["5-7 visuelle Muster die in dieser Branche konvertieren, z.B. 'Produkt auf minimalistischem Hintergrund mit Schatten'"],
  "common_offers": ["5-7 typische Angebote/Deals die in dieser Branche funktionieren"],
  "psychological_triggers": ["5-7 psychologische Trigger die bei der Zielgruppe dieser Branche wirken, z.B. 'Social Proof durch Kundenzahlen', 'Verknappung durch limitierte Editionen'"],
  "creative_do_donts": [
    { "do": "Was man tun sollte", "dont": "Was man vermeiden sollte" }
  ],
  "creative_structures": [
    { "name": "Strukturname", "description": "Kurze Beschreibung", "bestFor": "Wofür geeignet (z.B. TOFU, BOFU)" }
  ],
  "benchmarks": {
    "avgCtr": "Durchschnittliche CTR in % fuer diese Branche auf Meta (Deutschland)",
    "avgCpc": "Durchschnittlicher CPC in EUR",
    "avgRoas": "Durchschnittlicher ROAS"
  }
}

Wichtig:
- top_hooks: Genau 10 Hooks, jeweils max. 8 Worte, emotional und spezifisch fuer ${label}
- winning_ad_formats: Genau 6 Formate
- visual_patterns: Genau 6 Patterns
- common_offers: Genau 6 Offers
- psychological_triggers: Genau 6 Triggers
- creative_do_donts: Genau 6 Paare
- creative_structures: Genau 4 Strukturen
- benchmarks: Realistische Zahlen fuer deutsche Meta Ads 2025/2026`;
}

// ── Client Brain ──

interface ClientBrainRecord extends ClientBrainData {
  _industryBrainId: string | null;
}

async function getClientBrain(clientId: string): Promise<ClientBrainRecord> {
  const brain = await prisma.clientBrain.findUnique({
    where: { clientId },
  });

  if (!brain) {
    return {
      _industryBrainId: null,
      coreOffer: "",
      tone: "",
      visualDirection: "",
      positioning: "",
      contentPillars: [],
      creativeAngles: [],
      topHooks: [],
      winningPatterns: [],
      losingPatterns: [],
      audienceInsights: "",
      productInsights: "",
      targetAudience: "",
      strategicInsights: [],
      enrichmentCount: 0,
    };
  }

  return {
    _industryBrainId: brain.industryBrainId,
    coreOffer: brain.coreOffer,
    tone: brain.tone,
    visualDirection: brain.visualDirection,
    positioning: brain.positioning || "",
    contentPillars: learningsToStrings(safeParseLearnings(brain.contentPillars || "[]")),
    creativeAngles: learningsToStrings(safeParseLearnings(brain.creativeAngles || "[]")),
    topHooks: learningsToStrings(safeParseLearnings(brain.topHooks)),
    winningPatterns: learningsToStrings(safeParseLearnings(brain.winningPatterns || "[]")),
    losingPatterns: learningsToStrings(safeParseLearnings(brain.losingPatterns || "[]")),
    audienceInsights: brain.audienceInsights,
    productInsights: brain.productInsights,
    targetAudience: brain.targetAudience || "",
    strategicInsights: learningsToStrings(safeParseLearnings(brain.strategicInsights || "[]")),
    enrichmentCount: brain.enrichmentCount || 0,
  };
}

/**
 * Initialize or update a client's brain during onboarding.
 * Called after document compression + styleguide generation.
 */
export async function initializeClientBrain(
  clientId: string,
  options?: {
    coreOffer?: string;
    tone?: string;
    visualDirection?: string;
    compressedContext?: string;
  }
): Promise<void> {
  const client = await prisma.client.findUnique({
    where: { id: clientId },
    select: {
      industry: true,
      website: true,
      compressedData: true,
      styleguide: { select: { toneOfVoice: true, imageryStyle: true, brandValues: true } },
    },
  });

  if (!client) return;

  // Detect industry and find matching industry brain
  const industryKey = detectIndustryKey(client.industry, client.website);
  let industryBrainId: string | null = null;
  if (industryKey) {
    try {
      // Get existing or dynamically generate industry brain
      const agencyId = await resolveAgencyIdForClient(clientId);
      const ib = await getOrGenerateIndustryBrain(
        industryKey,
        client.industry || industryKey,
        agencyId,
        clientId,
      );
      industryBrainId = ib.id;
    } catch (err) {
      console.error("[initializeClientBrain] Industry brain error:", err instanceof Error ? err.message : "Unknown");
      // Fallback: try static lookup
      const ib = await prisma.industryBrain.findUnique({
        where: { industryKey },
        select: { id: true },
      });
      industryBrainId = ib?.id || null;
    }
  }

  // Build core fields from available data
  let coreOffer = options?.coreOffer || "";
  let tone = options?.tone || "";
  let visualDirection = options?.visualDirection || "";

  // Enrich from compressed data if available
  if (client.compressedData) {
    try {
      const compressed = JSON.parse(client.compressedData);
      if (!coreOffer && compressed.core_offer) coreOffer = compressed.core_offer;
      if (!tone && compressed.tone) tone = compressed.tone;
      if (!visualDirection && compressed.visual_direction) visualDirection = compressed.visual_direction;
    } catch { /* ignore */ }
  }

  // Enrich from styleguide if available
  if (client.styleguide) {
    if (!tone && client.styleguide.toneOfVoice) tone = client.styleguide.toneOfVoice;
    if (!visualDirection && client.styleguide.imageryStyle) visualDirection = client.styleguide.imageryStyle;
  }

  await prisma.clientBrain.upsert({
    where: { clientId },
    create: {
      clientId,
      industryBrainId,
      coreOffer,
      tone,
      visualDirection,
      compressedContext: options?.compressedContext || client.compressedData || "",
      lastEnrichedAt: new Date(),
    },
    update: {
      industryBrainId,
      coreOffer,
      tone,
      visualDirection,
      compressedContext: options?.compressedContext || client.compressedData || "",
      lastEnrichedAt: new Date(),
    },
  });
}

// ── BrainLearning: Structured learning with confidence scoring ──

export interface BrainLearning {
  text: string;
  confidence: number;        // 0.0 - 1.0
  sampleSize: number;        // How many data points support this
  lastValidatedAt: string;   // ISO date of last validation
  source: string;            // EnrichmentSource that created/updated this
}

export interface ABTestMemoryEntry {
  hypothesis: string;
  testedAt: string;           // ISO date
  result: "CONFIRMED" | "REJECTED" | "INCONCLUSIVE";
  metric: string;             // CTR, ROAS, CPA, CPM
  variantAMetric: number;
  variantBMetric: number;
  sampleSize: number;
  delta: string;              // e.g., "+23% CTR"
  learning: string;           // human-readable takeaway
}

// Base confidence by source — performance data is most trustworthy
const SOURCE_CONFIDENCE: Record<string, number> = {
  creative_performance: 0.7,
  strategy_generation: 0.5,
  analysis_styleguide: 0.5,
  analysis_competitors: 0.4,
  analysis_market: 0.4,
  creative_batch: 0.4,
  campaign_report: 0.6,
  strategic_insights: 0.5,
  chat_interaction: 0.3,
  client_feedback: 0.6,
  portal_rating: 0.5,
  manual: 0.5,
  // E-Com-Motor: Urteile aus Testrunden sind belegt (Gewinn je Anzeige), der Morgenlauf rechnet auf denselben Zahlen
  testrunde: 0.8,
  morgenlauf: 0.7,
  brand_profile: 0.6,
};

/**
 * Calculate confidence for a new learning based on source, sample size and recency.
 */
function calculateConfidence(source: string, sampleSize: number): number {
  const baseConfidence = SOURCE_CONFIDENCE[source] || 0.4;
  const sampleFactor = Math.min(1.0, sampleSize / 10);
  return Math.min(1.0, baseConfidence * (0.5 + 0.5 * sampleFactor));
}

/**
 * Apply time-based decay to a learning's confidence.
 */
function applyDecay(learning: BrainLearning): BrainLearning {
  const daysSinceValidation = Math.floor(
    (Date.now() - new Date(learning.lastValidatedAt).getTime()) / (1000 * 60 * 60 * 24)
  );
  if (daysSinceValidation <= 30) return learning;
  // Das Prüfdatum wandert mit, sonst wird derselbe Faktor bei jedem Lauf erneut angewendet (Fehler bis 24.09.2026:
  // alle 30 Minuten mal 0,8, jedes Learning war nach wenigen Stunden weg). So sinkt die Konfidenz je 30 Tage ohne Beleg einmal.
  const neuGeprueft = new Date().toISOString();
  if (daysSinceValidation <= 60) return { ...learning, confidence: learning.confidence * 0.8, lastValidatedAt: neuGeprueft };
  if (daysSinceValidation <= 90) return { ...learning, confidence: learning.confidence * 0.5, lastValidatedAt: neuGeprueft };
  return { ...learning, confidence: learning.confidence * 0.25, lastValidatedAt: neuGeprueft };
}

/**
 * Convert a plain string (v1 format) to a BrainLearning (v2 format).
 */
function migrateLearning(item: string | BrainLearning, source: string = "manual"): BrainLearning {
  if (typeof item === "string") {
    return {
      text: item,
      confidence: 0.5,
      sampleSize: 1,
      lastValidatedAt: new Date().toISOString(),
      source,
    };
  }
  return item;
}

/**
 * Create a new BrainLearning from text with source-appropriate confidence.
 */
function createLearning(text: string, source: string, sampleSize: number = 1): BrainLearning {
  return {
    text,
    confidence: calculateConfidence(source, sampleSize),
    sampleSize,
    lastValidatedAt: new Date().toISOString(),
    source,
  };
}

// ── Enrichment Sources ──

export type EnrichmentSource =
  | "analysis_styleguide"
  | "analysis_competitors"
  | "analysis_market"
  | "strategy_generation"
  | "creative_batch"
  | "creative_performance"
  | "campaign_report"
  | "strategic_insights"
  | "chat_interaction"
  | "client_feedback"
  | "portal_rating"
  | "manual"
  | "testrunde"
  | "morgenlauf"
  | "brand_profile";

export interface ClientBrainEnrichment {
  source: EnrichmentSource;
  // Core identity updates (replace if provided)
  coreOffer?: string;
  tone?: string;
  visualDirection?: string;
  positioning?: string;
  targetAudience?: string;
  // Array-based learnings (merge with existing, deduplicate, cap at limit)
  contentPillars?: string[];
  creativeAngles?: string[];
  topHooks?: string[];
  winningPatterns?: string[];
  losingPatterns?: string[];
  strategicInsights?: string[];
  // Free-text insights (append to existing, separated by newline)
  audienceInsights?: string;
  productInsights?: string;
  // Optional: override sample size for confidence calculation
  sampleSize?: number;
}

// Max items per array field — prevents brain pollution
const ARRAY_LIMITS: Record<string, number> = {
  contentPillars: 10,
  creativeAngles: 15,
  topHooks: 20,
  winningPatterns: 15,
  losingPatterns: 10,
  strategicInsights: 15,
};

// Max length for free-text fields
const TEXT_MAX_LENGTH = 2000;

/**
 * Smart merge for BrainLearning arrays with confidence scoring and semantic deduplication.
 * - Incoming items become BrainLearning objects with source-appropriate confidence
 * - Semantic duplicates (via normalized text comparison) get merged: confidence + sampleSize increase
 * - Items sorted by confidence (highest first), capped at limit
 * - Decayed items below threshold are filtered out
 */
function mergeArrayField(
  existing: BrainLearning[],
  incoming: string[],
  limit: number,
  source: string,
  sampleSize: number = 1,
): BrainLearning[] {
  // Convert incoming strings to BrainLearning objects
  const incomingLearnings = incoming
    .map((item) => item.trim())
    .filter(Boolean)
    .map((text) => createLearning(text, source, sampleSize));

  // Apply decay to existing learnings
  const decayedExisting = existing.map(applyDecay);

  // Merge with semantic deduplication (normalized text matching)
  const merged: BrainLearning[] = [];
  const seen = new Map<string, number>(); // normalized text → index in merged

  // Add incoming first (newest)
  for (const item of incomingLearnings) {
    const key = normalizeForDedup(item.text);
    if (seen.has(key)) {
      // Boost existing entry
      const idx = seen.get(key)!;
      merged[idx] = boostLearning(merged[idx], item);
    } else {
      seen.set(key, merged.length);
      merged.push(item);
    }
  }

  // Then existing
  for (const item of decayedExisting) {
    const key = normalizeForDedup(item.text);
    if (seen.has(key)) {
      // Boost: same pattern re-confirmed → increase confidence & sampleSize
      const idx = seen.get(key)!;
      merged[idx] = boostLearning(merged[idx], item);
    } else {
      seen.set(key, merged.length);
      merged.push(item);
    }
  }

  // Filter out very low confidence items (decayed beyond usefulness)
  const active = merged.filter((l) => l.confidence >= 0.05);

  // Sort by confidence (highest first)
  active.sort((a, b) => b.confidence - a.confidence);

  return active.slice(0, limit);
}

/**
 * Normalize text for deduplication: lowercase, trim, remove punctuation noise.
 * This catches exact + near-exact duplicates. True semantic dedup uses LLM (see semanticDedup).
 */
function normalizeForDedup(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[.,;:!?"'()[\]{}]/g, "")
    .replace(/\s+/g, " ");
}

/**
 * Boost a learning when it gets re-confirmed by another source.
 * Increases sampleSize, recalculates confidence, resets validation timestamp.
 */
function boostLearning(existing: BrainLearning, reconfirmation: BrainLearning): BrainLearning {
  const newSampleSize = existing.sampleSize + reconfirmation.sampleSize;
  const sampleFactor = Math.min(1.0, newSampleSize / 10);
  const baseConfidence = Math.max(
    SOURCE_CONFIDENCE[existing.source] || 0.4,
    SOURCE_CONFIDENCE[reconfirmation.source] || 0.4,
  );
  return {
    text: reconfirmation.text, // prefer newer wording
    confidence: Math.min(1.0, baseConfidence * (0.5 + 0.5 * sampleFactor)),
    sampleSize: newSampleSize,
    lastValidatedAt: new Date().toISOString(),
    source: reconfirmation.source, // latest source
  };
}

/**
 * Run LLM-based semantic deduplication on a brain array.
 * Groups semantically identical learnings and merges them.
 * Call this periodically (e.g., during memory cycles), not on every enrichment.
 */
export async function semanticDedup(
  clientId: string,
  learnings: BrainLearning[],
  fieldName: string,
): Promise<BrainLearning[]> {
  if (learnings.length < 5) return learnings; // Too few to bother

  const texts = learnings.map((l, i) => `[${i}] ${l.text}`).join("\n");

  try {
    const gemini = await getGeminiClientForClient(clientId);
    const result = await trackedGeminiGenerateJSON<{
      duplicateGroups: number[][];
    }>(
      gemini,
      "Du identifizierst semantische Duplikate in einer Liste. Antworte NUR als JSON.",
      `Analysiere diese ${fieldName}-Eintraege und finde semantische Duplikate (gleiche Aussage, andere Formulierung).

EINTRAEGE:
${texts}

Gib alle Gruppen von Duplikaten zurueck. Eintraege die NICHT doppelt sind, NICHT listen.
Format: { "duplicateGroups": [[0, 3], [2, 7, 9]] }
Leere Liste wenn keine Duplikate: { "duplicateGroups": [] }`,
      { clientId, operationType: "brain_enrichment" },
    );

    if (!result.duplicateGroups || result.duplicateGroups.length === 0) return learnings;

    // Merge each duplicate group: keep highest confidence, sum sample sizes
    const mergedIndices = new Set<number>();
    const mergedLearnings = [...learnings];

    for (const group of result.duplicateGroups) {
      if (group.length < 2) continue;
      // Find the entry with highest confidence as the keeper
      let keeperIdx = group[0];
      for (const idx of group) {
        if (idx >= learnings.length) continue;
        if (learnings[idx].confidence > learnings[keeperIdx].confidence) {
          keeperIdx = idx;
        }
      }
      // Merge all others into keeper
      for (const idx of group) {
        if (idx === keeperIdx || idx >= learnings.length) continue;
        mergedLearnings[keeperIdx] = boostLearning(mergedLearnings[keeperIdx], learnings[idx]);
        mergedIndices.add(idx);
      }
    }

    return mergedLearnings.filter((_, i) => !mergedIndices.has(i));
  } catch (error) {
    console.error(`[semanticDedup] Failed for ${fieldName}:`, error);
    return learnings; // Return unmodified on error
  }
}

/**
 * Apply learning decay to all brain arrays and move expired items to cold storage.
 * Called during memory cycles.
 */
export async function decayBrainLearnings(clientId: string): Promise<{
  decayed: number;
  movedToCold: number;
}> {
  const brain = await prisma.clientBrain.findUnique({ where: { clientId } });
  if (!brain) return { decayed: 0, movedToCold: 0 };

  const arrayFields = ["contentPillars", "creativeAngles", "topHooks", "winningPatterns", "losingPatterns", "strategicInsights"] as const;
  const coldStorage = safeParseJSON<Record<string, BrainLearning[]>>(brain.coldLearnings || "{}") || {};
  const data: Record<string, unknown> = {};
  let totalDecayed = 0;
  let totalCold = 0;

  for (const field of arrayFields) {
    const items = safeParseLearnings((brain as unknown as Record<string, string>)[field] || "[]");
    const decayed = items.map(applyDecay);

    // Separate: active (confidence >= 0.1) vs cold (below threshold)
    const active: BrainLearning[] = [];
    const cold: BrainLearning[] = [];
    for (const item of decayed) {
      if (item.confidence < 0.1) {
        cold.push(item);
        totalCold++;
      } else {
        active.push(item);
        if (item.confidence < (items.find((i) => i.text === item.text)?.confidence || 1)) {
          totalDecayed++;
        }
      }
    }

    if (cold.length > 0) {
      const existing = coldStorage[field] || [];
      coldStorage[field] = [...cold, ...existing].slice(0, 30); // Keep max 30 cold per field
    }

    data[field] = JSON.stringify(active);
  }

  data.coldLearnings = JSON.stringify(coldStorage);

  await prisma.clientBrain.update({
    where: { clientId },
    data,
  });

  if (totalDecayed > 0 || totalCold > 0) {
    console.log(`[decayBrainLearnings] Client ${clientId}: ${totalDecayed} decayed, ${totalCold} moved to cold storage`);
  }

  return { decayed: totalDecayed, movedToCold: totalCold };
}

/**
 * Smart merge for text fields: append new text, cap at max length.
 */
function mergeTextField(existing: string, incoming: string, maxLength: number): string {
  if (!incoming.trim()) return existing;
  if (!existing.trim()) return incoming.trim().substring(0, maxLength);

  const combined = `${incoming.trim()}\n${existing.trim()}`;
  return combined.substring(0, maxLength);
}

/**
 * Convert BrainLearning[] to plain text strings for prompt injection.
 * Filters out low-confidence items (< 0.15) to keep prompts clean.
 */
function learningsToStrings(learnings: BrainLearning[]): string[] {
  return learnings
    .filter((l) => l.confidence >= 0.15)
    .map((l) => l.text);
}

/**
 * Parse a JSON string into BrainLearning[], auto-migrating old string[] format.
 */
function safeParseLearnings(json: string): BrainLearning[] {
  try {
    const arr = JSON.parse(json);
    if (!Array.isArray(arr)) return [];
    return arr.map((item: string | BrainLearning) => migrateLearning(item));
  } catch {
    return [];
  }
}

function safeParseArray(json: string): string[] {
  try {
    const arr = JSON.parse(json);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function safeParseJSON<T>(json: string): T | null {
  try {
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}

function safeParseLogArray(json: string): { date: string; source: string; summary: string }[] {
  try {
    const arr = JSON.parse(json);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

// ── A/B Test Memory ──

/**
 * Record an A/B test result into the client brain's test memory.
 */
export async function recordTestResult(
  clientId: string,
  entry: ABTestMemoryEntry,
  source: EnrichmentSource = "creative_performance",
): Promise<void> {
  const brain = await prisma.clientBrain.findUnique({
    where: { clientId },
    select: { testMemory: true },
  });
  if (!brain) return;

  const memory = safeParseJSON<ABTestMemoryEntry[]>(brain.testMemory || "[]") || [];

  // Check for duplicate hypothesis (don't record the same test twice)
  const existingIdx = memory.findIndex(
    (m) => normalizeForDedup(m.hypothesis) === normalizeForDedup(entry.hypothesis),
  );
  if (existingIdx >= 0) {
    memory[existingIdx] = entry; // Update existing
  } else {
    memory.unshift(entry); // Add newest first
  }

  await prisma.clientBrain.update({
    where: { clientId },
    data: {
      testMemory: JSON.stringify(memory.slice(0, 30)),
    },
  });

  // Also enrich brain based on test result
  const enrichment: ClientBrainEnrichment = { source, sampleSize: Math.max(1, entry.sampleSize) };
  const praefix = source === "testrunde" ? "Testrunde" : "A/B-Test";
  if (entry.result === "CONFIRMED") {
    enrichment.winningPatterns = [`${praefix} bestaetigt: ${entry.learning}`];
  } else if (entry.result === "REJECTED") {
    enrichment.losingPatterns = [`${praefix} widerlegt: ${entry.learning}`];
  }
  if (enrichment.winningPatterns || enrichment.losingPatterns) {
    await enrichClientBrain(clientId, enrichment);
  }

  console.log(`[recordTestResult] Client ${clientId}: ${entry.hypothesis} → ${entry.result}`);
}

/**
 * Check if a hypothesis was already tested.
 * Returns the existing test result if found, null otherwise.
 */
export async function checkPreviousTests(
  clientId: string,
  hypothesis: string,
): Promise<ABTestMemoryEntry | null> {
  const brain = await prisma.clientBrain.findUnique({
    where: { clientId },
    select: { testMemory: true },
  });
  if (!brain) return null;

  const memory = safeParseJSON<ABTestMemoryEntry[]>(brain.testMemory || "[]") || [];
  const normalizedHypothesis = normalizeForDedup(hypothesis);

  return memory.find(
    (m) => normalizeForDedup(m.hypothesis) === normalizedHypothesis,
  ) || null;
}

/**
 * Enrich client brain with new data from any source.
 * Merges intelligently: deduplicates arrays with confidence scoring, caps lengths, logs enrichment.
 *
 * Called by: ai-service (after analysis, strategy, creatives), brain-orchestrator,
 * strategic-insights, ai-report, brain-chat, portal feedback.
 */
export async function enrichClientBrain(
  clientId: string,
  enrichment: ClientBrainEnrichment
): Promise<void> {
  // Load current brain (or use defaults)
  const current = await prisma.clientBrain.findUnique({ where: { clientId } });

  const data: Record<string, unknown> = {
    lastEnrichedAt: new Date(),
    brainSchemaVersion: 2, // Mark as v2 (BrainLearning format)
  };

  // ── Scalar fields: replace only if explicitly provided ──
  if (enrichment.coreOffer !== undefined) data.coreOffer = enrichment.coreOffer;
  if (enrichment.tone !== undefined) data.tone = enrichment.tone;
  if (enrichment.visualDirection !== undefined) data.visualDirection = enrichment.visualDirection;
  if (enrichment.positioning !== undefined) data.positioning = enrichment.positioning;
  if (enrichment.targetAudience !== undefined) data.targetAudience = enrichment.targetAudience;

  // ── Array fields: smart merge with confidence scoring ──
  const arrayFields: (keyof Pick<ClientBrainEnrichment, "contentPillars" | "creativeAngles" | "topHooks" | "winningPatterns" | "losingPatterns" | "strategicInsights">)[] = [
    "contentPillars", "creativeAngles", "topHooks", "winningPatterns", "losingPatterns", "strategicInsights",
  ];

  for (const field of arrayFields) {
    const incoming = enrichment[field];
    if (incoming && incoming.length > 0) {
      const existing = safeParseLearnings((current as unknown as Record<string, string> | null)?.[field] || "[]");
      const limit = ARRAY_LIMITS[field] || 15;
      data[field] = JSON.stringify(
        mergeArrayField(existing, incoming, limit, enrichment.source, enrichment.sampleSize || 1),
      );
    }
  }

  // ── Text fields: smart append ──
  if (enrichment.audienceInsights) {
    data.audienceInsights = mergeTextField(
      current?.audienceInsights || "", enrichment.audienceInsights, TEXT_MAX_LENGTH
    );
  }
  if (enrichment.productInsights) {
    data.productInsights = mergeTextField(
      current?.productInsights || "", enrichment.productInsights, TEXT_MAX_LENGTH
    );
  }

  // ── Enrichment log ──
  const log = safeParseLogArray(current?.enrichmentLog || "[]");
  log.unshift({
    date: new Date().toISOString(),
    source: enrichment.source,
    summary: buildEnrichmentSummary(enrichment),
  });
  // Keep last 50 log entries
  data.enrichmentLog = JSON.stringify(log.slice(0, 50));
  data.enrichmentCount = (current?.enrichmentCount || 0) + 1;

  await prisma.clientBrain.upsert({
    where: { clientId },
    create: { clientId, ...data },
    update: data,
  });
}

// ── Performance Feedback Loop ──

// ── Creative Attribute Classification ──

/**
 * Classify hook type from headline text.
 */
function classifyHookType(headline: string): string {
  const h = headline.toLowerCase();
  if (/\?/.test(h) || /wusstest|kennst|hast du|weisst/.test(h)) return "question";
  if (/\d+%|\d+ von \d+|\d+x|studie|statistik|beweis/.test(h)) return "statistic";
  if (/nie wieder|schluss mit|vergiss|stopp|hoer auf/.test(h)) return "bold_claim";
  if (/problem|fehler|falsch|schlecht|nervt|frustriert/.test(h)) return "problem";
  if (/\d+\.?\d*\s*(kunden|nutzer|frauen|maenner|personen|leute)|bewert|sterne|rezension/.test(h)) return "social_proof";
  if (/geheim|trick|hack|wenige wissen|überrasch|unglaublich/.test(h)) return "curiosity";
  return "unknown";
}

/**
 * Detect if creative contains an offer signal.
 */
function hasOfferSignal(primaryText: string, cta: string): boolean {
  const combined = `${primaryText} ${cta}`.toLowerCase();
  return /rabatt|%\s*off|gratis|kostenlos|gutschein|angebot|sale|spar|aktion|code|versandkostenfrei|free shipping|bogo|2\s*for|deal/.test(combined);
}

interface PerformanceCreative {
  headline: string;
  hookType: string;
  layoutType: string;
  visualType: string;
  hasOffer: boolean;
  funnelStage: string;
  pillar: string;
  roas: number;
  ctr: number;
  cpa: number;
  thumbStopRate: number;
  frequency: number;
  spend: number;
  qualityRanking: string | null;
  isFatigued: boolean;
}

/**
 * Auto-enrich client brain from performance data.
 * Called after SYNC_PERFORMANCE.
 *
 * NOT raw metrics — extracts CREATIVE PATTERNS connected to performance:
 * 1. Classify each creative (hook type, layout, visual, offer, funnel)
 * 2. Separate winners vs. losers by ROAS
 * 3. Aggregate: which patterns appear most in winners vs. losers
 * 4. Detect fatigue: high frequency + declining performance
 * 5. Write pattern summary (not raw data) into ClientBrain
 */
export async function autoEnrichFromPerformance(clientId: string): Promise<{ enriched: boolean; reason?: string }> {
  try {
    // Load ALL creatives with real spend (minimum 5 EUR to filter noise)
    const allPerf = await prisma.adPerformance.findMany({
      where: { clientId, spend: { gt: 5 } },
      orderBy: { importedAt: "desc" },
      take: 50,
      include: {
        creative: {
          select: {
            headline: true, primaryText: true, pillar: true,
            callToAction: true, format: true, mediaType: true,
            funnelStage: true,
          },
        },
      },
    });

    if (allPerf.length < 5) {
      return { enriched: false, reason: "Nicht genug Performance-Daten (min. 5 Ads mit Spend > 5 EUR)" };
    }

    // ── Step 1: Classify each creative ──
    const classified: PerformanceCreative[] = allPerf.map((p) => {
      const cpa = p.conversions > 0 ? p.spend / p.conversions : 999;
      return {
        headline: p.creative.headline,
        hookType: classifyHookType(p.creative.headline),
        layoutType: p.creative.format || "unknown",
        visualType: p.creative.mediaType || "image",
        hasOffer: hasOfferSignal(p.creative.primaryText, p.creative.callToAction),
        funnelStage: p.creative.funnelStage || "unknown",
        pillar: p.creative.pillar || "unknown",
        roas: p.roas,
        ctr: p.ctr,
        cpa,
        thumbStopRate: p.thumbStopRate,
        frequency: p.frequency || 0,
        spend: p.spend,
        qualityRanking: p.qualityRanking,
        isFatigued: (p.frequency || 0) > 3.0 && p.ctr < 0.01,
      };
    });

    // ── Step 2: Separate winners vs losers (top/bottom 30%) ──
    const sorted = [...classified].sort((a, b) => b.roas - a.roas);
    const topN = Math.max(3, Math.ceil(sorted.length * 0.3));
    const bottomN = Math.max(3, Math.ceil(sorted.length * 0.3));
    const winners = sorted.slice(0, topN);
    const losers = sorted.slice(-bottomN);
    const fatigued = classified.filter((c) => c.isFatigued);

    // ── Step 3: Aggregate patterns ──
    function countPatterns(creatives: PerformanceCreative[]): Record<string, number> {
      const counts: Record<string, number> = {};
      for (const c of creatives) {
        for (const k of [
          `hook:${c.hookType}`, `layout:${c.layoutType}`, `visual:${c.visualType}`,
          `offer:${c.hasOffer ? "ja" : "nein"}`, `funnel:${c.funnelStage}`, `pillar:${c.pillar}`,
        ]) {
          counts[k] = (counts[k] || 0) + 1;
        }
      }
      return counts;
    }

    const winCounts = countPatterns(winners);
    const loseCounts = countPatterns(losers);

    function topEntries(patterns: Record<string, number>, prefix: string, n: number): string[] {
      return Object.entries(patterns)
        .filter(([k]) => k.startsWith(prefix))
        .sort((a, b) => b[1] - a[1])
        .slice(0, n)
        .map(([k, v]) => `${k.split(":")[1]} (${v}x)`);
    }

    // ── Step 4: Build human-readable pattern summaries ──
    const avgWinRoas = winners.reduce((s, w) => s + w.roas, 0) / winners.length;
    const avgWinCtr = winners.reduce((s, w) => s + w.ctr, 0) / winners.length;
    const avgLoseRoas = losers.reduce((s, l) => s + l.roas, 0) / losers.length;
    const avgLoseCtr = losers.reduce((s, l) => s + l.ctr, 0) / losers.length;

    const winningPatterns: string[] = [];
    const winHooks = topEntries(winCounts, "hook:", 3);
    const winFormats = topEntries(winCounts, "layout:", 2);
    const winVisuals = topEntries(winCounts, "visual:", 2);
    const winFunnels = topEntries(winCounts, "funnel:", 2);

    winningPatterns.push(`WINNER-PROFIL (Top ${topN}, ROAS Avg ${avgWinRoas.toFixed(2)}, CTR Avg ${(avgWinCtr * 100).toFixed(2)}%)`);
    if (winHooks.length > 0) winningPatterns.push(`Beste Hook-Typen: ${winHooks.join(", ")}`);
    if (winFormats.length > 0) winningPatterns.push(`Beste Formate: ${winFormats.join(", ")}`);
    if (winVisuals.length > 0) winningPatterns.push(`Beste Visual-Typen: ${winVisuals.join(", ")}`);
    if (winFunnels.length > 0) winningPatterns.push(`Beste Funnel-Stufen: ${winFunnels.join(", ")}`);

    const offerWinRate = (winCounts["offer:ja"] || 0) / winners.length;
    if (offerWinRate > 0.5) {
      winningPatterns.push(`Offers performen stark: ${Math.round(offerWinRate * 100)}% der Winner haben ein Angebot`);
    } else if (offerWinRate < 0.2) {
      winningPatterns.push(`Winner brauchen kein Offer: Nur ${Math.round(offerWinRate * 100)}% haben eins`);
    }

    // Winning hooks (actual headlines from top performers)
    const winningHooks = winners.slice(0, 5).map((w) => w.headline).filter(Boolean);

    // Losing patterns
    const losingPatterns: string[] = [];
    const loseHooks = topEntries(loseCounts, "hook:", 3);
    const loseFormats = topEntries(loseCounts, "layout:", 2);

    losingPatterns.push(`LOSER-PROFIL (Bottom ${bottomN}, ROAS Avg ${avgLoseRoas.toFixed(2)}, CTR Avg ${(avgLoseCtr * 100).toFixed(2)}%)`);
    if (loseHooks.length > 0) losingPatterns.push(`Schlechteste Hook-Typen: ${loseHooks.join(", ")}`);
    if (loseFormats.length > 0) losingPatterns.push(`Schlechteste Formate: ${loseFormats.join(", ")}`);

    // ── Step 5: Fatigue detection ──
    if (fatigued.length > 0) {
      const fatigueSummary = fatigued
        .slice(0, 3)
        .map((f) => `"${f.headline.substring(0, 40)}" (Freq ${f.frequency.toFixed(1)})`)
        .join(", ");
      losingPatterns.push(`FATIGUE-WARNUNG: ${fatigued.length} Ads mit Frequency > 3.0 und CTR < 1%: ${fatigueSummary}`);
    }

    // ── Step 6: Strategic cross-pattern insights ──
    const strategicInsights: string[] = [];
    const winTopHook = Object.entries(winCounts).filter(([k]) => k.startsWith("hook:")).sort((a, b) => b[1] - a[1])[0];
    const loseTopHook = Object.entries(loseCounts).filter(([k]) => k.startsWith("hook:")).sort((a, b) => b[1] - a[1])[0];
    if (winTopHook && loseTopHook && winTopHook[0] !== loseTopHook[0]) {
      strategicInsights.push(`Hook-Insight: "${winTopHook[0].split(":")[1]}" dominiert bei Winnern, "${loseTopHook[0].split(":")[1]}" bei Losern`);
    }
    if (fatigued.length >= 3) {
      strategicInsights.push(`Fatigue-Warnung: ${fatigued.length} Ads brauchen Creative-Refresh`);
    }

    // Performance summary
    const totalSpend = classified.reduce((s, c) => s + c.spend, 0);
    const productInsights = `Pattern-Analyse (${classified.length} Ads, ${totalSpend.toFixed(0)} EUR): Winner ROAS ${avgWinRoas.toFixed(2)} vs Loser ROAS ${avgLoseRoas.toFixed(2)}. ${fatigued.length > 0 ? `${fatigued.length} Ads fatigued.` : "Keine Fatigue."}`;

    // ── Step 7: Write to brain ──
    await enrichClientBrain(clientId, {
      source: "creative_performance",
      topHooks: winningHooks,
      winningPatterns,
      losingPatterns,
      strategicInsights,
      productInsights,
    });

    console.log(`[autoEnrichFromPerformance] Client ${clientId}: ${classified.length} Ads analysiert, ${winners.length} Winner, ${losers.length} Loser, ${fatigued.length} fatigued`);
    return { enriched: true };
  } catch (error) {
    console.error(`[autoEnrichFromPerformance] Failed for client ${clientId}:`, error);
    return { enriched: false, reason: error instanceof Error ? error.message : "Unknown error" };
  }
}

function buildEnrichmentSummary(enrichment: ClientBrainEnrichment): string {
  const parts: string[] = [];
  if (enrichment.coreOffer) parts.push("coreOffer updated");
  if (enrichment.tone) parts.push("tone updated");
  if (enrichment.positioning) parts.push("positioning updated");
  if (enrichment.contentPillars?.length) parts.push(`+${enrichment.contentPillars.length} pillars`);
  if (enrichment.creativeAngles?.length) parts.push(`+${enrichment.creativeAngles.length} angles`);
  if (enrichment.topHooks?.length) parts.push(`+${enrichment.topHooks.length} hooks`);
  if (enrichment.winningPatterns?.length) parts.push(`+${enrichment.winningPatterns.length} winning`);
  if (enrichment.losingPatterns?.length) parts.push(`+${enrichment.losingPatterns.length} losing`);
  if (enrichment.strategicInsights?.length) parts.push(`+${enrichment.strategicInsights.length} insights`);
  if (enrichment.audienceInsights) parts.push("audience updated");
  if (enrichment.productInsights) parts.push("products updated");
  return parts.join(", ") || "minor update";
}

// ── Operational Brain ──

export interface OperationalStatus {
  needsApproval: Array<{ id: string; headline: string; format: string; daysSinceRequest: number }>;
  atRisk: Array<{ id: string; headline: string; hoursUntilScheduled: number }>;
  readyForUpload: Array<{ id: string; headline: string; scheduledDate: string }>;
  needsIteration: Array<{ id: string; headline: string; commentCount: number }>;
  calendarGaps: string[]; // Dates with no scheduled creatives in next 14 days
  liveCount: number;
  nextActions: string[];
}

/**
 * Get operational status for a client.
 * Used by Brain Chat (operational context) and Creative Tab (strategist panel).
 *
 * 3 roles:
 * - Analytical: what exists, what performs, what's missing
 * - Operational: what needs approval, what's at risk, next actions
 * - Presentation: formatted for agency or client tone
 */
export async function getOperationalStatus(clientId: string): Promise<OperationalStatus> {
  const now = new Date();

  const allCreatives = await prisma.generatedCreative.findMany({
    where: {
      OR: [
        { clientId },
        { batch: { clientId } },
      ],
      status: { not: "GENERATING" },
    },
    select: {
      id: true, headline: true, format: true, scheduledDate: true,
      approvalStatus: true, uploadStatus: true, lifecycleStatus: true,
      approvalRequestedAt: true,
      _count: { select: { comments: true } },
    },
  });

  // Needs approval (pending_client)
  const needsApproval = allCreatives
    .filter((c) => c.approvalStatus === "pending_client")
    .map((c) => ({
      id: c.id,
      headline: c.headline || c.format,
      format: c.format,
      daysSinceRequest: c.approvalRequestedAt
        ? Math.floor((now.getTime() - new Date(c.approvalRequestedAt).getTime()) / (1000 * 60 * 60 * 24))
        : 0,
    }));

  // At risk (scheduled < 24h, not approved)
  const in24h = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const atRisk = allCreatives
    .filter((c) => c.scheduledDate && new Date(c.scheduledDate) <= in24h && c.approvalStatus !== "approved" && new Date(c.scheduledDate) > now)
    .map((c) => ({
      id: c.id,
      headline: c.headline || c.format,
      hoursUntilScheduled: Math.round((new Date(c.scheduledDate!).getTime() - now.getTime()) / (1000 * 60 * 60)),
    }));

  // Ready for upload (approved + scheduled)
  const readyForUpload = allCreatives
    .filter((c) => c.approvalStatus === "approved" && c.scheduledDate && c.uploadStatus !== "published")
    .map((c) => ({
      id: c.id,
      headline: c.headline || c.format,
      scheduledDate: c.scheduledDate!.toISOString(),
    }));

  // Needs iteration (changes_requested)
  const needsIteration = allCreatives
    .filter((c) => c.approvalStatus === "changes_requested")
    .map((c) => ({
      id: c.id,
      headline: c.headline || c.format,
      commentCount: c._count.comments,
    }));

  // Calendar gaps (next 14 days without scheduled creatives)
  const calendarGaps: string[] = [];
  for (let i = 0; i < 14; i++) {
    const day = new Date(now);
    day.setDate(now.getDate() + i);
    // Skip weekends
    if (day.getDay() === 0 || day.getDay() === 6) continue;
    const dayStr = day.toISOString().split("T")[0];
    const hasCreative = allCreatives.some((c) => {
      if (!c.scheduledDate) return false;
      return new Date(c.scheduledDate).toISOString().split("T")[0] === dayStr;
    });
    if (!hasCreative) calendarGaps.push(dayStr);
  }

  // Live count
  const liveCount = allCreatives.filter((c) => c.uploadStatus === "published" || c.lifecycleStatus === "live").length;

  // Next actions (prioritized)
  const nextActions: string[] = [];
  if (atRisk.length > 0) {
    nextActions.push(`DRINGEND: ${atRisk.length} Creative${atRisk.length > 1 ? "s" : ""} ohne Freigabe — Upload in < 24h`);
  }
  if (needsIteration.length > 0) {
    nextActions.push(`${needsIteration.length} Creative${needsIteration.length > 1 ? "s" : ""} brauchen Überarbeitung (Kunde hat Änderungen angefordert)`);
  }
  if (needsApproval.length > 0) {
    const overdue = needsApproval.filter((c) => c.daysSinceRequest > 2);
    if (overdue.length > 0) {
      nextActions.push(`${overdue.length} Freigaben überfällig (> 2 Tage)`);
    } else {
      nextActions.push(`${needsApproval.length} Creatives warten auf Kundenfreigabe`);
    }
  }
  if (calendarGaps.length > 3) {
    nextActions.push(`${calendarGaps.length} Tage ohne geplante Creatives in den nächsten 2 Wochen`);
  }
  if (readyForUpload.length > 0) {
    nextActions.push(`${readyForUpload.length} Creatives bereit zum Upload`);
  }
  if (allCreatives.length < 5) {
    nextActions.push("Weniger als 5 Creatives — mehr Variationen empfohlen");
  }

  return {
    needsApproval,
    atRisk,
    readyForUpload,
    needsIteration,
    calendarGaps,
    liveCount,
    nextActions,
  };
}

/**
 * Build operational context string for Brain Chat.
 */
export async function buildOperationalContext(clientId: string): Promise<string> {
  try {
    const ops = await getOperationalStatus(clientId);
    const parts: string[] = ["=== OPERATIVER STATUS ==="];

    if (ops.nextActions.length > 0) {
      parts.push(`Nächste Aktionen:\n${ops.nextActions.map((a, i) => `${i + 1}. ${a}`).join("\n")}`);
    }
    if (ops.liveCount > 0) {
      parts.push(`Live Ads: ${ops.liveCount}`);
    }
    if (ops.atRisk.length > 0) {
      parts.push(`AT RISK: ${ops.atRisk.map((r) => `"${r.headline}" (${r.hoursUntilScheduled}h)`).join(", ")}`);
    }
    if (ops.calendarGaps.length > 0) {
      parts.push(`Kalender-Lücken: ${ops.calendarGaps.slice(0, 5).join(", ")}${ops.calendarGaps.length > 5 ? ` (+${ops.calendarGaps.length - 5} weitere)` : ""}`);
    }

    return parts.join("\n");
  } catch {
    return "";
  }
}

// ── Prompt Builder ──

function buildUnifiedPrompt(
  global: GlobalBrainData,
  industry: IndustryBrainData | null,
  client: ClientBrainData
): string {
  const sections: string[] = [];

  // Layer 1: Global
  sections.push(`=== GLOBAL INTELLIGENCE ===`);
  if (global.topHooks.length > 0) {
    sections.push(`Top-performende Hooks (plattformweit): ${global.topHooks.slice(0, 5).join(" | ")}`);
  }
  if (global.winningPatterns.length > 0) {
    sections.push(`Bewährte Ad-Patterns: ${global.winningPatterns.slice(0, 5).join(" | ")}`);
  }
  if (global.generalInsights.length > 0) {
    sections.push(`Allgemeine Insights: ${global.generalInsights.slice(0, 3).join(" | ")}`);
  }

  // Layer 2: Industry
  if (industry) {
    sections.push(`\n=== BRANCHEN-INTELLIGENCE ===`);
    const hooks = industry.topHooks || industry.commonHooks;
    if (hooks && hooks.length > 0) {
      sections.push(`Branchen-Hooks: ${hooks.slice(0, 7).join(" | ")}`);
    }
    if (industry.commonOffers.length > 0) {
      sections.push(`Typische Angebote: ${industry.commonOffers.slice(0, 5).join(" | ")}`);
    }
    if (industry.visualPatterns.length > 0) {
      sections.push(`Visuelle Muster: ${industry.visualPatterns.slice(0, 5).join(" | ")}`);
    }
    if (industry.winningAdFormats && industry.winningAdFormats.length > 0) {
      sections.push(`Beste Ad-Formate: ${industry.winningAdFormats.slice(0, 5).join(" | ")}`);
    }
    if (industry.psychologicalTriggers && industry.psychologicalTriggers.length > 0) {
      sections.push(`Psychologische Trigger: ${industry.psychologicalTriggers.slice(0, 5).join(" | ")}`);
    }
    if (industry.creativeDosDonts && industry.creativeDosDonts.length > 0) {
      const dodonts = industry.creativeDosDonts.slice(0, 3).map((dd) => `DO: ${dd.do} / DONT: ${dd.dont}`);
      sections.push(`Creative-Regeln: ${dodonts.join(" | ")}`);
    }
    if (industry.benchmarks) {
      sections.push(`Benchmarks: CTR ${industry.benchmarks.avgCtr}, CPC ${industry.benchmarks.avgCpc}, ROAS ${industry.benchmarks.avgRoas}`);
    }
  }

  // Layer 3: Client
  sections.push(`\n=== KUNDEN-INTELLIGENCE ===`);
  if (client.coreOffer) sections.push(`Kernangebot: ${client.coreOffer}`);
  if (client.positioning) sections.push(`Positionierung: ${client.positioning}`);
  if (client.tone) sections.push(`Tonalität: ${client.tone}`);
  if (client.visualDirection) sections.push(`Visuelle Richtung: ${client.visualDirection}`);
  if (client.targetAudience) sections.push(`Zielgruppe: ${client.targetAudience}`);
  if (client.contentPillars.length > 0) {
    sections.push(`Content-Pillars: ${client.contentPillars.slice(0, 7).join(" | ")}`);
  }
  if (client.creativeAngles.length > 0) {
    sections.push(`Creative-Angles: ${client.creativeAngles.slice(0, 7).join(" | ")}`);
  }
  if (client.topHooks.length > 0) {
    sections.push(`Beste Kunden-Hooks: ${client.topHooks.slice(0, 7).join(" | ")}`);
  }
  if (client.winningPatterns.length > 0) {
    sections.push(`Was funktioniert: ${client.winningPatterns.slice(0, 5).join(" | ")}`);
  }
  if (client.losingPatterns.length > 0) {
    sections.push(`Was NICHT funktioniert: ${client.losingPatterns.slice(0, 5).join(" | ")}`);
  }
  if (client.audienceInsights) sections.push(`Zielgruppen-Insights: ${client.audienceInsights}`);
  if (client.productInsights) sections.push(`Produkt-Insights: ${client.productInsights}`);
  if (client.strategicInsights.length > 0) {
    sections.push(`Strategische Learnings: ${client.strategicInsights.slice(0, 5).join(" | ")}`);
  }

  return sections.join("\n");
}

// ── Helpers ──

async function resolveAgencyIdForClient(clientId: string): Promise<string> {
  const client = await prisma.client.findUnique({
    where: { id: clientId },
    select: { agencyId: true },
  });
  if (!client) throw new Error(`Client ${clientId} not found`);
  return client.agencyId;
}

// ── Default Data ──

const DEFAULT_GLOBAL_BRAIN: GlobalBrainData = {
  topHooks: [
    "Wusstest du, dass...?",
    "Das ändert alles.",
    "Stop scrolling — das musst du sehen.",
    "Die meisten machen diesen Fehler.",
    "In 30 Tagen komplett verändert.",
  ],
  winningPatterns: [
    "Problem → Agitation → Solution (PAS)",
    "Before/After Transformation",
    "Social Proof + Urgency",
    "Benefit-first Headline + Visual Proof",
    "Listicle: 3 Gründe warum...",
  ],
  generalInsights: [
    "Kurze, emotionale Headlines performen 40% besser als lange.",
    "UGC-Style Creatives haben 2x höhere CTR als polierte Studio-Shots.",
    "Video Ads unter 15s haben die beste Completion Rate.",
  ],
  adFormats: [
    { format: "Single Image (1080x1080)", avgCtr: "1.2%", bestFor: "Product Showcase, Offers" },
    { format: "Carousel (1080x1080)", avgCtr: "1.5%", bestFor: "Multi-Product, Storytelling" },
    { format: "Reels/Story (1080x1920)", avgCtr: "1.8%", bestFor: "Engagement, Awareness" },
  ],
};
