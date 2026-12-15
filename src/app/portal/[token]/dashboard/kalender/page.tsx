"use client";

import { useMemo, useState } from "react";
import { usePortal } from "@/components/portal/portal-provider";
import { Badge } from "@/components/ui/badge";
import { Loader2, ChevronLeft, ChevronRight } from "lucide-react";

interface Creative {
  id: string;
  headline: string;
  platform: string;
  format: string;
  imageUrl: string | null;
  scheduledDate: string;
  status: string;
  approvalStatus?: string;
  callToAction: string;
  primaryText: string;
}

// 3-Ebenen Freigabe-Status für den Kalender
const approvalLabels: Record<string, { label: string; color: string }> = {
  approved: { label: "Freigegeben", color: "#10B981" },
  pending_client: { label: "Warte auf Freigabe", color: "#F97316" },
  not_requested: { label: "Entwurf", color: "#94A3B8" },
  changes_requested: { label: "Änderungen gewünscht", color: "#F59E0B" },
};

const statusLabels: Record<string, string> = {
  GENERATING: "Wird erstellt",
  GENERATED: "Zur Freigabe",
  APPROVED: "Freigegeben",
  REJECTED: "Abgelehnt",
};

const statusColors: Record<string, string> = {
  GENERATING: "#8B5CF6",
  GENERATED: "#F59E0B",
  APPROVED: "#10B981",
  REJECTED: "#EF4444",
};

const dayNames = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
const monthNames = [
  "Januar",
  "Februar",
  "März",
  "April",
  "Mai",
  "Juni",
  "Juli",
  "August",
  "September",
  "Oktober",
  "November",
  "Dezember",
];

function getMonthDays(year: number, month: number) {
  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0);
  const daysInMonth = lastDay.getDate();
  let startDay = firstDay.getDay() - 1;
  if (startDay < 0) startDay = 6;
  const days: Array<{ date: Date; isCurrentMonth: boolean }> = [];
  for (let i = startDay - 1; i >= 0; i--) {
    days.push({ date: new Date(year, month, -i), isCurrentMonth: false });
  }
  for (let i = 1; i <= daysInMonth; i++) {
    days.push({ date: new Date(year, month, i), isCurrentMonth: true });
  }
  const remaining = 7 - (days.length % 7);
  if (remaining < 7) {
    for (let i = 1; i <= remaining; i++) {
      days.push({
        date: new Date(year, month + 1, i),
        isCurrentMonth: false,
      });
    }
  }
  return days;
}

function dateKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export default function PortalKalenderPage() {
  const { client, loading } = usePortal();
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth());
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  const allCreatives = useMemo(() => {
    if (!client) return [];
    // Combine batch creatives + manual uploads
    const batchCreatives = (
      client.creativeBatches as Array<{ creatives: Creative[] }>
    ).flatMap((b) => b.creatives || []) as Creative[];
    const manualCreatives = ((client as unknown as Record<string, unknown>).manualCreatives || []) as Creative[];
    return [...batchCreatives, ...manualCreatives].filter((c) => c.scheduledDate);
  }, [client]);

  const creativesByDate = useMemo(() => {
    const map: Record<string, Creative[]> = {};
    allCreatives.forEach((c) => {
      const key = dateKey(new Date(c.scheduledDate));
      if (!map[key]) map[key] = [];
      map[key].push(c);
    });
    return map;
  }, [allCreatives]);

  const days = useMemo(() => getMonthDays(year, month), [year, month]);

  const prevMonth = () => {
    if (month === 0) {
      setYear(year - 1);
      setMonth(11);
    } else setMonth(month - 1);
    setSelectedDate(null);
  };

  const nextMonth = () => {
    if (month === 11) {
      setYear(year + 1);
      setMonth(0);
    } else setMonth(month + 1);
    setSelectedDate(null);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-32">
        <Loader2
          className="h-8 w-8 animate-spin"
          style={{ color: "var(--portal-primary)" }}
        />
      </div>
    );
  }

  if (!client) {
    return (
      <div className="py-20 text-center text-slate-500">
        Daten konnten nicht geladen werden.
      </div>
    );
  }

  if (allCreatives.length === 0) {
    return (
      <div className="space-y-6">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400 mb-1">
            Planung
          </p>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Kalender
          </h1>
          <p className="mt-1 text-sm text-slate-500">Ihr Inhaltsplan</p>
        </div>
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/30 py-20">
          <div
            className="h-3 w-10 rounded-full mb-5"
            style={{
              backgroundColor:
                "color-mix(in srgb, var(--portal-primary) 20%, transparent)",
            }}
          />
          <p className="text-sm font-medium text-slate-900">
            Noch keine geplanten Inhalte
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Geplante Veröffentlichungen erscheinen hier.
          </p>
        </div>
      </div>
    );
  }

  const selectedCreatives = selectedDate
    ? creativesByDate[selectedDate] || []
    : [];
  const todayKey = dateKey(now);

  return (
    <div className="space-y-8">
      {/* Header */}
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400 mb-1">
          Planung
        </p>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
          Kalender
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Inhaltsplan und geplante Veröffentlichungen
        </p>
      </div>

      {/* Calendar Card */}
      <div className="rounded-2xl border border-slate-100 bg-white overflow-hidden">
        {/* Month navigation */}
        <div className="flex items-center justify-between px-6 py-5 border-b border-slate-50">
          <h2 className="text-lg font-semibold text-slate-900 tracking-tight">
            {monthNames[month]} {year}
          </h2>
          <div className="flex gap-1">
            <button
              onClick={prevMonth}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-50 hover:text-slate-600"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              onClick={nextMonth}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-50 hover:text-slate-600"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="p-4">
          {/* Day headers */}
          <div className="grid grid-cols-7 mb-2">
            {dayNames.map((d) => (
              <div
                key={d}
                className="py-2 text-center text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400"
              >
                {d}
              </div>
            ))}
          </div>

          {/* Calendar grid */}
          <div className="grid grid-cols-7 gap-1">
            {days.map((day, i) => {
              const key = dateKey(day.date);
              const dayCreatives = creativesByDate[key] || [];
              const isToday = key === todayKey;
              const isSelected = key === selectedDate;

              return (
                <button
                  key={i}
                  onClick={() =>
                    setSelectedDate(key === selectedDate ? null : key)
                  }
                  className={`relative min-h-[80px] rounded-xl p-2 text-left transition-all duration-200 ${
                    day.isCurrentMonth
                      ? "bg-white hover:bg-slate-50/80"
                      : dayCreatives.length > 0
                        ? "bg-slate-50/60 hover:bg-slate-50/80"
                        : "bg-transparent"
                  } ${isSelected ? "ring-2 shadow-sm" : ""}`}
                  style={
                    isSelected
                      ? ({
                          "--tw-ring-color": "var(--portal-primary)",
                        } as React.CSSProperties)
                      : undefined
                  }
                >
                  <span
                    className={`inline-flex h-7 w-7 items-center justify-center rounded-lg text-xs font-medium transition-all ${
                      isToday
                        ? "text-white"
                        : day.isCurrentMonth
                          ? "text-slate-700"
                          : "text-slate-300"
                    }`}
                    style={
                      isToday
                        ? { backgroundColor: "var(--portal-primary)" }
                        : undefined
                    }
                  >
                    {day.date.getDate()}
                  </span>

                  {/* Creative indicators — color by approval status */}
                  {dayCreatives.length > 0 && (
                    <div className="mt-1 flex flex-wrap gap-0.5">
                      {dayCreatives.slice(0, 3).map((c) => {
                        const approval = approvalLabels[c.approvalStatus || "not_requested"] || approvalLabels.not_requested;
                        return (
                          <span
                            key={c.id}
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ backgroundColor: approval.color }}
                          />
                        );
                      })}
                      {dayCreatives.length > 3 && (
                        <span className="text-[9px] font-medium text-slate-400">
                          +{dayCreatives.length - 3}
                        </span>
                      )}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Legend — 3 Ebenen */}
        <div className="flex items-center gap-5 px-6 py-3 border-t border-slate-50 bg-slate-50/30">
          {Object.entries(approvalLabels).map(([key, { label, color }]) => (
            <div key={key} className="flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: color }} />
              <span className="text-[10px] text-slate-400">{label}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Selected date details */}
      {selectedDate && (
        <div className="rounded-2xl border border-slate-100 bg-white p-6">
          <h3 className="text-base font-semibold text-slate-900 mb-4">
            {new Date(selectedDate + "T00:00:00").toLocaleDateString(
              "de-DE",
              {
                weekday: "long",
                day: "numeric",
                month: "long",
                year: "numeric",
              }
            )}
          </h3>

          {selectedCreatives.length === 0 ? (
            <p className="text-sm text-slate-400">
              Keine Inhalte für diesen Tag geplant.
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {selectedCreatives.map((creative) => (
                <div
                  key={creative.id}
                  className="flex items-center gap-3 rounded-2xl border border-slate-100 p-3 transition-colors hover:bg-slate-50/50"
                >
                  {creative.imageUrl ? (
                    <img
                      src={creative.imageUrl}
                      alt={creative.headline}
                      className="h-14 w-14 rounded-xl object-cover shrink-0"
                    />
                  ) : (
                    <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-slate-50 shrink-0">
                      <div className="h-4 w-4 rounded bg-slate-100" />
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">
                      {creative.headline}
                    </p>
                    <div className="mt-1.5 flex items-center gap-2">
                      <Badge variant="secondary" className="text-[10px]">
                        {creative.platform}
                      </Badge>
                      {(() => {
                        const approval = approvalLabels[creative.approvalStatus || "not_requested"] || approvalLabels.not_requested;
                        return (
                          <div className="flex items-center gap-1">
                            <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: approval.color }} />
                            <span className="text-[10px] text-slate-400">{approval.label}</span>
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
