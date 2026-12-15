import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/**
 * POST /api/creatives/request-approval
 *
 * Send one or more creatives to the client portal for approval.
 * Sets lifecycleStatus → awaiting_client_approval, approvalStatus → pending_client.
 *
 * Body: { creativeIds: string[], deadlineHours?: number }
 */
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const body = await req.json();
  const { creativeIds, deadlineHours } = body as { creativeIds: string[]; deadlineHours?: number };

  if (!creativeIds || creativeIds.length === 0) {
    return NextResponse.json({ error: "creativeIds erforderlich" }, { status: 400 });
  }

  const userId = (session.user as unknown as { id: string }).id;
  const deadline = deadlineHours
    ? new Date(Date.now() + deadlineHours * 60 * 60 * 1000)
    : new Date(Date.now() + 48 * 60 * 60 * 1000); // Default: 48h

  const updated = await prisma.generatedCreative.updateMany({
    where: {
      id: { in: creativeIds },
      approvalStatus: { in: ["not_requested", "changes_requested"] },
    },
    data: {
      lifecycleStatus: "awaiting_client_approval",
      approvalStatus: "pending_client",
      approvalRequestedAt: new Date(),
      approvalDeadline: deadline,
      approvalRequestedBy: userId,
    },
  });

  return NextResponse.json({
    updated: updated.count,
    deadline: deadline.toISOString(),
  });
}
