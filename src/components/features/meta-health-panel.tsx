"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Shield,
  ShieldCheck,
  ShieldAlert,
  ShieldX,
  Globe,
  Key,
  Activity,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Clock,
  Loader2,
  RefreshCw,
  Database,
  Eye,
} from "lucide-react";
import { toast } from "sonner";

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

interface MetaHealth {
  connected: boolean;
  source: "oauth" | "legacy" | null;
  adAccountId: string | null;
  pageId: string | null;
  pixelId: string | null;
  tokenStatus: "valid" | "expiring_soon" | "expired" | "unknown";
  tokenExpiresAt: string | null;
  permissions: string[];
  lastApiCall: {
    action: string;
    success: boolean;
    timestamp: string;
  } | null;
  recentAuditLog: {
    id: string;
    action: string;
    source: string;
    success: boolean;
    errorMessage: string | null;
    createdAt: string;
  }[];
  apiCallsToday: number;
  apiErrorsToday: number;
}

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function formatTimestamp(iso: string) {
  const d = new Date(iso);
  return d.toLocaleDateString("de-DE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "Gerade eben";
  if (mins < 60) return `vor ${mins} Min.`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `vor ${hours} Std.`;
  const days = Math.floor(hours / 24);
  return `vor ${days} Tagen`;
}

const TOKEN_STATUS_CONFIG: Record<string, { label: string; className: string; Icon: typeof Shield }> = {
  valid: { label: "Gueltig", className: "bg-emerald-50 text-emerald-700 border-emerald-200", Icon: ShieldCheck },
  expiring_soon: { label: "Laeuft bald ab", className: "bg-amber-50 text-amber-700 border-amber-200", Icon: ShieldAlert },
  expired: { label: "Abgelaufen", className: "bg-red-50 text-red-700 border-red-200", Icon: ShieldX },
  unknown: { label: "Unbekannt", className: "bg-slate-50 text-slate-600 border-slate-200", Icon: Shield },
};

const PERMISSION_LABELS: Record<string, string> = {
  ads_management: "Werbeanzeigen verwalten",
  ads_read: "Werbeanzeigen lesen",
  pages_read_engagement: "Seiten-Engagement lesen",
  pages_manage_ads: "Seiten-Anzeigen verwalten",
  business_management: "Business verwalten",
  leads_retrieval: "Leads abrufen",
  read_insights: "Insights lesen",
  pages_show_list: "Seiten anzeigen",
};

const SOURCE_LABELS: Record<string, string> = {
  BRAIN_AUTONOMOUS: "Brain (autonom)",
  USER_MANUAL: "Manuell",
  approval: "Approval Queue",
  brain_cycle: "Brain-Zyklus",
  bid_management: "Bid Management",
  execution_queue: "Execution Queue",
};

/* ------------------------------------------------------------------ */
/*  Component                                                          */
/* ------------------------------------------------------------------ */

export function MetaHealthPanel({ clientId }: { clientId: string }) {
  const [data, setData] = useState<MetaHealth | null>(null);
  const [loading, setLoading] = useState(true);
  const [showAuditLog, setShowAuditLog] = useState(false);
  const [detectingPixel, setDetectingPixel] = useState(false);

  const fetchData = useCallback(async () => {
    try {
      const res = await fetch(`/api/clients/${clientId}/meta-health`);
      if (res.ok) {
        setData(await res.json());
      }
    } catch {
      toast.error("Meta-Daten konnten nicht geladen werden");
    } finally {
      setLoading(false);
    }
  }, [clientId]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  if (loading) {
    return (
      <div className="animate-app-fade-in rounded-2xl border border-slate-100 bg-white p-6">
        <div className="flex items-center gap-3">
          <Loader2 className="h-4 w-4 animate-spin text-slate-400" />
          <span className="text-[13px] text-slate-500">Lade Meta-Verbindungsdaten...</span>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="animate-app-fade-in rounded-2xl border border-slate-100 bg-white p-6 text-center">
        <AlertTriangle className="mx-auto h-5 w-5 text-slate-300" />
        <p className="mt-2 text-[13px] text-slate-500">Meta-Daten nicht verfuegbar.</p>
      </div>
    );
  }

  const tokenConfig = TOKEN_STATUS_CONFIG[data.tokenStatus] || TOKEN_STATUS_CONFIG.unknown;
  const TokenIcon = tokenConfig.Icon;

  return (
    <div className="animate-app-fade-in space-y-4">
      {/* Connection Health */}
      <div className="animate-app-fade-in-up rounded-2xl border border-slate-100 bg-white p-6">
        <div className="flex items-center gap-3 mb-4">
          <div className={`flex h-10 w-10 items-center justify-center rounded-xl ${data.connected ? "bg-emerald-50" : "bg-red-50"}`}>
            {data.connected ? (
              <ShieldCheck className="h-5 w-5 text-emerald-600" />
            ) : (
              <ShieldX className="h-5 w-5 text-red-500" />
            )}
          </div>
          <div>
            <h3 className="text-[14px] font-semibold text-slate-900">
              {data.connected ? "Meta verbunden" : "Meta nicht verbunden"}
            </h3>
            <p className="text-[11px] text-slate-400">
              {data.source === "oauth" ? "OAuth-Verbindung" : data.source === "legacy" ? "Legacy-Token" : "Keine Verbindung"}
            </p>
          </div>
        </div>

        {data.connected && (
          <div className="space-y-3">
            {/* Token Status */}
            <div className="flex items-center justify-between rounded-xl border p-3 ${tokenConfig.className}">
              <div className="flex items-center gap-2">
                <TokenIcon className="h-4 w-4" />
                <span className="text-[12px] font-medium">Token-Status</span>
              </div>
              <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${tokenConfig.className}`}>
                {tokenConfig.label}
              </span>
            </div>

            {data.tokenExpiresAt && (
              <p className="text-[11px] text-slate-400 ml-1">
                Token läuft ab: {formatTimestamp(data.tokenExpiresAt)}
              </p>
            )}

            {/* Account IDs */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {data.adAccountId && (
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.15em] text-slate-400">Ad Account</p>
                  <p className="mt-1 text-[12px] font-mono text-slate-700 truncate">{data.adAccountId}</p>
                </div>
              )}
              {data.pageId && (
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.15em] text-slate-400">Page ID</p>
                  <p className="mt-1 text-[12px] font-mono text-slate-700 truncate">{data.pageId}</p>
                </div>
              )}
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-[10px] font-semibold uppercase tracking-[0.15em] text-slate-400">Pixel ID</p>
                {data.pixelId ? (
                  <p className="mt-1 text-[12px] font-mono text-slate-700 truncate">{data.pixelId}</p>
                ) : (
                  <button
                    onClick={async () => {
                      setDetectingPixel(true);
                      try {
                        const res = await fetch(`/api/clients/${clientId}/meta`, { method: "POST" });
                        const result = await res.json();
                        if (result.pixelId) {
                          toast.success(`Pixel erkannt: ${result.pixelName}`);
                          fetchData(); // Refresh
                        } else {
                          toast.error(result.message || "Kein Pixel gefunden");
                        }
                      } catch {
                        toast.error("Pixel-Erkennung fehlgeschlagen");
                      } finally {
                        setDetectingPixel(false);
                      }
                    }}
                    disabled={detectingPixel}
                    className="mt-1 inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-[11px] font-medium text-indigo-700 transition-colors hover:bg-indigo-100 disabled:opacity-50"
                  >
                    {detectingPixel ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3 w-3" />
                    )}
                    Pixel erkennen
                  </button>
                )}
              </div>
            </div>

            {/* Permissions */}
            {data.permissions.length > 0 && (
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400 mb-2">Berechtigungen</p>
                <div className="flex flex-wrap gap-1.5">
                  {data.permissions.map((perm) => (
                    <span
                      key={perm}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2 py-1 text-[11px] font-medium text-indigo-700"
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      {PERMISSION_LABELS[perm] || perm}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* API Activity Summary */}
      {data.connected && (
        <div className="animate-app-fade-in-up app-stagger-1 grid grid-cols-2 gap-3">
          <div className="rounded-2xl border border-slate-100 bg-white p-4">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-indigo-500" />
              <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">API-Calls heute</p>
            </div>
            <p className="mt-2 text-[22px] font-bold tabular-nums text-slate-900">{data.apiCallsToday}</p>
          </div>
          <div className="rounded-2xl border border-slate-100 bg-white p-4">
            <div className="flex items-center gap-2">
              <AlertTriangle className={`h-4 w-4 ${data.apiErrorsToday > 0 ? "text-red-500" : "text-slate-400"}`} />
              <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">Fehler heute</p>
            </div>
            <p className={`mt-2 text-[22px] font-bold tabular-nums ${data.apiErrorsToday > 0 ? "text-red-600" : "text-slate-900"}`}>
              {data.apiErrorsToday}
            </p>
          </div>
        </div>
      )}

      {/* Audit Log */}
      {data.connected && data.recentAuditLog.length > 0 && (
        <div className="animate-app-fade-in-up app-stagger-2 rounded-2xl border border-slate-100 bg-white">
          <button
            onClick={() => setShowAuditLog(!showAuditLog)}
            className="flex w-full items-center justify-between p-4 text-left"
          >
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-slate-400" />
              <p className="text-[13px] font-semibold text-slate-900">API Audit Log</p>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                {data.recentAuditLog.length}
              </span>
            </div>
            <Eye className={`h-4 w-4 text-slate-400 transition-transform ${showAuditLog ? "rotate-180" : ""}`} />
          </button>

          {showAuditLog && (
            <div className="border-t border-slate-100 divide-y divide-slate-50">
              {data.recentAuditLog.map((entry) => (
                <div key={entry.id} className="flex items-start gap-3 px-4 py-3">
                  <div className={`mt-0.5 h-2 w-2 shrink-0 rounded-full ${entry.success ? "bg-emerald-500" : "bg-red-500"}`} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[12px] font-medium text-slate-800">{entry.action}</p>
                      <span className="shrink-0 text-[10px] text-slate-400">{relativeTime(entry.createdAt)}</span>
                    </div>
                    <p className="text-[11px] text-slate-400">
                      {SOURCE_LABELS[entry.source] || entry.source}
                    </p>
                    {entry.errorMessage && (
                      <p className="mt-1 text-[11px] text-red-500">{entry.errorMessage}</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Last API Call */}
      {data.lastApiCall && (
        <div className="animate-app-fade-in-up app-stagger-3 flex items-center gap-2 px-1 text-[11px] text-slate-400">
          <Clock className="h-3 w-3" />
          <span>
            Letzter API-Call: {data.lastApiCall.action} —{" "}
            {data.lastApiCall.success ? (
              <span className="text-emerald-600">Erfolgreich</span>
            ) : (
              <span className="text-red-500">Fehlgeschlagen</span>
            )}
            {" "}({relativeTime(data.lastApiCall.timestamp)})
          </span>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Status Badge (for client header)                                    */
/* ------------------------------------------------------------------ */

export function MetaStatusBadge({ clientId }: { clientId: string }) {
  const [status, setStatus] = useState<"loading" | "connected" | "expiring" | "disconnected" | "readonly" | "no_page">("loading");

  useEffect(() => {
    fetch(`/api/clients/${clientId}/meta-health`)
      .then((res) => res.ok ? res.json() : null)
      .then((data: MetaHealth | null) => {
        if (!data || !data.connected) {
          setStatus("disconnected");
        } else if (data.tokenStatus === "expiring_soon") {
          setStatus("expiring");
        } else if (!data.permissions.includes("ads_management")) {
          setStatus("readonly");
        } else if (!data.pageId) {
          setStatus("no_page");
        } else {
          setStatus("connected");
        }
      })
      .catch(() => setStatus("disconnected"));
  }, [clientId]);

  if (status === "loading") return null;

  const configs = {
    connected: { dot: "bg-emerald-500", label: "Meta verbunden", className: "bg-emerald-50 text-emerald-700 border-emerald-200" },
    expiring: { dot: "bg-amber-500", label: "Token läuft ab", className: "bg-amber-50 text-amber-700 border-amber-200" },
    disconnected: { dot: "bg-red-500", label: "Meta getrennt", className: "bg-red-50 text-red-700 border-red-200" },
    readonly: { dot: "bg-blue-500", label: "Nur Lesezugriff", className: "bg-blue-50 text-blue-700 border-blue-200" },
    no_page: { dot: "bg-amber-500", label: "Page fehlt", className: "bg-amber-50 text-amber-700 border-amber-200" },
  };

  const config = configs[status];

  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-medium ${config.className}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${config.dot}`} />
      {config.label}
    </span>
  );
}
