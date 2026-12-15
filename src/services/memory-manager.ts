/**
 * Memory Manager Service — "Memory Foam" System
 *
 * Three-tier compressed memory for intelligent campaign decisions:
 *
 * HOT MEMORY  (~500 tokens, refreshed every brain cycle / 30min)
 *   Current state: active campaigns, urgent signals, recent winners/losers
 *
 * WARM MEMORY (~1500 tokens, refreshed weekly)
 *   Proven patterns: audience model, format rankings, budget sweet spots
 *
 * COLD MEMORY (~500 tokens, refreshed monthly)
 *   Historical narrative: seasonal patterns, long-term evolution, lessons learned
 *
 * Compression chain:
 *   Raw AdPerformance (thousands of rows)
 *     → PerformanceSnapshot (pre-aggregated JSON)
 *       → Hot Memory (500 tokens, via Gemini)
 *         → Warm Memory (absorbs old hot, via Gemini)
 *           → Cold Memory (absorbs old warm, via Gemini)
 */

import { prisma } from "@/lib/prisma";
import { getGeminiClient, getGeminiClientForClient, trackedGeminiGenerateJSON } from "@/lib/gemini";

// ── Types ──

interface PerformanceMetrics {
  avgCtr: number;
  avgRoas: number;
  avgCpc: number;
  avgCpm: number;
  totalSpend: number;
  totalConversions: number;
  totalImpressions: number;
  totalClicks: number;
  avgFrequency: number;
  topFormats: Array<{ format: string; avgRoas: number; avgCtr: number; count: number }>;
  bestAudiences: Array<{ segment: string; avgRoas: number; avgCtr: number }>;
  placementPerformance: Array<{ placement: string; avgCtr: number; avgCpm: number }>;
}

interface PerformancePatterns {
  winningCreatives: Array<{ headline: string; format: string; ctr: number; roas: number; hook?: string }>;
  losingCreatives: Array<{ headline: string; format: string; ctr: number; roas: number; reason: string }>;
  fatiguedAds: Array<{ headline: string; frequency: number; ctrDrop: string }>;
  audienceInsights: string;
  seasonalNotes: string;
}

export type ContextProfile =
  | "campaign_creation"
  | "budget_optimization"
  | "targeting_decision"
  | "creative_direction"
  | "brain_orchestrator"
  | "brain_chat";

interface ProfileConfig {
  hotMemory: "full" | "summary" | "none";
  warmMemory: "full" | "performance" | "audience" | "creative" | "summary" | "none";
  coldMemory: "full" | "summary" | "none";
  includeStrategy: boolean;
  includeProducts: boolean;
  includeClientData: boolean;
  maxTotalTokens: number;
}

const PROFILE_CONFIGS: Record<ContextProfile, ProfileConfig> = {
  campaign_creation: {
    hotMemory: "full",
    warmMemory: "full",
    coldMemory: "summary",
    includeStrategy: true,
    includeProducts: true,
    includeClientData: true,
    maxTotalTokens: 5000,
  },
  budget_optimization: {
    hotMemory: "full",
    warmMemory: "performance",
    coldMemory: "full",
    includeStrategy: true,
    includeProducts: false,
    includeClientData: false,
    maxTotalTokens: 3000,
  },
  targeting_decision: {
    hotMemory: "full",
    warmMemory: "audience",
    coldMemory: "summary",
    includeStrategy: true,
    includeProducts: true,
    includeClientData: true,
    maxTotalTokens: 4000,
  },
  creative_direction: {
    hotMemory: "full",
    warmMemory: "creative",
    coldMemory: "summary",
    includeStrategy: true,
    includeProducts: true,
    includeClientData: false,
    maxTotalTokens: 5000,
  },
  brain_orchestrator: {
    hotMemory: "full",
    warmMemory: "summary",
    coldMemory: "none",
    includeStrategy: true,
    includeProducts: false,
    includeClientData: false,
    maxTotalTokens: 2500,
  },
  brain_chat: {
    hotMemory: "full",
    warmMemory: "full",
    coldMemory: "full",
    includeStrategy: true,
    includeProducts: true,
    includeClientData: true,
    maxTotalTokens: 8000,
  },
};

// ── Performance Snapshot (pure SQL aggregation, no AI cost) ──

