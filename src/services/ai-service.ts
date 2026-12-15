import { getManusClient, trackedExecuteManusTaskJSON, trackedExecuteManusTaskFull } from "@/lib/manus";
import { getGeminiClient, getGeminiClientForAgency, trackedGeminiGenerateJSON, buildClientContext } from "@/lib/gemini";
import { getNanoBananaClient, getNanoBananaClientForAgency } from "@/lib/nanobanana";
import { getAdFormatsForPrompt } from "@/lib/ad-formats";
import { buildPerformanceFeedbackPrompt } from "@/services/performance-service";
import { buildGlobalBrainPrompt } from "@/services/global-brain-service";
import { TREND_RESEARCH_SYSTEM_PROMPT, TREND_RESEARCH_USER_PROMPT } from "@/lib/prompts/trend-research";
import { prisma } from "@/lib/prisma";
import { parseAgencyLogo } from "@/lib/utils";
import { checkBalance, ESTIMATED_COSTS } from "@/lib/balance-guard";
import { crawlWebsite } from "@/services/crawl-service";
import { BRAND_STYLEGUIDE_PROMPT } from "@/lib/prompts/brand-styleguide";
import {
  COMPETITOR_IDENTIFICATION_SYSTEM_PROMPT,
  COMPETITOR_IDENTIFICATION_USER_PROMPT,
  COMPETITOR_ANALYSIS_SYSTEM_PROMPT,
  COMPETITOR_ANALYSIS_USER_PROMPT,
  MARKET_ANALYSIS_SYSTEM_PROMPT,
  MARKET_ANALYSIS_USER_PROMPT,
} from "@/lib/prompts/competitor-analysis";
import { STRATEGY_PROMPT } from "@/lib/prompts/strategy";
import {
  CREATIVE_SUGGESTION_SYSTEM_PROMPT,
  CREATIVE_SUGGESTION_USER_PROMPT,
  CREATIVE_BATCH_SYSTEM_PROMPT,
  CREATIVE_BATCH_USER_PROMPT,
} from "@/lib/prompts/creative-batch";
import type {
  CompetitorAnalysis,
  IdentifiedCompetitor,
  MarketAnalysisData,
  StrategyUserInputs,
  InferredAnalysisData,
  CreativeSuggestion,
  TrendResearchResult,
  EnhancedCreativeBrief,
  DataSourceUsed,
} from "@/types";

/**
 * Build a combined prompt from system + user messages for Manus.
 * Manus uses a single prompt instead of system/user message arrays.
 */
function buildPrompt(systemPrompt: string, userPrompt: string): string {
  return `${systemPrompt}\n\n---\n\n${userPrompt}\n\nAntworte ausschliesslich in validem JSON.`;
}

/**
 * Extract document context for AI prompts.
 * Prefers compressed data (token-efficient) over raw text.
 */
function getClientDocumentContext(documents: string | null, compressedData?: string | null): string {
  // Prefer compressed data if available
  if (compressedData) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { buildCompressedContext } = require("@/services/document-compression-pipeline");
      const compressed = JSON.parse(compressedData);
      return `\n\n${buildCompressedContext(compressed)}`;
    } catch { /* fall through to raw */ }
  }

  // Fallback: raw extracted text
  if (!documents) return "";
  try {
    const docs = JSON.parse(documents) as Array<{
      name: string;
      extractedText?: string;
    }>;
    const docsWithText = docs.filter((d) => d.extractedText);
    if (docsWithText.length === 0) return "";

    const parts = docsWithText.map(
      (d) => `[Dokument: ${d.name}]\n${d.extractedText}`
    );
    return `\n\n--- HOCHGELADENE KUNDENDOKUMENTE ---\nDie folgenden Dokumente wurden vom Kunden bereitgestellt und enthalten wichtigen Kontext.\n\n${parts.join("\n\n")}`;
  } catch {
    return "";
  }
}

// ── Logo Helper ──

/**
 * Convert a logo URL (Vercel Blob) to a Base64 data URI.
 * This ensures the logo is embedded directly in Manus-generated HTML
 * instead of relying on external URLs that may not be accessible.
 */
async function logoUrlToBase64(logoUrl: string | null | undefined): Promise<string | null> {
  if (!logoUrl) return null;
  try {
    const response = await fetch(logoUrl, {
      headers: { Accept: "image/*" },
    });
    if (!response.ok) {
      console.warn(`[Logo] Failed to fetch logo: ${response.status} ${response.statusText}`);
      return logoUrl; // Fallback to original URL
    }
    const contentType = response.headers.get("content-type") || "image/png";
    const buffer = Buffer.from(await response.arrayBuffer());
    // Skip base64 for very large images (> 2MB) — Manus prompt would be too long
    if (buffer.length > 2 * 1024 * 1024) {
      console.warn(`[Logo] Image too large for Base64 (${(buffer.length / 1024 / 1024).toFixed(1)}MB), using URL`);
      return logoUrl;
    }
    const base64 = buffer.toString("base64");
    return `data:${contentType};base64,${base64}`;
  } catch (error) {
    console.warn("[Logo] Failed to convert to Base64:", error instanceof Error ? error.message : "Unknown");
    return logoUrl; // Fallback to original URL
  }
}

// ── Brand Style Guide Generation ──

