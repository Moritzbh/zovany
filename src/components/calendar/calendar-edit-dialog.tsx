"use client";

import { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { MetaAdPreview } from "@/components/ui/meta-ad-preview";
import type { Creative, CalendarMode } from "./content-calendar";
import { cn } from "@/lib/utils";
import {
  CalendarDays, Trash2, CalendarX, AlertTriangle, Rocket, Loader2, CheckCircle,
} from "lucide-react";
import { toast } from "sonner";
import { CLIENT_PORTAL_ENABLED } from "@/config/features";

const APPROVAL_INFO: Record<string, { label: string; color: string }> = {
  approved: { label: "Kunde freigegeben", color: "bg-emerald-100 text-emerald-700" },
  pending_client: { label: CLIENT_PORTAL_ENABLED ? "Warte auf Kunde" : "Wartet auf Freigabe", color: "bg-orange-100 text-orange-700" },
  changes_requested: { label: "Änderungen gewünscht", color: "bg-amber-100 text-amber-700" },
  overdue: { label: "Überfällig", color: "bg-red-100 text-red-700" },
  not_requested: { label: "Entwurf", color: "bg-slate-100 text-slate-600" },
};

interface CalendarEditDialogProps {
  creative: Creative | null;
  open: boolean;
  mode?: CalendarMode;
  onClose: () => void;
  onSave: (id: string, newDate: string) => void;
  onDelete: (id: string) => void;
  onUnschedule: (id: string) => void;
  /** Called after successful Meta deployment */
  onDeployed?: () => void;
  /** Client/page name for Meta Ad preview */
  clientName?: string;
  /** Client logo URL for Meta Ad preview */
  clientLogo?: string | null;
  /** Fallback website URL when creative has none */
  clientWebsite?: string | null;
}

function formatDateForInput(dateStr: string): string {
  const date = new Date(dateStr);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatDisplayDate(dateStr: string): string {
  const date = new Date(dateStr);
  return date.toLocaleDateString("de-DE", {
    weekday: "short",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export function CalendarEditDialog({
  creative,
  open,
  mode = "planning",
  onClose,
  onSave,
  onDelete,
  onUnschedule,
  onDeployed,
  clientName,
  clientLogo,
  clientWebsite,
}: CalendarEditDialogProps) {
  const [newDate, setNewDate] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deploying, setDeploying] = useState(false);
  const [deployed, setDeployed] = useState(false);
  const [deployResult, setDeployResult] = useState<{
    message: string;
    reuseAction?: string;
    reuseReasoning?: string;
  } | null>(null);

  useEffect(() => {
    if (creative) {
      setNewDate(formatDateForInput(creative.scheduledDate));
      setConfirmDelete(false);
      setDeployed(false);
    }
  }, [creative]);

  if (!creative) return null;

  const approval = APPROVAL_INFO[creative.approvalStatus || "not_requested"] ?? APPROVAL_INFO.not_requested;
  const isApproved = creative.approvalStatus === "approved";
  const isAlreadyDeployed = creative.uploadStatus === "published" || creative.lifecycleStatus === "live";
  const canDeploy = isApproved && !isAlreadyDeployed && !deployed;
  const dateChanged = newDate !== formatDateForInput(creative.scheduledDate);

  async function handleDeploy() {
    if (!creative || deploying) return;
    setDeploying(true);
    try {
      const res = await fetch(`/api/creatives/${creative.id}/deploy-to-meta`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      const data = await res.json();

      if (res.ok && data.success) {
        setDeployed(true);
        setDeployResult({
          message: data.message,
          reuseAction: data.intelligence?.reuseAction,
          reuseReasoning: data.intelligence?.reuseReasoning,
        });
        toast.success(data.message || "Kampagne auf Meta erstellt!");
        onDeployed?.();
      } else {
        toast.error(data.error || "Deployment fehlgeschlagen");
      }
    } catch {
      toast.error("Netzwerkfehler beim Meta-Deployment");
    } finally {
      setDeploying(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(val) => { if (!val) { onClose(); setConfirmDelete(false); } }}>
      <DialogContent className="sm:max-w-lg p-0 overflow-hidden">
        <DialogHeader className="px-6 pt-5 pb-0">
          <DialogTitle className="text-base">
            {mode === "publishing" ? "Creative umplanen" : "Creative bearbeiten"}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-1">
          {/* Meta Ad Preview */}
          <div className="mx-4 overflow-hidden rounded-xl border border-slate-200">
            <MetaAdPreview
              creative={{
                headline: creative.headline || "Ohne Titel",
                primaryText: creative.primaryText || "",
                description: creative.description || null,
                mediaType: creative.mediaType,
                imageUrl: creative.imageUrl,
                videoUrl: creative.videoUrl,
                thumbnailUrl: creative.thumbnailUrl,
                platform: creative.platform,
                format: creative.format,
                callToAction: creative.callToAction,
                websiteUrl: creative.websiteUrl,
                displayLink: creative.displayLink,
              }}
              pageName={clientName || "Kunde"}
              pageLogo={clientLogo}
              fallbackWebsiteUrl={clientWebsite}
            />
          </div>

          {/* Badges */}
          <div className="flex flex-wrap items-center gap-2 px-6">
            <Badge className={cn("text-[11px]", approval.color)}>
              {approval.label}
            </Badge>
            <Badge variant="outline" className="text-[11px]">
              {creative.platform}
            </Badge>
            <Badge variant="outline" className="text-[11px]">
              {creative.format}
            </Badge>
          </div>

          {/* ── Deploy to Meta CTA ── */}
          {canDeploy && (
            <div className="mx-6 rounded-xl border border-indigo-200 bg-gradient-to-r from-indigo-50 to-white p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold text-slate-900">
                    Bereit für Meta
                  </p>
                  <p className="text-[12px] text-slate-500 mt-0.5">
                    Erstellt eine Kampagne auf Meta (als Paused). Du kannst sie danach aktivieren.
                  </p>
                </div>
                <Button
                  size="sm"
                  disabled={deploying}
                  onClick={handleDeploy}
                  className={cn(
                    "shrink-0 gap-1.5 rounded-xl px-4 text-[12px] font-semibold",
                    "bg-gradient-to-r from-indigo-600 to-indigo-700 text-white",
                    "hover:from-indigo-700 hover:to-indigo-800",
                    "shadow-[0_2px_8px_rgba(99,102,241,0.3)]",
                  )}
                >
                  {deploying ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Rocket className="h-3.5 w-3.5" />
                  )}
                  {deploying ? "Wird erstellt…" : "An Meta senden"}
                </Button>
              </div>
            </div>
          )}

          {/* Deploy Success */}
          {deployed && deployResult && (
            <div className="mx-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
              <div className="flex items-center gap-2">
                <CheckCircle className="h-4 w-4 text-emerald-600" />
                <p className="text-[13px] font-semibold text-emerald-700">
                  {deployResult.message}
                </p>
              </div>
              {deployResult.reuseReasoning && (
                <p className="text-[12px] text-emerald-600 mt-1.5 leading-relaxed">
                  {deployResult.reuseReasoning}
                </p>
              )}
              <p className="text-[11px] text-emerald-500 mt-1.5">
                {deployResult.reuseAction === "CREATE_NEW"
                  ? "Öffne die Kampagnen-Übersicht um sie zu aktivieren."
                  : "Die Ad wird automatisch ausgeliefert sobald die Kampagne aktiv ist."}
              </p>
            </div>
          )}

          {/* Already deployed info */}
          {isAlreadyDeployed && !deployed && (
            <div className="mx-6 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-center gap-2">
                <CheckCircle className="h-4 w-4 text-slate-500" />
                <p className="text-[13px] font-medium text-slate-600">
                  Bereits auf Meta veröffentlicht
                </p>
              </div>
            </div>
          )}

          {/* Current Date */}
          <div className="flex items-center gap-2 text-sm text-slate-600 px-6">
            <CalendarDays className="h-4 w-4 text-slate-400" />
            <span>Geplant: {formatDisplayDate(creative.scheduledDate)}</span>
          </div>

          {/* Date picker */}
          <div className="px-6">
            <Label htmlFor="new-date" className="mb-1 text-xs text-slate-500">
              Neues Datum wählen
            </Label>
            <Input
              id="new-date"
              type="date"
              value={newDate}
              onChange={(e) => setNewDate(e.target.value)}
              min={new Date().toISOString().split("T")[0]}
            />

            {/* Quick date buttons */}
            <div className="mt-2 flex flex-wrap gap-1.5">
              {[
                { label: "+1 Tag", days: 1 },
                { label: "+3 Tage", days: 3 },
                { label: "+7 Tage", days: 7 },
              ].map((opt) => (
                <Button
                  key={opt.label}
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() => {
                    const current = newDate ? new Date(newDate) : new Date();
                    current.setDate(current.getDate() + opt.days);
                    const y = current.getFullYear();
                    const m = String(current.getMonth() + 1).padStart(2, "0");
                    const d = String(current.getDate()).padStart(2, "0");
                    setNewDate(`${y}-${m}-${d}`);
                  }}
                >
                  {opt.label}
                </Button>
              ))}
              <Button
                variant="outline"
                size="sm"
                className="h-7 text-xs"
                onClick={() => {
                  const current = newDate ? new Date(newDate) : new Date();
                  const dayOfWeek = current.getDay();
                  const daysUntilMonday = dayOfWeek === 0 ? 1 : (8 - dayOfWeek);
                  current.setDate(current.getDate() + daysUntilMonday);
                  const y = current.getFullYear();
                  const m = String(current.getMonth() + 1).padStart(2, "0");
                  const d = String(current.getDate()).padStart(2, "0");
                  setNewDate(`${y}-${m}-${d}`);
                }}
              >
                Nä. Montag
              </Button>
            </div>

            {/* Warning when changing approved creative date */}
            {isApproved && dateChanged && (
              <div className="mt-2 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                <p className="text-xs text-amber-700">
                  Endkunde hat dieses Creative bereits freigegeben. Bei Datumsänderung wird der Kunde automatisch benachrichtigt.
                </p>
              </div>
            )}
          </div>
        </div>

        <DialogFooter className="flex-col gap-2 sm:flex-row sm:justify-between px-6 pb-5">
          {/* Left actions — hidden in publishing mode */}
          <div className="flex gap-2">
            {mode === "publishing" ? null : confirmDelete ? (
              <div className="flex items-center gap-2">
                <span className="text-xs text-red-600">Wirklich löschen?</span>
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => { onDelete(creative.id); onClose(); setConfirmDelete(false); }}
                >
                  Ja, löschen
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setConfirmDelete(false)}
                >
                  Nein
                </Button>
              </div>
            ) : (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  className="text-red-600 hover:bg-red-50 hover:text-red-700"
                  onClick={() => setConfirmDelete(true)}
                >
                  <Trash2 className="mr-1 h-3.5 w-3.5" />
                  Löschen
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => { onUnschedule(creative.id); onClose(); }}
                >
                  <CalendarX className="mr-1 h-3.5 w-3.5" />
                  Aus Kalender
                </Button>
              </>
            )}
          </div>

          {/* Right actions */}
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={onClose}>
              Abbrechen
            </Button>
            <Button
              size="sm"
              disabled={!dateChanged}
              onClick={() => { onSave(creative.id, newDate); }}
              className={cn(
                "text-white",
                isApproved && dateChanged
                  ? "bg-amber-500 hover:bg-amber-600"
                  : "bg-indigo-600 hover:bg-indigo-700"
              )}
            >
              {isApproved && dateChanged ? "Umplanen & Kunden benachrichtigen" : "Umplanen"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
