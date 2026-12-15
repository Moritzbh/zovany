import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getGeminiClientForAgency, trackedGeminiGenerateJSON } from "@/lib/gemini";
import { getNanoBananaClientForAgency, trackedSubmitImageTask } from "@/lib/nanobanana";
import { handleAIError } from "@/lib/ai-error-handler";
import { checkBalance, ESTIMATED_COSTS } from "@/lib/balance-guard";

export const maxDuration = 30; // Allow up to 30s on Vercel

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { creativeId } = body as { creativeId: string };

    if (!creativeId) {
      return NextResponse.json(
        { error: "creativeId ist erforderlich" },
        { status: 400 }
      );
    }

    const agencyId = (session.user as unknown as { agencyId: string }).agencyId;

    // STRICT balance check BEFORE any AI call
    await checkBalance(agencyId, ESTIMATED_COSTS.gemini + ESTIMATED_COSTS.nanobanana);

    const creative = await prisma.generatedCreative.findFirst({
      where: {
        id: creativeId,
        OR: [
          { batch: { client: { agencyId } } },
          { client: { agencyId } },
        ],
      },
      include: {
        batch: {
          include: {
            strategy: true,
            client: {
              include: {
                styleguide: true,
              },
            },
          },
        },
        client: {
          include: {
            styleguide: true,
            strategies: { take: 1, orderBy: { createdAt: "desc" } },
          },
        },
      },
    });

    if (!creative) {
      return NextResponse.json({ error: "Nicht gefunden" }, { status: 404 });
    }

    // Set status to GENERATING
    await prisma.generatedCreative.update({
      where: { id: creativeId },
      data: { status: "GENERATING" },
    });

    // Resolve client and strategy from batch or direct relation
    const client = creative.batch?.client || creative.client;
    const strategy = creative.batch?.strategy || creative.client?.strategies?.[0];
    if (!client || !strategy) {
      return NextResponse.json({ error: "Client oder Strategie nicht gefunden" }, { status: 400 });
    }

    // Step 1: Generate text via Gemini (SYNCHRONOUS — awaited)
    const gemini = await getGeminiClientForAgency(agencyId);
    const systemPrompt = `Du bist ein Social-Media-Creative-Experte und Creative Director. Erstelle einen einzelnen Social-Media-Post basierend auf der Strategie und dem Styleguide des Kunden. Der imagePrompt MUSS ein detaillierter, englischer Bild-Prompt sein, der zur Marke passt — kein generisches Stock-Foto.`;

    const userPrompt = `Kunde: ${client.name}
Branche: ${client.industry || "Nicht angegeben"}
Website: ${client.website || "Nicht angegeben"}
${client.styleguide ? `Tone of Voice: ${client.styleguide.toneOfVoice}\nMarkenwerte: ${client.styleguide.brandValues.join(", ")}\nBildsprache: ${client.styleguide.imageryStyle || "Modern"}\nMarkenfarben: ${client.styleguide.colors?.join(", ") || "Nicht definiert"}` : ""}
Strategie: ${strategy.title} — ${strategy.description}

Erstelle einen Post fuer:
- Content-Pillar: ${creative.pillar}
- Plattform: ${creative.platform}
- Format: ${creative.format}

Antworte im folgenden JSON-Format:
{
  "headline": "...",
  "primaryText": "...",
  "callToAction": "...",
  "imagePrompt": "Ein detaillierter englischer Bild-Prompt (2-3 Sätze) der zur Marke und Branche passt"
}`;

    const generated = await trackedGeminiGenerateJSON<{
      headline: string;
      primaryText: string;
      callToAction: string;
      imagePrompt: string;
    }>(gemini, systemPrompt, userPrompt, {
      clientId: client.id,
      agencyId,
      operationType: "creative_regen",
    });

    // Update text fields
    await prisma.generatedCreative.update({
      where: { id: creativeId },
      data: {
        headline: generated.headline,
        primaryText: generated.primaryText,
        callToAction: generated.callToAction,
        imagePrompt: generated.imagePrompt,
      },
    });

    // Step 2: Submit image task (SYNCHRONOUS — awaited, just an HTTP POST)
    let imageTaskId: string | null = null;
    try {
      const nanoBanana = await getNanoBananaClientForAgency(agencyId);
      const { taskId } = await trackedSubmitImageTask(nanoBanana, generated.imagePrompt, {
        clientId: client.id,
        agencyId,
        operationType: "image_generate",
      }, {
        callBackUrl: `${process.env.NEXTAUTH_URL || "http://127.0.0.1:3194"}/api/webhooks/nanobanana`,
      });
      imageTaskId = taskId;

      await prisma.generatedCreative.update({
        where: { id: creativeId },
        data: {
          nanoBananaTaskId: taskId,
          status: "GENERATING",
        },
      });
    } catch (imgErr) {
      const imgError = imgErr instanceof Error ? imgErr.message : "Unknown";
      console.error("[regenerate] Image submission failed:", imgError);
      await prisma.generatedCreative.update({
        where: { id: creativeId },
        data: { status: "GENERATED" },
      });
      return NextResponse.json({
        success: true,
        imageTaskId: null,
        imageError: imgError,
        headline: generated.headline,
        debug: {
          imagePrompt: generated.imagePrompt,
          hasNanoBananaKey: !!process.env.NANOBANANA_API_KEY,
        },
      });
    }

    return NextResponse.json({
      success: true,
      imageTaskId,
      headline: generated.headline,
    });
  } catch (error) {
    return handleAIError(error, "Creative-Regenerierung");
  }
}
