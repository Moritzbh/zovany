import { NextResponse } from "next/server";
import { getPortalSession, verifyPortalToken } from "@/lib/portal-auth";
import { prisma } from "@/lib/prisma";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;

  // Verify portal session
  const session = await getPortalSession(req);
  if (!session || session.token !== token) {
    return NextResponse.json(
      { error: "Nicht autorisiert" },
      { status: 401 }
    );
  }

  // Verify token is valid and active
  const portalAccess = await verifyPortalToken(token);
  if (!portalAccess) {
    return NextResponse.json(
      { error: "Ungültiger Portal-Zugang" },
      { status: 404 }
    );
  }

  const { searchParams } = new URL(req.url);
  const context = searchParams.get("context");

  const notes = await prisma.agencyNote.findMany({
    where: {
      clientId: session.clientId,
      isVisibleToClient: true,
      ...(context ? { context } : {}),
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ notes });
}
