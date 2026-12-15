import { GoogleGenAI } from "@google/genai";
import { prisma } from "@/lib/prisma";
import { trackAiUsage } from "@/lib/ai-usage-tracker";
import type { OperationType } from "@/config/ai-cost-config";
import { checkBalance, ESTIMATED_COSTS } from "@/lib/balance-guard";
import { getApiKey, MissingCredentialError } from "@/lib/ai-credentials";

const MODEL_ID = process.env.GEMINI_MODEL || "gemini-2.5-flash";

export interface GeminiClient {
  ai: GoogleGenAI;
}

/**
 * Build a Vertex AI client from service account JSON + project + location.
 */
function buildVertexClient(
  serviceAccountJson: string,
  project: string,
  location: string,
): GeminiClient {
  return {
    ai: new GoogleGenAI({
      vertexai: true,
      project,
      location,
      googleAuthOptions: { credentials: JSON.parse(serviceAccountJson) },
    }),
  };
}

/**
 * Build a direct-API Gemini client (NOT Vertex AI). Used when agency provides
 * a Gemini API key directly (DEMO plan default).
 */
function buildDirectGeminiClient(apiKey: string): GeminiClient {
  return {
    ai: new GoogleGenAI({ apiKey }),
  };
}

/**
 * Legacy env-only Gemini client (Vertex AI from GOOGLE_SERVICE_ACCOUNT_KEY).
 *
 * Kept for non-creative paths that don't need agency BYOK (e.g. system jobs,
 * meta content scanning). For creative-generation routes, use
 * getGeminiClientForAgency() instead.
 */
export function getGeminiClient(): GeminiClient {
  if (process.env.ZOVANY_LOCAL_DB === "1") throw new Error("AI is disabled in local mode");
  if (process.env.ZOVANY_ALLOW_SERVER_AI !== "1") throw new Error("Server AI keys disabled");
  const project = process.env.GOOGLE_CLOUD_PROJECT;
  const location = process.env.GOOGLE_CLOUD_LOCATION || "europe-west3";
  if (!project) {
    throw new Error(
      "GOOGLE_CLOUD_PROJECT ist nicht gesetzt. Vertex AI benötigt ein Google Cloud Projekt."
    );
  }
  const serviceAccountKey = process.env.GOOGLE_SERVICE_ACCOUNT_KEY;
  if (!serviceAccountKey) {
    throw new Error("GOOGLE_SERVICE_ACCOUNT_KEY ist nicht gesetzt.");
  }
  return buildVertexClient(serviceAccountKey, project, location);
}

/**
 * Agency-aware Gemini client with BYOK support.
 *
 * Resolution order:
 *   1. Agency-owned VERTEX_AI credential (full Service Account JSON)
 *   2. Agency-owned GEMINI_API credential (direct API key)
 *   3. Platform Vertex AI env fallback (paid plans only)
 *
 * Throws MissingCredentialError on DEMO plan with no agency credential.
 * The caller should map this to a 402-like UI hint ("Bitte API-Key in
 * Settings → API-Keys eintragen").
 */
export async function getGeminiClientForAgency(agencyId: string): Promise<GeminiClient> {
  if (process.env.ZOVANY_LOCAL_DB === "1") throw new Error("AI is disabled in local mode");
  // 1. Vertex AI (full SA JSON) — preferred when set AND complete, since
  //    it carries project + location metadata for full feature parity.
  //    If Vertex is set but projectId is missing (e.g. agency uploaded SA
  //    JSON without filling the project field), we fall through to GEMINI_API
  //    instead of crashing — direct API still works with just a key.
  try {
    const cred = await getApiKey(agencyId, "VERTEX_AI");
    if (cred.source === "agency") {
      const project = cred.projectId ?? process.env.GOOGLE_CLOUD_PROJECT;
      const location = cred.location ?? process.env.GOOGLE_CLOUD_LOCATION ?? "europe-west3";
      if (project) {
        return buildVertexClient(cred.value, project, location);
      }
      // Agency Vertex key present but no project → fall through to GEMINI_API
    } else {
      // env fallback — paid plan
      const project = process.env.GOOGLE_CLOUD_PROJECT;
      const location = process.env.GOOGLE_CLOUD_LOCATION ?? "europe-west3";
      if (!project) {
        throw new Error("GOOGLE_CLOUD_PROJECT (env) ist nicht gesetzt.");
      }
      return buildVertexClient(cred.value, project, location);
    }
  } catch (err) {
    if (!(err instanceof MissingCredentialError)) throw err;
    // No Vertex credential — try direct Gemini API.
  }

  // 2. Direct Gemini API (simpler BYOK path for DEMO users, also fallback
  //    when Vertex BYOK has no projectId).
  const apiCred = await getApiKey(agencyId, "GEMINI_API");
  return buildDirectGeminiClient(apiCred.value);
}

