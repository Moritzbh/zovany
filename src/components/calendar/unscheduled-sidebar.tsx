"use client";

import { useState, useEffect, useCallback } from "react";
import { ChevronDown, ChevronUp, GripVertical, Image as ImageIcon, CheckCircle2, Play } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface UnscheduledCreative {
  id: string;
  headline: string;
  platform: string;
  format: string;
  imageUrl: string | null;
  videoUrl: string | null;
  thumbnailUrl: string | null;
  mediaType: string | null;
  status: string;
  approvalStatus: string;
  createdAt: string;
}

export interface UnscheduledSidebarProps {
  clientId: string;
  /** Increment this to trigger a refetch (e.g. after a creative was scheduled via drop) */
  refreshKey?: number;
}

// ---------------------------------------------------------------------------
// Platform colors (aligned with calendar-creative-card.tsx)
// ---------------------------------------------------------------------------

const PLATFORM_BADGE: Record<string, string> = {
  Instagram: "bg-pink-100 text-pink-700",
  Facebook: "bg-blue-100 text-blue-700",
  TikTok: "bg-slate-200 text-slate-700",
  LinkedIn: "bg-sky-100 text-sky-700",
};

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function UnscheduledSidebar({ clientId, refreshKey }: UnscheduledSidebarProps) {
  const [creatives, setCreatives] = useState<UnscheduledCreative[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(true);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  // --- Fetch unscheduled creatives -------------------------------------------

  const fetchCreatives = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/clients/${clientId}/unscheduled-creatives`);
      if (!res.ok) throw new Error("Fetch failed");
      const data = await res.json();
      setCreatives(data.creatives ?? []);
    } catch {
      // Silently fail — empty list is acceptable for now
      setCreatives([]);
    } finally {
      setLoading(false);
    }
  }, [clientId]);

  useEffect(() => {
    fetchCreatives();
  }, [fetchCreatives, refreshKey]);

  // --- Drag handlers ---------------------------------------------------------

  const handleDragStart = useCallback(
    (e: React.DragEvent<HTMLDivElement>, creative: UnscheduledCreative) => {
      e.dataTransfer.setData("creativeId", creative.id);
      e.dataTransfer.effectAllowed = "move";
      setDraggingId(creative.id);
    },
    [],
  );

  const handleDragEnd = useCallback(() => {
    setDraggingId(null);
  }, []);

  // --- Render ----------------------------------------------------------------

  return (
    <div className="rounded-xl border border-slate-200 bg-white">
      {/* Header */}
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full items-center justify-between px-4 py-3 border-b border-slate-100"
      >
        <span className="text-sm font-semibold text-slate-900">
          Ungeplant{" "}
          {!loading && (
            <span className="text-slate-400 font-normal">({creatives.length})</span>
          )}
        </span>
        {open ? (
          <ChevronUp className="h-4 w-4 text-slate-400" />
        ) : (
          <ChevronDown className="h-4 w-4 text-slate-400" />
        )}
      </button>

      {/* Collapsible body */}
      {open && (
        <>
          {/* Loading skeleton */}
          {loading && (
            <div className="divide-y divide-slate-50">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="flex items-center gap-3 px-4 py-2.5">
                  <div className="h-10 w-10 shrink-0 rounded-lg bg-slate-100 animate-pulse" />
                  <div className="flex-1 space-y-1.5">
                    <div className="h-3 w-3/4 rounded bg-slate-100 animate-pulse" />
                    <div className="flex gap-1.5">
                      <div className="h-3 w-14 rounded bg-slate-100 animate-pulse" />
                      <div className="h-3 w-10 rounded bg-slate-100 animate-pulse" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Empty state */}
          {!loading && creatives.length === 0 && (
            <div className="flex items-center justify-center gap-2 px-4 py-8">
              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              <span className="text-sm text-emerald-600 font-medium">
                Alle Creatives sind eingeplant
              </span>
            </div>
          )}

          {/* Creative list */}
          {!loading && creatives.length > 0 && (
            <>
              <div className="max-h-[500px] overflow-y-auto divide-y divide-slate-50">
                {creatives.map((creative) => (
                  <div
                    key={creative.id}
                    draggable
                    onDragStart={(e) => handleDragStart(e, creative)}
                    onDragEnd={handleDragEnd}
                    className={cn(
                      "flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50 transition-colors cursor-grab active:cursor-grabbing",
                      draggingId === creative.id && "opacity-50",
                    )}
                  >
                    {/* Drag handle */}
                    <GripVertical className="h-3.5 w-3.5 shrink-0 text-slate-300" />

                    {/* Thumbnail */}
                    {(() => {
                      const isVideo = creative.mediaType === "video" || !!creative.videoUrl;
                      const thumb = creative.thumbnailUrl || creative.imageUrl;
                      if (thumb) {
                        return (
                          <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg">
                            <img src={thumb} alt="" className="h-full w-full object-cover" />
                            {isVideo && (
                              <div className="absolute inset-0 flex items-center justify-center bg-black/20">
                                <Play className="h-3 w-3 text-white" />
                              </div>
                            )}
                          </div>
                        );
                      }
                      return (
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100">
                          {isVideo ? (
                            <Play className="h-4 w-4 text-slate-400" />
                          ) : (
                            <ImageIcon className="h-4 w-4 text-slate-400" />
                          )}
                        </div>
                      );
                    })()}

                    {/* Content */}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-slate-800">
                        {creative.headline}
                      </p>
                      <div className="mt-0.5 flex items-center gap-1.5">
                        <span
                          className={cn(
                            "inline-flex rounded-md px-1.5 py-0.5 text-[10px] font-semibold",
                            PLATFORM_BADGE[creative.platform] ?? "bg-slate-100 text-slate-600",
                          )}
                        >
                          {creative.platform}
                        </span>
                        <span className="text-[10px] text-slate-400">
                          {creative.format}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Drag hint */}
              <div className="border-t border-slate-100 px-4 py-2">
                <p className="text-[11px] text-slate-400 text-center">
                  Auf Kalender ziehen zum Einplanen
                </p>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
