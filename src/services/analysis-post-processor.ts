/**
 * Analysis Post-Processor
 *
 * Converts raw Manus AI outputs (HTML, free-text) into structured,
 * reusable JSON for downstream pipelines (strategy, creatives, brain).
 *
 * Runs ONCE after each analysis step completes.
 * Uses Gemini Flash (~2 credits per extraction) for speed and cost.
 *
 * The structured outputs are stored on each model's `structuredData` field
 * and assembled into a unified `AnalysisContext` via `getAnalysisContext()`.
 */

import { prisma } from "@/lib/prisma";
import { getGeminiClient, getGeminiClientForClient, trackedGeminiGenerateJSON } from "@/lib/gemini";
import { checkBalance, ESTIMATED_COSTS } from "@/lib/balance-guard";

// ── Structured Types ──

export interface StructuredStyleguide {
  colors: Array<{ hex: string; name: string; usage: string }>;
  fonts: Array<{ name: string; usage: string }>;
  tone: string;
  addressForm: string;
  visualRules: string[];
  brandPersonality: string;
  brandValues: string[];
  dosDonts: Array<{ do: string; dont: string }>;
  keyMessages: string[];
}

export interface StructuredCompetitorAnalysis {
  competitors: Array<{
    name: string;
    website: string;
    pricePositioning: string;
    contentStrategy: string;
    strengths: string[];
    weaknesses: string[];
  }>;
  marketGaps: string[];
  differentiationOpportunities: string[];
}

export interface StructuredMarketAnalysis {
  trends: string[];
  opportunities: string[];
  risks: string[];
  targetSegments: Array<{
    name: string;
    description: string;
    size: string;
  }>;
  keyInsight: string;
}

export interface AnalysisContext {
  styleguide: StructuredStyleguide | null;
  competitors: StructuredCompetitorAnalysis | null;
  market: StructuredMarketAnalysis | null;
  compressedData: unknown | null;
  productCount: number;
}

// ── Post-Processing Functions ──

/**
 * Extract structured data from a completed Styleguide.
 * Uses existing DB fields first, falls back to Gemini extraction from HTML.
 */
export async function postProcessStyleguide(
  clientId: string,
  agencyId: string,
): Promise<StructuredStyleguide> {
  const styleguide = await prisma.styleguide.findUnique({
    where: { clientId },
  });
  if (!styleguide) throw new Error(`Styleguide not found for client ${clientId}`);

  // If already processed, return cached
  if (styleguide.structuredData) {
    try {
      return JSON.parse(styleguide.structuredData) as StructuredStyleguide;
    } catch { /* regenerate */ }
  }

  // Try building from existing DB fields first (no AI cost)
  const fromFields = buildStyleguideFromFields(styleguide);
  if (fromFields) {
    await prisma.styleguide.update({
      where: { clientId },
      data: { structuredData: JSON.stringify(fromFields) },
    });
    return fromFields;
  }

  // Fallback: extract from HTML via Gemini
  await checkBalance(agencyId, ESTIMATED_COSTS.gemini);
  const gemini = await getGeminiClientForClient(clientId);

  const inputText = styleguide.manusHtmlContent
    ? stripHtml(styleguide.manusHtmlContent).substring(0, 8000)
    : [styleguide.brandStory, styleguide.brandPersonality, styleguide.toneOfVoice, styleguide.imageryStyle]
        .filter(Boolean)
        .join("\n");

  const result = await trackedGeminiGenerateJSON<StructuredStyleguide>(
    gemini,
    EXTRACTION_SYSTEM,
    `Extrahiere die Styleguide-Daten aus folgendem Text:\n\n${inputText}\n\nAntworte im JSON-Format:\n${JSON.stringify(STYLEGUIDE_SCHEMA)}`,
    { clientId, agencyId, operationType: "document_structure_extraction" },
  );

  await prisma.styleguide.update({
    where: { clientId },
    data: { structuredData: JSON.stringify(result) },
  });

  return result;
}

/**
 * Extract structured data from all Competitors of a client.
 */