export async function updatePerformanceSnapshots(clientId: string): Promise<void> {
  const periods = [
    { label: "7d", days: 7 },
    { label: "14d", days: 14 },
    { label: "30d", days: 30 },
    { label: "90d", days: 90 },
  ];

  for (const { label, days } of periods) {
    const since = new Date();
    since.setDate(since.getDate() - days);

    const perfs = await prisma.adPerformance.findMany({
      where: { clientId, importedAt: { gte: since } },
      include: {
        creative: {
          select: {
            headline: true, format: true, platform: true, funnelStage: true,
            pillar: true, primaryText: true, callToAction: true,
          },
        },
      },
    });

    if (perfs.length === 0) {
      // Upsert empty snapshot
      await prisma.performanceSnapshot.upsert({
        where: { clientId_period: { clientId, period: label } },
        create: { clientId, period: label, dataPointCount: 0 },
        update: { dataPointCount: 0, updatedAt: new Date() },
      });
      continue;
    }

    // Aggregate metrics
    const totalSpend = perfs.reduce((s, p) => s + p.spend, 0);
    const totalClicks = perfs.reduce((s, p) => s + p.clicks, 0);
    const totalImpressions = perfs.reduce((s, p) => s + p.impressions, 0);
    const totalConversions = perfs.reduce((s, p) => s + p.conversions, 0);
    const avgCtr = perfs.reduce((s, p) => s + p.ctr, 0) / perfs.length;
    const avgRoas = perfs.reduce((s, p) => s + p.roas, 0) / perfs.length;
    const avgCpc = perfs.reduce((s, p) => s + p.cpc, 0) / perfs.length;
    const avgCpm = perfs.reduce((s, p) => s + p.cpm, 0) / perfs.length;
    const avgFrequency = perfs.filter(p => p.frequency).reduce((s, p) => s + (p.frequency || 0), 0) / (perfs.filter(p => p.frequency).length || 1);

    // Format performance breakdown
    const formatMap = new Map<string, { roas: number[]; ctr: number[] }>();
    for (const p of perfs) {
      const fmt = p.creative?.format || "Unknown";
      if (!formatMap.has(fmt)) formatMap.set(fmt, { roas: [], ctr: [] });
      formatMap.get(fmt)!.roas.push(p.roas);
      formatMap.get(fmt)!.ctr.push(p.ctr);
    }
    const topFormats = Array.from(formatMap.entries()).map(([format, data]) => ({
      format,
      avgRoas: data.roas.reduce((a, b) => a + b, 0) / data.roas.length,
      avgCtr: data.ctr.reduce((a, b) => a + b, 0) / data.ctr.length,
      count: data.roas.length,
    })).sort((a, b) => b.avgRoas - a.avgRoas);

    // Placement breakdown
    const placementMap = new Map<string, { ctr: number[]; cpm: number[] }>();
    for (const p of perfs) {
      const pl = p.placement || "unknown";
      if (!placementMap.has(pl)) placementMap.set(pl, { ctr: [], cpm: [] });
      placementMap.get(pl)!.ctr.push(p.ctr);
      placementMap.get(pl)!.cpm.push(p.cpm);
    }
    const placementPerformance = Array.from(placementMap.entries()).map(([placement, data]) => ({
      placement,
      avgCtr: data.ctr.reduce((a, b) => a + b, 0) / data.ctr.length,
      avgCpm: data.cpm.reduce((a, b) => a + b, 0) / data.cpm.length,
    }));

    // Winner/Loser classification
    const winningCreatives = perfs
      .filter(p => p.roas > avgRoas * 1.3 || p.ctr > avgCtr * 1.3)
      .slice(0, 5)
      .map(p => ({
        headline: p.creative?.headline || "",
        format: p.creative?.format || "",
        ctr: p.ctr,
        roas: p.roas,
      }));

    const losingCreatives = perfs
      .filter(p => p.ctr < 0.9 || (p.spend > avgCpc * 50 && p.roas < 0.5))
      .slice(0, 5)
      .map(p => ({
        headline: p.creative?.headline || "",
        format: p.creative?.format || "",
        ctr: p.ctr,
        roas: p.roas,
        reason: p.ctr < 0.9 ? "CTR unter 0.9%" : "Hoher Spend, niedriger ROAS",
      }));

    const fatiguedAds = perfs
      .filter(p => (p.frequency || 0) > 2.0)
      .slice(0, 5)
      .map(p => ({
        headline: p.creative?.headline || "",
        frequency: p.frequency || 0,
        ctrDrop: `CTR: ${p.ctr.toFixed(2)}%`,
      }));

    const metrics: PerformanceMetrics = {
      avgCtr, avgRoas, avgCpc, avgCpm,
      totalSpend, totalConversions, totalImpressions, totalClicks,
      avgFrequency,
      topFormats,
      bestAudiences: [], // Populated from ageGender data when available
      placementPerformance,
    };

    // Parse ageGender data for audience insights
    const audienceData = new Map<string, { roas: number[]; ctr: number[] }>();
    for (const p of perfs) {
      if (p.ageGender) {
        try {
          const ag = typeof p.ageGender === "string" ? JSON.parse(p.ageGender) : p.ageGender;
          if (Array.isArray(ag)) {
            for (const segment of ag) {
              const key = `${segment.age || "?"}_${segment.gender || "?"}`;
              if (!audienceData.has(key)) audienceData.set(key, { roas: [], ctr: [] });
              audienceData.get(key)!.roas.push(segment.roas || 0);
              audienceData.get(key)!.ctr.push(segment.ctr || 0);
            }
          }
        } catch { /* ignore parse errors */ }
      }
    }
    metrics.bestAudiences = Array.from(audienceData.entries())
      .map(([segment, data]) => ({
        segment,
        avgRoas: data.roas.reduce((a, b) => a + b, 0) / data.roas.length,
        avgCtr: data.ctr.reduce((a, b) => a + b, 0) / data.ctr.length,
      }))
      .sort((a, b) => b.avgRoas - a.avgRoas)
      .slice(0, 10);

    const patterns: PerformancePatterns = {
      winningCreatives,
      losingCreatives,
      fatiguedAds,
      audienceInsights: metrics.bestAudiences.length > 0
        ? `Top-Audiences: ${metrics.bestAudiences.slice(0, 3).map(a => a.segment).join(", ")}`
        : "",
      seasonalNotes: "",
    };

    await prisma.performanceSnapshot.upsert({
      where: { clientId_period: { clientId, period: label } },
      create: {
        clientId,
        period: label,
        metrics: JSON.stringify(metrics),
        patterns: JSON.stringify(patterns),
        dataPointCount: perfs.length,
      },
      update: {
        metrics: JSON.stringify(metrics),
        patterns: JSON.stringify(patterns),
        dataPointCount: perfs.length,
        updatedAt: new Date(),
      },
    });
  }

  console.log(`[MemoryManager] Performance snapshots updated for client ${clientId}`);
}

