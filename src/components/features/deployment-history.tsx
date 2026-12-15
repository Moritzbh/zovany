"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Rocket,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Shield,
  Ban,
  Image,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

interface AuditLogEntry {
  id: string;
  action: string;
  source: string;
  targetId: string | null;
  success: boolean;
  errorMessage: string | null;
  blocked: boolean;
  blockReason: string | null;
  createdAt: string;
}

interface FailedCreative {
  id: string;
  headline: string | null;
  imageUrl: string | null;
  funnelStage: string | null;
  uploadStatus: string;
  scheduledDate: string | null;
}

interface DeploymentStats {
  deployed: number;
  failed: number;
  pending: number;
}

interface DeploymentHistoryData {
  auditLogs: AuditLogEntry[];
  failedCreatives: FailedCreative[];
  stats: DeploymentStats;
}

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

const actionLabels: Record<string, string> = {
  CAMPAIGN_CREATE: "Kampagne erstellt",
  ADSET_CREATE: "Anzeigengruppe erstellt",
  AD_CREATE: "Werbeanzeige erstellt",
  IMAGE_UPLOAD: "Bild hochgeladen",
  CAMPAIGN_UPDATE: "Kampagne aktualisiert",
  AD_PAUSE: "Anzeige pausiert",
  AD_RESUME: "Anzeige aktiviert",
};

const sourceLabels: Record<string, string> = {
  BRAIN_AUTONOMOUS: "Auto-Deploy",
  USER_MANUAL: "Manuell",
  API_DIRECT: "API",
  SYSTEM: "System",
};

