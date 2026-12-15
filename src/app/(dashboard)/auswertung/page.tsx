"use client";

import { useEffect, useState } from "react";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  Radar,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import {
  TrendingUp,
  TrendingDown,
  DollarSign,
  Eye,
  Target,
  Brain,
  AlertTriangle,
  CheckCircle,
  Clock,
  Zap,
  BarChart3,
  Activity,
  Lightbulb,
  ChevronDown,
} from "lucide-react";
import { toast } from "sonner";

interface AuswertungData {
  clients: { id: string; name: string; industry: string | null }[];
  kpis: {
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
  };
  topPerformers: {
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
  }[];
  worstPerformers: {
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
  }[];
  formatPerformance: {
    format: string;
    avgRoas: number;
    avgCtr: number;
    totalSpend: number;
    count: number;
  }[];
  pillarPerformance: {
    pillar: string;
    avgRoas: number;
    avgCtr: number;
    totalSpend: number;
    count: number;
  }[];
  fatiguedCreatives: {
    creativeId: string;
    frequency: number | null;
    cpa: number | null;
    roas: number;
    headline: string;
    format: string;
  }[];
  funnelDiagnostics: {
    hookRate: number;
    holdRate: number;
    ctr: number;
    landingPageViewRate: number;
    cvr: number;
    roas: number;
  };
  hypotheses: {
    creativeId: string;
    headline: string;
    hypothesis: string | null;
    result: string | null;
    learning: string | null;
    funnelStage: string | null;
    performance: { roas: number; ctr: number } | null;
  }[];
  decisionLog: {
    id: string;
    actionType: string;
    reasoning: string;
    confidence: number;
    reversible: boolean;
    reversedAt: string | null;
    expectedOutcome: string | null;
    actualOutcome: string | null;
    createdAt: string;
    clientName: string;
  }[];
  weeklyReports: {
    id: string;
    weekStart: string;
    weekEnd: string;
    roasAvg: number;
    cpaAvg: number;
    ctrAvg: number;
    totalSpend: number;
    totalConversions: number;
    keyLearnings: string | null;
    recommendations: string | null;
    clientName: string;
  }[];
  qualityBreakdown: {
    aboveAverage: number;
    average: number;
    belowAverage: number;
  };
}

const COLORS = ["#6366F1", "#8B5CF6", "#A78BFA", "#C4B5FD", "#DDD6FE"];
const ACTION_LABELS: Record<string, { label: string; color: string }> = {
  PAUSE_AD: { label: "Ad pausiert", color: "bg-red-50 text-red-700" },
  SCALE_BUDGET: { label: "Budget skaliert", color: "bg-emerald-50 text-emerald-700" },
  GENERATE_CREATIVE: { label: "Creative generiert", color: "bg-blue-50 text-blue-700" },
  DUPLICATE_ADSET: { label: "AdSet dupliziert", color: "bg-violet-50 text-violet-700" },
  TREND_CREATIVE: { label: "Trend-Creative", color: "bg-amber-50 text-amber-700" },
  NO_ACTION: { label: "Keine Aktion", color: "bg-slate-50 text-slate-600" },
  SCALE_UP: { label: "Hochskaliert", color: "bg-emerald-50 text-emerald-700" },
  SCALE_DOWN: { label: "Runterskaliert", color: "bg-orange-50 text-orange-700" },
  NEW_CREATIVE: { label: "Neues Creative", color: "bg-indigo-50 text-indigo-700" },
};

