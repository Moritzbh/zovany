/**
 * Creative Intelligence Pipeline — Identity-driven, brand-consistent creative generation.
 *
 * Steps:
 * 1. Trend Research (with 3-day cache) → visual patterns, hook styles, narrative directions
 * 2. Performance Analysis (strict, no hallucination)
 * 3. Brand DNA Extraction → vibe, identity, emotional drivers, visual language
 * 4. Angle Engine (identity-driven, 80/20 rule)
 * 5. Creative Brief Generation (psychology-driven)
 * 6. Visual Generation (structured scene control)
 * 7. Creative Filter (reject generic)
 * 8. AI Panel integration
 */

import { prisma } from "@/lib/prisma";
import { getGeminiClientForAgency, trackedGeminiGenerateJSON } from "@/lib/gemini";
import { getUnifiedContext } from "@/services/intelligence-layer";
import { getAnalysisContext } from "@/services/analysis-post-processor";

// ══════════════════════════════════════════════════════════════
// Types
// ══════════════════════════════════════════════════════════════

export interface BrandDNA {
  brandVibe: string;
  targetIdentity: string;
  antiIdentity: string;
  emotionalDrivers: string[];
  visualLanguage: string[];
  energyLevel: string;
}

export interface CreativeAngle {
  concept: string;
  hook: string;
  psychologicalDriver: string;
  reasoning: string;
  targetIdentitySignal: string;
  source: "performance" | "trend" | "strategy" | "experimental";
  funnelStage: "TOFU" | "MOFU" | "BOFU";
  confidence: number;
}

export interface CreativeBrief {
  angle: CreativeAngle;
  layout: import("@/config/ad-layouts").LayoutType;
  targetFeeling: string;
  identitySignal: string;
  socialContext: string;
  whatThisSaysAboutYou: string;
  headline: string;
  primaryText: string;
  callToAction: string;
  offer: string;
  overlayPrimary: string;
  overlaySecondary: string;
  overlayCta: string;
  visualDirection: string;
  platform: string;
  format: string;
  imagePrompt: string;
  isGeneric: boolean;
}

export interface PerformanceSnapshot {
  hasData: boolean;
  summary: string;
  topPerformers: { headline: string; roas: number; ctr: number }[];
  worstPerformers: { headline: string; roas: number }[];
  avgCtr: number;
  avgRoas: number;
  frequency: number;
  fatigueRisk: boolean;
  topFormats: string[];
  topPillars: string[];
}

export interface PipelineResult {
  brandDNA: BrandDNA;
  angles: CreativeAngle[];
  briefs: CreativeBrief[];
  rejectedCount: number;
  trendsCached: boolean;
  performanceSnapshot: PerformanceSnapshot;
  creditsUsed: number;
}

// ══════════════════════════════════════════════════════════════
// STEP 1: Trend Research (Cached, Structured Signals)
// ══════════════════════════════════════════════════════════════

export async function getTrendResearchCached(clientId: string): Promise<{
  trends: string[];
  hooks: string[];
  newsItems: string[];
  cached: boolean;
}> {
  const threeDaysAgo = new Date();
  threeDaysAgo.setDate(threeDaysAgo.getDate() - 3);

  const existing = await prisma.trendResearch.findFirst({
    where: { clientId, status: "COMPLETED", createdAt: { gte: threeDaysAgo } },
    orderBy: { createdAt: "desc" },
  });

  if (existing) {
    const parse = (json: string | null) => { try { return JSON.parse(json || "[]"); } catch { return []; } };
    return {
      trends: parse(existing.findings).map((f: { title?: string; description?: string }) =>
        f.title ? `${f.title}: ${f.description || ""}` : String(f)),
      hooks: parse(existing.hooks).map((h: { hook?: string }) => h.hook || String(h)),
      newsItems: parse(existing.newsItems).map((n: { title?: string; adAngle?: string }) =>
        n.title ? `${n.title} → ${n.adAngle || ""}` : String(n)),
      cached: true,
    };
  }

  return { trends: [], hooks: [], newsItems: [], cached: false };
}

