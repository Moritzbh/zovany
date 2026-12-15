import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { generateDailyStandup } from "@/services/autonomous-service";
import { checkBalance, ESTIMATED_COSTS } from "@/lib/balance-guard";

/**
 * POST /api/ai/daily-standup
 * Generate a daily standup report for a client.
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

    // Verify client belongs to agency
    const client = await prisma.client.findFirst({
      where: { id: clientId, agencyId },
    });
    if (!client) {
      return NextResponse.json({ error: "Client nicht gefunden" }, { status: 404 });
    }

    await checkBalance(agencyId, ESTIMATED_COSTS.gemini);

    const report = await generateDailyStandup(clientId);
    return NextResponse.json({ success: true, report });
  } catch (error) {
    console.error("Daily standup error:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json(
      { error: "Fehler beim Generieren des Daily Standups" },
      { status: 500 }
    );
  }
}

/**
 * GET /api/ai/daily-standup?clientId=xxx
 * Get recent daily standup reports.
 */
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;
  const url = new URL(req.url);
  const clientId = url.searchParams.get("clientId");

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

  const reports = await prisma.dailyReport.findMany({
    where: { clientId },
    orderBy: { date: "desc" },
    take: 7,
  });

  return NextResponse.json({ reports });
}
