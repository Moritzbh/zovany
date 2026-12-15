import { NextResponse } from "next/server";
import { runBrainForAllClients, runBrainCycle } from "@/services/brain-orchestrator";
import { prisma } from "@/lib/prisma";
import type { ExtendedSession } from "@/types";
import { assertPlanCanUseFeature, planGateResponse } from "@/lib/plan-gate";

/**
 * POST /api/brain
 * Trigger the Brain Orchestrator.
 *
 * Body (optional):
 *   { clientId?: string }  — Run for a specific client, or all active clients.
 *
 * Headers:
 *   Authorization: Bearer <BRAIN_SECRET>  — Required for cron/external triggers.
 *   OR valid session cookie for manual dashboard triggers.
 *
 * Can be called by:
 * - Vercel Cron (every 2 hours)
 * - External scheduler
 * - Manual trigger from dashboard
 */
export async function POST(req: Request) {
  // Authenticate: either BRAIN_SECRET or valid session
  const authHeader = req.headers.get("authorization");
  const brainSecret = process.env.BRAIN_SECRET;

  let trigger: "SCHEDULED" | "MANUAL" = "SCHEDULED";
  let agencyId: string | null = null;

  if (authHeader === `Bearer ${brainSecret}` && brainSecret) {
    trigger = "SCHEDULED";
  } else {
    // Try session auth
    try {
      const { auth } = await import("@/lib/auth");
      const session = await auth();
      if (!session?.user) {
        return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
      }
      trigger = "MANUAL";
      agencyId = (session as ExtendedSession).user.agencyId;
    } catch {
      return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
    }
  }

  try {
    let body: { clientId?: string } = {};
    try {
      body = await req.json();
    } catch {
      // No body = run all
    }

    if (body.clientId) {
      // For manual triggers, verify client belongs to user's agency
      if (agencyId) {
        const client = await prisma.client.findFirst({
          where: { id: body.clientId, agencyId },
          select: { id: true },
        });
        if (!client) {
          return NextResponse.json({ error: "Nicht gefunden" }, { status: 404 });
        }
        // DEMO plan blocks autonomous brain (Manus-driven). Manual UI trigger
        // would crash without this gate.
        try {
          await assertPlanCanUseFeature(agencyId, "agent_autonomy");
        } catch (err) {
          const gate = planGateResponse(err);
          if (gate) return NextResponse.json(gate.body, { status: gate.status });
          throw err;
        }
      }
      // Run for specific client
      const result = await runBrainCycle(body.clientId, trigger);
      return NextResponse.json({
        success: true,
        cycleId: result.cycleId,
        analysis: result.analysis.stateAssessment,
        decisions: result.analysis.decisions.length,
        actionsExecuted: result.results.length,
        actionsSucceeded: result.results.filter((r) => r.success).length,
        nextCycleAt: result.nextCycleAt.toISOString(),
        results: result.results,
      });
    }

    // Run for all active clients
    const { results } = await runBrainForAllClients(trigger);

    return NextResponse.json({
      success: true,
      totalClients: results.length,
      processed: results.filter((r) => r.success).length,
      failed: results.filter((r) => !r.success).length,
      results: results.map((r) => ({
        clientId: r.clientId,
        clientName: r.clientName,
        success: r.success,
        error: r.error,
        nextCycleAt: r.nextCycleAt?.toISOString(),
      })),
    });
  } catch {
    return NextResponse.json(
      { error: "Brain-Zyklus fehlgeschlagen" },
      { status: 500 }
    );
  }
}

/**
 * GET /api/brain
 * Get brain cycle history and status.
 *
 * Query: ?clientId=xxx&limit=10
 */
export async function GET(req: Request) {
  const { auth } = await import("@/lib/auth");
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const agencyId = (session as ExtendedSession).user.agencyId;
  const url = new URL(req.url);
  const clientId = url.searchParams.get("clientId");
  const limit = parseInt(url.searchParams.get("limit") || "20");

  // If clientId provided, verify it belongs to user's agency
  if (clientId) {
    const client = await prisma.client.findFirst({
      where: { id: clientId, agencyId },
      select: { id: true },
    });
    if (!client) {
      return NextResponse.json({ error: "Nicht gefunden" }, { status: 404 });
    }
  }

  const where = clientId ? { clientId } : { client: { agencyId } };

  const cycles = await prisma.brainCycleLog.findMany({
    where,
    orderBy: { startedAt: "desc" },
    take: limit,
    include: {
      client: { select: { name: true } },
    },
  });

  // Get summary stats
  const totalCycles = await prisma.brainCycleLog.count({ where });
  const completedCycles = await prisma.brainCycleLog.count({ where: { ...where, status: "COMPLETED" } });
  const failedCycles = await prisma.brainCycleLog.count({ where: { ...where, status: "FAILED" } });

  return NextResponse.json({
    totalCycles,
    completedCycles,
    failedCycles,
    successRate: totalCycles > 0 ? ((completedCycles / totalCycles) * 100).toFixed(1) + "%" : "N/A",
    cycles: cycles.map((c) => ({
      id: c.id,
      clientName: c.client.name,
      clientId: c.clientId,
      cycleNumber: c.cycleNumber,
      status: c.status,
      trigger: c.trigger,
      stateAnalysis: c.stateAnalysis,
      decisions: c.decisions,
      actionsLog: c.actionsLog,
      activeAds: c.activeAds,
      totalSpend24h: c.totalSpend24h,
      avgRoas: c.avgRoas,
      fatigueCount: c.fatigueCount,
      startedAt: c.startedAt,
      completedAt: c.completedAt,
      durationMs: c.durationMs,
      nextCycleAt: c.nextCycleAt,
    })),
  });
}
