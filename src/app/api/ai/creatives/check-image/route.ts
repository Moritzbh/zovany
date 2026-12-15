import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getNanoBananaClientForAgency } from "@/lib/nanobanana";

const NANOBANANA_BASE_URL = "https://api.nanobananaapi.ai/api/v1/nanobanana";

/**
 * POST /api/ai/creatives/check-image
 * Manually polls NanoBanana for a creative's image status.
 * Fallback for when the webhook callback doesn't fire.
 */
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const { creativeId } = await req.json();
  if (!creativeId) {
    return NextResponse.json({ error: "creativeId ist erforderlich" }, { status: 400 });
  }

  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;

  const creative = await prisma.generatedCreative.findFirst({
    where: {
      id: creativeId,
      batch: { client: { agencyId } },
    },
    select: {
      id: true,
      batchId: true,
      nanoBananaTaskId: true,
      imageUrl: true,
      status: true,
      imagePrompt: true,
    },
  });

  if (!creative) {
    return NextResponse.json({ error: "Creative nicht gefunden" }, { status: 404 });
  }

  // Already has an image
  if (creative.imageUrl) {
    return NextResponse.json({ status: "ready", imageUrl: creative.imageUrl });
  }

  // No taskId — image was never submitted
  if (!creative.nanoBananaTaskId) {
    return NextResponse.json({ status: "no_task", message: "Kein Bildgenerierungs-Task vorhanden" });
  }

  // Poll NanoBanana for task status
  try {
    const client = await getNanoBananaClientForAgency(agencyId);
    const statusRes = await fetch(
      `${NANOBANANA_BASE_URL}/record-info?taskId=${creative.nanoBananaTaskId}`,
      {
        headers: {
          Authorization: `Bearer ${client.apiKey}`,
        },
      }
    );

    if (!statusRes.ok) {
      const errorText = await statusRes.text().catch(() => "");
      console.error(`[check-image] NanoBanana status check failed: ${statusRes.status} ${errorText}`);
      return NextResponse.json({
        status: "error",
        message: `NanoBanana API Fehler: ${statusRes.status}`,
        details: errorText.substring(0, 200),
      });
    }

    const statusData = await statusRes.json();
    console.log(`[check-image] NanoBanana response for ${creative.nanoBananaTaskId}:`, JSON.stringify(statusData).substring(0, 500));

    const record = statusData.data || statusData;
    const successFlag = record.successFlag ?? record.status;

    // Try to find imageUrl in various response formats
    const imageUrl =
      record.response?.resultImageUrl ||
      record.resultImageUrl ||
      record.imageUrl ||
      record.output?.imageUrl ||
      record.response?.imageUrl ||
      record.response?.output?.[0]?.imageUrl;

    if ((successFlag === 1 || successFlag === "1" || successFlag === 2 || successFlag === "2") && imageUrl) {
      // Update the creative with the image
      await prisma.generatedCreative.update({
        where: { id: creative.id },
        data: {
          imageUrl,
          status: "GENERATED",
        },
      });

      // Check if all creatives in batch are now done → complete the batch
      if (creative.batchId) {
        const pending = await prisma.generatedCreative.count({
          where: { batchId: creative.batchId, status: "GENERATING" },
        });
        if (pending === 0) {
          await prisma.creativeBatch.update({
            where: { id: creative.batchId },
            data: { status: "COMPLETED" },
          });
        }
      }

      return NextResponse.json({ status: "ready", imageUrl });
    }

    if (successFlag === 3 || successFlag === "3") {
      return NextResponse.json({
        status: "failed",
        message: "Bildgenerierung fehlgeschlagen",
        details: record.errorMessage || record.error || "Unbekannter Fehler",
      });
    }

    // Still processing
    return NextResponse.json({
      status: "processing",
      message: "Bild wird noch generiert...",
      successFlag,
      raw: JSON.stringify(record).substring(0, 300),
    });
  } catch (error) {
    console.error("[check-image] Error:", error);
    return NextResponse.json({
      status: "error",
      message: error instanceof Error ? error.message : "Unbekannter Fehler",
    });
  }
}