// ══════════════════════════════════════════════════════════════
// STEP 2: Performance Analysis (Strict)
// ══════════════════════════════════════════════════════════════

export async function getPerformanceSnapshot(clientId: string): Promise<PerformanceSnapshot> {
  const performances = await prisma.adPerformance.findMany({
    where: { creative: { batch: { clientId } } },
    include: { creative: { select: { headline: true, pillar: true, format: true } } },
    orderBy: { updatedAt: "desc" },
    take: 100,
  });

  if (performances.length === 0) {
    return {
      hasData: false,
      summary: "Keine Performance-Daten vorhanden. Creatives basieren auf Brand DNA, Strategie und Trends.",
      topPerformers: [], worstPerformers: [],
      avgCtr: 0, avgRoas: 0, frequency: 0, fatigueRisk: false,
      topFormats: [], topPillars: [],
    };
  }

  type P = typeof performances[number];
  const totalImpressions = performances.reduce((s: number, p: P) => s + (p.impressions || 0), 0);
  const totalClicks = performances.reduce((s: number, p: P) => s + (p.clicks || 0), 0);
  const totalSpend = performances.reduce((s: number, p: P) => s + (p.spend || 0), 0);
  const totalRevenue = performances.reduce((s: number, p: P) => s + (p.revenue || 0), 0);
  const avgCtr = totalImpressions > 0 ? (totalClicks / totalImpressions) * 100 : 0;
  const avgRoas = totalSpend > 0 ? totalRevenue / totalSpend : 0;
  const avgFreq = performances.reduce((s: number, p: P) => s + (p.frequency || 0), 0) / performances.length;

  type R = { headline: string; roas: number; ctr: number; format: string; pillar: string };
  const withRoas: R[] = performances
    .filter((p: P) => p.spend && p.spend > 0)
    .map((p: P) => ({
      headline: p.creative?.headline || "?", format: p.creative?.format || "", pillar: p.creative?.pillar || "",
      roas: p.revenue ? p.revenue / p.spend! : 0,
      ctr: p.impressions ? ((p.clicks || 0) / p.impressions) * 100 : 0,
    }));
  withRoas.sort((a: R, b: R) => b.roas - a.roas);

  const fmtMap = new Map<string, number[]>();
  const pilMap = new Map<string, number[]>();
  for (const p of withRoas) {
    if (p.format) { if (!fmtMap.has(p.format)) fmtMap.set(p.format, []); fmtMap.get(p.format)!.push(p.roas); }
    if (p.pillar) { if (!pilMap.has(p.pillar)) pilMap.set(p.pillar, []); pilMap.get(p.pillar)!.push(p.roas); }
  }

  const topFormats = [...fmtMap.entries()].map(([f, r]) => ({ f, avg: r.reduce((a, b) => a + b, 0) / r.length }))
    .sort((a, b) => b.avg - a.avg).slice(0, 3).map((x) => x.f);
  const topPillars = [...pilMap.entries()].map(([p, r]) => ({ p, avg: r.reduce((a, b) => a + b, 0) / r.length }))
    .sort((a, b) => b.avg - a.avg).slice(0, 3).map((x) => x.p);

  const fatigueRisk = avgFreq > 3.5;
  const top5 = withRoas.slice(0, 5).map((p: R) => ({ headline: p.headline, roas: Math.round(p.roas * 100) / 100, ctr: Math.round(p.ctr * 100) / 100 }));
  const worst = withRoas.filter((p: R) => p.roas < avgRoas * 0.5).slice(-3).map((p: R) => ({ headline: p.headline, roas: Math.round(p.roas * 100) / 100 }));

  return {
    hasData: true,
    summary: `${performances.length} Datenpunkte. Ø CTR ${avgCtr.toFixed(2)}%, Ø ROAS ${avgRoas.toFixed(2)}x, Freq ${avgFreq.toFixed(1)}${fatigueRisk ? " ⚠️ Fatigue" : ""}`,
    topPerformers: top5, worstPerformers: worst,
    avgCtr: Math.round(avgCtr * 100) / 100, avgRoas: Math.round(avgRoas * 100) / 100,
    frequency: Math.round(avgFreq * 10) / 10, fatigueRisk, topFormats, topPillars,
  };
}