// ── Hot Memory Compression (Gemini-based, every brain cycle) ──

export async function compressHotMemory(clientId: string): Promise<void> {
  const gemini = await getGeminiClientForClient(clientId);

  // Load recent snapshot + client context
  const [snapshot7d, client, brain] = await Promise.all([
    prisma.performanceSnapshot.findUnique({
      where: { clientId_period: { clientId, period: "7d" } },
    }),
    prisma.client.findUnique({
      where: { id: clientId },
      select: {
        name: true, industry: true, targetAudience: true, budgetRange: true,
        businessType: true, goals: true,
        funnelUrlTofu: true, funnelUrlMofu: true, funnelUrlBofu: true,
      },
    }),
    prisma.clientBrain.findUnique({ where: { clientId } }),
  ]);

  if (!client || !brain) return;

  const metricsStr = snapshot7d?.metrics || "{}";
  const patternsStr = snapshot7d?.patterns || "{}";
  const previousHot = brain.hotMemory || "";

  // Count active campaigns
  const activeCampaigns = await prisma.generatedCreative.count({
    where: {
      OR: [{ clientId }, { batch: { clientId } }],
      metaAdId: { not: null },
      lifecycleStatus: "live",
    },
  });

  // Pending creatives
  const pendingCreatives = await prisma.generatedCreative.count({
    where: {
      OR: [{ clientId }, { batch: { clientId } }],
      approvalStatus: "approved",
      metaAdId: null,
    },
  });

  const inputForCompression = `
CLIENT: ${client.name} (${client.industry || "Unbekannte Branche"})
BUSINESS TYPE: ${client.businessType || "Unbekannt"}
TARGET AUDIENCE: ${client.targetAudience || "Nicht definiert"}
GOALS: ${client.goals || "Nicht definiert"}
BUDGET RANGE: ${client.budgetRange || "Nicht definiert"}

ACTIVE CAMPAIGNS: ${activeCampaigns}
PENDING CREATIVES (approved, not yet deployed): ${pendingCreatives}

PERFORMANCE DATA (letzte 7 Tage):
${metricsStr}

PATTERNS:
${patternsStr}

VORHERIGES HOT MEMORY (zum Vergleich — was hat sich geändert?):
${previousHot || "Noch kein Hot Memory vorhanden."}
`;

  const result = await trackedGeminiGenerateJSON<{ hotMemory: string }>(
    gemini,
    `Du bist ein Performance Marketing Analyst. Komprimiere die folgenden Performance-Daten in ein präzises Hot Memory (~500 Tokens MAX).

Das Hot Memory wird bei JEDER KI-Entscheidung als Kontext verwendet. Es muss enthalten:
1. AKTUELLE LAGE: Aktive Kampagnen, Budget-Auslastung, Gesamt-Performance
2. WINNER: Die 2-3 besten Creatives/Hooks mit konkreten Zahlen (CTR, ROAS)
3. LOSER: Was NICHT funktioniert (mit Zahlen)
4. FATIGUE: Ads die müde werden (Frequency > 2.0, sinkende CTR)
5. DRINGENDE SIGNALE: ROAS-Einbruch, Budget-Verschwendung, Frequency-Explosion
6. VERÄNDERUNGEN: Was hat sich seit dem letzten Zyklus geändert?

Antworte NUR mit JSON: { "hotMemory": "..." }
Das hotMemory MUSS auf Deutsch sein und darf 500 Tokens nicht überschreiten.
Schreibe kompakt aber informationsreich. Keine Floskeln.`,
    inputForCompression,
    { clientId, operationType: "memory_compression" },
  );

  if (result?.hotMemory) {
    await prisma.clientBrain.update({
      where: { clientId },
      data: {
        hotMemory: result.hotMemory,
        lastHotCompressionAt: new Date(),
        compressionVersion: { increment: 1 },
      },
    });
    console.log(`[MemoryManager] Hot memory compressed for ${client.name} (${result.hotMemory.length} chars)`);
  }
}