export async function generateStyleguide(
  clientId: string
): Promise<{ manusOutputUrl: string | null }> {
  const client = await prisma.client.findUniqueOrThrow({
    where: { id: clientId },
    include: { agency: { select: { name: true, logo: true, logoDark: true, website: true, primaryColor: true, secondaryColor: true, accentColor: true, brandFont: true } } },
  });

  const manus = getManusClient();

  const crawledData = client.crawledData
    ? JSON.parse(client.crawledData)
    : null;

  // Build agency branding context for white-label output
  const agencyBranding = client.agency ? {
    agencyName: client.agency.name,
    agencyLogo: parseAgencyLogo(client.agency.logo),
    agencyWebsite: client.agency.website,
    primaryColor: client.agency.primaryColor,
    secondaryColor: client.agency.secondaryColor,
    accentColor: client.agency.accentColor,
    brandFont: client.agency.brandFont,
  } : null;

  try {
    // Convert logo URL to Base64 data URI so it's embedded directly in Manus HTML
    const logoBase64 = await logoUrlToBase64(client.logoUrl);

    // Build the prompt — Manus creates the full visual output, no JSON needed
    const documentContext = getClientDocumentContext(client.documents, client.compressedData);
    const prompt = BRAND_STYLEGUIDE_PROMPT(
      client.name,
      client.website || "",
      client.industry || "",
      crawledData ? JSON.stringify(crawledData, null, 2) : "",
      agencyBranding,
      client.instagramUrl,
      client.tiktokUrl,
      logoBase64
    ) + documentContext;

    // Execute with shareable link so the user can view the result
    const result = await trackedExecuteManusTaskFull(manus, prompt, { clientId, operationType: "styleguide", targetRecordId: clientId }, {
      shareable: true,
      mode: "quality",
    });

    console.log(`Styleguide Manus Task result: taskId=${result.taskId}, URL=${result.taskUrl}, text=${result.text ? `${result.text.length} chars` : "empty"}, fileUrls=${JSON.stringify(result.fileUrls)}`);

    // If deferred to cron poller, the result text is empty — keep status as GENERATING
    // but still try to download HTML if fileUrls are available (edge case: task completed
    // right at the polling boundary but returned empty text with valid fileUrls)
    if (!result.text && result.taskId && result.fileUrls.length === 0) {
      // Verify a PendingManusTask actually exists for cron to pick up.
      // If Manus returned "completed" but with no output (e.g. task paused at step 3/4),
      // the safety net may have been deleted — in that case, mark as FAILED immediately.
      const safetyNet = await prisma.pendingManusTask.findUnique({
        where: { manusTaskId: result.taskId },
        select: { id: true },
      });

      if (!safetyNet) {
        // SAFETY: Never overwrite a COMPLETED styleguide
        const existing = await prisma.styleguide.findUnique({ where: { clientId }, select: { status: true } });
        if (existing?.status === "COMPLETED") {
          console.log(`[Styleguide] Skipping FAILED update — styleguide already COMPLETED for client ${clientId}`);
          return { manusOutputUrl: result.taskUrl };
        }
        console.error(`[Styleguide] Manus task ${result.taskId} returned "completed" with no output and no safety net — marking FAILED`);
        await prisma.styleguide.upsert({
          where: { clientId },
          create: { clientId, colors: [], typography: "{}", toneOfVoice: "", brandValues: [], manusTaskId: result.taskId, manusOutputUrl: result.taskUrl, status: "FAILED" },
          update: { manusTaskId: result.taskId, manusOutputUrl: result.taskUrl, status: "FAILED" },
        });
        await prisma.client.update({
          where: { id: clientId },
          data: { workflowStatus: "IDLE" },
        });
        return { manusOutputUrl: result.taskUrl };
      }

      console.log(`Styleguide for client ${clientId} deferred to cron poller (taskId: ${result.taskId})`);
      await prisma.styleguide.upsert({
        where: { clientId },
        create: { clientId, colors: [], typography: "{}", toneOfVoice: "", brandValues: [], manusTaskId: result.taskId, manusOutputUrl: result.taskUrl, status: "GENERATING" },
        update: { manusTaskId: result.taskId, manusOutputUrl: result.taskUrl, status: "GENERATING" },
      });
      return { manusOutputUrl: result.taskUrl };
    }

    // Download HTML content with retry logic (shared with manus-finalizer)
    const { downloadAndCleanHtml } = await import("@/services/manus-finalizer");
    const htmlContent = await downloadAndCleanHtml(result.fileUrls, `styleguide client ${clientId}`);

    // Save to database — store HTML content as the primary deliverable
    // SAFETY: Never overwrite a COMPLETED styleguide with FAILED
    const styleguideStatus = htmlContent ? "COMPLETED" : "FAILED";
    if (styleguideStatus === "FAILED") {
      const existing = await prisma.styleguide.findUnique({ where: { clientId }, select: { status: true } });
      if (existing?.status === "COMPLETED") {
        console.log(`[Styleguide] HTML download failed but styleguide already COMPLETED — keeping COMPLETED for client ${clientId}`);
        return { manusOutputUrl: result.taskUrl };
      }
    }
    await prisma.styleguide.upsert({
      where: { clientId },
      create: {
        clientId,
        colors: [],
        typography: "{}",
        toneOfVoice: "",
        brandValues: [],
        manusOutputUrl: result.taskUrl,
        manusTaskId: result.taskId,
        manusHtmlContent: htmlContent,
        status: styleguideStatus,
      },
      update: {
        manusOutputUrl: result.taskUrl,
        manusTaskId: result.taskId,
        manusHtmlContent: htmlContent,
        status: styleguideStatus,
      },
    });

    // Enrich client brain with styleguide data
    try {
      const { enrichClientBrain } = await import("@/services/intelligence-layer");
      const { postProcessStyleguide } = await import("@/services/analysis-post-processor");
      const agencyId = client.agencyId;
      const structured = await postProcessStyleguide(clientId, agencyId).catch(() => null);
      if (structured) {
        await enrichClientBrain(clientId, {
          source: "analysis_styleguide",
          tone: structured.tone || undefined,
          visualDirection: structured.visualRules?.join(", ") || undefined,
          positioning: structured.brandPersonality || undefined,
          contentPillars: structured.keyMessages || [],
        });
      }
    } catch (enrichError) {
      console.error("[enrichClientBrain] styleguide enrichment failed:", enrichError);
    }

    return { manusOutputUrl: result.taskUrl };
  } catch (error) {
    // SAFETY: Never overwrite a COMPLETED styleguide with FAILED
    const existing = await prisma.styleguide.findUnique({ where: { clientId }, select: { status: true } });
    if (existing?.status !== "COMPLETED") {
      await prisma.styleguide.upsert({
        where: { clientId },
        create: { clientId, colors: [], typography: "{}", toneOfVoice: "", brandValues: [], status: "FAILED" },
        update: { status: "FAILED" },
      });
    } else {
      console.log(`[Styleguide] Exception caught but styleguide already COMPLETED — keeping COMPLETED for client ${clientId}`);
    }
    throw error;
  }
}

// ── Competitor Identification & Analysis ──

export async function identifyCompetitors(
  clientId: string
): Promise<IdentifiedCompetitor[]> {
  const client = await prisma.client.findUniqueOrThrow({
    where: { id: clientId },
  });

  const manus = getManusClient();

  const crawledData = client.crawledData
    ? JSON.parse(client.crawledData)
    : null;

  const documentContext = getClientDocumentContext(client.documents, client.compressedData);
  const prompt = buildPrompt(
    COMPETITOR_IDENTIFICATION_SYSTEM_PROMPT,
    COMPETITOR_IDENTIFICATION_USER_PROMPT(
      client.name,
      client.website || "",
      client.industry || "",
      crawledData ? JSON.stringify(crawledData, null, 2) : ""
    )
  ) + documentContext;

  const result = await trackedExecuteManusTaskJSON<{ competitors: IdentifiedCompetitor[] }>(manus, prompt, { clientId, operationType: "competitor_identify" });
  return result.competitors || [];
}

export async function analyzeCompetitor(
  clientId: string,
  competitorName: string,
  competitorWebsite: string,
  crawledCompetitorData: string
): Promise<CompetitorAnalysis> {
  const client = await prisma.client.findUniqueOrThrow({
    where: { id: clientId },
    include: { styleguide: true },
  });

  const manus = getManusClient();

  const prompt = buildPrompt(
    COMPETITOR_ANALYSIS_SYSTEM_PROMPT,
    COMPETITOR_ANALYSIS_USER_PROMPT(
      client.name,
      client.industry || "",
      competitorName,
      competitorWebsite,
      crawledCompetitorData
    )
  );

  const analysis = await trackedExecuteManusTaskJSON<CompetitorAnalysis>(manus, prompt, { clientId, operationType: "competitor_analyze" });

  // Save to database
  await prisma.competitor.create({
    data: {
      clientId,
      name: competitorName,
      website: competitorWebsite,
      analysis: JSON.stringify({
        strengths: analysis.strengths,
        weaknesses: analysis.weaknesses,
        differentiators: analysis.differentiators,
        summary: analysis.summary,
      }),
      swotAnalysis: analysis.swotAnalysis
        ? JSON.stringify(analysis.swotAnalysis)
        : null,
      marketPosition: analysis.marketPosition || null,
      pricingStrategy: analysis.pricingStrategy || null,
      contentStrategy: analysis.contentStrategy || null,
      socialMediaPresence: analysis.socialMediaPresence
        ? JSON.stringify(analysis.socialMediaPresence)
        : null,
    },
  });

  // Enrich client brain with competitor insights
  try {
    const { enrichClientBrain } = await import("@/services/intelligence-layer");
    await enrichClientBrain(clientId, {
      source: "analysis_competitors",
      positioning: analysis.marketPosition || undefined,
      strategicInsights: [
        analysis.contentStrategy ? `Wettbewerber Content-Strategie: ${analysis.contentStrategy}` : "",
        analysis.pricingStrategy ? `Wettbewerber Pricing: ${analysis.pricingStrategy}` : "",
      ].filter(Boolean),
    });
  } catch (enrichError) {
    console.error("[enrichClientBrain] competitor enrichment failed:", enrichError);
  }

  return analysis;
}

