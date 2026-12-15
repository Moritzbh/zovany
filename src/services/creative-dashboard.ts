/**
 * Creative Dashboard Service
 *
 * Rule-based operational intelligence for the Creative tab.
 * No Gemini calls — all insights are derived from real data.
 * Zero AI cost, instant response.
 */

import { prisma } from "@/lib/prisma";
import { getOperationalStatus, type OperationalStatus } from "@/services/intelligence-layer";

// ── Types ──

export interface DashboardStats {
  total: number;
  manual: number;
  aiGenerated: number;
  metaExternal: number;
  pendingApprovals: number;
  overdueApprovals: number;
  uploadRisks: number;
  liveCreatives: number;
  suggestedIterations: number;
  missingFormats: string[];
  images: number;
  videos: number;
}

export interface KpiCard {
  label: string;
  value: number;
  subLabel: string;
  severity: "green" | "yellow" | "red" | "neutral";
  filterAction?: string; // e.g. "filter:approvalStatus:pending_client"
}

export interface NextAction {
  priority: "critical" | "high" | "medium" | "low";
  title: string;
  description: string;
  actionLabel: string;
  actionType: string; // e.g. "scroll:approval-queue", "navigate:calendar", "filter:changes_requested"
}

export interface ApprovalQueueItem {
  id: string;
  headline: string;
  format: string;
  imageUrl: string | null;
  thumbnailUrl: string | null;
  mediaType: string | null;
  approvalStatus: string;
  daysSinceRequest: number;
  scheduledDate: string | null;
  hoursUntilScheduled: number | null;
  commentCount: number;
  isUrgent: boolean;
}

export interface PlanningDay {
  date: string; // YYYY-MM-DD
  dayName: string;
  creativeCount: number;
  approvedCount: number;
  pendingCount: number;
  isGap: boolean;
  isToday: boolean;
  isWeekend: boolean;
}

export interface AlertBar {
  type: "critical" | "warning" | "info";
  message: string;
  actionLabel?: string;
  actionType?: string;
}

export interface DashboardData {
  stats: DashboardStats;
  kpiCards: KpiCard[];
  strategistSummary: string;
  nextActions: NextAction[];
  approvalQueue: ApprovalQueueItem[];
  planningPreview: PlanningDay[];
  alerts: AlertBar[];
  operational: OperationalStatus;
}

// ── Main Function ──

export async function getDashboardData(clientId: string): Promise<DashboardData> {
  // Parallel data loading
  const [allCreatives, operational] = await Promise.all([
    prisma.generatedCreative.findMany({
      where: {
        OR: [
          { clientId },
          { batch: { clientId } },
        ],
        status: { not: "GENERATING" },
      },
      select: {
        id: true, headline: true, format: true, platform: true,
        mediaType: true, source: true, imageUrl: true, videoUrl: true, thumbnailUrl: true, status: true,
        scheduledDate: true, approvalStatus: true, uploadStatus: true,
        lifecycleStatus: true, approvalRequestedAt: true, approvalDeadline: true,
        funnelStage: true,
        _count: { select: { comments: true } },
      },
    }),
    getOperationalStatus(clientId),
  ]);

  const now = new Date();

  // ── Stats ──
  const stats = buildStats(allCreatives, now);

  // ── KPI Cards ──
  const kpiCards = buildKpiCards(stats);

  // ── Strategist Summary ──
  const strategistSummary = buildStrategistSummary(stats, operational);

  // ── Next Actions ──
  const nextActions = buildNextActions(stats, operational, allCreatives);

  // ── Approval Queue ──
  const approvalQueue = buildApprovalQueue(allCreatives, now);

  // ── Planning Preview ──
  const planningPreview = buildPlanningPreview(allCreatives, now);

  // ── Alerts ──
  const alerts = buildAlerts(stats, operational);

  return {
    stats,
    kpiCards,
    strategistSummary,
    nextActions,
    approvalQueue,
    planningPreview,
    alerts,
    operational,
  };
}

// ── Stats Builder ──

interface CreativeRow {
  id: string;
  headline: string | null;
  format: string;
  platform: string;
  mediaType: string | null;
  source: string;
  imageUrl: string | null;
  videoUrl: string | null;
  thumbnailUrl: string | null;
  status: string;
  scheduledDate: Date | null;
  approvalStatus: string;
  uploadStatus: string;
  lifecycleStatus: string;
  approvalRequestedAt: Date | null;
  approvalDeadline: Date | null;
  funnelStage: string | null;
  _count: { comments: number };
}

