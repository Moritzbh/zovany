/**
 * Context Relevance Engine
 *
 * Replaces static context blocks with dynamic, relevance-based selection.
 * Before every Gemini call, evaluates which context sources are actually
 * relevant to the user's message and mode.
 *
 * Architecture: Heuristics-first, modular, extendable.
 * No embeddings yet — keyword + intent matching is fast and sufficient.
 *
 * Reusable by: Brain Chat, AI Reports, AI Strategic Insights.
 */

import { prisma } from "@/lib/prisma";
import { getUnifiedContext } from "@/services/intelligence-layer";
import { getAnalysisContext } from "@/services/analysis-post-processor";
import type { BrainChatMode } from "@/services/brain-chat";

// ── Types ──

export type ContextSource =
  | "client_brain"
  | "industry_brain"
  | "global_brain"
  | "compressed_data"
  | "styleguide"
  | "competitors"
  | "market"
  | "strategy"
  | "products"
  | "performance"
  | "campaigns"
  | "trends";

export interface RelevanceResult {
  selectedSources: ContextSource[];
  reasoning: string[];
  assembledContext: {
    brain: string;
    analysis: string;
    strategy: string;
    products: string;
    performance: string;
    campaigns: string;
    trends: string;
  };
  estimatedTokenWeight: number;
}

export type Intent =
  | "product_question"
  | "creative_request"
  | "performance_question"
  | "campaign_question"
  | "brand_style_question"
  | "competitor_question"
  | "market_question"
  | "strategy_question"
  | "trend_question"
  | "general_question"
  | "report_request";

// ── Main Entry Point ──

export async function buildRelevantContext(params: {
  clientId: string;
  mode: BrainChatMode;
  userMessage: string;
  conversationHistory?: Array<{ role: string; content: string }>;
}): Promise<RelevanceResult> {
  const { clientId, mode, userMessage, conversationHistory } = params;

  // Step 1: Detect intent from message + history
  const intents = detectIntents(userMessage, conversationHistory);

  // Step 2: Score each context source
  const scores = scoreContextSources(intents, mode);

  // Step 3: Select sources above threshold
  const selected = selectSources(scores);

  // Step 3.5: Mode-critical sources — always include these regardless of scoring
  const modeCriticalSources: Partial<Record<BrainChatMode, ContextSource[]>> = {
    strategy: ["strategy", "client_brain"],
    creative: ["products", "client_brain", "styleguide"],
    performance: ["performance", "campaigns", "client_brain"],
    report: ["performance", "campaigns", "strategy"],
  };
  const criticals = modeCriticalSources[mode] || [];
  for (const source of criticals) {
    if (!selected.includes(source)) {
      selected.push(source);
    }
  }

  // Step 4: Load selected data
  const assembled = await loadContextData(clientId, selected);

  // Step 5: Apply size guardrails
  const trimmed = applyGuardrails(assembled, selected);

  // Step 6: Build reasoning log
  const reasoning = buildReasoning(intents, scores, selected);

  const estimatedTokenWeight = Math.ceil(
    Object.values(trimmed).reduce((sum, v) => sum + v.length, 0) / 4
  );

  return {
    selectedSources: selected,
    reasoning,
    assembledContext: trimmed,
    estimatedTokenWeight,
  };
}

// ── Intent Detection (Heuristics) ──

