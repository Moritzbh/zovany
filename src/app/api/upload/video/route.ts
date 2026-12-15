import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { put } from "@vercel/blob";
import { randomUUID } from "crypto";
import { prisma } from "@/lib/prisma";

const ALLOWED_VIDEO_TYPES = [
  "video/mp4",
  "video/quicktime", // .mov
  "video/webm",
  "video/x-msvideo", // .avi
];

const MAX_VIDEO_SIZE = 500 * 1024 * 1024; // 500 MB (Vercel Blob limit)

const MIME_TO_EXT: Record<string, string> = {
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "video/webm": "webm",
  "video/x-msvideo": "avi",
};

/**
 * POST /api/upload/video
 * Upload a video file for a specific client.
 * Creates a VideoUpload record with status "processing" → "ready".
 */
export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;

  try {
    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    const clientId = formData.get("clientId") as string | null;

    if (!file) {
      return NextResponse.json({ error: "Keine Datei" }, { status: 400 });
    }

    if (!clientId) {
      return NextResponse.json(
        { error: "clientId ist erforderlich" },
        { status: 400 }
      );
    }

    // Verify client belongs to agency
    const client = await prisma.client.findFirst({
      where: { id: clientId, agencyId },
      select: { id: true },
    });

    if (!client) {
      return NextResponse.json(
        { error: "Client nicht gefunden" },
        { status: 404 }
      );
    }

    if (!ALLOWED_VIDEO_TYPES.includes(file.type)) {
      return NextResponse.json(
        {
          error:
            "Videoformat nicht erlaubt. Erlaubt: MP4, MOV, WebM, AVI",
        },
        { status: 400 }
      );
    }

    if (file.size > MAX_VIDEO_SIZE) {
      return NextResponse.json(
        { error: "Video zu groß. Maximum: 500 MB" },
        { status: 400 }
      );
    }

    // Generate unique blob path
    const ext = MIME_TO_EXT[file.type] || "mp4";
    const uuid = randomUUID();
    const blobPath = `videos/${agencyId}/${clientId}/${uuid}.${ext}`;

    // Upload to Vercel Blob Storage
    const blob = await put(blobPath, file, {
      access: "public",
      contentType: file.type,
    });

    // Create VideoUpload record
    const videoUpload = await prisma.videoUpload.create({
      data: {
        clientId,
        agencyId,
        originalName: file.name,
        blobUrl: blob.url,
        fileSize: file.size,
        mimeType: file.type,
        source: "upload",
        status: "ready", // Video is ready immediately after blob upload
        analysisStatus: "pending",
      },
    });

    return NextResponse.json({
      id: videoUpload.id,
      name: file.name,
      url: blob.url,
      mimeType: file.type,
      size: file.size,
      status: videoUpload.status,
    });
  } catch (error) {
    console.error(
      "Video upload error:",
      error instanceof Error ? error.message : "Unknown error"
    );
    return NextResponse.json(
      { error: "Fehler beim Hochladen des Videos" },
      { status: 500 }
    );
  }
}

/**
 * GET /api/upload/video?clientId=xxx
 * List all video uploads for a client.
 */
export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;
  const { searchParams } = new URL(request.url);
  const clientId = searchParams.get("clientId");

  if (!clientId) {
    return NextResponse.json(
      { error: "clientId ist erforderlich" },
      { status: 400 }
    );
  }

  const videos = await prisma.videoUpload.findMany({
    where: { clientId, agencyId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      originalName: true,
      blobUrl: true,
      thumbnailUrl: true,
      duration: true,
      resolution: true,
      fileSize: true,
      mimeType: true,
      source: true,
      status: true,
      analysisStatus: true,
      analysisResult: true,
      createdAt: true,
    },
  });

  return NextResponse.json({ videos });
}