function CollapsibleSection({
  title,
  icon: Icon,
  iconColor,
  badge,
  defaultOpen = true,
  children,
}: {
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  iconColor: string;
  badge?: React.ReactNode;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="rounded-xl border border-slate-100 bg-white overflow-hidden">
      <button
        onClick={() => setOpen(!open)}
        className="flex w-full items-center justify-between px-6 py-4 text-left hover:bg-slate-50/50 transition-colors"
      >
        <div className="flex items-center gap-2.5">
          <Icon className={`h-4 w-4 ${iconColor}`} />
          <span className="text-[14px] font-semibold text-slate-900">{title}</span>
          {badge}
        </div>
        <ChevronDown
          className={`h-4 w-4 text-slate-400 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open && (
        <div className="px-6 pb-5 animate-app-fade-in">
          {children}
        </div>
      )}
    </div>
  );
}

function SkeletonCard() {
  return (
    <div className="rounded-xl border border-slate-100 bg-white p-5">
      <div className="flex items-center justify-between">
        <div className="h-4 w-20 rounded-md bg-slate-100 animate-skeleton-pulse" />
        <div className="h-8 w-8 rounded-xl bg-slate-100 animate-skeleton-pulse" />
      </div>
      <div className="mt-3 h-7 w-16 rounded-md bg-slate-100 animate-skeleton-pulse" />
      <div className="mt-2 h-3 w-28 rounded-md bg-slate-50 animate-skeleton-pulse" />
    </div>
  );
}

export default function AuswertungPage() {
  const [data, setData] = useState<AuswertungData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [selectedClient, setSelectedClient] = useState<string>("all");

  useEffect(() => {
    loadData();
  }, [selectedClient]); // eslint-disable-line react-hooks/exhaustive-deps

  async function loadData() {
    setLoading(true);
    setError(false);
    try {
      const params = selectedClient !== "all" ? `?clientId=${selectedClient}` : "";
      const res = await fetch(`/api/auswertung${params}`);
      if (!res.ok) throw new Error();
      const json = await res.json();
      setData(json);
    } catch {
      setError(true);
      toast.error("Fehler beim Laden der Auswertungsdaten");
    } finally {
      setLoading(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-8 animate-app-fade-in">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-[26px] font-bold tracking-tight text-slate-900">Auswertung</h1>
            <p className="mt-1.5 text-[14px] text-slate-500">Lade Daten...</p>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => <SkeletonCard key={i} />)}
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-slate-100 bg-white h-[320px] animate-skeleton-pulse" />
          <div className="rounded-xl border border-slate-100 bg-white h-[320px] animate-skeleton-pulse" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="space-y-8 animate-app-fade-in">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-[26px] font-bold tracking-tight text-slate-900">Auswertung</h1>
            <p className="mt-1.5 text-[14px] text-slate-500">
              Performance-Analyse und Creative-Auswertung
            </p>
          </div>
        </div>
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-red-100 bg-red-50/30 py-16">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white border border-red-100 shadow-sm">
            <BarChart3 className="h-6 w-6 text-red-400" />
          </div>
          <h3 className="mt-5 text-[17px] font-semibold text-slate-900">
            Fehler beim Laden
          </h3>
          <p className="mt-2 max-w-[320px] text-center text-[13px] text-slate-500 leading-relaxed">
            Die Auswertungsdaten konnten nicht geladen werden. Bitte versuche es erneut.
          </p>
          <button
            onClick={loadData}
            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-[13px] font-medium text-white hover:bg-slate-800 transition-colors shadow-sm"
          >
            Erneut versuchen
          </button>
        </div>
      </div>
    );
  }

  const { kpis, funnelDiagnostics: funnel } = data;

  const funnelRadar = [
    { metric: "Hook Rate", value: funnel.hookRate * 100, benchmark: 30 },
    { metric: "Hold Rate", value: funnel.holdRate * 100, benchmark: 25 },
    { metric: "CTR", value: funnel.ctr * 100, benchmark: 1.5 },
    { metric: "LP View Rate", value: funnel.landingPageViewRate * 100, benchmark: 70 },
    { metric: "CVR", value: funnel.cvr * 100, benchmark: 3 },
  ];

  const qualityData = [
    { name: "Über Durchschnitt", value: data.qualityBreakdown.aboveAverage },
    { name: "Durchschnitt", value: data.qualityBreakdown.average },
    { name: "Unter Durchschnitt", value: data.qualityBreakdown.belowAverage },
  ].filter((d) => d.value > 0);
  const qualityColors = ["#22C55E", "#F59E0B", "#EF4444"];

  return (
    <div className="space-y-8 animate-app-fade-in">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-[26px] font-bold tracking-tight text-slate-900">Auswertung</h1>
          <p className="mt-1.5 text-[14px] text-slate-500">
            {kpis.dataPoints} Datenpunkte &middot; Letzte 30 Tage
          </p>
        </div>
        <Select value={selectedClient} onValueChange={(v) => setSelectedClient(v ?? "all")}>
          <SelectTrigger className="w-[200px] rounded-xl">
            <SelectValue placeholder="Alle Kunden" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Alle Kunden</SelectItem>
            {data.clients.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Gesamt-Spend"
          value={`${kpis.totalSpend.toLocaleString("de-DE", { maximumFractionDigits: 0 })}€`}
          icon={DollarSign}
          iconBg="bg-emerald-50"
          iconColor="text-emerald-600"
          sub={`${kpis.totalConversions} Conversions`}
        />
        <KpiCard
          label="Ø ROAS"
          value={kpis.avgRoas.toFixed(2)}
          icon={TrendingUp}
          iconBg="bg-indigo-50"
          iconColor="text-indigo-600"
          sub={`Revenue: ${kpis.totalRevenue.toLocaleString("de-DE", { maximumFractionDigits: 0 })}€`}
        />
        <KpiCard
          label="Ø CPA"
          value={`${kpis.avgCpa.toFixed(2)}€`}
          icon={Target}
          iconBg="bg-amber-50"
          iconColor="text-amber-600"
          sub={`CPM: ${kpis.avgCpm.toFixed(2)}€`}
        />
        <KpiCard
          label="Ø Hook Rate"
          value={`${(kpis.avgHookRate * 100).toFixed(1)}%`}
          icon={Eye}
          iconBg="bg-blue-50"
          iconColor="text-blue-600"
          sub={`CTR: ${(kpis.avgCtr * 100).toFixed(2)}% | Freq: ${kpis.avgFrequency.toFixed(1)}`}
        />
      </div>

      {/* AI Decision Log */}
      <CollapsibleSection
        title="KI-Entscheidungslog"
        icon={Brain}
        iconColor="text-indigo-600"
        badge={
          data.decisionLog.length > 0 ? (
            <Badge variant="secondary" className="text-[10px] bg-indigo-50 text-indigo-600 ml-1">
              {data.decisionLog.length}
            </Badge>
          ) : undefined
        }
      >
        {data.decisionLog.length === 0 ? (
          <p className="py-4 text-center text-[13px] text-slate-500">
            Noch keine KI-Entscheidungen getroffen.
          </p>
        ) : (
          <div className="space-y-2 max-h-[360px] overflow-y-auto pr-1">
            {data.decisionLog.slice(0, 15).map((d) => {
              const actionInfo = ACTION_LABELS[d.actionType] || {
                label: d.actionType,
                color: "bg-slate-50 text-slate-600",
              };
              return (
                <div
                  key={d.id}
                  className="flex items-start gap-3 rounded-xl border border-slate-100 p-3 hover:bg-slate-50/50 transition-colors"
                >
                  <div className="mt-0.5">
                    {d.reversedAt ? (
                      <Clock className="h-4 w-4 text-slate-400" />
                    ) : d.confidence >= 80 ? (
                      <Zap className="h-4 w-4 text-amber-500" />
                    ) : (
                      <Activity className="h-4 w-4 text-indigo-500" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge variant="secondary" className={`text-[10px] ${actionInfo.color}`}>
                        {actionInfo.label}
                      </Badge>
                      <span className="text-[11px] text-slate-400">
                        {d.clientName}
                      </span>
                      <span className="text-[10px] text-slate-400 ml-auto">
                        {new Date(d.createdAt).toLocaleDateString("de-DE", {
                          day: "2-digit",
                          month: "2-digit",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>
                    <p className="mt-1 text-[12px] text-slate-700 line-clamp-2">
                      {d.reasoning}
                    </p>
                    {d.actualOutcome && (
                      <p className="mt-1 text-[11px] text-emerald-600">
                        Ergebnis: {d.actualOutcome}
                      </p>
                    )}
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[11px] font-semibold text-slate-500">
                      {d.confidence}%
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CollapsibleSection>

      {/* Funnel + Quality */}
      <div className="grid gap-4 md:grid-cols-2">
        <CollapsibleSection
          title="Funnel-Diagnostik"
          icon={Activity}
          iconColor="text-indigo-600"
        >
          <ResponsiveContainer width="100%" height={260}>
            <RadarChart data={funnelRadar}>
              <PolarGrid stroke="#E2E8F0" />
              <PolarAngleAxis dataKey="metric" tick={{ fontSize: 11, fill: "#64748B" }} />
              <Radar name="Ist-Wert" dataKey="value" stroke="#6366F1" fill="#6366F1" fillOpacity={0.15} strokeWidth={2} />
              <Radar name="Benchmark" dataKey="benchmark" stroke="#94A3B8" fill="transparent" strokeDasharray="4 4" strokeWidth={1} />
              <Tooltip />
            </RadarChart>
          </ResponsiveContainer>
          <div className="mt-2 flex items-center justify-center gap-6 text-[11px] text-slate-400">
            <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-indigo-500" /> Ist-Wert</span>
            <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-slate-400" /> Benchmark</span>
          </div>
        </CollapsibleSection>

        <CollapsibleSection
          title="Quality Ranking"
          icon={BarChart3}
          iconColor="text-indigo-600"
        >
          {qualityData.length === 0 ? (
            <p className="py-8 text-center text-[13px] text-slate-500">
              Noch keine Quality-Daten vorhanden.
            </p>
          ) : (
            <>
              <ResponsiveContainer width="100%" height={200}>
                <PieChart>
                  <Pie data={qualityData} cx="50%" cy="50%" innerRadius={50} outerRadius={80} paddingAngle={3} dataKey="value">
                    {qualityData.map((_, i) => (<Cell key={i} fill={qualityColors[i]} />))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
              <div className="flex items-center justify-center gap-4 text-[11px]">
                {qualityData.map((d, i) => (
                  <span key={d.name} className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: qualityColors[i] }} />
                    {d.name}: {d.value}
                  </span>
                ))}
              </div>
            </>
          )}
        </CollapsibleSection>
      </div>

      {/* Top/Worst Performers */}
      <div className="grid gap-4 md:grid-cols-2">
        <CollapsibleSection title="Top Performer (ROAS)" icon={TrendingUp} iconColor="text-emerald-600">
          {data.topPerformers.length === 0 ? (
            <p className="py-4 text-center text-[13px] text-slate-500">Keine Daten.</p>
          ) : (
            <div className="space-y-2">
              {data.topPerformers.slice(0, 5).map((p, i) => (
                <div key={p.id} className="flex items-center gap-3 rounded-xl border border-slate-100 p-3 hover:bg-slate-50/50 transition-colors">
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-[11px] font-bold text-emerald-600">
                    {i + 1}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[12px] font-semibold text-slate-800 truncate">{p.headline}</p>
                    <p className="text-[10px] text-slate-400">{p.format} &middot; {p.pillar} &middot; {p.platform}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-[12px] font-bold text-emerald-600">ROAS {p.roas.toFixed(2)}</p>
                    <p className="text-[10px] text-slate-400">CTR {(p.ctr * 100).toFixed(2)}%</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CollapsibleSection>

        <CollapsibleSection title="Worst Performer (CPA)" icon={TrendingDown} iconColor="text-red-500">
          {data.worstPerformers.length === 0 ? (
            <p className="py-4 text-center text-[13px] text-slate-500">Keine Daten.</p>
          ) : (
            <div className="space-y-2">
              {data.worstPerformers.slice(0, 5).map((p, i) => (
                <div key={p.id} className="flex items-center gap-3 rounded-xl border border-slate-100 p-3 hover:bg-slate-50/50 transition-colors">
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-red-50 text-[11px] font-bold text-red-600">
                    {i + 1}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[12px] font-semibold text-slate-800 truncate">{p.headline}</p>
                    <p className="text-[10px] text-slate-400">{p.format} &middot; {p.pillar}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-[12px] font-bold text-red-600">CPA {p.cpa.toFixed(2)}€</p>
                    <p className="text-[10px] text-slate-400">ROAS {p.roas.toFixed(2)}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CollapsibleSection>
      </div>

      {/* Creative Fatigue */}
      <CollapsibleSection
        title="Creative Fatigue Radar"
        icon={AlertTriangle}
        iconColor="text-amber-500"
        badge={
          data.fatiguedCreatives.length > 0 ? (
            <Badge variant="destructive" className="ml-2 text-[10px]">{data.fatiguedCreatives.length} betroffen</Badge>
          ) : undefined
        }
        defaultOpen={data.fatiguedCreatives.length > 0}
      >
        {data.fatiguedCreatives.length === 0 ? (
          <div className="flex items-center gap-2 py-4 text-[13px] text-emerald-600">
            <CheckCircle className="h-4 w-4" />
            Keine Creative Fatigue erkannt. Alle Creatives unter Frequency 3.5.
          </div>
        ) : (
          <div className="space-y-2">
            {data.fatiguedCreatives.map((f) => (
              <div key={f.creativeId} className="flex items-center gap-3 rounded-xl border border-amber-100 bg-amber-50/30 p-3">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />
                <div className="flex-1 min-w-0">
                  <p className="text-[12px] font-semibold text-slate-800 truncate">{f.headline}</p>
                  <p className="text-[10px] text-slate-400">{f.format}</p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-[12px] font-bold text-amber-600">Freq: {f.frequency?.toFixed(1)}</p>
                  <p className="text-[10px] text-slate-400">ROAS {f.roas.toFixed(2)}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </CollapsibleSection>

      {/* Format & Pillar Performance */}
      <div className="grid gap-4 md:grid-cols-2">
        <CollapsibleSection title="Format-Performance" icon={BarChart3} iconColor="text-indigo-600" defaultOpen={false}>
          {data.formatPerformance.length === 0 ? (
            <p className="py-4 text-center text-[13px] text-slate-500">Keine Daten.</p>
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={data.formatPerformance}>
                <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                <XAxis dataKey="format" fontSize={11} tick={{ fill: "#94A3B8" }} />
                <YAxis fontSize={11} tick={{ fill: "#94A3B8" }} />
                <Tooltip contentStyle={{ borderRadius: "12px", border: "1px solid #F1F5F9", boxShadow: "0 4px 12px rgba(0,0,0,0.06)", fontSize: "12px" }} />
                <Bar dataKey="avgRoas" name="Ø ROAS" fill="#6366F1" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </CollapsibleSection>

        <CollapsibleSection title="Pillar-Performance" icon={BarChart3} iconColor="text-violet-600" defaultOpen={false}>
          {data.pillarPerformance.length === 0 ? (
            <p className="py-4 text-center text-[13px] text-slate-500">Keine Daten.</p>
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={data.pillarPerformance}>
                <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                <XAxis dataKey="pillar" fontSize={11} tick={{ fill: "#94A3B8" }} />
                <YAxis fontSize={11} tick={{ fill: "#94A3B8" }} />
                <Tooltip contentStyle={{ borderRadius: "12px", border: "1px solid #F1F5F9", boxShadow: "0 4px 12px rgba(0,0,0,0.06)", fontSize: "12px" }} />
                <Bar dataKey="avgRoas" name="Ø ROAS" fill="#8B5CF6" radius={[6, 6, 0, 0]} />
                <Bar dataKey="avgCtr" name="Ø CTR" fill="#A78BFA" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </CollapsibleSection>
      </div>

      {/* Hypotheses */}
      <CollapsibleSection
        title="Hypothesen-Tracker"
        icon={Lightbulb}
        iconColor="text-amber-500"
        defaultOpen={false}
      >
        {data.hypotheses.length === 0 ? (
          <p className="py-4 text-center text-[13px] text-slate-500">Noch keine Hypothesen getestet.</p>
        ) : (
          <div className="space-y-2">
            {data.hypotheses.slice(0, 8).map((h) => (
              <div key={h.creativeId} className="rounded-xl border border-slate-100 p-3 hover:bg-slate-50/50 transition-colors">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <p className="text-[12px] font-semibold text-slate-800">{h.hypothesis}</p>
                    <p className="text-[10px] text-slate-400 mt-0.5">
                      Creative: &quot;{h.headline}&quot;
                      {h.funnelStage && ` | Funnel: ${h.funnelStage}`}
                    </p>
                  </div>
                  <Badge
                    variant="secondary"
                    className={`text-[10px] shrink-0 ${
                      h.result === "CONFIRMED" ? "bg-emerald-50 text-emerald-700"
                      : h.result === "REJECTED" ? "bg-red-50 text-red-700"
                      : "bg-slate-50 text-slate-600"
                    }`}
                  >
                    {h.result === "CONFIRMED" ? "Bestätigt" : h.result === "REJECTED" ? "Widerlegt" : "Offen"}
                  </Badge>
                </div>
                {h.learning && (
                  <p className="mt-1.5 text-[11px] text-indigo-600">Learning: {h.learning}</p>
                )}
                {h.performance && (
                  <p className="mt-0.5 text-[10px] text-slate-400">
                    ROAS: {h.performance.roas.toFixed(2)} | CTR: {(h.performance.ctr * 100).toFixed(2)}%
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </CollapsibleSection>

      {/* Weekly Reports */}
      <CollapsibleSection
        title="Wöchentliche KI-Reports"
        icon={BarChart3}
        iconColor="text-indigo-600"
        defaultOpen={false}
      >
        {data.weeklyReports.length === 0 ? (
          <p className="py-4 text-center text-[13px] text-slate-500">Noch keine Wochenberichte.</p>
        ) : (
          <div className="space-y-3">
            {data.weeklyReports.map((w) => (
              <div key={w.id} className="rounded-xl border border-slate-100 p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-[13px] font-semibold text-slate-800">
                      KW {getWeekNumber(new Date(w.weekStart))} &middot; {w.clientName}
                    </p>
                    <p className="text-[10px] text-slate-400">
                      {new Date(w.weekStart).toLocaleDateString("de-DE")} – {new Date(w.weekEnd).toLocaleDateString("de-DE")}
                    </p>
                  </div>
                  <div className="flex gap-4 text-right">
                    <div>
                      <p className="text-[10px] text-slate-400">ROAS</p>
                      <p className="text-[13px] font-bold text-slate-900">{w.roasAvg.toFixed(2)}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-400">CPA</p>
                      <p className="text-[13px] font-bold text-slate-900">{w.cpaAvg.toFixed(2)}€</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-400">Spend</p>
                      <p className="text-[13px] font-bold text-slate-900">{w.totalSpend.toFixed(0)}€</p>
                    </div>
                  </div>
                </div>
                {w.keyLearnings && (
                  <div className="mt-3 rounded-lg bg-slate-50 p-3">
                    <p className="text-[11px] font-semibold text-slate-500 mb-1">Key Learnings</p>
                    <p className="text-[12px] text-slate-700 whitespace-pre-line">{w.keyLearnings}</p>
                  </div>
                )}
                {w.recommendations && (
                  <div className="mt-2 rounded-lg bg-indigo-50/50 p-3">
                    <p className="text-[11px] font-semibold text-indigo-600 mb-1">Empfehlungen</p>
                    <p className="text-[12px] text-slate-700 whitespace-pre-line">{w.recommendations}</p>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </CollapsibleSection>

      {/* Spend Distribution */}
      {data.topPerformers.length > 0 && (
        <CollapsibleSection
          title="Spend-Verteilung nach Format"
          icon={DollarSign}
          iconColor="text-emerald-600"
          defaultOpen={false}
        >
          <ResponsiveContainer width="100%" height={240}>
            <PieChart>
              <Pie
                data={data.formatPerformance}
                dataKey="totalSpend"
                nameKey="format"
                cx="50%"
                cy="50%"
                outerRadius={90}
                /* eslint-disable @typescript-eslint/no-explicit-any */
                label={((props: any) =>
                  `${props.format || ""} (${(((props.percent as number) ?? 0) * 100).toFixed(0)}%)`) as any}
                /* eslint-enable @typescript-eslint/no-explicit-any */
                labelLine={true}
              >
                {data.formatPerformance.map((_, i) => (
                  <Cell key={i} fill={COLORS[i % COLORS.length]} />
                ))}
              </Pie>
              <Tooltip
                formatter={(value) =>
                  `${Number(value).toLocaleString("de-DE", { maximumFractionDigits: 0 })}€`
                }
              />
            </PieChart>
          </ResponsiveContainer>
        </CollapsibleSection>
      )}
    </div>
  );
}

function KpiCard({
  label,
  value,
  icon: Icon,
  iconBg,
  iconColor,
  sub,
}: {
  label: string;
  value: string;
  icon: React.ComponentType<{ className?: string }>;
  iconBg: string;
  iconColor: string;
  sub: string;
}) {
  return (
    <div className="rounded-xl border border-slate-100 bg-white p-5 app-card-hover">
      <div className="flex items-center justify-between">
        <p className="text-[13px] font-medium text-slate-500">{label}</p>
        <div className={`flex h-9 w-9 items-center justify-center rounded-xl ${iconBg}`}>
          <Icon className={`h-[18px] w-[18px] ${iconColor}`} />
        </div>
      </div>
      <p className="mt-2 text-[26px] font-bold tracking-tight text-slate-900">{value}</p>
      <p className="mt-0.5 text-[12px] text-slate-400">{sub}</p>
    </div>
  );
}

function getWeekNumber(d: Date): number {
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  date.setUTCDate(date.getUTCDate() + 4 - (date.getUTCDay() || 7));
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  return Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}
