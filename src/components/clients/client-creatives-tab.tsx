"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Upload, Image as ImageIcon, Video, LayoutGrid, Lightbulb, Play,
  Calendar, FlaskConical, Eye, Plus, Loader2, X, Check,
  AlertTriangle, ArrowRight, Sparkles, Filter, Clock,
  MessageSquare, ChevronRight, AlertCircle,
  XCircle, CircleDot, Pencil,
} from "lucide-react";
import { toast } from "sonner";
import { CreativeFlow } from "@/components/features/creative-flow";
import { CreativeUploadDialog } from "@/components/features/creative-upload-dialog";
import { getCreativeAspectRatio } from "@/lib/format-aspect-ratio";
import { MetaAdPreview } from "@/components/ui/meta-ad-preview";
import { CreativeEditDialog } from "@/components/features/creative-edit-dialog";
import type { ClientData } from "./types";
import { CLIENT_PORTAL_ENABLED } from "@/config/features";

// ── Dashboard Types ──

interface DashboardData {
  stats: {
    total: number; manual: number; aiGenerated: number; metaExternal: number;
    pendingApprovals: number; overdueApprovals: number; uploadRisks: number;
    liveCreatives: number; suggestedIterations: number; missingFormats: string[];
    images: number; videos: number;
  };
  kpiCards: Array<{
    label: string; value: number; subLabel: string;
    severity: "green" | "yellow" | "red" | "neutral"; filterAction?: string;
  }>;
  strategistSummary: string;
  nextActions: Array<{
    priority: "critical" | "high" | "medium" | "low";
    title: string; description: string; actionLabel: string; actionType: string;
  }>;
  approvalQueue: Array<{
    id: string; headline: string; format: string; imageUrl: string | null;
    thumbnailUrl: string | null; mediaType: string | null;
    approvalStatus: string; daysSinceRequest: number;
    scheduledDate: string | null; hoursUntilScheduled: number | null;
    commentCount: number; isUrgent: boolean;
  }>;
  planningPreview: Array<{
    date: string; dayName: string; creativeCount: number;
    approvedCount: number; pendingCount: number;
    isGap: boolean; isToday: boolean; isWeekend: boolean;
  }>;
  alerts: Array<{
    type: "critical" | "warning" | "info";
    message: string; actionLabel?: string; actionType?: string;
  }>;
}

// ── Types ──

interface Creative {
  id: string;
  source: string;
  platform: string;
  format: string;
  mediaType: string;
  imageUrl: string | null;
  videoUrl: string | null;
  thumbnailUrl: string | null;
  headline: string;
  primaryText: string;
  description: string | null;
  callToAction: string;
  websiteUrl: string | null;
  displayLink: string | null;
  pillar: string;
  funnelStage: string | null;
  campaignType: string | null;
  status: string;
  notes: string | null;
  tags: string;
  scheduledDate: string | null;
  createdAt: string;
  videoDuration?: number | null;
  hypothesis?: string | null;
  aiConfidence?: number | null;
  lifecycleStatus?: string;
  approvalStatus?: string;
  uploadStatus?: string;
  approvalDeadline?: string | null;
  approvalRequestedAt?: string | null;
  explanation?: string | null;
  _count?: { comments: number };
}

interface CreativeStats {
  total: number;
  manual: number;
  aiGenerated: number;
  metaExternal: number;
  approved: number;
  scheduled: number;
  images: number;
  videos: number;
  formats: Array<{ format: string; count: number }>;
  platforms: Array<{ platform: string; count: number }>;
  funnelStages: Array<{ stage: string; count: number }>;
}

type Section = "overview" | "library" | "suggestions" | "beta";

interface ClientCreativesTabProps {
  client: ClientData;
}

// ── Main Component ──

