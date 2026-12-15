import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { put } from "@vercel/blob";
import { randomUUID } from "crypto";
import { prisma } from "@/lib/prisma";

const MAX_VIDEO_SIZE = 500 * 1024 * 1024; // 500 MB

/**
 * POST /api/upload/video/import
 * Import a video from an external URL (Google Drive, Dropbox, or direct URL).
 * Downloads the video and stores it in Vercel Blob.
 */
export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;

  try {
    const body = await request.json();
    const { clientId, sourceUrl, source, fileName } = body as {
      clientId: string;
      sourceUrl: string;
      source: "google_drive" | "dropbox" | "url";
      fileName?: string;
    };

    if (!clientId || !sourceUrl || !source) {
      return NextResponse.json(
        { error: "clientId, sourceUrl und source sind erforderlich" },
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

    // Resolve download URL based on source
    let downloadUrl = sourceUrl;

    if (source === "google_drive") {
      // Convert Google Drive sharing URL to direct download URL
      const fileIdMatch = sourceUrl.match(
        /\/d\/([a-zA-Z0-9_-]+)/
      ) || sourceUrl.match(/id=([a-zA-Z0-9_-]+)/);
      if (fileIdMatch) {
        downloadUrl = `https://drive.google.com/uc?export=download&id=${fileIdMatch[1]}`;
      }
    } else if (source === "dropbox") {
      // Convert Dropbox sharing URL to direct download
      downloadUrl = sourceUrl.replace("dl=0", "dl=1").replace("www.dropbox.com", "dl.dropboxusercontent.com");
    }

    // Create VideoUpload record immediately (status: processing)
    const videoUpload = await prisma.videoUpload.create({
      data: {
        clientId,
        agencyId,
        originalName: fileName || `import-${randomUUID().slice(0, 8)}.mp4`,
        blobUrl: "", // Will be updated after download
        fileSize: 0,
        mimeType: "video/mp4",
        source,
        sourceUrl,
        status: "processing",
        analysisStatus: "pending",
      },
    });

    // Download the video
    const response = await fetch(downloadUrl, {
      redirect: "follow",
      signal: AbortSignal.timeout(120000), // 2 min timeout
    });

    if (!response.ok) {
      await prisma.videoUpload.update({
        where: { id: videoUpload.id },
        data: { status: "failed" },
      });
      return NextResponse.json(
        { error: `Download fehlgeschlagen: HTTP ${response.status}` },
        { status: 400 }
      );
    }

    const contentType = response.headers.get("content-type") || "video/mp4";
    const contentLength = parseInt(
      response.headers.get("content-length") || "0"
    );

    if (contentLength > MAX_VIDEO_SIZE) {
      await prisma.videoUpload.update({
        where: { id: videoUpload.id },
        data: { status: "failed" },
      });
      return NextResponse.json(
        { error: "Video zu groß. Maximum: 500 MB" },
        { status: 400 }
      );
    }

    // Read response body as blob
    const videoBlob = await response.blob();

    // Determine extension
    const ext = contentType.includes("quicktime")
      ? "mov"
      : contentType.includes("webm")
        ? "webm"
        : "mp4";

    const blobPath = `videos/${agencyId}/${clientId}/${randomUUID()}.${ext}`;

    // Upload to Vercel Blob
    const blob = await put(blobPath, videoBlob, {
      access: "public",
      contentType,
    });

    // Update VideoUpload record
    const updated = await prisma.videoUpload.update({
      where: { id: videoUpload.id },
      data: {
        blobUrl: blob.url,
        fileSize: videoBlob.size,
        mimeType: contentType,
        originalName: fileName || `import-${source}.${ext}`,
        status: "ready",
      },
    });

    return NextResponse.json({
      id: updated.id,
      name: updated.originalName,
      url: blob.url,
      mimeType: contentType,
      size: videoBlob.size,
      source,
      status: "ready",
    });
  } catch (error) {
    console.error(
      "Video import error:",
      error instanceof Error ? error.message : "Unknown error"
    );
    return NextResponse.json(
      { error: "Fehler beim Importieren des Videos" },
      { status: 500 }
    );
  }
}
