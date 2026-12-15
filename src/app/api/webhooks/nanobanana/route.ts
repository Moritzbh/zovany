import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { put } from "@vercel/blob";

/**
 * Mirror an external image to Vercel Blob storage so the URL we save in the
 * database doesn't expire when the upstream CDN's signed URL or tier-based
 * access window ends. Returns the Blob URL on success, or the original URL
 * as a fallback so we never block creative generation on storage hiccups.
 */
async function mirrorImageToBlob(
  sourceUrl: string,
  clientId: string,
  creativeId: string
): Promise<string> {
  try {
    const res = await fetch(sourceUrl);
    if (!res.ok) {
      console.warn(`[NanoBananaWebhook] mirror fetch ${res.status} for ${sourceUrl.slice(0, 60)}…`);
      return sourceUrl;
    }
    const buffer = Buffer.from(await res.arrayBuffer());
    const contentType = res.headers.get("content-type") || "image/png";
    const ext = (contentType.split("/")[1] || "png").split(";")[0];
    const blob = await put(
      `creatives/${clientId}/${creativeId}-${Date.now()}.${ext}`,
      buffer,
      { access: "public", contentType }
    );
    return blob.url;
  } catch (error) {
    console.warn(`[NanoBananaWebhook] mirror failed, falling back to source URL:`, error);
    return sourceUrl;
  }
}

/**
 * POST /api/webhooks/nanobanana
 * Callback webhook for Nano Banana API image generation.
 * Called when an image generation task completes.
 *
 * Expected body from Nano Banana:
 * { taskId: string, successFlag: number, imageUrl?: string }
 */
export async function POST(req: Request) {
  try {
    // Verify webhook authenticity via shared secret header
    const webhookSecret = process.env.NANOBANANA_WEBHOOK_SECRET;
    if (webhookSecret) {
      const authHeader = req.headers.get("x-webhook-secret") || req.headers.get("authorization");
      if (authHeader !== webhookSecret && authHeader !== `Bearer ${webhookSecret}`) {
        console.error("NanoBanana Webhook: Ungültiger Secret-Header");
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
    }

    const body = await req.json();
    const { taskId, successFlag, imageUrl } = body;

    if (!taskId) {
      return NextResponse.json({ error: "taskId required" }, { status: 400 });
    }

    // Find the creative by nanoBananaTaskId. Include batch.clientId so we
    // have a stable client folder for blob storage even for batch-generated
    // creatives (where creative.clientId is null and the link is via batch).
    const creative = await prisma.generatedCreative.findFirst({
      where: { nanoBananaTaskId: taskId },
      include: { batch: { select: { clientId: true } } },
    });

    if (!creative) {
      console.warn(`Nano Banana webhook: no creative found for taskId ${taskId}`);
      return NextResponse.json({ status: "ignored", reason: "no matching creative" });
    }

    // successFlag: 1 = success, 2 = CREATE_TASK_FAILED, 3 = GENERATE_FAILED
    const resolvedImageUrl = imageUrl || body.resultImageUrl || body.response?.resultImageUrl || body.output?.imageUrl;
    if ((successFlag === 1 || successFlag === "1") && resolvedImageUrl) {
      // Mirror the image to Vercel Blob so the persisted URL doesn't expire
      // when Nano Banana's CDN rotates / signs out the original URL. If the
      // mirror fails the original URL is used as a graceful fallback so the
      // creative still appears immediately.
      // creative.clientId is set for manual creatives, batch.clientId for
      // batch-generated ones — fall back to "unknown" only as a last resort.
      const blobClientId = creative.clientId || creative.batch?.clientId || "unknown";
      const persistedImageUrl = await mirrorImageToBlob(
        resolvedImageUrl,
        blobClientId,
        creative.id
      );

      await prisma.generatedCreative.update({
        where: { id: creative.id },
        data: {
          imageUrl: persistedImageUrl,
          status: "GENERATED",
        },
      });

      // Check if all creatives in this batch are now done → trigger Brain for auto-deploy
      if (creative.batchId) {
        const batch = await prisma.creativeBatch.findUnique({
          where: { id: creative.batchId },
          include: {
            creatives: { select: { status: true } },
            client: { select: { id: true } },
          },
        });

        if (batch) {
          const allDone = batch.creatives.every(
            (c) => c.status === "GENERATED" || c.status === "APPROVED"
          );

          if (allDone) {
            // Fire and forget: trigger Brain cycle for auto-deployment
            const brainSecret = process.env.BRAIN_SECRET;
            const vercelUrl = process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined;
            const baseUrl = process.env.NEXTAUTH_URL || vercelUrl || "http://localhost:3000";
            fetch(`${baseUrl}/api/brain`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                ...(brainSecret ? { Authorization: `Bearer ${brainSecret}` } : {}),
              },
              body: JSON.stringify({ clientId: batch.client.id }),
            }).catch((err) => console.error("Brain trigger after batch complete failed:", err instanceof Error ? err.message : "Unknown error"));

            // Mark batch as done
            await prisma.creativeBatch.update({
              where: { id: creative.batchId },
              data: { status: "COMPLETED" },
            });

            // Notify agency that creatives are ready for review
            try {
              const clientRec = await prisma.client.findUnique({
                where: { id: batch.client.id },
                select: { agencyId: true, name: true },
              });
              if (clientRec) {
                const { notifyCreativeUpdate } = await import("@/services/notification-service");
                await notifyCreativeUpdate({
                  agencyId: clientRec.agencyId,
                  clientId: batch.client.id,
                  clientName: clientRec.name,
                  event: "generated",
                  count: batch.creatives.length,
                });
              }
            } catch {
              // Non-blocking
            }
          }
        }
      }

      return NextResponse.json({ status: "updated", creativeId: creative.id });
    }

    if (successFlag === 2 || successFlag === 3 || successFlag === "2" || successFlag === "3") {
      await prisma.generatedCreative.update({
        where: { id: creative.id },
        data: {
          status: "GENERATED", // Mark as done (without image) so batch can complete
        },
      });

      // Check if batch should be completed now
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

      console.error(`Nano Banana image generation failed for taskId ${taskId}`);
      return NextResponse.json({ status: "failed", creativeId: creative.id });
    }

    // Still processing (0 or 1)
    return NextResponse.json({ status: "pending" });
  } catch (error) {
    console.error("Nano Banana webhook error:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json(
      { error: "Webhook processing failed" },
      { status: 500 }
    );
  }
}