export function ClientCreativesTab({ client }: ClientCreativesTabProps) {
  const [section, setSection] = useState<Section>("overview");
  const [creatives, setCreatives] = useState<Creative[]>([]);
  const [stats, setStats] = useState<CreativeStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isUploading, setIsUploading] = useState(false);
  const [filter, setFilter] = useState<string>("all");
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [showUploadDialog, setShowUploadDialog] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeStrategy = client.strategies.find(
    (s) => s.status === "COMPLETED" || s.status === "GENERATING"
  );

  // ── Load creatives + dashboard ──
  const fetchCreatives = useCallback(async () => {
    try {
      const [creativesRes, dashboardRes] = await Promise.all([
        fetch(`/api/creatives?clientId=${client.id}`),
        fetch(`/api/creatives/dashboard?clientId=${client.id}`),
      ]);
      if (creativesRes.ok) {
        const data = await creativesRes.json();
        setCreatives(data.creatives || []);
        setStats(data.stats || null);
      }
      if (dashboardRes.ok) {
        const dashData = await dashboardRes.json();
        setDashboard(dashData);
      }
    } catch {
      // ignore
    } finally {
      setIsLoading(false);
    }
  }, [client.id]);

  useEffect(() => {
    fetchCreatives();
  }, [fetchCreatives]);

  // Auto-poll while any creative is still generating
  useEffect(() => {
    const hasGenerating = creatives.some((c) => c.status === "GENERATING");
    if (!hasGenerating) return;
    const interval = setInterval(fetchCreatives, 5000);
    return () => clearInterval(interval);
  }, [creatives, fetchCreatives]);

  // ── Upload handler ──
  const handleUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setIsUploading(true);

    let uploaded = 0;
    for (const file of Array.from(files)) {
      try {
        const formData = new FormData();
        formData.append("file", file);
        formData.append("clientId", client.id);

        const res = await fetch("/api/creatives/upload", {
          method: "POST",
          body: formData,
        });

        if (res.ok) {
          uploaded++;
        } else {
          const err = await res.json().catch(() => ({}));
          toast.error(err.error || `Fehler bei ${file.name}`);
        }
      } catch {
        toast.error(`Upload fehlgeschlagen: ${file.name}`);
      }
    }

    if (uploaded > 0) {
      toast.success(`${uploaded} Creative${uploaded > 1 ? "s" : ""} hochgeladen`);
      await fetchCreatives();
    }
    setIsUploading(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  // ── Drop handler ──
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    handleUpload(e.dataTransfer.files);
  };

  // ── Filtered creatives ──
  const filteredCreatives = creatives.filter((c) => {
    if (filter === "all") return true;
    if (filter === "image") return c.mediaType === "image";
    if (filter === "video") return c.mediaType === "video";
    if (filter === "approved") return c.status === "APPROVED";
    if (filter === "scheduled") return c.scheduledDate !== null;
    if (filter === "manual") return c.source === "manual";
    if (filter === "ai") return c.source === "ai_generated";
    return true;
  });

  // ── Analyze gaps ──
  const missingFormats = (() => {
    const existing = new Set(creatives.map((c) => c.format));
    const recommended = ["Single Image Ad", "Video Ad", "Carousel Ad", "Story Ad", "Reel"];
    return recommended.filter((f) => !existing.has(f));
  })();

  const missingFunnelStages = (() => {
    const existing = new Set(creatives.map((c) => c.funnelStage).filter(Boolean));
    return ["TOFU", "MOFU", "BOFU"].filter((s) => !existing.has(s));
  })();

  // ── Section tabs ──
  const sections: Array<{ key: Section; label: string; icon: React.ElementType }> = [
    { key: "overview", label: "Übersicht", icon: Eye },
    { key: "library", label: "Bibliothek", icon: LayoutGrid },
    { key: "suggestions", label: "Vorschläge", icon: Lightbulb },
    { key: "beta", label: "Beta Studio", icon: FlaskConical },
  ];

  if (isLoading) {
    return (
      <div className="flex min-h-[400px] flex-col items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        <p className="mt-4 text-sm text-muted-foreground">Lade Creatives...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Section Navigation */}
      <div data-tour="creatives-sub-tabs" className="flex items-center gap-1 rounded-xl border border-border/60 bg-muted/30 p-1">
        {sections.map((s) => (
          <button
            key={s.key}
            onClick={() => setSection(s.key)}
            data-tour={`creatives-sub-tab-${s.key}`}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition-all ${
              section === s.key
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <s.icon className="h-3.5 w-3.5" />
            {s.label}
            {s.key === "beta" && (
              <Badge variant="outline" className="ml-1 px-1.5 py-0 text-[10px] font-medium text-orange-600 border-orange-200">
                Beta
              </Badge>
            )}
          </button>
        ))}
      </div>

      {/* Hidden file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,video/mp4,video/quicktime,video/webm"
        multiple
        className="hidden"
        onChange={(e) => handleUpload(e.target.files)}
      />

      {/* ════════════════════════════════════════ */}
      {/* OVERVIEW — Brain-powered Control Tower */}
      {/* ════════════════════════════════════════ */}
      {section === "overview" && (
        <div className="space-y-5">

          {/* ── Alert Bars ── */}
          {dashboard?.alerts.map((alert, i) => (
            <div
              key={i}
              className={`flex items-center justify-between rounded-xl px-4 py-3 text-sm font-medium ${
                alert.type === "critical" ? "border border-red-200 bg-red-50 text-red-800 dark:border-red-900/30 dark:bg-red-950/20 dark:text-red-300" :
                alert.type === "warning" ? "border border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/30 dark:bg-amber-950/20 dark:text-amber-300" :
                "border border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-900/30 dark:bg-blue-950/20 dark:text-blue-300"
              }`}
            >
              <div className="flex items-center gap-2">
                {alert.type === "critical" ? <XCircle className="h-4 w-4" /> :
                 alert.type === "warning" ? <AlertTriangle className="h-4 w-4" /> :
                 <AlertCircle className="h-4 w-4" />}
                {alert.message}
              </div>
              {alert.actionLabel && (
                <Button size="sm" variant="ghost" className="h-7 gap-1 text-xs font-semibold">
                  {alert.actionLabel} <ChevronRight className="h-3 w-3" />
                </Button>
              )}
            </div>
          ))}

          {/* ── KPI Cards ── */}
          <div data-tour="creatives-kpis" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {(dashboard?.kpiCards || []).map((card, i) => (
              <div
                key={i}
                className={`cursor-pointer rounded-xl border px-4 py-3 transition-all hover:shadow-sm ${
                  card.severity === "red" ? "border-red-200 bg-red-50/50 dark:border-red-900/30 dark:bg-red-950/10" :
                  card.severity === "yellow" ? "border-amber-200 bg-amber-50/30 dark:border-amber-900/30 dark:bg-amber-950/10" :
                  card.severity === "green" ? "border-emerald-200 bg-emerald-50/30 dark:border-emerald-900/30 dark:bg-emerald-950/10" :
                  "border-border/60 bg-muted/20"
                }`}
              >
                <p className={`text-2xl font-bold tracking-tight ${
                  card.severity === "red" ? "text-red-600" :
                  card.severity === "yellow" ? "text-amber-600" :
                  card.severity === "green" ? "text-emerald-600" : ""
                }`}>{card.value}</p>
                <p className="text-xs font-medium">{card.label}</p>
                <p className={`mt-0.5 text-[10px] ${
                  card.severity === "red" ? "text-red-600/80" :
                  card.severity === "yellow" ? "text-amber-600/80" :
                  "text-muted-foreground"
                }`}>{card.subLabel}</p>
              </div>
            ))}
          </div>

          {/* ── Strategist Summary ── */}
          <div data-tour="creatives-strategist" className="rounded-2xl border border-indigo-100 bg-indigo-50/30 p-5 dark:border-indigo-900/30 dark:bg-indigo-950/10">
            <div className="mb-3 flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-indigo-600" />
              <h3 className="text-sm font-semibold text-indigo-900 dark:text-indigo-200">
                Creative Strategist
              </h3>
            </div>
            <p className="text-sm leading-relaxed text-indigo-800/80 dark:text-indigo-300/80">
              {dashboard?.strategistSummary || "Lade Analyse..."}
            </p>
          </div>

          {/* ── Next Best Actions ── */}
          {dashboard && dashboard.nextActions.length > 0 && (
            <div>
              <h3 className="mb-3 text-sm font-semibold">Nächste Schritte</h3>
              <div className="space-y-2">
                {dashboard.nextActions.map((action, i) => (
                  <div
                    key={i}
                    className={`flex items-center justify-between rounded-xl border px-4 py-3 ${
                      action.priority === "critical" ? "border-red-200 bg-red-50/30 dark:border-red-900/30 dark:bg-red-950/10" :
                      action.priority === "high" ? "border-amber-200 bg-amber-50/20 dark:border-amber-900/30 dark:bg-amber-950/10" :
                      "border-border/60 bg-muted/10"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div className={`mt-0.5 h-2 w-2 shrink-0 rounded-full ${
                        action.priority === "critical" ? "bg-red-500" :
                        action.priority === "high" ? "bg-amber-500" :
                        action.priority === "medium" ? "bg-blue-500" : "bg-emerald-500"
                      }`} />
                      <div>
                        <p className="text-sm font-medium">{action.title}</p>
                        <p className="text-xs text-muted-foreground">{action.description}</p>
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      className="shrink-0 gap-1 text-xs"
                      onClick={() => {
                        if (action.actionType === "navigate:calendar") { /* Calendar lives in its own tab now */ }
                        else if (action.actionType === "navigate:upload") fileInputRef.current?.click();
                        else if (action.actionType.startsWith("filter:")) {
                          const [, , value] = action.actionType.split(":");
                          setFilter(value || "all");
                          setSection("library");
                        }
                      }}
                    >
                      {action.actionLabel}
                      <ChevronRight className="h-3 w-3" />
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ── Approval Queue ── */}
          {dashboard && dashboard.approvalQueue.length > 0 && (
            <div id="approval-queue">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold">Freigabe-Queue</h3>
                {(() => {
                  const readyToSend = creatives.filter((c) => c.approvalStatus === "not_requested" && c.status !== "GENERATING" && (c.imageUrl || c.videoUrl));
                  if (!CLIENT_PORTAL_ENABLED || readyToSend.length === 0) return null;
                  return (
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1.5 text-xs"
                      onClick={async () => {
                        try {
                          await fetch("/api/creatives/request-approval", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ creativeIds: readyToSend.map((c) => c.id) }),
                          });
                          toast.success(`${readyToSend.length} Creatives zur Freigabe gesendet`);
                          fetchCreatives();
                        } catch { toast.error("Fehler"); }
                      }}
                    >
                      <ArrowRight className="h-3 w-3" />
                      {readyToSend.length} zur Freigabe senden
                    </Button>
                  );
                })()}
              </div>

              <div className="space-y-2">
                {dashboard.approvalQueue.map((item) => (
                  <div
                    key={item.id}
                    className={`flex items-center gap-3 rounded-lg border px-3 py-2.5 ${
                      item.isUrgent ? "border-red-200 bg-red-50/50 dark:border-red-900/30 dark:bg-red-950/10" :
                      item.approvalStatus === "changes_requested" ? "border-amber-200 bg-amber-50/30 dark:border-amber-900/30 dark:bg-amber-950/10" :
                      item.approvalStatus === "approved" ? "border-emerald-200 bg-emerald-50/30 dark:border-emerald-900/30 dark:bg-emerald-950/10" :
                      "border-orange-200 bg-orange-50/30 dark:border-orange-900/30 dark:bg-orange-950/10"
                    }`}
                  >
                    <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-muted">
                      {(() => {
                        const isVid = item.mediaType === "video";
                        const thumb = item.thumbnailUrl || item.imageUrl;
                        if (thumb) {
                          return (
                            <>
                              <img src={thumb} alt="" className="h-full w-full object-cover" />
                              {isVid && (
                                <div className="absolute inset-0 flex items-center justify-center bg-black/20">
                                  <Play className="h-3 w-3 text-white" />
                                </div>
                              )}
                            </>
                          );
                        }
                        return isVid
                          ? <div className="flex h-full w-full items-center justify-center bg-slate-100"><Play className="h-4 w-4 text-muted-foreground" /></div>
                          : <Video className="h-full w-full p-2 text-muted-foreground" />;
                      })()}
                    </div>

                    <div className="flex-1 min-w-0">
                      <p className="truncate text-sm font-medium">{item.headline}</p>
                      <div className="flex items-center gap-2 text-[11px]">
                        {item.isUrgent && (
                          <span className="font-semibold text-red-600">DRINGEND</span>
                        )}
                        {item.approvalStatus === "pending_client" && !item.isUrgent && (
                          <span className="text-orange-600">{CLIENT_PORTAL_ENABLED ? "Warte auf Kunde" : "Wartet auf Freigabe"} ({item.daysSinceRequest}d)</span>
                        )}
                        {item.approvalStatus === "changes_requested" && (
                          <span className="text-amber-700">Änderungen angefordert</span>
                        )}
                        {item.approvalStatus === "approved" && (
                          <span className="text-emerald-600">Freigegeben</span>
                        )}
                        {item.commentCount > 0 && (
                          <span className="flex items-center gap-0.5 text-muted-foreground">
                            <MessageSquare className="h-3 w-3" /> {item.commentCount}
                          </span>
                        )}
                        {item.hoursUntilScheduled !== null && item.hoursUntilScheduled > 0 && (
                          <span className="flex items-center gap-0.5 text-muted-foreground">
                            <Clock className="h-3 w-3" /> Upload in {item.hoursUntilScheduled}h
                          </span>
                        )}
                      </div>
                    </div>

                    <Badge variant="outline" className="shrink-0 text-[10px]">{item.format}</Badge>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ── Planning Preview (7 days) ── */}
          {dashboard && (
            <div>
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold">Nächste 7 Tage</h3>
                <span className="text-xs text-muted-foreground">
                  Zum Kalender-Tab für Details
                </span>
              </div>
              <div className="grid grid-cols-7 gap-2">
                {dashboard.planningPreview.map((day) => (
                  <div
                    key={day.date}
                    className={`rounded-lg border px-2 py-2.5 text-center ${
                      day.isToday ? "border-indigo-300 bg-indigo-50/50 dark:border-indigo-800 dark:bg-indigo-950/20" :
                      day.isGap ? "border-red-200 bg-red-50/30 dark:border-red-900/30 dark:bg-red-950/10" :
                      day.isWeekend ? "border-border/30 bg-muted/10 opacity-50" :
                      "border-border/60 bg-muted/20"
                    }`}
                  >
                    <p className={`text-[10px] font-medium ${day.isToday ? "text-indigo-600" : "text-muted-foreground"}`}>
                      {day.dayName}
                    </p>
                    <p className="text-lg font-bold">{day.creativeCount}</p>
                    {day.creativeCount > 0 ? (
                      <div className="flex justify-center gap-0.5">
                        {day.approvedCount > 0 && <CircleDot className="h-2.5 w-2.5 text-emerald-500" />}
                        {day.pendingCount > 0 && <CircleDot className="h-2.5 w-2.5 text-amber-500" />}
                      </div>
                    ) : day.isGap ? (
                      <p className="text-[9px] font-medium text-red-500">Lücke</p>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ── Upload Zone ── */}
          <div
            className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-border/60 bg-muted/20 py-10 transition-colors hover:border-orange-300 hover:bg-orange-50/30"
            onClick={() => setShowUploadDialog(true)}
          >
            <Upload className="h-7 w-7 text-muted-foreground" />
            <p className="mt-2 text-sm font-medium">Creative hochladen</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Bild oder Video mit Ad-Details hochladen
            </p>
          </div>

          {/* ── Recent Creatives ── */}
          {creatives.length > 0 && (
            <div>
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-medium text-muted-foreground">Neueste Creatives</h3>
                <Button variant="ghost" size="sm" onClick={() => setSection("library")} className="gap-1 text-xs">
                  Alle anzeigen <ArrowRight className="h-3 w-3" />
                </Button>
              </div>
              <div className="columns-2 gap-3 sm:columns-3 lg:columns-4 [&>*]:mb-3 [&>*]:break-inside-avoid">
                {creatives.slice(0, 4).map((c) => (
                  <MiniCreativeCard key={c.id} creative={c} onUpdate={fetchCreatives} />
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ════════════════════════════════════════ */}
      {/* LIBRARY */}
      {/* ════════════════════════════════════════ */}
      {section === "library" && (
        <div data-tour="creatives-library" className="space-y-4">
          {/* Library header */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Filter className="h-4 w-4 text-muted-foreground" />
              {[
                { key: "all", label: "Alle" },
                { key: "image", label: "Bilder" },
                { key: "video", label: "Videos" },
                { key: "approved", label: "Freigegeben" },
                { key: "manual", label: "Manuell" },
                { key: "ai", label: "KI" },
              ].map((f) => (
                <button
                  key={f.key}
                  onClick={() => setFilter(f.key)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition-all ${
                    filter === f.key
                      ? "bg-foreground text-background"
                      : "bg-muted text-muted-foreground hover:bg-muted/80"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <Button size="sm" onClick={() => setShowUploadDialog(true)} className="gap-1.5">
              <Upload className="h-3.5 w-3.5" />
              Hochladen
            </Button>
          </div>

          {/* Upload drop zone (compact) */}
          <div
            className="flex cursor-pointer items-center justify-center rounded-xl border-2 border-dashed border-border/40 bg-muted/10 py-6 transition-colors hover:border-orange-300 hover:bg-orange-50/30"
            onClick={() => setShowUploadDialog(true)}
          >
            <p className="text-xs text-muted-foreground">
              Creative mit Ad-Details hochladen
            </p>
          </div>

          {/* Creative grid */}
          {filteredCreatives.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16">
              <ImageIcon className="h-10 w-10 text-muted-foreground/40" />
              <p className="mt-3 text-sm text-muted-foreground">
                {filter === "all" ? "Noch keine Creatives vorhanden" : "Keine Creatives für diesen Filter"}
              </p>
            </div>
          ) : (
            <div className="columns-1 gap-4 sm:columns-2 lg:columns-3 [&>*]:mb-4 [&>*]:break-inside-avoid">
              {filteredCreatives.map((c) => (
                <LibraryCreativeCard
                  key={c.id}
                  creative={c}
                  onUpdate={fetchCreatives}
                  clientName={client.name}
                  clientLogo={client.logoUrl}
                  clientWebsite={client.website}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* ════════════════════════════════════════ */}
      {/* SUGGESTIONS */}
      {/* ════════════════════════════════════════ */}
      {section === "suggestions" && (
        <div className="space-y-6">
          <div data-tour="creatives-suggestions" className="rounded-2xl border border-border/60 p-5">
            <div className="mb-4 flex items-center gap-2">
              <Lightbulb className="h-4 w-4 text-amber-500" />
              <h3 className="text-sm font-semibold">KI-Vorschläge</h3>
            </div>

            {creatives.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Lade zuerst Creatives hoch, damit die KI deinen Creative-Mix analysieren und Vorschläge machen kann.
              </p>
            ) : (
              <div className="space-y-4">
                {/* Missing formats */}
                {missingFormats.length > 0 && (
                  <SuggestionCard
                    type="format"
                    title="Fehlende Formate"
                    description={`Dir fehlen: ${missingFormats.join(", ")}. Für maximale Reichweite solltest du alle Formate abdecken.`}
                    action="Zum Upload"
                    onAction={() => { setSection("library"); }}
                  />
                )}

                {/* Missing funnel stages */}
                {missingFunnelStages.length > 0 && (
                  <SuggestionCard
                    type="funnel"
                    title="Fehlende Funnel-Stufen"
                    description={`${missingFunnelStages.join(", ")} fehlen in deinem Creative-Mix. ${
                      missingFunnelStages.includes("BOFU") ? "Ohne BOFU-Ads fehlt die Conversion-Stufe." : ""
                    }`}
                    action="Creative erstellen"
                    onAction={() => { setSection("library"); }}
                  />
                )}

                {/* Video suggestion if no videos */}
                {stats && stats.videos === 0 && (
                  <SuggestionCard
                    type="video"
                    title="Keine Video-Creatives"
                    description="Videos haben im Durchschnitt eine 30% höhere Engagement-Rate als Bilder. Erstelle mindestens 2 Video-Ads."
                    action="Video hochladen"
                    onAction={() => fileInputRef.current?.click()}
                  />
                )}

                {/* Variation suggestion */}
                {creatives.length > 0 && creatives.length < 5 && (
                  <SuggestionCard
                    type="variation"
                    title="Mehr Variationen testen"
                    description={`Du hast nur ${creatives.length} Creatives. Empfehlung: Mindestens 5-7 Variationen für aussagekräftige A/B-Tests.`}
                    action="Mehr hochladen"
                    onAction={() => fileInputRef.current?.click()}
                  />
                )}

                {/* Always show hook suggestion */}
                <SuggestionCard
                  type="hooks"
                  title="Hook-Ideen vom Brain"
                  description="Basierend auf deinem Client Brain und Branchenwissen können wir Hook-Vorschläge generieren. Nutze den Brain Chat im Strategie- oder Creative-Modus."
                  action="Brain Chat öffnen"
                  onAction={() => {
                    // Trigger AI panel if available
                    const event = new CustomEvent("triggerAIPanel", { detail: { mode: "creative" } });
                    window.dispatchEvent(event);
                  }}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* ════════════════════════════════════════ */}
      {/* BETA STUDIO */}
      {/* ════════════════════════════════════════ */}
      {section === "beta" && (
        <div data-tour="creatives-beta-studio" className="space-y-4">
          <div className="flex items-center gap-2 rounded-xl border border-orange-200 bg-orange-50/50 px-4 py-3 dark:border-orange-900/30 dark:bg-orange-950/10">
            <FlaskConical className="h-4 w-4 text-orange-600" />
            <p className="text-sm text-orange-800 dark:text-orange-300">
              <strong>Beta Studio</strong> — KI-generierte Creatives basierend auf deiner Strategie.
              Diese Funktion ist experimentell und wird weiterentwickelt.
            </p>
          </div>

          <CreativeFlow
            clientId={client.id}
            clientName={client.name}
            strategy={activeStrategy || null}
          />
        </div>
      )}
      {/* ── Upload Dialog ── */}
      <CreativeUploadDialog
        clientId={client.id}
        open={showUploadDialog}
        onOpenChange={setShowUploadDialog}
        onUploaded={fetchCreatives}
      />
    </div>
  );
}

// ── Sub-Components ──

function _StatCard({ label, value, highlight }: { label: string; value: number; highlight?: boolean }) {
  return (
    <div className={`rounded-xl border px-4 py-3 ${highlight && value > 0 ? "border-orange-200 bg-orange-50/30 dark:border-orange-900/30 dark:bg-orange-950/10" : "border-border/60 bg-muted/20"}`}>
      <p className={`text-2xl font-bold tracking-tight ${highlight && value > 0 ? "text-orange-600" : ""}`}>{value}</p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}

function MiniCreativeCard({ creative, onUpdate }: { creative: Creative; onUpdate: () => void }) {
  const [acting, setActing] = useState(false);

  const handleApprove = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setActing(true);
    try {
      await fetch(`/api/creatives/${creative.id}/approve`, { method: "POST" });
      toast.success("Creative freigegeben");
      onUpdate();
    } catch { toast.error("Fehler"); }
    finally { setActing(false); }
  };

  const handleSendToClient = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setActing(true);
    try {
      await fetch("/api/creatives/request-approval", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ creativeIds: [creative.id] }),
      });
      toast.success("An Kunden gesendet");
      onUpdate();
    } catch { toast.error("Fehler"); }
    finally { setActing(false); }
  };

  const statusLabel = creative.approvalStatus === "approved" ? "Freigegeben"
    : creative.approvalStatus === "pending_client" ? (CLIENT_PORTAL_ENABLED ? "Beim Kunden" : "Wartet auf Freigabe")
    : creative.approvalStatus === "changes_requested" ? "Änderung gewünscht"
    : "Entwurf";
  const statusColor = creative.approvalStatus === "approved" ? "bg-emerald-100 text-emerald-700"
    : creative.approvalStatus === "pending_client" ? "bg-orange-100 text-orange-700"
    : creative.approvalStatus === "changes_requested" ? "bg-amber-100 text-amber-700"
    : "bg-slate-100 text-slate-600";

  return (
    <div className="group relative overflow-hidden rounded-xl border border-border/60 bg-background">
      <div
        className="overflow-hidden bg-muted relative"
        style={{ aspectRatio: getCreativeAspectRatio(creative.format, creative.platform) }}
      >
        {(() => {
          const isVid = creative.mediaType === "video" || !!creative.videoUrl;
          const thumb = creative.thumbnailUrl || creative.imageUrl;
          if (isVid && creative.videoUrl) {
            return (
              <video
                src={creative.videoUrl}
                poster={thumb || undefined}
                controls
                preload="metadata"
                playsInline
                className="h-full w-full object-cover"
              />
            );
          }
          if (isVid && thumb) {
            return (
              <>
                <img src={thumb} alt="" className="h-full w-full object-cover" />
                <div className="absolute inset-0 flex items-center justify-center bg-black/20">
                  <div className="flex h-8 w-8 items-center justify-center rounded-full bg-white/90 shadow">
                    <Play className="h-3.5 w-3.5 text-slate-800 ml-0.5" />
                  </div>
                </div>
              </>
            );
          }
          if (creative.imageUrl) {
            return <img src={creative.imageUrl} alt="" className="h-full w-full object-cover" />;
          }
          if (isVid) {
            return (
              <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-muted to-muted/80">
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-background/80 shadow-sm">
                  <Play className="h-3.5 w-3.5 text-muted-foreground ml-0.5" />
                </div>
              </div>
            );
          }
          return (
            <div className="flex h-full items-center justify-center">
              <ImageIcon className="h-8 w-8 text-muted-foreground/30" />
            </div>
          );
        })()}

        {/* Hover Actions Overlay */}
        {(creative.approvalStatus === "not_requested" || (!CLIENT_PORTAL_ENABLED && creative.approvalStatus === "pending_client")) && !acting && (
          <div className="absolute inset-0 bg-black/50 flex items-center justify-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
            <button onClick={handleApprove} className="rounded-full bg-emerald-500 p-2 text-white hover:bg-emerald-600 transition-colors" title={CLIENT_PORTAL_ENABLED ? "Intern freigeben" : "Freigeben"}>
              <Check className="h-4 w-4" />
            </button>
            {CLIENT_PORTAL_ENABLED && (
              <button onClick={handleSendToClient} className="rounded-full bg-orange-500 p-2 text-white hover:bg-orange-600 transition-colors" title="An Kunden senden">
                <ArrowRight className="h-4 w-4" />
              </button>
            )}
          </div>
        )}
        {acting && (
          <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
            <Loader2 className="h-6 w-6 text-white animate-spin" />
          </div>
        )}
      </div>
      <div className="p-2">
        <div className="flex items-center justify-between gap-1">
          <div className="flex items-center gap-1">
            <Badge variant="outline" className="text-[10px] px-1.5 py-0">{creative.format}</Badge>
          </div>
          <Badge className={`text-[9px] px-1.5 py-0 font-medium border-0 ${statusColor}`}>
            {statusLabel}
          </Badge>
        </div>
        {creative.headline && (
          <p className="mt-1 truncate text-xs font-medium">{creative.headline}</p>
        )}
        {creative.scheduledDate && (
          <p className="mt-0.5 text-[10px] text-indigo-600 flex items-center gap-1">
            <Calendar className="h-2.5 w-2.5" />
            {new Date(creative.scheduledDate).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" })}
          </p>
        )}
      </div>
    </div>
  );
}

function LibraryCreativeCard({ creative, onUpdate, clientName, clientLogo, clientWebsite }: {
  creative: Creative;
  onUpdate: () => void;
  clientName: string;
  clientLogo: string | null;
  clientWebsite: string | null;
}) {
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const [scheduling, setScheduling] = useState(false);
  const dateInputRef = useRef<HTMLInputElement>(null);

  // Set the date picker `min` attribute only after mount so server (UTC) and
  // client (local) render identical HTML. Avoids hydration mismatch when the
  // current UTC date differs from the client's local date.
  const [minDate, setMinDate] = useState<string>("");
  useEffect(() => {
    setMinDate(new Date().toISOString().split("T")[0]);
  }, []);

  const canEdit = creative.approvalStatus !== "approved";

  const handleSchedule = async (isoDate: string) => {
    if (!isoDate) return;
    setScheduling(true);
    try {
      const res = await fetch(`/api/creatives/${creative.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scheduledDate: new Date(isoDate).toISOString() }),
      });
      if (!res.ok) throw new Error("API failed");
      toast.success("Datum eingeplant");
      onUpdate();
    } catch {
      toast.error("Fehler beim Einplanen");
    } finally {
      setScheduling(false);
    }
  };

  const openDatePicker = () => {
    const input = dateInputRef.current;
    if (!input) return;
    if (typeof input.showPicker === "function") {
      try { input.showPicker(); return; } catch { /* fallthrough */ }
    }
    input.focus();
    input.click();
  };

  const handleSendToApproval = async () => {
    try {
      await fetch("/api/creatives/request-approval", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ creativeIds: [creative.id] }),
      });
      toast.success("Zur Kundenfreigabe gesendet");
      onUpdate();
    } catch { toast.error("Fehler"); }
  };

  const handleInternalApprove = async () => {
    try {
      await fetch(`/api/creatives/${creative.id}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      toast.success(CLIENT_PORTAL_ENABLED ? "Intern freigegeben" : "Creative freigegeben");
      onUpdate();
    } catch { toast.error("Fehler"); }
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await fetch(`/api/creatives/${creative.id}`, { method: "DELETE" });
      toast.success("Creative gelöscht");
      setShowDeleteConfirm(false);
      onUpdate();
    } catch {
      toast.error("Fehler beim Löschen");
    } finally {
      setDeleting(false);
    }
  };

  // Approval status display
  const approvalBadge = (() => {
    const s = creative.approvalStatus || "not_requested";
    if (s === "approved") return { label: "Freigegeben", cls: "bg-emerald-500 text-white" };
    if (s === "pending_client") return { label: CLIENT_PORTAL_ENABLED ? "Warte auf Kunde" : "Wartet auf Freigabe", cls: "bg-orange-400 text-white" };
    if (s === "changes_requested") return { label: "Änderungen", cls: "bg-amber-500 text-white" };
    if (s === "overdue") return { label: "Überfällig", cls: "bg-red-500 text-white" };
    // not_requested
    const status = creative.status;
    if (status === "GENERATING") return { label: "Wird generiert", cls: "bg-white/90 text-foreground" };
    return { label: "Entwurf", cls: "bg-white/90 text-foreground" };
  })();

  return (
    <div className="group relative overflow-hidden rounded-2xl border border-border/60 bg-background transition-shadow hover:shadow-md">
      {/* Meta Ad Preview — fixed max height, scrollable to prevent card from growing */}
      <div className="relative max-h-[480px] overflow-y-auto overscroll-contain" style={{ scrollbarWidth: "thin" }}>
        <MetaAdPreview
          creative={{
            headline: creative.headline,
            primaryText: creative.primaryText,
            description: creative.description,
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
          pageName={clientName}
          pageLogo={clientLogo}
          fallbackWebsiteUrl={clientWebsite}
          hideEngagement
        />

        {/* Overlay badges — sticky so they stay visible when scrolling */}
        <div className="sticky top-0 left-0 right-0 z-10 pointer-events-none" style={{ marginBottom: "-28px" }}>
          <div className="flex items-start justify-between px-2 pt-2">
            <Badge className={`text-[10px] ${approvalBadge.cls} pointer-events-auto`}>
              {approvalBadge.label}
            </Badge>
            <div className="flex items-center gap-1">
              {creative._count?.comments ? (
                <Badge variant="outline" className="bg-white/80 text-[10px] gap-0.5 pointer-events-auto">
                  {creative._count.comments} Komm.
                </Badge>
              ) : null}
              <Badge variant="outline" className="bg-white/80 text-[10px] pointer-events-auto">
                {creative.source === "manual" ? "Manuell" : "KI"}
              </Badge>
            </div>
          </div>
        </div>
      </div>

      {/* Tags + Actions */}
      <div className="p-3 space-y-2">
        <div className="flex flex-wrap gap-1">
          <Badge variant="outline" className="text-[10px] px-1.5 py-0">{creative.platform}</Badge>
          <Badge variant="outline" className="text-[10px] px-1.5 py-0">{creative.format}</Badge>
          {creative.funnelStage && (
            <Badge variant="outline" className="text-[10px] px-1.5 py-0 border-dashed">{creative.funnelStage}</Badge>
          )}
          {creative.scheduledDate && (
            <Badge variant="outline" className="text-[10px] px-1.5 py-0 border-dashed">
              {new Date(creative.scheduledDate).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" })}
            </Badge>
          )}
        </div>

        {/* Actions based on approval state */}
        <div className="flex items-center gap-1.5 pt-1">
          {(creative.approvalStatus === "not_requested" || !creative.approvalStatus) && creative.status !== "GENERATING" && CLIENT_PORTAL_ENABLED && (
            <>
              <Button size="sm" variant="outline" onClick={handleSendToApproval} className="h-7 gap-1 text-xs">
                <ArrowRight className="h-3 w-3" />
                Zur Freigabe
              </Button>
              <Button size="sm" variant="ghost" onClick={handleInternalApprove} className="h-7 gap-1 text-xs text-emerald-600">
                <Check className="h-3 w-3" />
              </Button>
            </>
          )}
          {/* Ohne Kundenportal gibt die Agentur selbst endgültig frei */}
          {!CLIENT_PORTAL_ENABLED && creative.approvalStatus !== "approved" && creative.status !== "GENERATING" && (
            <Button size="sm" variant="outline" onClick={handleInternalApprove} className="h-7 gap-1 text-xs text-emerald-600">
              <Check className="h-3 w-3" />
              Freigeben
            </Button>
          )}
          {CLIENT_PORTAL_ENABLED && creative.approvalStatus === "changes_requested" && (
            <Button size="sm" variant="outline" onClick={handleSendToApproval} className="h-7 gap-1 text-xs">
              <ArrowRight className="h-3 w-3" />
              Erneut senden
            </Button>
          )}
          {/* Schedule button — opens native browser date picker */}
          {!creative.scheduledDate && creative.status !== "GENERATING" && (
            <div className="relative">
              <input
                ref={dateInputRef}
                type="date"
                min={minDate}
                onChange={(e) => { if (e.target.value) handleSchedule(e.target.value); }}
                aria-hidden="true"
                tabIndex={-1}
                className="pointer-events-none absolute inset-0 h-0 w-0 opacity-0"
              />
              <Button
                size="sm"
                variant="outline"
                disabled={scheduling}
                onClick={openDatePicker}
                className="h-7 gap-1 text-xs text-indigo-600 border-indigo-200 hover:bg-indigo-50"
              >
                <Calendar className="h-3 w-3" />
                {scheduling ? "Plane…" : "Einplanen"}
              </Button>
            </div>
          )}
          {creative.scheduledDate && (
            <Badge variant="outline" className="text-[10px] text-indigo-600 border-indigo-200 gap-1">
              <Calendar className="h-2.5 w-2.5" />
              {new Date(creative.scheduledDate).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" })}
            </Badge>
          )}
          {canEdit && (
            <Button size="sm" variant="ghost" onClick={() => setShowEdit(true)} className="h-7 gap-1 text-xs text-slate-500 hover:text-indigo-600">
              <Pencil className="h-3 w-3" />
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => setShowDeleteConfirm(true)} className="ml-auto h-7 text-xs text-red-500 hover:text-red-600">
            <X className="h-3 w-3" />
          </Button>
        </div>
      </div>

      {/* Edit Dialog */}
      <CreativeEditDialog
        creative={canEdit ? {
          id: creative.id,
          headline: creative.headline,
          primaryText: creative.primaryText,
          description: creative.description,
          callToAction: creative.callToAction,
          websiteUrl: creative.websiteUrl,
          displayLink: creative.displayLink,
          platform: creative.platform,
          format: creative.format,
          funnelStage: creative.funnelStage,
          campaignType: creative.campaignType,
          pillar: creative.pillar,
          mediaType: creative.mediaType,
          imageUrl: creative.imageUrl,
          videoUrl: creative.videoUrl,
          thumbnailUrl: creative.thumbnailUrl,
        } : null}
        open={showEdit}
        onOpenChange={setShowEdit}
        onSaved={onUpdate}
        clientName={clientName}
        clientLogo={clientLogo}
        clientWebsite={clientWebsite}
      />

      {/* Delete confirmation overlay */}
      {showDeleteConfirm && (
        <div className="absolute inset-0 z-10 flex items-center justify-center rounded-2xl bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-[240px] rounded-xl bg-white p-4 shadow-xl border border-slate-100">
            <div className="flex h-10 w-10 mx-auto items-center justify-center rounded-xl bg-red-50 border border-red-100 mb-3">
              <AlertTriangle className="h-4.5 w-4.5 text-red-500" />
            </div>
            <p className="text-[13px] font-semibold text-slate-900 text-center">
              Creative löschen?
            </p>
            <p className="mt-1.5 text-[11px] text-slate-500 text-center leading-relaxed">
              Änderungen können nicht rückgängig gemacht werden. Kommentare und Verlauf gehen ebenfalls verloren.
            </p>
            <div className="mt-4 flex gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setShowDeleteConfirm(false)}
                disabled={deleting}
                className="flex-1 h-8 text-[11px]"
              >
                Abbrechen
              </Button>
              <Button
                size="sm"
                onClick={handleDelete}
                disabled={deleting}
                className="flex-1 h-8 text-[11px] bg-red-500 text-white hover:bg-red-600 border-0"
              >
                {deleting ? <Loader2 className="h-3 w-3 animate-spin" /> : "Endgültig löschen"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SuggestionCard({
  type, title, description, action, onAction,
}: {
  type: string;
  title: string;
  description: string;
  action: string;
  onAction: () => void;
}) {
  const icons: Record<string, React.ElementType> = {
    format: LayoutGrid,
    funnel: ArrowRight,
    video: Video,
    variation: Plus,
    hooks: Sparkles,
  };
  const Icon = icons[type] || Lightbulb;

  return (
    <div className="flex items-start gap-3 rounded-xl border border-border/60 p-4">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-50 dark:bg-amber-950/30">
        <Icon className="h-4 w-4 text-amber-600" />
      </div>
      <div className="flex-1">
        <h4 className="text-sm font-medium">{title}</h4>
        <p className="mt-0.5 text-xs text-muted-foreground leading-relaxed">{description}</p>
        <Button size="sm" variant="ghost" onClick={onAction} className="mt-2 h-7 gap-1 px-2 text-xs">
          {action}
          <ArrowRight className="h-3 w-3" />
        </Button>
      </div>
    </div>
  );
}

