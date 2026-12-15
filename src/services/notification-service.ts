import { prisma } from "@/lib/prisma";
import { brandLink } from "@/lib/brand-link";

// Types
interface CreateNotificationParams {
  agencyId: string;
  userId?: string;
  clientId?: string;
  type: string;
  category?: "info" | "success" | "warning" | "error";
  title: string;
  message: string;
  metadata?: Record<string, unknown>;
  link?: string;
}

// Create a single notification
export async function createNotification(params: CreateNotificationParams) {
  return prisma.notification.create({
    data: {
      agencyId: params.agencyId,
      userId: params.userId ?? null,
      clientId: params.clientId ?? null,
      type: params.type,
      category: params.category ?? "info",
      title: params.title,
      message: params.message,
      metadata: params.metadata ? JSON.stringify(params.metadata) : null,
      link: params.link ?? null,
    },
  });
}

// Create notifications for all users in an agency
export async function notifyAgency(
  agencyId: string,
  params: Omit<CreateNotificationParams, "agencyId">
) {
  // Create a single agency-wide notification (userId = null means all users see it)
  return createNotification({ ...params, agencyId });
}

// Get notifications for a user (with their agency-wide ones)
export async function getNotifications(
  agencyId: string,
  userId: string,
  options?: { limit?: number; unreadOnly?: boolean; types?: string[] }
) {
  const limit = options?.limit ?? 20;
  const unreadOnly = options?.unreadOnly ?? false;
  const types = options?.types;

  return prisma.notification.findMany({
    where: {
      agencyId,
      ...(unreadOnly ? { isRead: false } : {}),
      ...(types && types.length > 0 ? { type: { in: types } } : {}),
      OR: [
        { userId: null }, // Agency-wide notifications
        { userId },       // User-specific notifications
      ],
    },
    orderBy: { createdAt: "desc" },
    take: limit,
  });
}

// Mark single notification as read
export async function markAsRead(notificationId: string) {
  return prisma.notification.update({
    where: { id: notificationId },
    data: { isRead: true },
  });
}

// Mark all notifications as read for a user
export async function markAllAsRead(agencyId: string, userId?: string) {
  return prisma.notification.updateMany({
    where: {
      agencyId,
      isRead: false,
      ...(userId
        ? {
            OR: [{ userId: null }, { userId }],
          }
        : {}),
    },
    data: { isRead: true },
  });
}

// Get unread count
export async function getUnreadCount(
  agencyId: string,
  userId?: string
): Promise<number> {
  return prisma.notification.count({
    where: {
      agencyId,
      isRead: false,
      ...(userId
        ? {
            OR: [{ userId: null }, { userId }],
          }
        : {}),
    },
  });
}

// --- EVENT-SPECIFIC NOTIFICATION CREATORS ---

// Performance alert: metric changed significantly
export async function notifyPerformanceAlert(params: {
  agencyId: string;
  clientId: string;
  clientName: string;
  metric: string;
  currentValue: number;
  previousValue: number;
  changePercent: number;
  period: string;
}) {
  const isPositive = params.changePercent > 0;
  const sign = isPositive ? "+" : "";
  const category = isPositive ? "success" : "warning";
  const title = `${params.metric} ${sign}${params.changePercent.toFixed(1)}%`;
  const direction = isPositive ? "gestiegen" : "gefallen";

  const message = `${params.clientName}: ${params.metric} ist ${direction} von ${params.previousValue.toFixed(2)} auf ${params.currentValue.toFixed(2)} (${sign}${params.changePercent.toFixed(1)}% ${params.period}).`;

  return createNotification({
    agencyId: params.agencyId,
    clientId: params.clientId,
    type: "PERFORMANCE_ALERT",
    category,
    title,
    message,
    metadata: {
      clientName: params.clientName,
      metric: params.metric,
      currentValue: params.currentValue,
      previousValue: params.previousValue,
      changePercent: params.changePercent,
      period: params.period,
    },
    link: brandLink(params.clientId, "/tagesreport"),
  });
}

// Brain action completed
export async function notifyBrainAction(params: {
  agencyId: string;
  clientId: string;
  clientName: string;
  actionType: string;
  reasoning: string;
  status: string;
}) {
  const statusLabel = params.status === "EXECUTED" ? "ausgeführt" : "wartet auf Freigabe";
  const category = params.status === "EXECUTED" ? "info" : "warning";

  return createNotification({
    agencyId: params.agencyId,
    clientId: params.clientId,
    type: "BRAIN_ACTION",
    category,
    title: `Brain-Aktion: ${params.actionType}`,
    message: `${params.clientName}: ${params.reasoning} (Status: ${statusLabel})`,
    metadata: {
      clientName: params.clientName,
      actionType: params.actionType,
      reasoning: params.reasoning,
      status: params.status,
    },
    link: brandLink(params.clientId, "/tagesreport"),
  });
}

