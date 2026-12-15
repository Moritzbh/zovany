import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/**
 * GET /api/creatives/[id]
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const agencyId = (session.user as { agencyId: string }).agencyId;
  const { id } = await params;
  const creative = await prisma.generatedCreative.findFirst({
    where: {
      id,
      OR: [
        { client: { agencyId } },
        { batch: { client: { agencyId } } },
      ],
    },
    include: {
      product: { select: { title: true, price: true, category: true } },
      adPerformances: { take: 5, orderBy: { importedAt: "desc" } },
    },
  });

  if (!creative) {
    return NextResponse.json({ error: "Creative nicht gefunden" }, { status: 404 });
  }

  return NextResponse.json({ creative });
}

/**
 * PATCH /api/creatives/[id]
 *
 * Update a creative (works for both manual and AI-generated).
 */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const agencyId = (session.user as { agencyId: string }).agencyId;
  const { id } = await params;
  const body = await req.json();

  const creative = await prisma.generatedCreative.findFirst({
    where: {
      id,
      OR: [
        { client: { agencyId } },
        { batch: { client: { agencyId } } },
      ],
    },
  });
  if (!creative) {
    return NextResponse.json({ error: "Creative nicht gefunden" }, { status: 404 });
  }

  // Block editing of approved creatives — except scheduling
  const isApproved = creative.approvalStatus === "approved";
  const onlyScheduling = Object.keys(body).length === 1 && body.scheduledDate !== undefined;
  if (isApproved && !onlyScheduling) {
    return NextResponse.json(
      { error: "Freigegebene Creatives können nicht bearbeitet werden" },
      { status: 403 }
    );
  }

  // Build update data (only include provided fields)
  const updateData: Record<string, unknown> = {};
  const allowedFields = [
    "headline", "primaryText", "description", "callToAction",
    "websiteUrl", "displayLink",
    "platform", "format", "funnelStage", "campaignType", "pillar", "notes", "tags",
    "status", "scheduledDate", "mediaType", "imageUrl", "videoUrl",
  ];

  for (const field of allowedFields) {
    if (body[field] !== undefined) {
      updateData[field] = body[field];
    }
  }

  if (Object.keys(updateData).length === 0) {
    return NextResponse.json({ error: "Keine Felder zum Aktualisieren" }, { status: 400 });
  }

  // Normalize scheduledDate: accept bare "YYYY-MM-DD" as well as full ISO strings.
  // Prisma 7 requires a full ISO-8601 DateTime, so wrap any string in a Date.
  if (updateData.scheduledDate !== null && updateData.scheduledDate !== undefined) {
    const parsed = new Date(updateData.scheduledDate as string);
    if (Number.isNaN(parsed.getTime())) {
      return NextResponse.json(
        { error: "Ungültiges Datum für scheduledDate" },
        { status: 400 }
      );
    }
    updateData.scheduledDate = parsed;
  }

  // Auto-set uploadStatus when scheduling an approved creative
  if (updateData.scheduledDate && isApproved) {
    updateData.uploadStatus = "scheduled";
  }

  const updated = await prisma.generatedCreative.update({
    where: { id },
    data: updateData,
  });

  return NextResponse.json({ creative: updated });
}

/**
 * DELETE /api/creatives/[id]
 */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const agencyId = (session.user as { agencyId: string }).agencyId;
  const { id } = await params;
  const creative = await prisma.generatedCreative.findFirst({
    where: {
      id,
      OR: [
        { client: { agencyId } },
        { batch: { client: { agencyId } } },
      ],
    },
  });
  if (!creative) {
    return NextResponse.json({ error: "Creative nicht gefunden" }, { status: 404 });
  }

  await prisma.generatedCreative.delete({ where: { id } });
  return NextResponse.json({ success: true });
}
