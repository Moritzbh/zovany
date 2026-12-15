import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/**
 * GET /api/brain/actions?clientId=xxx&status=PENDING&limit=50
 * Get brain actions (approval queue) for a client.
 */
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;
  const url = new URL(req.url);
  const clientId = url.searchParams.get("clientId");
  const status = url.searchParams.get("status");
  const limit = parseInt(url.searchParams.get("limit") || "50");

  if (!clientId) {
    return NextResponse.json({ error: "clientId erforderlich" }, { status: 400 });
  }

  // Verify client belongs to agency
  const client = await prisma.client.findFirst({
    where: { id: clientId, agencyId },
  });
  if (!client) {
    return NextResponse.json({ error: "Client nicht gefunden" }, { status: 404 });
  }

  const where: Record<string, unknown> = { clientId };
  if (status) {
    where.status = status;
  }

  const actions = await prisma.brainAction.findMany({
    where,
    orderBy: [{ createdAt: "desc" }],
    take: limit,
  });

  // Count by status
  const counts = await prisma.brainAction.groupBy({
    by: ["status"],
    where: { clientId },
    _count: true,
  });

  const statusCounts: Record<string, number> = {};
  for (const c of counts) {
    statusCounts[c.status] = c._count;
  }

  return NextResponse.json({
    actions: actions.map((a) => ({
      ...a,
      dataBasis: a.dataBasis ? JSON.parse(a.dataBasis) : null,
      proposedChange: a.proposedChange ? JSON.parse(a.proposedChange) : null,
      executionResult: a.executionResult ? JSON.parse(a.executionResult) : null,
    })),
    counts: statusCounts,
    total: actions.length,
  });
}