// ══════════════════════════════════════════════════════════════
// STEP 3: Brand DNA Extraction (NEW CORE)
// ══════════════════════════════════════════════════════════════

export async function extractBrandDNA(clientId: string): Promise<{ dna: BrandDNA; creditsUsed: number }> {
  const agencyId = await getAgencyId(clientId);
  const client = await prisma.client.findUniqueOrThrow({
    where: { id: clientId },
    include: { styleguide: true },
  });

  let unifiedCtx: { prompt: string } | null = null;
  try { unifiedCtx = await getUnifiedContext(clientId); } catch { /* */ }

  let analysisCtx: Awaited<ReturnType<typeof getAnalysisContext>> | null = null;
  try { analysisCtx = await getAnalysisContext(clientId); } catch { /* */ }

  const gemini = await getGeminiClientForAgency(agencyId);

  const result = await trackedGeminiGenerateJSON<BrandDNA>(
    gemini,
    `Du bist ein Brand Strategist. Extrahiere die Brand DNA — nicht was die Marke VERKAUFT, sondern wer sie IST und wie sie sich ANFÜHLT.

Fashion ist NICHT über Produkte. Es geht um Identität, Wahrnehmung und Positionierung.
Dienstleistungen sind NICHT über Features. Es geht um Transformation und Vertrauen.

Antworte NUR mit validem JSON.`,

    `Extrahiere die Brand DNA für "${client.name}" (${client.industry || "Unbekannt"}):

${unifiedCtx?.prompt || ""}
${analysisCtx?.styleguide ? `Tone: ${analysisCtx.styleguide.tone}, Persönlichkeit: ${analysisCtx.styleguide.brandPersonality}` : ""}
${client.styleguide ? `Bildsprache: ${client.styleguide.imageryStyle || ""}, Werte: ${client.styleguide.brandValues?.join(", ") || ""}` : ""}
Website: ${client.website || ""}

Antworte als JSON:
{
  "brandVibe": "1 Satz der beschreibt wie sich die Marke ANFÜHLT (z.B. 'Ruhige Selbstsicherheit, die nicht nach Aufmerksamkeit schreit')",
  "targetIdentity": "Wer ist die Zielperson? Nicht demografisch, sondern psychografisch (z.B. 'Menschen die Qualität erkennen ohne dass man es ihnen sagen muss')",
  "antiIdentity": "Wer ist die Marke NICHT? Was lehnt sie ab? (z.B. 'Nicht laut, nicht trendig um des Trends willen, nicht massenproduziert')",
  "emotionalDrivers": ["3-5 Emotionen die zum Kauf führen"],
  "visualLanguage": ["3-5 visuelle Beschreibungen des Markenstils"],
  "energyLevel": "low/calm/confident/energetic/bold/aggressive"
}`,
    { clientId, agencyId, operationType: "creative_suggest" },
  );

  const dna: BrandDNA = {
    brandVibe: result.brandVibe || "",
    targetIdentity: result.targetIdentity || "",
    antiIdentity: result.antiIdentity || "",
    emotionalDrivers: Array.isArray(result.emotionalDrivers) ? result.emotionalDrivers.slice(0, 5) : [],
    visualLanguage: Array.isArray(result.visualLanguage) ? result.visualLanguage.slice(0, 5) : [],
    energyLevel: result.energyLevel || "confident",
  };

  return { dna, creditsUsed: 2 };
}

// ══════════════════════════════════════════════════════════════
// STEP 4: Angle Engine (Identity-Driven)
// ══════════════════════════════════════════════════════════════

