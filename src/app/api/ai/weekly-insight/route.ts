import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { generateWeeklyInsight } from "@/services/autonomous-service";
import { checkBalance, ESTIMATED_COSTS } from "@/lib/balance-guard";

/**
 * POST /api/ai/weekly-insight
 * Generate weekly insight report for a client.
 * Body: { clientId }
 */
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;

  try {
    const { clientId } = await req.json();
    if (!clientId) {
      return NextResponse.json({ error: "clientId erforderlich" }, { status: 400 });
    }

    const client = await prisma.client.findFirst({
      where: { id: clientId, agencyId },
    });
    if (!client) {
      return NextResponse.json({ error: "Client nicht gefunden" }, { status: 404 });
    }

    await checkBalance(agencyId, ESTIMATED_COSTS.gemini);

    const insight = await generateWeeklyInsight(clientId);
    return NextResponse.json({ success: true, ...insight });
  } catch (error) {
    console.error("Weekly insight error:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json(
      { error: "Fehler beim Generieren des Wochenberichts" },
      { status: 500 }
    );
  }
}
