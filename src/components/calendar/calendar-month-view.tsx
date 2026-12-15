"use client";

import { useState } from "react";
import type { Creative } from "./content-calendar";
import { VideoPreviewModal } from "@/components/video/video-preview-modal";
import { cn } from "@/lib/utils";
import { Image as ImageIcon, Play, Film } from "lucide-react";

const DAY_LABELS = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];

const APPROVAL_BORDER: Record<string, string> = {
  approved: "border-emerald-300",
  pending_client: "border-orange-300",
  changes_requested: "border-amber-300",
  overdue: "border-red-300",
  not_requested: "border-slate-200",
};

interface CalendarMonthViewProps {
  creatives: Creative[];
  month: number;
  year: number;
  onEditCreative: (id: string) => void;
  onDropCreative: (creativeId: string, newDate: string) => void;
}

function getDaysInMonth(month: number, year: number) {
  return new Date(year, month, 0).getDate();
}

function getFirstDayOfMonth(month: number, year: number) {
  const day = new Date(year, month - 1, 1).getDay();
  return day === 0 ? 6 : day - 1;
}

function isSameDay(dateStr: string, day: number, month: number, year: number) {
  const date = new Date(dateStr);
  return (
    date.getDate() === day &&
    date.getMonth() + 1 === month &&
    date.getFullYear() === year
  );
}

function isToday(day: number, month: number, year: number) {
  const now = new Date();
  return (
    now.getDate() === day &&
    now.getMonth() + 1 === month &&
    now.getFullYear() === year
  );
}

