"use client";

import { useEffect, useState, useCallback } from "react";
import {
  Brain,
  BarChart3,
  Zap,
  Sparkles,
  Rocket,
  PauseCircle,
  TrendingUp,
  CheckCircle2,
  XCircle,
  Clock,
  Loader2,
  AlertCircle,
} from "lucide-react";
import { toast } from "sonner";

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

interface BrainStatus {
  mode: string;
  lastCycleAt: string | null;
  stateAnalysis: string | null;
}

interface PendingAction {
  id: string;
  type: string;
  reasoning: string;
  confidence: number;
  riskLevel: string;
  createdAt: string;
}

interface RecentDecision {
  id: string;
  actionType: string;
  reasoning: string;
  confidenceScore: number;
  expectedOutcome: string | null;
  actualOutcome: string | null;
  createdAt: string;
}

interface ExecutionEntry {
  type: string;
  status: string;
  reasoning: string;
  executedAt: string;
}

interface DashboardPayload {
  brainStatus: BrainStatus;
  pendingActions: PendingAction[];
  recentDecisions: RecentDecision[];
  executionHistory: ExecutionEntry[];
}

interface DecisionLogEntry {
  id: string;
  actionType: string;
  reasoning: string;
  confidence: number;
  reversible: boolean;
  expectedOutcome: string | null;
  actualOutcome: string | null;
  createdAt: string;
}

/* ------------------------------------------------------------------ */
/*  Constants                                                          */
/* ------------------------------------------------------------------ */

const ACTION_TYPE_ICONS: Record<string, typeof Brain> = {
  SYNC_PERFORMANCE: BarChart3,
  AUTO_OPTIMIZE: Zap,
  GENERATE_CREATIVES: Sparkles,
  DEPLOY_CAMPAIGN: Rocket,
  PAUSE_FATIGUED_ADS: PauseCircle,
  SCALE_TOP_PERFORMERS: TrendingUp,
};

const ACTION_TYPE_LABELS: Record<string, string> = {
  SYNC_PERFORMANCE: "Performance-Sync",
  AUTO_OPTIMIZE: "Auto-Optimierung",
  GENERATE_CREATIVES: "Creatives generieren",
  DEPLOY_CAMPAIGN: "Kampagne deployen",
  PAUSE_FATIGUED_ADS: "Ermüdete Ads pausieren",
  SCALE_TOP_PERFORMERS: "Top-Performer skalieren",
};

const MODE_BADGES: Record<string, { label: string; className: string }> = {
  MANUAL: { label: "Manuell", className: "bg-slate-100 text-slate-700" },
  SEMI_AUTO: { label: "Semi-Auto", className: "bg-indigo-50 text-indigo-700" },
  CONTROLLED_AUTO: { label: "Controlled Auto", className: "bg-violet-50 text-violet-700" },
};

const RISK_STYLES: Record<string, string> = {
  LOW: "bg-emerald-50 text-emerald-700",
  MEDIUM: "bg-amber-50 text-amber-700",
  HIGH: "bg-red-50 text-red-700",
};

const RISK_LABELS: Record<string, string> = {
  LOW: "Niedrig",
  MEDIUM: "Mittel",
  HIGH: "Hoch",
};

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function getActionIcon(type: string) {
  return ACTION_TYPE_ICONS[type] ?? Brain;
}

function getActionLabel(type: string) {
  return ACTION_TYPE_LABELS[type] ?? type;
}

