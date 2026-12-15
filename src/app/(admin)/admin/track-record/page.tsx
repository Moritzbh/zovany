"use client";

import { useState, useEffect, useCallback } from "react";
import { StatCard } from "@/components/admin/stat-card";
import { PageHeader } from "@/components/admin/page-header";
import {
  Building2,
  Users,
  Image,
  Lightbulb,
  Megaphone,
  Brain,
  DollarSign,
  Eye,
  MousePointerClick,
  ShoppingCart,
  TrendingUp,
  Cpu,
  Download,
  Calendar,
  BarChart3,
  FileSpreadsheet,
} from "lucide-react";

// ── Types ──────────────────────────────────────────────────────────

interface TrackRecordData {
  generatedAt: string;
  kpis: {
    totalAgencies: number;
    activeAgencies: number;
    totalClients: number;
    totalUsers: number;
    totalCreatives: number;
    totalStrategies: number;
    totalCampaigns: number;
    totalBrainActions: number;
    creativesThisMonth: number;
    campaignsThisMonth: number;
  };
  adPerformance: {
    allTime: {
      spend: number;
      revenue: number;
      impressions: number;
      clicks: number;
      conversions: number;
      roas: number;
      ctr: number;
    };
    thisMonth: {
      spend: number;
      revenue: number;
      impressions: number;
      clicks: number;
      conversions: number;
      roas: number;
      ctr: number;
    };
  };
  aiUsage: {
    allTime: {
      totalOperations: number;
      totalCostCents: number;
      totalTokens: number;
      totalImages: number;
    };
    thisMonth: {
      totalOperations: number;
      totalCostCents: number;
    };
  };
  revenue: {
    allTimeTopUpsCents: number;
    monthlyTopUpsCents: number;
  };
  planDistribution: Array<{ plan: string; count: number }>;
  creativeStatusDistribution: Array<{ status: string; count: number }>;
  campaignStatusDistribution: Array<{ status: string; count: number }>;
  topAgencies: Array<{
    id: string;
    name: string;
    plan: string;
    balanceCents: number;
    clients: number;
    users: number;
    registeredAt: string;
  }>;
  monthlyTrend: Array<{
    month: string;
    agencies: number;
    clients: number;
    creatives: number;
    campaigns: number;
  }>;
  monthlyAgencyUsage: Array<{
    month: number;
    totalCostCents: number;
    clientCount: number;
    geminiCalls: number;
    manusTasks: number;
    images: number;
  }>;
}

// ── Helpers ─────────────────────────────────────────────────────────

function fmt(n: number): string {
  return n.toLocaleString("de-DE");
}

function fmtEur(cents: number): string {
  return (cents / 100).toLocaleString("de-DE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }) + " €";
}

function fmtEurFromFloat(val: number): string {
  return val.toLocaleString("de-DE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }) + " €";
}

function fmtPct(val: number): string {
  return val.toFixed(2).replace(".", ",") + " %";
}

function fmtBigNum(n: number): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1).replace(".", ",") + " Mio";
  if (n >= 1_000) return (n / 1_000).toFixed(1).replace(".", ",") + " Tsd";
  return fmt(n);
}

const planLabels: Record<string, string> = {
  FREE: "Free",
  STARTER: "Starter",
  GROWTH: "Growth",
  PROFESSIONAL: "Professional",
  AGENCY: "Agency",
};

const statusLabels: Record<string, string> = {
  draft: "Entwurf",
  internal_review: "Interne Prüfung",
  awaiting_client_approval: "Kundenfreigabe",
  approved: "Freigegeben",
  changes_requested: "Änderungen",
  DRAFT: "Entwurf",
  PLANNED: "Geplant",
  PUBLISHED: "Veröffentlicht",
  PAUSED: "Pausiert",
};

// ── CSV Export ──────────────────────────────────────────────────────

