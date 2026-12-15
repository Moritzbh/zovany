"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Loader2,
  CheckCircle2,
  XCircle,
  PauseCircle,
  PlayCircle,
  TrendingUp,
  TrendingDown,
  Copy,
  Rocket,
  Image,
  Sparkles,
  Settings,
  Users,
  Shield,
  Clock,
  AlertTriangle,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  Inbox,
  Zap,
} from "lucide-react";
import { toast } from "sonner";

// ── Types ──

interface AutonomySettings {
  mode: "MANUAL" | "SEMI_AUTO" | "CONTROLLED_AUTO";
  brainEnabled: boolean;
  metaWritesEnabled: boolean;
  autoApprovePauseAd: boolean;
  autoApproveActivateAd: boolean;
  autoApproveScaleBudget: boolean;
  autoApproveDuplicate: boolean;
  autoApproveDeploy: boolean;
  autoApproveCreative: boolean;
  maxDailyActions: number;
  maxDailyPauses: number;
  maxDailyScales: number;
  maxDailyDeploys: number;
  maxBudgetIncreasePct: number;
  maxDailyBudgetEur: number;
}

interface QueueSummary {
  pending: number;
  approved: number;
  executing: number;
  executed: number;
  failed: number;
  rejected: number;
  todayActions: number;
  todayBudget: number;
}

interface PendingAction {
  id: string;
  actionType: string;
  targetType: string;
  targetId: string | null;
  targetName: string | null;
  reasoning: string;
  riskLevel: string;
  confidenceScore: number;
  status: string;
  dataBasis: Record<string, unknown> | null;
  proposedChange: Record<string, unknown> | null;
  createdAt: string;
  expiresAt: string | null;
  autoApproved: boolean;
}

interface RecentActivity {
  id: string;
  actionType: string;
  targetName: string | null;
  reasoning: string;
  status: string;
  executedAt: string | null;
  executionResult: Record<string, unknown> | null;
  autoApproved: boolean;
}

interface LastCycle {
  id: string;
  status: string;
  stateAnalysis: string | null;
  activeAds: number | null;
  totalSpend24h: number | null;
  avgRoas: number | null;
  fatigueCount: number | null;
  completedAt: string | null;
  durationMs: number | null;
}

interface DashboardData {
  autonomy: {
    mode: string;
    brainEnabled: boolean;
    metaWritesEnabled: boolean;
  };
  queue: QueueSummary;
  lastCycle: LastCycle | null;
  pendingActions: PendingAction[];
  recentActivity: RecentActivity[];
}

// ── Constants ──

const ACTION_ICONS: Record<string, typeof Shield> = {
  PAUSE_AD: PauseCircle,
  ACTIVATE_AD: PlayCircle,
  SCALE_BUDGET_UP: TrendingUp,
  SCALE_BUDGET_DOWN: TrendingDown,
  DUPLICATE_ADSET: Copy,
  DEPLOY_CAMPAIGN: Rocket,
  DEPLOY_CREATIVE: Image,
  GENERATE_CREATIVE: Sparkles,
  RESTRUCTURE_CAMPAIGN: Settings,
  CREATE_AUDIENCE: Users,
};

