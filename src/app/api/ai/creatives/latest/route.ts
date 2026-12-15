import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import type { ExtendedSession } from "@/types";

export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const clientId = searchParams.get("clientId");

    if (!clientId) {
      return NextResponse.json(
        { error: "clientId ist erforderlich" },
        { status: 400 }
      );
    }

    // Verify client belongs to user's agency
    const agencyId = (session as ExtendedSession).user.agencyId;
    const client = await prisma.client.findFirst({
      where: { id: clientId, agencyId },
      select: { id: true },
    });
    if (!client) {
      return NextResponse.json({ error: "Nicht gefunden" }, { status: 404 });
    }

    const batch = await prisma.creativeBatch.findFirst({
      where: { clientId },
      orderBy: { createdAt: "desc" },
      include: {
        creatives: {
          orderBy: { scheduledDate: "asc" },
        },
      },
    });

    if (!batch) {
      return NextResponse.json({ batch: null });
    }

    return NextResponse.json({ batch });
  } catch (error) {
    console.error("Error fetching latest batch:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json(
      { error: "Fehler beim Laden des Batches" },
      { status: 500 }
    );
  }
}
