import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getDashboardData } from "@/services/creative-dashboard";

/**
 * GET /api/creatives/dashboard?clientId=xxx
 *
 * Returns complete dashboard data for the Creative tab overview.
 * Rule-based — no AI calls, instant response.
 */
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const agencyId = (session.user as { agencyId: string }).agencyId;
  const { searchParams } = new URL(req.url);
  const clientId = searchParams.get("clientId");

  if (!clientId) {
    return NextResponse.json({ error: "clientId required" }, { status: 400 });
  }

  // Verify client belongs to this agency
  const client = await prisma.client.findFirst({
    where: { id: clientId, agencyId },
    select: { id: true },
  });
  if (!client) {
    return NextResponse.json({ error: "Client nicht gefunden" }, { status: 404 });
  }

  try {
    const data = await getDashboardData(clientId);
    return NextResponse.json(data);
  } catch (error) {
    console.error("[Creative Dashboard] Error:", error);
    return NextResponse.json({ error: "Dashboard konnte nicht geladen werden" }, { status: 500 });
  }
}