const INTENT_PATTERNS: Record<Intent, RegExp[]> = {
  product_question: [
    /produkt/i, /shop/i, /artikel/i, /bestsel/i, /katalog/i, /preis/i,
    /sortiment/i, /kollektion/i, /angebot/i, /verfügbar/i, /lager/i,
    /product/i, /item/i, /sku/i,
  ],
  creative_request: [
    /creative/i, /ad[\s-]?text/i, /hook/i, /headline/i, /anzeige/i,
    /bild/i, /visual/i, /copy/i, /angle/i, /werbung/i, /banner/i,
    /carousel/i, /reel/i, /story/i, /post/i, /content/i, /format/i,
  ],
  performance_question: [
    /performance/i, /ctr/i, /cpc/i, /roas/i, /conversion/i,
    /klick/i, /impression/i, /spend/i, /budget/i, /kosten/i,
    /ergebnis/i, /metrik/i, /kpi/i, /optimier/i, /skalier/i,
  ],
  campaign_question: [
    // Direct terms
    /kampagne/i, /campaign/i, /ad[\s-]?set/i, /anzeigengruppe/i,
    // Meta Ads / account references
    /ads[\s-]?account/i, /ads[\s-]?konto/i, /werbekonto/i, /ad[\s-]?account/i,
    /meta[\s-]?ads/i, /facebook[\s-]?ads/i,
    // Status / management questions
    /aktiv.*(?:anzeige|werbung|schalt)/i, /lauf.*(?:anzeige|werbung|schalt)/i,
    /pausiert/i, /paused/i, /gestoppt/i, /inaktiv/i,
    /geschalt/i, /live[\s-]?(?:gehen|geschalt|ads|anzeig)/i,
    /ausgespielt/i, /auslieferung/i, /delivery/i,
    // Implicit campaign questions (circumscribed)
    /was[\s ](?:läuft|laufen|ist aktiv|wird geschalt)/i,
    /welche[\s ](?:ads|anzeigen|werbung)/i,
    /was[\s ](?:haben wir|habt ihr|habe ich)[\s ](?:gerade|aktuell|momentan)/i,
    /gerade[\s ](?:online|aktiv|live)/i,
    /aktuell[\s ](?:online|aktiv|live|geschalt)/i,
    /(?:auf|im|in dem)[\s ](?:account|konto)/i,
  ],
  brand_style_question: [
    /marke/i, /brand/i, /styleguide/i, /farbe/i, /color/i,
    /font/i, /schrift/i, /tonalität/i, /tone/i, /stimme/i,
    /identität/i, /visuell/i, /logo/i, /design/i, /ästhetik/i,
  ],
  competitor_question: [
    /wettbewerb/i, /konkurrenz/i, /competitor/i, /vergleich/i,
    /mitbewerb/i, /marktposit/i, /differenzier/i, /abgrenz/i,
  ],
  market_question: [
    /markt/i, /market/i, /trend/i, /branche/i, /industry/i,
    /zielgrupp/i, /segment/i, /demografi/i, /chance/i, /risik/i,
  ],
  strategy_question: [
    /strategi/i, /plan/i, /ziel/i, /goal/i, /pillar/i,
    /kanal/i, /channel/i, /frequenz/i, /kalender/i, /roadmap/i,
  ],
  trend_question: [
    /trend/i, /aktuell/i, /neu/i, /saisonal/i, /seasonal/i,
    /viral/i, /hype/i, /bewegung/i, /entwicklung/i,
  ],
  general_question: [
    /was/i, /wie/i, /warum/i, /erkläre/i, /zusammenfas/i,
    /überblick/i, /übersicht/i, /allgemein/i, /status/i,
  ],
  report_request: [
    /report/i, /bericht/i, /zusammenfass/i, /summary/i,
    /auswert/i, /analyse/i, /überblick/i, /dashboard/i,
  ],
};

function detectIntents(
  message: string,
  history?: Array<{ role: string; content: string }>,
): Intent[] {
  const intents: Array<{ intent: Intent; score: number }> = [];

  // Combine current message with recent history for better detection
  const contextText = [
    message,
    ...(history || []).slice(-3).map((h) => h.content),
  ].join(" ");

  for (const [intent, patterns] of Object.entries(INTENT_PATTERNS) as Array<[Intent, RegExp[]]>) {
    const matchCount = patterns.filter((p) => p.test(contextText)).length;
    if (matchCount > 0) {
      intents.push({ intent, score: matchCount });
    }
  }

  // Sort by score, return top intents
  intents.sort((a, b) => b.score - a.score);

  // Always include at least "general_question"
  const result = intents.slice(0, 3).map((i) => i.intent);
  if (result.length === 0) result.push("general_question");

  return result;
}

