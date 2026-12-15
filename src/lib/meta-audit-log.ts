/**
 * META AUDIT LOG — Tracks all Meta-related actions
 *
 * Every interaction with the Meta Marketing API is logged here.
 * This provides full traceability for:
 * - Meta App Review
 * - Internal compliance audits
 * - Customer support / debugging
 * - Rollback decisions
 */

import { prisma } from "@/lib/prisma";
import type { MetaActionContext } from "@/lib/meta-safety";

export interface MetaAuditEntry {
  action: string;
  source: string;
  clientId: string;
  agencyId?: string;
  userId?: string;
  targetId?: string;
  details?: Record<string, unknown>;
  success: boolean;
  errorMessage?: string;
  metaResponseId?: string;
  blocked?: boolean;
  blockReason?: string;
}

/**
 * Log a Meta API action to the audit trail.
 * This is fire-and-forget — errors in logging should never block the main flow.
 */
export async function logMetaAction(entry: MetaAuditEntry): Promise<void> {
  try {
    await prisma.metaAuditLog.create({
      data: {
        action: entry.action,
        source: entry.source,
        clientId: entry.clientId,
        agencyId: entry.agencyId || null,
        userId: entry.userId || null,
        targetId: entry.targetId || null,
        details: entry.details ? JSON.stringify(entry.details) : null,
        success: entry.success,
        errorMessage: entry.errorMessage || null,
        metaResponseId: entry.metaResponseId || null,
        blocked: entry.blocked || false,
        blockReason: entry.blockReason || null,
      },
    });
  } catch (err) {
    // Never let audit logging break the main flow
    // Use structured logging in production instead of console
    if (process.env.NODE_ENV === "development") {
      console.error("[MetaAuditLog] Failed to write audit entry:", err);
    }
  }
}

/**
 * Log a blocked action attempt.
 */
export async function logBlockedAction(
  context: MetaActionContext,
  reason: string
): Promise<void> {
  await logMetaAction({
    action: context.action,
    source: context.source,
    clientId: context.clientId,
    agencyId: context.agencyId,
    userId: context.userId,
    targetId: context.targetId,
    details: context.details,
    success: false,
    blocked: true,
    blockReason: reason,
  });
}
