import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { runAutoOptimization } from "@/services/autonomous-service";
import { checkBalance, ESTIMATED_COSTS } from "@/lib/balance-guard";

/**
 * POST /api/ai/auto-optimize
 * Run AI auto-optimization analysis for a client.
 * Body: { clientId, targetRoas?: number, targetCpa?: number }
 */
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;

  try {
    const { clientId, targetRoas, targetCpa } = await req.json();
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

    const actions = await runAutoOptimization(clientId, targetRoas, targetCpa);
    return NextResponse.json({ success: true, actions });
  } catch {
    // Auto-optimize error — details in response
    return NextResponse.json(
      { error: "Fehler bei der Auto-Optimierung" },
      { status: 500 }
    );
  }
}
