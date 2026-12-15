"use client";

import { useState, useEffect } from "react";
import type { Creative } from "./content-calendar";
import { VideoPreviewModal } from "@/components/video/video-preview-modal";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Image as ImageIcon, Play } from "lucide-react";
import { CLIENT_PORTAL_ENABLED } from "@/config/features";

const MONTH_NAMES = [
  "Januar", "Februar", "März", "April", "Mai", "Juni",
  "Juli", "August", "September", "Oktober", "November", "Dezember",
];

const DAY_NAMES = [
  "Montag", "Dienstag", "Mittwoch", "Donnerstag",
  "Freitag", "Samstag", "Sonntag",
];

const PLATFORM_COLORS: Record<string, string> = {
  Instagram: "bg-pink-100 text-pink-700",
  Facebook: "bg-blue-100 text-blue-700",
  TikTok: "bg-slate-200 text-slate-700",
  LinkedIn: "bg-sky-100 text-sky-700",
};

const APPROVAL_INFO: Record<string, { label: string; color: string }> = {
  approved: { label: "Freigegeben", color: "bg-emerald-100 text-emerald-700" },
  pending_client: { label: CLIENT_PORTAL_ENABLED ? "Warte auf Kunde" : "Wartet auf Freigabe", color: "bg-orange-100 text-orange-700" },
  changes_requested: { label: "Änderungen", color: "bg-amber-100 text-amber-700" },
  overdue: { label: "Überfällig", color: "bg-red-100 text-red-700" },
  not_requested: { label: "Entwurf", color: "bg-slate-100 text-slate-600" },
};

interface CalendarWeekViewProps {
  creatives: Creative[];
  month: number;
  year: number;
  onEditCreative: (id: string) => void;
  onDropCreative: (creativeId: string, newDate: string) => void;
}

interface WeekGroup {
  weekNumber: number;
  startDate: Date;
  endDate: Date;
  days: Array<{
    date: Date;
    creatives: Creative[];
  }>;
}

