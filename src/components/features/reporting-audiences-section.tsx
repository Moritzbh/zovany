"use client";

import { useEffect, useState, useCallback } from "react";
import {
  Loader2,
  AlertCircle,
  Shield,
  ShieldAlert,
  Globe,
  Link,
  Clock,
  PlayCircle,
  ThumbsUp,
  Heart,
  Users,

  CheckCircle2,
  XCircle,
  Lightbulb,
  Database,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

interface Audience {
  id: string;
  name: string;
  audienceType: string;
  funnelStage: string | null;
  status: string;
  approximateSize: number | null;
  retentionDays: number;
  lookalikeRatio: number | null;
  metaAudienceId: string | null;
  usedInCampaigns: number;
  createdAt: string;
  lastSyncedAt: string | null;
}

interface Opportunity {
  type: string;
  title: string;
  description: string;
  priority: string;
  dataPoints: number;
}

interface PixelStatus {
  connected: boolean;
  recentEvents: number;
  recentPurchases: number;
}

interface AudienceDashboard {
  audiences: Audience[];
  opportunities: Opportunity[];
  pixelStatus: PixelStatus;
}

/* ------------------------------------------------------------------ */
/*  Constants                                                          */
/* ------------------------------------------------------------------ */

const AUDIENCE_TYPE_CONFIG: Record<
  string,
  { icon: typeof Globe; label: string }
> = {
  website_all: { icon: Globe, label: "Website-Besucher" },
  website_url: { icon: Link, label: "URL-Besucher" },
  website_top25: { icon: Clock, label: "Top 25% Besucher" },
  engagement_video: { icon: PlayCircle, label: "Video-Zuschauer" },
  engagement_page: { icon: ThumbsUp, label: "Seiten-Interaktion" },
  engagement_ig: { icon: Heart, label: "IG-Interaktion" },
  lookalike: { icon: Users, label: "Lookalike Audience" },
};

const STATUS_STYLES: Record<string, { label: string; className: string }> = {
  READY: { label: "Bereit", className: "bg-emerald-50 text-emerald-700" },
  POPULATING: { label: "Wird aufgebaut...", className: "bg-amber-50 text-amber-700" },
  TOO_SMALL: { label: "Zu klein", className: "bg-red-50 text-red-700" },
  ERROR: { label: "Fehler", className: "bg-red-50 text-red-700" },
};

const PRIORITY_STYLES: Record<string, { label: string; className: string }> = {
  HIGH: { label: "Hoch", className: "bg-red-50 text-red-700" },
  MEDIUM: { label: "Mittel", className: "bg-amber-50 text-amber-700" },
  LOW: { label: "Niedrig", className: "bg-emerald-50 text-emerald-700" },
};

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function formatSize(size: number | null): string {
  if (size == null) return "Unbekannt";
  return `~${size.toLocaleString("de-DE")} Nutzer`;
}

function relativeTime(iso: string | null): string {
  if (!iso) return "Nie synchronisiert";
  const diff = Date.now() - new Date(iso).getTime();
  const minutes = Math.floor(diff / 60000);
  if (minutes < 60) return `vor ${minutes} Min.`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `vor ${hours} Std.`;
  const days = Math.floor(hours / 24);
  return `vor ${days} Tagen`;
}

/* ------------------------------------------------------------------ */
/*  Component                                                          */
/* ------------------------------------------------------------------ */

export function ReportingAudiencesSection({ clientId }: { clientId: string }) {
  const [data, setData] = useState<AudienceDashboard | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchData = useCallback(async () => {
    try {
      const res = await fetch(`/api/clients/${clientId}/audiences`);
      if (!res.ok) throw new Error();
      const payload: AudienceDashboard = await res.json();
      setData(payload);
    } catch {
      toast.error("Fehler beim Laden der Audiences-Daten");
    } finally {
      setLoading(false);
    }
  }, [clientId]);

  useEffect(() => {
    setLoading(true);
    fetchData();
  }, [fetchData]);

  /* Loading */
  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
      </div>
    );
  }

  /* Error fallback */
  if (!data) {
    return (
      <div className="animate-app-fade-in rounded-2xl border border-slate-100 bg-white p-8 text-center">
        <AlertCircle className="mx-auto mb-3 h-6 w-6 text-slate-300" />
        <p className="text-sm text-slate-500">Keine Audiences-Daten verfügbar.</p>
      </div>
    );
  }

  const hasAudiences = data.audiences.length > 0;
  const hasOpportunities = data.opportunities.length > 0;

  return (
    <div className="animate-app-fade-in space-y-6">
      {/* ── Pixel Status Card ── */}
      <div className="animate-app-fade-in-up app-stagger-1 rounded-2xl border border-slate-100 bg-white p-6">
        {data.pixelStatus.connected ? (
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50">
              <Shield className="h-5 w-5 text-emerald-600" />
            </div>
            <div className="flex-1">
              <p className="text-[13px] font-semibold text-slate-900">
                Pixel verbunden
              </p>
              <div className="mt-1 flex items-center gap-4">
                <span className="text-[11px] text-slate-500">
                  <span className="font-medium text-slate-700">
                    {data.pixelStatus.recentEvents.toLocaleString("de-DE")}
                  </span>{" "}
                  Events (7T)
                </span>
                <span className="text-[11px] text-slate-500">
                  <span className="font-medium text-slate-700">
                    {data.pixelStatus.recentPurchases.toLocaleString("de-DE")}
                  </span>{" "}
                  Purchases (7T)
                </span>
              </div>
            </div>
            <CheckCircle2 className="h-5 w-5 text-emerald-500 shrink-0" />
          </div>
        ) : (
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-red-50">
              <ShieldAlert className="h-5 w-5 text-red-600" />
            </div>
            <div className="flex-1">
              <p className="text-[13px] font-semibold text-red-700">
                Pixel nicht verbunden
              </p>
              <p className="mt-0.5 text-[11px] text-red-500">
                Retargeting nicht möglich
              </p>
            </div>
            <XCircle className="h-5 w-5 text-red-400 shrink-0" />
          </div>
        )}
      </div>

      {/* ── Audience Cards ── */}
      {hasAudiences ? (
        <div className="space-y-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
            Audiences
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {data.audiences.map((audience) => {
              const typeConf =
                AUDIENCE_TYPE_CONFIG[audience.audienceType] ?? {
                  icon: Users,
                  label: audience.audienceType,
                };
              const TypeIcon = typeConf.icon;
              const statusBadge =
                STATUS_STYLES[audience.status] ?? STATUS_STYLES.READY;

              return (
                <div
                  key={audience.id}
                  className="animate-app-fade-in-up rounded-2xl border border-slate-100 bg-white p-5"
                >
                  {/* Name + Status */}
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <h4 className="text-[13px] font-semibold text-slate-900 leading-tight">
                      {audience.name}
                    </h4>
                    <span
                      className={`shrink-0 inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-medium ${statusBadge.className}`}
                    >
                      {statusBadge.label}
                    </span>
                  </div>

                  {/* Type badge */}
                  <div className="flex items-center gap-1.5 mb-3">
                    <TypeIcon className="h-3.5 w-3.5 text-slate-400" />
                    <span className="text-[11px] font-medium text-slate-500">
                      {typeConf.label}
                    </span>
                  </div>

                  {/* Details */}
                  <div className="space-y-1.5">
                    {audience.approximateSize != null && (
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                        <Users className="h-3 w-3 text-slate-400" />
                        {formatSize(audience.approximateSize)}
                      </div>
                    )}
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                      <Clock className="h-3 w-3 text-slate-400" />
                      {audience.retentionDays} Tage
                    </div>
                    {audience.lookalikeRatio != null && (
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                        <Users className="h-3 w-3 text-slate-400" />
                        {audience.lookalikeRatio}% Lookalike
                      </div>
                    )}
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                      <Database className="h-3 w-3 text-slate-400" />
                      In {audience.usedInCampaigns} Kampagnen verwendet
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                      <RefreshCw className="h-3 w-3 text-slate-400" />
                      {relativeTime(audience.lastSyncedAt)}
                    </div>
                  </div>

                  {/* Funnel stage */}
                  {audience.funnelStage && (
                    <div className="mt-3">
                      <span className="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-0.5 text-[10px] font-medium text-indigo-700">
                        {audience.funnelStage}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* Empty audiences state */
        <div className="animate-app-fade-in-up rounded-2xl border border-slate-100 bg-white p-8 text-center">
          <Users className="mx-auto mb-3 h-7 w-7 text-slate-300" />
          <p className="text-sm font-medium text-slate-500">
            Noch keine Audiences erstellt
          </p>
          <p className="mt-1 max-w-md mx-auto text-xs text-slate-400">
            Das Brain wird automatisch Retargeting-Audiences vorschlagen, sobald
            genug Daten vorliegen.
          </p>
        </div>
      )}

      {/* ── Opportunities / Recommendations ── */}
      {hasOpportunities && (
        <div className="animate-app-fade-in-up space-y-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
            Empfehlungen
          </p>

          <div className="space-y-2">
            {data.opportunities.map((opp, idx) => {
              const priorityBadge =
                PRIORITY_STYLES[opp.priority] ?? PRIORITY_STYLES.MEDIUM;

              return (
                <div
                  key={`${opp.type}-${idx}`}
                  className="rounded-2xl border border-slate-100 bg-white p-5"
                >
                  <div className="flex items-start gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-50">
                      <Lightbulb className="h-4 w-4 text-indigo-600" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        <p className="text-[13px] font-semibold text-slate-900">
                          {opp.title}
                        </p>
                        <span
                          className={`shrink-0 inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ${priorityBadge.className}`}
                        >
                          {priorityBadge.label}
                        </span>
                      </div>
                      <p className="text-[12px] leading-relaxed text-slate-500">
                        {opp.description}
                      </p>
                      <p className="mt-2 text-[10px] text-slate-400">
                        Basierend auf {opp.dataPoints.toLocaleString("de-DE")} Datenpunkten
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
