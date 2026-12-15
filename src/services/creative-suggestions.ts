/**
 * Creative Suggestions Service
 *
 * Closed-loop: Analysis → Suggestions → Creatives
 *
 * Analyzes the current creative portfolio + performance data,
 * then generates actionable suggestions:
 * - Missing formats / funnel stages
 * - New hook ideas based on winning patterns
 * - Angle recommendations based on performance
 * - Testing ideas based on what worked
 * - Fatigue alerts
 *
 * This service is the "brain" that tells the user what to do next.
 * It does NOT generate creatives — it suggests what to create.
 */

import { prisma } from "@/lib/prisma";
import { getGeminiClientForAgency, trackedGeminiGenerateJSON } from "@/lib/gemini";
import { getUnifiedContext } from "@/services/intelligence-layer";

// ── Types ──

export interface CreativeSuggestion {
  type: "missing_format" | "missing_funnel" | "hook_idea" | "angle" | "test_idea" | "fatigue_alert" | "scaling" | "variation";
  priority: "high" | "medium" | "low";
  title: string;
  description: string;
  actionLabel: string;
  metadata?: Record<string, unknown>;
}

export interface SuggestionResult {
  suggestions: CreativeSuggestion[];
  portfolioHealth: number; // 0-100
  summary: string;
}

// ── Constants ──

const RECOMMENDED_FORMATS = ["Single Image Ad", "Video Ad", "Carousel Ad", "Story Ad", "Reel"];
const RECOMMENDED_FUNNEL = ["TOFU", "MOFU", "BOFU"];
const MIN_CREATIVES_PER_FORMAT = 2;
const _MIN_CREATIVES_PER_FUNNEL = 2;
const FATIGUE_FREQUENCY_THRESHOLD = 3.0;

/**
 * Generate creative suggestions for a client.
 * Combines rule-based gap analysis with AI-powered recommendations.
 */