export async function generateAngles(
  clientId: string,
  count: number,
  performance: PerformanceSnapshot,
  trends: { trends: string[]; hooks: string[] },
  brandDNA: BrandDNA,
): Promise<{ angles: CreativeAngle[]; creditsUsed: number }> {
  const agencyId = await getAgencyId(clientId);

  let provenRatio = 0.8;
  if (!performance.hasData) provenRatio = 0.5;
  else if (performance.fatigueRisk) provenRatio = 0.6;
  const provenCount = Math.ceil(count * provenRatio);
  const experimentalCount = count - provenCount;

  let unifiedCtx: { prompt: string } | null = null;
  try { unifiedCtx = await getUnifiedContext(clientId); } catch { /* */ }

  const gemini = await getGeminiClientForAgency(agencyId);

  const result = await trackedGeminiGenerateJSON<{ angles: CreativeAngle[] }>(
    gemini,
    `Du bist ein Identity-driven Creative Strategist. Du generierst Ad-Angles die auf IDENTITÄT basieren, nicht auf Produkten.

REGELN:
- Angles sind KEINE Produktbeschreibungen
- Angles sind psychologische Hooks die eine Identität ansprechen
- Jeder Angle muss einen Scroll-Stopper haben — nicht generisch
- SCHLECHT: "Bequemer Hoodie für jeden Tag"
- GUT: "Du musst nicht auffallen. Man bemerkt dich trotzdem."
- Jeder Angle braucht einen psychologischen Treiber (warum reagiert jemand darauf?)
- Antworte NUR mit validem JSON`,

    `Generiere ${count} Identity-driven Ad-Angles:

BRAND DNA:
- Vibe: ${brandDNA.brandVibe}
- Ziel-Identität: ${brandDNA.targetIdentity}
- Anti-Identität: ${brandDNA.antiIdentity}
- Emotionale Treiber: ${brandDNA.emotionalDrivers.join(", ")}
- Energie: ${brandDNA.energyLevel}

${unifiedCtx?.prompt || ""}

PERFORMANCE:
${performance.hasData ? performance.summary : "Keine Daten — nutze Brand DNA + Trends."}
${performance.topPerformers.length > 0 ? `Was funktioniert: ${performance.topPerformers.map(p => `"${p.headline}" (ROAS ${p.roas}x)`).join(", ")}` : ""}

TRENDS:
${trends.trends.length > 0 ? trends.trends.slice(0, 5).join(" | ") : "Keine Trends."}
${trends.hooks.length > 0 ? `Hooks: ${trends.hooks.slice(0, 5).join(" | ")}` : ""}

AUFGABE:
- ${provenCount} bewährte Angles (Identitäts-Patterns die funktionieren)
- ${experimentalCount} experimentelle Angles (neue psychologische Richtungen)

JSON:
{
  "angles": [{
    "concept": "Identitäts-Konzept (nicht Produkt)",
    "hook": "Der exakte Scroll-Stopper Satz",
    "psychologicalDriver": "Welcher psychologische Mechanismus wird aktiviert",
    "reasoning": "Warum funktioniert das (mit Datenbezug wenn vorhanden)",
    "targetIdentitySignal": "Was sagt das über den Käufer aus",
    "source": "performance|trend|strategy|experimental",
    "funnelStage": "TOFU|MOFU|BOFU",
    "confidence": 0.0-1.0
  }]
}`,
    { clientId, agencyId, operationType: "creative_suggest" },
  );

  const angles: CreativeAngle[] = (result.angles || []).slice(0, count).map((a) => ({
    concept: (a.concept || "").substring(0, 200),
    hook: (a.hook || "").substring(0, 150),
    psychologicalDriver: (a.psychologicalDriver || "").substring(0, 150),
    reasoning: (a.reasoning || "").substring(0, 300),
    targetIdentitySignal: (a.targetIdentitySignal || "").substring(0, 150),
    source: ["performance", "trend", "strategy", "experimental"].includes(a.source) ? a.source : "strategy",
    funnelStage: ["TOFU", "MOFU", "BOFU"].includes(a.funnelStage) ? a.funnelStage : "TOFU",
    confidence: typeof a.confidence === "number" ? Math.min(1, Math.max(0, a.confidence)) : 0.5,
  }));

  return { angles, creditsUsed: 2 };
}

// ══════════════════════════════════════════════════════════════
// STEP 5: Creative Brief (Psychology-Driven)
// ══════════════════════════════════════════════════════════════