export async function generateFullCompetitorAnalysis(
  clientId: string
): Promise<{ competitors: CompetitorAnalysis[]; marketAnalysis: MarketAnalysisData }> {
  const client = await prisma.client.findUniqueOrThrow({
    where: { id: clientId },
  });

  // Update market analysis status
  await prisma.marketAnalysis.upsert({
    where: { clientId },
    create: {
      clientId,
      marketOverview: "",
      trends: "[]",
      opportunities: "[]",
      threats: "[]",
      status: "GENERATING",
    },
    update: { status: "GENERATING" },
  });

  try {
    // Step 1: Identify competitors via Manus
    const identified = await identifyCompetitors(clientId);

    // Step 2: Crawl and analyze each competitor
    const competitorAnalyses: CompetitorAnalysis[] = [];

    for (const comp of identified) {
      try {
        const crawledData = await crawlWebsite(comp.website);
        const analysis = await analyzeCompetitor(
          clientId,
          comp.name,
          comp.website,
          JSON.stringify(crawledData, null, 2)
        );
        competitorAnalyses.push(analysis);
      } catch (error) {
        console.error(`Failed to analyze competitor ${comp.name}:`, error);
      }
    }

    // Step 3: Generate overall market analysis via Manus
    const manus = getManusClient();

    const competitorSummaries = competitorAnalyses
      .map(
        (a, i) =>
          `Konkurrent ${i + 1}: ${a.summary}\nStärken: ${a.strengths.join(", ")}\nSchwächen: ${a.weaknesses.join(", ")}\nMarktposition: ${a.marketPosition || "N/A"}`
      )
      .join("\n\n");

    const marketPrompt = buildPrompt(
      MARKET_ANALYSIS_SYSTEM_PROMPT,
      MARKET_ANALYSIS_USER_PROMPT(
        client.name,
        client.industry || "",
        competitorSummaries
      )
    );

    const marketAnalysis = await trackedExecuteManusTaskJSON<MarketAnalysisData>(manus, marketPrompt, { clientId, operationType: "market_analysis" });

    // Save market analysis to database
    await prisma.marketAnalysis.upsert({
      where: { clientId },
      create: {
        clientId,
        marketOverview: marketAnalysis.marketOverview,
        trends: JSON.stringify(marketAnalysis.trends),
        opportunities: JSON.stringify(marketAnalysis.opportunities),
        threats: JSON.stringify(marketAnalysis.threats),
        targetSegments: marketAnalysis.targetSegments
          ? JSON.stringify(marketAnalysis.targetSegments)
          : null,
        recommendations: marketAnalysis.recommendations
          ? JSON.stringify(marketAnalysis.recommendations)
          : null,
        status: "COMPLETED",
      },
      update: {
        marketOverview: marketAnalysis.marketOverview,
        trends: JSON.stringify(marketAnalysis.trends),
        opportunities: JSON.stringify(marketAnalysis.opportunities),
        threats: JSON.stringify(marketAnalysis.threats),
        targetSegments: marketAnalysis.targetSegments
          ? JSON.stringify(marketAnalysis.targetSegments)
          : null,
        recommendations: marketAnalysis.recommendations
          ? JSON.stringify(marketAnalysis.recommendations)
          : null,
        status: "COMPLETED",
      },
    });

    return { competitors: competitorAnalyses, marketAnalysis };
  } catch (error) {
    await prisma.marketAnalysis.upsert({
      where: { clientId },
      create: {
        clientId,
        marketOverview: "",
        trends: "[]",
        opportunities: "[]",
        threats: "[]",
        status: "FAILED",
      },
      update: { status: "FAILED" },
    });
    throw error;
  }
}

// ── Post-Styleguide Steps (shared between inline workflow and deferred finalizer) ──

export async function runPostStyleguideSteps(clientId: string): Promise<void> {
  // Auto-crawl product/service catalog for all clients with a website
  try {
    const client = await prisma.client.findUnique({
      where: { id: clientId },
      select: { industry: true, website: true },
    });
    if (client?.website) {
      const { syncProductCatalog } = await import("@/services/product-sync-service");
      console.log(`[PostStyleguide] Auto-crawling products/services for client ${clientId}`);
      await syncProductCatalog(clientId, { maxProducts: 50 });
    }
  } catch (err) {
    console.error("[PostStyleguide] Product/service catalog crawl failed (non-fatal):", err instanceof Error ? err.message : "Unknown");
  }

  // Initialize Client Brain (3-layer intelligence)
  try {
    const { initializeClientBrain } = await import("@/services/intelligence-layer");
    console.log(`[PostStyleguide] Initializing client brain for ${clientId}`);
    await initializeClientBrain(clientId);
  } catch (err) {
    console.error("[PostStyleguide] Client brain init failed (non-fatal):", err instanceof Error ? err.message : "Unknown");
  }

  // Post-process all analysis outputs into structured JSON
  try {
    const { runAllPostProcessors } = await import("@/services/analysis-post-processor");
    const client = await prisma.client.findUnique({ where: { id: clientId }, select: { agencyId: true } });
    if (client) {
      console.log(`[PostStyleguide] Running analysis post-processors for ${clientId}`);
      await runAllPostProcessors(clientId, client.agencyId);
    }
  } catch (err) {
    console.error("[PostStyleguide] Post-processing failed (non-fatal):", err instanceof Error ? err.message : "Unknown");
  }
}

// ── Post-Strategy Steps (shared between inline and deferred finalizer) ──

export async function runPostStrategySteps(clientId: string, strategyId: string): Promise<void> {
  // Enrich client brain with strategy data
  try {
    const { enrichClientBrain } = await import("@/services/intelligence-layer");
    const strategy = await prisma.strategy.findUnique({ where: { id: strategyId } });
    const structured = strategy?.structuredData ? JSON.parse(strategy.structuredData) : null;
    if (structured) {
      await enrichClientBrain(clientId, {
        source: "strategy_generation",
        contentPillars: structured.contentPillars?.map((p: { name: string }) => p.name) || [],
        creativeAngles: structured.angles?.map((a: { name: string; hook: string }) => `${a.name}: ${a.hook}`) || [],
        targetAudience: structured.targetPersonas?.map((p: { name: string }) => p.name).join(", ") || undefined,
        strategicInsights: structured.kpis?.map((k: { metric: string; target: string }) => `KPI: ${k.metric} → ${k.target}`) || [],
      });
    }
  } catch (err) {
    console.error("[PostStrategy] Brain enrichment failed (non-fatal):", err instanceof Error ? err.message : "Unknown");
  }
}