/**
 * Convenience wrapper for service paths that have a clientId in scope but
 * not the agencyId. Resolves agencyId from the client and delegates to
 * getGeminiClientForAgency. Use this in services that previously called
 * the legacy getGeminiClient() so paid plans with agency-owned BYOK keys
 * actually use those keys instead of the platform env-fallback.
 */
export async function getGeminiClientForClient(clientId: string): Promise<GeminiClient> {
  const row = await prisma.client.findUniqueOrThrow({
    where: { id: clientId },
    select: { agencyId: true },
  });
  return getGeminiClientForAgency(row.agencyId);
}

/**
 * @deprecated Use getGeminiClientForAgency(agencyId) instead.
 */
export async function getGeminiClientOrThrow(agencyId?: string): Promise<GeminiClient> {
  if (agencyId) return getGeminiClientForAgency(agencyId);
  return getGeminiClient();
}

/**
 * Generate text with Gemini Flash via Vertex AI.
 * Uses system instruction + user prompt pattern.
 */
export async function geminiGenerateText(
  client: GeminiClient,
  systemPrompt: string,
  userPrompt: string
): Promise<string> {
  const response = await client.ai.models.generateContent({
    model: MODEL_ID,
    config: { systemInstruction: systemPrompt },
    contents: userPrompt,
  });

  const text = response.text;

  if (!text) {
    throw new Error("Gemini hat keine Antwort generiert.");
  }

  return text;
}

/**
 * Generate structured JSON with Gemini Flash via Vertex AI.
 * Parses the response as JSON, handling markdown code blocks.
 */
export async function geminiGenerateJSON<T>(
  client: GeminiClient,
  systemPrompt: string,
  userPrompt: string
): Promise<T> {
  const fullSystemPrompt = `${systemPrompt}\n\nAntworte ausschliesslich in validem JSON. Keine Erklärungen, kein Markdown, nur JSON.`;

  const response = await client.ai.models.generateContent({
    model: MODEL_ID,
    config: {
      systemInstruction: fullSystemPrompt,
      responseMimeType: "application/json",
    },
    contents: userPrompt,
  });

  const text = response.text;

  if (!text) {
    throw new Error("Gemini hat keine Antwort generiert.");
  }

  // Clean up potential markdown wrapping
  let jsonStr = text;
  const jsonMatch = text.match(/```(?:json)?\s*\n?([\s\S]*?)\n?```/);
  if (jsonMatch) {
    jsonStr = jsonMatch[1];
  }

  // Try to find JSON object/array
  const objectMatch = jsonStr.match(/(\{[\s\S]*\})/);
  const arrayMatch = jsonStr.match(/(\[[\s\S]*\])/);
  jsonStr = objectMatch?.[1] || arrayMatch?.[1] || jsonStr;

  try {
    return JSON.parse(jsonStr.trim()) as T;
  } catch {
    throw new Error(
      `Gemini Antwort konnte nicht als JSON geparst werden. Antwort: ${text.substring(0, 500)}`
    );
  }
}

/**
 * Build a complete client context for the LLM.
 * This is the "brain" - loaded with ALL data for a specific client.
 * Ensures strict client isolation even with 1000+ clients.
 */