export async function generateBriefsFromAngles(
  clientId: string,
  angles: CreativeAngle[],
  performance: PerformanceSnapshot,
  brandDNA: BrandDNA,
): Promise<{ briefs: CreativeBrief[]; creditsUsed: number }> {
  const agencyId = await getAgencyId(clientId);
  const client = await prisma.client.findUniqueOrThrow({ where: { id: clientId }, include: { styleguide: true } });

  const { AD_LAYOUTS, getOverlayInstructions } = await import("@/config/ad-layouts");
  const { getValidatedOffers, buildOfferPromptBlock } = await import("@/services/offer-validation");
  type LayoutType = import("@/config/ad-layouts").LayoutType;

  const offerCtx = await getValidatedOffers(clientId);
  const offerBlock = buildOfferPromptBlock(offerCtx);
  const allowedLayouts = offerCtx.allowedLayouts as LayoutType[];
  const brandColors = client.styleguide?.colors?.join(", ") || "Standard";

  const gemini = await getGeminiClientForAgency(agencyId);

  const result = await trackedGeminiGenerateJSON<{ briefs: RawBrief[] }>(
    gemini,
    `Du bist ein Behavioral Design Creative Director. Du erstellst keine Werbung — du designst Verhaltensimpulse.

BRAND DNA:
- Vibe: ${brandDNA.brandVibe}
- Ziel-Identität: ${brandDNA.targetIdentity}
- Anti-Identität: ${brandDNA.antiIdentity}
- Emotionale Treiber: ${brandDNA.emotionalDrivers.join(", ")}
- Visuell: ${brandDNA.visualLanguage.join(", ")}
- Energie: ${brandDNA.energyLevel}

${offerBlock}

ERLAUBTE LAYOUTS: ${allowedLayouts.join(", ")}

Marke: ${client.name} (${client.industry || ""})
${client.styleguide ? `Ton: ${client.styleguide.toneOfVoice}, Farben: ${brandColors}` : ""}

REGELN:
- Jedes Creative transportiert eine IDENTITÄT, kein Produkt
- targetFeeling: Wie soll sich der Betrachter FÜHLEN?
- identitySignal: Was signalisiert der Kauf über die Person?
- whatThisSaysAboutYou: Der Satz den der Käufer unterbewusst denkt
- Overlay-Text muss zur Brand-Energie passen (${brandDNA.energyLevel})
- KEINE generischen Phrasen wie "Jetzt entdecken" oder "Premium Qualität"

Antworte NUR mit validem JSON.`,

    `Erstelle Psychology-driven Briefs für ${angles.length} Angles:

${angles.map((a, i) => `ANGLE ${i + 1} [${a.source}/${a.funnelStage}]:
Konzept: ${a.concept}
Hook: ${a.hook}
Psycho-Treiber: ${a.psychologicalDriver}
Identitäts-Signal: ${a.targetIdentitySignal}`).join("\n\n")}

JSON:
{
  "briefs": [{
    "angleIndex": 0,
    "layout": "lifestyle_hook",
    "targetFeeling": "Wie soll sich der Betrachter fühlen",
    "identitySignal": "Was signalisiert der Kauf",
    "socialContext": "In welcher sozialen Situation wird das relevant",
    "whatThisSaysAboutYou": "Der unterbewusste Gedanke",
    "headline": "Max 40 Zeichen",
    "primaryText": "Max 125 Zeichen",
    "callToAction": "SHOP_NOW",
    "offer": "",
    "overlayPrimary": "IDENTITY STATEMENT",
    "overlaySecondary": "Supporting line",
    "overlayCta": "CTA TEXT",
    "platform": "Instagram",
    "format": "Single Image Ad"
  }]
}`,
    { clientId, agencyId, operationType: "creative_batch_briefs" },
  );

  const FAKE_OFFER = /\d+%|rabatt|discount|sale|gratis|kostenlos|sparen|reduziert|angebot|nur heute|letzte chance|limited|begrenzt/i;

  const briefs: CreativeBrief[] = (result.briefs || []).map((b) => {
    const angle = angles[b.angleIndex] || angles[0];
    let layoutKey = (allowedLayouts.includes(b.layout as LayoutType) ? b.layout : "product_focus") as LayoutType;
    if (offerCtx.forbiddenLayouts.includes(layoutKey)) layoutKey = "product_focus";
    const layout = AD_LAYOUTS[layoutKey];

    let offer = (b.offer || "").substring(0, 30);
    let overlayPrimary = (b.overlayPrimary || "").substring(0, 25);
    let overlaySecondary = (b.overlaySecondary || "").substring(0, 30);

    if (!offerCtx.hasValidOffers) {
      if (FAKE_OFFER.test(offer)) offer = "";
      if (FAKE_OFFER.test(overlayPrimary)) overlayPrimary = (b.headline || client.name).substring(0, 25);
      if (FAKE_OFFER.test(overlaySecondary)) overlaySecondary = "";
    }

    // Build identity-driven image prompt
    const imagePrompt = buildIdentityImagePrompt(layoutKey, brandDNA, client.name, client.industry || "", brandColors, overlayPrimary);

    return {
      angle, layout: layoutKey,
      targetFeeling: (b.targetFeeling || "").substring(0, 150),
      identitySignal: (b.identitySignal || "").substring(0, 150),
      socialContext: (b.socialContext || "").substring(0, 150),
      whatThisSaysAboutYou: (b.whatThisSaysAboutYou || "").substring(0, 150),
      headline: (b.headline || "").substring(0, 40),
      primaryText: (b.primaryText || "").substring(0, 125),
      callToAction: b.callToAction || "LEARN_MORE",
      offer, overlayPrimary, overlaySecondary,
      overlayCta: (b.overlayCta || "").substring(0, 20),
      visualDirection: getOverlayInstructions(layout),
      platform: b.platform || "Instagram",
      format: b.format || "Single Image Ad",
      imagePrompt,
      isGeneric: false, // Will be evaluated in filter step
    };
  });

  return { briefs, creditsUsed: 2 };
}

