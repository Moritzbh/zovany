/**
 * GET /api/clients/[id]/deployment-history
 *
 * Returns deployment audit trail for a client:
 * - Recent Meta audit log entries (campaign/ad creates, errors)
 * - Failed creatives pending retry
 * - Deployment summary stats
 */

import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;
  if (!agencyId) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const { id: clientId } = await params;

  // Verify ownership
  const client = await prisma.client.findFirst({
    where: { id: clientId, agencyId },
    select: { id: true, name: true },
  });

  if (!client) {
    return NextResponse.json({ error: "Client nicht gefunden" }, { status: 404 });
  }

  // Fetch audit log entries for this client (last 50)
  const auditLogs = await prisma.metaAuditLog.findMany({
    where: { clientId },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      action: true,
      source: true,
      targetId: true,
      success: true,
      errorMessage: true,
      blocked: true,
      blockReason: true,
      createdAt: true,
    },
  });

  // Fetch failed creatives (retryable)
  const failedCreatives = await prisma.generatedCreative.findMany({
    where: {
      OR: [
        { clientId, source: "manual" },
        { batch: { clientId } },
      ],
      uploadStatus: "failed",
      approvalStatus: "approved",
      metaAdId: null,
    },
    select: {
      id: true,
      headline: true,
      imageUrl: true,
      funnelStage: true,
      uploadStatus: true,
      scheduledDate: true,
    },
    orderBy: { scheduledDate: "desc" },
  });

  // Deployment stats
  const [deployedCount, failedCount, pendingCount] = await Promise.all([
    prisma.generatedCreative.count({
      where: {
        OR: [{ clientId, source: "manual" }, { batch: { clientId } }],
        uploadStatus: "published",
      },
    }),
    prisma.generatedCreative.count({
      where: {
        OR: [{ clientId, source: "manual" }, { batch: { clientId } }],
        uploadStatus: "failed",
      },
    }),
    prisma.generatedCreative.count({
      where: {
        OR: [{ clientId, source: "manual" }, { batch: { clientId } }],
        approvalStatus: "approved",
        metaAdId: null,
        uploadStatus: { notIn: ["published", "failed"] },
      },
    }),
  ]);

  return NextResponse.json({
    auditLogs,
    failedCreatives,
    stats: {
      deployed: deployedCount,
      failed: failedCount,
      pending: pendingCount,
    },
  });
}
