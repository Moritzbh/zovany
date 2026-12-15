"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { ChevronLeft, ChevronRight, CalendarDays, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { CalendarMonthView } from "./calendar-month-view";
import { CalendarWeekView } from "./calendar-week-view";
import { CalendarEditDialog } from "./calendar-edit-dialog";
import { toast } from "sonner";
import { CLIENT_PORTAL_ENABLED } from "@/config/features";

export interface Creative {
  id: string;
  headline: string;
  primaryText?: string | null;
  description?: string | null;
  platform: string;
  format: string;
  imageUrl: string | null;
  videoUrl?: string | null;
  thumbnailUrl?: string | null;
  videoDuration?: number | null;
  mediaType?: string | null;
  callToAction?: string | null;
  websiteUrl?: string | null;
  displayLink?: string | null;
  scheduledDate: string;
  status: string;
  approvalStatus?: string;
  uploadStatus?: string;
  lifecycleStatus?: string;
}

const MONTH_NAMES = [
  "Januar", "Februar", "März", "April", "Mai", "Juni",
  "Juli", "August", "September", "Oktober", "November", "Dezember",
];

export type CalendarMode = "planning" | "publishing";

interface ContentCalendarProps {
  clientId: string;
  mode?: CalendarMode;
  onCreativesLoaded?: (creatives: Creative[]) => void;
  onMonthChange?: (month: number, year: number) => void;
  filters?: { platform?: string; approvalStatus?: string };
  /** External drop handler — used when dragging unscheduled creatives from sidebar onto calendar */
  onExternalDrop?: () => void;
  /** Client name for Meta Ad preview in edit dialog */
  clientName?: string;
  /** Client logo URL for Meta Ad preview in edit dialog */
  clientLogo?: string | null;
  /** Client website URL as fallback for display link */
  clientWebsite?: string | null;
}

