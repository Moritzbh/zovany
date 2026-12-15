import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { checkBalance, ESTIMATED_COSTS } from "@/lib/balance-guard";
import { runCreativePipeline } from "@/services/creative-pipeline";
import { MissingCredentialError } from "@/lib/ai-credentials";

export const maxDuration = 60;

/**
 * POST /api/ai/creatives/pipeline
 *
 * Runs the full creative pipeline:
 * 1. Trend Research (cached)
 * 2. Performance Analysis (strict)
 * 3. Angle Engine (80/20)
 * 4. Creative Brief Generation
 *
 * Returns angles + briefs for review before image generation.
 */
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;
  const { clientId, count } = await req.json();

  if (!clientId) {
    return NextResponse.json({ error: "clientId erforderlich" }, { status: 400 });
  }

  // Pre-check balance (2x Gemini for angles + briefs)
  await checkBalance(agencyId, ESTIMATED_COSTS.gemini * 2);

  try {
    const result = await runCreativePipeline(clientId, count || 7);

    return NextResponse.json({
      success: true,
      ...result,
    });
  } catch (error) {
    if (error instanceof MissingCredentialError) {
      return NextResponse.json(
        {
          error: `Bitte trage zuerst deinen ${error.provider}-Schlüssel in Settings → API-Keys ein.`,
          code: "MISSING_CREDENTIAL",
          provider: error.provider,
        },
        { status: 422 },
      );
    }
    console.error("[Creative Pipeline] Error:", error);
    const message = error instanceof Error ? error.message : "Pipeline-Fehler";
    const lower = message.toLowerCase();

    // Upstream Gemini issues — surface as actionable retry hints, not a generic 500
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
    if (lower.includes("429") || lower.includes("quota") || lower.includes("resource exhausted") || lower.includes("rate limit")) {
      return NextResponse.json(
        {
          error:
            "Dein Gemini-API-Kontingent ist erschöpft. Warte ein paar Minuten oder upgrade in Google AI Studio auf das Paid-Tier.",
          code: "QUOTA_EXHAUSTED",
        },
        { status: 429 },
      );
    }
    if (lower.includes("safety") || lower.includes("prohibited_content")) {
      return NextResponse.json(
        {
          error:
            "Gemini hat die Anfrage durch den Safety-Filter blockiert. Bitte überprüfe Markendaten / Strategie auf sensible Inhalte.",
          code: "SAFETY_BLOCKED",
        },
        { status: 422 },
      );
    }

    return NextResponse.json({ error: message }, { status: 500 });
  }
}
