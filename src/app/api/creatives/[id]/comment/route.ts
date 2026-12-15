import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { CLIENT_PORTAL_ENABLED } from "@/config/features";

/**
 * GET /api/creatives/[id]/comment
 * List all comments for a creative.
 *
 * POST /api/creatives/[id]/comment
 * Add a comment to a creative (agency or client).
 *
 * Body: { content: string, portalToken?: string, authorName?: string }
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const agencyId = (session.user as { agencyId: string }).agencyId;
  const { id } = await params;

  // Verify creative belongs to this agency
  const creative = await prisma.generatedCreative.findFirst({
    where: {
      id,
      OR: [
        { client: { agencyId } },
        { batch: { client: { agencyId } } },
      ],
    },
    select: { id: true },
  });
  if (!creative) {
    return NextResponse.json({ error: "Creative nicht gefunden" }, { status: 404 });
  }

  const comments = await prisma.creativeComment.findMany({
    where: { creativeId: id },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      authorName: true,
      authorType: true,
      content: true,
      createdAt: true,
    },
  });

  return NextResponse.json({ comments });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json();
  const { content, portalToken, authorName } = body as {
    content: string;
    portalToken?: string;
    authorName?: string;
  };

  if (!content || content.trim().length === 0) {
    return NextResponse.json({ error: "Kommentar erforderlich" }, { status: 400 });
  }

  // Auth
  let isAgency = false;
  let resolvedAuthorName = authorName || "Kunde";
  let userId: string | null = null;

  if (portalToken) {
    if (!CLIENT_PORTAL_ENABLED) {
      return NextResponse.json({ error: "Nicht gefunden" }, { status: 404 });
    }
    const portal = await prisma.clientPortalAccess.findFirst({
      where: { token: portalToken, isActive: true },
      select: { clientId: true },
    });
    if (!portal) {
      return NextResponse.json({ error: "Ungültiger Portal-Token" }, { status: 401 });
    }
    // Verify creative belongs to portal's client
    const creative = await prisma.generatedCreative.findFirst({
      where: {
        id,
        OR: [
          { clientId: portal.clientId },
          { batch: { clientId: portal.clientId } },
        ],
      },
      select: { id: true },
    });
    if (!creative) {
      return NextResponse.json({ error: "Creative nicht gefunden" }, { status: 404 });
    }
  } else {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
    }
    isAgency = true;
    userId = (session.user as unknown as { id: string }).id;
    resolvedAuthorName = (session.user as unknown as { name?: string }).name || "Agentur";
    // Verify creative belongs to this agency
    const agencyId = (session.user as { agencyId: string }).agencyId;
    const creative = await prisma.generatedCreative.findFirst({
      where: {
        id,
        OR: [
          { client: { agencyId } },
          { batch: { client: { agencyId } } },
        ],
      },
      select: { id: true },
    });
    if (!creative) {
      return NextResponse.json({ error: "Creative nicht gefunden" }, { status: 404 });
    }
  }

  const comment = await prisma.creativeComment.create({
    data: {
      creativeId: id,
      userId,
      portalToken: portalToken || null,
      authorName: resolvedAuthorName,
      authorType: isAgency ? "agency" : "client",
      content: content.trim(),
    },
  });

  return NextResponse.json({ comment });
}