// ── Warm Memory Compression (Gemini-based, weekly) ──

export async function compressWarmMemory(clientId: string): Promise<void> {
  const gemini = await getGeminiClientForClient(clientId);

  const [snapshot30d, snapshot90d, client, brain, strategy] = await Promise.all([
    prisma.performanceSnapshot.findUnique({
      where: { clientId_period: { clientId, period: "30d" } },
    }),
    prisma.performanceSnapshot.findUnique({
      where: { clientId_period: { clientId, period: "90d" } },
    }),
    prisma.client.findUnique({
      where: { id: clientId },
      select: {
        name: true, industry: true, targetAudience: true, businessType: true,
        budgetRange: true, goals: true,
        products: { select: { title: true, category: true, price: true }, take: 20 },
      },
    }),
    prisma.clientBrain.findUnique({ where: { clientId } }),
    prisma.strategy.findFirst({
      where: { clientId, status: "COMPLETED" },
      orderBy: { createdAt: "desc" },
      select: { targetAudience: true, targetAudienceDetails: true, budget: true, exactBudget: true },
    }),
  ]);

  if (!client || !brain) return;

  const previousWarm = brain.warmMemory || "";
  const currentHot = brain.hotMemory || "";

  const inputForCompression = `
CLIENT: ${client.name} (${client.industry || "?"}, ${client.businessType || "?"})
TARGET AUDIENCE: ${client.targetAudience || "Nicht definiert"}
STRATEGY BUDGET: ${strategy?.exactBudget || strategy?.budget || "Nicht definiert"}€/Monat
STRATEGY TARGET AUDIENCE DETAILS: ${strategy?.targetAudienceDetails || "Keine Details"}
PRODUCTS: ${client.products?.length ? client.products.map(p => `${p.title} (${p.category || "?"}, ${p.price || "?"}€)`).join(", ") : "Keine Produkte"}

CURRENT HOT MEMORY:
${currentHot}

30-TAGE PERFORMANCE:
${snapshot30d?.metrics || "Keine Daten"}

30-TAGE PATTERNS:
${snapshot30d?.patterns || "Keine Daten"}

90-TAGE PERFORMANCE (für Trend-Erkennung):
${snapshot90d?.metrics || "Keine Daten"}

BISHERIGES WARM MEMORY (aktualisieren, nicht ersetzen):
${previousWarm || "Noch kein Warm Memory vorhanden."}

CLIENT BRAIN LEARNINGS:
- Top Hooks: ${brain.topHooks || "[]"}
- Winning Patterns: ${brain.winningPatterns || "[]"}
- Losing Patterns: ${brain.losingPatterns || "[]"}
- Audience Insights: ${brain.audienceInsights || "Keine"}
`;

  const result = await trackedGeminiGenerateJSON<{ warmMemory: string }>(
    gemini,
    `Du bist ein Senior Performance Marketing Strategist. Erstelle/aktualisiere das Warm Memory (~1500 Tokens MAX).

Das Warm Memory speichert BEWIESENE PATTERNS — Dinge die sich über 3+ Wochen bestätigt haben.
Es wird für Kampagnen-Erstellung, Targeting und Budget-Entscheidungen verwendet.

PFLICHTINHALTE:
1. BEWIESENE CREATIVE PATTERNS: Welche Hooks, Formate, CTAs funktionieren nachweislich?
2. AUDIENCE-MODELL: Wer konvertiert? Alter, Geschlecht, Region, Interessen — basierend auf DATEN
3. FORMAT-RANKING: Welche Ad-Formate performen am besten? (mit Zahlen)
4. BUDGET SWEET SPOTS: Optimaler Tagesbudget-Range pro Funnel-Stufe
5. FUNNEL-PERFORMANCE: Welche Stufe (TOFU/MOFU/BOFU) liefert besten ROAS?
6. VERMEIDUNG (bewiesene Fehler): Was hat WIEDERHOLT nicht funktioniert?
7. TARGETING-EMPFEHLUNG: Broad vs. Interest vs. Lookalike — was funktioniert für diesen Client?
8. SAISONALE MUSTER: Gibt es zeitliche Patterns (Wochentag, Monat)?

REGELN:
- Nur Patterns aufnehmen die sich 3+ Mal bestätigt haben
- Einmalige Ausreißer ignorieren
- Konkrete Zahlen nennen (CTR 2.3%, ROAS 3.1)
- Bisheriges Warm Memory AKTUALISIEREN, nicht komplett ersetzen
- Veraltete Patterns entfernen wenn neue Daten sie widerlegen

Antworte NUR mit JSON: { "warmMemory": "..." }
Auf Deutsch, maximal 1500 Tokens. Kompakt aber informationsreich.`,
    inputForCompression,
    { clientId, operationType: "memory_compression" },
  );

  if (result?.warmMemory) {
    await prisma.clientBrain.update({
      where: { clientId },
      data: {
        warmMemory: result.warmMemory,
        lastWarmCompressionAt: new Date(),
        compressionVersion: { increment: 1 },
      },
    });
    console.log(`[MemoryManager] Warm memory compressed for ${client.name} (${result.warmMemory.length} chars)`);
  }
}

