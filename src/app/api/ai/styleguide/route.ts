import { NextResponse, after } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { generateStyleguide } from "@/services/ai-service";
import { handleAIError } from "@/lib/ai-error-handler";
import { checkBalance, ESTIMATED_COSTS } from "@/lib/balance-guard";
import { assertPlanCanUseFeature, planGateResponse } from "@/lib/plan-gate";

export const maxDuration = 300; // 5 minutes — Vercel Pro plan limit

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  try {
    const { clientId } = await req.json();

    if (!clientId) {
      return NextResponse.json(
        { error: "clientId ist erforderlich" },
        { status: 400 }
      );
    }

    const agencyId = (session.user as unknown as { agencyId: string }).agencyId;

    try {
      await assertPlanCanUseFeature(agencyId, "phase1_analysis");
    } catch (err) {
      const gate = planGateResponse(err);
      if (gate) return NextResponse.json(gate.body, { status: gate.status });
      throw err;
    }

    const ownedClient = await prisma.client.findFirst({
      where: { id: clientId, agencyId },
    });
    if (!ownedClient) {
      return NextResponse.json({ error: "Client nicht gefunden" }, { status: 404 });
    }

    // Check if a styleguide is already being generated (prevent duplicate Manus tasks)
    const existing = await prisma.styleguide.findUnique({
      where: { clientId },
      select: { status: true },
    });

    if (existing?.status === "GENERATING") {
      return NextResponse.json(
        { error: "Die Analyse wird bereits erstellt. Bitte warte, bis sie abgeschlossen ist." },
        { status: 409 }
      );
    }

    // Pre-check balance BEFORE starting background task
    const client = await prisma.client.findUniqueOrThrow({
      where: { id: clientId },
      select: { agencyId: true },
    });
    await checkBalance(client.agencyId, ESTIMATED_COSTS.manus);

    // Set status to GENERATING + workflowStatus to ANALYZING immediately
    await prisma.styleguide.upsert({
      where: { clientId },
      create: { clientId, colors: [], typography: "{}", toneOfVoice: "", brandValues: [], status: "GENERATING" },
      update: { status: "GENERATING" },
    });
    await prisma.client.update({
      where: { id: clientId },
      data: { workflowStatus: "ANALYZING" },
    });

    // Use after() so the background task survives after the response is sent
    after(async () => {
      try {
        await generateStyleguide(clientId);

        // Check if styleguide was deferred — if so, keep ANALYZING
        const sg = await prisma.styleguide.findUnique({
          where: { clientId },
          select: { status: true },
        });
        if (sg?.status === "COMPLETED") {
          // Run post-styleguide steps (brain init, product crawl, etc.)
          try {
            const { runPostStyleguideSteps } = await import("@/services/ai-service");
            await runPostStyleguideSteps(clientId);
          } catch (err) {
            console.error("[Styleguide Route] Post-styleguide steps failed (non-fatal):", err instanceof Error ? err.message : "Unknown");
          }
          await prisma.client.update({
            where: { id: clientId },
            data: { workflowStatus: "READY" },
          });
        }
        // If still GENERATING (deferred), keep workflowStatus as ANALYZING
      } catch (error) {
        console.error("Styleguide generation failed:", error instanceof Error ? error.message : "Unknown error");
        // Update status to FAILED so the UI doesn't spin forever
        // SAFETY: Never overwrite a COMPLETED styleguide
        try {
          await prisma.styleguide.updateMany({
            where: { clientId, status: { not: "COMPLETED" } },
            data: { status: "FAILED" },
          });
          await prisma.client.update({
            where: { id: clientId },
            data: { workflowStatus: "IDLE" },
          });
        } catch (updateError) {
          console.error("Failed to update styleguide status:", updateError instanceof Error ? updateError.message : "Unknown error");
        }
      }
    });

    // Return immediately so the frontend can start polling
    return NextResponse.json({
      styleguide: { status: "GENERATING" },
      message: "Styleguide-Erstellung gestartet",
    });
  } catch (error) {
    return handleAIError(error, "Styleguide-Erstellung");
  }
}