function buildStats(creatives: CreativeRow[], now: Date): DashboardStats {
  const pending = creatives.filter((c) => c.approvalStatus === "pending_client");
  const overdue = pending.filter((c) => {
    if (!c.approvalDeadline) return false;
    return new Date(c.approvalDeadline) < now;
  });

  const in24h = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const atRisk = creatives.filter(
    (c) => c.scheduledDate && new Date(c.scheduledDate) <= in24h && c.approvalStatus !== "approved" && new Date(c.scheduledDate) > now
  );

  const live = creatives.filter((c) => c.uploadStatus === "published" || c.lifecycleStatus === "live");
  const iterations = creatives.filter((c) => c.approvalStatus === "changes_requested");

  // Missing formats detection
  const existingFormats = new Set(creatives.map((c) => c.format.toLowerCase()));
  const expectedFormats = ["feed", "story", "reel", "carousel"];
  const missingFormats = expectedFormats.filter((f) => !existingFormats.has(f) && !existingFormats.has(`${f} ad`) && !existingFormats.has(`single image ad`));

  // Check video
  const hasVideo = creatives.some((c) => c.mediaType === "video" || c.format.toLowerCase().includes("video") || c.format.toLowerCase().includes("reel"));
  if (!hasVideo) missingFormats.push("video");

  return {
    total: creatives.length,
    manual: creatives.filter((c) => c.source === "manual").length,
    aiGenerated: creatives.filter((c) => c.source === "ai_generated").length,
    metaExternal: creatives.filter((c) => c.source === "meta_external").length,
    pendingApprovals: pending.length,
    overdueApprovals: overdue.length,
    uploadRisks: atRisk.length,
    liveCreatives: live.length,
    suggestedIterations: iterations.length,
    missingFormats,
    images: creatives.filter((c) => c.mediaType === "image" || (!c.mediaType && c.imageUrl)).length,
    videos: creatives.filter((c) => c.mediaType === "video").length,
  };
}

// ── KPI Cards ──

function buildKpiCards(stats: DashboardStats): KpiCard[] {
  return [
    {
      label: "Creatives",
      value: stats.total,
      subLabel: stats.total === 0 ? "noch keine" : `${stats.images} Bilder, ${stats.videos} Videos`,
      severity: stats.total === 0 ? "red" : stats.total < 5 ? "yellow" : "green",
    },
    {
      label: "Freigaben offen",
      value: stats.pendingApprovals,
      subLabel: stats.overdueApprovals > 0
        ? `${stats.overdueApprovals} überfällig`
        : stats.pendingApprovals === 0 ? "keine offen" : "warten auf Kunde",
      severity: stats.overdueApprovals > 0 ? "red" : stats.pendingApprovals > 0 ? "yellow" : "green",
      filterAction: "filter:approvalStatus:pending_client",
    },
    {
      label: "Upload Risiken",
      value: stats.uploadRisks,
      subLabel: stats.uploadRisks > 0 ? "Upload < 24h ohne Freigabe" : "alles bereit",
      severity: stats.uploadRisks > 0 ? "red" : "green",
    },
    {
      label: "Live",
      value: stats.liveCreatives,
      subLabel: stats.liveCreatives === 0 ? "noch nichts live" : "auf Meta",
      severity: stats.liveCreatives === 0 ? "neutral" : "green",
    },
    {
      label: "Iterationen",
      value: stats.suggestedIterations,
      subLabel: stats.suggestedIterations > 0 ? "Kunde fordert Änderungen" : "keine angefordert",
      severity: stats.suggestedIterations > 0 ? "yellow" : "green",
      filterAction: "filter:approvalStatus:changes_requested",
    },
    {
      label: "Fehlende Formate",
      value: stats.missingFormats.length,
      subLabel: stats.missingFormats.length > 0 ? stats.missingFormats.slice(0, 3).join(", ") : "alles abgedeckt",
      severity: stats.missingFormats.length > 2 ? "red" : stats.missingFormats.length > 0 ? "yellow" : "green",
    },
  ];
}

// ── Strategist Summary ──

