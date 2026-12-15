import { NextRequest, NextResponse } from "next/server";
import { getPortalSession } from "@/lib/portal-auth";
import { prisma } from "@/lib/prisma";

async function resolveStrategy(req: NextRequest, params: Promise<{ token: string }>) {
  const session = await getPortalSession(req);
  if (!session) {
    return { error: new NextResponse("Nicht autorisiert", { status: 401 }) };
  }

  const { token } = await params;
  if (session.token !== token) {
    return { error: new NextResponse("Token stimmt nicht überein", { status: 403 }) };
  }

  try {
    // Check if any strategy is currently generating
    const generating = await prisma.strategy.findFirst({
      where: { clientId: session.clientId, status: { in: ["GENERATING", "PENDING"] } },
      select: { id: true },
    });

    const strategy = await prisma.strategy.findFirst({
      where: { clientId: session.clientId, status: "COMPLETED" },
      orderBy: { createdAt: "desc" },
      select: { manusHtmlContent: true },
    });

    if (!strategy?.manusHtmlContent) {
      if (generating) {
        return { error: new NextResponse("Strategie wird erstellt", { status: 202 }) };
      }
      return { error: new NextResponse("Inhalt nicht verfügbar", { status: 404 }) };
    }

    return { strategy };
  } catch (error) {
    console.error("Portal strategy-html error:", error instanceof Error ? error.message : "Unknown error");
    return { error: new NextResponse("Interner Fehler", { status: 500 }) };
  }
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const result = await resolveStrategy(req, params);
  if (result.error) return result.error;

  return new NextResponse(result.strategy!.manusHtmlContent, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, max-age=3600",
    },
  });
}

export async function HEAD(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const result = await resolveStrategy(req, params);
  if (result.error) {
    return new NextResponse(null, { status: result.error.status });
  }

  return new NextResponse(null, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, max-age=3600",
    },
  });
}
