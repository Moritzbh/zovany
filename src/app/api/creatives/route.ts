import { NextResponse, after } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getNanoBananaClientForAgency } from "@/lib/nanobanana";

const NANOBANANA_BASE_URL = "https://api.nanobananaapi.ai/api/v1/nanobanana";

/**
 * GET /api/creatives?clientId=xxx
 *
 * List all creatives for a client (both manual and AI-generated).
 * Returns unified list sorted by creation date.
 */
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const clientId = searchParams.get("clientId");
  if (!clientId) {
    return NextResponse.json({ error: "clientId erforderlich" }, { status: 400 });
  }

  // Verify agency access
  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;
  const client = await prisma.client.findFirst({
    where: { id: clientId, agencyId },
    select: { id: true },
  });
  if (!client) {
    return NextResponse.json({ error: "Client nicht gefunden" }, { status: 404 });
  }

  // Fetch all creatives: manual (clientId direct) + AI-generated (via batch)
  const [manualCreatives, batchCreatives] = await Promise.all([
    prisma.generatedCreative.findMany({
      where: { clientId, source: "manual" },
      orderBy: { createdAt: "desc" },
      select: {
        id: true, batchId: true, source: true, platform: true, format: true, mediaType: true,
        imageUrl: true, videoUrl: true, thumbnailUrl: true,
        headline: true, primaryText: true, description: true, callToAction: true,
        websiteUrl: true, displayLink: true,
        pillar: true, funnelStage: true, campaignType: true, status: true, notes: true, tags: true,
        scheduledDate: true, uploadedAt: true, createdAt: true,
        videoDuration: true, nanoBananaTaskId: true,
        lifecycleStatus: true, approvalStatus: true, uploadStatus: true,
        approvalDeadline: true, approvalRequestedAt: true, explanation: true,
        _count: { select: { comments: true } },
      },
    }),
    prisma.generatedCreative.findMany({
      where: {
        batch: { clientId },
        source: { not: "manual" },
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true, batchId: true, source: true, platform: true, format: true, mediaType: true,
        imageUrl: true, videoUrl: true, thumbnailUrl: true,
        headline: true, primaryText: true, description: true, callToAction: true,
        websiteUrl: true, displayLink: true,
        pillar: true, funnelStage: true, campaignType: true, status: true, notes: true, tags: true,
        scheduledDate: true, createdAt: true,
        hypothesis: true, aiConfidence: true, videoDuration: true, nanoBananaTaskId: true,
        lifecycleStatus: true, approvalStatus: true, uploadStatus: true,
        approvalDeadline: true, approvalRequestedAt: true, explanation: true,
        _count: { select: { comments: true } },
      },
    }),
  ]);

  // Merge and sort by date
  const allCreatives = [...manualCreatives, ...batchCreatives].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  // Stats
  const stats = {
    total: allCreatives.length,
    manual: manualCreatives.length,
    aiGenerated: batchCreatives.length,
    approved: allCreatives.filter((c) => c.status === "APPROVED").length,
    scheduled: allCreatives.filter((c) => c.scheduledDate).length,
    images: allCreatives.filter((c) => c.mediaType === "image").length,
    videos: allCreatives.filter((c) => c.mediaType === "video").length,
    // Format distribution
    formats: Object.entries(
      allCreatives.reduce((acc, c) => {
        acc[c.format] = (acc[c.format] || 0) + 1;
        return acc;
      }, {} as Record<string, number>)
    ).map(([format, count]) => ({ format, count })),
    // Platform distribution
    platforms: Object.entries(
      allCreatives.reduce((acc, c) => {
        acc[c.platform] = (acc[c.platform] || 0) + 1;
        return acc;
      }, {} as Record<string, number>)
    ).map(([platform, count]) => ({ platform, count })),
    // Funnel distribution
    funnelStages: Object.entries(
      allCreatives.reduce((acc, c) => {
        const stage = c.funnelStage || "Unbekannt";
        acc[stage] = (acc[stage] || 0) + 1;
        return acc;
      }, {} as Record<string, number>)
    ).map(([stage, count]) => ({ stage, count })),
  };

  // Background: fix stuck GENERATING creatives that already have an image
  const stuckGenerating = allCreatives.filter(
    (c) => c.status === "GENERATING" && c.imageUrl
  );
  if (stuckGenerating.length > 0) {
    after(async () => {
      for (const creative of stuckGenerating) {
        try {
          await prisma.generatedCreative.update({
            where: { id: creative.id },
            data: { status: "GENERATED" },
          });
          console.log(`[status-fix] Fixed stuck GENERATING→GENERATED for creative ${creative.id} (already has image)`);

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
              console.log(`[status-fix] Batch ${creative.batchId} marked as COMPLETED`);
            }
          }
        } catch (err) {
          console.error(`[status-fix] Failed for ${creative.id}:`, err instanceof Error ? err.message : "Unknown");
        }
      }
    });
  }

  // Background: recover missing images from NanoBanana for creatives that have a taskId but no imageUrl
  const missingImages = allCreatives.filter(
    (c) => !c.imageUrl && c.nanoBananaTaskId
  );
  if (missingImages.length > 0) {
    after(async () => {
      try {
        const nbClient = await getNanoBananaClientForAgency(agencyId);
        for (const creative of missingImages) {
          try {
            const statusRes = await fetch(
              `${NANOBANANA_BASE_URL}/record-info?taskId=${creative.nanoBananaTaskId}`,
              { headers: { Authorization: `Bearer ${nbClient.apiKey}` } }
            );
            if (!statusRes.ok) continue;
            const statusData = await statusRes.json();
            const record = statusData.data || statusData;
            const imgUrl =
              record.response?.resultImageUrl ||
              record.resultImageUrl ||
              record.imageUrl ||
              record.output?.imageUrl ||
              record.response?.imageUrl ||
              record.response?.output?.[0]?.imageUrl;
            if (imgUrl) {
              await prisma.generatedCreative.update({
                where: { id: creative.id },
                data: { imageUrl: imgUrl, status: "GENERATED" },
              });
              console.log(`[image-recovery] Recovered image for creative ${creative.id}`);
            }
          } catch (err) {
            console.error(`[image-recovery] Failed for ${creative.id}:`, err instanceof Error ? err.message : "Unknown");
          }
        }
      } catch {
        // getNanoBananaClient may throw if API key not set — ignore
      }
    });
  }

  return NextResponse.json({ creatives: allCreatives, stats });
}