// ── Full Automated Workflow ──

export async function runFullAnalysisWorkflow(clientId: string): Promise<void> {
  // Set workflow status to ANALYZING
  await prisma.client.update({
    where: { id: clientId },
    data: { workflowStatus: "ANALYZING" },
  });

  try {
    // Run styleguide generation (competitor analysis is triggered separately if needed)
    await generateStyleguide(clientId);

    // Run post-styleguide steps (product crawl, brain init, post-processors)
    await runPostStyleguideSteps(clientId);

    // Only set READY if styleguide is actually done — if deferred to cron, keep ANALYZING
    const finalStyleguide = await prisma.styleguide.findUnique({
      where: { clientId },
      select: { status: true },
    });
    if (finalStyleguide?.status === "GENERATING") {
      console.log(`[Workflow] Styleguide deferred to cron poller — keeping workflowStatus ANALYZING for ${clientId}`);
      // Keep ANALYZING — cron poller + manus-finalizer will set READY when done
    } else {
      await prisma.client.update({
        where: { id: clientId },
        data: { workflowStatus: "READY" },
      });
    }
  } catch (error) {
    console.error("Workflow failed:", error);
    const client = await prisma.client.findUnique({
      where: { id: clientId },
      include: { styleguide: true, marketAnalysis: true },
    });

    // Only set READY if the styleguide is actually completed — not just if a record exists
    const styleguideCompleted = client?.styleguide?.status === "COMPLETED";
    if (styleguideCompleted) {
      await prisma.client.update({
        where: { id: clientId },
        data: { workflowStatus: "READY" },
      });
    } else {
      await prisma.client.update({
        where: { id: clientId },
        data: { workflowStatus: "IDLE" },
      });
    }
  }
}

// ── Strategy Generation ──

export async function generateStrategy(
  clientId: string,
  userInputs?: StrategyUserInputs,
  existingStrategyId?: string
): Promise<{ manusOutputUrl: string | null }> {
  const client = await prisma.client.findUniqueOrThrow({
    where: { id: clientId },
    include: {
      styleguide: true,
      competitors: true,
      marketAnalysis: true,
      agency: { select: { name: true, logo: true, logoDark: true, website: true, primaryColor: true, secondaryColor: true, accentColor: true, brandFont: true } },
    },
  });

  const manus = getManusClient();

  // Build agency branding context for white-label output
  const agencyBranding = client.agency ? {
    agencyName: client.agency.name,
    agencyLogo: parseAgencyLogo(client.agency.logo),
    agencyWebsite: client.agency.website,
    primaryColor: client.agency.primaryColor,
    secondaryColor: client.agency.secondaryColor,
    accentColor: client.agency.accentColor,
    brandFont: client.agency.brandFont,
  } : null;

  // Prepare styleguide summary
  const styleguideStr = client.styleguide
    ? `Tone of Voice: ${client.styleguide.toneOfVoice}\nMarkenwerte: ${client.styleguide.brandValues.join(", ")}\nPersönlichkeit: ${client.styleguide.brandPersonality || "N/A"}\nMission: ${client.styleguide.brandMission || "N/A"}`
    : "Kein Styleguide verfügbar";

  // Prepare market analysis summary
  const marketStr = client.marketAnalysis
    ? `Marktübersicht: ${client.marketAnalysis.marketOverview}\nChancen: ${JSON.parse(client.marketAnalysis.opportunities).map((o: { title: string }) => o.title).join(", ")}`
    : client.competitors
        .map((c) => {
          const analysis = JSON.parse(c.analysis);
          return `${c.name}: ${analysis.summary}`;
        })
        .join("\n");

  // Build inferred analysis data from styleguide, market analysis, competitors
  const inferredData: InferredAnalysisData = {
    targetAudience: client.marketAnalysis?.targetSegments
      ? JSON.parse(client.marketAnalysis.targetSegments).map((s: { name: string; description: string }) => `${s.name}: ${s.description}`).join("; ")
      : client.styleguide?.targetAudience || "Aus Analyse nicht verfügbar",
    industry: client.industry || "Nicht angegeben",
    offer: client.styleguide?.brandMission || "Aus Analyse übernommen",
    positioning: client.styleguide?.positioning || "Aus Analyse übernommen",
    tone: client.styleguide?.toneOfVoice || "Professionell",
    painPoints: [],
    competitors: client.competitors.map((c) => c.name),
  };

  // Extract pain points from market analysis threats
  if (client.marketAnalysis?.threats) {
    try {
      const threats = JSON.parse(client.marketAnalysis.threats);
      inferredData.painPoints = threats.map((t: { title: string }) => t.title);
    } catch { /* ignore parse errors */ }
  }

  const inputs: StrategyUserInputs = userInputs || {
    goal: "Brand Awareness",
    budget: 1000,
    targetAudience: "Automatisch aus Analyse",
    platforms: ["Instagram", "Facebook"],
  };

  // Use existing strategy record (created by API route) or create a new one
  let strategyId: string;
  if (existingStrategyId) {
    strategyId = existingStrategyId;
  } else {
    const strategyRecord = await prisma.strategy.create({
      data: {
        clientId,
        title: `Meta Ads Strategie — ${client.name}`,
        description: "",
        targetAudience: inputs.targetAudience,
        budget: inputs.budget,
        exactBudget: inputs.budget,
        frequencyDays: 7,
        aiRecommendation: "",
        goal: inputs.goal,
        userInputs: JSON.stringify(inputs),
        status: "GENERATING",
      },
    });
    strategyId = strategyRecord.id;
  }

  try {
    // Convert logo URL to Base64 data URI so it's embedded directly in Manus HTML
    const logoBase64 = await logoUrlToBase64(client.logoUrl);

    const documentContext = getClientDocumentContext(client.documents, client.compressedData);

    // Inject 3-layer intelligence context
    let intelligenceContext = "";
    try {
      const { getUnifiedContext } = await import("@/services/intelligence-layer");
      const unified = await getUnifiedContext(clientId);
      intelligenceContext = `\n\n--- INTELLIGENCE LAYERS ---\n${unified.prompt}`;
    } catch { /* non-critical */ }

    // Inject structured analysis context
    let analysisPrompt = "";
    try {
      const { getAnalysisContext, buildAnalysisPrompt } = await import("@/services/analysis-post-processor");
      const analysisCtx = await getAnalysisContext(clientId);
      analysisPrompt = `\n\n--- ANALYSE-KONTEXT ---\n${buildAnalysisPrompt(analysisCtx)}`;
    } catch { /* non-critical */ }

    const prompt = STRATEGY_PROMPT(
      client.name,
      client.industry || "",
      styleguideStr,
      marketStr,
      inputs,
      inferredData,
      agencyBranding,
      { instagramUrl: client.instagramUrl, tiktokUrl: client.tiktokUrl },
      logoBase64
    ) + documentContext + intelligenceContext + analysisPrompt;

    const result = await trackedExecuteManusTaskFull(manus, prompt, { clientId, operationType: "strategy", targetRecordId: strategyId }, {
      shareable: true,
      mode: "quality",
    });

    console.log(`Strategy Manus Task completed: ${result.taskId}, URL: ${result.taskUrl}`);

    // If deferred to cron poller, keep status as GENERATING — but verify safety net exists
    if (!result.text && result.taskId && result.fileUrls.length === 0) {
      const safetyNet = await prisma.pendingManusTask.findUnique({
        where: { manusTaskId: result.taskId },
        select: { id: true },
      });

      if (!safetyNet) {
        console.error(`[Strategy] Manus task ${result.taskId} returned "completed" with no output and no safety net — marking FAILED`);
        await prisma.strategy.update({
          where: { id: strategyId },
          data: { manusTaskId: result.taskId, manusOutputUrl: result.taskUrl, status: "FAILED" },
        });
        return { manusOutputUrl: result.taskUrl };
      }

      await prisma.strategy.update({
        where: { id: strategyId },
        data: { manusTaskId: result.taskId, manusOutputUrl: result.taskUrl, status: "GENERATING" },
      });
      return { manusOutputUrl: result.taskUrl };
    }

    // Download HTML content with retry logic (shared with manus-finalizer)
    const { downloadAndCleanHtml } = await import("@/services/manus-finalizer");
    const htmlContent = await downloadAndCleanHtml(result.fileUrls, `strategy ${strategyId}`);

    // Update strategy record with Manus output
    const strategyStatus = htmlContent ? "COMPLETED" : "FAILED";
    await prisma.strategy.update({
      where: { id: strategyId },
      data: {
        manusOutputUrl: result.taskUrl,
        manusTaskId: result.taskId,
        manusHtmlContent: htmlContent,
        status: strategyStatus,
      },
    });

    // Post-process: Extract structured strategy data via Gemini
    try {
      const structuredStrategy = await extractStructuredStrategy(
        clientId,
        strategyId,
        client.agencyId,
        htmlContent,
        inputs,
      );
      if (structuredStrategy) {
        await prisma.strategy.update({
          where: { id: strategyId },
          data: {
            structuredData: JSON.stringify(structuredStrategy),
            // Persist detailed personas so creative generation can use them
            ...(structuredStrategy.targetPersonas?.length
              ? {
                  targetAudienceDetails: JSON.stringify({
                    primaryPersona: structuredStrategy.targetPersonas[0] || null,
                    secondaryPersona: structuredStrategy.targetPersonas[1] || null,
                    allPersonas: structuredStrategy.targetPersonas,
                  }),
                }
              : {}),
          },
        });
      }
    } catch (ppErr) {
      console.error("[Strategy] Structured extraction failed (non-fatal):", ppErr instanceof Error ? ppErr.message : "Unknown");
    }

    // Update workflow status (only if strategy HTML was successful)
    if (strategyStatus === "COMPLETED") {
      await prisma.client.update({
        where: { id: clientId },
        data: { workflowStatus: "READY" },
      });
    }

    // Enrich client brain with strategy data (shared helper)
    await runPostStrategySteps(clientId, strategyId);

    return { manusOutputUrl: result.taskUrl };
  } catch (error) {
    await prisma.strategy.update({
      where: { id: strategyId },
      data: { status: "FAILED" },
    });
    // Don't leave workflowStatus stuck — reset to READY (styleguide is done)
    await prisma.client.update({
      where: { id: clientId },
      data: { workflowStatus: "READY" },
    }).catch(() => {});
    throw error;
  }
}

