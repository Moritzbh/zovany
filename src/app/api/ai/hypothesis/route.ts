import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { generateHypothesis, evaluateHypothesis } from "@/services/autonomous-service";
import { checkBalance, ESTIMATED_COSTS } from "@/lib/balance-guard";

/**
 * POST /api/ai/hypothesis
 * Generate or evaluate a hypothesis for a creative.
 * Body: { clientId, creativeId, action: "generate" | "evaluate" }
 */
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;

  try {
    const { clientId, creativeId, action } = await req.json();
    if (!clientId || !creativeId || !action) {
      return NextResponse.json(
        { error: "clientId, creativeId und action erforderlich" },
        { status: 400 }
      );
    }

    const client = await prisma.client.findFirst({
      where: { id: clientId, agencyId },
    });
    if (!client) {
      return NextResponse.json({ error: "Client nicht gefunden" }, { status: 404 });
    }

    await checkBalance(agencyId, ESTIMATED_COSTS.gemini);

    if (action === "generate") {
      const hypothesis = await generateHypothesis(clientId, creativeId);
      return NextResponse.json({ success: true, hypothesis });
    } else if (action === "evaluate") {
      const result = await evaluateHypothesis(creativeId);
      return NextResponse.json({ success: true, ...result });
    } else {
      return NextResponse.json(
        { error: "Ungültige Aktion. Erlaubt: generate, evaluate" },
        { status: 400 }
      );
    }
  } catch (error) {
    console.error("Hypothesis error:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json(
      { error: `Fehler: ${error instanceof Error ? error.message : "Unbekannt"}` },
      { status: 500 }
    );
  }
}
