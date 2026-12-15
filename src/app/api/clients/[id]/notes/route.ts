import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const { id: clientId } = await params;
  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;

  // Verify client belongs to agency
  const client = await prisma.client.findFirst({
    where: { id: clientId, agencyId },
  });
  if (!client) {
    return NextResponse.json(
      { error: "Kunde nicht gefunden" },
      { status: 404 }
    );
  }

  const { searchParams } = new URL(req.url);
  const context = searchParams.get("context");

  const notes = await prisma.agencyNote.findMany({
    where: {
      clientId,
      ...(context ? { context } : {}),
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ notes });
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const { id: clientId } = await params;
  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;
  const userId = session.user.id;

  const client = await prisma.client.findFirst({
    where: { id: clientId, agencyId },
  });
  if (!client) {
    return NextResponse.json(
      { error: "Kunde nicht gefunden" },
      { status: 404 }
    );
  }

  const { content, context, targetId, isVisibleToClient, aiGenerated } =
    await req.json();

  if (!content || !context) {
    return NextResponse.json(
      { error: "Inhalt und Kontext erforderlich" },
      { status: 400 }
    );
  }

  const validContexts = ["ANALYSIS", "STRATEGY", "CREATIVES", "REPORTING"];
  if (!validContexts.includes(context)) {
    return NextResponse.json(
      { error: "Ungültiger Kontext" },
      { status: 400 }
    );
  }

  const note = await prisma.agencyNote.create({
    data: {
      clientId,
      context,
      targetId: targetId || null,
      content,
      aiGenerated: aiGenerated || false,
      createdById: userId!,
      isVisibleToClient: isVisibleToClient || false,
    },
  });

  return NextResponse.json({ note });
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const { id: clientId } = await params;
  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;

  const client = await prisma.client.findFirst({
    where: { id: clientId, agencyId },
  });
  if (!client) {
    return NextResponse.json(
      { error: "Kunde nicht gefunden" },
      { status: 404 }
    );
  }

  const { noteId, content, isVisibleToClient } = await req.json();

  if (!noteId) {
    return NextResponse.json(
      { error: "noteId erforderlich" },
      { status: 400 }
    );
  }

  // Verify note belongs to this client
  const existing = await prisma.agencyNote.findFirst({
    where: { id: noteId, clientId },
  });
  if (!existing) {
    return NextResponse.json(
      { error: "Notiz nicht gefunden" },
      { status: 404 }
    );
  }

  const note = await prisma.agencyNote.update({
    where: { id: noteId },
    data: {
      ...(content !== undefined ? { content } : {}),
      ...(isVisibleToClient !== undefined ? { isVisibleToClient } : {}),
    },
  });

  return NextResponse.json({ note });
}