function formatTimestamp(iso: string) {
  const d = new Date(iso);
  return d.toLocaleDateString("de-DE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function confidenceColor(score: number): string {
  if (score >= 0.8) return "bg-emerald-500";
  if (score >= 0.5) return "bg-amber-500";
  return "bg-red-500";
}

/* ------------------------------------------------------------------ */
/*  Component                                                          */
/* ------------------------------------------------------------------ */

export function ReportingBrainSection({ clientId }: { clientId: string }) {
  const [dashboard, setDashboard] = useState<DashboardPayload | null>(null);
  const [decisionLog, setDecisionLog] = useState<DecisionLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    try {
      const [dashRes, auswertungRes] = await Promise.all([
        fetch(`/api/brain/dashboard?clientId=${clientId}`),
        fetch(`/api/auswertung?clientId=${clientId}`),
      ]);

      if (dashRes.ok) {
        const dashData = await dashRes.json();
        setDashboard({
          brainStatus: {
            mode: dashData.autonomy?.mode ?? "MANUAL",
            lastCycleAt: dashData.lastCycle?.completedAt ?? null,
            stateAnalysis: dashData.lastCycle?.stateAnalysis ?? null,
          },
          pendingActions: (dashData.pendingActions ?? []).map((a: Record<string, unknown>) => ({
            id: a.id as string,
            type: a.actionType as string,
            reasoning: a.reasoning as string,
            confidence: a.confidenceScore as number,
            riskLevel: a.riskLevel as string,
            createdAt: a.createdAt as string,
          })),
          recentDecisions: (dashData.recentDecisions ?? []).map((d: Record<string, unknown>) => ({
            id: d.id as string,
            actionType: d.actionType as string,
            reasoning: d.reasoning as string,
            confidenceScore: d.confidenceScore as number,
            expectedOutcome: (d.expectedOutcome as string) ?? null,
            actualOutcome: (d.actualOutcome as string) ?? null,
            createdAt: d.createdAt as string,
          })),
          executionHistory: (dashData.recentActivity ?? []).map((e: Record<string, unknown>) => ({
            type: e.actionType as string,
            status: e.status as string,
            reasoning: e.reasoning as string,
            executedAt: (e.executedAt as string) ?? (e.createdAt as string),
          })),
        });
      }

      if (auswertungRes.ok) {
        const auswertungData = await auswertungRes.json();
        setDecisionLog(auswertungData.decisionLog ?? []);
      }
    } catch {
      toast.error("Fehler beim Laden der Brain-Daten");
    } finally {
      setLoading(false);
    }
  }, [clientId]);

  useEffect(() => {
    setLoading(true);
    fetchData();
  }, [fetchData]);

  const handleAction = async (actionId: string, action: "approve" | "reject") => {
    setActionLoading(actionId);
    try {
      const res = await fetch("/api/brain/dashboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId, actionId, action }),
      });
      if (!res.ok) throw new Error();
      toast.success(action === "approve" ? "Aktion freigegeben" : "Aktion abgelehnt");
      fetchData();
    } catch {
      toast.error("Fehler bei der Aktion");
    } finally {
      setActionLoading(null);
    }
  };

  /* Loading state */
  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
      </div>
    );
  }

  /* No data */
  if (!dashboard) {
    return (
      <div className="animate-app-fade-in rounded-2xl border border-slate-100 bg-white p-8 text-center">
        <AlertCircle className="mx-auto mb-3 h-6 w-6 text-slate-300" />
        <p className="text-sm text-slate-500">Keine Brain-Daten verfügbar.</p>
      </div>
    );
  }

  const { brainStatus, pendingActions, recentDecisions } = dashboard;
  const modeBadge = MODE_BADGES[brainStatus.mode] ?? MODE_BADGES.MANUAL;

  /* Merge decision log into timeline */
  const allDecisions: RecentDecision[] = [
    ...recentDecisions,
    ...decisionLog
      .filter((d) => !recentDecisions.some((r) => r.id === d.id))
      .map((d) => ({
        id: d.id,
        actionType: d.actionType,
        reasoning: d.reasoning,
        confidenceScore: d.confidence,
        expectedOutcome: d.expectedOutcome,
        actualOutcome: d.actualOutcome,
        createdAt: typeof d.createdAt === "string" ? d.createdAt : new Date(d.createdAt).toISOString(),
      })),
  ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  return (
    <div className="animate-app-fade-in space-y-6">
      {/* ── Brain Status Card ── */}
      <div className="animate-app-fade-in-up rounded-2xl border border-slate-100 bg-white p-6">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-50">
            <Brain className="h-5 w-5 text-violet-600" />
          </div>
          <div className="flex-1">
            <div className="flex items-center gap-2">
              <h3 className="text-[14px] font-semibold text-slate-900">Brain Status</h3>
              <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium ${modeBadge.className}`}>
                {modeBadge.label}
              </span>
            </div>
            {brainStatus.lastCycleAt && (
              <p className="mt-0.5 text-[11px] text-slate-400">
                Letzter Zyklus: {formatTimestamp(brainStatus.lastCycleAt)}
              </p>
            )}
          </div>
        </div>
        {brainStatus.stateAnalysis && (
          <p className="mt-4 text-[13px] leading-relaxed text-slate-600">{brainStatus.stateAnalysis}</p>
        )}
      </div>

      {/* ── Pending Actions ── */}
      {pendingActions.length > 0 && (
        <div className="animate-app-fade-in-up space-y-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
            Ausstehende Aktionen
          </p>
          <div className="space-y-3">
            {pendingActions.map((action) => {
              const Icon = getActionIcon(action.type);
              return (
                <div
                  key={action.id}
                  className="rounded-2xl border border-slate-100 bg-white p-5"
                >
                  <div className="flex items-start gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-50">
                      <Icon className="h-4 w-4 text-indigo-600" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="text-[13px] font-semibold text-slate-900">
                          {getActionLabel(action.type)}
                        </p>
                        <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ${RISK_STYLES[action.riskLevel] ?? RISK_STYLES.LOW}`}>
                          {RISK_LABELS[action.riskLevel] ?? action.riskLevel}
                        </span>
                      </div>
                      <p className="mt-1 text-[12px] leading-relaxed text-slate-500">
                        {action.reasoning}
                      </p>
                      <div className="mt-2 flex items-center gap-2">
                        <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className={`h-full rounded-full ${confidenceColor(action.confidence)}`}
                            style={{ width: `${Math.round(action.confidence * 100)}%` }}
                          />
                        </div>
                        <span className="text-[10px] text-slate-400">
                          {Math.round(action.confidence * 100)}% Konfidenz
                        </span>
                      </div>
                    </div>
                    <div className="flex shrink-0 gap-1.5">
                      <button
                        onClick={() => handleAction(action.id, "approve")}
                        disabled={actionLoading === action.id}
                        className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 transition-colors hover:bg-emerald-100 disabled:opacity-50"
                      >
                        {actionLoading === action.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        )}
                      </button>
                      <button
                        onClick={() => handleAction(action.id, "reject")}
                        disabled={actionLoading === action.id}
                        className="flex h-8 w-8 items-center justify-center rounded-lg bg-red-50 text-red-600 transition-colors hover:bg-red-100 disabled:opacity-50"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ── Decision Timeline ── */}
      <div className="animate-app-fade-in-up space-y-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
          Entscheidungs-Timeline
        </p>
        {allDecisions.length === 0 ? (
          <div className="rounded-2xl border border-slate-100 bg-white p-8 text-center">
            <Clock className="mx-auto mb-2 h-5 w-5 text-slate-300" />
            <p className="text-[13px] text-slate-400">Noch keine Entscheidungen aufgezeichnet.</p>
          </div>
        ) : (
          <div className="space-y-2">
            {allDecisions.map((decision) => {
              const Icon = getActionIcon(decision.actionType);
              return (
                <div
                  key={decision.id}
                  className="rounded-2xl border border-slate-100 bg-white p-4"
                >
                  <div className="flex items-start gap-3">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-50">
                      <Icon className="h-3.5 w-3.5 text-slate-500" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[12px] font-semibold text-slate-800">
                          {getActionLabel(decision.actionType)}
                        </p>
                        <span className="shrink-0 text-[10px] text-slate-400">
                          {formatTimestamp(decision.createdAt)}
                        </span>
                      </div>
                      <p className="mt-1 text-[12px] leading-relaxed text-slate-500">
                        {decision.reasoning}
                      </p>
                      {/* Confidence bar */}
                      <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className={`h-full rounded-full transition-all ${confidenceColor(decision.confidenceScore)}`}
                          style={{ width: `${Math.round(decision.confidenceScore * 100)}%` }}
                        />
                      </div>
                      {/* Outcome comparison */}
                      {(decision.expectedOutcome || decision.actualOutcome) && (
                        <div className="mt-2 flex gap-4 text-[11px]">
                          {decision.expectedOutcome && (
                            <span className="text-slate-400">
                              <span className="font-medium text-slate-500">Erwartet:</span>{" "}
                              {decision.expectedOutcome}
                            </span>
                          )}
                          {decision.actualOutcome && (
                            <span className="text-slate-400">
                              <span className="font-medium text-slate-500">Ergebnis:</span>{" "}
                              {decision.actualOutcome}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
