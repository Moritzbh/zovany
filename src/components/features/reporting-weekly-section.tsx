"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Loader2,
  Sparkles,
  TrendingUp,
  DollarSign,
  MousePointer,
  ShoppingCart,
  BarChart3,
  CheckCircle2,
  Lightbulb,
  ChevronDown,
  ChevronUp,
  CalendarDays,
} from "lucide-react";

interface WeeklyReport {
  id: string;
  weekStart: string;
  weekEnd: string;
  roasAvg: number;
  cpaAvg: number;
  ctrAvg: number;
  totalSpend: number;
  totalConversions: number;
  keyLearnings: string[];
  recommendations: string[];
  clientName: string;
}

interface ReportingWeeklySectionProps {
  clientId: string;
}

function getWeekNumber(dateStr: string): number {
  const date = new Date(dateStr);
  const startOfYear = new Date(date.getFullYear(), 0, 1);
  const daysSinceStart = Math.floor(
    (date.getTime() - startOfYear.getTime()) / 86400000
  );
  return Math.ceil((daysSinceStart + startOfYear.getDay() + 1) / 7);
}

function formatDateRangeGerman(start: string, end: string): string {
  const s = new Date(start);
  const e = new Date(end);
  return `${s.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" })} – ${e.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" })}`;
}

function formatCurrency(value: number): string {
  return value.toLocaleString("de-DE", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 2,
  });
}

