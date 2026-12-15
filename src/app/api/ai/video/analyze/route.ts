import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  analyzeVideo,
  buildStyleguideContextForVideo,
} from "@/services/video-analysis-service";
import { checkBalance, ESTIMATED_COSTS } from "@/lib/balance-guard";

/**
 * POST /api/ai/video/analyze
 * Trigger AI analysis of an uploaded video.
 */
export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;

  try {
    const { videoUploadId, clientId } = (await request.json()) as {
      videoUploadId: string;
      clientId: string;
    };

    if (!videoUploadId || !clientId) {
      return NextResponse.json(
        { error: "videoUploadId und clientId sind erforderlich" },
        { status: 400 }
      );
    }

    // Verify access
    const videoUpload = await prisma.videoUpload.findFirst({
      where: { id: videoUploadId, clientId, agencyId },
    });

    if (!videoUpload) {
      return NextResponse.json(
        { error: "Video nicht gefunden" },
        { status: 404 }
      );
    }

    if (videoUpload.status !== "ready") {
      return NextResponse.json(
        { error: "Video wird noch verarbeitet" },
        { status: 400 }
      );
    }

    if (videoUpload.analysisStatus === "analyzing") {
      return NextResponse.json(
        { error: "Analyse läuft bereits" },
        { status: 409 }
      );
    }

    await checkBalance(agencyId, ESTIMATED_COSTS.gemini);

    // Get brand context for analysis
    const styleguideContext = await buildStyleguideContextForVideo(clientId);

    // Run analysis
    const result = await analyzeVideo(
      videoUploadId,
      clientId,
      agencyId,
      styleguideContext
    );

    return NextResponse.json({
      success: true,
      analysis: result,
    });
  } catch (error) {
    console.error(
      "Video analysis error:",
      error instanceof Error ? error.message : "Unknown error"
    );
    return NextResponse.json(
      { error: "Fehler bei der Video-Analyse" },
      { status: 500 }
    );
  }
}