export async function generateCreativeSuggestions(clientId: string): Promise<SuggestionResult> {
  const suggestions: CreativeSuggestion[] = [];

  const clientRow = await prisma.client.findUniqueOrThrow({
    where: { id: clientId },
    select: { agencyId: true },
  });
  const agencyId = clientRow.agencyId;

  // ── Load data ──
  const [allCreatives, performances, brainContext] = await Promise.all([
    prisma.generatedCreative.findMany({
      where: {
        OR: [
          { clientId },
          { batch: { clientId } },
        ],
        status: { in: ["GENERATED", "APPROVED", "PUBLISHED"] },
      },
      select: {
        id: true, format: true, platform: true, funnelStage: true,
        mediaType: true, headline: true, pillar: true, status: true,
        source: true, scheduledDate: true,
        approvalStatus: true, uploadStatus: true, lifecycleStatus: true,
        approvalDeadline: true,
      },
    }),
    prisma.adPerformance.findMany({
      where: { clientId, spend: { gt: 5 } },
      orderBy: { importedAt: "desc" },
      take: 30,
      include: {
        creative: {
          select: { headline: true, format: true, pillar: true, funnelStage: true },
        },
      },
    }),
    getUnifiedContext(clientId).catch(() => null),
  ]);

  // ── 1. Rule-based gap analysis ──

  // Missing formats
  const formatCounts = new Map<string, number>();
  allCreatives.forEach((c) => {
    formatCounts.set(c.format, (formatCounts.get(c.format) || 0) + 1);
  });

  for (const format of RECOMMENDED_FORMATS) {
    const count = formatCounts.get(format) || 0;
    if (count === 0) {
      suggestions.push({
        type: "missing_format",
        priority: "high",
        title: `${format} fehlt komplett`,
        description: `Du hast kein einziges ${format} Creative. Dieses Format kann eine komplett neue Zielgruppe erreichen.`,
        actionLabel: `${format} erstellen`,
      });
    } else if (count < MIN_CREATIVES_PER_FORMAT) {
      suggestions.push({
        type: "missing_format",
        priority: "medium",
        title: `Mehr ${format} Variationen`,
        description: `Nur ${count}x ${format}. Empfehlung: Mindestens ${MIN_CREATIVES_PER_FORMAT} Variationen für A/B-Tests.`,
        actionLabel: `${format} hinzufügen`,
      });
    }
  }

  // Missing funnel stages
  const funnelCounts = new Map<string, number>();
  allCreatives.forEach((c) => {
    if (c.funnelStage) funnelCounts.set(c.funnelStage, (funnelCounts.get(c.funnelStage) || 0) + 1);
  });

  for (const stage of RECOMMENDED_FUNNEL) {
    const count = funnelCounts.get(stage) || 0;
    if (count === 0) {
      const stageLabel = stage === "TOFU" ? "Awareness" : stage === "MOFU" ? "Consideration" : "Conversion";
      suggestions.push({
        type: "missing_funnel",
        priority: stage === "BOFU" ? "high" : "medium",
        title: `${stage} (${stageLabel}) fehlt`,
        description: stage === "BOFU"
          ? "Ohne Conversion-Ads bleibt Umsatz liegen. Erstelle BOFU-Creatives mit starkem CTA und Angebot."
          : `Keine ${stageLabel}-Creatives vorhanden. Das schwächt den Funnel.`,
        actionLabel: `${stage} Creative erstellen`,
      });
    }
  }

  // Approval urgency
  const pendingApproval = allCreatives.filter((c) => c.approvalStatus === "pending_client");
  const overdueApproval = pendingApproval.filter((c) => c.approvalDeadline && new Date(c.approvalDeadline) < new Date());
  const changesRequested = allCreatives.filter((c) => c.approvalStatus === "changes_requested");

  if (overdueApproval.length > 0) {
    suggestions.push({
      type: "missing_format" as const,
      priority: "high",
      title: `${overdueApproval.length} Freigaben überfällig`,
      description: "Kundenfreigaben sind überfällig. Kontaktiere den Kunden oder passe die Creatives an.",
      actionLabel: "Freigaben prüfen",
    });
  }

  if (changesRequested.length > 0) {
    suggestions.push({
      type: "variation" as const,
      priority: "high",
      title: `${changesRequested.length} Creatives brauchen Überarbeitung`,
      description: "Der Kunde hat Änderungen angefordert. Bearbeite und sende erneut zur Freigabe.",
      actionLabel: "Änderungen bearbeiten",
    });
  }

  // Calendar gaps (next 14 weekdays)
  const calendarGaps: string[] = [];
  const today = new Date();
  for (let i = 0; i < 14; i++) {
    const day = new Date(today);
    day.setDate(today.getDate() + i);
    if (day.getDay() === 0 || day.getDay() === 6) continue;
    const dayStr = day.toISOString().split("T")[0];
    const hasCreative = allCreatives.some((c) => c.scheduledDate && new Date(c.scheduledDate).toISOString().split("T")[0] === dayStr);
    if (!hasCreative) calendarGaps.push(dayStr);
  }

  if (calendarGaps.length > 3) {
    suggestions.push({
      type: "variation" as const,
      priority: "medium",
      title: `${calendarGaps.length} Tage ohne Content`,
      description: `In den nächsten 2 Wochen haben ${calendarGaps.length} Werktage keine geplanten Creatives. Plane mehr Content ein.`,
      actionLabel: "Kalender füllen",
    });
  }

  // No videos
  const videoCount = allCreatives.filter((c) => c.mediaType === "video").length;
  if (videoCount === 0 && allCreatives.length > 0) {
    suggestions.push({
      type: "missing_format",
      priority: "high",
      title: "Keine Video-Creatives",
      description: "Videos haben durchschnittlich 30% mehr Engagement als Bilder. Lade mindestens 2 Videos hoch.",
      actionLabel: "Video hochladen",
    });
  }

  // ── 2. Performance-based suggestions ──

  if (performances.length >= 5) {
    // Sort by ROAS
    const sorted = [...performances].sort((a, b) => b.roas - a.roas);
    const topN = Math.ceil(sorted.length * 0.3);
    const winners = sorted.slice(0, topN);
    const losers = sorted.slice(-topN);

    // Winning pattern → suggest more of this
    const winningFormats = new Map<string, number>();
    winners.forEach((w) => {
      winningFormats.set(w.creative.format, (winningFormats.get(w.creative.format) || 0) + 1);
    });
    const topFormat = [...winningFormats.entries()].sort((a, b) => b[1] - a[1])[0];
    if (topFormat) {
      suggestions.push({
        type: "scaling",
        priority: "high",
        title: `Mehr ${topFormat[0]} erstellen`,
        description: `${topFormat[0]} dominiert bei deinen Top-Performern (${topFormat[1]} von ${winners.length} Winnern). Erstelle 2-3 neue Variationen.`,
        actionLabel: "Variationen erstellen",
        metadata: { format: topFormat[0], winnerCount: topFormat[1] },
      });
    }

    // Winning hooks → suggest similar
    const topHooks = winners
      .slice(0, 3)
      .map((w) => w.creative.headline)
      .filter(Boolean);
    if (topHooks.length > 0) {
      suggestions.push({
        type: "hook_idea",
        priority: "medium",
        title: "Winning Hooks weiterentwickeln",
        description: `Deine besten Headlines: "${topHooks[0]?.substring(0, 50)}..." — Erstelle Variationen davon.`,
        actionLabel: "Hook-Varianten erstellen",
        metadata: { topHooks },
      });
    }

    // Fatigue detection
    const fatiguedAds = performances.filter(
      (p) => (p.frequency || 0) > FATIGUE_FREQUENCY_THRESHOLD && p.ctr < 0.01
    );
    if (fatiguedAds.length > 0) {
      suggestions.push({
        type: "fatigue_alert",
        priority: "high",
        title: `${fatiguedAds.length} Ads sind fatigued`,
        description: `${fatiguedAds.length} Ads haben eine Frequency über ${FATIGUE_FREQUENCY_THRESHOLD} und CTR unter 1%. Diese brauchen frische Creatives.`,
        actionLabel: "Neue Creatives erstellen",
        metadata: { fatiguedCount: fatiguedAds.length },
      });
    }

    // Losing angle → suggest avoiding
    const losingPillars = new Map<string, number>();
    losers.forEach((l) => {
      if (l.creative.pillar) losingPillars.set(l.creative.pillar, (losingPillars.get(l.creative.pillar) || 0) + 1);
    });
    const worstPillar = [...losingPillars.entries()].sort((a, b) => b[1] - a[1])[0];
    if (worstPillar && worstPillar[1] >= 2) {
      suggestions.push({
        type: "angle",
        priority: "medium",
        title: `Pillar "${worstPillar[0]}" underperformt`,
        description: `${worstPillar[1]} deiner schwächsten Ads nutzen den Pillar "${worstPillar[0]}". Teste andere Angles.`,
        actionLabel: "Alternatives Angle testen",
        metadata: { pillar: worstPillar[0] },
      });
    }
  }

  // ── 3. AI-powered hook suggestions (if brain context available) ──

  if (brainContext && allCreatives.length >= 3) {
    try {
      const gemini = await getGeminiClientForAgency(agencyId);
      const hookResult = await trackedGeminiGenerateJSON<{
        hooks: Array<{ hook: string; reasoning: string }>;
        testIdeas: Array<{ idea: string; expectedImpact: string }>;
      }>(
        gemini,
        "Du bist ein Creative Strategist. Generiere Hook-Ideen und Test-Vorschläge basierend auf dem Client Brain.",
        `Client Brain Kontext:\n${brainContext.prompt}\n\nAktuelle Creatives: ${allCreatives.length} (${videoCount} Videos, ${allCreatives.length - videoCount} Bilder)\nFormate: ${[...formatCounts.entries()].map(([f, c]) => `${f}: ${c}x`).join(", ")}\n\nGeneriere als JSON:\n{\n  "hooks": [{"hook": "...", "reasoning": "..."}],\n  "testIdeas": [{"idea": "...", "expectedImpact": "..."}]\n}\n\nMax 3 Hooks, max 2 Test-Ideen. Alles auf Deutsch. Keine generischen Tipps.`,
        { clientId, operationType: "creative_suggest" },
      );

      for (const h of (hookResult.hooks || []).slice(0, 3)) {
        suggestions.push({
          type: "hook_idea",
          priority: "medium",
          title: h.hook.substring(0, 60),
          description: h.reasoning,
          actionLabel: "Als Creative erstellen",
          metadata: { hook: h.hook },
        });
      }

      for (const t of (hookResult.testIdeas || []).slice(0, 2)) {
        suggestions.push({
          type: "test_idea",
          priority: "low",
          title: t.idea.substring(0, 60),
          description: `Erwarteter Impact: ${t.expectedImpact}`,
          actionLabel: "Test starten",
          metadata: { testIdea: t.idea },
        });
      }
    } catch (error) {
      console.error("[CreativeSuggestions] AI hook generation failed:", error);
      // Non-critical — rule-based suggestions still work
    }
  }

  // ── Calculate portfolio health ──

  let health = 100;
  const highPrioCount = suggestions.filter((s) => s.priority === "high").length;
  const medPrioCount = suggestions.filter((s) => s.priority === "medium").length;
  health -= highPrioCount * 15;
  health -= medPrioCount * 5;
  if (allCreatives.length === 0) health = 0;
  if (allCreatives.length < 5) health = Math.min(health, 40);
  if (videoCount === 0 && allCreatives.length > 0) health -= 10;
  health = Math.max(0, Math.min(100, health));

  // ── Sort by priority ──

  const priorityOrder = { high: 0, medium: 1, low: 2 };
  suggestions.sort((a, b) => priorityOrder[a.priority] - priorityOrder[b.priority]);

  // ── Summary ──

  const summary = allCreatives.length === 0
    ? "Noch keine Creatives vorhanden. Lade deine ersten Bilder oder Videos hoch."
    : `${allCreatives.length} Creatives im Portfolio (Health: ${health}/100). ${suggestions.filter((s) => s.priority === "high").length} dringende Empfehlungen.`;

  return { suggestions, portfolioHealth: health, summary };
}
