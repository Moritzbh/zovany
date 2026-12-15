import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { generateAIReport, getCachedReport } from "@/services/ai-report";
import { checkBalance, ESTIMATED_COSTS } from "@/lib/balance-guard";
import { handleAIError } from "@/lib/ai-error-handler";

/**
 * POST /api/ai/report — Generate a new AI report
 */
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { clientId, timeRange, includePerformanceData, forceRefresh } = body;

    if (!clientId) {
      return NextResponse.json({ error: "clientId ist erforderlich" }, { status: 400 });
    }

    const agencyId = (session.user as unknown as { agencyId: string }).agencyId;

    const client = await prisma.client.findFirst({
      where: { id: clientId, agencyId },
      select: { id: true },
    });
    if (!client) {
      return NextResponse.json({ error: "Client nicht gefunden" }, { status: 404 });
    }

    await checkBalance(agencyId, ESTIMATED_COSTS.gemini * 2);

    const result = await generateAIReport({
      clientId,
      agencyId,
      timeRange: timeRange || "30d",
      includePerformanceData: includePerformanceData ?? true,
      forceRefresh: forceRefresh ?? false,
    });

    return NextResponse.json(result);
  } catch (error) {
    return handleAIError(error, "KI-Report");
  }
}

/**
 * GET /api/ai/report?clientId=xxx — Get cached report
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

  const client = await prisma.client.findFirst({
    where: { id: clientId, agencyId },
    select: { id: true },
  });
  if (!client) {
    return NextResponse.json({ error: "Client nicht gefunden" }, { status: 404 });
  }

  const cached = await getCachedReport(clientId, 120);
  if (!cached) {
    return new NextResponse(null, { status: 204 });
  }

  return NextResponse.json(cached);
}