// Approval needed — a new PENDING BrainAction is waiting for human review
export async function notifyApprovalNeeded(params: {
  agencyId: string;
  clientId: string;
  clientName: string;
  actionType: string;
  reasoning: string;
  priority: "HIGH" | "MEDIUM" | "LOW";
  riskLevel: string;
}) {
  const actionTypeLabels: Record<string, string> = {
    PAUSE_AD: "Ad pausieren",
    ACTIVATE_AD: "Ad aktivieren",
    SCALE_BUDGET_UP: "Budget erhöhen",
    SCALE_BUDGET_DOWN: "Budget senken",
    DUPLICATE_ADSET: "AdSet duplizieren",
    DEPLOY_CAMPAIGN: "Kampagne deployen",
    DEPLOY_CREATIVE: "Creative deployen",
  };
  const actionLabel = actionTypeLabels[params.actionType] || params.actionType;

  // HIGH priority / HIGH risk → warning; else info
  const isUrgent = params.priority === "HIGH" || params.riskLevel === "HIGH";
  const category: "warning" | "info" = isUrgent ? "warning" : "info";
  const prefix = isUrgent ? "Freigabe erforderlich" : "Freigabe empfohlen";

  return createNotification({
    agencyId: params.agencyId,
    clientId: params.clientId,
    type: "APPROVAL_NEEDED",
    category,
    title: `${prefix}: ${actionLabel}`,
    message: `${params.clientName}: ${params.reasoning}`,
    metadata: {
      clientName: params.clientName,
      actionType: params.actionType,
      reasoning: params.reasoning,
      priority: params.priority,
      riskLevel: params.riskLevel,
    },
    link: brandLink(params.clientId, "/tagesreport"),
  });
}

// Action execution result — called after a BrainAction has been EXECUTED or FAILED
export async function notifyActionResult(params: {
  agencyId: string;
  clientId: string;
  clientName: string;
  actionType: string;
  success: boolean;
  errorMessage?: string;
  targetName?: string;
}) {
  const actionTypeLabels: Record<string, string> = {
    PAUSE_AD: "Ad pausiert",
    ACTIVATE_AD: "Ad aktiviert",
    SCALE_BUDGET_UP: "Budget erhöht",
    SCALE_BUDGET_DOWN: "Budget gesenkt",
    DUPLICATE_ADSET: "AdSet dupliziert",
    DEPLOY_CAMPAIGN: "Kampagne deployed",
    DEPLOY_CREATIVE: "Creative deployed",
  };
  const actionLabel = actionTypeLabels[params.actionType] || params.actionType;
  const category: "success" | "error" = params.success ? "success" : "error";
  const title = params.success
    ? `${actionLabel}`
    : `Fehlgeschlagen: ${actionLabel}`;
  const targetPart = params.targetName ? ` — ${params.targetName}` : "";
  const message = params.success
    ? `${params.clientName}${targetPart}: Aktion wurde erfolgreich auf Meta ausgeführt.`
    : `${params.clientName}${targetPart}: ${params.errorMessage || "Unbekannter Fehler"}`;

  return createNotification({
    agencyId: params.agencyId,
    clientId: params.clientId,
    type: "BRAIN_ACTION",
    category,
    title,
    message,
    metadata: {
      clientName: params.clientName,
      actionType: params.actionType,
      success: params.success,
      errorMessage: params.errorMessage,
      targetName: params.targetName,
    },
    link: brandLink(params.clientId, "/tagesreport"),
  });
}

// Creative update
export async function notifyCreativeUpdate(params: {
  agencyId: string;
  clientId: string;
  clientName: string;
  event: string;
  count?: number;
}) {
  const eventLabels: Record<string, string> = {
    generated: "generiert",
    approved: "freigegeben",
    changes_requested: "Änderungen angefordert",
  };
  const eventLabel = eventLabels[params.event] || params.event;
  const countText = params.count ? `${params.count} ` : "";

  const categoryMap: Record<string, "info" | "success" | "warning"> = {
    generated: "info",
    approved: "success",
    changes_requested: "warning",
  };

  return createNotification({
    agencyId: params.agencyId,
    clientId: params.clientId,
    type: "CREATIVE_UPDATE",
    category: categoryMap[params.event] ?? "info",
    title: `Creatives ${eventLabel}`,
    message: `${params.clientName}: ${countText}Creatives wurden ${eventLabel}.`,
    metadata: {
      clientName: params.clientName,
      event: params.event,
      count: params.count,
    },
    link: brandLink(params.clientId, "/kampagnen-board"),
  });
}