// ── Cold Memory Compression (Gemini-based, monthly) ──

export async function compressColdMemory(clientId: string): Promise<void> {
  const gemini = await getGeminiClientForClient(clientId);

  const [client, brain, snapshot90d] = await Promise.all([
    prisma.client.findUnique({
      where: { id: clientId },
      select: { name: true, industry: true, createdAt: true },
    }),
    prisma.clientBrain.findUnique({ where: { clientId } }),
    prisma.performanceSnapshot.findUnique({
      where: { clientId_period: { clientId, period: "90d" } },
    }),
  ]);

  if (!client || !brain) return;

  const previousCold = brain.coldMemory || "";
  const currentWarm = brain.warmMemory || "";

  const monthsSinceStart = Math.floor(
    (Date.now() - new Date(client.createdAt).getTime()) / (1000 * 60 * 60 * 24 * 30)
  );

  const inputForCompression = `
CLIENT: ${client.name} (${client.industry || "?"})
AKTIV SEIT: ${monthsSinceStart} Monaten
AKTUELLER MONAT: ${new Date().toLocaleDateString("de-DE", { month: "long", year: "numeric" })}

CURRENT WARM MEMORY:
${currentWarm}

90-TAGE PERFORMANCE SNAPSHOT:
${snapshot90d?.metrics || "Keine Daten"}
${snapshot90d?.patterns || "Keine Daten"}

BISHERIGES COLD MEMORY (ergänzen, nicht ersetzen):
${previousCold || "Noch kein Cold Memory vorhanden."}
`;

  const result = await trackedGeminiGenerateJSON<{ coldMemory: string }>(
    gemini,
    `Du bist ein Marketing-Stratege mit Langzeit-Gedächtnis. Erstelle/aktualisiere das Cold Memory (~500 Tokens MAX).

Das Cold Memory ist das LANGZEIT-GEDÄCHTNIS des Client Brains. Es speichert:
1. ENTWICKLUNG: Wie hat sich die Performance über Monate verändert? (z.B. "ROAS stieg von 0.5 auf 2.8")
2. SAISONALE PATTERNS: Was hat in welchem Monat/Quartal funktioniert? (z.B. "Oktober: Solar-Hooks performen 2x besser")
3. AUDIENCE-EVOLUTION: Wie hat sich die Zielgruppe entwickelt? (z.B. "Von broad 18-65 auf Frauen 30-45 optimiert")
4. STRATEGISCHE LESSONS: Was wurde gelernt? (z.B. "Video > Carousel > Static für diesen Client")
5. WIEDERVERWERTBARE WINNER: Creatives/Hooks die saisonal wiederverwendet werden können
6. FEHLER DIE NIE WIEDERHOLT WERDEN DÜRFEN

WICHTIG:
- Saisonale Insights speziell markieren mit Monat (z.B. "[OKT] Solar-Hooks CTR 3.1%")
- Altes Cold Memory ERGÄNZEN, nicht ersetzen
- Maximal 500 Tokens
- Nur Langzeit-relevante Insights (keine kurzfristigen Schwankungen)

Antworte NUR mit JSON: { "coldMemory": "..." }
Auf Deutsch, maximal 500 Tokens.`,
    inputForCompression,
    { clientId, operationType: "memory_compression" },
  );

  if (result?.coldMemory) {
    await prisma.clientBrain.update({
      where: { clientId },
      data: {
        coldMemory: result.coldMemory,
        lastColdCompressionAt: new Date(),
        compressionVersion: { increment: 1 },
      },
    });
    console.log(`[MemoryManager] Cold memory compressed for ${client.name} (${result.coldMemory.length} chars)`);
  }
}

