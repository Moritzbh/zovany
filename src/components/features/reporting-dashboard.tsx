"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import {
  Banknote,
  TrendingUp,
  Target,
  MousePointerClick,
  Eye,
  RefreshCw,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Layers,
  ShieldCheck,
  ShieldAlert,
  ShieldMinus,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface AuswertungKpis {
  totalImpressions: number;
  totalClicks: number;
  totalSpend: number;
  totalConversions: number;
  totalRevenue: number;
  avgCtr: number;
  avgRoas: number;
  avgCpm: number;
  avgCpa: number;
  avgHookRate: number;
  avgHoldRate: number;
  avgFrequency: number;
  dataPoints: number;
}

interface Performer {
  id: string;
  creativeId: string;
  roas: number;
  ctr: number;
  cpa: number;
  spend: number;
  hookRate: number;
  frequency: number | null;
  headline: string;
  format: string;
  pillar: string;
  platform: string;
}

interface FormatPerf {
  format: string;
  avgRoas: number;
  avgCtr: number;
  totalSpend: number;
  count: number;
}

interface PillarPerf {
  pillar: string;
  avgRoas: number;
  avgCtr: number;
  totalSpend: number;
  count: number;
}

interface FatiguedCreative {
  creativeId: string;
  frequency: number | null;
  cpa: number | null;
  roas: number;
  headline: string;
  format: string;
}

interface FunnelDiagnostics {
  hookRate: number;
  holdRate: number;
  ctr: number;
  landingPageViewRate: number;
  cvr: number;
  roas: number;
}

interface QualityBreakdown {
  aboveAverage: number;
  average: number;
  belowAverage: number;
}

interface AuswertungData {
  kpis: AuswertungKpis;
  topPerformers: Performer[];
  worstPerformers: Performer[];
  formatPerformance: FormatPerf[];
  pillarPerformance: PillarPerf[];
  fatiguedCreatives: FatiguedCreative[];
  funnelDiagnostics: FunnelDiagnostics;
  qualityBreakdown: QualityBreakdown;
}

interface ReportingDashboardProps {
  clientId: string;
}

// ---------------------------------------------------------------------------
// Count-up hook
// ---------------------------------------------------------------------------

