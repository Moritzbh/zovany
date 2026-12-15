"use client";

import { useEffect, useState, useCallback } from "react";
import {
  Loader2,
  AlertCircle,
  Rocket,
  BookOpen,
  Zap,
  TrendingUp,
  ChevronDown,
  ChevronUp,
  Brain,
  Target,
  Users,
  DollarSign,
  BarChart3,
  ShoppingCart,
  Eye,
} from "lucide-react";
import { toast } from "sonner";

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

interface AdSet {
  id: string;
  name: string;
  metaAdSetId: string | null;
  adCount: number;
}

interface LastIntelligence {
  reasoning: string;
  objective: string;
  campaignType: string;
  bidStrategy: string;
  createdAt: string;
}

interface RecentAction {
  id: string;
  actionType: string;
  reasoning: string;
  status: string;
  riskLevel: string;
  createdAt: string;
}

interface CampaignLifecycle {
  id: string;
  name: string;
  status: string;
  objective: string;
  metaCampaignId: string | null;
  funnelStage: string | null;
  phase: "learning" | "optimizing" | "scaling";
  daysSinceLaunch: number;
  monthlyBudget: number;
  dailyBudget: number;
  bidStrategy: string | null;
  spend7d: number;
  roas7d: number;
  cpa7d: number;
  conversions7d: number;
  impressions7d: number;
  adSets: AdSet[];
  lastIntelligence: LastIntelligence | null;
  recentActions: RecentAction[];
  createdAt: string;
}

/* ------------------------------------------------------------------ */
/*  Constants                                                          */
/* ------------------------------------------------------------------ */

const STATUS_STYLES: Record<string, { label: string; className: string }> = {
  PUBLISHED: { label: "Aktiv", className: "bg-emerald-50 text-emerald-700" },
  DEPLOYED: { label: "Bereitgestellt", className: "bg-blue-50 text-blue-700" },
  PAUSED: { label: "Pausiert", className: "bg-amber-50 text-amber-700" },
  PLANNED: { label: "Geplant", className: "bg-violet-50 text-violet-700" },
  DRAFT: { label: "Entwurf", className: "bg-slate-100 text-slate-600" },
};

const PHASE_CONFIG: Record<
  string,
  { icon: typeof BookOpen; color: string; bgColor: string; iconColor: string }
> = {
  learning: { icon: BookOpen, color: "text-blue-700", bgColor: "bg-blue-50", iconColor: "text-blue-500" },
  optimizing: { icon: Zap, color: "text-amber-700", bgColor: "bg-amber-50", iconColor: "text-amber-500" },
  scaling: { icon: TrendingUp, color: "text-emerald-700", bgColor: "bg-emerald-50", iconColor: "text-emerald-500" },
};

const OBJECTIVE_LABELS: Record<string, string> = {
  OUTCOME_SALES: "Verkäufe",
  OUTCOME_TRAFFIC: "Traffic",
  OUTCOME_AWARENESS: "Reichweite",
};

const BID_STRATEGY_LABELS: Record<string, string> = {
  LOWEST_COST: "Lowest Cost",
  COST_CAP: "Cost Cap",
};

const RISK_STYLES: Record<string, string> = {
  LOW: "bg-emerald-50 text-emerald-700",
  MEDIUM: "bg-amber-50 text-amber-700",
  HIGH: "bg-red-50 text-red-700",
};

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function formatCurrency(value: number): string {
  return value.toLocaleString("de-DE", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 2,
  });
}

