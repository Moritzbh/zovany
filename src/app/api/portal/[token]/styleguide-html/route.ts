import { NextRequest, NextResponse } from "next/server";
import { getPortalSession } from "@/lib/portal-auth";
import { prisma } from "@/lib/prisma";

async function resolveStyleguide(req: NextRequest, params: Promise<{ token: string }>) {
  const session = await getPortalSession(req);
  if (!session) {
    return { error: new NextResponse("Nicht autorisiert", { status: 401 }) };
  }

  const { token } = await params;
  if (session.token !== token) {
    return { error: new NextResponse("Token stimmt nicht überein", { status: 403 }) };
  }

  try {
    const styleguide = await prisma.styleguide.findUnique({
      where: { clientId: session.clientId },
      select: { manusHtmlContent: true, manusOutputUrl: true, status: true },
    });

    if (!styleguide?.manusHtmlContent) {
      if (styleguide?.status === "GENERATING" || styleguide?.status === "PENDING") {
        return { error: new NextResponse("Styleguide wird erstellt", { status: 202 }) };
      }
      return { error: new NextResponse("Inhalt nicht verfügbar", { status: 404 }) };
    }

    return { styleguide };
  } catch (error) {
    console.error("Portal styleguide-html error:", error instanceof Error ? error.message : "Unknown error");
    return { error: new NextResponse("Interner Fehler", { status: 500 }) };
  }
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const result = await resolveStyleguide(req, params);
  if (result.error) return result.error;

  return new NextResponse(result.styleguide!.manusHtmlContent, {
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
  const result = await resolveStyleguide(req, params);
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
