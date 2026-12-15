"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Loader2,
  ArrowRight,
  Layout,
  AlertTriangle,
  Lightbulb,
  Target,
  TrendingUp,
  Sparkles,
  RefreshCw,
} from "lucide-react";

// ---------------------------------------------------------------------------
// Types matching the actual API response from creative-suggestions.ts
// ---------------------------------------------------------------------------

interface Suggestion {
  type: string;
  priority: string;
  title: string;
  description: string;
  actionLabel: string;
  metadata?: Record<string, unknown>;
}

interface SuggestionsData {
  suggestions: Suggestion[];
  portfolioHealth: number;
  summary: string;
}

interface ReportingNextStepsSectionProps {
  clientId: string;
  onNavigateToCreatives?: () => void;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const TYPE_ICONS: Record<string, typeof Layout> = {
  missing_format: Layout,
  missing_funnel: Target,
  fatigue_alert: AlertTriangle,
  hook_idea: Lightbulb,
  test_idea: Lightbulb,
  scaling: TrendingUp,
  angle: RefreshCw,
  variation: Layout,
};

const PRIORITY_STYLES: Record<string, { bg: string; text: string; label: string }> = {
  high: { bg: "bg-red-50", text: "text-red-600", label: "Hoch" },
  medium: { bg: "bg-amber-50", text: "text-amber-600", label: "Mittel" },
  low: { bg: "bg-slate-100", text: "text-slate-500", label: "Niedrig" },
};

function getHealthColor(score: number): string {
  if (score >= 75) return "#10B981";
  if (score >= 50) return "#F59E0B";
  return "#EF4444";
}

function getHealthLabel(score: number): string {
  if (score >= 75) return "Gut";
  if (score >= 50) return "Ausbaufähig";
  return "Kritisch";
}

function CircularProgress({ value }: { value: number }) {
  const radius = 40;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (value / 100) * circumference;
  const color = getHealthColor(value);

  return (
    <div className="relative flex h-28 w-28 items-center justify-center">
      <svg className="h-28 w-28 -rotate-90" viewBox="0 0 100 100">
        <circle cx="50" cy="50" r={radius} fill="none" stroke="#F1F5F9" strokeWidth="8" />
        <circle
          cx="50"
          cy="50"
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-all duration-700"
        />
      </svg>
      <div className="absolute flex flex-col items-center">
        <span className="text-xl font-bold text-slate-900">{value}</span>
        <span className="text-[10px] font-medium text-slate-400">{getHealthLabel(value)}</span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function ReportingNextStepsSection({
  clientId,
  onNavigateToCreatives,
}: ReportingNextStepsSectionProps) {
  const [data, setData] = useState<SuggestionsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchSuggestions = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/creatives/suggestions?clientId=${clientId}`);
      if (!res.ok) throw new Error("API error");
      const result = await res.json();
      setData(result);
    } catch {
      setError("Fehler beim Laden der Vorschläge.");
    } finally {
      setLoading(false);
    }
  }, [clientId]);

  useEffect(() => {
    fetchSuggestions();
  }, [fetchSuggestions]);

  // Loading
  if (loading) {
    return (
      <div className="animate-app-fade-in flex items-center justify-center py-16">
        <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
        <span className="ml-2 text-sm text-slate-400">Vorschläge werden geladen...</span>
      </div>
    );
  }

  // Error
  if (error) {
    return (
      <div className="animate-app-fade-in flex flex-col items-center justify-center py-16 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 border border-red-100 mb-3">
          <AlertTriangle className="h-5 w-5 text-red-400" />
        </div>
        <p className="text-[13px] text-slate-500">{error}</p>
        <button
          onClick={fetchSuggestions}
          className="mt-3 text-[12px] font-medium text-indigo-600 hover:text-indigo-700 transition-colors"
        >
          Erneut versuchen
        </button>
      </div>
    );
  }

  if (!data) return null;

  const highPrio = data.suggestions.filter((s) => s.priority === "high");
  const medPrio = data.suggestions.filter((s) => s.priority === "medium");
  const lowPrio = data.suggestions.filter((s) => s.priority === "low");

  return (
    <div className="animate-app-fade-in space-y-6">
      {/* Top banner — cycle completed */}
      <div className="animate-app-fade-in-up rounded-2xl border border-indigo-100 bg-gradient-to-r from-indigo-50/70 to-violet-50/70 px-6 py-5">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-100">
              <svg className="h-4 w-4 text-indigo-600" viewBox="0 0 16 16" fill="none">
                <path d="M13.5 8A5.5 5.5 0 1 1 8 2.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                <path d="M8 1l2 1.5L8 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <div>
              <p className="text-[13px] font-semibold text-slate-900">
                Zyklus abgeschlossen
              </p>
              <p className="text-[11px] text-slate-500">
                {data.suggestions.length} Vorschläge basierend auf Performance-Daten & Brain-Learnings
              </p>
            </div>
          </div>
          <button
            onClick={() => onNavigateToCreatives?.()}
            className="shrink-0 inline-flex items-center gap-2 rounded-xl bg-orange-500 px-4 py-2 text-[12px] font-semibold text-white transition-colors hover:bg-orange-600 shadow-sm"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Neue Creatives
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Portfolio Health + Summary */}
      <div className="grid gap-6 lg:grid-cols-[auto_1fr]">
        <div className="animate-app-fade-in-up app-stagger-1 rounded-2xl border border-slate-100 bg-white p-6">
          <span className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
            Portfolio Health
          </span>
          <div className="mt-4 flex justify-center">
            <CircularProgress value={data.portfolioHealth} />
          </div>
        </div>

        <div className="animate-app-fade-in-up app-stagger-2 rounded-2xl border border-slate-100 bg-white p-6">
          <span className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
            Zusammenfassung
          </span>
          <p className="mt-3 text-[13px] leading-relaxed text-slate-600">
            {data.summary}
          </p>
          <div className="mt-4 flex items-center gap-4">
            {highPrio.length > 0 && (
              <div className="flex items-center gap-1.5">
                <div className="h-2 w-2 rounded-full bg-red-500" />
                <span className="text-[11px] font-medium text-slate-500">
                  {highPrio.length} dringend
                </span>
              </div>
            )}
            {medPrio.length > 0 && (
              <div className="flex items-center gap-1.5">
                <div className="h-2 w-2 rounded-full bg-amber-400" />
                <span className="text-[11px] font-medium text-slate-500">
                  {medPrio.length} empfohlen
                </span>
              </div>
            )}
            {lowPrio.length > 0 && (
              <div className="flex items-center gap-1.5">
                <div className="h-2 w-2 rounded-full bg-slate-300" />
                <span className="text-[11px] font-medium text-slate-500">
                  {lowPrio.length} optional
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Suggestions list */}
      {data.suggestions.length > 0 && (
        <div className="space-y-3">
          <span className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
            Vorschläge
          </span>
          <div className="space-y-2">
            {data.suggestions.map((suggestion, i) => {
              const IconComponent = TYPE_ICONS[suggestion.type] ?? Lightbulb;
              const priority = PRIORITY_STYLES[suggestion.priority] ?? PRIORITY_STYLES.low;

              return (
                <div
                  key={i}
                  className={`animate-app-fade-in-up app-stagger-${Math.min(i + 1, 5)} rounded-2xl border border-slate-100 bg-white p-4`}
                >
                  <div className="flex items-start gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-50">
                      <IconComponent className="h-4 w-4 text-slate-500" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-[13px] font-semibold text-slate-900">
                          {suggestion.title}
                        </span>
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${priority.bg} ${priority.text}`}>
                          {priority.label}
                        </span>
                      </div>
                      <p className="mt-1 text-[12px] leading-relaxed text-slate-500">
                        {suggestion.description}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Empty state */}
      {data.suggestions.length === 0 && (
        <div className="flex flex-col items-center justify-center py-12 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 border border-emerald-100 mb-3">
            <Sparkles className="h-5 w-5 text-emerald-500" />
          </div>
          <p className="text-[13px] font-medium text-slate-700">Alles optimal!</p>
          <p className="mt-1 text-[11px] text-slate-400">Keine offenen Vorschläge — dein Portfolio ist gut aufgestellt.</p>
        </div>
      )}

      {/* CTA — navigate back to Creatives */}
      <div className="animate-app-fade-in-up rounded-2xl border border-slate-100 bg-white p-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-[13px] font-semibold text-slate-900">
              Bereit für den nächsten Zyklus?
            </p>
            <p className="mt-1 text-[11px] text-slate-400">
              Nutze die Erkenntnisse und erstelle optimierte Creatives
            </p>
          </div>
          <button
            onClick={() => onNavigateToCreatives?.()}
            className="inline-flex items-center gap-2 rounded-xl bg-orange-500 px-5 py-2.5 text-[12px] font-semibold text-white transition-colors hover:bg-orange-600 shadow-sm"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Neue Creatives erstellen
          </button>
        </div>
      </div>
    </div>
  );
}