// ── Source Scoring ──

// Base priority per mode (which sources are important by default)
const MODE_BASE_SCORES: Record<BrainChatMode, Partial<Record<ContextSource, number>>> = {
  general: {
    client_brain: 0.8, industry_brain: 0.5, global_brain: 0.3,
    compressed_data: 0.4, styleguide: 0.3, strategy: 0.3, products: 0.3, campaigns: 0.3,
  },
  strategy: {
    client_brain: 0.7, industry_brain: 0.6, global_brain: 0.4,
    strategy: 0.9, market: 0.7, competitors: 0.6, compressed_data: 0.4,
  },
  creative: {
    client_brain: 0.8, industry_brain: 0.8, global_brain: 0.6,
    strategy: 0.7, products: 0.7, trends: 0.6, styleguide: 0.5,
  },
  performance: {
    performance: 0.9, campaigns: 0.7, client_brain: 0.5, strategy: 0.5,
    industry_brain: 0.4, market: 0.3,
  },
  report: {
    performance: 0.8, campaigns: 0.7, strategy: 0.7, client_brain: 0.6,
    market: 0.5, competitors: 0.4, products: 0.4,
  },
  insights: {
    client_brain: 0.7, industry_brain: 0.6, market: 0.7,
    strategy: 0.6, performance: 0.6, competitors: 0.5, trends: 0.5,
  },
};

// Intent → source boost mapping
const INTENT_BOOSTS: Record<Intent, Partial<Record<ContextSource, number>>> = {
  product_question: { products: 0.5, client_brain: 0.2, compressed_data: 0.2 },
  creative_request: { strategy: 0.3, industry_brain: 0.3, global_brain: 0.2, trends: 0.3, styleguide: 0.2 },
  performance_question: { performance: 0.5, campaigns: 0.3, strategy: 0.2 },
  campaign_question: { campaigns: 0.6, performance: 0.3, strategy: 0.2 },
  brand_style_question: { styleguide: 0.5, client_brain: 0.3, compressed_data: 0.2 },
  competitor_question: { competitors: 0.5, market: 0.3, industry_brain: 0.2 },
  market_question: { market: 0.5, competitors: 0.2, industry_brain: 0.3, trends: 0.2 },
  strategy_question: { strategy: 0.5, client_brain: 0.2, market: 0.2 },
  trend_question: { trends: 0.5, industry_brain: 0.3, global_brain: 0.2 },
  general_question: { client_brain: 0.2, compressed_data: 0.1 },
  report_request: { performance: 0.3, strategy: 0.3, client_brain: 0.2, products: 0.2 },
};

interface ScoredSource {
  source: ContextSource;
  score: number;
}

function scoreContextSources(intents: Intent[], mode: BrainChatMode): ScoredSource[] {
  const scores = new Map<ContextSource, number>();

  // Initialize with mode base scores
  const baseScores = MODE_BASE_SCORES[mode] || MODE_BASE_SCORES.general;
  for (const [source, score] of Object.entries(baseScores)) {
    scores.set(source as ContextSource, score);
  }

  // Apply intent boosts
  for (const intent of intents) {
    const boosts = INTENT_BOOSTS[intent];
    if (boosts) {
      for (const [source, boost] of Object.entries(boosts)) {
        const current = scores.get(source as ContextSource) || 0;
        scores.set(source as ContextSource, Math.min(current + boost, 1.0));
      }
    }
  }

  return Array.from(scores.entries())
    .map(([source, score]) => ({ source, score }))
    .sort((a, b) => b.score - a.score);
}

const SELECTION_THRESHOLD = 0.3;
const MAX_SOURCES = 7;

function selectSources(scored: ScoredSource[]): ContextSource[] {
  return scored
    .filter((s) => s.score >= SELECTION_THRESHOLD)
    .slice(0, MAX_SOURCES)
    .map((s) => s.source);
}

