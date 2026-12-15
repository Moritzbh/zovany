"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Brain,
  Globe,
  ShieldCheck,
  Rocket,
  Image,
  AlertTriangle,
  Activity,
  ChevronDown,
  ChevronUp,
  ExternalLink,
} from "lucide-react";

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

interface SystemEvent {
  id: string;
  type: string;
  category: "brain" | "meta" | "approval" | "campaign" | "creative" | "error";
  title: string;
  description: string;
  severity: "info" | "success" | "warning" | "error";
  timestamp: string;
  metadata?: Record<string, unknown>;
}

interface ActivityTickerProps {
  clientId: string;
  onNavigate?: (phase: string) => void;
}

/* ------------------------------------------------------------------ */
/*  Constants                                                          */
/* ------------------------------------------------------------------ */

const CATEGORY_ICONS: Record<SystemEvent["category"], React.ElementType> = {
  brain: Brain,
  meta: Globe,
  approval: ShieldCheck,
  campaign: Rocket,
  creative: Image,
  error: AlertTriangle,
};

const SEVERITY_COLORS: Record<SystemEvent["severity"], string> = {
  info: "bg-slate-400",
  success: "bg-emerald-500",
  warning: "bg-amber-500",
  error: "bg-red-500",
};

const CATEGORY_BADGE: Record<SystemEvent["category"], { label: string; className: string }> = {
  brain: { label: "Brain", className: "bg-violet-50 text-violet-600" },
  meta: { label: "Meta", className: "bg-blue-50 text-blue-600" },
  approval: { label: "Freigabe", className: "bg-amber-50 text-amber-600" },
  campaign: { label: "Kampagne", className: "bg-emerald-50 text-emerald-600" },
  creative: { label: "Creative", className: "bg-indigo-50 text-indigo-600" },
  error: { label: "Fehler", className: "bg-red-50 text-red-600" },
};

/** Map event category → dashboard tab for navigation */
const CATEGORY_TAB_MAP: Record<SystemEvent["category"], string> = {
  brain: "auswertung",
  meta: "einstellungen",
  approval: "kampagnen",
  campaign: "auswertung",
  creative: "creatives",
  error: "auswertung",
};

const REFRESH_INTERVAL = 15_000; // 15s — faster than full feed
const MAX_TICKER_ITEMS = 8;

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return "Gerade eben";
  if (mins < 60) return `vor ${mins} Min.`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `vor ${hours} Std.`;
  return `vor ${Math.floor(hours / 24)} Tagen`;
}

/* ------------------------------------------------------------------ */
/*  Component                                                          */
/* ------------------------------------------------------------------ */

