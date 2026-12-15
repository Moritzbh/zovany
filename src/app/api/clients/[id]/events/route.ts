import { NextResponse } from "next/server";
import { brandZugriff } from "@/lib/brand-zugriff";
import { prisma } from "@/lib/prisma";

interface SystemEvent {
  id: string;
  type:
    | "BRAIN_CYCLE"
    | "BRAIN_ACTION"
    | "CAMPAIGN_CREATED"
    | "AD_PUBLISHED"
    | "BID_CHANGED"
    | "BUDGET_ADJUSTED"
    | "AUDIENCE_CREATED"
    | "CREATIVE_APPROVED"
    | "CREATIVE_REJECTED"
    | "META_SYNC"
    | "APPROVAL_AUTO"
    | "APPROVAL_PENDING"
    | "APPROVAL_MANUAL"
    | "EXECUTION_SUCCESS"
    | "EXECUTION_FAILED"
    | "ERROR";
  category:
    | "brain"
    | "meta"
    | "approval"
    | "campaign"
    | "creative"
    | "error";
  title: string;
  description: string;
  severity: "info" | "success" | "warning" | "error";
  timestamp: string;
  metadata?: Record<string, unknown>;
}

const ACTION_TYPE_LABELS: Record<string, string> = {
  PAUSE_AD: "Ad pausieren",
  ENABLE_AD: "Ad aktivieren",
  ADJUST_BUDGET: "Budget anpassen",
  ADJUST_BID: "Gebot anpassen",
  CREATE_CAMPAIGN: "Kampagne erstellen",
  CREATE_AUDIENCE: "Zielgruppe erstellen",
  DUPLICATE_AD: "Ad duplizieren",
  SCALE_BUDGET: "Budget skalieren",
};

function getActionTypeLabel(actionType: string): string {
  return ACTION_TYPE_LABELS[actionType] || actionType;
}

function truncate(text: string | null | undefined, maxLength = 120): string {
  if (!text) return "";
  return text.length > maxLength ? text.slice(0, maxLength) + "…" : text;
}

type EventFilter = "all" | "brain" | "meta" | "approval" | "error" | "campaign";

