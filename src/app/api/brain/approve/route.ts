import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { approveAction, rejectAction, approveAllSafe, executeAction } from "@/services/approval-service";

// DEPLOY_CAMPAIGN needs time for 5 sequential Meta API calls
export const maxDuration = 60;

/**
 * POST /api/brain/approve
 * Approve or reject brain actions.
 *
 * Body:
 *   { actionId: string, decision: "approve" | "reject", reason?: string }
 *   OR
 *   { clientId: string, decision: "approve_all_safe" }
 */
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const userId = (session.user as unknown as { id: string }).id;
  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;

  try {
    const body = await req.json();
    const { actionId, clientId, decision, reason } = body;

    // Approve all safe actions for a client
    if (decision === "approve_all_safe" && clientId) {
      const client = await prisma.client.findFirst({
        where: { id: clientId, agencyId },
      });
      if (!client) {
        return NextResponse.json({ error: "Client nicht gefunden" }, { status: 404 });
      }

      const approved = await approveAllSafe(clientId, userId);
      return NextResponse.json({ success: true, approved });
    }

    // Single action approve/reject
    if (!actionId) {
      return NextResponse.json({ error: "actionId erforderlich" }, { status: 400 });
    }

    // Verify action belongs to agency's client
    const action = await prisma.brainAction.findUnique({
      where: { id: actionId },
      include: { client: { select: { agencyId: true } } },
    });

    if (!action || action.client.agencyId !== agencyId) {
      return NextResponse.json({ error: "Aktion nicht gefunden" }, { status: 404 });
    }

    // Retry stuck EXECUTING or FAILED actions — reset to PENDING first
    if (decision === "retry" && (action.status === "EXECUTING" || action.status === "FAILED")) {
      await prisma.brainAction.update({
        where: { id: actionId },
        data: { status: "PENDING", executedAt: null, executionResult: null },
      });
      await approveAction(actionId, userId);
      const updatedAction = await prisma.brainAction.findUnique({
        where: { id: actionId },
        select: { status: true, executionResult: true },
      });
      return NextResponse.json({
        success: true,
        status: updatedAction?.status || "APPROVED",
        executionResult: updatedAction?.executionResult
          ? JSON.parse(updatedAction.executionResult)
          : null,
      });
    }

    if (decision === "approve") {
      await approveAction(actionId, userId);
      // Re-fetch to get actual execution status (EXECUTED or FAILED)
      const updatedAction = await prisma.brainAction.findUnique({
        where: { id: actionId },
        select: { status: true, executionResult: true },
      });
      return NextResponse.json({
        success: true,
        status: updatedAction?.status || "APPROVED",
        executionResult: updatedAction?.executionResult
          ? JSON.parse(updatedAction.executionResult)
          : null,
      });
    }

    if (decision === "reject") {
      await rejectAction(actionId, userId, reason);
      return NextResponse.json({ success: true, status: "REJECTED" });
    }

    return NextResponse.json({ error: "Ungültige Entscheidung" }, { status: 400 });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Fehler bei der Aktion";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