export function ContentCalendar({ clientId, mode = "planning", onCreativesLoaded, onMonthChange, filters, onExternalDrop, clientName, clientLogo, clientWebsite }: ContentCalendarProps) {
  // UTC for SSR consistency, then sync to local timezone after hydration.
  // Avoids hydration mismatches at month/year boundaries when the server
  // (UTC) and client are in different timezones.
  const [month, setMonth] = useState<number>(() => new Date().getUTCMonth() + 1);
  const [year, setYear] = useState<number>(() => new Date().getUTCFullYear());
  useEffect(() => {
    const local = new Date();
    setMonth(local.getMonth() + 1);
    setYear(local.getFullYear());
  }, []);
  const [creatives, setCreatives] = useState<Creative[]>([]);
  const [loading, setLoading] = useState(true);
  const [editCreative, setEditCreative] = useState<Creative | null>(null);
  const [editOpen, setEditOpen] = useState(false);

  // Drag-and-drop confirmation state for approved creatives
  const [confirmDrag, setConfirmDrag] = useState<{
    creativeId: string;
    newDate: string;
    creative: Creative;
  } | null>(null);

  const fetchCreatives = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/clients/${clientId}/calendar?month=${month}&year=${year}`
      );
      if (res.ok) {
        const data = await res.json();
        const loaded = data.creatives ?? [];
        setCreatives(loaded);
        onCreativesLoaded?.(loaded);
      }
    } catch {
      // Fehler beim Laden ignorieren
    } finally {
      setLoading(false);
    }
  }, [clientId, month, year, onCreativesLoaded]);

  useEffect(() => {
    fetchCreatives();
  }, [fetchCreatives]);

  // Apply filters for display
  const filteredCreatives = useMemo(() => {
    let result = creatives;

    // In publishing mode, default to showing only in-pipeline creatives
    if (mode === "publishing" && !filters?.approvalStatus) {
      result = result.filter((c) => c.approvalStatus && c.approvalStatus !== "not_requested");
    }

    if (filters?.platform) {
      result = result.filter((c) => c.platform === filters.platform);
    }
    if (filters?.approvalStatus) {
      // Special "all" value shows everything (used by pipeline "Alle" toggle)
      if (filters.approvalStatus !== "all") {
        result = result.filter((c) => (c.approvalStatus || "not_requested") === filters.approvalStatus);
      }
    }
    return result;
  }, [creatives, filters, mode]);

  function goToPreviousMonth() {
    if (month === 1) {
      setMonth(12);
      setYear((y) => {
        const newYear = y - 1;
        onMonthChange?.(12, newYear);
        return newYear;
      });
    } else {
      setMonth((m) => {
        const newMonth = m - 1;
        onMonthChange?.(newMonth, year);
        return newMonth;
      });
    }
  }

  function goToNextMonth() {
    if (month === 12) {
      setMonth(1);
      setYear((y) => {
        const newYear = y + 1;
        onMonthChange?.(1, newYear);
        return newYear;
      });
    } else {
      setMonth((m) => {
        const newMonth = m + 1;
        onMonthChange?.(newMonth, year);
        return newMonth;
      });
    }
  }

  function handleEditCreative(id: string) {
    const creative = creatives.find((c) => c.id === id);
    if (creative) {
      setEditCreative(creative);
      setEditOpen(true);
    }
  }

  async function handleSave(id: string, newDate: string) {
    try {
      const res = await fetch(`/api/clients/${clientId}/calendar`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ creativeId: id, newDate }),
      });
      if (res.ok) {
        const creative = creatives.find((c) => c.id === id);
        if (creative?.approvalStatus === "approved") {
          toast.success("Creative umgeplant — Kunde wird benachrichtigt");
        } else {
          toast.success("Creative umgeplant");
        }
        await fetchCreatives();
      }
    } catch {
      toast.error("Fehler beim Umplanen");
    }
    setEditOpen(false);
    setEditCreative(null);
  }

  async function handleDelete(id: string) {
    try {
      const res = await fetch(`/api/creatives/${id}`, { method: "DELETE" });
      if (res.ok) {
        toast.success("Creative gelöscht");
        await fetchCreatives();
      } else {
        toast.error("Fehler beim Löschen");
      }
    } catch {
      toast.error("Fehler beim Löschen");
    }
  }

  async function handleUnschedule(id: string) {
    try {
      const res = await fetch(`/api/creatives/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scheduledDate: null }),
      });
      if (res.ok) {
        toast.success("Aus Kalender entfernt");
        await fetchCreatives();
      } else {
        toast.error("Fehler beim Entfernen");
      }
    } catch {
      toast.error("Fehler beim Entfernen");
    }
  }

  // Drag-and-drop handler (works for both internal moves and external drops from sidebar)
  function handleDropCreative(creativeId: string, newDate: string) {
    const creative = creatives.find((c) => c.id === creativeId);

    // If creative not found in current month data, it might be an unscheduled drop from sidebar
    if (!creative) {
      handleScheduleNew(creativeId, newDate);
      return;
    }

    // Check if dropping on same date (no-op)
    const currentDate = creative.scheduledDate.split("T")[0];
    if (currentDate === newDate) return;

    // In publishing mode, always confirm since these are pipeline items
    if (mode === "publishing" || creative.approvalStatus === "approved") {
      setConfirmDrag({ creativeId, newDate, creative });
      return;
    }

    // Otherwise, save directly
    handleSave(creativeId, newDate);
  }

  // Handle scheduling a previously unscheduled creative (dropped from sidebar)
  async function handleScheduleNew(creativeId: string, newDate: string) {
    try {
      const res = await fetch(`/api/creatives/${creativeId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scheduledDate: newDate }),
      });
      if (res.ok) {
        toast.success("Creative eingeplant");
        await fetchCreatives();
        onExternalDrop?.();
      } else {
        toast.error("Fehler beim Einplanen");
      }
    } catch {
      toast.error("Fehler beim Einplanen");
    }
  }

  async function confirmDragSave() {
    if (!confirmDrag) return;
    await handleSave(confirmDrag.creativeId, confirmDrag.newDate);
    setConfirmDrag(null);
  }

  return (
    <div className="space-y-6">
      {/* Header mit Navigation */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <CalendarDays className="size-5 text-indigo-600" />
          <h2 className="text-lg font-semibold text-slate-900">
            {mode === "publishing" ? "Veröffentlichungs-Kalender" : "Planungskalender"}
          </h2>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" className="h-8 w-8" onClick={goToPreviousMonth}>
            <ChevronLeft className="size-4" />
          </Button>
          <span className="min-w-[160px] text-center text-sm font-medium text-slate-700">
            {MONTH_NAMES[month - 1]} {year}
          </span>
          <Button variant="outline" size="icon" className="h-8 w-8" onClick={goToNextMonth}>
            <ChevronRight className="size-4" />
          </Button>
        </div>
      </div>

      {/* Tabs: Monatsansicht / Wochenansicht */}
      <Tabs defaultValue="month">
        <TabsList>
          <TabsTrigger value="month">Monatsansicht</TabsTrigger>
          <TabsTrigger value="week">Wochenansicht</TabsTrigger>
        </TabsList>

        <TabsContent value="month">
          {loading ? (
            <div className="flex h-64 items-center justify-center text-sm text-slate-400">
              Kalender wird geladen...
            </div>
          ) : (
            <CalendarMonthView
              creatives={filteredCreatives}
              month={month}
              year={year}
              onEditCreative={handleEditCreative}
              onDropCreative={handleDropCreative}
            />
          )}
        </TabsContent>

        <TabsContent value="week">
          {loading ? (
            <div className="flex h-64 items-center justify-center text-sm text-slate-400">
              Kalender wird geladen...
            </div>
          ) : (
            <CalendarWeekView
              creatives={filteredCreatives}
              month={month}
              year={year}
              onEditCreative={handleEditCreative}
              onDropCreative={handleDropCreative}
            />
          )}
        </TabsContent>
      </Tabs>

      {/* Edit Dialog */}
      <CalendarEditDialog
        creative={editCreative}
        open={editOpen}
        mode={mode}
        onClose={() => {
          setEditOpen(false);
          setEditCreative(null);
        }}
        onSave={handleSave}
        onDelete={handleDelete}
        onUnschedule={handleUnschedule}
        onDeployed={() => fetchCreatives()}
        clientName={clientName}
        clientLogo={clientLogo}
        clientWebsite={clientWebsite}
      />

      {/* Drag Confirmation Dialog for approved creatives */}
      <Dialog open={!!confirmDrag} onOpenChange={(val) => { if (!val) setConfirmDrag(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <AlertTriangle className="h-5 w-5 text-amber-500" />
              Datum ändern?
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <p className="text-sm text-slate-600">
              <span className="font-medium text-slate-900">
                &quot;{confirmDrag?.creative.headline || "Ohne Titel"}&quot;
              </span>{" "}
              wurde bereits {CLIENT_PORTAL_ENABLED ? "vom Endkunden " : ""}freigegeben.
            </p>
            {CLIENT_PORTAL_ENABLED && (
              <p className="text-sm text-slate-600">
                Wenn du das Datum änderst, wird der Kunde automatisch über die Terminänderung benachrichtigt.
              </p>
            )}
            <div className="rounded-lg border border-amber-100 bg-amber-50 px-3 py-2 text-xs text-amber-700">
              Der Freigabe-Status bleibt erhalten.{CLIENT_PORTAL_ENABLED ? " Der Kunde wird per E-Mail und im Portal informiert." : ""}
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" size="sm" onClick={() => setConfirmDrag(null)}>
              Abbrechen
            </Button>
            <Button
              size="sm"
              className="bg-amber-500 hover:bg-amber-600 text-white"
              onClick={confirmDragSave}
            >
              Ja, Datum ändern
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