function buildStrategistSummary(stats: DashboardStats, ops: OperationalStatus): string {
  const parts: string[] = [];

  // Creative count context
  if (stats.total === 0) {
    parts.push("Noch keine Creatives vorhanden. Lade Bilder oder Videos hoch oder nutze das Beta Studio.");
  } else {
    parts.push(`${stats.total} Creatives (${stats.images} Bilder, ${stats.videos} Videos).`);
  }

  // Approval bottleneck
  if (stats.overdueApprovals > 0) {
    parts.push(`${stats.overdueApprovals} Freigaben sind überfällig — Kunde muss kontaktiert werden.`);
  } else if (stats.pendingApprovals > 0) {
    parts.push(`${stats.pendingApprovals} Creatives warten auf Kundenfreigabe.`);
  }

  // Upload risk
  if (stats.uploadRisks > 0) {
    parts.push(`${stats.uploadRisks} Upload${stats.uploadRisks > 1 ? "s" : ""} in < 24h ohne Freigabe — kritisch.`);
  }

  // Iteration requests
  if (stats.suggestedIterations > 0) {
    parts.push(`Kunde hat bei ${stats.suggestedIterations} Creatives Änderungen angefordert.`);
  }

  // Calendar gaps
  if (ops.calendarGaps.length > 5) {
    parts.push(`Kalender hat ${ops.calendarGaps.length} Lücken in den nächsten 2 Wochen.`);
  } else if (ops.calendarGaps.length > 0) {
    parts.push(`${ops.calendarGaps.length} Tage ohne geplanten Content.`);
  }

  // Missing formats
  if (stats.missingFormats.length > 0) {
    parts.push(`Fehlende Formate: ${stats.missingFormats.join(", ")}.`);
  }

  return parts.join(" ");
}

// ── Next Actions ──

function buildNextActions(stats: DashboardStats, ops: OperationalStatus, _creatives: CreativeRow[]): NextAction[] {
  const actions: NextAction[] = [];

  // Critical: upload risk
  if (ops.atRisk.length > 0) {
    actions.push({
      priority: "critical",
      title: `${ops.atRisk.length} Creative${ops.atRisk.length > 1 ? "s" : ""} brauchen Freigabe vor Upload`,
      description: ops.atRisk.map((r) => `"${r.headline}" in ${r.hoursUntilScheduled}h`).join(", "),
      actionLabel: "Zur Freigabe",
      actionType: "scroll:approval-queue",
    });
  }

  // High: overdue approvals
  if (stats.overdueApprovals > 0) {
    actions.push({
      priority: "high",
      title: `${stats.overdueApprovals} Freigaben überfällig`,
      description: "Kunde hat Deadline überschritten. Kontaktieren oder Deadline anpassen.",
      actionLabel: "Freigaben prüfen",
      actionType: "scroll:approval-queue",
    });
  }

  // High: changes requested
  if (stats.suggestedIterations > 0) {
    actions.push({
      priority: "high",
      title: `${stats.suggestedIterations} Creatives überarbeiten`,
      description: "Kunde hat Änderungen angefordert.",
      actionLabel: "Kommentare ansehen",
      actionType: "filter:approvalStatus:changes_requested",
    });
  }

  // Medium: pending approvals
  if (stats.pendingApprovals > 0 && stats.overdueApprovals === 0) {
    actions.push({
      priority: "medium",
      title: `${stats.pendingApprovals} Creatives warten auf Freigabe`,
      description: "An Kunden zur Freigabe senden oder nachfragen.",
      actionLabel: "Status prüfen",
      actionType: "scroll:approval-queue",
    });
  }

  // Medium: missing formats
  if (stats.missingFormats.length > 0) {
    actions.push({
      priority: "medium",
      title: `${stats.missingFormats.length} Format${stats.missingFormats.length > 1 ? "e" : ""} fehlen`,
      description: `Fehlend: ${stats.missingFormats.join(", ")}. Erstelle Variationen.`,
      actionLabel: "Creative erstellen",
      actionType: "navigate:upload",
    });
  }

  // Medium: calendar gaps
  if (ops.calendarGaps.length > 3) {
    actions.push({
      priority: "medium",
      title: `${ops.calendarGaps.length} Tage ohne Content`,
      description: "Kalender füllen fuer durchgehende Präsenz.",
      actionLabel: "Kalender öffnen",
      actionType: "navigate:calendar",
    });
  }

  // Low: ready for upload
  if (ops.readyForUpload.length > 0) {
    actions.push({
      priority: "low",
      title: `${ops.readyForUpload.length} Creatives bereit zum Upload`,
      description: "Freigegeben und geplant — können publiziert werden.",
      actionLabel: "Upload starten",
      actionType: "navigate:calendar",
    });
  }

  // Low: no creatives at all
  if (stats.total === 0) {
    actions.push({
      priority: "medium",
      title: "Noch keine Creatives vorhanden",
      description: "Lade dein erstes Creative hoch oder nutze das Beta Studio.",
      actionLabel: "Creative hochladen",
      actionType: "navigate:upload",
    });
  }

  return actions.slice(0, 5);
}