// ── Data Loading ──

interface RawContextData {
  brain: string;
  analysis: string;
  strategy: string;
  products: string;
  performance: string;
  campaigns: string;
  trends: string;
}

async function loadContextData(
  clientId: string,
  sources: ContextSource[],
): Promise<RawContextData> {
  const data: RawContextData = {
    brain: "",
    analysis: "",
    strategy: "",
    products: "",
    performance: "",
    campaigns: "",
    trends: "",
  };

  const needsBrain = sources.some((s) =>
    ["client_brain", "industry_brain", "global_brain"].includes(s)
  );
  const needsAnalysis = sources.some((s) =>
    ["styleguide", "competitors", "market", "compressed_data"].includes(s)
  );

  // Parallel loading
  const promises: Promise<void>[] = [];

  if (needsBrain) {
    promises.push(
      getUnifiedContext(clientId)
        .then((ctx) => {
          const parts: string[] = [];
          if (sources.includes("global_brain") && ctx.prompt.includes("GLOBAL")) {
            parts.push(ctx.prompt.split("=== BRANCHEN")[0].trim());
          }
          if (sources.includes("industry_brain") && ctx.prompt.includes("BRANCHEN")) {
            const industryMatch = ctx.prompt.match(/=== BRANCHEN-INTELLIGENCE ===([\s\S]*?)(?:=== KUNDEN|$)/);
            if (industryMatch) parts.push(`=== BRANCHEN-INTELLIGENCE ===${industryMatch[1].trim()}`);
          }
          if (sources.includes("client_brain") && ctx.prompt.includes("KUNDEN")) {
            const clientMatch = ctx.prompt.match(/=== KUNDEN-INTELLIGENCE ===([\s\S]*?)$/);
            if (clientMatch) parts.push(`=== KUNDEN-INTELLIGENCE ===${clientMatch[1].trim()}`);
          }
          data.brain = parts.length > 0 ? parts.join("\n\n") : ctx.prompt;
        })
        .catch((err) => {
          console.error(`[BrainChat] Error loading brain context for client ${clientId}:`, err);
        }),
    );

    // Also load ClientBrainSummary (compressed AI-generated learnings)
    if (sources.includes("client_brain")) {
      promises.push(
        prisma.clientBrainSummary
          .findFirst({
            where: { clientId },
            orderBy: { updatedAt: "desc" },
            select: { performanceSummary: true, creativeLearnings: true, audienceInsights: true },
          })
          .then((summary) => {
            if (!summary) return;
            const parts: string[] = [`=== KUNDEN-LEARNINGS (KI-Analyse) ===`];
            if (summary.performanceSummary) parts.push(`Performance: ${summary.performanceSummary}`);
            if (summary.creativeLearnings) parts.push(`Creative-Learnings: ${summary.creativeLearnings}`);
            if (summary.audienceInsights) parts.push(`Zielgruppen-Insights: ${summary.audienceInsights}`);
            if (parts.length > 1) {
              data.brain += `\n\n${parts.join("\n")}`;
            }
          })
          .catch(() => {}),
      );
    }
  }

  // Always load operational context (lightweight, high value)
  promises.push(
    import("@/services/intelligence-layer")
      .then(({ buildOperationalContext }) => buildOperationalContext(clientId))
      .then((opsContext) => {
        if (opsContext) {
          data.brain += (data.brain ? "\n\n" : "") + opsContext;
        }
      })
      .catch(() => {}),
  );

  if (needsAnalysis) {
    promises.push(
      getAnalysisContext(clientId)
        .then((ctx) => {
          const parts: string[] = [];
          if (sources.includes("styleguide") && ctx.styleguide) {
            parts.push(`=== STYLEGUIDE ===\nTone: ${ctx.styleguide.tone}\nAnrede: ${ctx.styleguide.addressForm}\nPersoenlichkeit: ${ctx.styleguide.brandPersonality}`);
            if (ctx.styleguide.colors.length > 0) parts.push(`Farben: ${ctx.styleguide.colors.map((c) => `${c.name} ${c.hex}`).join(", ")}`);
            if (ctx.styleguide.dosDonts.length > 0) parts.push(`Regeln: ${ctx.styleguide.dosDonts.slice(0, 3).map((d) => `DO: ${d.do}`).join(" | ")}`);
          }
          if (sources.includes("competitors") && ctx.competitors && ctx.competitors.competitors.length > 0) {
            parts.push(`=== WETTBEWERBER ===\n${ctx.competitors.competitors.slice(0, 3).map((c) => `${c.name}: ${c.strengths.slice(0, 2).join(", ")}`).join("\n")}`);
            if (ctx.competitors.marketGaps.length > 0) parts.push(`Marktluecken: ${ctx.competitors.marketGaps.slice(0, 3).join(", ")}`);
          }
          if (sources.includes("market") && ctx.market) {
            parts.push(`=== MARKT ===`);
            if (ctx.market.trends.length > 0) parts.push(`Trends: ${ctx.market.trends.slice(0, 3).join(", ")}`);
            if (ctx.market.opportunities.length > 0) parts.push(`Chancen: ${ctx.market.opportunities.slice(0, 3).join(", ")}`);
          }
          if (sources.includes("compressed_data") && ctx.compressedData) {
            const cd = ctx.compressedData as Record<string, unknown>;
            if (cd.core_offer) parts.push(`Kernangebot: ${cd.core_offer}`);
            if (cd.best_hooks) parts.push(`Hooks: ${(cd.best_hooks as string[]).slice(0, 3).join(" | ")}`);
          }
          data.analysis = parts.join("\n\n");
        })
        .catch((err) => {
          console.error(`[BrainChat] Error loading analysis context for client ${clientId}:`, err);
        }),
    );
  }

  if (sources.includes("strategy")) {
    promises.push(
      prisma.strategy
        .findFirst({
          where: { clientId },
          orderBy: { createdAt: "desc" },
          select: {
            title: true,
            structuredData: true,
            description: true,
            targetAudience: true,
            targetAudienceDetails: true,
            budget: true,
            exactBudget: true,
            frequencyDays: true,
            aiRecommendation: true,
            goal: true,
            creativeStrategy: true,
            contentCalendar: true,
            channelStrategy: true,
          },
        })
        .then((s) => {
          if (!s) {
            console.warn(`[BrainChat] No strategy found for client ${clientId}`);
            return;
          }
          console.log(`[BrainChat] Strategy found: "${s.title}" for client ${clientId}`);

          const lines: string[] = [`=== STRATEGIE: ${s.title} ===`];

          // Always include core strategy fields
          if (s.description) lines.push(`Beschreibung: ${s.description.substring(0, 800)}`);
          if (s.goal) lines.push(`Ziel: ${s.goal}`);
          if (s.targetAudience) lines.push(`Zielgruppe: ${s.targetAudience}`);
          if (s.exactBudget || s.budget) lines.push(`Budget: ${s.exactBudget || s.budget}€`);
          if (s.frequencyDays) lines.push(`Frequenz: alle ${s.frequencyDays} Tage`);
          if (s.aiRecommendation) lines.push(`KI-Empfehlung: ${s.aiRecommendation.substring(0, 600)}`);

          // Structured data (pillars, angles, KPIs etc.)
          if (s.structuredData) {
            try {
              const sd = JSON.parse(s.structuredData);
              if (sd.contentPillars) lines.push(`Content Pillars: ${sd.contentPillars.map((p: { name: string; description?: string }) => p.description ? `${p.name} (${p.description})` : p.name).join(", ")}`);
              if (sd.angles) lines.push(`Angles: ${sd.angles.slice(0, 8).map((a: { hook: string }) => a.hook).join(" | ")}`);
              if (sd.kpis) lines.push(`KPIs: ${sd.kpis.map((k: { metric: string; target: string }) => `${k.metric}: ${k.target}`).join(", ")}`);
              if (sd.budgetSplit) lines.push(`Budget-Aufteilung: ${sd.budgetSplit.map((b: { category: string; percentage: number }) => `${b.category} ${b.percentage}%`).join(", ")}`);
            } catch {
              // structuredData is not valid JSON — skip it
            }
          }

          // Channel strategy
          if (s.channelStrategy) {
            try {
              const cs = JSON.parse(s.channelStrategy);
              if (Array.isArray(cs)) lines.push(`Kanaele: ${cs.map((c: { platform: string; focus?: string }) => c.focus ? `${c.platform} (${c.focus})` : c.platform).join(", ")}`);
            } catch { /* skip */ }
          }

          // Creative strategy
          if (s.creativeStrategy) {
            try {
              const cr = JSON.parse(s.creativeStrategy);
              if (cr.types) lines.push(`Creative-Typen: ${Array.isArray(cr.types) ? cr.types.join(", ") : cr.types}`);
              if (cr.testingApproach) lines.push(`Testing: ${cr.testingApproach}`);
            } catch { /* skip */ }
          }

          // Target audience details
          if (s.targetAudienceDetails) {
            try {
              const ta = JSON.parse(s.targetAudienceDetails);
              if (ta.personas && Array.isArray(ta.personas)) {
                lines.push(`Personas: ${ta.personas.slice(0, 3).map((p: { name: string; description?: string }) => p.description ? `${p.name} — ${p.description}` : p.name).join(" | ")}`);
              }
            } catch { /* skip */ }
          }

          data.strategy = lines.join("\n");
          console.log(`[BrainChat] Strategy context: ${data.strategy.length} chars`);
        })
        .catch((err) => {
          console.error(`[BrainChat] Error loading strategy for client ${clientId}:`, err);
        }),
    );
  }

  if (sources.includes("products")) {
    promises.push(
      Promise.all([
        prisma.product.count({ where: { clientId, isActive: true } }),
        prisma.product.findMany({
          where: { clientId, isActive: true },
          orderBy: [{ isBestseller: "desc" }, { adCount: "desc" }],
          take: 50,
          select: { title: true, price: true, category: true, isBestseller: true },
        }),
      ])
        .then(([totalCount, products]) => {
          if (products.length === 0) return;
          data.products = `=== PRODUKTE (${totalCount} aktive Produkte gesamt, ${products.length} hier gelistet) ===\n${products.map((p) => `${p.isBestseller ? "★ " : ""}${p.title} (${p.price || "N/A"}, ${p.category || "-"})`).join("\n")}`;
        })
        .catch(() => {}),
    );
  }

  if (sources.includes("performance")) {
    promises.push(
      prisma.adPerformance
        .findMany({
          where: { clientId },
          orderBy: { importedAt: "desc" },
          take: 20,
          select: { impressions: true, clicks: true, spend: true, ctr: true, roas: true, conversions: true },
        })
        .then((perfs) => {
          if (perfs.length === 0) return;
          const totalSpend = perfs.reduce((s, p) => s + p.spend, 0);
          const totalImpressions = perfs.reduce((s, p) => s + p.impressions, 0);
          const totalClicks = perfs.reduce((s, p) => s + p.clicks, 0);
          const totalConversions = perfs.reduce((s, p) => s + p.conversions, 0);
          const avgCtr = totalImpressions > 0 ? ((totalClicks / totalImpressions) * 100).toFixed(2) : "0";
          const avgRoas = totalSpend > 0 ? (perfs.reduce((s, p) => s + p.roas, 0) / perfs.length).toFixed(1) : "0";
          data.performance = `=== PERFORMANCE (${perfs.length} Ads) ===\nSpend: ${totalSpend.toFixed(0)}€ | Impressions: ${totalImpressions.toLocaleString("de-DE")} | Clicks: ${totalClicks.toLocaleString("de-DE")}\nCTR: ${avgCtr}% | ROAS: ${avgRoas}x | Conversions: ${totalConversions}`;
        })
        .catch(() => {}),
    );
  }

  if (sources.includes("campaigns")) {
    promises.push(
      loadMetaCampaigns(clientId)
        .then((campaignContext) => {
          data.campaigns = campaignContext;
        })
        .catch((err) => {
          console.error(`[BrainChat] Error loading Meta campaigns for client ${clientId}:`, err);
        }),
    );
  }

  if (sources.includes("trends")) {
    promises.push(
      prisma.trendResearch
        .findFirst({
          where: { clientId },
          orderBy: { createdAt: "desc" },
          select: { findings: true, hooks: true },
        })
        .then((tr) => {
          if (!tr) return;
          const parts: string[] = ["=== TRENDS ==="];
          if (tr.findings) {
            try {
              const findings = JSON.parse(tr.findings);
              if (Array.isArray(findings)) {
                parts.push(findings.slice(0, 5).map((t: { title?: string; name?: string }) => t.title || t.name || String(t)).join(" | "));
              }
            } catch { parts.push(tr.findings.substring(0, 300)); }
          }
          if (tr.hooks) {
            try {
              const hooks = JSON.parse(tr.hooks);
              if (Array.isArray(hooks)) parts.push(`Hooks: ${hooks.slice(0, 5).join(" | ")}`);
            } catch { /* ignore */ }
          }
          data.trends = parts.join("\n");
        })
        .catch(() => {}),
    );
  }

  await Promise.all(promises);
  return data;
}