// Weekly report available
export async function notifyWeeklyReport(params: {
  agencyId: string;
  clientId: string;
  clientName: string;
  highlights: string;
}) {
  return createNotification({
    agencyId: params.agencyId,
    clientId: params.clientId,
    type: "WEEKLY_REPORT",
    category: "info",
    title: `Wochenbericht: ${params.clientName}`,
    message: params.highlights,
    metadata: {
      clientName: params.clientName,
    },
    link: brandLink(params.clientId, "/tagesreport"),
  });
}

// Fatigue alert
export async function notifyFatigueAlert(params: {
  agencyId: string;
  clientId: string;
  clientName: string;
  adCount: number;
  avgFrequency: number;
}) {
  return createNotification({
    agencyId: params.agencyId,
    clientId: params.clientId,
    type: "FATIGUE_ALERT",
    category: "warning",
    title: `Ad Fatigue erkannt`,
    message: `${params.clientName}: ${params.adCount} Ads mit einer durchschnittlichen Frequenz von ${params.avgFrequency.toFixed(1)}. Neue Creatives empfohlen.`,
    metadata: {
      clientName: params.clientName,
      adCount: params.adCount,
      avgFrequency: params.avgFrequency,
    },
    link: brandLink(params.clientId, "/kampagnen-board"),
  });
}

// Creative date changed
export async function notifyDateChange(params: {
  agencyId: string;
  clientId: string;
  clientName: string;
  creativeHeadline: string;
  oldDate: string;
  newDate: string;
}): Promise<void> {
  await createNotification({
    agencyId: params.agencyId,
    clientId: params.clientId,
    type: "CREATIVE_DATE_CHANGED",
    category: "info",
    title: "Termin verschoben",
    message: `${params.clientName}: "${params.creativeHeadline}" wurde von ${params.oldDate} auf ${params.newDate} verschoben.`,
    metadata: {
      clientName: params.clientName,
      creativeHeadline: params.creativeHeadline,
      oldDate: params.oldDate,
      newDate: params.newDate,
    },
    link: brandLink(params.clientId, "/tagesreport"),
  });
}

// Deployment completed (auto-deploy pipeline)
export async function notifyDeploymentComplete(params: {
  agencyId: string;
  clientId: string;
  clientName: string;
  executed: number;
  failed: number;
  skipped: number;
  errors?: string[];
}) {
  const total = params.executed + params.failed + params.skipped;
  const allSuccess = params.failed === 0 && params.executed > 0;
  const allFailed = params.executed === 0 && params.failed > 0;

  const category = allSuccess ? "success" : allFailed ? "error" : params.failed > 0 ? "warning" : "info";
  const title = allSuccess
    ? `${params.executed} Kampagne${params.executed > 1 ? "n" : ""} deployed`
    : allFailed
      ? `Deployment fehlgeschlagen`
      : `Deployment: ${params.executed} erfolgreich, ${params.failed} fehlgeschlagen`;

  const parts: string[] = [];
  if (params.executed > 0) parts.push(`${params.executed} Creative${params.executed > 1 ? "s" : ""} erfolgreich auf Meta deployed`);
  if (params.failed > 0) parts.push(`${params.failed} fehlgeschlagen`);
  if (params.skipped > 0) parts.push(`${params.skipped} übersprungen`);

  const message = `${params.clientName}: ${parts.join(", ")}.`;

  return createNotification({
    agencyId: params.agencyId,
    clientId: params.clientId,
    type: "DEPLOYMENT_COMPLETE",
    category,
    title,
    message,
    metadata: {
      clientName: params.clientName,
      executed: params.executed,
      failed: params.failed,
      skipped: params.skipped,
      total,
      errors: params.errors?.slice(0, 5),
    },
    link: brandLink(params.clientId, "/kampagnen-board"),
  });
}

// Campaign status change
export async function notifyCampaignUpdate(params: {
  agencyId: string;
  clientId: string;
  clientName: string;
  campaignName: string;
  newStatus: string;
}) {
  const statusLabels: Record<string, string> = {
    ACTIVE: "aktiviert",
    PAUSED: "pausiert",
    DELETED: "gelöscht",
    ARCHIVED: "archiviert",
  };
  const statusLabel = statusLabels[params.newStatus] || params.newStatus;

  return createNotification({
    agencyId: params.agencyId,
    clientId: params.clientId,
    type: "CAMPAIGN_UPDATE",
    category: "info",
    title: `Kampagne ${statusLabel}`,
    message: `${params.clientName}: Kampagne "${params.campaignName}" wurde ${statusLabel}.`,
    metadata: {
      clientName: params.clientName,
      campaignName: params.campaignName,
      newStatus: params.newStatus,
    },
    link: brandLink(params.clientId, "/kampagnen-board"),
  });
}
