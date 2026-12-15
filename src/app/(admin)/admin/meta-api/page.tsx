"use client";

import { useState, useEffect, useCallback } from "react";
import { PageHeader } from "@/components/admin/page-header";
import { StatCard } from "@/components/admin/stat-card";
import { DataTable } from "@/components/admin/data-table";
import {
  Activity,
  Zap,
  Clock,
  AlertTriangle,
  Target,
  CheckCircle,
  XCircle,
  Loader2,
} from "lucide-react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";

interface Summary {
  total: number;
  today: number;
  last7d: number;
  last15d: number;
  last30d: number;
  errorRate15d: number;
  errorRate30d: number;
  avgDurationMs: number;
}

interface ReviewReadiness {
  calls15d: number;
  errorRate15d: number;
  targetCalls: number;
  targetMaxErrorRate: number;
  onTrack: boolean;
  projectedCalls30d: number;
  daysRemaining: number;
}

interface TimeseriesEntry {
  date: string;
  total: number;
  errors: number;
  reads: number;
  writes: number;
}

interface BreakdownEntry {
  label: string;
  count: number;
  errorCount: number;
  errorRate: number;
}

interface LogEntry {
  id: string;
  createdAt: string;
  agencyId: string | null;
  clientId: string | null;
  adAccountId: string | null;
  endpoint: string;
  method: string;
  callType: string;
  source: string;
  success: boolean;
  httpStatus: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
  permissionState: string | null;
}

