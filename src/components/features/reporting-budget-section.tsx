"use client";

import { useEffect, useState, useCallback } from "react";
import {
  Loader2,
  AlertCircle,
  Wallet,
  TrendingUp,
  TrendingDown,
  CheckCircle2,
  CalendarDays,
  DollarSign,
  Target,
  Clock,
} from "lucide-react";
import { toast } from "sonner";

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

interface DailySpendEntry {
  date: string;
  spend: number;
  ideal: number;
}

interface CampaignBudget {
  id: string;
  name: string;
  status: string;
  dailyBudget: number;
  spentThisMonth: number;
  funnelStage: string | null;
}

interface BudgetPacing {
  monthlyBudget: number;
  spentThisMonth: number;
  remaining: number;
  daysInMonth: number;
  daysPassed: number;
  daysRemaining: number;
  idealDailySpend: number;
  actualDailyAvg: number;
  pacingStatus: "on_track" | "underpacing" | "overpacing";
  pacingPct: number;
  dailySpend: DailySpendEntry[];
  perCampaign: CampaignBudget[];
}

/* ------------------------------------------------------------------ */
/*  Constants                                                          */
/* ------------------------------------------------------------------ */

const STATUS_STYLES: Record<string, { label: string; className: string }> = {
  PUBLISHED: { label: "Aktiv", className: "bg-emerald-50 text-emerald-700" },
  PAUSED: { label: "Pausiert", className: "bg-amber-50 text-amber-700" },
  DRAFT: { label: "Entwurf", className: "bg-slate-100 text-slate-600" },
};

const PACING_CONFIG: Record<
  string,
  { label: string; color: string; icon: typeof CheckCircle2; barColor: string }