export function ActivityTicker({ clientId, onNavigate }: ActivityTickerProps) {
  const [events, setEvents] = useState<SystemEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [hasNew, setHasNew] = useState(false);

  const fetchEvents = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/clients/${clientId}/events?limit=${MAX_TICKER_ITEMS}`
      );
      if (!res.ok) return;
      const json = await res.json();
      // API returns { events: [...], total, limit, filter } or a raw array
      const data: SystemEvent[] = Array.isArray(json) ? json : (json.events ?? []);

      // Detect new events since last fetch
      if (events.length > 0 && data.length > 0 && data[0].id !== events[0]?.id) {
        setHasNew(true);
        setTimeout(() => setHasNew(false), 3000);
      }

      setEvents(data);
    } catch {
      // Silent — ticker is non-critical
    } finally {
      setLoading(false);
    }
  }, [clientId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    fetchEvents();
    const interval = setInterval(fetchEvents, REFRESH_INTERVAL);
    return () => clearInterval(interval);
  }, [fetchEvents]);

  // Don't show if no events yet or still loading initial
  if (loading && events.length === 0) return null;
  if (events.length === 0) return null;

  const visibleEvents = expanded ? events : events.slice(0, 3);
  const hasMore = events.length > 3;

  // Summary counts by category
  const categoryCounts = events.reduce((acc, e) => {
    acc[e.category] = (acc[e.category] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  const errorCount = events.filter((e) => e.severity === "error").length;
  const approvalCount = events.filter((e) => e.category === "approval").length;

  return (
    <div className="animate-app-fade-in rounded-2xl border border-slate-100 bg-white overflow-hidden">
      {/* Header — always visible */}
      <button
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between px-4 py-3 text-left transition-colors hover:bg-slate-50/50"
      >
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-50">
            <Activity className="h-4 w-4 text-slate-500" />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[13px] font-semibold text-slate-700">
              Letzte Handlungen
            </span>
            {/* Live badge */}
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-600">
              <span className="relative flex h-1.5 w-1.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-500" />
              </span>
              Live
            </span>
            {/* New event flash */}
            {hasNew && (
              <span className="animate-app-fade-in rounded-full bg-orange-50 px-2 py-0.5 text-[10px] font-semibold text-orange-600">
                Neu
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-3">
          {/* Quick category pills */}
          <div className="hidden sm:flex items-center gap-1.5">
            {errorCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-medium text-red-600">
                <AlertTriangle className="h-2.5 w-2.5" />
                {errorCount}
              </span>
            )}
            {approvalCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-600">
                <ShieldCheck className="h-2.5 w-2.5" />
                {approvalCount}
              </span>
            )}
            <span className="text-[11px] text-slate-400">
              {events.length} Ereignisse
            </span>
          </div>

          {expanded ? (
            <ChevronUp className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          )}
        </div>
      </button>

      {/* Collapsed preview — show latest 3 as compact one-liners */}
      {!expanded && (
        <div className="border-t border-slate-50 px-4 py-2">
          <div className="flex flex-col gap-1">
            {events.slice(0, 3).map((event) => {
              const Icon = CATEGORY_ICONS[event.category];
              const dotColor = SEVERITY_COLORS[event.severity];
              return (
                <button
                  key={event.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    onNavigate?.(CATEGORY_TAB_MAP[event.category]);
                  }}
                  className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-slate-50 group"
                >
                  <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotColor}`} />
                  <Icon className="h-3 w-3 shrink-0 text-slate-400" />
                  <span className="text-[12px] text-slate-600 truncate flex-1">
                    {event.title}
                  </span>
                  <span className="shrink-0 text-[10px] text-slate-400">
                    {relativeTime(event.timestamp)}
                  </span>
                  <ExternalLink className="h-3 w-3 shrink-0 text-slate-300 opacity-0 group-hover:opacity-100 transition-opacity" />
                </button>
              );
            })}
          </div>
          {hasMore && (
            <button
              onClick={() => setExpanded(true)}
              className="mt-1 text-[11px] font-medium text-slate-400 hover:text-slate-600 transition-colors"
            >
              + {events.length - 3} weitere anzeigen
            </button>
          )}
        </div>
      )}

      {/* Expanded — full event list */}
      {expanded && (
        <div className="border-t border-slate-100 animate-app-fade-in">
          {/* Category filter pills */}
          <div className="flex items-center gap-1.5 px-4 py-2.5 border-b border-slate-50">
            {Object.entries(categoryCounts).map(([cat, count]) => {
              const badge = CATEGORY_BADGE[cat as SystemEvent["category"]];
              if (!badge) return null;
              return (
                <span
                  key={cat}
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${badge.className}`}
                >
                  {badge.label}
                  <span className="font-semibold">{count}</span>
                </span>
              );
            })}
          </div>

          {/* Event rows */}
          <div className="divide-y divide-slate-50">
            {visibleEvents.map((event) => {
              const Icon = CATEGORY_ICONS[event.category];
              const dotColor = SEVERITY_COLORS[event.severity];
              const badge = CATEGORY_BADGE[event.category];

              return (
                <button
                  key={event.id}
                  onClick={() => onNavigate?.(CATEGORY_TAB_MAP[event.category])}
                  className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-slate-50/60 group"
                >
                  <span className={`mt-[7px] h-2 w-2 shrink-0 rounded-full ${dotColor}`} />
                  <Icon className="mt-0.5 h-4 w-4 shrink-0 text-slate-400 group-hover:text-slate-500 transition-colors" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[12px] font-medium text-slate-700 truncate">
                        {event.title}
                      </span>
                      <span className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-medium ${badge.className}`}>
                        {badge.label}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-400 line-clamp-1">
                      {event.description}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[10px] text-slate-400 whitespace-nowrap">
                      {relativeTime(event.timestamp)}
                    </span>
                    <ExternalLink className="h-3 w-3 text-slate-300 opacity-0 group-hover:opacity-100 transition-opacity" />
                  </div>
                </button>
              );
            })}
          </div>

          {/* Footer link to full activity feed */}
          <div className="border-t border-slate-100 px-4 py-2.5">
            <button
              onClick={() => onNavigate?.("auswertung")}
              className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-400 hover:text-slate-600 transition-colors"
            >
              Alle Ereignisse in der Auswertung ansehen
              <ExternalLink className="h-3 w-3" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
