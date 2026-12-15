import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  generateStrategicInsights,
  getCachedInsights,
} from "@/services/strategic-insights";
import { checkBalance, ESTIMATED_COSTS } from "@/lib/balance-guard";
import { handleAIError } from "@/lib/ai-error-handler";
import { assertPlanCanUseFeature, planGateResponse } from "@/lib/plan-gate";

/**
 * POST /api/ai/strategic-insights — Generate new insights
 * Body: { clientId, timeRange?, includePerformanceData? }
 */
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { clientId, timeRange, includePerformanceData } = body;

    if (!clientId) {
      return NextResponse.json({ error: "clientId ist erforderlich" }, { status: 400 });
    }

    const agencyId = (session.user as unknown as { agencyId: string }).agencyId;

    try {
      await assertPlanCanUseFeature(agencyId, "phase3_insights");
    } catch (err) {
      const gate = planGateResponse(err);
      if (gate) return NextResponse.json(gate.body, { status: gate.status });
      throw err;
    }

    // Verify ownership
    const client = await prisma.client.findFirst({
      where: { id: clientId, agencyId },
      select: { id: true },
    });
    if (!client) {
      return NextResponse.json({ error: "Client nicht gefunden" }, { status: 404 });
    }

    await checkBalance(agencyId, ESTIMATED_COSTS.gemini);

    const result = await generateStrategicInsights({
      clientId,
      agencyId,
      timeRange: timeRange || "30d",
      includePerformanceData: includePerformanceData ?? true,
    });

    return NextResponse.json(result);
  } catch (error) {
    return handleAIError(error, "Strategische Insights");
  }
}

/**
 * GET /api/ai/strategic-insights?clientId=xxx — Get cached insights
 * Returns latest cached insights if fresh enough, otherwise 204.
 */
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const clientId = searchParams.get("clientId");

  if (!clientId) {
    return NextResponse.json({ error: "clientId erforderlich" }, { status: 400 });
  }

  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;

  // Verify ownership
  const client = await prisma.client.findFirst({
    where: { id: clientId, agencyId },
    select: { id: true },
  });
  if (!client) {
    return NextResponse.json({ error: "Client nicht gefunden" }, { status: 404 });
  }

  const cached = await getCachedInsights(clientId, 60);
  if (!cached) {
    return new NextResponse(null, { status: 204 });
  }

  return NextResponse.json(cached);
}