export async function postProcessCompetitors(
  clientId: string,
  agencyId: string,
): Promise<StructuredCompetitorAnalysis> {
  const competitors = await prisma.competitor.findMany({
    where: { clientId },
  });

  if (competitors.length === 0) {
    return { competitors: [], marketGaps: [], differentiationOpportunities: [] };
  }

  // Check if all already have structuredData
  const allProcessed = competitors.every((c) => c.structuredData);
  if (allProcessed) {
    try {
      const structured = competitors.map((c) => JSON.parse(c.structuredData!));
      return assembleCompetitorAnalysis(structured);
    } catch { /* regenerate */ }
  }

  // Build from existing fields (no AI cost)
  const result: StructuredCompetitorAnalysis = {
    competitors: competitors.map((c) => ({
      name: c.name,
      website: c.website,
      pricePositioning: c.pricingStrategy || "",
      contentStrategy: c.contentStrategy || "",
      strengths: safeParseArray(c.swotAnalysis, "strengths"),
      weaknesses: safeParseArray(c.swotAnalysis, "weaknesses"),
    })),
    marketGaps: [],
    differentiationOpportunities: [],
  };

  // If we have enough data, extract gaps via Gemini
  if (competitors.some((c) => c.analysis && c.analysis.length > 100)) {
    try {
      await checkBalance(agencyId, ESTIMATED_COSTS.gemini);
      const gemini = await getGeminiClientForClient(clientId);

      const competitorSummary = competitors
        .map((c) => `${c.name}: ${c.analysis?.substring(0, 500) || "Keine Analyse"}`)
        .join("\n\n");

      const gaps = await trackedGeminiGenerateJSON<{
        marketGaps: string[];
        differentiationOpportunities: string[];
      }>(
        gemini,
        EXTRACTION_SYSTEM,
        `Analysiere diese Wettbewerber und finde Marktluecken und Differenzierungschancen:\n\n${competitorSummary}\n\nAntworte: { "marketGaps": ["..."], "differentiationOpportunities": ["..."] }`,
        { clientId, agencyId, operationType: "document_structure_extraction" },
      );

      result.marketGaps = gaps.marketGaps;
      result.differentiationOpportunities = gaps.differentiationOpportunities;
    } catch { /* non-critical */ }
  }

  // Cache on each competitor
  for (const c of competitors) {
    const matchingStructured = result.competitors.find((s) => s.name === c.name);
    if (matchingStructured) {
      await prisma.competitor.update({
        where: { id: c.id },
        data: { structuredData: JSON.stringify(matchingStructured) },
      });
    }
  }

  return result;
}

/**
 * Extract structured data from MarketAnalysis.
 */
export async function postProcessMarketAnalysis(
  clientId: string,
  _agencyId: string,
): Promise<StructuredMarketAnalysis> {
  const market = await prisma.marketAnalysis.findUnique({
    where: { clientId },
  });

  if (!market) {
    return { trends: [], opportunities: [], risks: [], targetSegments: [], keyInsight: "" };
  }

  // If already processed, return cached
  if (market.structuredData) {
    try {
      return JSON.parse(market.structuredData) as StructuredMarketAnalysis;
    } catch { /* regenerate */ }
  }

  // Build from existing fields (no AI cost)
  const result: StructuredMarketAnalysis = {
    trends: safeParseJsonArray(market.trends),
    opportunities: safeParseJsonArray(market.opportunities),
    risks: safeParseJsonArray(market.threats),
    targetSegments: market.targetSegments ? safeParseJsonArrayObjects(market.targetSegments) : [],
    keyInsight: market.marketOverview?.substring(0, 200) || "",
  };

  await prisma.marketAnalysis.update({
    where: { clientId },
    data: { structuredData: JSON.stringify(result) },
  });

  return result;
}

// ── Unified Analysis Context ──

/**
 * Assemble all structured analysis outputs into a single context object.
 * This is THE input for strategy generation, creative generation, and brain enrichment.
 */
export async function getAnalysisContext(clientId: string): Promise<AnalysisContext> {
  const client = await prisma.client.findUnique({
    where: { id: clientId },
    select: { agencyId: true, compressedData: true },
  });

  if (!client) throw new Error(`Client ${clientId} not found`);
  const agencyId = client.agencyId;

  const [styleguide, competitors, market, productCount] = await Promise.all([
    postProcessStyleguide(clientId, agencyId).catch(() => null),
    postProcessCompetitors(clientId, agencyId).catch(() => null),
    postProcessMarketAnalysis(clientId, agencyId).catch(() => null),
    prisma.product.count({ where: { clientId, isActive: true } }),
  ]);

  let compressedData: unknown = null;
  if (client.compressedData) {
    try { compressedData = JSON.parse(client.compressedData); } catch { /* ignore */ }
  }

  return {
    styleguide,
    competitors,
    market,
    compressedData,
    productCount,
  };
}