const ACTION_LABELS: Record<string, string> = {
  PAUSE_AD: "Ad pausieren",
  ACTIVATE_AD: "Ad aktivieren",
  SCALE_BUDGET_UP: "Budget erhoehen",
  SCALE_BUDGET_DOWN: "Budget senken",
  DUPLICATE_ADSET: "AdSet duplizieren",
  DEPLOY_CAMPAIGN: "Kampagne deployen",
  DEPLOY_CREATIVE: "Creative deployen",
  GENERATE_CREATIVE: "Creative generieren",
  RESTRUCTURE_CAMPAIGN: "Kampagne umstrukturieren",
  CREATE_AUDIENCE: "Audience erstellen",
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

const MODE_STYLES: Record<string, string> = {
  MANUAL: "bg-slate-100 text-slate-700",
  SEMI_AUTO: "bg-indigo-50 text-indigo-700",
  CONTROLLED_AUTO: "bg-violet-50 text-violet-700",
};

const MODE_LABELS: Record<string, string> = {
  MANUAL: "Manuell",
  SEMI_AUTO: "Semi-Auto",
  CONTROLLED_AUTO: "Controlled-Auto",
};

// ── Component ──

interface ClientApprovalTabProps {
  clientId: string;
}

export function ClientApprovalTab({ clientId }: ClientApprovalTabProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [settings, setSettings] = useState<AutonomySettings | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsDirty, setSettingsDirty] = useState(false);
  const [actionInProgress, setActionInProgress] = useState<string | null>(null);
  const [bulkApproving, setBulkApproving] = useState(false);
  const [expandedActions, setExpandedActions] = useState<Set<string>>(new Set());

  // ── Fetch Data ──

  const fetchDashboard = useCallback(async () => {
    try {
      const res = await fetch(`/api/brain/dashboard?clientId=${clientId}`);
      if (!res.ok) throw new Error("Fehler beim Laden der Dashboard-Daten");
      const data = await res.json();
      setDashboard(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unbekannter Fehler");
    }
  }, [clientId]);

  const fetchSettings = useCallback(async () => {
    try {
      const res = await fetch(`/api/brain/settings?clientId=${clientId}`);
      if (!res.ok) throw new Error("Fehler beim Laden der Einstellungen");
      const data = await res.json();
      setSettings(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unbekannter Fehler");
    }
  }, [clientId]);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    await Promise.all([fetchDashboard(), fetchSettings()]);
    setLoading(false);
  }, [fetchDashboard, fetchSettings]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  // ── Actions ──

  const handleApprove = async (actionId: string) => {
    setActionInProgress(actionId);
    try {
      const res = await fetch("/api/brain/dashboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId, actionId, action: "approve" }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Fehler beim Freigeben");
      }
      toast.success("Aktion freigegeben");
      await fetchDashboard();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Fehler beim Freigeben");
    } finally {
      setActionInProgress(null);
    }
  };

  const handleReject = async (actionId: string) => {
    setActionInProgress(actionId);
    try {
      const res = await fetch("/api/brain/dashboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId, actionId, action: "reject" }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Fehler beim Ablehnen");
      }
      toast.success("Aktion abgelehnt");
      await fetchDashboard();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Fehler beim Ablehnen");
    } finally {
      setActionInProgress(null);
    }
  };

  const handleBulkApprove = async () => {
    setBulkApproving(true);
    try {
      const res = await fetch("/api/brain/dashboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId, action: "approve_all_safe" }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Fehler beim Freigeben");
      }
      const data = await res.json();
      toast.success(`${data.approved} sichere Aktionen freigegeben`);
      await fetchDashboard();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Fehler");
    } finally {
      setBulkApproving(false);
    }
  };

  const handleSaveSettings = async () => {
    if (!settings) return;
    setSavingSettings(true);
    try {
      const res = await fetch("/api/brain/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId, ...settings }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Fehler beim Speichern");
      }
      const updated = await res.json();
      setSettings(updated);
      setSettingsDirty(false);
      toast.success("Einstellungen gespeichert");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Fehler beim Speichern");
    } finally {
      setSavingSettings(false);
    }
  };

  const toggleSetting = (key: keyof AutonomySettings) => {
    if (!settings) return;
    const current = settings[key];
    if (typeof current !== "boolean") return;
    setSettings({ ...settings, [key]: !current });
    setSettingsDirty(true);
  };

  const setMode = (mode: AutonomySettings["mode"]) => {
    if (!settings) return;
    setSettings({ ...settings, mode });
    setSettingsDirty(true);
  };

  const toggleExpanded = (actionId: string) => {
    setExpandedActions((prev) => {
      const next = new Set(prev);
      if (next.has(actionId)) next.delete(actionId);
      else next.add(actionId);
      return next;
    });
  };

  // ── Helpers ──

  function getTimeRemaining(expiresAt: string | null): string {
    if (!expiresAt) return "";
    const diff = new Date(expiresAt).getTime() - Date.now();
    if (diff <= 0) return "Abgelaufen";
    const hours = Math.floor(diff / (1000 * 60 * 60));
    const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
    if (hours > 0) return `Laeuft ab in ${hours}h ${minutes}m`;
    return `Laeuft ab in ${minutes}m`;
  }

  function formatTimestamp(ts: string | null): string {
    if (!ts) return "-";
    const d = new Date(ts);
    return d.toLocaleDateString("de-DE", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  function formatDuration(ms: number | null): string {
    if (!ms) return "-";
    if (ms < 1000) return `${ms}ms`;
    return `${(ms / 1000).toFixed(1)}s`;
  }

  // ── Loading / Error States ──

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24 animate-app-fade-in">
        <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
        <span className="ml-3 text-sm text-slate-500">Lade Freigabe-Queue...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center py-24 animate-app-fade-in">
        <AlertTriangle className="h-8 w-8 text-amber-400 mb-3" />
        <p className="text-sm text-slate-600 mb-4">{error}</p>
        <button
          onClick={fetchAll}
          className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 transition-colors"
        >
          <RefreshCw className="h-4 w-4" />
          Erneut versuchen
        </button>
      </div>
    );
  }

  if (!dashboard || !settings) return null;

  const { queue, pendingActions, recentActivity, lastCycle } = dashboard;
  const safeCount = pendingActions.filter(
    (a) => a.riskLevel === "LOW" || a.riskLevel === "MEDIUM"
  ).length;

  // Count auto-approved today
  const autoApprovedToday = recentActivity.filter((a) => a.autoApproved).length;

  return (
    <div className="space-y-6 animate-app-fade-in">
      {/* ── 1. Queue Summary Bar ── */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 app-stagger-1 animate-app-fade-in-up">
        <SummaryCard
          label="Ausstehend"
          value={queue.pending}
          colorClass="bg-amber-50 text-amber-700 border-amber-100"
          icon={<Clock className="h-4 w-4" />}
        />
        <SummaryCard
          label="Auto-freigegeben heute"
          value={autoApprovedToday}
          colorClass="bg-emerald-50 text-emerald-700 border-emerald-100"
          icon={<Zap className="h-4 w-4" />}
        />
        <SummaryCard
          label="Ausgefuehrt"
          value={queue.executed}
          colorClass="bg-indigo-50 text-indigo-700 border-indigo-100"
          icon={<CheckCircle2 className="h-4 w-4" />}
        />
        <SummaryCard
          label="Fehlgeschlagen"
          value={queue.failed}
          colorClass={
            queue.failed > 0
              ? "bg-red-50 text-red-700 border-red-100"
              : "bg-slate-50 text-slate-500 border-slate-100"
          }
          icon={<XCircle className="h-4 w-4" />}
        />
      </div>

      {/* ── 2. Autonomy Settings ── */}
      <div className="rounded-2xl border border-slate-100 bg-white p-6 app-stagger-2 animate-app-fade-in-up">
        <div className="flex items-center justify-between mb-5">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400 mb-1">
              Autonomie-Einstellungen
            </p>
            <div className="flex items-center gap-2">
              <h3 className="text-[13px] font-semibold text-slate-900">
                Brain-Modus
              </h3>
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  MODE_STYLES[settings.mode] || MODE_STYLES.MANUAL
                }`}
              >
                {MODE_LABELS[settings.mode] || settings.mode}
              </span>
            </div>
          </div>
          {settingsDirty && (
            <button
              onClick={handleSaveSettings}
              disabled={savingSettings}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 transition-colors disabled:opacity-50"
            >
              {savingSettings ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" />
              )}
              Speichern
            </button>
          )}
        </div>

        {/* Mode Selector */}
        <div className="flex gap-2 mb-6">
          {(["MANUAL", "SEMI_AUTO", "CONTROLLED_AUTO"] as const).map((mode) => (
            <button
              key={mode}
              onClick={() => setMode(mode)}
              className={`rounded-lg px-4 py-2 text-xs font-semibold transition-all ${
                settings.mode === mode
                  ? "bg-slate-900 text-white shadow-sm"
                  : "bg-slate-50 text-slate-600 hover:bg-slate-100"
              }`}
            >
              {MODE_LABELS[mode]}
            </button>
          ))}
        </div>

        {/* Toggle Grid */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 mb-6">
          <ToggleRow
            label="Ads pausieren"
            checked={settings.autoApprovePauseAd}
            onToggle={() => toggleSetting("autoApprovePauseAd")}
          />
          <ToggleRow
            label="Ads aktivieren"
            checked={settings.autoApproveActivateAd}
            onToggle={() => toggleSetting("autoApproveActivateAd")}
          />
          <ToggleRow
            label="Budget skalieren"
            checked={settings.autoApproveScaleBudget}
            onToggle={() => toggleSetting("autoApproveScaleBudget")}
          />
          <ToggleRow
            label="AdSets duplizieren"
            checked={settings.autoApproveDuplicate}
            onToggle={() => toggleSetting("autoApproveDuplicate")}
          />
          <ToggleRow
            label="Kampagnen deployen"
            checked={settings.autoApproveDeploy}
            onToggle={() => toggleSetting("autoApproveDeploy")}
          />
          <ToggleRow
            label="Creatives deployen"
            checked={settings.autoApproveCreative}
            onToggle={() => toggleSetting("autoApproveCreative")}
          />
        </div>

        {/* Daily Caps + Meta Writes */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-t border-slate-100 pt-4">
          <div className="flex-1">
            <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400 mb-2">
              Tages-Limit
            </p>
            <div className="flex items-center gap-3">
              <span className="text-sm font-semibold text-slate-900">
                {queue.todayActions}/{settings.maxDailyActions} Aktionen heute
              </span>
              <div className="flex-1 max-w-[200px] h-2 rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full rounded-full bg-indigo-500 transition-all"
                  style={{
                    width: `${Math.min(
                      100,
                      (queue.todayActions / Math.max(1, settings.maxDailyActions)) * 100
                    )}%`,
                  }}
                />
              </div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-slate-500">Meta-Schreibzugriff</span>
            <button
              onClick={() => toggleSetting("metaWritesEnabled")}
              className={`relative h-5 w-9 rounded-full transition-colors ${
                settings.metaWritesEnabled ? "bg-indigo-500" : "bg-slate-200"
              }`}
            >
              <span
                className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white transition-transform shadow-sm ${
                  settings.metaWritesEnabled ? "translate-x-4" : ""
                }`}
              />
            </button>
          </div>
        </div>
      </div>

      {/* ── 3. Pending Actions ── */}
      <div className="rounded-2xl border border-slate-100 bg-white p-6 app-stagger-3 animate-app-fade-in-up">
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-3">
            <h3 className="text-[13px] font-semibold text-slate-900">
              Ausstehende Freigaben
            </h3>
            {pendingActions.length > 0 && (
              <span className="inline-flex items-center justify-center h-5 min-w-[20px] rounded-full bg-amber-100 px-1.5 text-[11px] font-semibold text-amber-700">
                {pendingActions.length}
              </span>
            )}
          </div>
          {safeCount > 0 && (
            <button
              onClick={handleBulkApprove}
              disabled={bulkApproving}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-50 px-3.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 transition-colors disabled:opacity-50"
            >
              {bulkApproving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" />
              )}
              Alle sicheren freigeben ({safeCount})
            </button>
          )}
        </div>

        {pendingActions.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-slate-400">
            <Inbox className="h-10 w-10 mb-3 stroke-[1.5]" />
            <p className="text-sm">Keine ausstehenden Aktionen</p>
            <p className="text-xs text-slate-300 mt-1">
              Der Brain hat aktuell keine Vorschlaege
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {pendingActions.map((action) => {
              const Icon = ACTION_ICONS[action.actionType] || Shield;
              const isExpanded = expandedActions.has(action.id);
              const isProcessing = actionInProgress === action.id;

              return (
                <div
                  key={action.id}
                  className="rounded-xl border border-slate-100 bg-slate-50/50 p-4 transition-all hover:border-slate-200"
                >
                  {/* Header Row */}
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white border border-slate-100">
                      <Icon className="h-4 w-4 text-slate-600" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-slate-900">
                          {ACTION_LABELS[action.actionType] || action.actionType}
                        </span>
                        <span
                          className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            RISK_STYLES[action.riskLevel] || RISK_STYLES.MEDIUM
                          }`}
                        >
                          {RISK_LABELS[action.riskLevel] || action.riskLevel}
                        </span>
                        {action.targetName && (
                          <span className="text-xs text-slate-400 truncate max-w-[200px]">
                            {action.targetName}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 mt-1 line-clamp-2">
                        {action.reasoning}
                      </p>

                      {/* Confidence + Expiry Row */}
                      <div className="flex items-center gap-4 mt-2">
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] text-slate-400">
                            Konfidenz
                          </span>
                          <div className="w-16 h-1.5 rounded-full bg-slate-200 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-indigo-400 transition-all"
                              style={{ width: `${action.confidenceScore}%` }}
                            />
                          </div>
                          <span className="text-[10px] font-medium text-slate-500">
                            {action.confidenceScore}%
                          </span>
                        </div>
                        {action.expiresAt && (
                          <span className="text-[10px] text-slate-400 flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {getTimeRemaining(action.expiresAt)}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Action Buttons */}
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        onClick={() => toggleExpanded(action.id)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 transition-colors"
                      >
                        {isExpanded ? (
                          <ChevronUp className="h-4 w-4" />
                        ) : (
                          <ChevronDown className="h-4 w-4" />
                        )}
                      </button>
                      <button
                        onClick={() => handleApprove(action.id)}
                        disabled={isProcessing}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-emerald-600 hover:bg-emerald-50 transition-colors disabled:opacity-50"
                        title="Freigeben"
                      >
                        {isProcessing ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <CheckCircle2 className="h-4 w-4" />
                        )}
                      </button>
                      <button
                        onClick={() => handleReject(action.id)}
                        disabled={isProcessing}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-red-500 hover:bg-red-50 transition-colors disabled:opacity-50"
                        title="Ablehnen"
                      >
                        <XCircle className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {/* Expanded Details */}
                  {isExpanded && (
                    <div className="mt-3 pt-3 border-t border-slate-100 space-y-3">
                      {action.proposedChange && (
                        <div>
                          <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400 mb-1.5">
                            Vorgeschlagene Aenderung
                          </p>
                          <div className="rounded-lg bg-white border border-slate-100 p-3">
                            {Object.entries(action.proposedChange).map(
                              ([key, value]) => (
                                <div
                                  key={key}
                                  className="flex items-center justify-between py-1 text-xs"
                                >
                                  <span className="text-slate-500">{key}</span>
                                  <span className="font-medium text-slate-700">
                                    {typeof value === "object"
                                      ? JSON.stringify(value)
                                      : String(value)}
                                  </span>
                                </div>
                              )
                            )}
                          </div>
                        </div>
                      )}
                      {action.dataBasis && (
                        <div>
                          <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400 mb-1.5">
                            Datenbasis
                          </p>
                          <div className="rounded-lg bg-white border border-slate-100 p-3">
                            {Object.entries(action.dataBasis).map(
                              ([key, value]) => (
                                <div
                                  key={key}
                                  className="flex items-center justify-between py-1 text-xs"
                                >
                                  <span className="text-slate-500">{key}</span>
                                  <span className="font-medium text-slate-700">
                                    {typeof value === "object"
                                      ? JSON.stringify(value)
                                      : String(value)}
                                  </span>
                                </div>
                              )
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ── 4. Recently Executed Actions ── */}
      <div className="rounded-2xl border border-slate-100 bg-white p-6 app-stagger-4 animate-app-fade-in-up">
        <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400 mb-1">
          Verlauf
        </p>
        <h3 className="text-[13px] font-semibold text-slate-900 mb-4">
          Kuerzlich ausgefuehrt
        </h3>

        {recentActivity.length === 0 ? (
          <p className="text-xs text-slate-400 py-6 text-center">
            Noch keine ausgefuehrten Aktionen
          </p>
        ) : (
          <div className="space-y-1">
            {recentActivity.map((activity) => {
              const Icon = ACTION_ICONS[activity.actionType] || Shield;
              const isExecuted = activity.status === "EXECUTED";

              return (
                <div
                  key={activity.id}
                  className="flex items-center gap-3 rounded-lg px-3 py-2.5 hover:bg-slate-50 transition-colors"
                >
                  {/* Status Dot */}
                  <div
                    className={`h-2 w-2 shrink-0 rounded-full ${
                      isExecuted ? "bg-emerald-400" : "bg-red-400"
                    }`}
                  />
                  <Icon className="h-4 w-4 shrink-0 text-slate-400" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-slate-700">
                        {ACTION_LABELS[activity.actionType] ||
                          activity.actionType}
                      </span>
                      {activity.targetName && (
                        <span className="text-xs text-slate-400 truncate">
                          {activity.targetName}
                        </span>
                      )}
                      {activity.autoApproved && (
                        <span className="inline-flex items-center rounded-full bg-violet-50 px-1.5 py-0.5 text-[9px] font-semibold text-violet-600">
                          Auto
                        </span>
                      )}
                    </div>
                    {activity.executionResult && (
                      <p className="text-[10px] text-slate-400 mt-0.5 truncate">
                        {typeof activity.executionResult === "object"
                          ? Object.entries(activity.executionResult)
                              .map(([k, v]) => `${k}: ${v}`)
                              .join(", ")
                          : String(activity.executionResult)}
                      </p>
                    )}
                  </div>
                  <span className="text-[10px] text-slate-400 shrink-0">
                    {formatTimestamp(activity.executedAt)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ── 5. Brain Cycle History ── */}
      {lastCycle && (
        <div className="rounded-2xl border border-slate-100 bg-white p-6 app-stagger-5 animate-app-fade-in-up">
          <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400 mb-1">
            Letzter Zyklus
          </p>
          <h3 className="text-[13px] font-semibold text-slate-900 mb-4">
            Brain-Zyklen
          </h3>

          <div className="rounded-xl border border-slate-100 bg-slate-50/50 p-4">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <span
                  className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    lastCycle.status === "COMPLETED"
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-red-50 text-red-700"
                  }`}
                >
                  {lastCycle.status === "COMPLETED" ? "Abgeschlossen" : "Fehlgeschlagen"}
                </span>
                <span className="text-[10px] text-slate-400">
                  {formatDuration(lastCycle.durationMs)}
                </span>
              </div>
              <span className="text-[10px] text-slate-400">
                {formatTimestamp(lastCycle.completedAt)}
              </span>
            </div>

            {lastCycle.stateAnalysis && (
              <p className="text-xs text-slate-500 mb-3 line-clamp-3">
                {lastCycle.stateAnalysis}
              </p>
            )}

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <CycleStat
                label="Aktive Ads"
                value={lastCycle.activeAds ?? 0}
              />
              <CycleStat
                label="Spend 24h"
                value={
                  lastCycle.totalSpend24h
                    ? `${lastCycle.totalSpend24h.toFixed(2)} EUR`
                    : "-"
                }
              />
              <CycleStat
                label="Avg. ROAS"
                value={
                  lastCycle.avgRoas
                    ? `${lastCycle.avgRoas.toFixed(2)}x`
                    : "-"
                }
              />
              <CycleStat
                label="Fatigue-Ads"
                value={lastCycle.fatigueCount ?? 0}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Sub-Components ──

function SummaryCard({
  label,
  value,
  colorClass,
  icon,
}: {
  label: string;
  value: number;
  colorClass: string;
  icon: React.ReactNode;
}) {
  return (
    <div
      className={`rounded-2xl border p-4 ${colorClass}`}
    >
      <div className="flex items-center gap-2 mb-2">
        {icon}
        <span className="text-[11px] font-semibold uppercase tracking-[0.15em] opacity-70">
          {label}
        </span>
      </div>
      <p className="text-2xl font-bold">{value}</p>
    </div>
  );
}

function ToggleRow({
  label,
  checked,
  onToggle,
}: {
  label: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2.5">
      <span className="text-xs text-slate-600">{label}</span>
      <button
        onClick={onToggle}
        className={`relative h-5 w-9 rounded-full transition-colors ${
          checked ? "bg-indigo-500" : "bg-slate-200"
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white transition-transform shadow-sm ${
            checked ? "translate-x-4" : ""
          }`}
        />
      </button>
    </div>
  );
}

function CycleStat({
  label,
  value,
}: {
  label: string;
  value: string | number;
}) {
  return (
    <div className="rounded-lg bg-white border border-slate-100 px-3 py-2">
      <p className="text-[10px] text-slate-400 mb-0.5">{label}</p>
      <p className="text-sm font-semibold text-slate-700">{value}</p>
    </div>
  );
}
