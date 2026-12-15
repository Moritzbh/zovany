import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { generateClientTokenFromReadWriteToken } from "@vercel/blob/client";

/**
 * POST /api/creatives/upload-token
 *
 * Generates a short-lived client token for direct browser→Blob uploads.
 * No file passes through the serverless function — bypasses the 4.5 MB body limit.
 *
 * Flow:
 * 1. Browser calls this route with { clientId, filename }
 * 2. Server verifies auth + agency access, returns a signed token
 * 3. Browser uses token to upload directly to Vercel Blob via `put()` from @vercel/blob/client
 * 4. Browser sends blob URL + metadata to /api/creatives/upload (JSON, no file)
 */
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  try {
    const { clientId, pathname } = await req.json();

    if (!clientId || !pathname) {
      return NextResponse.json(
        { error: "clientId und pathname sind erforderlich" },
        { status: 400 }
      );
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

    const token = process.env.BLOB_READ_WRITE_TOKEN;
    if (!token) {
      return NextResponse.json(
        { error: "Blob Storage nicht konfiguriert" },
        { status: 500 }
      );
    }

    // Generate a short-lived client token (valid for 30 minutes)
    const clientToken = await generateClientTokenFromReadWriteToken({
      token,
      pathname,
      allowedContentTypes: [
        "image/png", "image/jpeg", "image/jpg", "image/webp",
        "video/mp4", "video/quicktime", "video/webm",
      ],
      maximumSizeInBytes: 500 * 1024 * 1024, // 500 MB
    });

    return NextResponse.json({ clientToken });
  } catch (error) {
    console.error("[Upload Token] Error:", error);
    return NextResponse.json(
      { error: "Token-Generierung fehlgeschlagen" },
      { status: 500 }
    );
  }
}