// ── Meta Campaign Loader ──

/**
 * Fetches live campaign data from Meta API for the AI context.
 * Loads campaigns + ad sets to give the assistant a complete picture
 * of what's running (or not) on the account.
 *
 * Gracefully returns empty string if Meta is not connected.
 */
async function loadMetaCampaigns(clientId: string): Promise<string> {
  const { getMetaCredentials } = await import("@/lib/meta-credentials");
  const credentials = await getMetaCredentials(clientId);

  if (!credentials) {
    return "=== META ADS ACCOUNT ===\nKeine Meta-Verbindung vorhanden. Der Kunde muss zuerst seinen Meta Ads Account verbinden.";
  }

  const { createMetaClient } = await import("@/lib/meta-api");
  const metaApi = createMetaClient(credentials.accessToken, {
    source: "brain_chat",
    clientId,
  });

  // Fetch all campaigns (no status filter — we want the full picture)
  const result = await metaApi.listCampaigns(credentials.adAccountId, { limit: 50 });

  if (!result.data || result.data.length === 0) {
    return "=== META ADS ACCOUNT ===\nVerbunden, aber aktuell keine Kampagnen auf dem Account vorhanden.";
  }

  const statusMap: Record<string, string> = {
    ACTIVE: "Aktiv",
    PAUSED: "Pausiert",
    DELETED: "Geloescht",
    ARCHIVED: "Archiviert",
  };

  const lines: string[] = [`=== META ADS ACCOUNT (${result.data.length} Kampagnen) ===`];

  for (const campaign of result.data) {
    const status = statusMap[campaign.status] || campaign.status;
    const budget = campaign.daily_budget
      ? `${(Number(campaign.daily_budget) / 100).toFixed(0)}€/Tag`
      : campaign.lifetime_budget
        ? `${(Number(campaign.lifetime_budget) / 100).toFixed(0)}€ Lifetime`
        : "kein Budget";
    lines.push(`- ${campaign.name} | ${status} | ${campaign.objective} | ${budget}`);
  }

  // Summary
  const active = result.data.filter((c) => c.status === "ACTIVE").length;
  const paused = result.data.filter((c) => c.status === "PAUSED").length;
  lines.push(`\nZusammenfassung: ${active} aktiv, ${paused} pausiert, ${result.data.length} gesamt`);

  return lines.join("\n");
}