> = {
  on_track: {
    label: "On Track",
    color: "text-emerald-600",
    icon: CheckCircle2,
    barColor: "from-emerald-400 to-emerald-500",
  },
  underpacing: {
    label: "Unterpacing",
    color: "text-amber-600",
    icon: TrendingDown,
    barColor: "from-amber-400 to-amber-500",
  },
  overpacing: {
    label: "Overpacing",
    color: "text-red-600",
    icon: TrendingUp,
    barColor: "from-red-400 to-red-500",
  },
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

function pacingText(status: string, pct: number): string {
  switch (status) {
    case "underpacing":
      return `Unterpacing — ${Math.abs(Math.round(pct))}% unter Plan`;
    case "overpacing":
      return `Overpacing — ${Math.abs(Math.round(pct))}% über Plan`;
    default:
      return "On Track";
  }
}

/* ------------------------------------------------------------------ */
/*  Component                                                          */
/* ------------------------------------------------------------------ */

export function ReportingBudgetSection({ clientId }: { clientId: string }) {
  const [data, setData] = useState<BudgetPacing | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchData = useCallback(async () => {
    try {
      const res = await fetch(`/api/clients/${clientId}/budget-pacing`);
      if (!res.ok) throw new Error();
      const payload: BudgetPacing = await res.json();
      setData(payload);
    } catch {
      toast.error("Fehler beim Laden der Budget-Daten");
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

  /* No data or zero budget */
  if (!data || data.monthlyBudget === 0) {
    return (
      <div className="animate-app-fade-in rounded-2xl border border-slate-100 bg-white p-8 text-center">
        <Wallet className="mx-auto mb-3 h-7 w-7 text-slate-300" />
        <p className="text-sm font-medium text-slate-500">
          Noch kein Budget konfiguriert
        </p>
        <p className="mt-1 text-xs text-slate-400">
          Budget wird angezeigt, sobald Kampagnen mit Budget erstellt wurden.
        </p>
      </div>
    );
  }

  const pacing = PACING_CONFIG[data.pacingStatus] ?? PACING_CONFIG.on_track;
  const PacingIcon = pacing.icon;
  const spentPct = Math.min((data.spentThisMonth / data.monthlyBudget) * 100, 100);

  /* Find max spend for chart scaling */
  const maxSpend = Math.max(
    ...data.dailySpend.map((d) => Math.max(d.spend, d.ideal)),
    1
  );

  return (
    <div className="animate-app-fade-in space-y-6">
      {/* ── Budget Overview Bar ── */}
      <div className="animate-app-fade-in-up app-stagger-1 rounded-2xl border border-slate-100 bg-white p-6">
        <div className="flex items-center justify-between mb-3">
          <p className="text-[13px] font-semibold text-slate-900">
            Ausgegeben: {formatCurrency(data.spentThisMonth)}
          </p>
          <p className="text-[13px] font-semibold text-slate-900">
            Budget: {formatCurrency(data.monthlyBudget)}
          </p>
        </div>

        {/* Progress bar */}
        <div className="h-4 w-full overflow-hidden rounded-full bg-slate-100">
          <div
            className={`h-full rounded-full bg-gradient-to-r ${pacing.barColor} transition-all duration-700`}
            style={{ width: `${spentPct}%` }}
          />
        </div>

        {/* Pacing status */}
        <div className="mt-3 flex items-center gap-1.5">
          <PacingIcon className={`h-4 w-4 ${pacing.color}`} />
          <p className={`text-[12px] font-medium ${pacing.color}`}>
            {pacingText(data.pacingStatus, data.pacingPct)}
          </p>
        </div>
      </div>

      {/* ── Key Metrics Row ── */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: "Monatsbudget",
            value: formatCurrency(data.monthlyBudget),
            icon: Wallet,
            iconBg: "bg-indigo-50",
            iconColor: "text-indigo-600",
          },
          {
            label: "Tagesbudget Ideal",
            value: formatCurrency(data.idealDailySpend),
            icon: Target,
            iconBg: "bg-emerald-50",
            iconColor: "text-emerald-600",
          },
          {
            label: "Tagesbudget Ist",
            value: formatCurrency(data.actualDailyAvg),
            icon: DollarSign,
            iconBg: "bg-amber-50",
            iconColor: "text-amber-600",
          },
          {
            label: "Verbleibend",
            value: `${formatCurrency(data.remaining)}`,
            sublabel: `${data.daysRemaining} Tage`,
            icon: Clock,
            iconBg: "bg-violet-50",
            iconColor: "text-violet-600",
          },
        ].map((card, i) => (
          <div
            key={card.label}
            className={`animate-app-fade-in-up app-stagger-${i + 1} rounded-2xl border border-slate-100 bg-white p-6`}
          >
            <div className="flex items-start justify-between">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
                  {card.label}
                </p>
                <p className="mt-2 text-lg font-bold text-slate-900">{card.value}</p>
                {"sublabel" in card && card.sublabel && (
                  <p className="mt-0.5 text-[11px] text-slate-400">{card.sublabel}</p>
                )}
              </div>
              <div className={`flex h-9 w-9 items-center justify-center rounded-xl ${card.iconBg}`}>
                <card.icon className={`h-4 w-4 ${card.iconColor}`} />
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* ── Daily Spend Chart (CSS bar chart) ── */}
      {data.dailySpend.length > 0 && (
        <div className="animate-app-fade-in-up rounded-2xl border border-slate-100 bg-white p-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400 mb-4">
            Tagesausgaben
          </p>

          <div className="relative">
            {/* Ideal line indicator */}
            {data.dailySpend.length > 0 && (
              <div
                className="absolute left-0 right-0 border-t-2 border-dashed border-slate-300 pointer-events-none z-10"
                style={{
                  bottom: `${(data.idealDailySpend / maxSpend) * 100}%`,
                }}
              >
                <span className="absolute -top-4 right-0 text-[9px] font-medium text-slate-400">
                  Ideal: {formatCurrency(data.idealDailySpend)}
                </span>
              </div>
            )}

            {/* Bars */}
            <div className="flex items-end gap-[2px]" style={{ height: "160px" }}>
              {data.dailySpend.map((day, idx) => {
                const barH = (day.spend / maxSpend) * 100;
                const dayNum = new Date(day.date).getDate();
                return (
                  <div
                    key={day.date}
                    className="group relative flex flex-1 flex-col items-center justify-end"
                    style={{ height: "100%" }}
                  >
                    {/* Tooltip */}
                    <div className="pointer-events-none absolute -top-10 left-1/2 -translate-x-1/2 opacity-0 group-hover:opacity-100 transition-opacity z-20 whitespace-nowrap rounded-lg bg-slate-800 px-2 py-1 text-[10px] text-white shadow-sm">
                      {formatCurrency(day.spend)}
                    </div>
                    {/* Bar */}
                    <div
                      className="w-full rounded-t bg-indigo-500 transition-all hover:bg-indigo-600"
                      style={{
                        height: `${Math.max(barH, 1)}%`,
                        minHeight: "2px",
                      }}
                    />
                    {/* X label (show every few days) */}
                    {(idx === 0 ||
                      idx === data.dailySpend.length - 1 ||
                      dayNum % 5 === 0) && (
                      <span className="mt-1 text-[9px] text-slate-400">{dayNum}</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ── Per-Campaign Breakdown ── */}
      {data.perCampaign.length > 0 && (
        <div className="animate-app-fade-in-up space-y-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
            Budget pro Kampagne
          </p>

          <div className="space-y-2">
            {data.perCampaign.map((campaign) => {
              const statusBadge = STATUS_STYLES[campaign.status] ?? STATUS_STYLES.DRAFT;
              const proportionalBudget =
                campaign.dailyBudget * data.daysInMonth;
              const progressPct =
                proportionalBudget > 0
                  ? Math.min(
                      (campaign.spentThisMonth / proportionalBudget) * 100,
                      100
                    )
                  : 0;

              return (
                <div
                  key={campaign.id}
                  className="rounded-2xl border border-slate-100 bg-white p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2 min-w-0">
                      <h4 className="text-[13px] font-semibold text-slate-900 truncate">
                        {campaign.name}
                      </h4>
                      <span
                        className={`shrink-0 inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-medium ${statusBadge.className}`}
                      >
                        {statusBadge.label}
                      </span>
                      {campaign.funnelStage && (
                        <span className="shrink-0 inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-0.5 text-[10px] font-medium text-indigo-700">
                          {campaign.funnelStage}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-4 text-[12px] text-slate-500">
                      <span>
                        <span className="font-medium text-slate-700">
                          {formatCurrency(campaign.dailyBudget)}
                        </span>{" "}
                        / Tag
                      </span>
                      <span>
                        <span className="font-medium text-slate-700">
                          {formatCurrency(campaign.spentThisMonth)}
                        </span>{" "}
                        ausgegeben
                      </span>
                    </div>
                  </div>

                  {/* Progress bar */}
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-indigo-500 transition-all duration-500"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                  <p className="mt-1.5 text-[10px] text-slate-400">
                    {Math.round(progressPct)}% von {formatCurrency(proportionalBudget)} Monatsbudget
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
