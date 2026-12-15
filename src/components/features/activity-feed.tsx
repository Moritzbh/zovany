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
  ChevronRight,
  ArrowRight,
} from "lucide-react";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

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

type CategoryFilter = "all" | SystemEvent["category"];

interface ActivityFeedProps {
  clientId: string;
  compact?: boolean;
  maxItems?: number;
}

interface ActivityFeedWidgetProps {
  clientId: string;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const CATEGORY_FILTERS: { key: CategoryFilter; label: string }[] = [
  { key: "all", label: "Alle" },
  { key: "brain", label: "Brain" },
  { key: "meta", label: "Meta" },
  { key: "approval", label: "Freigaben" },
  { key: "campaign", label: "Kampagnen" },
  { key: "error", label: "Fehler" },
];

const CATEGORY_ICONS: Record<SystemEvent["category"], React.ElementType> = {
  brain: Brain,
  meta: Globe,
  approval: ShieldCheck,
  campaign: Rocket,
  creative: Image,
  error: AlertTriangle,
};

const SEVERITY_DOT: Record<SystemEvent["severity"], string> = {
  info: "bg-slate-400",
  success: "bg-emerald-500",
  warning: "bg-amber-500",
  error: "bg-red-500",
};

const REFRESH_INTERVAL = 30_000;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatRelativeTime(iso: string): string {
  const now = Date.now();
  const then = new Date(iso).getTime();
  const diffMs = now - then;
  const diffMin = Math.floor(diffMs / 60_000);
  const diffHrs = Math.floor(diffMs / 3_600_000);

  if (diffMin < 1) return "Gerade eben";
  if (diffMin < 60) return `vor ${diffMin} Min.`;
  if (diffHrs < 24) return `vor ${diffHrs} Std.`;

  const date = new Date(iso);
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);

  if (date.toDateString() === yesterday.toDateString()) {
    return `Gestern ${date.getHours().toString().padStart(2, "0")}:${date.getMinutes().toString().padStart(2, "0")}`;
  }

  return `${date.getDate().toString().padStart(2, "0")}.${(date.getMonth() + 1).toString().padStart(2, "0")}.${date.getFullYear()}`;
}

function categoryLabel(category: SystemEvent["category"]): string {
  const map: Record<SystemEvent["category"], string> = {
    brain: "Brain",
    meta: "Meta",
    approval: "Freigabe",
    campaign: "Kampagne",
    creative: "Creative",
    error: "Fehler",
  };
  return map[category];
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function SkeletonRows({ count }: { count: number }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="flex items-start gap-3 px-4 py-3">
          <div className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-slate-200 animate-pulse" />
          <div className="flex-1 space-y-2">
            <div className="h-3.5 w-3/5 rounded bg-slate-100 animate-pulse" />
            <div className="h-3 w-4/5 rounded bg-slate-50 animate-pulse" />
          </div>
          <div className="h-3 w-16 rounded bg-slate-100 animate-pulse" />
        </div>
      ))}
    </div>
  );
}

