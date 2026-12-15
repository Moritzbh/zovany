import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import type { ExtendedSession } from "@/types";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = (await auth()) as ExtendedSession | null;
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const { id: clientId } = await params;

  // Verify client belongs to user's agency
  const client = await prisma.client.findFirst({
    where: {
      id: clientId,
      agencyId: session.user.agencyId,
    },
    select: { id: true },
  });

  if (!client) {
    return NextResponse.json(
      { error: "Kunde nicht gefunden" },
      { status: 404 }
    );
  }

  const creatives = await prisma.generatedCreative.findMany({
    where: {
      OR: [
        { batch: { clientId } },
        { clientId, batchId: null },
      ],
      scheduledDate: null,
      lifecycleStatus: { not: "archived" },
    },
    select: {
      id: true,
      headline: true,
      platform: true,
      format: true,
      imageUrl: true,
      videoUrl: true,
      thumbnailUrl: true,
      mediaType: true,
      status: true,
      approvalStatus: true,
      lifecycleStatus: true,
      createdAt: true,
    },
    orderBy: {
      createdAt: "desc",
    },
  });

  return NextResponse.json({
    creatives: creatives.map((c) => ({
      ...c,
      createdAt: c.createdAt.toISOString(),
    })),
  });
}