// ── Context Builder: Tiered context assembly for different AI call types ──

export async function buildTieredContext(
  clientId: string,
  profile: ContextProfile,
): Promise<string> {
  const config = PROFILE_CONFIGS[profile];

  const [client, brain, strategy] = await Promise.all([
    prisma.client.findUnique({
      where: { id: clientId },
      select: {
        name: true, industry: true, website: true, targetAudience: true,
        budgetRange: true, goals: true, businessType: true,
        funnelUrlTofu: true, funnelUrlMofu: true, funnelUrlBofu: true,
        ...(config.includeProducts ? {
          products: {
            select: { title: true, category: true, price: true, isBestseller: true },
            take: config.includeProducts ? 20 : 0,
          },
        } : {}),
      },
    }),
    prisma.clientBrain.findUnique({ where: { clientId } }),
    config.includeStrategy ? prisma.strategy.findFirst({
      where: { clientId, status: "COMPLETED" },
      orderBy: { createdAt: "desc" },
      select: {
        targetAudience: true, targetAudienceDetails: true,
        budget: true, exactBudget: true, goal: true,
        creativeStrategy: true, channelStrategy: true,
      },
    }) : null,
  ]);

  if (!client || !brain) return "";

  const sections: string[] = [];

  // Client identity (always included)
  sections.push(`=== CLIENT: ${client.name} ===
Branche: ${client.industry || "Unbekannt"}
Typ: ${client.businessType || "Unbekannt"}
Zielgruppe: ${client.targetAudience || "Nicht definiert"}
Ziele: ${client.goals || "Nicht definiert"}
Budget: ${client.budgetRange || "Nicht definiert"}
Website: ${client.website || "Keine"}
Funnel-URLs: TOFU=${client.funnelUrlTofu || "-"} | MOFU=${client.funnelUrlMofu || "-"} | BOFU=${client.funnelUrlBofu || "-"}`);

  // Hot Memory
  if (config.hotMemory !== "none" && brain.hotMemory) {
    sections.push(`=== HOT MEMORY (aktueller Stand) ===\n${brain.hotMemory}`);
  }

  // Warm Memory
  if (config.warmMemory !== "none" && brain.warmMemory) {
    const label = config.warmMemory === "full" ? "WARM MEMORY (bewiesene Patterns)"
      : config.warmMemory === "performance" ? "WARM MEMORY (Performance)"
      : config.warmMemory === "audience" ? "WARM MEMORY (Audience)"
      : config.warmMemory === "creative" ? "WARM MEMORY (Creative Patterns)"
      : "WARM MEMORY (Zusammenfassung)";
    sections.push(`=== ${label} ===\n${brain.warmMemory}`);
  }

  // Cold Memory
  if (config.coldMemory !== "none" && brain.coldMemory) {
    sections.push(`=== COLD MEMORY (Langzeit-Erfahrung) ===\n${brain.coldMemory}`);
  }

  // Strategy
  if (config.includeStrategy && strategy) {
    sections.push(`=== STRATEGIE ===
Budget: ${strategy.exactBudget || strategy.budget}€/Monat
Ziel: ${strategy.goal || "Nicht definiert"}
Zielgruppe: ${strategy.targetAudience}
Details: ${strategy.targetAudienceDetails || "Keine Details"}`);
  }

  // Products
  if (config.includeProducts && client.products && (client.products as Array<Record<string, unknown>>).length > 0) {
    const products = client.products as Array<{ title: string; category: string | null; price: number | null; isBestseller: boolean | null }>;
    const productStr = products.slice(0, 10).map(p =>
      `${p.isBestseller ? "⭐ " : ""}${p.title} (${p.category || "?"}, ${p.price || "?"}€)`
    ).join("\n");
    sections.push(`=== PRODUKTE ===\n${productStr}`);
  }

  // Global/Industry brain context (compact)
  if (brain.industryBrainId) {
    const industryBrain = await prisma.industryBrain.findUnique({
      where: { id: brain.industryBrainId },
      select: { label: true, data: true },
    });
    if (industryBrain) {
      try {
        const ibData = JSON.parse(industryBrain.data || "{}");
        sections.push(`=== BRANCHEN-BENCHMARK (${industryBrain.label}) ===
${ibData.benchmarks ? `Benchmarks: ${JSON.stringify(ibData.benchmarks).slice(0, 300)}` : ""}
${ibData.commonHooks ? `Top Hooks: ${JSON.stringify(ibData.commonHooks).slice(0, 200)}` : ""}`);
      } catch {
        sections.push(`=== BRANCHEN: ${industryBrain.label} ===\n${(industryBrain.data || "").slice(0, 400)}`);
      }
    }
  }

  return sections.join("\n\n");
}