function EventRow({
  event,
  compact,
}: {
  event: SystemEvent;
  compact: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const Icon = CATEGORY_ICONS[event.category];
  const dotColor = SEVERITY_DOT[event.severity];
  const metadataEntries = event.metadata
    ? Object.entries(event.metadata)
    : [];

  return (
    <button
      type="button"
      onClick={() => setExpanded((v) => !v)}
      className="w-full text-left px-4 py-3 hover:bg-slate-50/60 transition-colors group"
    >
      <div className="flex items-start gap-3">
        {/* Severity dot */}
        <span
          className={`mt-[7px] h-2 w-2 shrink-0 rounded-full ${dotColor}`}
        />

        {/* Icon */}
        <Icon className="mt-0.5 h-4 w-4 shrink-0 text-slate-400 group-hover:text-slate-500 transition-colors" />

        {/* Content */}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium text-slate-700 truncate">
              {event.title}
            </span>
            {expanded ? (
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-300" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-300 opacity-0 group-hover:opacity-100 transition-opacity" />
            )}
          </div>

          {/* Description (truncated in compact) */}
          {!expanded && event.description && (
            <p
              className={`mt-0.5 text-xs text-slate-400 ${compact ? "truncate" : "line-clamp-2"}`}
            >
              {event.description}
            </p>
          )}

          {/* Expanded details */}
          {expanded && (
            <div className="mt-2 space-y-2 animate-app-fade-in">
              <p className="text-xs text-slate-500 leading-relaxed">
                {event.description}
              </p>

              <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
                {categoryLabel(event.category)}
              </span>

              {metadataEntries.length > 0 && (
                <div className="mt-1 rounded-lg border border-slate-100 bg-slate-50/50 p-3">
                  <dl className="space-y-1">
                    {metadataEntries.map(([key, value]) => (
                      <div key={key} className="flex gap-2 text-xs">
                        <dt className="font-medium text-slate-500 shrink-0">
                          {key}:
                        </dt>
                        <dd className="text-slate-400 truncate">
                          {String(value)}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Timestamp */}
        <span className="mt-0.5 shrink-0 text-[11px] text-slate-400 whitespace-nowrap">
          {formatRelativeTime(event.timestamp)}
        </span>
      </div>
    </button>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export function ActivityFeed({
  clientId,
  compact = false,
  maxItems = 30,
}: ActivityFeedProps) {
  const [events, setEvents] = useState<SystemEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<CategoryFilter>("all");
  const [autoRefreshActive, setAutoRefreshActive] = useState(true);

  const fetchEvents = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/clients/${clientId}/events?limit=${maxItems}`
      );
      if (!res.ok) throw new Error("Fetch failed");
      const json = await res.json();
      const data: SystemEvent[] = Array.isArray(json) ? json : (json.events ?? []);
      setEvents(data);
    } catch {
      // Silently fail — existing events remain visible
    } finally {
      setLoading(false);
    }
  }, [clientId, maxItems]);

  useEffect(() => {
    fetchEvents();
    const interval = setInterval(fetchEvents, REFRESH_INTERVAL);
    setAutoRefreshActive(true);
    return () => {
      clearInterval(interval);
      setAutoRefreshActive(false);
    };
  }, [fetchEvents]);

  const filtered =
    filter === "all" ? events : events.filter((e) => e.category === filter);

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------

  return (
    <div className="rounded-2xl border border-slate-100 bg-white animate-app-fade-in">
      {/* Header */}
      <div className="flex items-center justify-between px-5 pt-5 pb-3">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-slate-400" />
          <h3 className="text-sm font-semibold text-slate-700">
            Aktivitaeten
          </h3>
        </div>

        {autoRefreshActive && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-600">
            <span className="relative flex h-1.5 w-1.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-500" />
            </span>
            Live
          </span>
        )}
      </div>

      {/* Filter bar */}
      {!compact && (
        <div className="flex flex-wrap gap-1.5 px-5 pb-3">
          {CATEGORY_FILTERS.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`rounded-full px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.15em] transition-colors ${
                filter === key
                  ? "bg-slate-800 text-white"
                  : "bg-slate-100 text-slate-400 hover:bg-slate-200 hover:text-slate-500"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {/* Divider */}
      <div className="border-t border-slate-100" />

      {/* Content */}
      {loading ? (
        <SkeletonRows count={compact ? 3 : 4} />
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-12 text-slate-400">
          <Activity className="h-8 w-8 mb-2 opacity-40" />
          <p className="text-sm">Noch keine Ereignisse</p>
        </div>
      ) : (
        <div className="divide-y divide-slate-50">
          {filtered.map((event) => (
            <EventRow key={event.id} event={event} compact={compact} />
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Widget wrapper (sidebar / compact card)
// ---------------------------------------------------------------------------

export function ActivityFeedWidget({ clientId }: ActivityFeedWidgetProps) {
  return (
    <div className="space-y-0">
      <ActivityFeed clientId={clientId} compact maxItems={5} />
      <div className="px-5 pb-4 pt-2">
        <a
          href={`/clients/${clientId}/activity`}
          className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 hover:text-slate-600 transition-colors"
        >
          Alle Ereignisse
          <ArrowRight className="h-3 w-3" />
        </a>
      </div>
    </div>
  );
}