// ── Size Guardrails ──

const MAX_TOTAL_CHARS = 60000; // Gemini Flash supports 1M tokens — 60K chars (~15K tokens) is safe and gives rich context
const BLOCK_PRIORITY: ContextSource[] = [
  "client_brain", "strategy", "campaigns", "industry_brain", "styleguide",
  "products", "performance", "competitors", "market",
  "global_brain", "compressed_data", "trends",
];

function applyGuardrails(
  raw: RawContextData,
  selected: ContextSource[],
): RawContextData {
  const totalLength = Object.values(raw).reduce((s, v) => s + v.length, 0);
  if (totalLength <= MAX_TOTAL_CHARS) return raw;

  // Need to trim — truncate lowest priority blocks first (not delete entirely)
  const result = { ...raw };

  // Map each source to its field AND the section marker so we can surgically remove
  // only that section, not the whole field (brain has 3 sub-sections, analysis has 4)
  const sectionMarkers: Record<string, { field: keyof RawContextData; marker: string }> = {
    global_brain: { field: "brain", marker: "=== GLOBAL" },
    industry_brain: { field: "brain", marker: "=== BRANCHEN-INTELLIGENCE" },
    client_brain: { field: "brain", marker: "=== KUNDEN-INTELLIGENCE" },
    styleguide: { field: "analysis", marker: "=== STYLEGUIDE" },
    competitors: { field: "analysis", marker: "=== WETTBEWERBER" },
    market: { field: "analysis", marker: "=== MARKT" },
    compressed_data: { field: "analysis", marker: "Kernangebot:" },
    strategy: { field: "strategy", marker: "" },
    products: { field: "products", marker: "" },
    performance: { field: "performance", marker: "" },
    campaigns: { field: "campaigns", marker: "" },
    trends: { field: "trends", marker: "" },
  };

  // Drop from lowest priority upward
  const reversedPriority = [...BLOCK_PRIORITY].reverse();
  let currentTotal = totalLength;

  for (const source of reversedPriority) {
    if (currentTotal <= MAX_TOTAL_CHARS) break;
    if (!selected.includes(source)) continue;

    const info = sectionMarkers[source];
    if (!info || result[info.field].length === 0) continue;

    // For fields with sub-sections (brain, analysis), try to remove only the sub-section
    if (info.marker && (info.field === "brain" || info.field === "analysis")) {
      const content = result[info.field];
      const markerIdx = content.indexOf(info.marker);
      if (markerIdx >= 0) {
        // Find next section marker or end of string
        const nextSectionIdx = content.indexOf("\n===", markerIdx + 1);
        const sectionEnd = nextSectionIdx >= 0 ? nextSectionIdx : content.length;
        const removed = content.substring(markerIdx, sectionEnd);
        result[info.field] = (content.substring(0, markerIdx) + content.substring(sectionEnd)).trim();
        currentTotal -= removed.length;
        continue;
      }
    }

    // For standalone fields or fallback: clear entirely
    currentTotal -= result[info.field].length;
    result[info.field] = "";
  }

  return result;
}

// ── Reasoning Logger ──

function buildReasoning(
  intents: Intent[],
  scored: ScoredSource[],
  selected: ContextSource[],
): string[] {
  const lines: string[] = [];
  lines.push(`Erkannte Intents: ${intents.join(", ")}`);
  lines.push(`Scores: ${scored.slice(0, 8).map((s) => `${s.source}=${s.score.toFixed(2)}`).join(", ")}`);
  lines.push(`Ausgewählt (>${SELECTION_THRESHOLD}): ${selected.join(", ")}`);
  const dropped = scored.filter((s) => s.score < SELECTION_THRESHOLD && s.score > 0);
  if (dropped.length > 0) {
    lines.push(`Verworfen: ${dropped.map((s) => `${s.source}=${s.score.toFixed(2)}`).join(", ")}`);
  }
  return lines;
}
