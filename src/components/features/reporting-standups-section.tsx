"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Loader2,
  Calendar,
  ChevronDown,
  ChevronUp,
  Sparkles,
  BarChart3,
  FileText,
} from "lucide-react";

interface StandupReport {
  id: string;
  date: string;
  content: string;
  metrics: Record<string, string | number> | null;
  createdAt: string;
}

interface ReportingStandupsSectionProps {
  clientId: string;
}

function formatDateGerman(dateStr: string): string {
  const date = new Date(dateStr);
  return date.toLocaleDateString("de-DE", {
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

function formatDateShort(dateStr: string): string {
  const date = new Date(dateStr);
  return date.toLocaleDateString("de-DE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

export function ReportingStandupsSection({
  clientId,
}: ReportingStandupsSectionProps) {
  const [reports, setReports] = useState<StandupReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const fetchReports = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/ai/daily-standup?clientId=${clientId}`
      );
      if (res.ok) {
        const data = await res.json();
        setReports(data.reports ?? []);
      }
    } catch {
      setError("Fehler beim Laden der Standups.");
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
      const res = await fetch("/api/ai/daily-standup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId }),
      });
      if (res.ok) {
        await fetchReports();
      } else {
        const data = await res.json();
        setError(data.error || "Fehler beim Generieren des Standups.");
      }
    } catch {
      setError("Verbindungsfehler. Bitte versuche es erneut.");
    } finally {
      setGenerating(false);
    }
  }

  const latestReport = reports[0] ?? null;
  const previousReports = reports.slice(1);

  if (loading) {
    return (
      <div className="animate-app-fade-in flex items-center justify-center py-16">
        <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
        <span className="ml-2 text-sm text-slate-400">
          Standups werden geladen...
        </span>
      </div>
    );
  }

  return (
    <div className="animate-app-fade-in space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <FileText className="h-4 w-4 text-slate-400" />
          <span className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
            Daily AI Standup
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
          Standup generieren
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
          <FileText className="mx-auto h-8 w-8 text-slate-300" />
          <p className="mt-3 text-sm font-medium text-slate-500">
            Noch kein Daily Standup generiert
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Generiere deinen ersten Standup, um tägliche KI-Berichte zu
            erhalten.
          </p>
        </div>
      )}

      {/* Latest standup */}
      {latestReport && (
        <div className="animate-app-fade-in-up rounded-2xl border border-slate-100 bg-white p-6">
          <div className="mb-4 flex items-center gap-2">
            <Calendar className="h-4 w-4 text-indigo-500" />
            <span className="text-sm font-semibold text-slate-900">
              {formatDateGerman(latestReport.date)}
            </span>
            <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-600">
              Aktuell
            </span>
          </div>

          <div className="whitespace-pre-line text-sm leading-relaxed text-slate-700">
            {latestReport.content}
          </div>

          {latestReport.metrics &&
            Object.keys(latestReport.metrics).length > 0 && (
              <div className="mt-5 grid gap-3 sm:grid-cols-3">
                {Object.entries(latestReport.metrics).map(([key, value]) => (
                  <div
                    key={key}
                    className="rounded-xl border border-slate-100 bg-slate-50 p-3"
                  >
                    <div className="flex items-center gap-1.5">
                      <BarChart3 className="h-3 w-3 text-slate-400" />
                      <span className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
                        {key}
                      </span>
                    </div>
                    <p className="mt-1 text-base font-bold text-slate-900">
                      {typeof value === "number"
                        ? value.toLocaleString("de-DE")
                        : value}
                    </p>
                  </div>
                ))}
              </div>
            )}
        </div>
      )}

      {/* Previous standups timeline */}
      {previousReports.length > 0 && (
        <div className="space-y-2">
          <span className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
            Vorherige Standups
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
                    <div className="flex items-center gap-2">
                      <Calendar className="h-3.5 w-3.5 text-slate-400" />
                      <span className="text-sm font-medium text-slate-700">
                        {formatDateShort(report.date)}
                      </span>
                    </div>
                    {isExpanded ? (
                      <ChevronUp className="h-4 w-4 text-slate-400" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-slate-400" />
                    )}
                  </button>
                  {isExpanded && (
                    <div className="border-t border-slate-100 px-5 py-4">
                      <div className="whitespace-pre-line text-sm leading-relaxed text-slate-700">
                        {report.content}
                      </div>
                      {report.metrics &&
                        Object.keys(report.metrics).length > 0 && (
                          <div className="mt-4 grid gap-2 sm:grid-cols-3">
                            {Object.entries(report.metrics).map(
                              ([key, value]) => (
                                <div
                                  key={key}
                                  className="rounded-lg border border-slate-100 bg-slate-50 p-2"
                                >
                                  <span className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
                                    {key}
                                  </span>
                                  <p className="text-sm font-bold text-slate-900">
                                    {typeof value === "number"
                                      ? value.toLocaleString("de-DE")
                                      : value}
                                  </p>
                                </div>
                              )
                            )}
                          </div>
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