export default function MetaApiPage() {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [review, setReview] = useState<ReviewReadiness | null>(null);
  const [timeseries, setTimeseries] = useState<TimeseriesEntry[]>([]);
  const [bySource, setBySource] = useState<BreakdownEntry[]>([]);
  const [byEndpoint, setByEndpoint] = useState<BreakdownEntry[]>([]);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [logsTotal, setLogsTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  // Filters
  const [source, setSource] = useState("");
  const [successFilter, setSuccessFilter] = useState("");
  const [callType, setCallType] = useState("");

  const buildParams = useCallback(() => {
    const p = new URLSearchParams();
    if (source) p.set("source", source);
    if (successFilter) p.set("success", successFilter);
    if (callType) p.set("callType", callType);
    return p.toString();
  }, [source, successFilter, callType]);

  useEffect(() => {
    async function load() {
      setLoading(true);
      const filterStr = buildParams();
      const base = `/api/admin/meta-api`;

      try {
        const [summaryRes, timeseriesRes, breakdownRes, logsRes] = await Promise.all([
          fetch(`${base}?tab=summary&${filterStr}`),
          fetch(`${base}?tab=timeseries&${filterStr}`),
          fetch(`${base}?tab=breakdowns&${filterStr}`),
          fetch(`${base}?tab=logs&limit=50&${filterStr}`),
        ]);

        if (summaryRes.ok) {
          const data = await summaryRes.json();
          setSummary(data.summary);
          setReview(data.review);
        }
        if (timeseriesRes.ok) {
          const data = await timeseriesRes.json();
          setTimeseries(data.timeseries || []);
        }
        if (breakdownRes.ok) {
          const data = await breakdownRes.json();
          setBySource(data.bySource || []);
          setByEndpoint(data.byEndpoint || []);
        }
        if (logsRes.ok) {
          const data = await logsRes.json();
          setLogs(data.logs || []);
          setLogsTotal(data.total || 0);
        }
      } catch {
        // silent
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [buildParams]);

  const errorRateColor = (rate: number) =>
    rate > 10 ? "red" as const : rate > 5 ? "amber" as const : "emerald" as const;

  return (
    <div>
      <PageHeader
        title="Meta API"
        description="Tracking aller Meta Marketing API Aufrufe — Nutzung, Fehler & App Review Status"
      />

      {/* Filters */}
      <div className="mb-6 flex flex-wrap gap-3">
        <select
          value={source}
          onChange={(e) => setSource(e.target.value)}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
        >
          <option value="">Alle Quellen</option>
          <option value="campaign_publish">Campaign Publish</option>
          <option value="dashboard">Dashboard</option>
          <option value="insights">Insights</option>
          <option value="sync">Sync</option>
          <option value="brain_autonomous">Brain (Autonom)</option>
          <option value="approval">Approval</option>
        </select>

        <select
          value={successFilter}
          onChange={(e) => setSuccessFilter(e.target.value)}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
        >
          <option value="">Alle Status</option>
          <option value="true">Erfolgreich</option>
          <option value="false">Fehler</option>
        </select>

        <select
          value={callType}
          onChange={(e) => setCallType(e.target.value)}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
        >
          <option value="">Read & Write</option>
          <option value="read">Nur Read</option>
          <option value="write">Nur Write</option>
        </select>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20 text-slate-400">
          <Loader2 className="mr-2 h-5 w-5 animate-spin" />
          Laden…
        </div>
      ) : (
        <>
          {/* KPI Cards */}
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
            <StatCard
              title="Calls 30 Tage"
              value={summary?.last30d.toLocaleString("de-DE") || "0"}
              icon={Activity}
            />
            <StatCard
              title="Calls Heute"
              value={summary?.today.toLocaleString("de-DE") || "0"}
              icon={Zap}
            />
            <StatCard
              title="Calls 15 Tage"
              value={summary?.last15d.toLocaleString("de-DE") || "0"}
              subtitle={`von ${review?.targetCalls.toLocaleString("de-DE") || "1.500"} Ziel`}
              icon={Target}
            />
            <StatCard
              title="Fehlerrate 15d"
              value={`${summary?.errorRate15d || 0}%`}
              subtitle={`Max ${review?.targetMaxErrorRate || 10}% erlaubt`}
              icon={AlertTriangle}
              color={errorRateColor(summary?.errorRate15d || 0)}
            />
            <StatCard
              title="Review Progress"
              value={`${Math.min(100, Math.round(((summary?.last15d || 0) / (review?.targetCalls || 1500)) * 100))}%`}
              subtitle={`${summary?.last15d || 0} / ${review?.targetCalls || 1500}`}
              icon={Clock}
            />
            <StatCard
              title="On-Track"
              value={review?.onTrack ? "Ja" : "Nein"}
              icon={review?.onTrack ? CheckCircle : XCircle}
              color={review?.onTrack ? "emerald" : "red"}
            />
          </div>

          {/* Calls per Day Chart */}
          {timeseries.length > 0 && (
            <div className="mt-8 rounded-xl border border-slate-200/60 bg-white p-6">
              <h3 className="mb-4 text-sm font-semibold text-slate-700">Calls pro Tag</h3>
              <ResponsiveContainer width="100%" height={280}>
                <AreaChart data={timeseries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis
                    dataKey="date"
                    tickFormatter={(d) => new Date(d).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" })}
                    tick={{ fontSize: 11, fill: "#94a3b8" }}
                  />
                  <YAxis tick={{ fontSize: 11, fill: "#94a3b8" }} />
                  <Tooltip
                    labelFormatter={(d) => new Date(String(d)).toLocaleDateString("de-DE")}
                    contentStyle={{ fontSize: 12, borderRadius: 8 }}
                  />
                  <Area type="monotone" dataKey="reads" name="Read" stackId="1" stroke="#6366f1" fill="#6366f1" fillOpacity={0.3} />
                  <Area type="monotone" dataKey="writes" name="Write" stackId="1" stroke="#f97316" fill="#f97316" fillOpacity={0.3} />
                  <Area type="monotone" dataKey="errors" name="Fehler" stroke="#ef4444" fill="#ef4444" fillOpacity={0.15} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}

          {/* Breakdowns */}
          <div className="mt-8 grid gap-6 lg:grid-cols-2">
            {/* By Source */}
            <div className="rounded-xl border border-slate-200/60 bg-white p-6">
              <h3 className="mb-4 text-sm font-semibold text-slate-700">Nach Quelle</h3>
              <DataTable
                data={bySource as unknown as Record<string, unknown>[]}
                columns={[
                  { key: "label", label: "Quelle", render: (row) => <span className="font-medium">{String(row.label)}</span> },
                  { key: "count", label: "Calls", render: (row) => Number(row.count).toLocaleString("de-DE") },
                  { key: "errorRate", label: "Fehlerrate", render: (row) => `${row.errorRate}%` },
                ]}
              />
            </div>

            {/* By Endpoint */}
            <div className="rounded-xl border border-slate-200/60 bg-white p-6">
              <h3 className="mb-4 text-sm font-semibold text-slate-700">Nach Endpoint</h3>
              <DataTable
                data={byEndpoint as unknown as Record<string, unknown>[]}
                columns={[
                  { key: "label", label: "Endpoint", render: (row) => <span className="font-mono text-xs">{String(row.label)}</span> },
                  { key: "count", label: "Calls", render: (row) => Number(row.count).toLocaleString("de-DE") },
                  { key: "errorRate", label: "Fehlerrate", render: (row) => `${row.errorRate}%` },
                ]}
              />
            </div>
          </div>

          {/* Recent Logs */}
          <div className="mt-8 rounded-xl border border-slate-200/60 bg-white p-6">
            <h3 className="mb-4 text-sm font-semibold text-slate-700">
              Letzte API-Aufrufe
              <span className="ml-2 text-xs font-normal text-slate-400">({logsTotal} gesamt)</span>
            </h3>
            <DataTable
              data={logs as unknown as Record<string, unknown>[]}
              searchKey="endpoint"
              columns={[
                {
                  key: "createdAt",
                  label: "Zeit",
                  render: (row) => new Date(String(row.createdAt)).toLocaleString("de-DE", {
                    day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
                  }),
                },
                { key: "source", label: "Quelle" },
                {
                  key: "endpoint",
                  label: "Endpoint",
                  render: (row) => <span className="font-mono text-xs">{String(row.endpoint).slice(0, 40)}</span>,
                },
                { key: "method", label: "Method" },
                {
                  key: "callType",
                  label: "Typ",
                  render: (row) => (
                    <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${row.callType === "write" ? "bg-orange-50 text-orange-700" : "bg-indigo-50 text-indigo-700"}`}>
                      {String(row.callType)}
                    </span>
                  ),
                },
                {
                  key: "success",
                  label: "Status",
                  render: (row) => (
                    <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${row.success ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>
                      {row.success ? "OK" : "Fehler"}
                    </span>
                  ),
                },
                { key: "httpStatus", label: "HTTP" },
                {
                  key: "durationMs",
                  label: "Dauer",
                  render: (row) => row.durationMs ? `${row.durationMs}ms` : "—",
                },
                { key: "permissionState", label: "Permission" },
                {
                  key: "errorMessage",
                  label: "Fehler",
                  render: (row) => row.errorMessage ? <span className="text-xs text-red-600">{String(row.errorMessage).slice(0, 60)}</span> : "—",
                },
              ]}
            />
          </div>
        </>
      )}
    </div>
  );
}