function formatNumber(value: number, decimals = 0): string {
  return value.toLocaleString("de-DE", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function formatTimestamp(iso: string): string {
  return new Date(iso).toLocaleDateString("de-DE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function phaseLabel(phase: string, daysSinceLaunch: number): string {
  switch (phase) {
    case "learning":
      return `Learning (Tag ${daysSinceLaunch}/7)`;
    case "optimizing":
      return `Optimierung (Tag ${daysSinceLaunch}/21)`;
    case "scaling":
      return `Scaling (Tag ${daysSinceLaunch})`;
    default:
      return phase;
  }
}

function totalAdCount(adSets: AdSet[]): number {
  return adSets.reduce((sum, s) => sum + s.adCount, 0);
}

/* ------------------------------------------------------------------ */
/*  Component                                                          */
/* ------------------------------------------------------------------ */

export function ReportingCampaignsSection({ clientId }: { clientId: string }) {
  const [campaigns, setCampaigns] = useState<CampaignLifecycle[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    try {
      const res = await fetch(`/api/clients/${clientId}/campaigns/lifecycle`);
      if (!res.ok) throw new Error();
      const data: CampaignLifecycle[] = await res.json();
      setCampaigns(data);
    } catch {
      toast.error("Fehler beim Laden der Kampagnendaten");
    } finally {
      setLoading(false);
    }
  }, [clientId]);

  useEffect(() => {
    setLoading(true);
    fetchData();
  }, [fetchData]);

  /* Loading */
  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
      </div>
    );
  }

  /* Empty */
  if (campaigns.length === 0) {
    return (
      <div className="animate-app-fade-in rounded-2xl border border-slate-100 bg-white p-8 text-center">
        <Rocket className="mx-auto mb-3 h-7 w-7 text-slate-300" />
        <p className="text-sm font-medium text-slate-500">
          Noch keine Kampagnen erstellt
        </p>
        <p className="mt-1 text-xs text-slate-400">
          Kampagnen werden hier angezeigt, sobald sie vom Brain erstellt wurden.
        </p>
      </div>
    );
  }

  /* Computed summaries */
  const ACTIVE_STATUSES = ["PUBLISHED", "DEPLOYED"];
  const activeCampaigns = campaigns.filter((c) => ACTIVE_STATUSES.includes(c.status));
  const totalBudget = activeCampaigns.reduce((s, c) => s + c.monthlyBudget, 0);
  const weightedRoas =
    activeCampaigns.length > 0
      ? activeCampaigns.reduce((s, c) => s + c.roas7d * c.spend7d, 0) /
        (activeCampaigns.reduce((s, c) => s + c.spend7d, 0) || 1)
      : 0;

  const summaryCards = [
    {
      label: "Aktive Kampagnen",
      value: String(activeCampaigns.length),
      icon: Target,
      iconBg: "bg-emerald-50",
      iconColor: "text-emerald-600",
    },
    {
      label: "Gesamt-Budget",
      value: formatCurrency(totalBudget),
      icon: DollarSign,
      iconBg: "bg-indigo-50",
      iconColor: "text-indigo-600",
    },
    {
      label: "\u00D8 ROAS (7T)",
      value: `${formatNumber(weightedRoas, 2)}x`,
      icon: TrendingUp,
      iconBg: "bg-violet-50",
      iconColor: "text-violet-600",
    },
  ];

  return (
    <div className="animate-app-fade-in space-y-6">
      {/* ── Summary Cards ── */}
      <div className="grid gap-3 sm:grid-cols-3">
        {summaryCards.map((card, i) => (
          <div
            key={card.label}
            className={`animate-app-fade-in-up app-stagger-${i + 1} rounded-2xl border border-slate-100 bg-white p-6`}
          >
            <div className="flex items-start justify-between">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
                  {card.label}
                </p>
                <p className="mt-2 text-xl font-bold text-slate-900">{card.value}</p>
              </div>
              <div className={`flex h-9 w-9 items-center justify-center rounded-xl ${card.iconBg}`}>
                <card.icon className={`h-4 w-4 ${card.iconColor}`} />
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* ── Campaign Cards ── */}
      <div className="space-y-4">
        <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
          Kampagnen
        </p>

        {campaigns.map((campaign) => {
          const statusBadge = STATUS_STYLES[campaign.status] ?? STATUS_STYLES.DRAFT;
          const phaseConf = PHASE_CONFIG[campaign.phase] ?? PHASE_CONFIG.learning;
          const PhaseIcon = phaseConf.icon;
          const isExpanded = expandedId === campaign.id;
          const ads = totalAdCount(campaign.adSets);

          return (
            <div
              key={campaign.id}
              className="animate-app-fade-in-up rounded-2xl border border-slate-100 bg-white"
            >
              {/* Header */}
              <div className="p-6 pb-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-[13px] font-semibold text-slate-900">
                    {campaign.name}
                  </h3>
                  <span
                    className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-medium ${statusBadge.className}`}
                  >
                    {statusBadge.label}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-medium ${phaseConf.bgColor} ${phaseConf.color}`}
                  >
                    <PhaseIcon className={`h-3 w-3 ${phaseConf.iconColor}`} />
                    {phaseLabel(campaign.phase, campaign.daysSinceLaunch)}
                  </span>
                </div>
              </div>

              {/* KPI Row */}
              <div className="grid grid-cols-2 gap-3 p-6 pb-4 sm:grid-cols-4">
                {[
                  { label: "Spend 7T", value: formatCurrency(campaign.spend7d), icon: DollarSign },
                  {
                    label: "ROAS 7T",
                    value: `${formatNumber(campaign.roas7d, 2)}x`,
                    icon: TrendingUp,
                    valueClass:
                      campaign.roas7d > 2
                        ? "text-emerald-600"
                        : campaign.roas7d < 1
                          ? "text-red-600"
                          : "text-slate-900",
                  },
                  { label: "CPA 7T", value: formatCurrency(campaign.cpa7d), icon: BarChart3 },
                  {
                    label: "Conversions 7T",
                    value: formatNumber(campaign.conversions7d),
                    icon: ShoppingCart,
                  },
                ].map((kpi) => (
                  <div
                    key={kpi.label}
                    className="rounded-xl border border-slate-100 bg-slate-50/60 p-3"
                  >
                    <p className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
                      {kpi.label}
                    </p>
                    <p
                      className={`mt-1 text-sm font-bold ${
                        "valueClass" in kpi && kpi.valueClass
                          ? kpi.valueClass
                          : "text-slate-900"
                      }`}
                    >
                      {kpi.value}
                    </p>
                  </div>
                ))}
              </div>

              {/* Info Row */}
              <div className="flex flex-wrap items-center gap-2 px-6 pb-4">
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-medium text-slate-600">
                  <Target className="h-3 w-3" />
                  {OBJECTIVE_LABELS[campaign.objective] ?? campaign.objective}
                </span>
                {campaign.bidStrategy && (
                  <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-medium text-slate-600">
                    {BID_STRATEGY_LABELS[campaign.bidStrategy] ?? campaign.bidStrategy}
                  </span>
                )}
                {campaign.funnelStage && (
                  <span className="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-0.5 text-[10px] font-medium text-indigo-700">
                    {campaign.funnelStage}
                  </span>
                )}
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-medium text-slate-600">
                  <Users className="h-3 w-3" />
                  {ads} Ads in {campaign.adSets.length} Ad Sets
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-medium text-slate-600">
                  <Eye className="h-3 w-3" />
                  {formatNumber(campaign.impressions7d)} Impressions
                </span>
              </div>

              {/* Expandable Section Toggle */}
              <button
                onClick={() => setExpandedId(isExpanded ? null : campaign.id)}
                className="flex w-full items-center justify-between border-t border-slate-100 px-6 py-3 text-left transition-colors hover:bg-slate-50/50"
              >
                <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
                  <Brain className="h-3.5 w-3.5" />
                  KI-Entscheidungen
                </span>
                {isExpanded ? (
                  <ChevronUp className="h-4 w-4 text-slate-400" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-slate-400" />
                )}
              </button>

              {/* Expandable Content */}
              {isExpanded && (
                <div className="border-t border-slate-100 px-6 py-5 space-y-5">
                  {/* Last Intelligence */}
                  {campaign.lastIntelligence ? (
                    <div className="space-y-3">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
                        Letzte KI-Analyse
                      </p>
                      <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-4 space-y-2">
                        <p className="text-[12px] leading-relaxed text-slate-600">
                          {campaign.lastIntelligence.reasoning}
                        </p>
                        <div className="flex flex-wrap gap-2 pt-1">
                          <span className="rounded-full bg-white px-2.5 py-0.5 text-[10px] font-medium text-slate-600 border border-slate-200">
                            Ziel: {campaign.lastIntelligence.objective}
                          </span>
                          <span className="rounded-full bg-white px-2.5 py-0.5 text-[10px] font-medium text-slate-600 border border-slate-200">
                            Typ: {campaign.lastIntelligence.campaignType}
                          </span>
                          <span className="rounded-full bg-white px-2.5 py-0.5 text-[10px] font-medium text-slate-600 border border-slate-200">
                            Bidding: {campaign.lastIntelligence.bidStrategy}
                          </span>
                        </div>
                        <p className="text-[10px] text-slate-400">
                          {formatTimestamp(campaign.lastIntelligence.createdAt)}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <p className="text-[12px] text-slate-400">
                      Noch keine KI-Analyse vorhanden.
                    </p>
                  )}

                  {/* Recent Brain Actions */}
                  {campaign.recentActions.length > 0 && (
                    <div className="space-y-3">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
                        Letzte Aktionen
                      </p>
                      <div className="relative space-y-0">
                        {campaign.recentActions.slice(0, 5).map((action, idx) => (
                          <div key={action.id} className="flex gap-3">
                            {/* Timeline line */}
                            <div className="flex flex-col items-center">
                              <div className="h-2 w-2 rounded-full bg-indigo-400 mt-1.5 shrink-0" />
                              {idx < Math.min(campaign.recentActions.length, 5) - 1 && (
                                <div className="w-px flex-1 bg-slate-200" />
                              )}
                            </div>
                            <div className="pb-4 min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <p className="text-[12px] font-medium text-slate-700">
                                  {action.actionType.replace(/_/g, " ")}
                                </p>
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[9px] font-medium ${
                                    RISK_STYLES[action.riskLevel] ?? RISK_STYLES.LOW
                                  }`}
                                >
                                  {action.riskLevel}
                                </span>
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[9px] font-medium ${
                                    action.status === "EXECUTED"
                                      ? "bg-emerald-50 text-emerald-700"
                                      : action.status === "PENDING"
                                        ? "bg-amber-50 text-amber-700"
                                        : "bg-slate-100 text-slate-600"
                                  }`}
                                >
                                  {action.status}
                                </span>
                              </div>
                              <p className="mt-0.5 text-[11px] text-slate-500 leading-relaxed">
                                {action.reasoning}
                              </p>
                              <p className="mt-0.5 text-[10px] text-slate-400">
                                {formatTimestamp(action.createdAt)}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
