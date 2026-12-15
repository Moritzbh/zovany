/**
 * Approval Urgency Service
 *
 * Detects creatives that are at risk:
 * - Scheduled within 24h but not approved
 * - Approval deadline passed (overdue)
 * - Changes requested but not re-submitted
 *
 * Called by brain cycle cron and displayed in agency dashboard + client portal.
 */

import { prisma } from "@/lib/prisma";

export interface UrgencyAlert {
  creativeId: string;
  headline: string;
  imageUrl: string | null;
  scheduledDate: string | null;
  approvalDeadline: string | null;
  urgencyLevel: "critical" | "warning" | "info";
  reason: string;
}

export interface UrgencyResult {
  clientId: string;
  alerts: UrgencyAlert[];
  overdueCount: number;
  atRiskCount: number;
  changesRequestedCount: number;
}

/**
 * Check approval urgency for a client.
 */
export async function checkApprovalUrgency(clientId: string): Promise<UrgencyResult> {
  const now = new Date();
  const in24h = new Date(now.getTime() + 24 * 60 * 60 * 1000);

  const alerts: UrgencyAlert[] = [];

  // Find all non-approved creatives that have scheduling or deadline issues
  const creatives = await prisma.generatedCreative.findMany({
    where: {
      OR: [
        { clientId },
        { batch: { clientId } },
      ],
      approvalStatus: { in: ["pending_client", "changes_requested", "overdue"] },
    },
    select: {
      id: true, headline: true, imageUrl: true, format: true,
      scheduledDate: true, approvalDeadline: true, approvalStatus: true,
      approvalRequestedAt: true,
    },
  });

  for (const c of creatives) {
    const headline = c.headline || c.format || "Creative";

    // 1. Deadline passed → OVERDUE
    if (c.approvalDeadline && new Date(c.approvalDeadline) < now && c.approvalStatus === "pending_client") {
      // Mark as overdue in DB
      await prisma.generatedCreative.update({
        where: { id: c.id },
        data: { approvalStatus: "overdue" },
      });

      alerts.push({
        creativeId: c.id,
        headline,
        imageUrl: c.imageUrl,
        scheduledDate: c.scheduledDate?.toISOString() ?? null,
        approvalDeadline: c.approvalDeadline.toISOString(),
        urgencyLevel: "critical",
        reason: "Freigabe-Deadline abgelaufen",
      });
      continue;
    }

    // 2. Scheduled within 24h but not approved → AT RISK
    if (c.scheduledDate && new Date(c.scheduledDate) <= in24h && c.approvalStatus !== "approved") {
      alerts.push({
        creativeId: c.id,
        headline,
        imageUrl: c.imageUrl,
        scheduledDate: c.scheduledDate.toISOString(),
        approvalDeadline: c.approvalDeadline?.toISOString() ?? null,
        urgencyLevel: "critical",
        reason: `Upload in weniger als 24h geplant — Freigabe fehlt`,
      });
      continue;
    }

    // 3. Changes requested but not re-submitted
    if (c.approvalStatus === "changes_requested") {
      alerts.push({
        creativeId: c.id,
        headline,
        imageUrl: c.imageUrl,
        scheduledDate: c.scheduledDate?.toISOString() ?? null,
        approvalDeadline: c.approvalDeadline?.toISOString() ?? null,
        urgencyLevel: "warning",
        reason: "Kunde hat Aenderungen angefordert — muss bearbeitet werden",
      });
      continue;
    }

    // 4. Pending for > 24h
    if (c.approvalStatus === "pending_client" && c.approvalRequestedAt) {
      const hoursSinceRequest = (now.getTime() - new Date(c.approvalRequestedAt).getTime()) / (1000 * 60 * 60);
      if (hoursSinceRequest > 24) {
        alerts.push({
          creativeId: c.id,
          headline,
          imageUrl: c.imageUrl,
          scheduledDate: c.scheduledDate?.toISOString() ?? null,
          approvalDeadline: c.approvalDeadline?.toISOString() ?? null,
          urgencyLevel: "warning",
          reason: `Warte seit ${Math.floor(hoursSinceRequest)}h auf Kundenfreigabe`,
        });
      }
    }
  }

  // Sort: critical first
  const priorityOrder = { critical: 0, warning: 1, info: 2 };
  alerts.sort((a, b) => priorityOrder[a.urgencyLevel] - priorityOrder[b.urgencyLevel]);

  return {
    clientId,
    alerts,
    overdueCount: alerts.filter((a) => a.reason.includes("abgelaufen")).length,
    atRiskCount: alerts.filter((a) => a.urgencyLevel === "critical").length,
    changesRequestedCount: creatives.filter((c) => c.approvalStatus === "changes_requested").length,
  };
}

/**
 * Check urgency for all clients. Called by brain cycle cron.
 */
export async function checkAllApprovalUrgency(): Promise<UrgencyResult[]> {
  // Find clients with pending approvals
  const clientIds = await prisma.generatedCreative.findMany({
    where: {
      approvalStatus: { in: ["pending_client", "changes_requested"] },
    },
    select: { clientId: true, batch: { select: { clientId: true } } },
  });

  const uniqueIds = new Set<string>();
  for (const c of clientIds) {
    if (c.clientId) uniqueIds.add(c.clientId);
    if (c.batch?.clientId) uniqueIds.add(c.batch.clientId);
  }

  const results: UrgencyResult[] = [];
  for (const id of uniqueIds) {
    results.push(await checkApprovalUrgency(id));
  }

  return results;
}
