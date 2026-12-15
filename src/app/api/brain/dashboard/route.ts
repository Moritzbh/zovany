import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getActionQueueSummary, getAutonomySettings, approveAction, rejectAction, approveAllSafe } from "@/services/approval-service";
import { getMetaConnectionStatus } from "@/lib/meta-credentials";

/**
 * GET /api/brain/dashboard?clientId=xxx
 * Get brain dashboard data including action queue, health, and recent activity.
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

  const client = await prisma.client.findFirst({
    where: { id: clientId, agencyId },
    select: { id: true, name: true },
  });
  if (!client) {
    return NextResponse.json({ error: "Client nicht gefunden" }, { status: 404 });
  }

  // Get Meta connection status (checks MetaConnection first, then legacy)
  const metaStatus = await getMetaConnectionStatus(clientId);

  // Get all data in parallel
  const [queueSummary, settings, lastCycle, pendingActions, recentExecuted, recentDecisions] = await Promise.all([
    getActionQueueSummary(clientId),
    getAutonomySettings(clientId),
    prisma.brainCycleLog.findFirst({
      where: { clientId, status: "COMPLETED" },
      orderBy: { completedAt: "desc" },
    }),
    prisma.brainAction.findMany({
      where: { clientId, status: "PENDING" },
      orderBy: [{ priority: "asc" }, { createdAt: "desc" }],
      take: 20,
    }),
    prisma.brainAction.findMany({
      where: { clientId, status: { in: ["EXECUTED", "FAILED"] } },
      orderBy: { executedAt: "desc" },
      take: 10,
    }),
    prisma.aiDecisionLog.findMany({
      where: { clientId },
      orderBy: { createdAt: "desc" },
      take: 10,
    }),
  ]);

  // Parse JSON fields
  const parsedPending = pendingActions.map((a) => ({
    ...a,
    dataBasis: a.dataBasis ? JSON.parse(a.dataBasis) : null,
    proposedChange: a.proposedChange ? JSON.parse(a.proposedChange) : null,
  }));

  const parsedExecuted = recentExecuted.map((a) => ({
    ...a,
    dataBasis: a.dataBasis ? JSON.parse(a.dataBasis) : null,
    executionResult: a.executionResult ? JSON.parse(a.executionResult) : null,
  }));

  return NextResponse.json({
    client: {
      id: client.id,
      name: client.name,
      hasMetaCredentials: metaStatus.connected && !!metaStatus.adAccountId,
      metaSource: metaStatus.source,
    },
    autonomy: {
      mode: settings.mode,
      brainEnabled: settings.brainEnabled,
      metaWritesEnabled: settings.metaWritesEnabled,
    },
    queue: queueSummary,
    lastCycle: lastCycle ? {
      id: lastCycle.id,
      status: lastCycle.status,
      stateAnalysis: lastCycle.stateAnalysis,
      activeAds: lastCycle.activeAds,
      totalSpend24h: lastCycle.totalSpend24h,
      avgRoas: lastCycle.avgRoas,
      fatigueCount: lastCycle.fatigueCount,
      completedAt: lastCycle.completedAt,
      nextCycleAt: lastCycle.nextCycleAt,
      durationMs: lastCycle.durationMs,
    } : null,
    pendingActions: parsedPending,
    recentActivity: parsedExecuted,
    recentDecisions: recentDecisions.map((d) => ({
      id: d.id,
      actionType: d.actionType,
      targetId: d.targetId,
      reasoning: d.reasoning,
      confidenceScore: d.confidenceScore,
      createdAt: d.createdAt,
    })),
  });
}

/**
 * POST /api/brain/dashboard
 * Handle action approvals, rejections, and bulk operations.
 *
 * Body:
 *   { clientId, actionId, action: "approve" | "reject" }
 *   { clientId, action: "approve_all_safe" }
 */
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;
  const userId = (session.user as unknown as { id: string }).id;

  try {
    const body = await req.json();
    const { clientId, actionId, action } = body;

    if (!clientId) {
      return NextResponse.json({ error: "clientId erforderlich" }, { status: 400 });
    }

    if (!action) {
      return NextResponse.json({ error: "action erforderlich" }, { status: 400 });
    }

    // Verify client belongs to agency
    const client = await prisma.client.findFirst({
      where: { id: clientId, agencyId },
      select: { id: true },
    });
    if (!client) {
      return NextResponse.json({ error: "Client nicht gefunden" }, { status: 404 });
    }

    if (action === "approve_all_safe") {
      const approved = await approveAllSafe(clientId, userId);
      return NextResponse.json({ success: true, approved });
    }

    if (!actionId) {
      return NextResponse.json({ error: "actionId erforderlich" }, { status: 400 });
    }

    if (action === "approve") {
      await approveAction(actionId, userId);
      return NextResponse.json({ success: true });
    }

    if (action === "reject") {
      await rejectAction(actionId, userId, body.reason);
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: "Unbekannte Aktion" }, { status: 400 });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Fehler bei der Verarbeitung";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
