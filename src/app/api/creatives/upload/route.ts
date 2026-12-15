import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/**
 * POST /api/creatives/upload
 *
 * Creates a manual creative record from a blob URL + metadata.
 * The actual file upload happens directly from the browser to Vercel Blob
 * via a client token (see /api/creatives/upload-token).
 *
 * This route only receives JSON — no file transfer, so it's fast (<1s).
 */
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { clientId, blobUrl, mediaType } = body;

    if (!clientId || !blobUrl) {
      return NextResponse.json(
        { error: "clientId und blobUrl sind erforderlich" },
        { status: 400 }
      );
    }

    // Verify agency access
    const agencyId = (session.user as unknown as { agencyId: string }).agencyId;
    const client = await prisma.client.findFirst({
      where: { id: clientId, agencyId },
      select: { id: true, website: true, funnelUrlTofu: true, funnelUrlMofu: true, funnelUrlBofu: true },
    });
    if (!client) {
      return NextResponse.json({ error: "Client nicht gefunden" }, { status: 404 });
    }

    const isVideo = mediaType === "video";
    const userId = (session.user as unknown as { id: string }).id;

    // Resolve websiteUrl: user input > funnel URL by stage > any funnel URL > client website
    const resolveWebsiteUrl = (): string => {
      if (body.websiteUrl) return body.websiteUrl;
      const stage = (body.funnelStage || "").toUpperCase();
      if (stage === "TOFU" && client.funnelUrlTofu) return client.funnelUrlTofu;
      if (stage === "MOFU" && client.funnelUrlMofu) return client.funnelUrlMofu;
      if (stage === "BOFU" && client.funnelUrlBofu) return client.funnelUrlBofu;
      // Fallback: any configured funnel URL > client website
      if (client.funnelUrlBofu) return client.funnelUrlBofu;
      if (client.funnelUrlMofu) return client.funnelUrlMofu;
      if (client.funnelUrlTofu) return client.funnelUrlTofu;
      return client.website || "";
    };

    const creative = await prisma.generatedCreative.create({
      data: {
        clientId,
        source: "manual",
        uploadedBy: userId,
        uploadedAt: new Date(),
        platform: body.platform || "Instagram",
        format: body.format || (isVideo ? "Video Ad" : "Single Image Ad"),
        funnelStage: body.funnelStage || null,
        pillar: body.pillar || "",
        mediaType: isVideo ? "video" : "image",
        imageUrl: !isVideo ? blobUrl : null,
        videoUrl: isVideo ? blobUrl : null,
        imageSource: "manual",
        headline: body.headline || "",
        primaryText: body.primaryText || "",
        description: body.description || "",
        callToAction: body.callToAction || "",
        websiteUrl: resolveWebsiteUrl(),
        displayLink: body.displayLink || "",
        notes: body.notes || null,
        tags: body.tags || "[]",
        campaignType: body.campaignType || null,
        campaignTypeConfidence: body.campaignTypeConfidence || null,
        campaignTypeReasoning: body.campaignTypeReasoning || null,
        status: "GENERATED",
      },
    });

    return NextResponse.json({
      creative: {
        id: creative.id,
        imageUrl: creative.imageUrl,
        videoUrl: creative.videoUrl,
        mediaType: creative.mediaType,
        platform: creative.platform,
        format: creative.format,
        status: creative.status,
      },
    });
  } catch (error) {
    console.error("[Upload] Error:", error);
    return NextResponse.json(
      { error: "Creative-Erstellung fehlgeschlagen" },
      { status: 500 }
    );
  }
}