/**
 * Build a prompt-ready string from the analysis context.
 */
export function buildAnalysisPrompt(ctx: AnalysisContext): string {
  const sections: string[] = [];

  if (ctx.styleguide) {
    sections.push(`=== STYLEGUIDE ===`);
    if (ctx.styleguide.colors.length > 0) {
      sections.push(`Markenfarben: ${ctx.styleguide.colors.map((c) => `${c.name} (${c.hex})`).join(", ")}`);
    }
    sections.push(`Tonalitaet: ${ctx.styleguide.tone}`);
    sections.push(`Anrede: ${ctx.styleguide.addressForm}`);
    sections.push(`Markenpersoenlichkeit: ${ctx.styleguide.brandPersonality}`);
    if (ctx.styleguide.visualRules.length > 0) {
      sections.push(`Visuelle Regeln: ${ctx.styleguide.visualRules.slice(0, 5).join(" | ")}`);
    }
    if (ctx.styleguide.dosDonts.length > 0) {
      sections.push(`Do/Donts: ${ctx.styleguide.dosDonts.slice(0, 3).map((d) => `DO: ${d.do} / DONT: ${d.dont}`).join(" | ")}`);
    }
  }

  if (ctx.competitors && ctx.competitors.competitors.length > 0) {
    sections.push(`\n=== WETTBEWERBER ===`);
    for (const c of ctx.competitors.competitors.slice(0, 3)) {
      sections.push(`${c.name}: Staerken: ${c.strengths.slice(0, 2).join(", ")} / Schwaechen: ${c.weaknesses.slice(0, 2).join(", ")}`);
    }
    if (ctx.competitors.marketGaps.length > 0) {
      sections.push(`Marktluecken: ${ctx.competitors.marketGaps.slice(0, 3).join(" | ")}`);
    }
  }

  if (ctx.market) {
    sections.push(`\n=== MARKT ===`);
    if (ctx.market.trends.length > 0) sections.push(`Trends: ${ctx.market.trends.slice(0, 3).join(" | ")}`);
    if (ctx.market.opportunities.length > 0) sections.push(`Chancen: ${ctx.market.opportunities.slice(0, 3).join(" | ")}`);
    if (ctx.market.risks.length > 0) sections.push(`Risiken: ${ctx.market.risks.slice(0, 3).join(" | ")}`);
  }

  if (ctx.productCount > 0) {
    sections.push(`\nProdukte im Katalog: ${ctx.productCount}`);
  }

  return sections.join("\n");
}

/**
 * Run all post-processors for a client after analysis completes.
 * Non-blocking — failures in one processor don't affect others.
 */
export async function runAllPostProcessors(clientId: string, agencyId: string): Promise<void> {
  const results = await Promise.allSettled([
    postProcessStyleguide(clientId, agencyId),
    postProcessCompetitors(clientId, agencyId),
    postProcessMarketAnalysis(clientId, agencyId),
  ]);

  for (const [i, r] of results.entries()) {
    if (r.status === "rejected") {
      const names = ["Styleguide", "Competitors", "MarketAnalysis"];
      console.error(`[PostProcessor] ${names[i]} failed:`, r.reason instanceof Error ? r.reason.message : "Unknown");
    }
  }
}

// ── Helpers ──