// ── Structured Strategy Extraction ──

export interface StructuredStrategy {
  contentPillars: Array<{ name: string; description: string; frequency: string }>;
  angles: Array<{ name: string; hook: string; targetEmotion: string; bestFor: string }>;
  channelStrategy: Array<{ platform: string; role: string; formats: string[]; frequency: string }>;
  kpis: Array<{ metric: string; target: string; importance: string }>;
  budgetSplit: Array<{ category: string; percentage: number; description: string }>;
  targetPersonas: Array<{ name: string; age: string; painPoints: string[]; desires: string[] }>;
}

export async function extractStructuredStrategy(
  clientId: string,
  strategyId: string,
  agencyId: string,
  htmlContent: string | null,
  inputs?: StrategyUserInputs | null,
): Promise<StructuredStrategy | null> {
  const gemini = await getGeminiClientForAgency(agencyId);

  // Build input from HTML or strategy record
  let inputText = "";
  if (htmlContent) {
    inputText = htmlContent.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().substring(0, 8000);
  } else {
    const strategy = await prisma.strategy.findUnique({ where: { id: strategyId } });
    if (!strategy) return null;
    inputText = [strategy.title, strategy.description, strategy.aiRecommendation, strategy.creativeStrategy, strategy.channelStrategy].filter(Boolean).join("\n");
  }

  if (inputText.length < 50) return null;

  await checkBalance(agencyId, ESTIMATED_COSTS.gemini);

  return trackedGeminiGenerateJSON<StructuredStrategy>(
    gemini,
    `Du bist ein Performance Marketing Strategist. Extrahiere strukturierte Strategie-Daten aus dem gegebenen Text. Die "angles" sind KRITISCH — sie muessen kreativ, spezifisch und als Ad-Hooks verwendbar sein. Antworte ausschliesslich in validem JSON.`,
    `Extrahiere die Strategie-Daten:\n\n${inputText}\n\nBudget: ${inputs?.budget ?? "Nicht angegeben"}€/Monat\nZiel: ${inputs?.goal || "Nicht angegeben"}\n\nAntworte im JSON-Format:\n{
  "contentPillars": [{"name":"...", "description":"...", "frequency":"z.B. 2x/Woche"}],
  "angles": [{"name":"Angle-Name", "hook":"Konkreter Ad-Hook (max 8 Worte)", "targetEmotion":"Welche Emotion wird angesprochen", "bestFor":"TOFU/MOFU/BOFU"}],
  "channelStrategy": [{"platform":"Instagram/Facebook/TikTok", "role":"Wofuer wird der Kanal genutzt", "formats":["Reels","Story","Feed"], "frequency":"z.B. 3x/Woche"}],
  "kpis": [{"metric":"z.B. CTR", "target":"z.B. >1.5%", "importance":"hoch/mittel/niedrig"}],
  "budgetSplit": [{"category":"z.B. Awareness", "percentage":40, "description":"..."}],
  "targetPersonas": [{"name":"Persona-Name", "age":"25-35", "painPoints":["..."], "desires":["..."]}]
}\n\nWICHTIG:\n- Mindestens 5 verschiedene angles\n- Angles muessen als echte Ad-Headlines funktionieren\n- Content Pillars: 3-5 Stueck\n- Personas: 2-3 Stueck`,
    { clientId, agencyId, operationType: "strategy" },
  );
}

// ── Ad Text Generation (Gemini Flash) ──

export async function generateAdTexts(
  clientId: string,
  context: string
): Promise<{ headlines: string[]; primaryTexts: string[] }> {
  const client = await prisma.client.findUniqueOrThrow({
    where: { id: clientId },
    include: { styleguide: true },
  });
  const gemini = await getGeminiClientForAgency(client.agencyId);

  const systemPrompt = `Du bist ein erfahrener Werbetexter für Social Media Ads. Du schreibst knackige, conversion-optimierte Texte.`;

  const userPrompt = `Erstelle Werbetexte für eine Social Media Ad.

Kunde: ${client.name}
Tone of Voice: ${client.styleguide?.toneOfVoice || "Professionell und einladend"}
Markenwerte: ${client.styleguide?.brandValues?.join(", ") || "Qualität, Innovation"}
Kontext: ${context}

Erstelle Texte im folgenden JSON-Format:
{
  "headlines": ["Headline 1", "Headline 2", "Headline 3"],
  "primaryTexts": ["Text 1", "Text 2", "Text 3"]
}`;

  return trackedGeminiGenerateJSON<{ headlines: string[]; primaryTexts: string[] }>(gemini, systemPrompt, userPrompt, { clientId, operationType: "ad_texts" });
}

