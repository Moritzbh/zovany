"use client";

import { useEffect, useState, useCallback } from "react";
import {
  Brain,
  ShieldCheck,
  AlertTriangle,
  TrendingUp,
  Pause,
  Play,
  Copy,
  Rocket,
  Clock,
  CheckCircle2,
  XCircle,
  Zap,
  RefreshCw,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { ActionCard } from "./action-card";
import { AutonomySettingsPanel } from "./autonomy-settings";
import { toast } from "sonner";

interface DashboardData {
  client: { id: string; name: string; hasMetaCredentials: boolean };
  autonomy: { mode: string; brainEnabled: boolean; metaWritesEnabled: boolean };
  queue: {
    pending: number;
    approved: number;
    executing: number;
    executed: number;
    failed: number;
    rejected: number;
    todayActions: number;
    todayBudget: number;
  };
  lastCycle: {
    id: string;
    stateAnalysis: string;
    activeAds: number;
    totalSpend24h: number;
    avgRoas: number;
    fatigueCount: number;
    completedAt: string;
    nextCycleAt: string;
    durationMs: number;
  } | null;
  pendingActions: BrainActionData[];
  recentActivity: BrainActionData[];
  recentDecisions: { id: string; actionType: string; reasoning: string; confidenceScore: number; createdAt: string }[];
}

interface BrainActionData {
  id: string;
  actionType: string;
  targetType: string;
  targetId: string | null;
  targetName: string | null;
  reasoning: string;
  dataBasis: Record<string, number> | null;
  expectedEffect: string | null;
  riskLevel: string;
  confidenceScore: number;
  priority: string;
  proposedChange: Record<string, unknown> | null;
  status: string;
  autoApproved: boolean;
  autoApproveRule: string | null;
  executionResult: Record<string, unknown> | null;
  createdAt: string;
  executedAt: string | null;
}

const ACTION_ICONS: Record<string, typeof Brain> = {
  PAUSE_AD: Pause,
  ACTIVATE_AD: Play,
  SCALE_BUDGET_UP: TrendingUp,
  SCALE_BUDGET_DOWN: TrendingUp,
  DUPLICATE_ADSET: Copy,
  DEPLOY_CAMPAIGN: Rocket,
  DEPLOY_CREATIVE: Rocket,
  GENERATE_CREATIVE: Zap,
};

const ACTION_LABELS: Record<string, string> = {
  PAUSE_AD: "Ad pausieren",
  ACTIVATE_AD: "Ad aktivieren",
  SCALE_BUDGET_UP: "Budget erhöhen",
  SCALE_BUDGET_DOWN: "Budget senken",
  DUPLICATE_ADSET: "AdSet duplizieren",
  DEPLOY_CAMPAIGN: "Kampagne deployen",
  DEPLOY_CREATIVE: "Creative deployen",
  GENERATE_CREATIVE: "Creative generieren",
};

const RISK_COLORS: Record<string, string> = {
  LOW: "bg-emerald-50 text-emerald-700 border-emerald-200",
  MEDIUM: "bg-amber-50 text-amber-700 border-amber-200",
  HIGH: "bg-red-50 text-red-700 border-red-200",
};

const RISK_LABELS: Record<string, string> = {
  LOW: "Niedrig",
  MEDIUM: "Mittel",
  HIGH: "Hoch",
};

const MODE_LABELS: Record<string, string> = {
  MANUAL: "Manuell",
  SEMI_AUTO: "Semi-Auto",
  CONTROLLED_AUTO: "Controlled Auto",
};

const MODE_COLORS: Record<string, string> = {
  MANUAL: "bg-slate-100 text-slate-700",
  SEMI_AUTO: "bg-indigo-50 text-indigo-700",
  CONTROLLED_AUTO: "bg-violet-50 text-violet-700",
};

export function BrainDashboard({ clientId }: { clientId: string }) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [showSettings, setShowSettings] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [approving, setApproving] = useState<string | null>(null);

  const fetchData = useCallback(() => {
    fetch(`/api/brain/dashboard?clientId=${clientId}`)
      .then((res) => res.json())
      .then(setData)
      .catch(() => toast.error("Fehler beim Laden der Brain-Daten"))
      .finally(() => setLoading(false));
  }, [clientId]);

  useEffect(() => {
    setLoading(true);
    fetchData();
  }, [fetchData]);

  const handleApprove = async (actionId: string) => {
    setApproving(actionId);
    try {
      const res = await fetch("/api/brain/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actionId, decision: "approve" }),
      });
      if (!res.ok) throw new Error();
      toast.success("Aktion freigegeben");
      fetchData();
    } catch {
      toast.error("Fehler beim Freigeben");
    }
    setApproving(null);
  };

  const handleReject = async (actionId: string) => {
    setApproving(actionId);
    try {
      const res = await fetch("/api/brain/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actionId, decision: "reject" }),
      });
      if (!res.ok) throw new Error();
      toast.success("Aktion abgelehnt");
      fetchData();
    } catch {
      toast.error("Fehler beim Ablehnen");
    }
    setApproving(null);
  };

  const handleApproveAllSafe = async () => {
    try {
      const res = await fetch("/api/brain/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId, decision: "approve_all_safe" }),
      });
      const result = await res.json();
      if (!res.ok) throw new Error();
      toast.success(`${result.approved} sichere Aktionen freigegeben`);
      fetchData();
    } catch {
      toast.error("Fehler beim Freigeben");
    }
  };

  const handleTriggerBrain = async () => {
    try {
      const res = await fetch("/api/brain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId }),
      });
      if (!res.ok) throw new Error();
      toast.success("Brain-Zyklus gestartet");
      setTimeout(fetchData, 3000);
    } catch {
      toast.error("Fehler beim Starten des Brain-Zyklus");
    }
  };

  if (loading) {
    return (
      <div className="animate-pulse space-y-4">
        <div className="grid grid-cols-4 gap-4">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="h-24 bg-slate-50 rounded-xl" />
          ))}
        </div>
        <div className="h-64 bg-slate-50 rounded-xl" />
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-6">
      {/* Status Bar */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <StatusCard
          label="Pending Actions"
          value={data.queue.pending}
          icon={<Clock className="h-4 w-4 text-amber-500" />}
          accent={data.queue.pending > 0 ? "amber" : "slate"}
        />
        <StatusCard
          label="Heute ausgeführt"
          value={data.queue.todayActions}
          icon={<CheckCircle2 className="h-4 w-4 text-emerald-500" />}
          accent="emerald"
        />
        <StatusCard
          label="Ø ROAS"
          value={data.lastCycle?.avgRoas?.toFixed(2) || "–"}
          icon={<TrendingUp className="h-4 w-4 text-indigo-500" />}
          accent="indigo"
        />
        <StatusCard
          label="Fatigue Alerts"
          value={data.lastCycle?.fatigueCount || 0}
          icon={<AlertTriangle className="h-4 w-4 text-red-500" />}
          accent={data.lastCycle?.fatigueCount ? "red" : "slate"}
        />
      </div>

      {/* Brain Status + Controls */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50">
              <Brain className="h-5 w-5 text-indigo-600" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-slate-900">Brain Status</h3>
                <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${MODE_COLORS[data.autonomy.mode]}`}>
                  {MODE_LABELS[data.autonomy.mode]}
                </span>
                {data.autonomy.metaWritesEnabled && (
                  <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                    Meta Writes aktiv
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {data.lastCycle ? (
                  <>Letzter Zyklus: {new Date(data.lastCycle.completedAt).toLocaleString("de-DE")} · {data.lastCycle.activeAds} aktive Ads</>
                ) : (
                  "Noch kein Brain-Zyklus ausgeführt"
                )}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2" data-tour="brain-autonomy">
            <button
              onClick={() => setShowSettings(!showSettings)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 transition-colors"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Einstellungen
            </button>
            <button
              onClick={handleTriggerBrain}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 transition-colors"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Brain-Zyklus starten
            </button>
          </div>
        </div>

        {/* Last Analysis */}
        {data.lastCycle?.stateAnalysis && (
          <div className="mt-4 rounded-lg bg-slate-50 p-3">
            <p className="text-xs font-medium text-slate-500 mb-1">Letzte Analyse</p>
            <p className="text-sm text-slate-700">{data.lastCycle.stateAnalysis}</p>
          </div>
        )}
      </div>

      {/* Autonomy Settings (collapsible) */}
      {showSettings && (
        <AutonomySettingsPanel clientId={clientId} onClose={() => setShowSettings(false)} onSaved={fetchData} />
      )}

      {/* Approval Queue */}
      <div data-tour="brain-action-queue" className="rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-slate-900">Approval Queue</h3>
            {data.queue.pending > 0 && (
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-100 px-1.5 text-[11px] font-semibold text-amber-700">
                {data.queue.pending}
              </span>
            )}
          </div>
          {data.queue.pending > 0 && (
            <button
              onClick={handleApproveAllSafe}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100 transition-colors border border-emerald-200"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Alle sicheren freigeben
            </button>
          )}
        </div>

        <div className="divide-y divide-slate-50">
          {data.pendingActions.length === 0 ? (
            <div className="px-5 py-8 text-center">
              <CheckCircle2 className="mx-auto h-8 w-8 text-slate-300" />
              <p className="mt-2 text-sm text-slate-500">Keine ausstehenden Aktionen</p>
            </div>
          ) : (
            data.pendingActions.map((action) => (
              <ActionCard
                key={action.id}
                action={action}
                onApprove={() => handleApprove(action.id)}
                onReject={() => handleReject(action.id)}
                isProcessing={approving === action.id}
                actionIcons={ACTION_ICONS}
                actionLabels={ACTION_LABELS}
                riskColors={RISK_COLORS}
                riskLabels={RISK_LABELS}
              />
            ))
          )}
        </div>
      </div>

      {/* Recent Activity */}
      <div data-tour="brain-decisions" className="rounded-xl border border-slate-200 bg-white">
        <button
          onClick={() => setShowHistory(!showHistory)}
          className="flex w-full items-center justify-between border-b border-slate-100 px-5 py-4"
        >
          <h3 className="text-sm font-semibold text-slate-900">Letzte Aktivität</h3>
          {showHistory ? <ChevronUp className="h-4 w-4 text-slate-400" /> : <ChevronDown className="h-4 w-4 text-slate-400" />}
        </button>

        {showHistory && (
          <div className="divide-y divide-slate-50">
            {data.recentActivity.length === 0 ? (
              <div className="px-5 py-6 text-center">
                <p className="text-sm text-slate-500">Noch keine ausgeführten Aktionen</p>
              </div>
            ) : (
              data.recentActivity.map((action) => (
                <div key={action.id} className="flex items-center justify-between px-5 py-3">
                  <div className="flex items-center gap-3">
                    <div className={`flex h-7 w-7 items-center justify-center rounded-lg ${
                      action.status === "EXECUTED" ? "bg-emerald-50" : "bg-red-50"
                    }`}>
                      {action.status === "EXECUTED"
                        ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        : <XCircle className="h-3.5 w-3.5 text-red-600" />}
                    </div>
                    <div>
                      <p className="text-xs font-medium text-slate-700">
                        {ACTION_LABELS[action.actionType] || action.actionType}
                        {action.targetName && <span className="text-slate-400"> · {action.targetName}</span>}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {action.executedAt && new Date(action.executedAt).toLocaleString("de-DE")}
                        {action.autoApproved && " · Auto-Approved"}
                      </p>
                    </div>
                  </div>
                  <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ${
                    action.status === "EXECUTED" ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"
                  }`}>
                    {action.status === "EXECUTED" ? "Ausgeführt" : "Fehlgeschlagen"}
                  </span>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function StatusCard({ label, value, icon, accent }: {
  label: string;
  value: string | number;
  icon: React.ReactNode;
  accent: string;
}) {
  const bgColors: Record<string, string> = {
    amber: "border-amber-200 bg-amber-50/30",
    emerald: "border-slate-200",
    indigo: "border-slate-200",
    red: "border-red-200 bg-red-50/30",
    slate: "border-slate-200",
  };

  return (
    <div className={`rounded-xl border p-4 ${bgColors[accent] || "border-slate-200"}`}>
      <div className="flex items-center gap-2">
        {icon}
        <span className="text-xs text-slate-500">{label}</span>
      </div>
      <p className="mt-2 text-2xl font-semibold text-slate-900">{value}</p>
    </div>
  );
}
