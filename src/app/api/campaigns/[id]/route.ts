import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const agencyId = (session.user as { agencyId: string }).agencyId;
  const { id } = await params;

  const campaign = await prisma.campaign.findFirst({
    where: { id, client: { agencyId } },
    include: {
      client: { select: { id: true, name: true, industry: true } },
      adSets: {
        include: {
          creatives: true,
        },
      },
    },
  });

  if (!campaign) {
    return NextResponse.json({ error: "Kampagne nicht gefunden" }, { status: 404 });
  }

  return NextResponse.json({ campaign });
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const agencyId = (session.user as { agencyId: string }).agencyId;
  const { id } = await params;

  // Verify ownership
  const existing = await prisma.campaign.findFirst({
    where: { id, client: { agencyId } },
  });
  if (!existing) {
    return NextResponse.json({ error: "Kampagne nicht gefunden" }, { status: 404 });
  }

  const body = await req.json();
  const { status } = body;

  // Only allow status changes for now
  if (status && ["DRAFT", "DEPLOYED", "PUBLISHED", "PAUSED"].includes(status)) {
    const updated = await prisma.campaign.update({
      where: { id },
      data: { status },
    });
    return NextResponse.json({ campaign: updated });
  }

  return NextResponse.json({ error: "Keine gültige Änderung" }, { status: 400 });
}