// ── Creative Suggestion (Gemini Flash) ──

export async function suggestCreativeFrequency(
  clientId: string,
  strategyId: string
): Promise<CreativeSuggestion> {
  const clientRow = await prisma.client.findUniqueOrThrow({
    where: { id: clientId },
    select: { agencyId: true },
  });
  const gemini = await getGeminiClientForAgency(clientRow.agencyId);

  const strategy = await prisma.strategy.findUnique({
    where: { id: strategyId },
  });
  if (!strategy) throw new Error("Strategie nicht gefunden");

  const goal = strategy.goal || "Brand Awareness";
  const budget = strategy.exactBudget ?? strategy.budget;
  const creativeStrategy = strategy.creativeStrategy || "";
  const channelStrategy = strategy.channelStrategy || "";

  // Build the isolated client context ("brain")
  const clientContext = await buildClientContext(clientId);

  const result = await trackedGeminiGenerateJSON<CreativeSuggestion>(
    gemini,
    CREATIVE_SUGGESTION_SYSTEM_PROMPT,
    CREATIVE_SUGGESTION_USER_PROMPT(
      goal,
      budget,
      creativeStrategy,
      channelStrategy,
      clientContext
    ),
    { clientId, operationType: "creative_suggest" }
  );

  // Build dataSourcesUsed deterministically by checking what data exists
  const client = await prisma.client.findUniqueOrThrow({
    where: { id: clientId },
    include: {
      styleguide: true,
      marketAnalysis: true,
      competitors: true,
      adPerformances: { take: 1 },
    },
  });

  const dataSourcesUsed: DataSourceUsed[] = [
    {
      name: "Styleguide",
      available: client.styleguide?.status === "COMPLETED",
      summary: client.styleguide?.status === "COMPLETED"
        ? "Marken-Styleguide mit Tonalität, Farben und visueller Identität"
        : "Kein Styleguide vorhanden",
    },
    {
      name: "Marktanalyse",
      available: !!client.marketAnalysis,
      summary: client.marketAnalysis
        ? "Marktanalyse mit Brancheninsights und Positionierung"
        : "Keine Marktanalyse vorhanden",
    },
    {
      name: "Wettbewerber",
      available: client.competitors.length > 0,
      summary: client.competitors.length > 0
        ? `${client.competitors.length} Wettbewerber analysiert`
        : "Keine Wettbewerber erfasst",
    },
    {
      name: "Kundendokumente",
      available: (() => {
        try {
          const docs = client.documents ? JSON.parse(client.documents) : [];
          return Array.isArray(docs) && docs.length > 0;
        } catch {
          return false;
        }
      })(),
      summary: (() => {
        try {
          const docs = client.documents ? JSON.parse(client.documents) : [];
          return Array.isArray(docs) && docs.length > 0
            ? `${docs.length} Dokument(e) hochgeladen`
            : "Keine Dokumente hochgeladen";
        } catch {
          return "Keine Dokumente hochgeladen";
        }
      })(),
    },
    {
      name: "Performance-Daten",
      available: client.adPerformances.length > 0,
      summary: client.adPerformances.length > 0
        ? "Historische Ad-Performance-Daten verfügbar"
        : "Keine Performance-Daten vorhanden",
    },
  ];

  return { ...result, dataSourcesUsed };
}

// ── Trend Research (Manus AI Web-Recherche) ──

export async function conductTrendResearch(
  clientId: string
): Promise<TrendResearchResult> {
  const client = await prisma.client.findUniqueOrThrow({
    where: { id: clientId },
  });

  const manus = getManusClient();

  // Get performance insights for more targeted research
  const performanceFeedback = await buildPerformanceFeedbackPrompt(clientId);

  const prompt = buildPrompt(
    TREND_RESEARCH_SYSTEM_PROMPT,
    TREND_RESEARCH_USER_PROMPT(
      client.name,
      client.industry || "Allgemein",
      performanceFeedback
    )
  );

  const result = await trackedExecuteManusTaskJSON<TrendResearchResult>(manus, prompt, { clientId, operationType: "trend_research" });

  // Save to database
  await prisma.trendResearch.create({
    data: {
      clientId,
      industry: client.industry || "Allgemein",
      searchQuery: `Trends ${client.industry} ${new Date().toISOString().split("T")[0]}`,
      findings: JSON.stringify(result.trends || []),
      hooks: JSON.stringify(result.hooks || []),
      newsItems: JSON.stringify(result.newsItems || []),
      manusTaskId: null,
      status: "COMPLETED",
    },
  });

  return result;
}

// ── Creative Batch Generation (Enhanced 6-Step Pipeline) ──
// 1. Trend Research (Manus AI)         → Web-Recherche nach Trends/Hooks
// 2. Performance Analysis              → Historische Daten analysieren
// 3. Ad Format Knowledge laden         → Alle Formate als Kontext
// 4. Briefs generieren (Gemini Flash)  → Entscheidet Format, schreibt Texte
// 5. In DB speichern                   → Mit Format, Trends, Feedback
// 6. Bilder generieren (Nano Banana)   → Dedizierte Bildgenerierung

