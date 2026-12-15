import { NextResponse, after } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { generateStrategy } from "@/services/ai-service";
import { handleAIError } from "@/lib/ai-error-handler";
import { checkBalance, ESTIMATED_COSTS } from "@/lib/balance-guard";
import { assertPlanCanUseFeature, planGateResponse } from "@/lib/plan-gate";
import type { StrategyUserInputs } from "@/types";

export const maxDuration = 300; // 5 minutes — Vercel Pro plan limit

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { clientId, userInputs } = body as {
      clientId: string;
      userInputs?: StrategyUserInputs;
    };

    if (!clientId) {
      return NextResponse.json(
        { error: "clientId ist erforderlich" },
        { status: 400 }
      );
    }

    // Verify analysis (styleguide) is completed before allowing strategy creation
    const client = await prisma.client.findUniqueOrThrow({
      where: { id: clientId },
      select: {
        agencyId: true,
        styleguide: { select: { status: true } },
      },
    });

    try {
      await assertPlanCanUseFeature(client.agencyId, "phase1_analysis");
    } catch (err) {
      const gate = planGateResponse(err);
      if (gate) return NextResponse.json(gate.body, { status: gate.status });
      throw err;
    }

    if (client.styleguide?.status !== "COMPLETED") {
      return NextResponse.json(
        {
          error:
            "Die Analyse muss abgeschlossen sein, bevor eine Strategie erstellt werden kann.",
        },
        { status: 400 }
      );
    }

    // Check for already generating strategy
    const existingGenerating = await prisma.strategy.findFirst({
      where: { clientId, status: "GENERATING" },
      select: { id: true },
    });
    if (existingGenerating) {
      return NextResponse.json(
        { error: "Eine Strategie wird bereits generiert." },
        { status: 409 }
      );
    }

    // Pre-check balance BEFORE starting background task
    await checkBalance(client.agencyId, ESTIMATED_COSTS.manus);

    // Create strategy record immediately so the UI sees GENERATING status
    const strategyRecord = await prisma.strategy.create({
      data: {
        clientId,
        title: "Meta Ads Strategie",
        description: "",
        targetAudience: userInputs?.targetAudience || "Automatisch aus Analyse",
        budget: userInputs?.budget || 1000,
        exactBudget: userInputs?.budget || 1000,
        frequencyDays: 7,
        aiRecommendation: "",
        goal: userInputs?.goal || "Brand Awareness",
        userInputs: userInputs ? JSON.stringify(userInputs) : "{}",
        status: "GENERATING",
      },
    });

    // Strategy generation runs in the background (survives after response)
    after(async () => {
      try {
        await generateStrategy(clientId, userInputs, strategyRecord.id);
      } catch (err) {
        console.error("Strategy generation failed:", err instanceof Error ? err.message : "Unknown error");
        try {
          await prisma.strategy.update({
            where: { id: strategyRecord.id },
            data: { status: "FAILED" },
          });
        } catch (updateError) {
          console.error("Failed to update strategy status:", updateError instanceof Error ? updateError.message : "Unknown error");
        }
      }
    });

    return NextResponse.json({ success: true, message: "Strategie wird generiert..." });
  } catch (error) {
    return handleAIError(error, "Strategieerstellung");
  }
}