function formatNumber(value: number, decimals = 2): string {
  return value.toLocaleString("de-DE", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function ReportingWeeklySection({
  clientId,
}: ReportingWeeklySectionProps) {
  const [reports, setReports] = useState<WeeklyReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const fetchReports = useCallback(async () => {
    try {
      const res = await fetch(`/api/auswertung?clientId=${clientId}`);
      if (res.ok) {
        const data = await res.json();
        setReports(data.weeklyReports ?? []);
      }
    } catch {
      setError("Fehler beim Laden der Wochenberichte.");
    } finally {
      setLoading(false);
    }
  }, [clientId]);

  useEffect(() => {
    fetchReports();
  }, [fetchReports]);

  async function handleGenerate() {
    setGenerating(true);
    setError("");
    try {
      const res = await fetch("/api/ai/weekly-insight", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId }),
      });
      if (res.ok) {
        await fetchReports();
      } else {
        const data = await res.json();
        setError(data.error || "Fehler beim Generieren des Wochenberichts.");
      }
    } catch {
      setError("Verbindungsfehler. Bitte versuche es erneut.");
    } finally {
      setGenerating(false);
    }
  }

  const latestReport = reports[0] ?? null;
  const previousReports = reports.slice(1);

  const kpiCards = latestReport
    ? [
        {
          label: "ROAS",
          value: `${formatNumber(latestReport.roasAvg)}x`,
          icon: TrendingUp,
          iconBg: "bg-indigo-50",
          iconColor: "text-indigo-600",
        },
        {
          label: "CPA",
          value: formatCurrency(latestReport.cpaAvg),
          icon: DollarSign,
          iconBg: "bg-emerald-50",
          iconColor: "text-emerald-600",
        },
        {
          label: "CTR",
          value: `${formatNumber(latestReport.ctrAvg)}%`,
          icon: MousePointer,
          iconBg: "bg-blue-50",
          iconColor: "text-blue-600",
        },
        {
          label: "Ausgaben",
          value: formatCurrency(latestReport.totalSpend),
          icon: BarChart3,
          iconBg: "bg-amber-50",
          iconColor: "text-amber-600",
        },
        {
          label: "Conversions",
          value: latestReport.totalConversions.toLocaleString("de-DE"),
          icon: ShoppingCart,
          iconBg: "bg-violet-50",
          iconColor: "text-violet-600",
        },
      ]
    : [];

  if (loading) {
    return (
      <div className="animate-app-fade-in flex items-center justify-center py-16">
        <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
        <span className="ml-2 text-sm text-slate-400">
          Wochenberichte werden geladen...
        </span>
      </div>
    );
  }

  return (
    <div className="animate-app-fade-in space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <CalendarDays className="h-4 w-4 text-slate-400" />
          <span className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
            Weekly Insights
          </span>
        </div>
        <button
          onClick={handleGenerate}
          disabled={generating}
          className="inline-flex items-center gap-2 rounded-xl bg-orange-500 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-orange-600 disabled:opacity-60"
        >
          {generating ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Sparkles className="h-4 w-4" />
          )}
          Wochenbericht generieren
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-600">
          {error}
        </div>
      )}

      {/* Empty state */}
      {!latestReport && !error && (
        <div className="animate-app-fade-in-up rounded-2xl border border-slate-100 bg-white px-6 py-12 text-center">
          <CalendarDays className="mx-auto h-8 w-8 text-slate-300" />
          <p className="mt-3 text-sm font-medium text-slate-500">
            Noch keine Wochenberichte vorhanden
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Generiere deinen ersten Wochenbericht, um wöchentliche Insights zu
            erhalten.
          </p>
        </div>
      )}

      {/* Latest week */}
      {latestReport && (
        <div className="animate-app-fade-in-up space-y-5">
          {/* Week label */}
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-slate-900">
              KW {getWeekNumber(latestReport.weekStart)} (
              {formatDateRangeGerman(
                latestReport.weekStart,
                latestReport.weekEnd
              )}
              )
            </span>
            <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-600">
              Aktuell
            </span>
          </div>

          {/* KPI row */}
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {kpiCards.map((kpi, i) => (
              <div
                key={kpi.label}
                className={`animate-app-fade-in-up app-stagger-${i + 1} rounded-2xl border border-slate-100 bg-white p-4`}
              >
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
                      {kpi.label}
                    </p>
                    <p className="mt-1.5 text-lg font-bold text-slate-900">
                      {kpi.value}
                    </p>
                  </div>
                  <div
                    className={`flex h-8 w-8 items-center justify-center rounded-lg ${kpi.iconBg}`}
                  >
                    <kpi.icon className={`h-3.5 w-3.5 ${kpi.iconColor}`} />
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Key Learnings */}
          {latestReport.keyLearnings?.length > 0 && (
            <div className="rounded-2xl border border-slate-100 bg-white p-5">
              <span className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
                Key Learnings
              </span>
              <ul className="mt-3 space-y-2.5">
                {latestReport.keyLearnings.map((learning, i) => (
                  <li key={i} className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                    <span className="text-sm leading-relaxed text-slate-700">
                      {learning}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Recommendations */}
          {latestReport.recommendations?.length > 0 && (
            <div className="rounded-2xl border border-slate-100 bg-white p-5">
              <span className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
                Empfehlungen
              </span>
              <ul className="mt-3 space-y-2.5">
                {latestReport.recommendations.map((rec, i) => (
                  <li key={i} className="flex items-start gap-2.5">
                    <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-indigo-500" />
                    <span className="text-sm leading-relaxed text-slate-700">
                      {rec}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Previous weeks accordion */}
      {previousReports.length > 0 && (
        <div className="space-y-2">
          <span className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
            Vorherige Wochen
          </span>
          <div className="space-y-2">
            {previousReports.map((report) => {
              const isExpanded = expandedId === report.id;
              return (
                <div
                  key={report.id}
                  className="animate-app-fade-in-up rounded-2xl border border-slate-100 bg-white transition-all"
                >
                  <button
                    onClick={() =>
                      setExpandedId(isExpanded ? null : report.id)
                    }
                    className="flex w-full items-center justify-between px-5 py-4 text-left"
                  >
                    <span className="text-sm font-medium text-slate-700">
                      KW {getWeekNumber(report.weekStart)} (
                      {formatDateRangeGerman(report.weekStart, report.weekEnd)})
                    </span>
                    {isExpanded ? (
                      <ChevronUp className="h-4 w-4 text-slate-400" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-slate-400" />
                    )}
                  </button>
                  {isExpanded && (
                    <div className="border-t border-slate-100 px-5 py-4 space-y-4">
                      {/* Mini KPIs */}
                      <div className="grid gap-2 sm:grid-cols-5">
                        {[
                          { label: "ROAS", value: `${formatNumber(report.roasAvg)}x` },
                          { label: "CPA", value: formatCurrency(report.cpaAvg) },
                          { label: "CTR", value: `${formatNumber(report.ctrAvg)}%` },
                          { label: "Ausgaben", value: formatCurrency(report.totalSpend) },
                          { label: "Conversions", value: report.totalConversions.toLocaleString("de-DE") },
                        ].map((kpi) => (
                          <div
                            key={kpi.label}
                            className="rounded-lg border border-slate-100 bg-slate-50 p-2"
                          >
                            <span className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
                              {kpi.label}
                            </span>
                            <p className="text-sm font-bold text-slate-900">
                              {kpi.value}
                            </p>
                          </div>
                        ))}
                      </div>

                      {/* Learnings */}
                      {report.keyLearnings?.length > 0 && (
                        <ul className="space-y-1.5">
                          {report.keyLearnings.map((l, i) => (
                            <li key={i} className="flex items-start gap-2">
                              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                              <span className="text-sm text-slate-600">{l}</span>
                            </li>
                          ))}
                        </ul>
                      )}

                      {/* Recommendations */}
                      {report.recommendations?.length > 0 && (
                        <ul className="space-y-1.5">
                          {report.recommendations.map((r, i) => (
                            <li key={i} className="flex items-start gap-2">
                              <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-500" />
                              <span className="text-sm text-slate-600">{r}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