// ── Full Memory Cycle (called by brain orchestrator) ──

export async function runMemoryCycle(clientId: string): Promise<{
  snapshotsUpdated: boolean;
  hotCompressed: boolean;
  warmCompressed: boolean;
  coldCompressed: boolean;
}> {
  const result = {
    snapshotsUpdated: false,
    hotCompressed: false,
    warmCompressed: false,
    coldCompressed: false,
  };

  try {
    // Step 1: Always update performance snapshots (pure SQL, no AI cost)
    await updatePerformanceSnapshots(clientId);
    result.snapshotsUpdated = true;

    // Step 1b: Apply learning decay (confidence reduction + cold storage migration)
    try {
      const { decayBrainLearnings } = await import("@/services/intelligence-layer");
      await decayBrainLearnings(clientId);
    } catch (decayErr) {
      console.error(`[MemoryManager] Learning decay failed for ${clientId}:`, decayErr);
    }

    // Step 2: Always compress hot memory (every cycle)
    await compressHotMemory(clientId);
    result.hotCompressed = true;

    // Step 3: Compress warm memory if it's been > 7 days
    const brain = await prisma.clientBrain.findUnique({
      where: { clientId },
      select: { lastWarmCompressionAt: true, lastColdCompressionAt: true },
    });

    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    if (!brain?.lastWarmCompressionAt || brain.lastWarmCompressionAt < sevenDaysAgo) {
      await compressWarmMemory(clientId);
      result.warmCompressed = true;
    }

    // Step 4: Compress cold memory if it's been > 30 days
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    if (!brain?.lastColdCompressionAt || brain.lastColdCompressionAt < thirtyDaysAgo) {
      await compressColdMemory(clientId);
      result.coldCompressed = true;
    }

    console.log(`[MemoryManager] Memory cycle complete for client ${clientId}:`, result);
    return result;
  } catch (error) {
    console.error(`[MemoryManager] Memory cycle failed for ${clientId}:`, error);
    return result;
  }
}