function formatTime(dateStr: string): string {
  try {
    const d = new Date(dateStr);
    const now = new Date();
    const diffMs = now.getTime() - d.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);

    if (diffMins < 1) return "Gerade eben";
    if (diffMins < 60) return `vor ${diffMins} Min.`;
    if (diffHours < 24) return `vor ${diffHours} Std.`;
    return d.toLocaleDateString("de-DE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

/* ------------------------------------------------------------------ */
/*  Component                                                          */
/* ------------------------------------------------------------------ */

export function DeploymentHistory({ clientId }: { clientId: string }) {
  const [data, setData] = useState<DeploymentHistoryData | null>(null);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [retrying, setRetrying] = useState<Set<string>>(new Set());

  const fetchData = useCallback(async () => {
    try {
      const res = await fetch(`/api/clients/${clientId}/deployment-history`);
      if (res.ok) {
        setData(await res.json());
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [clientId]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleRetry = async (creativeId: string) => {
    setRetrying((prev) => new Set(prev).add(creativeId));
    try {
      const res = await fetch(`/api/creatives/${creativeId}/retry-deploy`, {
        method: "POST",
      });
      const result = await res.json();
      if (res.ok) {
        toast.success("Deployment wird erneut versucht");
        // Refresh data after short delay
        setTimeout(fetchData, 2000);
      } else {
        toast.error(result.error || "Retry fehlgeschlagen");
      }
    } catch {
      toast.error("Netzwerkfehler beim Retry");
    } finally {
      setRetrying((prev) => {
        const next = new Set(prev);
        next.delete(creativeId);
        return next;
      });
    }
  };

  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-100 bg-white p-6">
        <div className="flex items-center gap-3">
          <Loader2 className="h-4 w-4 animate-spin text-slate-400" />
          <span className="text-sm text-slate-400">Deployment-Daten laden...</span>
        </div>
      </div>
    );
  }

  if (!data || (data.stats.deployed === 0 && data.stats.failed === 0 && data.stats.pending === 0)) {
    return null; // Don't show if no deployment activity
  }

  const showAuditLogs = expanded ? data.auditLogs : data.auditLogs.slice(0, 5);

  return (
    <div className="space-y-4">
      {/* Stats bar */}
      <div className="rounded-2xl border border-slate-100 bg-white p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Rocket className="h-4 w-4 text-orange-500" />
            <h3 className="text-sm font-semibold text-slate-900">Deployment-Status</h3>
          </div>
          <button
            onClick={fetchData}
            className="flex items-center gap-1 text-xs text-slate-400 hover:text-slate-600 transition-colors"
          >
            <RefreshCw className="h-3 w-3" />
            Aktualisieren
          </button>
        </div>

        <div className="grid grid-cols-3 gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50">
              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
            </div>
            <div>
              <p className="text-xs text-slate-400">Deployed</p>
              <p className="text-lg font-bold text-slate-900">{data.stats.deployed}</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-red-50">
              <AlertTriangle className="h-4 w-4 text-red-500" />
            </div>
            <div>
              <p className="text-xs text-slate-400">Fehlgeschlagen</p>
              <p className="text-lg font-bold text-slate-900">{data.stats.failed}</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50">
              <Clock className="h-4 w-4 text-amber-500" />
            </div>
            <div>
              <p className="text-xs text-slate-400">Wartend</p>
              <p className="text-lg font-bold text-slate-900">{data.stats.pending}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Failed creatives with retry */}
      {data.failedCreatives.length > 0 && (
        <div className="rounded-2xl border border-red-100 bg-red-50/30 p-5">
          <div className="flex items-center gap-2 mb-3">
            <AlertTriangle className="h-4 w-4 text-red-500" />
            <h3 className="text-sm font-semibold text-red-700">
              Fehlgeschlagene Deployments ({data.failedCreatives.length})
            </h3>
          </div>
          <div className="space-y-2">
            {data.failedCreatives.map((creative) => (
              <div
                key={creative.id}
                className="flex items-center gap-3 rounded-xl border border-red-100 bg-white px-4 py-3"
              >
                {creative.imageUrl ? (
                  <img
                    src={creative.imageUrl}
                    alt=""
                    className="h-10 w-10 rounded-lg object-cover"
                  />
                ) : (
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100">
                    <Image className="h-4 w-4 text-slate-400" />
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-slate-900 truncate">
                    {creative.headline || "Ohne Headline"}
                  </p>
                  <p className="text-xs text-slate-400">
                    {creative.funnelStage || "—"}{creative.scheduledDate ? ` · ${formatTime(creative.scheduledDate)}` : ""}
                  </p>
                </div>
                <button
                  onClick={() => handleRetry(creative.id)}
                  disabled={retrying.has(creative.id)}
                  className="flex items-center gap-1.5 rounded-lg bg-red-100 px-3 py-1.5 text-xs font-medium text-red-700 transition-colors hover:bg-red-200 disabled:opacity-50"
                >
                  {retrying.has(creative.id) ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <RotateCcw className="h-3 w-3" />
                  )}
                  Retry
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Audit log */}
      {data.auditLogs.length > 0 && (
        <div className="rounded-2xl border border-slate-100 bg-white p-5">
          <div className="flex items-center gap-2 mb-3">
            <Shield className="h-4 w-4 text-indigo-500" />
            <h3 className="text-sm font-semibold text-slate-900">Deployment-Verlauf</h3>
          </div>
          <div className="space-y-1">
            {showAuditLogs.map((log) => (
              <div
                key={log.id}
                className="flex items-center gap-3 rounded-lg px-3 py-2 hover:bg-slate-50 transition-colors"
              >
                <div
                  className={`flex h-6 w-6 items-center justify-center rounded-full ${
                    log.blocked
                      ? "bg-red-100"
                      : log.success
                        ? "bg-emerald-100"
                        : "bg-amber-100"
                  }`}
                >
                  {log.blocked ? (
                    <Ban className="h-3 w-3 text-red-500" />
                  ) : log.success ? (
                    <CheckCircle2 className="h-3 w-3 text-emerald-500" />
                  ) : (
                    <AlertTriangle className="h-3 w-3 text-amber-500" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-medium text-slate-700">
                    {actionLabels[log.action] || log.action}
                    {log.blocked && log.blockReason && (
                      <span className="text-red-500 ml-1">— {log.blockReason}</span>
                    )}
                    {!log.success && log.errorMessage && (
                      <span className="text-amber-600 ml-1">— {log.errorMessage}</span>
                    )}
                  </p>
                  <p className="text-[10px] text-slate-400">
                    {sourceLabels[log.source] || log.source}
                  </p>
                </div>
                <span className="text-[10px] text-slate-400 shrink-0">
                  {formatTime(log.createdAt)}
                </span>
              </div>
            ))}
          </div>

          {data.auditLogs.length > 5 && (
            <button
              onClick={() => setExpanded((v) => !v)}
              className="mt-2 flex w-full items-center justify-center gap-1 rounded-lg py-1.5 text-xs text-slate-400 hover:text-slate-600 hover:bg-slate-50 transition-colors"
            >
              {expanded ? (
                <>
                  <ChevronUp className="h-3 w-3" />
                  Weniger anzeigen
                </>
              ) : (
                <>
                  <ChevronDown className="h-3 w-3" />
                  Alle {data.auditLogs.length} Einträge anzeigen
                </>
              )}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
