/**
 * Demo Strategy Generator (BYOK Gemini)
 *
 * Replaces the Manus-driven Phase-1 strategy generation for DEMO plan
 * users. Pulls the manual brand data + client basics, asks the agency's
 * own Gemini key to write a structured strategy, and saves it back to
 * the Strategy record so Phase 2 (creative generation) has the same
 * data shape it expects from a "real" Manus run.
 */

import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getGeminiClientForAgency } from "@/lib/gemini";
import { MissingCredentialError } from "@/lib/ai-credentials";
import { logAgencyActivity } from "@/lib/agency-activity";

export const maxDuration = 60;

interface DemoStrategy {
  title: string;
  description: string;
  goal: string;
  targetAudience: {
    primary: string;
    secondary?: string;
    painPoints: string[];
    motivations: string[];
  };
  positioning: string;
  channelStrategy: Array<{ channel: string; rationale: string; budgetShare: number }>;
  creativeStrategy: {
    pillars: Array<{ name: string; description: string; example: string }>;
    formats: string[];
    frequency: string;
  };
  kpis: Array<{ metric: string; target: string; reasoning: string }>;
  contentCalendar: { weeklyCadence: string; themes: string[] };
  budgetAllocation: Array<{ phase: string; share: number; rationale: string }>;
  hooks: string[];
}

/**
 * Tolerantes Parsing — Gemini liefert trotz responseMimeType gelegentlich
 * Markdown-Wrapper (```json … ```), Trailing-Text oder bei Token-Cutoff
 * unvollständiges JSON. Wir extrahieren das größte balancierte JSON-Objekt.
 */