/**
 * POST /api/creatives
 *
 * Create a manual creative without file upload (text-only or with existing URL).
 */
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const body = await req.json();
  const { clientId, platform, format, funnelStage, headline, primaryText, callToAction, notes, pillar, mediaType, imageUrl, videoUrl } = body;

  if (!clientId) {
    return NextResponse.json({ error: "clientId erforderlich" }, { status: 400 });
  }

  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;
  const client = await prisma.client.findFirst({
    where: { id: clientId, agencyId },
    select: { id: true },
  });
  if (!client) {
    return NextResponse.json({ error: "Client nicht gefunden" }, { status: 404 });
  }

  const userId = (session.user as unknown as { id: string }).id;
  const creative = await prisma.generatedCreative.create({
    data: {
      clientId,
      source: "manual",
      uploadedBy: userId,
      uploadedAt: new Date(),
      platform: platform || "Instagram",
      format: format || "Single Image Ad",
      funnelStage: funnelStage || null,
      pillar: pillar || "",
      mediaType: mediaType || "image",
      imageUrl: imageUrl || null,
      videoUrl: videoUrl || null,
      imageSource: "manual",
      headline: headline || "",
      primaryText: primaryText || "",
      callToAction: callToAction || "",
      notes: notes || null,
      status: "GENERATED",
    },
  });

  return NextResponse.json({ creative });
}