function getISOWeekNumber(date: Date): number {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

function getMondayOfWeek(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  d.setDate(diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

function isSameDay(d1: Date, d2: Date): boolean {
  return (
    d1.getFullYear() === d2.getFullYear() &&
    d1.getMonth() === d2.getMonth() &&
    d1.getDate() === d2.getDate()
  );
}

// `today` is passed as an argument (null until client mount) so server and
// client agree on initial render — otherwise the "today" cell highlight
// would differ at UTC/local day boundaries → React #418 hydration mismatch.
function isTodayCheck(date: Date, today: Date | null): boolean {
  if (!today) return false;
  return isSameDay(date, today);
}

function formatDay(date: Date): string {
  return `${date.getDate()}. ${MONTH_NAMES[date.getMonth()]}`;
}

function getDayOfWeekName(date: Date): string {
  const day = date.getDay();
  return DAY_NAMES[day === 0 ? 6 : day - 1];
}

function toDateString(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function CalendarWeekView({
  creatives,
  month,
  year,
  onEditCreative,
  onDropCreative,
}: CalendarWeekViewProps) {
  const [dragOverDate, setDragOverDate] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [videoPreview, setVideoPreview] = useState<Creative | null>(null);
  // `today` is null on initial render (server + first client render) so
  // hydration matches; gets set on the client after mount, refreshed every
  // minute to catch midnight rollover while a tab is open.
  const [today, setToday] = useState<Date | null>(null);
  useEffect(() => {
    setToday(new Date());
    const interval = setInterval(() => setToday(new Date()), 60_000);
    return () => clearInterval(interval);
  }, []);
  const daysInMonth = new Date(year, month, 0).getDate();
  const weekMap = new Map<number, WeekGroup>();

  // Build weeks for the current month
  for (let day = 1; day <= daysInMonth; day++) {
    const date = new Date(year, month - 1, day);
    const weekNum = getISOWeekNumber(date);
    const monday = getMondayOfWeek(date);
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);

    if (!weekMap.has(weekNum)) {
      weekMap.set(weekNum, {
        weekNumber: weekNum,
        startDate: monday,
        endDate: sunday,
        days: [],
      });
    }

    const dayCreatives = creatives.filter((c) => {
      const scheduledDate = new Date(c.scheduledDate);
      return isSameDay(scheduledDate, date);
    });

    weekMap.get(weekNum)!.days.push({ date, creatives: dayCreatives });
  }

  // Fill incomplete first week with days from the previous month
  const firstOfMonth = new Date(year, month - 1, 1);
  const firstWeekNum = getISOWeekNumber(firstOfMonth);
  const firstWeek = weekMap.get(firstWeekNum);
  if (firstWeek) {
    const monday = getMondayOfWeek(firstOfMonth);
    for (let d = new Date(monday); d < firstOfMonth; d.setDate(d.getDate() + 1)) {
      const date = new Date(d);
      const dayCreatives = creatives.filter((c) => isSameDay(new Date(c.scheduledDate), date));
      firstWeek.days.unshift({ date, creatives: dayCreatives });
    }
  }

  // Fill incomplete last week with days from the next month
  const lastOfMonth = new Date(year, month, 0);
  const lastWeekNum = getISOWeekNumber(lastOfMonth);
  const lastWeek = weekMap.get(lastWeekNum);
  if (lastWeek) {
    const sunday = new Date(lastWeek.endDate);
    for (let d = new Date(lastOfMonth); d < sunday; ) {
      d.setDate(d.getDate() + 1);
      const date = new Date(d);
      const dayCreatives = creatives.filter((c) => isSameDay(new Date(c.scheduledDate), date));
      lastWeek.days.push({ date, creatives: dayCreatives });
    }
  }

  const weeks = Array.from(weekMap.values()).sort(
    (a, b) => a.weekNumber - b.weekNumber
  );

  if (weeks.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded-xl border border-slate-200 bg-white text-sm text-slate-400">
        Keine Inhalte in diesem Monat geplant.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {weeks.map((week) => {
        const hasCreatives = week.days.some((d) => d.creatives.length > 0);

        return (
          <div
            key={week.weekNumber}
            className="overflow-hidden rounded-xl border border-slate-200 bg-white"
          >
            {/* Wochen-Header */}
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-4 py-2.5">
              <span className="text-sm font-semibold text-slate-700">
                KW {week.weekNumber}: {formatDay(week.startDate)} &ndash;{" "}
                {formatDay(week.endDate)}
              </span>
              {!hasCreatives && (
                <span className="text-xs text-slate-400">
                  Keine Inhalte geplant
                </span>
              )}
            </div>

            {/* Tage */}
            <div className="divide-y divide-slate-50">
              {week.days.map((dayEntry) => {
                const hasEntries = dayEntry.creatives.length > 0;
                const isOver = dragOverDate === dayEntry.date.toISOString();

                return (
                  <div
                    key={dayEntry.date.toISOString()}
                    className={cn(
                      hasEntries ? "px-4 py-3" : "px-4 py-2",
                      isOver && "bg-indigo-50/50 ring-1 ring-inset ring-indigo-200 rounded-lg"
                    )}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = "move";
                    }}
                    onDragEnter={(e) => {
                      e.preventDefault();
                      setDragOverDate(dayEntry.date.toISOString());
                    }}
                    onDragLeave={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget as Node))
                        setDragOverDate(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragOverDate(null);
                      setIsDragging(false);
                      const creativeId = e.dataTransfer.getData("creativeId");
                      if (creativeId) onDropCreative(creativeId, toDateString(dayEntry.date));
                    }}
                  >
                    <div className={cn(
                      "text-xs font-medium",
                      hasEntries && "mb-2",
                      isTodayCheck(dayEntry.date, today) ? "text-indigo-600" : hasEntries ? "text-slate-500" : "text-slate-400"
                    )}>
                      {isTodayCheck(dayEntry.date, today) && "Heute — "}
                      {getDayOfWeekName(dayEntry.date)},{" "}
                      {formatDay(dayEntry.date)}
                    </div>

                    {hasEntries ? (
                      <div className="flex flex-col gap-2">
                        {dayEntry.creatives.map((creative) => {
                          const platformColor = PLATFORM_COLORS[creative.platform] ?? "bg-slate-100 text-slate-600";
                          const approval = APPROVAL_INFO[creative.approvalStatus || "not_requested"] ?? APPROVAL_INFO.not_requested;
                          return (
                            <button
                              key={creative.id}
                              draggable
                              onClick={() => onEditCreative(creative.id)}
                              onDragStart={(e) => {
                                e.dataTransfer.setData("creativeId", creative.id);
                                e.dataTransfer.effectAllowed = "move";
                                setIsDragging(true);
                              }}
                              onDragEnd={() => {
                                setIsDragging(false);
                                setDragOverDate(null);
                              }}
                              className="flex w-full items-center gap-3 rounded-lg border border-slate-100 bg-white p-2 text-left transition-all hover:border-slate-200 hover:shadow-sm cursor-grab active:cursor-grabbing"
                            >
                              {/* Thumbnail */}
                              <div className="relative h-14 w-20 shrink-0 overflow-hidden rounded-md bg-muted">
                                {(() => {
                                  const isVideo = creative.mediaType === "video" || !!creative.videoUrl;
                                  const thumb = creative.thumbnailUrl || creative.imageUrl;
                                  if (isVideo && thumb) {
                                    return (
                                      <>
                                        <img src={thumb} alt="" className="h-full w-full object-cover" />
                                        <div
                                          className="absolute inset-0 flex items-center justify-center bg-black/20"
                                          onClick={(e) => {
                                            if (creative.videoUrl) {
                                              e.stopPropagation();
                                              e.preventDefault();
                                              setVideoPreview(creative);
                                            }
                                          }}
                                        >
                                          <div className="flex h-7 w-7 items-center justify-center rounded-full bg-white/90 shadow">
                                            <Play className="h-3 w-3 text-slate-800 ml-0.5" />
                                          </div>
                                        </div>
                                      </>
                                    );
                                  }
                                  if (creative.imageUrl) {
                                    return <img src={creative.imageUrl} alt="" className="h-full w-full object-cover" />;
                                  }
                                  if (isVideo) {
                                    return (
                                      <div className="flex h-full w-full items-center justify-center">
                                        <Play className="h-5 w-5 text-muted-foreground/40" />
                                      </div>
                                    );
                                  }
                                  return (
                                    <div className="flex h-full w-full items-center justify-center">
                                      <ImageIcon className="h-5 w-5 text-muted-foreground/30" />
                                    </div>
                                  );
                                })()}
                              </div>

                              {/* Info */}
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-medium text-slate-800">
                                  {creative.headline || "Ohne Titel"}
                                </p>
                                <div className="mt-1 flex items-center gap-1.5">
                                  <Badge className={cn("text-[10px] px-1.5 py-0", platformColor)}>
                                    {creative.platform}
                                  </Badge>
                                  <span className="text-[10px] text-slate-400">{creative.format}</span>
                                  <Badge className={cn("text-[10px] px-1.5 py-0", approval.color)}>
                                    {approval.label}
                                  </Badge>
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="mt-1 rounded-md border border-dashed border-slate-200 px-3 py-2 text-center text-[10px] text-slate-300">
                        Creative hierher ziehen
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}

      {/* Video Preview Modal */}
      {videoPreview?.videoUrl && (
        <VideoPreviewModal
          videoUrl={videoPreview.videoUrl}
          thumbnailUrl={videoPreview.thumbnailUrl}
          duration={videoPreview.videoDuration}
          headline={videoPreview.headline}
          open={!!videoPreview}
          onClose={() => setVideoPreview(null)}
        />
      )}
    </div>
  );
}