export async function generateCreativeBatch(
  clientId: string,
  strategyId: string,
  batchId: string,
  weeklyCount: number,
  startDate: Date
): Promise<void> {
  try {
    // Mark batch as generating
    await prisma.creativeBatch.update({
      where: { id: batchId },
      data: { status: "GENERATING" },
    });

    // Load strategy and client data
    const strategy = await prisma.strategy.findUniqueOrThrow({
      where: { id: strategyId },
    });

    const client = await prisma.client.findUniqueOrThrow({
      where: { id: clientId },
      include: { styleguide: true },
    });

    const gemini = await getGeminiClientForAgency(client.agencyId);

    // Parse JSON fields from strategy
    const creativeStrategy = strategy.creativeStrategy
      ? JSON.parse(strategy.creativeStrategy)
      : null;
    const contentCalendar = strategy.contentCalendar
      ? JSON.parse(strategy.contentCalendar)
      : null;
    const channelStrategy = strategy.channelStrategy
      ? JSON.parse(strategy.channelStrategy)
      : null;
    const targetAudienceDetails = strategy.targetAudienceDetails
      ? JSON.parse(strategy.targetAudienceDetails)
      : null;

    const styleguideData = {
      tone: client.styleguide?.toneOfVoice || "Professional and approachable",
      colors: client.styleguide?.colorUsage
        ? client.styleguide.colorUsage
        : JSON.stringify(client.styleguide?.colors || []),
      imageryStyle: client.styleguide?.imageryStyle || "Modern, clean photography",
    };

    const concept = creativeStrategy?.concept || strategy.description;
    const contentPillars = creativeStrategy?.contentPillars || [];
    const personas = targetAudienceDetails
      ? [
          targetAudienceDetails.primaryPersona,
          targetAudienceDetails.secondaryPersona,
        ].filter(Boolean)
      : [];

    // Fallback: if no structured personas, use client/strategy targetAudience as explicit constraint
    const targetAudienceConstraint = personas.length === 0
      ? (client.targetAudience || strategy.targetAudience || "")
      : "";

    const channels = channelStrategy || [];
    const formats = creativeStrategy?.weeklyCreatives?.breakdown || [];

    // ══════════════════════════════════════════════════════════
    // STEP 1: Trend Research (Manus AI Web-Recherche)
    // ══════════════════════════════════════════════════════════
    let trendDataStr = "";
    let trendResearchId: string | null = null;

    // DEMO plan blocks Manus (the trend-research backend). Skip step 1
    // entirely so we don't generate plan-gate errors in the log.
    const planRow = await prisma.agency.findUnique({
      where: { id: client.agencyId },
      select: { subscriptionPlan: true },
    });
    const isDemo = planRow?.subscriptionPlan === "DEMO";

    if (isDemo) {
      console.log(`[Pipeline] Step 1: Trend Research für ${client.name} — übersprungen (DEMO-Plan).`);
    } else try {
      console.log(`[Pipeline] Step 1: Trend Research für ${client.name}...`);

      // Check cache first — reuse if < 3 days old
      const threeDaysAgo = new Date();
      threeDaysAgo.setDate(threeDaysAgo.getDate() - 3);
      const cachedTrend = await prisma.trendResearch.findFirst({
        where: { clientId, status: "COMPLETED", createdAt: { gte: threeDaysAgo } },
        orderBy: { createdAt: "desc" },
      });

      let trendResult;
      if (cachedTrend) {
        console.log(`[Pipeline] Trend Research cached (${cachedTrend.id}), reusing`);
        const safeParseArr = (json: string | null) => { try { return JSON.parse(json || "[]"); } catch { return []; } };
        trendResult = {
          trends: safeParseArr(cachedTrend.findings),
          hooks: safeParseArr(cachedTrend.hooks),
          newsItems: safeParseArr(cachedTrend.newsItems),
        };
      } else {
        trendResult = await conductTrendResearch(clientId);
      }

      const latestTrend = cachedTrend || await prisma.trendResearch.findFirst({
        where: { clientId, status: "COMPLETED" },
        orderBy: { createdAt: "desc" },
      });
      trendResearchId = latestTrend?.id || null;

      // Format trends for prompt injection
      const trendParts: string[] = [];
      if (trendResult.trends?.length > 0) {
        trendParts.push("TRENDS:");
        for (const t of trendResult.trends) {
          trendParts.push(`  - ${t.title}: ${t.description} [Relevanz: ${t.relevance}]`);
        }
      }
      if (trendResult.hooks?.length > 0) {
        trendParts.push("HOOK-IDEEN:");
        for (const h of trendResult.hooks) {
          trendParts.push(`  - "${h.hook}" → Format: ${h.format} | ${h.reasoning}`);
        }
      }
      if (trendResult.newsItems?.length > 0) {
        trendParts.push("AKTUELLE NEWS:");
        for (const n of trendResult.newsItems) {
          trendParts.push(`  - ${n.title}: ${n.summary} | Ad-Winkel: ${n.adAngle}`);
        }
      }
      trendDataStr = trendParts.join("\n");
    } catch (trendError) {
      console.warn("[Pipeline] Trend Research fehlgeschlagen, fahre ohne fort:", trendError);
    }

    // ══════════════════════════════════════════════════════════
    // STEP 2: Performance Analysis
    // ══════════════════════════════════════════════════════════
    let performanceFeedbackStr = "";
    try {
      console.log(`[Pipeline] Step 2: Performance Analysis...`);
      performanceFeedbackStr = await buildPerformanceFeedbackPrompt(clientId);
    } catch (perfError) {
      console.warn("[Pipeline] Performance Analysis fehlgeschlagen:", perfError);
    }

    // ══════════════════════════════════════════════════════════
    // STEP 3: Ad Format Knowledge Base
    // ══════════════════════════════════════════════════════════
    let adFormatKnowledgeStr = "";
    try {
      console.log(`[Pipeline] Step 3: Ad Format Knowledge laden...`);
      adFormatKnowledgeStr = await getAdFormatsForPrompt();
    } catch (formatError) {
      console.warn("[Pipeline] Ad Format Knowledge fehlgeschlagen:", formatError);
    }

    // ══════════════════════════════════════════════════════════
    // STEP 3b: Global Brain Context (Über-Gehirn)
    // ══════════════════════════════════════════════════════════
    let globalBrainContextStr = "";
    try {
      console.log(`[Pipeline] Step 3b: Global Brain Kontext laden...`);
      globalBrainContextStr = await buildGlobalBrainPrompt(clientId);
    } catch (brainError) {
      console.warn("[Pipeline] Global Brain Kontext fehlgeschlagen:", brainError);
    }

    // ══════════════════════════════════════════════════════════
    // STEP 4: Build Client Context & Generate Briefs (Gemini Flash)
    // ══════════════════════════════════════════════════════════
    console.log(`[Pipeline] Step 4: Briefs generieren via Gemini Flash...`);

    // Build the isolated client context ("brain")
    const clientContext = await buildClientContext(clientId);

    const userPrompt = CREATIVE_BATCH_USER_PROMPT(
      client.name,
      concept,
      JSON.stringify(contentPillars, null, 2),
      JSON.stringify(personas, null, 2),
      JSON.stringify(channels, null, 2),
      styleguideData,
      weeklyCount,
      JSON.stringify(formats, null, 2),
      {
        adFormatKnowledge: adFormatKnowledgeStr || undefined,
        trendData: trendDataStr || undefined,
        performanceFeedback: performanceFeedbackStr || undefined,
        clientContext,
        globalBrainContext: globalBrainContextStr || undefined,
        targetAudienceConstraint: targetAudienceConstraint || undefined,
      }
    );

    const parsed = await trackedGeminiGenerateJSON<
      { creatives?: EnhancedCreativeBrief[]; briefs?: EnhancedCreativeBrief[] } | EnhancedCreativeBrief[]
    >(gemini, CREATIVE_BATCH_SYSTEM_PROMPT, userPrompt, { clientId, operationType: "creative_batch_briefs" });

    const briefs: EnhancedCreativeBrief[] = Array.isArray(parsed)
      ? parsed
      : (parsed as { creatives?: EnhancedCreativeBrief[]; briefs?: EnhancedCreativeBrief[] }).creatives
        ?? (parsed as { creatives?: EnhancedCreativeBrief[]; briefs?: EnhancedCreativeBrief[] }).briefs
        ?? [];
    if (!briefs.length) throw new Error("AI hat keine Creatives generiert");

    // ══════════════════════════════════════════════════════════
    // STEP 5: Schedule Assignment & Save to DB
    // ══════════════════════════════════════════════════════════
    console.log(`[Pipeline] Step 5: ${briefs.length} Creatives in DB speichern...`);

    const dayNameToNumber: Record<string, number> = {
      montag: 1, dienstag: 2, mittwoch: 3, donnerstag: 4,
      freitag: 5, samstag: 6, sonntag: 0,
      monday: 1, tuesday: 2, wednesday: 3, thursday: 4,
      friday: 5, saturday: 6, sunday: 0,
    };

    let postingDays: number[];
    if (contentCalendar?.week1 && contentCalendar.week1.length > 0) {
      const daySet = new Set<number>();
      for (const entry of contentCalendar.week1) {
        const dayNum = dayNameToNumber[entry.day?.toLowerCase()];
        if (dayNum !== undefined) daySet.add(dayNum);
      }
      postingDays = daySet.size > 0 ? Array.from(daySet).sort() : [1, 3, 5];
    } else {
      postingDays = [1, 3, 5];
    }

    const scheduledDates: Date[] = [];
    const cursor = new Date(startDate);
    let briefIndex = 0;

    while (briefIndex < briefs.length) {
      if (postingDays.includes(cursor.getDay())) {
        const scheduled = new Date(cursor);
        scheduled.setHours(10, 0, 0, 0);
        scheduledDates.push(scheduled);
        briefIndex++;
      }
      cursor.setDate(cursor.getDate() + 1);
    }

    // Resolve ad format IDs from names
    const adFormats = await prisma.adFormat.findMany({
      where: { isActive: true },
      select: { id: true, name: true },
    });
    const adFormatMap = new Map(adFormats.map((f) => [f.name, f.id]));

    // Resolve websiteUrl from funnel config: funnel URLs have priority over client.website
    const resolveFunnelWebsiteUrl = (stage: string | null): string => {
      const s = (stage || "").toUpperCase();
      if (s === "TOFU" && client.funnelUrlTofu) return client.funnelUrlTofu;
      if (s === "MOFU" && client.funnelUrlMofu) return client.funnelUrlMofu;
      if (s === "BOFU" && client.funnelUrlBofu) return client.funnelUrlBofu;
      // Fallback: any configured funnel URL > client website
      if (client.funnelUrlBofu) return client.funnelUrlBofu;
      if (client.funnelUrlMofu) return client.funnelUrlMofu;
      if (client.funnelUrlTofu) return client.funnelUrlTofu;
      return client.website || "";
    };

    const creativeRecords = briefs.map((brief, i) => ({
      batchId,
      pillar: brief.pillar,
      platform: brief.platform,
      format: brief.format,
      adFormatId: brief.adFormatName ? adFormatMap.get(brief.adFormatName) || null : null,
      trendResearchId: trendResearchId,
      imagePrompt: brief.imagePrompt,
      imageSource: brief.imageSource || "nanobanana",
      productId: brief.productId || null,
      headline: brief.headline,
      primaryText: brief.primaryText,
      callToAction: brief.callToAction,
      funnelStage: brief.funnelStage || null,
      websiteUrl: resolveFunnelWebsiteUrl(brief.funnelStage || null),
      performanceFeedback: brief.performanceNote
        ? JSON.stringify({ note: brief.performanceNote, trend: brief.trendReference })
        : null,
      scheduledDate: scheduledDates[i],
      status: "GENERATING",
    }));

    await prisma.generatedCreative.createMany({
      data: creativeRecords,
    });

    const savedCreatives = await prisma.generatedCreative.findMany({
      where: { batchId },
      orderBy: { scheduledDate: "asc" },
    });

    // ══════════════════════════════════════════════════════════
    // STEP 6: Generate Images (Nano Banana API)
    // ══════════════════════════════════════════════════════════
    console.log(`[Pipeline] Step 6: ${savedCreatives.length} Bilder via Nano Banana generieren...`);

    let nanoBananaClient;
    try {
      nanoBananaClient = await getNanoBananaClientForAgency(client.agencyId);
    } catch {
      console.warn("[Pipeline] Kein Nano Banana Key — Bilder werden übersprungen");
      nanoBananaClient = null;
    }

    for (const creative of savedCreatives) {
      try {
        // Check if this creative should use a product image
        if (creative.productId && creative.imageSource === "product_catalog") {
          // Use real product photo — no NanoBanana needed, no extra cost
          const product = await prisma.product.findUnique({
            where: { id: creative.productId },
            select: { storedImageUrl: true, imageUrl: true },
          });
          const productImageUrl = product?.storedImageUrl || product?.imageUrl;
          if (productImageUrl) {
            await prisma.generatedCreative.update({
              where: { id: creative.id },
              data: {
                imageUrl: productImageUrl,
                status: "GENERATED",
              },
            });
            console.log(`[Pipeline] Creative ${creative.id}: Produktfoto verwendet (${creative.productId})`);
            continue;
          }
        }

        // Fallback: Generate image via Nano Banana
        if (nanoBananaClient) {
          const { trackedSubmitImageTask } = await import("@/lib/nanobanana");
          const { taskId } = await trackedSubmitImageTask(nanoBananaClient, creative.imagePrompt, {
            clientId,
            agencyId: client.agencyId,
            operationType: "image_generate",
          }, {
            callBackUrl: `${process.env.NEXTAUTH_URL || "http://127.0.0.1:3000"}/api/webhooks/nanobanana`,
          });

          await prisma.generatedCreative.update({
            where: { id: creative.id },
            data: {
              nanoBananaTaskId: taskId,
              imageSource: "nanobanana",
              status: "GENERATING",
            },
          });
        } else {
          await prisma.generatedCreative.update({
            where: { id: creative.id },
            data: { status: "GENERATED" },
          });
        }
      } catch (imageError) {
        console.error(
          `[Pipeline] Bildgenerierung fehlgeschlagen für Creative ${creative.id}:`,
          imageError
        );
        await prisma.generatedCreative.update({
          where: { id: creative.id },
          data: { status: "GENERATED" },
        });
      }
    }

    // ══════════════════════════════════════════════════════════
    // CHECK: Are all images already done, or still pending?
    // ══════════════════════════════════════════════════════════
    const pendingImages = await prisma.generatedCreative.count({
      where: { batchId, status: "GENERATING" },
    });

    if (pendingImages === 0) {
      // All images done (or no NanoBanana tasks) → mark as COMPLETED
      await prisma.creativeBatch.update({
        where: { id: batchId },
        data: { status: "COMPLETED" },
      });
      console.log(`[Pipeline] Creative Batch ${batchId} komplett: ${savedCreatives.length} Creatives erstellt`);

      // Notify agency that creatives are ready for review
      try {
        const clientRec = await prisma.client.findUnique({
          where: { id: clientId },
          select: { agencyId: true, name: true },
        });
        if (clientRec) {
          const { notifyCreativeUpdate } = await import("@/services/notification-service");
          await notifyCreativeUpdate({
            agencyId: clientRec.agencyId,
            clientId,
            clientName: clientRec.name,
            event: "generated",
            count: savedCreatives.length,
          });
        }
      } catch {
        // Non-blocking
      }
    } else {
      // Images still pending from NanoBanana → webhook or check-image will complete the batch
      await prisma.creativeBatch.update({
        where: { id: batchId },
        data: { status: "IMAGES_PENDING" },
      });
      console.log(`[Pipeline] Creative Batch ${batchId}: Text fertig, ${pendingImages} Bilder ausstehend`);
    }
  } catch (error) {
    console.error("Creative batch generation failed:", error);
    try {
      await prisma.creativeBatch.update({
        where: { id: batchId },
        data: { status: "FAILED" },
      });
    } catch (updateError) {
      console.error("Failed to update batch status to FAILED:", updateError);
    }
  }
}