function robustParseStrategy(raw: string): DemoStrategy {
  const trimmed = raw.trim();
  // 1. Strip code fences
  const stripped = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```\s*$/i, "")
    .trim();
  try {
    return JSON.parse(stripped) as DemoStrategy;
  } catch {
    // 2. Find the outer { … } via balanced-brace scan
    const start = stripped.indexOf("{");
    if (start < 0) throw new Error("invalid_strategy_json: no object found");
    let depth = 0;
    let end = -1;
    for (let i = start; i < stripped.length; i++) {
      const ch = stripped[i];
      if (ch === "{") depth++;
      else if (ch === "}") {
        depth--;
        if (depth === 0) {
          end = i;
          break;
        }
      }
    }
    if (end < 0) throw new Error("invalid_strategy_json: unbalanced braces");
    return JSON.parse(stripped.slice(start, end + 1)) as DemoStrategy;
  }
}

/** Normalize percentage arrays to sum exactly 100 (UI bars expect that). */
function normalizeBudgetShares(s: DemoStrategy): void {
  for (const arr of [s.channelStrategy, s.budgetAllocation]) {
    if (!Array.isArray(arr) || arr.length === 0) continue;
    const total = arr.reduce(
      (sum, item) =>
        sum + (typeof (item as { budgetShare?: number; share?: number }).budgetShare === "number"
          ? (item as { budgetShare: number }).budgetShare
          : (item as { share?: number }).share ?? 0),
      0,
    );
    if (total <= 0 || Math.abs(total - 100) < 0.5) continue;
    const scale = 100 / total;
    for (const item of arr) {
      const obj = item as { budgetShare?: number; share?: number };
      if (typeof obj.budgetShare === "number") obj.budgetShare = Math.round(obj.budgetShare * scale);
      if (typeof obj.share === "number") obj.share = Math.round(obj.share * scale);
    }
  }
}

const SYSTEM_PROMPT = `Du bist ein Senior Performance Marketing Strategist und A-Level Media Buyer.
Deine Aufgabe: Aus den manuell eingegebenen Brand-Daten + Zielen eine vollständige Meta-Ads-Strategie ausarbeiten.

REGELN:
- Antworte ausschließlich auf Deutsch.
- Antworte ausschließlich als gültiges JSON gemäß dem vorgegebenen Schema — keine Erklärungen außerhalb.
- Sei konkret und umsetzbar — keine Marketing-Floskeln.
- Targeting: konkrete Persona-Beschreibung mit Demografie, Psychografie und Pain-Points.
- Pillars: 3-4 Creative-Säulen mit jeweils klarem Angle + Beispiel.
- KPIs: realistische Zielwerte für Meta Ads (CTR > 1.5%, ROAS > 2.0, CPM-Range etc.).
- Budget-Allocation: realistisch über TOFU/MOFU/BOFU oder Test/Scale verteilen.
- Channel-Strategy: Meta-Plattform-Mix (Facebook Feed, Instagram Reels, Stories, etc.) mit Begründung.`;

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }
  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;
  if (!agencyId) {
    return NextResponse.json({ error: "Keine Agency im Token" }, { status: 401 });
  }

  const { id: clientId } = await params;

  const client = await prisma.client.findFirst({
    where: { id: clientId, agencyId },
    include: {
      styleguide: true,
      strategies: { where: { status: "COMPLETED" }, orderBy: { createdAt: "desc" }, take: 1 },
    },
  });
  if (!client) {
    return NextResponse.json({ error: "Kunde nicht gefunden" }, { status: 404 });
  }

  const sg = client.styleguide;
  const existingStrategy = client.strategies[0];

  // Without targetAudience + positioning the model has no grounding and
  // hallucinates personas / pain points wholesale. Surface the gap clearly.
  const missing: string[] = [];
  if (!sg) missing.push("Markendaten (Tonalität, USP, Zielgruppe)");
  else {
    if (!sg.targetAudience?.trim()) missing.push("Zielgruppen-Beschreibung");
    if (!sg.positioning?.trim()) missing.push("Positionierung / USP");
  }
  if (!sg || missing.length > 0) {
    return NextResponse.json(
      {
        error: `Bitte ergänze im Tab "Analyse" zuerst: ${missing.join(", ")}. Ohne diese Felder kann die KI keine fundierte Strategie erstellen.`,
        code: "MISSING_BRAND_DATA",
        missingFields: missing,
      },
      { status: 422 },
    );
  }

  // Build the prompt context from manual brand data
  const brandContext = [
    `Marke: ${client.name}`,
    client.industry && `Branche: ${client.industry}`,
    sg.brandStory && `Geschichte: ${sg.brandStory}`,
    `Tonalität: ${sg.toneOfVoice}`,
    sg.brandValues?.length > 0 && `Markenwerte: ${sg.brandValues.join(", ")}`,
    sg.positioning && `Positionierung / USP: ${sg.positioning}`,
    sg.targetAudience && `Zielgruppe (Eingabe): ${sg.targetAudience}`,
    existingStrategy?.goal && `Kampagnen-Ziel: ${existingStrategy.goal}`,
    existingStrategy?.creativeStrategy && `Kern-Botschaften: ${existingStrategy.creativeStrategy}`,
    existingStrategy?.exactBudget && `Monats-Budget: ${existingStrategy.exactBudget}€`,
  ]
    .filter(Boolean)
    .join("\n");

  const userPrompt = `Hier sind die Brand-Daten des Kunden:

${brandContext}

Erstelle eine vollständige Meta-Ads-Strategie als JSON mit dem folgenden Schema:

{
  "title": "Strategie-Titel (1 Zeile, prägnant)",
  "description": "2-3 Sätze Executive Summary",
  "goal": "Hauptziel (z.B. 'Brand Awareness', 'Lead Generation', 'Sales')",
  "targetAudience": {
    "primary": "Detaillierte Persona-Beschreibung (3-4 Sätze)",
    "secondary": "Optionale Sekundär-Zielgruppe oder weglassen",
    "painPoints": ["3-5 konkrete Pain Points"],
    "motivations": ["3-5 konkrete Motivations / Wünsche"]
  },
  "positioning": "1-2 Sätze: Was macht den Kunden in der Wahrnehmung der Zielgruppe einzigartig",
  "channelStrategy": [
    {"channel": "Instagram Reels", "rationale": "...", "budgetShare": 40},
    {"channel": "Facebook Feed", "rationale": "...", "budgetShare": 30}
  ],
  "creativeStrategy": {
    "pillars": [
      {"name": "Pillar-Name", "description": "Worum geht's?", "example": "Konkretes Hook-Beispiel"}
    ],
    "formats": ["Video Reel 9:16", "Single Image 1:1", "Carousel"],
    "frequency": "z.B. '2-3 neue Creatives pro Woche'"
  },
  "kpis": [
    {"metric": "ROAS", "target": "≥ 2.5", "reasoning": "..."},
    {"metric": "CTR", "target": "≥ 1.8%", "reasoning": "..."}
  ],
  "contentCalendar": {
    "weeklyCadence": "z.B. 'Mo: Hook-Test, Mi: Best-Performer-Variation, Fr: News-Jacking'",
    "themes": ["Wochenthema 1", "Wochenthema 2"]
  },
  "budgetAllocation": [
    {"phase": "TOFU (Awareness)", "share": 50, "rationale": "..."},
    {"phase": "MOFU (Consideration)", "share": 30, "rationale": "..."},
    {"phase": "BOFU (Conversion)", "share": 20, "rationale": "..."}
  ],
  "hooks": ["3-5 starke Hook-Ideen für Reels / Image-Ads"]
}`;

  let strategy: DemoStrategy;
  try {
    const gemini = await getGeminiClientForAgency(agencyId);
    const response = await gemini.ai.models.generateContent({
      model: process.env.GEMINI_MODEL || "gemini-2.5-flash",
      config: {
        systemInstruction: SYSTEM_PROMPT,
        responseMimeType: "application/json",
        temperature: 0.7,
        // Gemini 2.5 thinks before responding by default — for a strict
        // JSON schema we don't need that and the thinking burns tokens
        // before any output is produced. Disable thinking + give plenty
        // of room for the actual JSON.
        thinkingConfig: { thinkingBudget: 0 },
        maxOutputTokens: 8192,
      } as Parameters<typeof gemini.ai.models.generateContent>[0]["config"],
      contents: userPrompt,
    });
    const text = response.text || "";
    if (!text) {
      // Empty response usually means MAX_TOKENS or safety-filter — surface
      // the real reason if available
      const finishReason =
        (response as unknown as { candidates?: Array<{ finishReason?: string }> }).candidates?.[0]
          ?.finishReason || "unknown";
      throw new Error(`empty_response (finishReason=${finishReason})`);
    }
    strategy = robustParseStrategy(text);
    normalizeBudgetShares(strategy);
  } catch (err) {
    if (err instanceof MissingCredentialError) {
      return NextResponse.json(
        {
          error: `Bitte trage zuerst deinen ${err.provider}-Schlüssel in Settings → API-Keys ein.`,
          code: "MISSING_CREDENTIAL",
          provider: err.provider,
        },
        { status: 422 },
      );
    }
    const errMsg = err instanceof Error ? err.message : "Unbekannter Fehler";
    const lower = errMsg.toLowerCase();
    // Upstream model overload (503 UNAVAILABLE / high demand)
    if (lower.includes("503") || lower.includes("unavailable") || lower.includes("high demand")) {
      return NextResponse.json(
        {
          error:
            "Google Gemini ist gerade überlastet. Bitte in 1-2 Minuten erneut versuchen — dein Schlüssel ist in Ordnung.",
          code: "UPSTREAM_OVERLOAD",
        },
        { status: 503 },
      );
    }
    // Quota / rate-limit detection — common Gemini-API rejections
    if (
      errMsg.includes("429") ||
      lower.includes("quota") ||
      lower.includes("resource exhausted") ||
      lower.includes("rate limit")
    ) {
      return NextResponse.json(
        {
          error:
            "Dein Gemini-API-Kontingent ist erschöpft. Warte ein paar Minuten oder upgrade in Google AI Studio auf das Paid-Tier.",
          code: "QUOTA_EXHAUSTED",
        },
        { status: 429 },
      );
    }
    if (
      errMsg.includes("invalid_strategy_json") ||
      errMsg.includes("JSON") ||
      errMsg.includes("empty_response")
    ) {
      // Common finishReasons from Gemini 2.5:
      //   MAX_TOKENS  → output truncated
      //   SAFETY      → safety filter blocked
      //   PROHIBITED_CONTENT → content policy
      //   RECITATION  → matched copyrighted text
      const reason =
        errMsg.match(/finishReason=([A-Z_]+)/)?.[1] ||
        (errMsg.includes("MAX_TOKENS") ? "MAX_TOKENS" : null);
      let userMsg =
        "Gemini konnte keine vollständige Strategie generieren. Bitte erneut versuchen.";
      if (reason === "MAX_TOKENS") {
        userMsg =
          "Gemini hat das Token-Limit überschritten. Bitte erneut versuchen — wir beschränken die Ausgabe automatisch.";
      } else if (reason === "SAFETY" || reason === "PROHIBITED_CONTENT") {
        userMsg =
          "Gemini hat die Anfrage durch den Safety-Filter blockiert. Bitte überprüfe Markendaten auf sensible Inhalte.";
      } else if (reason === "RECITATION") {
        userMsg =
          "Gemini hat eine Recitation-Warnung ausgelöst. Bitte erneut versuchen.";
      }
      return NextResponse.json(
        { error: userMsg, code: "INVALID_OUTPUT", debug: errMsg },
        { status: 502 },
      );
    }
    return NextResponse.json(
      { error: `Strategie-Generierung fehlgeschlagen: ${errMsg}` },
      { status: 500 },
    );
  }

  // Persist into Strategy record
  const data = {
    title: strategy.title,
    description: strategy.description,
    goal: strategy.goal,
    targetAudience: strategy.targetAudience.primary,
    targetAudienceDetails: JSON.stringify(strategy.targetAudience),
    creativeStrategy: JSON.stringify(strategy.creativeStrategy),
    channelStrategy: JSON.stringify(strategy.channelStrategy),
    kpis: JSON.stringify(strategy.kpis),
    contentCalendar: JSON.stringify(strategy.contentCalendar),
    budgetAllocation: JSON.stringify(strategy.budgetAllocation),
    structuredData: JSON.stringify(strategy),
    aiRecommendation: strategy.description,
    status: "COMPLETED" as const,
  };

  if (existingStrategy) {
    await prisma.strategy.update({ where: { id: existingStrategy.id }, data });
  } else {
    await prisma.strategy.create({
      data: {
        clientId,
        budget: 0,
        frequencyDays: 7,
        ...data,
      },
    });
  }

  void logAgencyActivity({
    agencyId,
    clientId,
    type: "STRATEGY_GENERATE",
    surface: "strategy",
    metadata: { source: "demo_byok" },
  });

  return NextResponse.json({ ok: true, strategy });
}