interface RawBrief {
  angleIndex: number; layout: string;
  targetFeeling: string; identitySignal: string; socialContext: string; whatThisSaysAboutYou: string;
  headline: string; primaryText: string; callToAction: string;
  offer: string; overlayPrimary: string; overlaySecondary: string; overlayCta: string;
  platform: string; format: string;
}

// ══════════════════════════════════════════════════════════════
// STEP 6: Visual Generation (Structured Scene Control)
// ══════════════════════════════════════════════════════════════

function buildIdentityImagePrompt(
  layout: string,
  dna: BrandDNA,
  clientName: string,
  industry: string,
  colors: string,
  overlayText: string,
): string {
  const energyMap: Record<string, string> = {
    low: "Minimal, muted tones, negative space, quiet confidence",
    calm: "Soft natural lighting, warm tones, unhurried, editorial",
    confident: "Clean lines, intentional composition, understated luxury",
    energetic: "Dynamic angles, vibrant accents, movement, bold",
    bold: "High contrast, graphic elements, strong shadows, statement",
    aggressive: "Raw, gritty, unapologetic, stark, confrontational",
  };

  const moodStyle = energyMap[dna.energyLevel] || energyMap.confident;

  const parts = [
    `Professional paid social media advertisement for ${clientName} (${industry}).`,
    `Brand energy: ${dna.energyLevel}. Mood: ${moodStyle}.`,
    `Visual language: ${dna.visualLanguage.slice(0, 3).join(", ")}.`,
    `This ad targets: ${dna.targetIdentity}.`,
    `This ad is NOT: ${dna.antiIdentity}.`,
    `Layout: ${layout.replace(/_/g, " ")}.`,
    colors ? `Brand colors: ${colors}.` : "",
    overlayText ? `Reserve prominent space for bold text overlay: "${overlayText}".` : "",
    // Scene control
    `Subject: Person embodying the brand identity — NOT posing, NOT smiling at camera.`,
    `Camera: Slightly off-center, editorial angle, not a product shot.`,
    `Composition: Clean, intentional negative space, text-safe zones.`,
    `Lighting: ${dna.energyLevel === "bold" || dna.energyLevel === "aggressive" ? "High contrast, dramatic shadows" : "Natural, soft, directional"}.`,
    // Negative constraints
    `NEGATIVE: No generic stock photography. No overposed models. No busy backgrounds. No fake enthusiasm. No cheesy smiles. No cluttered composition. No AI artifacts. No watermarks.`,
    `Quality: 4K, commercial advertising, editorial fashion photography level.`,
  ].filter(Boolean);

  return parts.join(" ").substring(0, 1200);
}