export function CalendarMonthView({
  creatives,
  month,
  year,
  onEditCreative,
  onDropCreative,
}: CalendarMonthViewProps) {
  const [dragOverCell, setDragOverCell] = useState<number | null>(null);
  const [videoPreview, setVideoPreview] = useState<Creative | null>(null);
  const daysInMonth = getDaysInMonth(month, year);
  const firstDay = getFirstDayOfMonth(month, year);

  const prevMonthDays = getDaysInMonth(
    month === 1 ? 12 : month - 1,
    month === 1 ? year - 1 : year
  );

  const totalCells = Math.ceil((firstDay + daysInMonth) / 7) * 7;

  const cells: Array<{
    day: number;
    isCurrentMonth: boolean;
    isToday: boolean;
    creatives: Creative[];
  }> = [];

  // Calculate adjacent month/year values for overflow days
  const prevMonth = month === 1 ? 12 : month - 1;
  const prevYear = month === 1 ? year - 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  const nextYear = month === 12 ? year + 1 : year;

  for (let i = 0; i < totalCells; i++) {
    if (i < firstDay) {
      const day = prevMonthDays - firstDay + i + 1;
      const dayCreatives = creatives.filter((c) =>
        isSameDay(c.scheduledDate, day, prevMonth, prevYear)
      );
      cells.push({ day, isCurrentMonth: false, isToday: false, creatives: dayCreatives });
    } else if (i >= firstDay + daysInMonth) {
      const day = i - firstDay - daysInMonth + 1;
      const dayCreatives = creatives.filter((c) =>
        isSameDay(c.scheduledDate, day, nextMonth, nextYear)
      );
      cells.push({ day, isCurrentMonth: false, isToday: false, creatives: dayCreatives });
    } else {
      const day = i - firstDay + 1;
      const dayCreatives = creatives.filter((c) =>
        isSameDay(c.scheduledDate, day, month, year)
      );
      cells.push({
        day,
        isCurrentMonth: true,
        isToday: isToday(day, month, year),
        creatives: dayCreatives,
      });
    }
  }

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      {/* Wochentags-Header */}
      <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50">
        {DAY_LABELS.map((label) => (
          <div
            key={label}
            className="px-2 py-2 text-center text-xs font-medium text-slate-500"
          >
            {label}
          </div>
        ))}
      </div>

      {/* Kalender-Grid */}
      <div className="grid grid-cols-7">
        {cells.map((cell, idx) => (
          <div
            key={idx}
            onDragOver={(e) => {
              if (cell.isCurrentMonth) {
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
              }
            }}
            onDragEnter={(e) => {
              if (cell.isCurrentMonth) {
                e.preventDefault();
                setDragOverCell(idx);
              }
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node))
                setDragOverCell(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              setDragOverCell(null);
              if (!cell.isCurrentMonth) return;
              const creativeId = e.dataTransfer.getData("creativeId");
              if (!creativeId) return;
              const dayNum = cell.day;
              const m = String(month).padStart(2, "0");
              const d = String(dayNum).padStart(2, "0");
              onDropCreative(creativeId, `${year}-${m}-${d}`);
            }}
            className={cn(
              "relative min-h-[110px] border-b border-r border-slate-100 p-1.5",
              !cell.isCurrentMonth && cell.creatives.length === 0 && "bg-slate-50/50",
              !cell.isCurrentMonth && cell.creatives.length > 0 && "bg-slate-50/80",
              idx % 7 === 6 && "border-r-0",
              idx === dragOverCell && "bg-indigo-50 ring-2 ring-inset ring-indigo-300"
            )}
          >
            {/* Tagesnummer */}
            <div
              className={cn(
                "mb-1 flex size-6 items-center justify-center rounded-full text-xs font-medium",
                cell.isToday
                  ? "bg-indigo-600 text-white"
                  : cell.isCurrentMonth
                    ? "text-slate-700"
                    : "text-slate-300"
              )}
            >
              {cell.day}
            </div>

            {/* Creative Entries */}
            <div className="flex flex-col gap-0.5">
              {cell.creatives.map((creative, cIdx) => {
                const borderColor = APPROVAL_BORDER[creative.approvalStatus || "not_requested"] ?? "border-slate-200";
                const isVideo = creative.mediaType === "video" || !!creative.videoUrl;
                const thumb = creative.thumbnailUrl || creative.imageUrl;

                // First creative: show thumbnail preview
                if (cIdx === 0 && thumb) {
                  return (
                    <button
                      key={creative.id}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData("creativeId", creative.id);
                        e.dataTransfer.effectAllowed = "move";
                      }}
                      onDragEnd={() => setDragOverCell(null)}
                      onClick={() => onEditCreative(creative.id)}
                      className={cn(
                        "group relative w-full overflow-hidden rounded-md border-2 transition-all hover:shadow-md cursor-grab active:cursor-grabbing",
                        borderColor
                      )}
                    >
                      <div className="relative aspect-[16/10] w-full">
                        <img src={thumb} alt="" className="h-full w-full object-cover" />
                        {isVideo && (
                          <div className="absolute bottom-1 left-1 flex h-4 w-4 items-center justify-center rounded-full bg-black/50">
                            <Play className="h-2 w-2 text-white ml-px" />
                          </div>
                        )}
                      </div>
                      <div className="absolute inset-0 flex items-end bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-0 transition-opacity group-hover:opacity-100">
                        <p className="w-full truncate px-1 pb-0.5 text-[9px] font-medium text-white">
                          {creative.headline}
                        </p>
                      </div>
                    </button>
                  );
                }

                // All other creatives (or first without thumb): compact chip
                return (
                  <button
                    key={creative.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData("creativeId", creative.id);
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    onDragEnd={() => setDragOverCell(null)}
                    onClick={() => onEditCreative(creative.id)}
                    className={cn(
                      "flex w-full items-center gap-1 rounded border-l-2 bg-white px-1 py-0.5 text-left transition-all hover:bg-slate-50 cursor-grab active:cursor-grabbing",
                      borderColor
                    )}
                  >
                    {isVideo ? (
                      <Film className="h-2.5 w-2.5 shrink-0 text-slate-400" />
                    ) : thumb ? (
                      <img src={thumb} alt="" className="h-3.5 w-3.5 shrink-0 rounded-sm object-cover" />
                    ) : (
                      <ImageIcon className="h-2.5 w-2.5 shrink-0 text-slate-300" />
                    )}
                    <span className="truncate text-[9px] font-medium text-slate-600">
                      {creative.headline || creative.format}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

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