// ── Approval Queue ──

function buildApprovalQueue(creatives: CreativeRow[], now: Date): ApprovalQueueItem[] {
  const relevant = creatives.filter((c) =>
    c.approvalStatus === "pending_client" ||
    c.approvalStatus === "changes_requested" ||
    (c.approvalStatus === "approved" && c.scheduledDate && new Date(c.scheduledDate).getTime() - now.getTime() < 48 * 60 * 60 * 1000)
  );

  return relevant
    .map((c) => {
      const daysSinceRequest = c.approvalRequestedAt
        ? Math.floor((now.getTime() - new Date(c.approvalRequestedAt).getTime()) / (1000 * 60 * 60 * 24))
        : 0;

      const hoursUntilScheduled = c.scheduledDate
        ? Math.round((new Date(c.scheduledDate).getTime() - now.getTime()) / (1000 * 60 * 60))
        : null;

      const isUrgent = (hoursUntilScheduled !== null && hoursUntilScheduled < 24 && c.approvalStatus !== "approved")
        || (c.approvalDeadline !== null && new Date(c.approvalDeadline) < now);

      return {
        id: c.id,
        headline: c.headline || c.format,
        format: c.format,
        imageUrl: c.imageUrl,
        thumbnailUrl: c.thumbnailUrl,
        mediaType: c.mediaType,
        approvalStatus: c.approvalStatus,
        daysSinceRequest,
        scheduledDate: c.scheduledDate?.toISOString() || null,
        hoursUntilScheduled,
        commentCount: c._count.comments,
        isUrgent,
      };
    })
    .sort((a, b) => {
      // Urgent first, then by days waiting
      if (a.isUrgent && !b.isUrgent) return -1;
      if (!a.isUrgent && b.isUrgent) return 1;
      if (a.approvalStatus === "changes_requested" && b.approvalStatus !== "changes_requested") return -1;
      return b.daysSinceRequest - a.daysSinceRequest;
    });
}

// ── Planning Preview ──

function buildPlanningPreview(creatives: CreativeRow[], now: Date): PlanningDay[] {
  const days: PlanningDay[] = [];
  const dayNames = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];

  for (let i = 0; i < 7; i++) {
    const date = new Date(now);
    date.setDate(now.getDate() + i);
    const dateStr = date.toISOString().split("T")[0];
    const isWeekend = date.getDay() === 0 || date.getDay() === 6;

    const dayCreatives = creatives.filter((c) => {
      if (!c.scheduledDate) return false;
      return new Date(c.scheduledDate).toISOString().split("T")[0] === dateStr;
    });

    const approvedCount = dayCreatives.filter((c) => c.approvalStatus === "approved").length;
    const pendingCount = dayCreatives.filter((c) => c.approvalStatus !== "approved").length;

    days.push({
      date: dateStr,
      dayName: dayNames[date.getDay()],
      creativeCount: dayCreatives.length,
      approvedCount,
      pendingCount,
      isGap: dayCreatives.length === 0 && !isWeekend,
      isToday: i === 0,
      isWeekend,
    });
  }

  return days;
}

// ── Alert Bars ──

function buildAlerts(stats: DashboardStats, ops: OperationalStatus): AlertBar[] {
  const alerts: AlertBar[] = [];

  if (stats.uploadRisks > 0) {
    alerts.push({
      type: "critical",
      message: `${stats.uploadRisks} Upload${stats.uploadRisks > 1 ? "s" : ""} in weniger als 24 Stunden ohne Freigabe`,
      actionLabel: "Freigaben prüfen",
      actionType: "scroll:approval-queue",
    });
  }

  if (stats.overdueApprovals > 0) {
    alerts.push({
      type: "warning",
      message: `${stats.overdueApprovals} Kundenfreigabe${stats.overdueApprovals > 1 ? "n" : ""} überfällig`,
      actionLabel: "Anzeigen",
      actionType: "scroll:approval-queue",
    });
  }

  if (stats.suggestedIterations > 2) {
    alerts.push({
      type: "warning",
      message: `${stats.suggestedIterations} Creatives brauchen Überarbeitung`,
      actionLabel: "Kommentare ansehen",
      actionType: "filter:approvalStatus:changes_requested",
    });
  }

  if (ops.calendarGaps.length > 7) {
    alerts.push({
      type: "info",
      message: `Kalender ist zu ${Math.round((ops.calendarGaps.length / 10) * 100)}% leer in den nächsten 2 Wochen`,
      actionLabel: "Kalender füllen",
      actionType: "navigate:calendar",
    });
  }

  return alerts;
}