function useCountUp(target: number, duration = 1000): number {
  const [value, setValue] = useState(0);
  const startRef = useRef<number | null>(null);
  const rafRef = useRef<number>(0);

  useEffect(() => {
    if (target === 0) {
      setValue(0);
      return;
    }
    startRef.current = null;

    function tick(ts: number) {
      if (startRef.current === null) startRef.current = ts;
      const elapsed = ts - startRef.current;
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setValue(Math.round(eased * target * 100) / 100);
      if (progress < 1) rafRef.current = requestAnimationFrame(tick);
    }

    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [target, duration]);

  return value;
}

// ---------------------------------------------------------------------------
// Formatters
// ---------------------------------------------------------------------------

function fmtEur(v: number): string {
  return v.toLocaleString("de-DE", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function fmtNum(v: number, decimals = 0): string {
  return v.toLocaleString("de-DE", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function fmtPct(v: number): string {
  return `${fmtNum(v, 2)} %`;
}

function fmtRoas(v: number): string {
  return `${fmtNum(v, 2)}x`;
}

// ---------------------------------------------------------------------------
// Funnel step quality
// ---------------------------------------------------------------------------

type FunnelQuality = "good" | "mediocre" | "bad";

function funnelQuality(key: string, value: number): FunnelQuality {
  const thresholds: Record<string, [number, number]> = {
    hookRate: [0.25, 0.15],
    holdRate: [0.15, 0.08],
    ctr: [1.5, 0.8],
    landingPageViewRate: [0.7, 0.4],
    cvr: [0.03, 0.01],
    roas: [2.0, 1.0],
  };
  const t = thresholds[key];
  if (!t) return "mediocre";
  if (value >= t[0]) return "good";
  if (value >= t[1]) return "mediocre";
  return "bad";
}

const qualityColor: Record<FunnelQuality, string> = {
  good: "text-emerald-600 bg-emerald-50 border-emerald-200",
  mediocre: "text-amber-600 bg-amber-50 border-amber-200",
  bad: "text-red-600 bg-red-50 border-red-200",
};

// ---------------------------------------------------------------------------
// KPI Card
// ---------------------------------------------------------------------------

function KpiCard({
  icon: Icon,
  label,
  value,
  stagger,
}: {
  icon: React.ElementType;
  label: string;
  value: string;
  stagger: number;
}) {
  return (
    <div
      className={`animate-app-fade-in-up app-stagger-${stagger} rounded-2xl border border-slate-100 bg-white p-5`}
    >
      <div className="flex items-start justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
            {label}
          </p>
          <p className="mt-2 text-[22px] font-bold tabular-nums text-slate-900">
            {value}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">Letzte 30 Tage</p>
        </div>
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50">
          <Icon className="h-4 w-4 text-indigo-500" />
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Skeleton
// ---------------------------------------------------------------------------

function Skeleton() {
  return (
    <div className="animate-pulse space-y-8">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {Array.from({ length: 6 }).map((_, i) => (
          <div
            key={i}
            className="h-[120px] rounded-2xl border border-slate-100 bg-slate-50"
          />
        ))}
      </div>
      <div className="grid gap-6 md:grid-cols-2">
        <div className="h-[340px] rounded-2xl border border-slate-100 bg-slate-50" />
        <div className="h-[340px] rounded-2xl border border-slate-100 bg-slate-50" />
      </div>
      <div className="h-[140px] rounded-2xl border border-slate-100 bg-slate-50" />
      <div className="h-[320px] rounded-2xl border border-slate-100 bg-slate-50" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Empty state
// ---------------------------------------------------------------------------

function EmptyState({
  onSync,
  syncing,
}: {
  onSync: () => void;
  syncing: boolean;
}) {
  return (
    <div className="animate-app-fade-in flex flex-col items-center justify-center rounded-2xl border border-slate-100 bg-white py-20">
      <BarChart3 className="h-12 w-12 text-slate-300" />
      <p className="mt-4 text-[15px] font-semibold text-slate-700">
        Noch keine Performance-Daten
      </p>
      <p className="mt-1 max-w-sm text-center text-[13px] text-slate-400">
        Sobald Kampagnen laufen und Daten importiert werden, erscheint hier dein
        Performance-Dashboard.
      </p>
      <button
        onClick={onSync}
        disabled={syncing}
        className="mt-5 flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-[13px] font-medium text-white transition-colors hover:bg-indigo-700 disabled:opacity-50"
      >
        {syncing ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <RefreshCw className="h-3.5 w-3.5" />
        )}
        {syncing ? "Synchronisiere..." : "Daten von Meta synchronisieren"}
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Chart tooltip
// ---------------------------------------------------------------------------

const chartTooltipStyle = {
  borderRadius: "12px",
  border: "1px solid #F3F4F6",
  boxShadow: "0 1px 3px rgba(0,0,0,0.08)",
  fontSize: "12px",
};

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export function ReportingDashboard({ clientId }: ReportingDashboardProps) {
  const [data, setData] = useState<AuswertungData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<"roas" | "ctr" | "cpa">("roas");
  const [syncing, setSyncing] = useState(false);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/auswertung?clientId=${clientId}`);
      if (!res.ok) throw new Error("Fehler beim Laden");
      const json = await res.json();
      setData(json);
    } catch {
      setError("Performance-Daten konnten nicht geladen werden.");
    } finally {
      setLoading(false);
    }
  }, [clientId]);

  const handleSync = useCallback(async () => {
    setSyncing(true);
    try {
      const res = await fetch("/api/performance/meta-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Sync fehlgeschlagen");
        return;
      }
      toast.success(`${json.imported} Datenpunkte synchronisiert (${json.skipped} ohne Zuordnung)`);
      await fetchData();
    } catch {
      toast.error("Verbindung zu Meta fehlgeschlagen");
    } finally {
      setSyncing(false);
    }
  }, [clientId, fetchData]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Count-up values
  const spendUp = useCountUp(data?.kpis.totalSpend ?? 0);
  const roasUp = useCountUp(data?.kpis.avgRoas ?? 0, 1200);
  const cpaUp = useCountUp(data?.kpis.avgCpa ?? 0, 1100);
  const ctrUp = useCountUp(data?.kpis.avgCtr ?? 0, 900);
  const hookUp = useCountUp((data?.kpis.avgHookRate ?? 0) * 100, 1000);
  const freqUp = useCountUp(data?.kpis.avgFrequency ?? 0, 800);

  // Loading
  if (loading) return <Skeleton />;

  // Error
  if (error) {
    return (
      <div className="animate-app-fade-in flex flex-col items-center justify-center rounded-2xl border border-red-100 bg-red-50 py-16">
        <AlertTriangle className="h-10 w-10 text-red-400" />
        <p className="mt-3 text-[14px] font-semibold text-red-700">{error}</p>
        <button
          onClick={fetchData}
          className="mt-4 flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-red-700"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Erneut versuchen
        </button>
      </div>
    );
  }

  // Empty
  if (!data || data.kpis.dataPoints === 0) return <EmptyState onSync={handleSync} syncing={syncing} />;

  // Sorted top performers
  const sortedTop = [...data.topPerformers]
    .sort((a, b) => {
      if (sortKey === "roas") return b.roas - a.roas;
      if (sortKey === "ctr") return b.ctr - a.ctr;
      return a.cpa - b.cpa;
    })
    .slice(0, 5);

  // Funnel steps
  const funnelSteps: { key: string; label: string; value: number; display: string }[] = [
    { key: "hookRate", label: "Hook Rate", value: data.funnelDiagnostics.hookRate, display: fmtPct(data.funnelDiagnostics.hookRate * 100) },
    { key: "holdRate", label: "Hold Rate", value: data.funnelDiagnostics.holdRate, display: fmtPct(data.funnelDiagnostics.holdRate * 100) },
    { key: "ctr", label: "CTR", value: data.funnelDiagnostics.ctr, display: fmtPct(data.funnelDiagnostics.ctr) },
    { key: "landingPageViewRate", label: "LPV-Rate", value: data.funnelDiagnostics.landingPageViewRate, display: fmtPct(data.funnelDiagnostics.landingPageViewRate * 100) },
    { key: "cvr", label: "CVR", value: data.funnelDiagnostics.cvr, display: fmtPct(data.funnelDiagnostics.cvr * 100) },
    { key: "roas", label: "ROAS", value: data.funnelDiagnostics.roas, display: fmtRoas(data.funnelDiagnostics.roas) },
  ];

  return (
    <div className="animate-app-fade-in space-y-8">
      {/* Header with Sync Button */}
      <div className="flex items-center justify-between">
        <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
          Letzte 30 Tage
        </p>
        <button
          onClick={handleSync}
          disabled={syncing}
          className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-medium text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-700 disabled:opacity-50"
        >
          {syncing ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : (
            <RefreshCw className="h-3 w-3" />
          )}
          {syncing ? "Synchronisiere..." : "Meta-Daten aktualisieren"}
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <KpiCard icon={Banknote} label="Spend" value={fmtEur(spendUp)} stagger={1} />
        <KpiCard icon={TrendingUp} label="ROAS" value={fmtRoas(roasUp)} stagger={2} />
        <KpiCard icon={Target} label="CPA" value={fmtEur(cpaUp)} stagger={3} />
        <KpiCard icon={MousePointerClick} label="CTR" value={fmtPct(ctrUp)} stagger={4} />
        <KpiCard icon={Eye} label="Hook Rate" value={fmtPct(hookUp)} stagger={5} />
        <KpiCard icon={RefreshCw} label="Frequency" value={fmtNum(freqUp, 2)} stagger={6} />
      </div>

      {/* Charts Row */}
      <div className="grid gap-6 md:grid-cols-2">
        {/* Format Performance */}
        {data.formatPerformance.length > 0 && (
          <div className="animate-app-fade-in-up app-stagger-1 rounded-2xl border border-slate-100 bg-white p-6">
            <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
              Performance nach Format
            </p>
            <h3 className="mt-1 text-[13px] font-semibold text-slate-900">
              Durchschn. ROAS
            </h3>
            <div className="mt-4">
              <ResponsiveContainer width="100%" height={data.formatPerformance.length * 48 + 20}>
                <BarChart
                  data={data.formatPerformance}
                  layout="vertical"
                  margin={{ left: 8, right: 16, top: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#F3F4F6" horizontal={false} />
                  <XAxis type="number" fontSize={11} tickFormatter={(v: number) => `${v.toFixed(1)}x`} />
                  <YAxis type="category" dataKey="format" fontSize={11} width={100} tick={{ fill: "#64748b" }} />
                  <Tooltip
                    contentStyle={chartTooltipStyle}
                    formatter={(v) => [`${Number(v).toFixed(2)}x`, "Avg. ROAS"]}
                  />
                  <Bar dataKey="avgRoas" fill="#6366F1" radius={[0, 6, 6, 0]} barSize={24} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* Pillar Performance */}
        {data.pillarPerformance.length > 0 && (
          <div className="animate-app-fade-in-up app-stagger-2 rounded-2xl border border-slate-100 bg-white p-6">
            <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
              Performance nach Pillar
            </p>
            <h3 className="mt-1 text-[13px] font-semibold text-slate-900">
              Durchschn. ROAS
            </h3>
            <div className="mt-4">
              <ResponsiveContainer width="100%" height={data.pillarPerformance.length * 48 + 20}>
                <BarChart
                  data={data.pillarPerformance}
                  layout="vertical"
                  margin={{ left: 8, right: 16, top: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#F3F4F6" horizontal={false} />
                  <XAxis type="number" fontSize={11} tickFormatter={(v: number) => `${v.toFixed(1)}x`} />
                  <YAxis type="category" dataKey="pillar" fontSize={11} width={100} tick={{ fill: "#64748b" }} />
                  <Tooltip
                    contentStyle={chartTooltipStyle}
                    formatter={(v) => [`${Number(v).toFixed(2)}x`, "Avg. ROAS"]}
                  />
                  <Bar dataKey="avgRoas" fill="#A5B4FC" radius={[0, 6, 6, 0]} barSize={24} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </div>

      {/* Funnel Diagnostics */}
      <div className="animate-app-fade-in-up app-stagger-3 rounded-2xl border border-slate-100 bg-white p-6">
        <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
          Funnel-Diagnostik
        </p>
        <h3 className="mt-1 text-[13px] font-semibold text-slate-900">
          Conversion-Pipeline
        </h3>
        <div className="mt-5 flex flex-wrap items-center gap-2">
          {funnelSteps.map((step, i) => {
            const q = funnelQuality(step.key, step.value);
            return (
              <div key={step.key} className="flex items-center gap-2">
                <div
                  className={`rounded-xl border px-4 py-3 text-center ${qualityColor[q]}`}
                >
                  <p className="text-[11px] font-semibold uppercase tracking-[0.12em] opacity-70">
                    {step.label}
                  </p>
                  <p className="mt-1 text-[18px] font-bold tabular-nums">
                    {step.display}
                  </p>
                </div>
                {i < funnelSteps.length - 1 && (
                  <ArrowRight className="h-4 w-4 shrink-0 text-slate-300" />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Top Performers Table */}
      {sortedTop.length > 0 && (
        <div className="animate-app-fade-in-up app-stagger-4 rounded-2xl border border-slate-100 bg-white p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
                Top Performer
              </p>
              <h3 className="mt-1 text-[13px] font-semibold text-slate-900">
                Beste 5 Creatives
              </h3>
            </div>
            <div className="flex gap-1">
              {(["roas", "ctr", "cpa"] as const).map((k) => (
                <button
                  key={k}
                  onClick={() => setSortKey(k)}
                  className={`rounded-lg px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] transition-colors ${
                    sortKey === k
                      ? "bg-indigo-50 text-indigo-600"
                      : "text-slate-400 hover:text-slate-600"
                  }`}
                >
                  {k.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-slate-100">
                  <th className="pb-2 text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
                    Creative
                  </th>
                  <th className="pb-2 text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
                    Format
                  </th>
                  <th className="pb-2 text-right text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
                    ROAS
                  </th>
                  <th className="pb-2 text-right text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
                    CTR
                  </th>
                  <th className="pb-2 text-right text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
                    CPA
                  </th>
                </tr>
              </thead>
              <tbody>
                {sortedTop.map((p) => (
                  <tr
                    key={p.id}
                    className="border-b border-slate-50 last:border-0"
                  >
                    <td className="py-3 pr-4">
                      <p className="text-[13px] font-medium text-slate-800 truncate max-w-[240px]">
                        {p.headline}
                      </p>
                      <p className="text-[11px] text-slate-400">{p.pillar}</p>
                    </td>
                    <td className="py-3 pr-4">
                      <span className="inline-block rounded-md bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                        {p.format}
                      </span>
                    </td>
                    <td className="py-3 text-right">
                      <span
                        className={`text-[13px] font-semibold tabular-nums ${
                          p.roas >= 2 ? "text-emerald-600" : "text-slate-800"
                        }`}
                      >
                        {fmtRoas(p.roas)}
                      </span>
                    </td>
                    <td className="py-3 text-right text-[13px] tabular-nums text-slate-700">
                      {fmtPct(p.ctr)}
                    </td>
                    <td className="py-3 text-right text-[13px] tabular-nums text-slate-700">
                      {fmtEur(p.cpa)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Fatigue Alerts */}
      {data.fatiguedCreatives.length > 0 && (
        <div className="animate-app-fade-in-up app-stagger-5 space-y-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
              Creative Fatigue
            </p>
            <h3 className="mt-1 text-[13px] font-semibold text-slate-900">
              Hohe Frequenz erkannt
            </h3>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {data.fatiguedCreatives.slice(0, 6).map((fc) => (
              <div
                key={fc.creativeId}
                className="rounded-2xl border border-red-100 bg-red-50/50 p-4"
              >
                <div className="flex items-start gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-red-100">
                    <AlertTriangle className="h-4 w-4 text-red-500" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-semibold text-red-800">
                      {fc.headline}
                    </p>
                    <p className="mt-0.5 text-[11px] text-red-600">
                      Freq: {fmtNum(fc.frequency ?? 0, 1)} &middot; ROAS:{" "}
                      {fmtRoas(fc.roas)}
                      {fc.cpa != null && <> &middot; CPA: {fmtEur(fc.cpa)}</>}
                    </p>
                    <span className="mt-1 inline-block rounded-md bg-red-100 px-2 py-0.5 text-[10px] font-medium text-red-700">
                      {fc.format}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Quality Breakdown */}
      <div className="animate-app-fade-in-up app-stagger-6 rounded-2xl border border-slate-100 bg-white p-6">
        <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
          Qualitaets-Verteilung
        </p>
        <h3 className="mt-1 text-[13px] font-semibold text-slate-900">
          Creative Quality Ranking
        </h3>
        <div className="mt-4 grid grid-cols-3 gap-4">
          <div className="flex items-center gap-3 rounded-xl border border-emerald-100 bg-emerald-50/50 p-4">
            <ShieldCheck className="h-5 w-5 text-emerald-500" />
            <div>
              <p className="text-[22px] font-bold tabular-nums text-emerald-700">
                {data.qualityBreakdown.aboveAverage}
              </p>
              <p className="text-[11px] font-medium text-emerald-600">
                Ueberdurchschnittlich
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 rounded-xl border border-slate-100 bg-slate-50/50 p-4">
            <ShieldMinus className="h-5 w-5 text-slate-400" />
            <div>
              <p className="text-[22px] font-bold tabular-nums text-slate-700">
                {data.qualityBreakdown.average}
              </p>
              <p className="text-[11px] font-medium text-slate-500">
                Durchschnittlich
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 rounded-xl border border-red-100 bg-red-50/50 p-4">
            <ShieldAlert className="h-5 w-5 text-red-400" />
            <div>
              <p className="text-[22px] font-bold tabular-nums text-red-700">
                {data.qualityBreakdown.belowAverage}
              </p>
              <p className="text-[11px] font-medium text-red-500">
                Unterdurchschnittlich
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