export async function buildClientContext(clientId: string): Promise<string> {
  const client = await prisma.client.findUniqueOrThrow({
    where: { id: clientId },
    include: {
      styleguide: true,
      competitors: true,
      marketAnalysis: true,
      strategies: { orderBy: { createdAt: "desc" }, take: 1 },
      creativeBatches: {
        include: {
          creatives: {
            include: { adPerformances: true },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 5,
      },
      trendResearches: { orderBy: { createdAt: "desc" }, take: 3 },
      adPerformances: { orderBy: { importedAt: "desc" }, take: 50 },
    },
  });

  const sections: string[] = [];

  // ── Client Identity ──
  sections.push(`=== CLIENT: ${client.name} (ID: ${client.id}) ===`);
  sections.push(`Branche: ${client.industry || "Nicht angegeben"}`);
  sections.push(`Website: ${client.website || "Nicht angegeben"}`);
  if (client.instagramUrl) sections.push(`Instagram: ${client.instagramUrl}`);
  if (client.tiktokUrl) sections.push(`TikTok: ${client.tiktokUrl}`);
  if (client.logoUrl) sections.push(`Kundenlogo: ${client.logoUrl}`);

  // ── Funnel URLs ──
  if (client.funnelUrlTofu || client.funnelUrlMofu || client.funnelUrlBofu) {
    sections.push(`\n=== FUNNEL LANDING PAGES ===`);
    if (client.funnelUrlTofu) sections.push(`TOFU (Awareness): ${client.funnelUrlTofu}`);
    if (client.funnelUrlMofu) sections.push(`MOFU (Consideration): ${client.funnelUrlMofu}`);
    if (client.funnelUrlBofu) sections.push(`BOFU (Conversion): ${client.funnelUrlBofu}`);
  }

  // ── Uploaded Documents (compressed or raw fallback) ──
  if (client.compressedData) {
    // Use semantically compressed data (token-efficient)
    try {
      const { buildCompressedContext } = await import("@/services/document-compression-pipeline");
      const compressed = JSON.parse(client.compressedData);
      sections.push(`\n${buildCompressedContext(compressed)}`);
    } catch { /* ignore parse errors */ }
  } else if (client.documents) {
    // Fallback: raw extracted text (for clients not yet compressed)
    try {
      const docs = JSON.parse(client.documents) as Array<{
        name: string;
        mimeType: string;
        extractedText?: string;
      }>;
      const docsWithText = docs.filter((d) => d.extractedText);
      if (docsWithText.length > 0) {
        sections.push(`\n--- HOCHGELADENE KUNDENDOKUMENTE ---`);
        sections.push(`Die folgenden Dokumente wurden vom Kunden bereitgestellt und enthalten wichtigen Kontext.`);
        for (const doc of docsWithText) {
          sections.push(`\n[Dokument: ${doc.name}]`);
          sections.push(doc.extractedText!);
        }
      }
    } catch { /* ignore invalid JSON */ }
  }

  // ── Landing Page Catalog (Products, Services, Portfolio, Pricing, Contact, etc.) ──
  try {
    const pages = await prisma.product.findMany({
      where: { clientId, isActive: true },
      orderBy: [{ isBestseller: "desc" }, { adCount: "desc" }, { updatedAt: "desc" }],
      take: 30,
    });
    if (pages.length > 0) {
      // Group by pageType for clarity
      const groupedByType = new Map<string, typeof pages>();
      for (const p of pages) {
        const key = p.pageType || "LANDING";
        if (!groupedByType.has(key)) groupedByType.set(key, []);
        groupedByType.get(key)!.push(p);
      }

      const TYPE_LABELS: Record<string, string> = {
        PRODUCT: "PRODUKTE",
        SERVICE: "LEISTUNGEN / SERVICES",
        PORTFOLIO: "PORTFOLIO / CASE STUDIES",
        PRICING: "PREIS-/PAKET-SEITEN",
        CONTACT: "KONTAKT / BOOKING",
        ABOUT: "ÜBER UNS / TEAM",
        FEATURE: "FEATURES / FUNKTIONEN",
        LANDING: "LANDING PAGES",
        OTHER: "SONSTIGE SEITEN",
      };

      sections.push(`\n--- LANDING-PAGE-KATALOG (${pages.length} aktive Seiten) ---`);
      sections.push(`WICHTIG: Für Creatives MÜSSEN die echten URLs aus diesem Katalog verwendet werden. Erfinde NIE URLs.`);
      sections.push(`Jede Seite hat einen Typ (PRODUCT/SERVICE/PORTFOLIO/PRICING/CONTACT/ABOUT/FEATURE/LANDING) — nutze den passenden Typ je nach Creative-Intent.`);

      // Output in priority order
      const typeOrder = ["PRODUCT", "SERVICE", "PORTFOLIO", "PRICING", "FEATURE", "CONTACT", "ABOUT", "LANDING", "OTHER"];
      for (const type of typeOrder) {
        const items = groupedByType.get(type);
        if (!items || items.length === 0) continue;
        sections.push(`\n▸ ${TYPE_LABELS[type] || type} (${items.length}):`);
        for (const p of items) {
          const badges = [
            p.isBestseller ? "⭐ BESTSELLER" : "",
            !p.inStock && type === "PRODUCT" ? "⚠️ AUSVERKAUFT" : "",
          ].filter(Boolean).join(" ");
          sections.push(`- [${p.id}] ${p.title}${p.price ? ` — ${p.price} ${p.currency}` : ""}${p.category ? ` (${p.category})` : ""} ${badges}`);
          if (p.description) sections.push(`  Beschreibung: ${p.description.substring(0, 150)}`);
          if (p.productUrl) sections.push(`  URL: ${p.productUrl}`);
          if (p.storedImageUrl) sections.push(`  Bild: ${p.storedImageUrl}`);
          else if (p.imageUrl) sections.push(`  Bild: ${p.imageUrl}`);
        }
      }
    }
  } catch { /* ignore catalog loading errors */ }

  // ── Styleguide / Branding ──
  if (client.styleguide) {
    const sg = client.styleguide;
    sections.push(`\n--- BRANDING & STYLEGUIDE ---`);
    if (sg.brandPersonality) sections.push(`Markenpersönlichkeit: ${sg.brandPersonality}`);
    if (sg.brandArchetype) sections.push(`Archetyp: ${sg.brandArchetype}`);
    if (sg.brandMission) sections.push(`Mission: ${sg.brandMission}`);
    if (sg.brandVision) sections.push(`Vision: ${sg.brandVision}`);
    if (sg.brandValues.length > 0) sections.push(`Markenwerte: ${sg.brandValues.join(", ")}`);
    if (sg.positioning) sections.push(`Positionierung: ${sg.positioning}`);
    if (sg.toneOfVoice) sections.push(`Tone of Voice: ${sg.toneOfVoice}`);
    if (sg.addressForm) sections.push(`Ansprache: ${sg.addressForm}`);
    if (sg.colors.length > 0) sections.push(`Markenfarben: ${sg.colors.join(", ")}`);
    if (sg.colorUsage) sections.push(`Farbverwendung: ${sg.colorUsage}`);
    if (sg.imageryStyle) sections.push(`Bildsprache: ${sg.imageryStyle}`);
    if (sg.typography) sections.push(`Typografie: ${sg.typography}`);
    if (sg.targetAudience) sections.push(`Zielgruppe: ${sg.targetAudience}`);
    if (sg.corporateWording) sections.push(`Corporate Wording: ${sg.corporateWording}`);
  }

  // ── Market Analysis ──
  if (client.marketAnalysis) {
    const ma = client.marketAnalysis;
    sections.push(`\n--- MARKTANALYSE ---`);
    sections.push(`Marktübersicht: ${ma.marketOverview}`);
    try {
      const trends = JSON.parse(ma.trends);
      if (trends.length > 0) {
        sections.push(`Trends: ${trends.map((t: { title: string }) => t.title).join(", ")}`);
      }
    } catch { /* ignore */ }
    try {
      const opportunities = JSON.parse(ma.opportunities);
      if (opportunities.length > 0) {
        sections.push(`Chancen: ${opportunities.map((o: { title: string }) => o.title).join(", ")}`);
      }
    } catch { /* ignore */ }
  }

  // ── Competitors ──
  if (client.competitors.length > 0) {
    sections.push(`\n--- WETTBEWERBER ---`);
    for (const comp of client.competitors) {
      try {
        const analysis = JSON.parse(comp.analysis);
        sections.push(`${comp.name}: ${analysis.summary || "Analyse vorhanden"}`);
      } catch {
        sections.push(`${comp.name}: ${comp.website}`);
      }
    }
  }

  // ── Strategy ──
  const latestStrategy = client.strategies[0];
  if (latestStrategy) {
    sections.push(`\n--- AKTUELLE STRATEGIE ---`);
    sections.push(`Titel: ${latestStrategy.title}`);
    sections.push(`Ziel: ${latestStrategy.goal || "N/A"}`);
    sections.push(`Budget: ${latestStrategy.exactBudget ?? latestStrategy.budget}€/Monat`);
    sections.push(`Zielgruppe: ${latestStrategy.targetAudience}`);
    if (latestStrategy.creativeStrategy) {
      sections.push(`Creative-Strategie: ${latestStrategy.creativeStrategy}`);
    }
    if (latestStrategy.channelStrategy) {
      sections.push(`Kanal-Strategie: ${latestStrategy.channelStrategy}`);
    }
  }

  // ── Creatives (moved up for reference in performance section) ──
  const allCreatives = client.creativeBatches.flatMap((b) => b.creatives);

  // ── SEKTION 3: Performance-Analyse (Das Herzstück) ──
  if (client.adPerformances.length > 0) {
    const perfs = client.adPerformances;
    sections.push(`\n--- PERFORMANCE-ANALYSE (${perfs.length} Datenpunkte, letzte 30 Tage) ---`);

    // Aggregated KPIs
    const avgCtr = perfs.reduce((sum, p) => sum + p.ctr, 0) / perfs.length;
    const avgRoas = perfs.reduce((sum, p) => sum + p.roas, 0) / perfs.length;
    const avgCpm = perfs.reduce((sum, p) => sum + p.cpm, 0) / perfs.length;
    const avgFreq = perfs.filter(p => p.frequency).reduce((sum, p) => sum + (p.frequency || 0), 0) / (perfs.filter(p => p.frequency).length || 1);
    const avgHookRate = perfs.reduce((sum, p) => sum + p.thumbStopRate, 0) / perfs.length;
    const totalSpend = perfs.reduce((sum, p) => sum + p.spend, 0);
    const totalConversions = perfs.reduce((sum, p) => sum + p.conversions, 0);
    const totalRevenue = perfs.reduce((sum, p) => sum + (p.revenue || 0), 0);
    const avgCpa = totalConversions > 0 ? totalSpend / totalConversions : 0;

    sections.push(`Aggregierte KPIs:`);
    sections.push(`  Ø CTR: ${(avgCtr * 100).toFixed(2)}% | Ø ROAS: ${avgRoas.toFixed(2)} | Ø CPA: ${avgCpa.toFixed(2)}€`);
    sections.push(`  Ø CPM: ${avgCpm.toFixed(2)}€ | Ø Hook Rate: ${(avgHookRate * 100).toFixed(1)}% | Ø Frequency: ${avgFreq.toFixed(1)}`);
    sections.push(`  Total Spend: ${totalSpend.toFixed(2)}€ | Total Conversions: ${totalConversions} | Revenue: ${totalRevenue.toFixed(2)}€`);

    // TOP 5 Winner Creatives (by ROAS)
    const winners = [...perfs]
      .filter((p) => p.roas > 0)
      .sort((a, b) => b.roas - a.roas)
      .slice(0, 5);

    if (winners.length > 0) {
      sections.push(`\nTOP ${winners.length} GEWINNER-CREATIVES (nach ROAS):`);
      for (const p of winners) {
        const creative = allCreatives.find(c => c.id === p.creativeId);
        sections.push(`  - Creative ${p.creativeId.slice(-6)}: ROAS ${p.roas.toFixed(2)}, CTR ${(p.ctr * 100).toFixed(2)}%, Hook Rate ${(p.thumbStopRate * 100).toFixed(1)}%, Freq ${p.frequency?.toFixed(1) || "N/A"}`);
        if (creative) sections.push(`    Format: ${creative.format} | Pillar: ${creative.pillar} | "${creative.headline}"`);
      }
    }

    // TOP 5 Loser Creatives (by CPA, highest = worst)
    const losers = [...perfs]
      .filter((p) => p.conversions > 0)
      .sort((a, b) => (b.spend / b.conversions) - (a.spend / a.conversions))
      .slice(0, 5);

    if (losers.length > 0) {
      sections.push(`\nTOP ${losers.length} VERLIERER-CREATIVES (nach CPA):`);
      for (const p of losers) {
        const creative = allCreatives.find(c => c.id === p.creativeId);
        const cpa = p.spend / p.conversions;
        sections.push(`  - Creative ${p.creativeId.slice(-6)}: CPA ${cpa.toFixed(2)}€, ROAS ${p.roas.toFixed(2)}, CTR ${(p.ctr * 100).toFixed(2)}%, Freq ${p.frequency?.toFixed(1) || "N/A"}`);
        if (creative) sections.push(`    Format: ${creative.format} | Pillar: ${creative.pillar}`);
      }
    }

    // Pattern Recognition
    sections.push(`\nERKANNTE MUSTER:`);

    // Best format by ROAS
    const formatMap = new Map<string, { totalRoas: number; count: number }>();
    for (const p of perfs) {
      const creative = allCreatives.find(c => c.id === p.creativeId);
      if (!creative) continue;
      const fmt = creative.format;
      if (!formatMap.has(fmt)) formatMap.set(fmt, { totalRoas: 0, count: 0 });
      const d = formatMap.get(fmt)!;
      d.totalRoas += p.roas;
      d.count++;
    }
    const formatRankings = Array.from(formatMap.entries())
      .map(([fmt, d]) => ({ format: fmt, avgRoas: d.totalRoas / d.count }))
      .sort((a, b) => b.avgRoas - a.avgRoas);
    if (formatRankings.length > 0) {
      sections.push(`  Bestes Format: ${formatRankings[0].format} (Ø ROAS: ${formatRankings[0].avgRoas.toFixed(2)})`);
    }

    // Best pillar by CTR
    const pillarMap = new Map<string, { totalCtr: number; count: number }>();
    for (const p of perfs) {
      const creative = allCreatives.find(c => c.id === p.creativeId);
      if (!creative) continue;
      const pillar = creative.pillar;
      if (!pillarMap.has(pillar)) pillarMap.set(pillar, { totalCtr: 0, count: 0 });
      const d = pillarMap.get(pillar)!;
      d.totalCtr += p.ctr;
      d.count++;
    }
    const pillarRankings = Array.from(pillarMap.entries())
      .map(([pillar, d]) => ({ pillar, avgCtr: d.totalCtr / d.count }))
      .sort((a, b) => b.avgCtr - a.avgCtr);
    if (pillarRankings.length > 0) {
      sections.push(`  Bester Pillar (CTR): ${pillarRankings[0].pillar} (Ø CTR: ${(pillarRankings[0].avgCtr * 100).toFixed(2)}%)`);
    }

    // Creative Fatigue signals
    const fatigued = perfs.filter(p => (p.frequency || 0) > 3.5);
    if (fatigued.length > 0) {
      sections.push(`  ⚠ Creative Fatigue: ${fatigued.length} Creatives mit Frequency > 3.5`);
    } else {
      sections.push(`  ✓ Keine Creative Fatigue erkannt`);
    }
  }

  // ── Kampagnen-Überblick (alle Kampagnen inkl. externe) ──
  const campaigns = await prisma.campaign.findMany({
    where: { clientId },
    select: { name: true, status: true, objective: true, budget: true, funnelStage: true, metaCampaignId: true, createdAt: true },
    orderBy: { createdAt: "desc" },
    take: 20,
  });

  if (campaigns.length > 0) {
    const activeCampaigns = campaigns.filter(c => c.status === "PUBLISHED");
    const pausedCampaigns = campaigns.filter(c => c.status === "PAUSED");
    const deployedCampaigns = campaigns.filter(c => c.status === "DEPLOYED");
    sections.push(`\n--- KAMPAGNEN-ÜBERBLICK (${campaigns.length} Kampagnen) ---`);
    sections.push(`Aktiv: ${activeCampaigns.length} | Pausiert: ${pausedCampaigns.length} | Bereit: ${deployedCampaigns.length} | Gesamt: ${campaigns.length}`);

    for (const c of campaigns.slice(0, 10)) {
      const budget = c.budget > 0 ? `${c.budget.toFixed(0)}€/Monat` : "kein Budget";
      const funnel = c.funnelStage ? ` | ${c.funnelStage}` : "";
      const external = !c.metaCampaignId ? " (lokal)" : "";
      sections.push(`  - ${c.name} [${c.status}]${funnel} | ${budget} | ${c.objective}${external}`);
    }
    if (campaigns.length > 10) {
      sections.push(`  ... und ${campaigns.length - 10} weitere Kampagnen`);
    }
  }

  // ── Recent Creatives (mit Hypothesen & Funnel-Stufe) ──
  if (allCreatives.length > 0) {
    sections.push(`\n--- BISHERIGE CREATIVES (letzte ${Math.min(allCreatives.length, 20)}) ---`);
    for (const c of allCreatives.slice(0, 20)) {
      const perfSummary = c.adPerformances.length > 0
        ? ` | CTR: ${(c.adPerformances[0].ctr * 100).toFixed(2)}%, ROAS: ${c.adPerformances[0].roas.toFixed(2)}`
        : "";
      const funnelTag = (c as Record<string, unknown>).funnelStage ? ` | Funnel: ${(c as Record<string, unknown>).funnelStage}` : "";
      const hypothesisTag = (c as Record<string, unknown>).hypothesis ? ` | Hypothese: "${(c as Record<string, unknown>).hypothesis}"` : "";
      const hypothesisResult = (c as Record<string, unknown>).hypothesisResult ? ` → ${(c as Record<string, unknown>).hypothesisResult}` : "";
      sections.push(`  - [${c.format}] "${c.headline}" | ${c.platform} | Pillar: ${c.pillar}${funnelTag}${perfSummary}${hypothesisTag}${hypothesisResult}`);
    }
  }

  // ── Trend-Recherchen (letzte 3) ──
  if (client.trendResearches.length > 0) {
    sections.push(`\n--- TREND-RECHERCHEN (${client.trendResearches.length} letzte) ---`);
    for (const trend of client.trendResearches) {
      if (trend.status !== "COMPLETED") {
        sections.push(`  [${trend.createdAt.toISOString().split("T")[0]}] Status: ${trend.status}`);
        continue;
      }
      sections.push(`  [${trend.createdAt.toISOString().split("T")[0]}]:`);
      try {
        const findings = JSON.parse(trend.findings);
        if (Array.isArray(findings) && findings.length > 0) {
          for (const f of findings.slice(0, 5)) {
            sections.push(`    - Trend: ${f.title || f.name || JSON.stringify(f).substring(0, 100)}`);
          }
        }
      } catch { /* ignore */ }
      try {
        const hooks = JSON.parse(trend.hooks);
        if (Array.isArray(hooks) && hooks.length > 0) {
          sections.push(`    Hooks: ${hooks.slice(0, 5).map((h: { hook?: string }) => h.hook || JSON.stringify(h)).join(" | ")}`);
        }
      } catch { /* ignore */ }
    }
  }

  // ── Client Brain Summary (komprimierter Kontext) ──
  try {
    const brainSummary = await prisma.clientBrainSummary.findUnique({
      where: { clientId },
    });
    if (brainSummary) {
      sections.push(`\n--- KOMPRIMIERTE CLIENT-INSIGHTS ---`);
      if (brainSummary.performanceSummary) sections.push(`Performance: ${brainSummary.performanceSummary}`);
      if (brainSummary.creativeLearnings) sections.push(`Creative Learnings: ${brainSummary.creativeLearnings}`);
      if (brainSummary.audienceInsights) sections.push(`Zielgruppen: ${brainSummary.audienceInsights}`);
    }
  } catch { /* ClientBrainSummary table may not exist yet */ }

  return sections.join("\n");
}

// ── Balance Helper ──

async function resolveAgencyIdForBalance(clientId: string): Promise<string> {
  const client = await prisma.client.findUnique({ where: { id: clientId }, select: { agencyId: true } });
  if (!client) throw new Error(`Client ${clientId} not found`);
  return client.agencyId;
}

// ── Tracked Wrappers ──

export interface AiCallContext {
  clientId: string;
  agencyId?: string;
  operationType: OperationType;
}

export interface GeminiTextResult {
  text: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

/**
 * Generate text with usage metadata returned.
 * Use this when you need actual token counts (e.g., brain chat billing).
 */
export async function trackedGeminiGenerateTextWithUsage(
  client: GeminiClient,
  systemPrompt: string,
  userPrompt: string,
  context: AiCallContext
): Promise<GeminiTextResult> {
  const agencyId = context.agencyId || await resolveAgencyIdForBalance(context.clientId);
  await checkBalance(agencyId, ESTIMATED_COSTS.gemini);

  const startTime = Date.now();
  try {
    const response = await client.ai.models.generateContent({
      model: MODEL_ID,
      config: {
        systemInstruction: systemPrompt,
        thinkingConfig: { thinkingBudget: 0 },
      } as Parameters<typeof client.ai.models.generateContent>[0]["config"],
      contents: userPrompt,
    });

    const text = response.text;
    const usage = response.usageMetadata;
    const inputTokens = usage?.promptTokenCount || 0;
    const outputTokens = usage?.candidatesTokenCount || 0;
    const totalTokens = usage?.totalTokenCount || 0;

    await trackAiUsage({
      clientId: context.clientId,
      agencyId: context.agencyId,
      provider: "gemini",
      operationType: context.operationType,
      inputTokens,
      outputTokens,
      totalTokens,
      durationMs: Date.now() - startTime,
      success: true,
    });

    if (!text) throw new Error("Gemini hat keine Antwort generiert.");
    return { text, inputTokens, outputTokens, totalTokens };
  } catch (error) {
    await trackAiUsage({
      clientId: context.clientId,
      agencyId: context.agencyId,
      provider: "gemini",
      operationType: context.operationType,
      durationMs: Date.now() - startTime,
      success: false,
      errorMessage: error instanceof Error ? error.message : "Unknown error",
    });
    throw error;
  }
}

export async function trackedGeminiGenerateText(
  client: GeminiClient,
  systemPrompt: string,
  userPrompt: string,
  context: AiCallContext
): Promise<string> {
  // Pre-check balance
  const agencyId = context.agencyId || await resolveAgencyIdForBalance(context.clientId);
  await checkBalance(agencyId, ESTIMATED_COSTS.gemini);

  const startTime = Date.now();
  try {
    const response = await client.ai.models.generateContent({
      model: MODEL_ID,
      config: {
        systemInstruction: systemPrompt,
        thinkingConfig: { thinkingBudget: 0 },
      } as Parameters<typeof client.ai.models.generateContent>[0]["config"],
      contents: userPrompt,
    });

    const text = response.text;
    const usage = response.usageMetadata;

    await trackAiUsage({
      clientId: context.clientId,
      agencyId: context.agencyId,
      provider: "gemini",
      operationType: context.operationType,
      inputTokens: usage?.promptTokenCount || 0,
      outputTokens: usage?.candidatesTokenCount || 0,
      totalTokens: usage?.totalTokenCount || 0,
      durationMs: Date.now() - startTime,
      success: true,
    });

    if (!text) {
      throw new Error("Gemini hat keine Antwort generiert.");
    }

    return text;
  } catch (error) {
    await trackAiUsage({
      clientId: context.clientId,
      agencyId: context.agencyId,
      provider: "gemini",
      operationType: context.operationType,
      durationMs: Date.now() - startTime,
      success: false,
      errorMessage: error instanceof Error ? error.message : "Unknown error",
    });
    throw error;
  }
}

/**
 * Generate structured JSON with Gemini Flash + inline media (image/video).
 * Uses multimodal content parts so Gemini can analyze the creative visually.
 */
export async function trackedGeminiGenerateJSONMultimodal<T>(
  client: GeminiClient,
  systemPrompt: string,
  userPrompt: string,
  media: { base64: string; mimeType: string } | null,
  context: AiCallContext
): Promise<T> {
  const agencyId = context.agencyId || await resolveAgencyIdForBalance(context.clientId);
  await checkBalance(agencyId, ESTIMATED_COSTS.gemini);

  const startTime = Date.now();
  try {
    const fullSystemPrompt = `${systemPrompt}\n\nAntworte ausschliesslich in validem JSON. Keine Erklärungen, kein Markdown, nur JSON.`;

    // Build multimodal content parts
    const parts: Array<{ text: string } | { inlineData: { data: string; mimeType: string } }> = [];
    if (media) {
      parts.push({ inlineData: { data: media.base64, mimeType: media.mimeType } });
    }
    parts.push({ text: userPrompt });

    const response = await client.ai.models.generateContent({
      model: MODEL_ID,
      config: {
        systemInstruction: fullSystemPrompt,
        responseMimeType: "application/json",
        thinkingConfig: { thinkingBudget: 0 },
        maxOutputTokens: 8192,
      } as Parameters<typeof client.ai.models.generateContent>[0]["config"],
      contents: [{ role: "user", parts }],
    });

    const text = response.text;
    const usage = response.usageMetadata;

    await trackAiUsage({
      clientId: context.clientId,
      agencyId: context.agencyId,
      provider: "gemini",
      operationType: context.operationType,
      inputTokens: usage?.promptTokenCount || 0,
      outputTokens: usage?.candidatesTokenCount || 0,
      totalTokens: usage?.totalTokenCount || 0,
      durationMs: Date.now() - startTime,
      success: true,
    });

    if (!text) {
      throw new Error("Gemini hat keine Antwort generiert.");
    }

    let jsonStr = text;
    const jsonMatch = text.match(/```(?:json)?\s*\n?([\s\S]*?)\n?```/);
    if (jsonMatch) jsonStr = jsonMatch[1];
    const objectMatch = jsonStr.match(/(\{[\s\S]*\})/);
    const arrayMatch = jsonStr.match(/(\[[\s\S]*\])/);
    jsonStr = objectMatch?.[1] || arrayMatch?.[1] || jsonStr;

    return JSON.parse(jsonStr.trim()) as T;
  } catch (error) {
    await trackAiUsage({
      clientId: context.clientId,
      agencyId: context.agencyId,
      provider: "gemini",
      operationType: context.operationType,
      durationMs: Date.now() - startTime,
      success: false,
      errorMessage: error instanceof Error ? error.message : "Unknown error",
    });
    throw error;
  }
}

export async function trackedGeminiGenerateJSON<T>(
  client: GeminiClient,
  systemPrompt: string,
  userPrompt: string,
  context: AiCallContext
): Promise<T> {
  // Pre-check balance
  const agencyId = context.agencyId || await resolveAgencyIdForBalance(context.clientId);
  await checkBalance(agencyId, ESTIMATED_COSTS.gemini);

  const startTime = Date.now();
  try {
    const fullSystemPrompt = `${systemPrompt}\n\nAntworte ausschliesslich in validem JSON. Keine Erklärungen, kein Markdown, nur JSON.`;

    // Gemini 2.5 thinks before responding by default — for strict-schema
    // JSON tasks we don't need that and it eats output-token budget.
    const response = await client.ai.models.generateContent({
      model: MODEL_ID,
      config: {
        systemInstruction: fullSystemPrompt,
        responseMimeType: "application/json",
        thinkingConfig: { thinkingBudget: 0 },
        maxOutputTokens: 8192,
      } as Parameters<typeof client.ai.models.generateContent>[0]["config"],
      contents: userPrompt,
    });

    const text = response.text;
    const usage = response.usageMetadata;

    await trackAiUsage({
      clientId: context.clientId,
      agencyId: context.agencyId,
      provider: "gemini",
      operationType: context.operationType,
      inputTokens: usage?.promptTokenCount || 0,
      outputTokens: usage?.candidatesTokenCount || 0,
      totalTokens: usage?.totalTokenCount || 0,
      durationMs: Date.now() - startTime,
      success: true,
    });

    if (!text) {
      throw new Error("Gemini hat keine Antwort generiert.");
    }

    // Clean up potential markdown wrapping
    let jsonStr = text;
    const jsonMatch = text.match(/```(?:json)?\s*\n?([\s\S]*?)\n?```/);
    if (jsonMatch) {
      jsonStr = jsonMatch[1];
    }

    const objectMatch = jsonStr.match(/(\{[\s\S]*\})/);
    const arrayMatch = jsonStr.match(/(\[[\s\S]*\])/);
    jsonStr = objectMatch?.[1] || arrayMatch?.[1] || jsonStr;

    return JSON.parse(jsonStr.trim()) as T;
  } catch (error) {
    await trackAiUsage({
      clientId: context.clientId,
      agencyId: context.agencyId,
      provider: "gemini",
      operationType: context.operationType,
      durationMs: Date.now() - startTime,
      success: false,
      errorMessage: error instanceof Error ? error.message : "Unknown error",
    });
    throw error;
  }
}