function generateCSV(data: TrackRecordData): string {
  const lines: string[] = [];
  const ts = new Date(data.generatedAt).toLocaleDateString("de-DE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  lines.push("Zovany Platform Track Record");
  lines.push(`Erstellt am: ${ts}`);
  lines.push("");

  // KPIs
  lines.push("=== PLATTFORM-KENNZAHLEN ===");
  lines.push("Metrik;Wert");
  lines.push(`Agenturen gesamt;${data.kpis.totalAgencies}`);
  lines.push(`Aktive Agenturen;${data.kpis.activeAgencies}`);
  lines.push(`Kunden gesamt;${data.kpis.totalClients}`);
  lines.push(`Nutzer gesamt;${data.kpis.totalUsers}`);
  lines.push(`Creatives erstellt;${data.kpis.totalCreatives}`);
  lines.push(`Strategien erstellt;${data.kpis.totalStrategies}`);
  lines.push(`Kampagnen erstellt;${data.kpis.totalCampaigns}`);
  lines.push(`KI-Aktionen ausgeführt;${data.kpis.totalBrainActions}`);
  lines.push(`Creatives diesen Monat;${data.kpis.creativesThisMonth}`);
  lines.push(`Kampagnen diesen Monat;${data.kpis.campaignsThisMonth}`);
  lines.push("");

  // Ad Performance
  lines.push("=== AD-PERFORMANCE (GESAMT) ===");
  lines.push("Metrik;Wert");
  lines.push(`Ad Spend;${data.adPerformance.allTime.spend.toFixed(2)} EUR`);
  lines.push(`Revenue;${data.adPerformance.allTime.revenue.toFixed(2)} EUR`);
  lines.push(`Impressionen;${data.adPerformance.allTime.impressions}`);
  lines.push(`Klicks;${data.adPerformance.allTime.clicks}`);
  lines.push(`Conversions;${data.adPerformance.allTime.conversions}`);
  lines.push(`ROAS;${data.adPerformance.allTime.roas.toFixed(2)}`);
  lines.push(`CTR;${data.adPerformance.allTime.ctr.toFixed(2)}%`);
  lines.push("");

  lines.push("=== AD-PERFORMANCE (DIESEN MONAT) ===");
  lines.push("Metrik;Wert");
  lines.push(`Ad Spend;${data.adPerformance.thisMonth.spend.toFixed(2)} EUR`);
  lines.push(`Revenue;${data.adPerformance.thisMonth.revenue.toFixed(2)} EUR`);
  lines.push(`Impressionen;${data.adPerformance.thisMonth.impressions}`);
  lines.push(`Klicks;${data.adPerformance.thisMonth.clicks}`);
  lines.push(`Conversions;${data.adPerformance.thisMonth.conversions}`);
  lines.push(`ROAS;${data.adPerformance.thisMonth.roas.toFixed(2)}`);
  lines.push(`CTR;${data.adPerformance.thisMonth.ctr.toFixed(2)}%`);
  lines.push("");

  // AI Usage
  lines.push("=== KI-NUTZUNG ===");
  lines.push("Metrik;Wert");
  lines.push(`Operationen gesamt;${data.aiUsage.allTime.totalOperations}`);
  lines.push(`Kosten gesamt;${(data.aiUsage.allTime.totalCostCents / 100).toFixed(2)} EUR`);
  lines.push(`Tokens verarbeitet;${data.aiUsage.allTime.totalTokens}`);
  lines.push(`Bilder generiert;${data.aiUsage.allTime.totalImages}`);
  lines.push(`Operationen diesen Monat;${data.aiUsage.thisMonth.totalOperations}`);
  lines.push(`Kosten diesen Monat;${(data.aiUsage.thisMonth.totalCostCents / 100).toFixed(2)} EUR`);
  lines.push("");

  // Revenue
  lines.push("=== UMSATZ ===");
  lines.push("Metrik;Wert");
  lines.push(`Top-ups gesamt;${(data.revenue.allTimeTopUpsCents / 100).toFixed(2)} EUR`);
  lines.push(`Top-ups diesen Monat;${(data.revenue.monthlyTopUpsCents / 100).toFixed(2)} EUR`);
  lines.push("");

  // Plan distribution
  lines.push("=== PLAN-VERTEILUNG ===");
  lines.push("Plan;Anzahl Agenturen");
  data.planDistribution.forEach((p) => {
    lines.push(`${planLabels[p.plan] || p.plan};${p.count}`);
  });
  lines.push("");

  // Top agencies
  lines.push("=== TOP AGENTUREN (ANONYMISIERT) ===");
  lines.push("Kennung;Plan;Guthaben (EUR);Kunden;Nutzer;Registriert seit");
  data.topAgencies.forEach((a, i) => {
    lines.push(
      `Agentur ${i + 1};${planLabels[a.plan] || a.plan};${(a.balanceCents / 100).toFixed(2)};${a.clients};${a.users};${new Date(a.registeredAt).toLocaleDateString("de-DE")}`
    );
  });
  lines.push("");

  // Monthly trend
  lines.push("=== MONATLICHER TREND ===");
  lines.push("Monat;Agenturen (kumuliert);Kunden (kumuliert);Creatives (neu);Kampagnen (neu)");
  data.monthlyTrend.forEach((m) => {
    lines.push(`${m.month};${m.agencies};${m.clients};${m.creatives};${m.campaigns}`);
  });

  return lines.join("\n");
}

function downloadCSV(data: TrackRecordData) {
  const csv = generateCSV(data);
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `zovany-track-record-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

// ── Component ──────────────────────────────────────────────────────

export default function TrackRecordPage() {
  const [data, setData] = useState<TrackRecordData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/admin/track-record")
      .then((res) => {
        if (!res.ok) throw new Error("Fehler beim Laden");
        return res.json();
      })
      .then(setData)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-slate-400">
        Laden...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex items-center justify-center py-20 text-red-500">
        {error || "Daten konnten nicht geladen werden"}
      </div>
    );
  }

  const k = data.kpis;
  const perf = data.adPerformance;
  const ai = data.aiUsage;

  return (
    <div>
      <div className="flex items-start justify-between">
        <PageHeader
          title="Track Record"
          description="Nachweisbare Plattform-Gesamtzahlen — alle Daten exportierbar"
        />
        <button
          onClick={() => downloadCSV(data)}
          className="mt-1 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-slate-800 shadow-sm"
        >
          <Download className="h-4 w-4" />
          CSV Export
        </button>
      </div>

      {/* Timestamp */}
      <p className="mb-6 text-[12px] text-slate-400">
        Stand: {new Date(data.generatedAt).toLocaleDateString("de-DE", {
          day: "2-digit",
          month: "2-digit",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        })}
      </p>

      {/* ── Section 1: Platform Overview ─────────────────────────── */}
      <SectionTitle icon={Building2} title="Plattform-Übersicht" />
      <div className="grid grid-cols-2 gap-4 mb-8 lg:grid-cols-4">
        <StatCard title="Agenturen gesamt" value={fmt(k.totalAgencies)} icon={Building2} />
        <StatCard title="Aktive Agenturen" value={fmt(k.activeAgencies)} icon={Building2} color="emerald" />
        <StatCard title="Kunden gesamt" value={fmt(k.totalClients)} icon={Users} />
        <StatCard title="Nutzer gesamt" value={fmt(k.totalUsers)} icon={Users} />
      </div>

      {/* Plan distribution */}
      <div className="mb-8 rounded-xl border border-slate-200/60 bg-white p-5">
        <h3 className="mb-3 text-[14px] font-semibold text-slate-900">Plan-Verteilung</h3>
        <div className="flex gap-3 flex-wrap">
          {data.planDistribution.map((p) => (
            <div
              key={p.plan}
              className="rounded-lg border border-slate-100 bg-slate-50 px-4 py-2.5"
            >
              <p className="text-[18px] font-bold text-slate-900">{p.count}</p>
              <p className="text-[12px] text-slate-500">{planLabels[p.plan] || p.plan}</p>
            </div>
          ))}
        </div>
      </div>

      {/* ── Section 2: Production Output ─────────────────────────── */}
      <SectionTitle icon={Image} title="Produktions-Output" />
      <div className="grid grid-cols-2 gap-4 mb-8 lg:grid-cols-4">
        <StatCard
          title="Creatives erstellt"
          value={fmt(k.totalCreatives)}
          subtitle={`${fmt(k.creativesThisMonth)} diesen Monat`}
          icon={Image}
        />
        <StatCard
          title="Strategien erstellt"
          value={fmt(k.totalStrategies)}
          icon={Lightbulb}
        />
        <StatCard
          title="Kampagnen erstellt"
          value={fmt(k.totalCampaigns)}
          subtitle={`${fmt(k.campaignsThisMonth)} diesen Monat`}
          icon={Megaphone}
        />
        <StatCard
          title="KI-Aktionen"
          value={fmt(k.totalBrainActions)}
          subtitle="autonome Brain-Actions"
          icon={Brain}
          color="emerald"
        />
      </div>

      {/* Creative & Campaign status distributions */}
      <div className="grid grid-cols-1 gap-4 mb-8 lg:grid-cols-2">
        <DistributionCard
          title="Creative-Status"
          data={data.creativeStatusDistribution}
          labelMap={statusLabels}
        />
        <DistributionCard
          title="Kampagnen-Status"
          data={data.campaignStatusDistribution}
          labelMap={statusLabels}
        />
      </div>

      {/* ── Section 3: Ad Performance ────────────────────────────── */}
      <SectionTitle icon={BarChart3} title="Ad-Performance (über die Plattform)" />
      <div className="grid grid-cols-1 gap-6 mb-8 lg:grid-cols-2">
        {/* All time */}
        <div className="rounded-xl border border-slate-200/60 bg-white p-5">
          <h3 className="mb-4 text-[14px] font-semibold text-slate-900">Gesamt (All-Time)</h3>
          <div className="grid grid-cols-2 gap-3">
            <MiniStat label="Ad Spend" value={fmtEurFromFloat(perf.allTime.spend)} icon={DollarSign} />
            <MiniStat label="Revenue" value={fmtEurFromFloat(perf.allTime.revenue)} icon={TrendingUp} />
            <MiniStat label="Impressionen" value={fmtBigNum(perf.allTime.impressions)} icon={Eye} />
            <MiniStat label="Klicks" value={fmtBigNum(perf.allTime.clicks)} icon={MousePointerClick} />
            <MiniStat label="Conversions" value={fmt(perf.allTime.conversions)} icon={ShoppingCart} />
            <MiniStat label="ROAS" value={perf.allTime.roas.toFixed(2) + "x"} icon={TrendingUp} />
            <MiniStat label="CTR" value={fmtPct(perf.allTime.ctr)} icon={MousePointerClick} />
          </div>
        </div>

        {/* This month */}
        <div className="rounded-xl border border-slate-200/60 bg-white p-5">
          <h3 className="mb-4 text-[14px] font-semibold text-slate-900">Diesen Monat</h3>
          <div className="grid grid-cols-2 gap-3">
            <MiniStat label="Ad Spend" value={fmtEurFromFloat(perf.thisMonth.spend)} icon={DollarSign} />
            <MiniStat label="Revenue" value={fmtEurFromFloat(perf.thisMonth.revenue)} icon={TrendingUp} />
            <MiniStat label="Impressionen" value={fmtBigNum(perf.thisMonth.impressions)} icon={Eye} />
            <MiniStat label="Klicks" value={fmtBigNum(perf.thisMonth.clicks)} icon={MousePointerClick} />
            <MiniStat label="Conversions" value={fmt(perf.thisMonth.conversions)} icon={ShoppingCart} />
            <MiniStat label="ROAS" value={perf.thisMonth.roas.toFixed(2) + "x"} icon={TrendingUp} />
            <MiniStat label="CTR" value={fmtPct(perf.thisMonth.ctr)} icon={MousePointerClick} />
          </div>
        </div>
      </div>

      {/* ── Section 4: AI Usage ──────────────────────────────────── */}
      <SectionTitle icon={Cpu} title="KI-Nutzung" />
      <div className="grid grid-cols-2 gap-4 mb-8 lg:grid-cols-4">
        <StatCard
          title="KI-Operationen"
          value={fmt(ai.allTime.totalOperations)}
          subtitle={`${fmt(ai.thisMonth.totalOperations)} diesen Monat`}
          icon={Cpu}
        />
        <StatCard
          title="KI-Kosten gesamt"
          value={fmtEur(ai.allTime.totalCostCents)}
          subtitle={`${fmtEur(ai.thisMonth.totalCostCents)} diesen Monat`}
          icon={DollarSign}
        />
        <StatCard
          title="Tokens verarbeitet"
          value={fmtBigNum(ai.allTime.totalTokens)}
          icon={Cpu}
        />
        <StatCard
          title="Bilder generiert"
          value={fmt(ai.allTime.totalImages)}
          icon={Image}
          color="emerald"
        />
      </div>

      {/* ── Section 5: Revenue ───────────────────────────────────── */}
      <SectionTitle icon={DollarSign} title="Plattform-Umsatz" />
      <div className="grid grid-cols-2 gap-4 mb-8 lg:grid-cols-4">
        <StatCard
          title="Top-ups gesamt"
          value={fmtEur(data.revenue.allTimeTopUpsCents)}
          icon={DollarSign}
          color="emerald"
        />
        <StatCard
          title="Top-ups diesen Monat"
          value={fmtEur(data.revenue.monthlyTopUpsCents)}
          icon={Calendar}
        />
      </div>

      {/* ── Section 6: Monthly Trend ─────────────────────────────── */}
      <SectionTitle icon={TrendingUp} title="Monatlicher Trend (12 Monate)" />
      <div className="mb-8 overflow-x-auto rounded-xl border border-slate-200/60 bg-white">
        <table className="w-full text-[13px]">
          <thead>
            <tr className="border-b border-slate-100 bg-slate-50/50">
              <th className="px-4 py-3 text-left font-semibold text-slate-600">Monat</th>
              <th className="px-4 py-3 text-right font-semibold text-slate-600">Agenturen</th>
              <th className="px-4 py-3 text-right font-semibold text-slate-600">Kunden</th>
              <th className="px-4 py-3 text-right font-semibold text-slate-600">Creatives</th>
              <th className="px-4 py-3 text-right font-semibold text-slate-600">Kampagnen</th>
            </tr>
          </thead>
          <tbody>
            {data.monthlyTrend.map((m, i) => (
              <tr
                key={m.month}
                className={i % 2 === 0 ? "bg-white" : "bg-slate-50/30"}
              >
                <td className="px-4 py-2.5 font-medium text-slate-900">{m.month}</td>
                <td className="px-4 py-2.5 text-right text-slate-600">{fmt(m.agencies)}</td>
                <td className="px-4 py-2.5 text-right text-slate-600">{fmt(m.clients)}</td>
                <td className="px-4 py-2.5 text-right text-slate-600">{fmt(m.creatives)}</td>
                <td className="px-4 py-2.5 text-right text-slate-600">{fmt(m.campaigns)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* ── Section 7: Top Agencies ──────────────────────────────── */}
      <SectionTitle icon={Building2} title="Top Agenturen" />
      <div className="mb-8 overflow-x-auto rounded-xl border border-slate-200/60 bg-white">
        <table className="w-full text-[13px]">
          <thead>
            <tr className="border-b border-slate-100 bg-slate-50/50">
              <th className="px-4 py-3 text-left font-semibold text-slate-600">Agentur</th>
              <th className="px-4 py-3 text-left font-semibold text-slate-600">Plan</th>
              <th className="px-4 py-3 text-right font-semibold text-slate-600">Guthaben</th>
              <th className="px-4 py-3 text-right font-semibold text-slate-600">Kunden</th>
              <th className="px-4 py-3 text-right font-semibold text-slate-600">Nutzer</th>
              <th className="px-4 py-3 text-right font-semibold text-slate-600">Registriert</th>
            </tr>
          </thead>
          <tbody>
            {data.topAgencies.map((a, i) => (
              <tr
                key={a.id}
                className={i % 2 === 0 ? "bg-white" : "bg-slate-50/30"}
              >
                <td className="px-4 py-2.5 font-medium text-slate-900">{a.name}</td>
                <td className="px-4 py-2.5">
                  <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-600">
                    {planLabels[a.plan] || a.plan}
                  </span>
                </td>
                <td className="px-4 py-2.5 text-right text-slate-600">{fmtEur(a.balanceCents)}</td>
                <td className="px-4 py-2.5 text-right text-slate-600">{a.clients}</td>
                <td className="px-4 py-2.5 text-right text-slate-600">{a.users}</td>
                <td className="px-4 py-2.5 text-right text-slate-400">
                  {new Date(a.registeredAt).toLocaleDateString("de-DE")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Export reminder */}
      <div className="mb-8 rounded-xl border border-indigo-100 bg-indigo-50/50 px-5 py-4">
        <div className="flex items-center gap-3">
          <FileSpreadsheet className="h-5 w-5 text-indigo-500 shrink-0" />
          <div>
            <p className="text-[13px] font-semibold text-indigo-900">
              Nachweis herunterladen
            </p>
            <p className="text-[12px] text-indigo-600/80">
              Alle oben angezeigten Zahlen können als CSV-Datei mit Zeitstempel exportiert werden.
              Der Export enthält alle KPIs, Ad-Performance, KI-Nutzung, Umsätze und monatliche Trends
              als nachweisliches Dokument.
            </p>
          </div>
          <button
            onClick={() => downloadCSV(data)}
            className="ml-auto shrink-0 inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-[12px] font-semibold text-white transition-colors hover:bg-indigo-700"
          >
            <Download className="h-3.5 w-3.5" />
            Exportieren
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Sub-components ──────────────────────────────────────────────────

function SectionTitle({ icon: Icon, title }: { icon: typeof Building2; title: string }) {
  return (
    <div className="flex items-center gap-2.5 mb-4 mt-2">
      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100">
        <Icon className="h-4 w-4 text-slate-600" />
      </div>
      <h2 className="text-[16px] font-bold text-slate-900">{title}</h2>
    </div>
  );
}

function MiniStat({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: string;
  icon: typeof DollarSign;
}) {
  return (
    <div className="rounded-lg border border-slate-100 bg-slate-50/50 px-3 py-2.5">
      <div className="flex items-center gap-1.5 mb-1">
        <Icon className="h-3 w-3 text-slate-400" />
        <p className="text-[11px] text-slate-500">{label}</p>
      </div>
      <p className="text-[15px] font-bold text-slate-900">{value}</p>
    </div>
  );
}

function DistributionCard({
  title,
  data,
  labelMap,
}: {
  title: string;
  data: Array<{ status: string; count: number }>;
  labelMap: Record<string, string>;
}) {
  const total = data.reduce((sum, d) => sum + d.count, 0);

  return (
    <div className="rounded-xl border border-slate-200/60 bg-white p-5">
      <h3 className="mb-3 text-[14px] font-semibold text-slate-900">{title}</h3>
      <div className="space-y-2">
        {data.map((d) => {
          const pct = total > 0 ? (d.count / total) * 100 : 0;
          return (
            <div key={d.status}>
              <div className="flex items-center justify-between mb-1">
                <span className="text-[12px] text-slate-600">
                  {labelMap[d.status] || d.status}
                </span>
                <span className="text-[12px] font-semibold text-slate-900">
                  {d.count}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full rounded-full bg-indigo-500 transition-all"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
