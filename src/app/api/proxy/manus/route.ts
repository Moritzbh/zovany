import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/**
 * Serves locally stored Manus HTML content (Brand Style Guide or Strategy).
 * The HTML was downloaded from Manus during generation and stored in the DB.
 *
 * Usage:
 *   GET /api/proxy/manus?clientId=xxx              → Styleguide (default)
 *   GET /api/proxy/manus?type=strategy&clientId=xxx → Strategy
 */

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) {
    return new NextResponse("Nicht autorisiert", { status: 401 });
  }

  const clientId = req.nextUrl.searchParams.get("clientId");
  if (!clientId) {
    return new NextResponse("clientId ist erforderlich", { status: 400 });
  }

  // Verify client belongs to user's agency
  const agencyId = (session.user as { agencyId?: string }).agencyId;
  if (agencyId) {
    const client = await prisma.client.findFirst({
      where: { id: clientId, agencyId },
      select: { id: true },
    });
    if (!client) {
      return new NextResponse("Client nicht gefunden oder kein Zugriff", { status: 403 });
    }
  }

  const type = req.nextUrl.searchParams.get("type") || "styleguide";

  try {
    let htmlContent: string | null = null;

    if (type === "strategy") {
      // Find the latest completed strategy for this client
      const strategy = await prisma.strategy.findFirst({
        where: { clientId, status: "COMPLETED" },
        orderBy: { createdAt: "desc" },
        select: { manusHtmlContent: true },
      });
      htmlContent = strategy?.manusHtmlContent || null;
    } else {
      // Default: styleguide
      const styleguide = await prisma.styleguide.findUnique({
        where: { clientId },
        select: { manusHtmlContent: true },
      });
      htmlContent = styleguide?.manusHtmlContent || null;
    }

    if (!htmlContent) {
      return new NextResponse("Inhalt nicht verfuegbar", { status: 404 });
    }

    return new NextResponse(htmlContent, {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (error) {
    console.error("Proxy error:", error instanceof Error ? error.message : "Unknown error");
    return new NextResponse("Interner Fehler", { status: 500 });
  }
}