export function buildEnhancedImagePrompt(
  brief: CreativeBrief,
  clientName: string,
  industry: string,
  colors: string[],
): string {
  return brief.imagePrompt || buildIdentityImagePrompt(
    brief.layout, { brandVibe: "", targetIdentity: "", antiIdentity: "", emotionalDrivers: [], visualLanguage: [], energyLevel: "confident" },
    clientName, industry, colors.join(", "), brief.overlayPrimary,
  );
}

// ══════════════════════════════════════════════════════════════
// STEP 7: Creative Filter (Reject Generic)
// ══════════════════════════════════════════════════════════════

const GENERIC_PATTERNS = [
  /jetzt entdecken/i, /premium qualität/i, /beste qualität/i,
  /für jeden tag/i, /perfekt für/i, /ideale lösung/i,
  /upgrade your/i, /level up/i, /game changer/i,
  /don't miss out/i, /limited time/i, /act now/i,
  /hochwertig/i, /exklusiv für dich/i, /das beste vom besten/i,
];

function isGenericCreative(brief: CreativeBrief): boolean {
  const textsToCheck = [brief.headline, brief.primaryText, brief.overlayPrimary, brief.overlaySecondary];
  let genericScore = 0;

  for (const text of textsToCheck) {
    for (const pattern of GENERIC_PATTERNS) {
      if (pattern.test(text)) genericScore++;
    }
  }

  // If hook is too short or too vague
  if (brief.angle.hook.length < 15) genericScore++;
  // If no identity signal
  if (!brief.identitySignal || brief.identitySignal.length < 10) genericScore++;
  // If no psychological driver
  if (!brief.angle.psychologicalDriver || brief.angle.psychologicalDriver.length < 10) genericScore++;

  return genericScore >= 2;
}

function filterGenericCreatives(briefs: CreativeBrief[]): { passed: CreativeBrief[]; rejected: number } {
  const passed: CreativeBrief[] = [];
  let rejected = 0;

  for (const brief of briefs) {
    if (isGenericCreative(brief)) {
      brief.isGeneric = true;
      rejected++;
    } else {
      passed.push(brief);
    }
  }

  return { passed, rejected };
}

// ══════════════════════════════════════════════════════════════
// Full Pipeline Orchestrator
// ══════════════════════════════════════════════════════════════

export async function runCreativePipeline(
  clientId: string,
  creativeCount: number = 7,
): Promise<PipelineResult> {
  // Step 1: Trends (cached)
  const trends = await getTrendResearchCached(clientId);

  // Step 2: Performance (strict)
  const performance = await getPerformanceSnapshot(clientId);

  // Step 3: Brand DNA
  const { dna: brandDNA, creditsUsed: dnaCost } = await extractBrandDNA(clientId);

  // Step 4: Identity-driven Angles
  const { angles, creditsUsed: angleCost } = await generateAngles(
    clientId, creativeCount, performance, trends, brandDNA
  );

  // Step 5: Psychology-driven Briefs
  const { briefs: rawBriefs, creditsUsed: briefCost } = await generateBriefsFromAngles(
    clientId, angles, performance, brandDNA
  );

  // Step 7: Creative Filter
  const { passed, rejected: rejectedCount } = filterGenericCreatives(rawBriefs);

  return {
    brandDNA,
    angles,
    briefs: passed,
    rejectedCount,
    trendsCached: trends.cached,
    performanceSnapshot: performance,
    creditsUsed: dnaCost + angleCost + briefCost,
  };
}

// ══════════════════════════════════════════════════════════════
// Helper
// ══════════════════════════════════════════════════════════════

async function getAgencyId(clientId: string): Promise<string> {
  const client = await prisma.client.findUniqueOrThrow({
    where: { id: clientId },
    select: { agencyId: true },
  });
  return client.agencyId;
}