const FILTER_TYPES: Record<EventFilter, SystemEvent["type"][] | null> = {
  all: null,
  brain: ["BRAIN_CYCLE", "BRAIN_ACTION"],
  meta: ["META_SYNC", "CAMPAIGN_CREATED", "AD_PUBLISHED"],
  approval: [
    "APPROVAL_AUTO",
    "APPROVAL_PENDING",
    "APPROVAL_MANUAL",
    "EXECUTION_SUCCESS",
    "EXECUTION_FAILED",
  ],
  error: [], // handled via severity check
  campaign: ["CAMPAIGN_CREATED", "BUDGET_ADJUSTED", "BID_CHANGED"],
};

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: clientId } = await params;

  // Zugriff auf die Brand (eigene Agentur oder Brand-Freigabe, lib/brand-zugriff)
  const z = await brandZugriff(clientId, { methode: "GET" });
  if (z.error) return z.error;

  const url = new URL(req.url);
  const limit = Math.min(
    Math.max(parseInt(url.searchParams.get("limit") || "50", 10) || 50, 1),
    200
  );
  const typeFilter = (url.searchParams.get("type") || "all") as EventFilter;

  if (!Object.keys(FILTER_TYPES).includes(typeFilter)) {
    return NextResponse.json(
      { error: "Ungültiger Filtertyp" },
      { status: 400 }
    );
  }

  // Query all sources in parallel
  const [brainCycles, brainActions, campaigns, creatives, metaAuditLogs] =
    await Promise.all([
      prisma.brainCycleLog.findMany({
        where: { clientId },
        orderBy: { completedAt: "desc" },
        take: 20,
      }),
      prisma.brainAction.findMany({
        where: { clientId },
        orderBy: { createdAt: "desc" },
        take: 50,
      }),
      prisma.campaign.findMany({
        where: { clientId },
        orderBy: { createdAt: "desc" },
        take: 20,
      }),
      prisma.generatedCreative.findMany({
        where: {
          clientId,
          OR: [
            { uploadStatus: "published" },
            { approvalStatus: { in: ["APPROVED", "REJECTED"] } },
          ],
        },
        orderBy: { createdAt: "desc" },
        take: 30,
      }),
      prisma.metaAuditLog.findMany({
        where: { clientId },
        orderBy: { createdAt: "desc" },
        take: 30,
      }),
    ]);

  const events: SystemEvent[] = [];

  // Map BrainCycleLog → BRAIN_CYCLE
  for (const cycle of brainCycles) {
    events.push({
      id: `cycle-${cycle.id}`,
      type: "BRAIN_CYCLE",
      category: "brain",
      title: "Brain-Zyklus abgeschlossen",
      description: `Analyse: ${truncate(cycle.stateAnalysis)}`,
      severity: "info",
      timestamp: cycle.completedAt
        ? cycle.completedAt.toISOString()
        : new Date().toISOString(),
      metadata: {
        cycleId: cycle.id,
        status: cycle.status,
        activeAds: cycle.activeAds,
        totalSpend24h: cycle.totalSpend24h,
        avgRoas: cycle.avgRoas,
        fatigueCount: cycle.fatigueCount,
        durationMs: cycle.durationMs,
      },
    });
  }

  // Map BrainAction → multiple event types
  for (const action of brainActions) {
    let type: SystemEvent["type"];
    let category: SystemEvent["category"];
    let title: string;
    let description: string;
    let severity: SystemEvent["severity"];

    const label = getActionTypeLabel(action.actionType);
    const executionResult =
      typeof action.executionResult === "string"
        ? (() => {
            try {
              return JSON.parse(action.executionResult);
            } catch {
              return null;
            }
          })()
        : action.executionResult;

    if (action.status === "EXECUTED" && action.autoApproved) {
      type = "APPROVAL_AUTO";
      category = "approval";
      title = `Auto-Freigabe: ${label}`;
      description = `${action.targetName || action.targetType} – ${truncate(action.reasoning)}`;
      severity = "success";
    } else if (action.status === "PENDING") {
      type = "APPROVAL_PENDING";
      category = "approval";
      title = "Aktion wartet auf Freigabe";
      description = `${label}: ${action.targetName || action.targetType} – ${truncate(action.reasoning)}`;
      severity = "warning";
    } else if (action.status === "EXECUTED" && !action.autoApproved) {
      type = "APPROVAL_MANUAL";
      category = "approval";
      title = "Manuell freigegeben & ausgeführt";
      description = `${label}: ${action.targetName || action.targetType}`;
      severity = "success";
    } else if (action.status === "FAILED") {
      const errorMsg =
        executionResult?.error || executionResult?.message || "Unbekannter Fehler";
      type = "EXECUTION_FAILED";
      category = "error";
      title = `Aktion fehlgeschlagen: ${label}`;
      description = truncate(String(errorMsg));
      severity = "error";
    } else if (action.status === "EXECUTING") {
      type = "BRAIN_ACTION";
      category = "brain";
      title = `Aktion wird ausgeführt: ${label}`;
      description = `${action.targetName || action.targetType}`;
      severity = "info";
    } else if (action.status === "APPROVED") {
      type = "BRAIN_ACTION";
      category = "brain";
      title = `Aktion genehmigt: ${label}`;
      description = `${action.targetName || action.targetType} – wartet auf Ausführung`;
      severity = "info";
    } else if (action.status === "REJECTED") {
      type = "BRAIN_ACTION";
      category = "brain";
      title = `Aktion abgelehnt: ${label}`;
      description = `${action.targetName || action.targetType}`;
      severity = "warning";
    } else {
      type = "BRAIN_ACTION";
      category = "brain";
      title = `Brain-Aktion: ${label}`;
      description = `${action.targetName || action.targetType}`;
      severity = "info";
    }

    events.push({
      id: `action-${action.id}`,
      type,
      category,
      title,
      description,
      severity,
      timestamp: (action.executedAt ?? action.createdAt).toISOString(),
      metadata: {
        actionId: action.id,
        actionType: action.actionType,
        targetType: action.targetType,
        targetId: action.targetId,
        targetName: action.targetName,
        riskLevel: action.riskLevel,
        confidenceScore: action.confidenceScore,
        status: action.status,
        autoApproved: action.autoApproved,
      },
    });
  }

  // Map Campaign → CAMPAIGN_CREATED
  for (const campaign of campaigns) {
    events.push({
      id: `campaign-${campaign.id}`,
      type: "CAMPAIGN_CREATED",
      category: "campaign",
      title: `Kampagne erstellt: ${campaign.name}`,
      description: `${campaign.objective || "Keine Zielsetzung"} – ${campaign.funnelStage || "Kein Funnel-Stage"} – Budget: ${campaign.budget ?? "k.A."}`,
      severity: "info",
      timestamp: campaign.createdAt.toISOString(),
      metadata: {
        campaignId: campaign.id,
        metaCampaignId: campaign.metaCampaignId,
        status: campaign.status,
        objective: campaign.objective,
        budget: campaign.budget,
        funnelStage: campaign.funnelStage,
        bidStrategy: campaign.bidStrategy,
      },
    });
  }

  // Map GeneratedCreative → AD_PUBLISHED / CREATIVE_APPROVED / CREATIVE_REJECTED
  for (const creative of creatives) {
    if (creative.uploadStatus === "published") {
      events.push({
        id: `creative-pub-${creative.id}`,
        type: "AD_PUBLISHED",
        category: "creative",
        title: `Creative veröffentlicht: ${truncate(creative.headline, 60)}`,
        description: `Veröffentlicht am ${creative.createdAt.toLocaleDateString("de-DE")}`,
        severity: "success",
        timestamp: creative.createdAt.toISOString(),
        metadata: {
          creativeId: creative.id,
          headline: creative.headline,
          metaAdId: creative.metaAdId,
          scheduledDate: creative.scheduledDate,
        },
      });
    }

    if (creative.approvalStatus === "APPROVED") {
      events.push({
        id: `creative-appr-${creative.id}`,
        type: "CREATIVE_APPROVED",
        category: "creative",
        title: `Creative freigegeben: ${truncate(creative.headline, 60)}`,
        description: "Intern freigegeben",
        severity: "success",
        timestamp: creative.createdAt.toISOString(),
        metadata: {
          creativeId: creative.id,
          headline: creative.headline,
        },
      });
    } else if (creative.approvalStatus === "REJECTED") {
      events.push({
        id: `creative-rej-${creative.id}`,
        type: "CREATIVE_REJECTED",
        category: "creative",
        title: `Creative abgelehnt: ${truncate(creative.headline, 60)}`,
        description: "Intern abgelehnt",
        severity: "warning",
        timestamp: creative.createdAt.toISOString(),
        metadata: {
          creativeId: creative.id,
          headline: creative.headline,
        },
      });
    }
  }

  // Map MetaAuditLog → META_SYNC
  for (const log of metaAuditLogs) {
    const details =
      typeof log.details === "string"
        ? (() => {
            try {
              return JSON.parse(log.details);
            } catch {
              return null;
            }
          })()
        : log.details;

    events.push({
      id: `meta-${log.id}`,
      type: "META_SYNC",
      category: "meta",
      title: `Meta API: ${log.action}`,
      description: log.success
        ? `Erfolgreich – Quelle: ${log.source || "unbekannt"}`
        : `Fehler: ${truncate(log.errorMessage)}`,
      severity: log.success ? "success" : "error",
      timestamp: log.createdAt.toISOString(),
      metadata: {
        auditLogId: log.id,
        action: log.action,
        source: log.source,
        targetId: log.targetId,
        success: log.success,
        errorMessage: log.errorMessage,
        details,
      },
    });
  }

  // Apply type filter
  let filtered: SystemEvent[];

  if (typeFilter === "all") {
    filtered = events;
  } else if (typeFilter === "error") {
    filtered = events.filter((e) => e.severity === "error");
  } else {
    const allowedTypes = FILTER_TYPES[typeFilter];
    if (allowedTypes) {
      filtered = events.filter((e) => allowedTypes.includes(e.type));
    } else {
      filtered = events;
    }
  }

  // Sort by timestamp descending, apply limit
  filtered.sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );
  const result = filtered.slice(0, limit);

  return NextResponse.json({
    events: result,
    total: filtered.length,
    limit,
    filter: typeFilter,
  });
}
