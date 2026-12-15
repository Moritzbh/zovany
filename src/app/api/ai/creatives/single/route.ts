import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { handleAIError } from "@/lib/ai-error-handler";
import { logAgencyActivity } from "@/lib/agency-activity";
import { checkBalance, ESTIMATED_COSTS } from "@/lib/balance-guard";
import type { ExtendedSession } from "@/types";

export const maxDuration = 30;

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const {
      clientId,
      strategyId,
      platform,
      format,
      headline,
      primaryText,
      callToAction,
      imagePrompt,
      scheduledDate,
    } = body as {
      clientId: string;
      strategyId: string;
      platform: string;
      format: string;
      headline: string;
      primaryText: string;
      callToAction: string;
      imagePrompt: string;
      scheduledDate: string;
    };

    if (!clientId || !strategyId || !platform || !headline || !primaryText || !scheduledDate) {
      return NextResponse.json(
        { error: "Pflichtfelder fehlen" },
        { status: 400 }
      );
    }

    // Verify client belongs to user's agency + get brand context
    const agencyId = (session as ExtendedSession).user.agencyId;
    const verifiedClient = await prisma.client.findFirst({
      where: { id: clientId, agencyId },
      include: { styleguide: { select: { toneOfVoice: true, brandValues: true, imageryStyle: true, colors: true } } },
    });
    if (!verifiedClient) {
      return NextResponse.json({ error: "Nicht gefunden" }, { status: 404 });
    }

    // Find or create a batch for single creatives
    let batch = await prisma.creativeBatch.findFirst({
      where: {
        clientId,
        strategyId,
        status: "COMPLETED",
      },
      orderBy: { createdAt: "desc" },
    });

    if (!batch) {
      batch = await prisma.creativeBatch.create({
        data: {
          clientId,
          strategyId,
          weeklyCount: 1,
          startDate: new Date(scheduledDate),
          status: "COMPLETED",
        },
      });
    }

    // Create the single creative
    const creative = await prisma.generatedCreative.create({
      data: {
        batchId: batch.id,
        pillar: "Ad-hoc",
        platform,
        format: format || "Single Image",
        headline,
        primaryText,
        callToAction: callToAction || "Mehr erfahren",
        imagePrompt: imagePrompt || "",
        scheduledDate: new Date(scheduledDate),
        status: "GENERATED",
      },
    });

    // Auto-generate imagePrompt if not provided
    let finalImagePrompt = imagePrompt;
    if (!finalImagePrompt) {
      try {
        const { getGeminiClientForAgency, trackedGeminiGenerateJSON } = await import("@/lib/gemini");
        const gemini = await getGeminiClientForAgency(agencyId);
        const brandContext = verifiedClient ? [
          verifiedClient.name ? `Brand: ${verifiedClient.name}` : "",
          verifiedClient.industry ? `Industry: ${verifiedClient.industry}` : "",
          verifiedClient.styleguide?.imageryStyle ? `Visual Style: ${verifiedClient.styleguide.imageryStyle}` : "",
          verifiedClient.styleguide?.brandValues?.length ? `Brand Values: ${verifiedClient.styleguide.brandValues.join(", ")}` : "",
          verifiedClient.styleguide?.colors?.length ? `Brand Colors: ${verifiedClient.styleguide.colors.join(", ")}` : "",
        ].filter(Boolean).join("\n") : "";

        const promptResult = await trackedGeminiGenerateJSON<{ imagePrompt: string }>(
          gemini,
          "Du bist ein Creative Director für Social Media Ads. Erstelle einen detaillierten englischen Bild-Prompt für eine KI-Bildgenerierung. Der Prompt MUSS zur Marke, Branche und dem visuellen Stil des Kunden passen. Kein generisches Stock-Foto — sondern ein markentreues, professionelles Ad-Visual.",
          `${brandContext}\n\nAd-Headline: ${headline}\nAd-Text: ${primaryText}\nPlattform: ${platform}\nFormat: ${format}\n\nErstelle einen Bild-Prompt (2-3 Sätze, englisch, beschreibend, markentreu). Antworte als JSON: { "imagePrompt": "..." }`,
          { clientId, agencyId, operationType: "creative_regen" }
        );
        finalImagePrompt = promptResult.imagePrompt;

        // Save the generated prompt
        await prisma.generatedCreative.update({
          where: { id: creative.id },
          data: { imagePrompt: finalImagePrompt },
        });
      } catch (promptErr) {
        console.error("[single] Auto image prompt failed:", promptErr instanceof Error ? promptErr.message : "Unknown");
      }
    }

    // Submit image generation task (synchronous)
    if (finalImagePrompt) {
      try {
        await checkBalance(agencyId, ESTIMATED_COSTS.nanobanana);
        const { getNanoBananaClientForAgency, trackedSubmitImageTask } = await import("@/lib/nanobanana");
        const nanoBanana = await getNanoBananaClientForAgency(agencyId);
        const { taskId } = await trackedSubmitImageTask(nanoBanana, finalImagePrompt, {
          clientId,
          agencyId,
          operationType: "image_generate",
        }, {
          callBackUrl: `${process.env.NEXTAUTH_URL || "http://127.0.0.1:3194"}/api/webhooks/nanobanana`,
        });
        await prisma.generatedCreative.update({
          where: { id: creative.id },
          data: {
            nanoBananaTaskId: taskId,
            status: "GENERATING",
          },
        });
      } catch (imgErr) {
        const imgError = imgErr instanceof Error ? imgErr.message : "Unknown error";
        console.error("Image generation error:", imgError);
        return NextResponse.json({
          creative,
          imageError: imgError,
          debug: {
            finalImagePrompt,
            hasNanoBananaKey: !!process.env.NANOBANANA_API_KEY,
          },
        });
      }
    }

    void logAgencyActivity({
      agencyId,
      clientId,
      type: "CREATIVE_GENERATE",
      surface: "creatives",
      metadata: { creativeId: creative.id, source: "single" },
    });

    return NextResponse.json({ creative, finalImagePrompt });
  } catch (error) {
    return handleAIError(error, "Einzelcreative-Erstellung");
  }
}