function buildStyleguideFromFields(sg: {
  colors: string[];
  colorUsage: string | null;
  typography: string;
  toneOfVoice: string;
  addressForm: string | null;
  brandPersonality: string | null;
  brandValues: string[];
  imageryStyle: string | null;
  imageryDosdonts: string | null;
  dosDonts: string | null;
}): StructuredStyleguide | null {
  // Only build from fields if we have enough data
  if (!sg.toneOfVoice || sg.colors.length === 0) return null;

  let colorEntries: Array<{ hex: string; name: string; usage: string }> = [];
  if (sg.colorUsage) {
    try {
      const parsed = JSON.parse(sg.colorUsage);
      colorEntries = (Array.isArray(parsed) ? parsed : []).map((c: Record<string, string>) => ({
        hex: c.hex || c.color || "",
        name: c.name || c.label || "",
        usage: c.usage || c.description || "",
      }));
    } catch { /* fallback below */ }
  }
  if (colorEntries.length === 0) {
    colorEntries = sg.colors.map((hex) => ({ hex, name: "", usage: "" }));
  }

  let fonts: Array<{ name: string; usage: string }> = [];
  try {
    const parsed = JSON.parse(sg.typography);
    if (Array.isArray(parsed)) {
      fonts = parsed.map((f: Record<string, string>) => ({ name: f.name || f.family || "", usage: f.usage || f.role || "" }));
    } else if (parsed.primary) {
      fonts = [{ name: parsed.primary, usage: "Primary" }];
      if (parsed.secondary) fonts.push({ name: parsed.secondary, usage: "Secondary" });
    }
  } catch { /* empty */ }

  let dosDonts: Array<{ do: string; dont: string }> = [];
  if (sg.dosDonts) {
    try {
      const parsed = JSON.parse(sg.dosDonts);
      if (Array.isArray(parsed)) {
        dosDonts = parsed.map((d: Record<string, string>) => ({ do: d.do || "", dont: d.dont || d["don't"] || "" }));
      } else if (parsed.dos && parsed.donts) {
        const dos = Array.isArray(parsed.dos) ? parsed.dos : [];
        const donts = Array.isArray(parsed.donts) ? parsed.donts : [];
        dosDonts = dos.map((d: string, i: number) => ({ do: d, dont: donts[i] || "" }));
      }
    } catch { /* empty */ }
  }

  const visualRules: string[] = [];
  if (sg.imageryStyle) visualRules.push(sg.imageryStyle);
  if (sg.imageryDosdonts) {
    try {
      const parsed = JSON.parse(sg.imageryDosdonts);
      if (parsed.dos) visualRules.push(...(Array.isArray(parsed.dos) ? parsed.dos : []));
    } catch { /* empty */ }
  }

  return {
    colors: colorEntries,
    fonts,
    tone: sg.toneOfVoice,
    addressForm: sg.addressForm || "du",
    visualRules,
    brandPersonality: sg.brandPersonality || "",
    brandValues: sg.brandValues,
    dosDonts,
    keyMessages: [],
  };
}

function assembleCompetitorAnalysis(structured: Array<Record<string, unknown>>): StructuredCompetitorAnalysis {
  return {
    competitors: structured.map((s) => ({
      name: (s.name as string) || "",
      website: (s.website as string) || "",
      pricePositioning: (s.pricePositioning as string) || "",
      contentStrategy: (s.contentStrategy as string) || "",
      strengths: (s.strengths as string[]) || [],
      weaknesses: (s.weaknesses as string[]) || [],
    })),
    marketGaps: [],
    differentiationOpportunities: [],
  };
}

function stripHtml(html: string): string {
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function safeParseArray(json: string | null, key?: string): string[] {
  if (!json) return [];
  try {
    const parsed = JSON.parse(json);
    if (key && typeof parsed === "object") return Array.isArray(parsed[key]) ? parsed[key] : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function safeParseJsonArray(json: string | null): string[] {
  if (!json) return [];
  try {
    const parsed = JSON.parse(json);
    if (Array.isArray(parsed)) {
      return parsed.map((item) => (typeof item === "string" ? item : item.title || item.name || JSON.stringify(item)));
    }
    return [];
  } catch {
    // Raw text — split by newlines
    return json.split("\n").filter((line) => line.trim().length > 0).slice(0, 10);
  }
}

function safeParseJsonArrayObjects(json: string): Array<{ name: string; description: string; size: string }> {
  try {
    const parsed = JSON.parse(json);
    if (Array.isArray(parsed)) {
      return parsed.map((item: Record<string, string>) => ({
        name: item.name || item.title || "",
        description: item.description || "",
        size: item.size || item.marketSize || "",
      }));
    }
    return [];
  } catch {
    return [];
  }
}

const EXTRACTION_SYSTEM = `Du bist ein Daten-Extraktions-Experte. Extrahiere strukturierte Daten aus dem gegebenen Text. Antworte ausschliesslich in validem JSON. Keine Erklaerungen, kein Markdown — nur JSON.`;

const STYLEGUIDE_SCHEMA = {
  colors: [{ hex: "#FF5500", name: "Brand Orange", usage: "Primary CTA, Akzente" }],
  fonts: [{ name: "Inter", usage: "Headlines" }],
  tone: "Professionell, warm, direkt",
  addressForm: "du",
  visualRules: ["Minimalistische Layouts", "Viel Weissraum"],
  brandPersonality: "Innovativ, vertrauenswuerdig",
  brandValues: ["Qualitaet", "Innovation"],
  dosDonts: [{ do: "Emotionale Sprache verwenden", dont: "Fachjargon vermeiden" }],
  keyMessages: ["Wir machen X einfacher"],
};
