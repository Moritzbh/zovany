"use client";

import { useState, useEffect, useRef } from "react";
import { usePortal } from "@/components/portal/portal-provider";
import { PortalNoteInline } from "@/components/portal/portal-note-inline";
import {
  Loader2,
  Eye,
  MousePointerClick,
  Percent,
  Wallet,
  CreditCard,
  BarChart3,
  Repeat,
  TrendingUp,
  Trophy,
} from "lucide-react";

function useCountUp(target: number, duration = 1000): number {
  const [value, setValue] = useState(0);
  const startRef = useRef<number | null>(null);
  const rafRef = useRef<number>(0);
  useEffect(() => {
    if (target === 0) {
      setValue(0); // eslint-disable-line react-hooks/set-state-in-effect
      return;
    }
    startRef.current = null;
    function tick(ts: number) {
      if (startRef.current === null) startRef.current = ts;
      const elapsed = ts - startRef.current;
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setValue(Math.round(eased * target));
      if (progress < 1) rafRef.current = requestAnimationFrame(tick);
    }
    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [target, duration]);
  return value;
}

function KpiCard({
  label,
  rawValue,
  displayValue,
  color,
  isAnimatable,
  icon: Icon,
}: {
  label: string;
  rawValue: number;
  displayValue: string;
  color: string;
  isAnimatable: boolean;
  icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
}) {
  const animated = useCountUp(isAnimatable ? rawValue : 0);

  return (
    <div className="group relative overflow-hidden rounded-2xl border border-slate-100 bg-white p-5 transition-all duration-300 hover:shadow-lg hover:shadow-slate-200/50 hover:-translate-y-0.5">
      <div className="flex items-center justify-between mb-4">
        <div
          className="flex h-9 w-9 items-center justify-center rounded-xl"
          style={{
            backgroundColor: `color-mix(in srgb, ${color} 10%, transparent)`,
          }}
        >
          <Icon className="h-[18px] w-[18px]" style={{ color }} />
        </div>
      </div>
      <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
        {label}
      </p>
      <p className="mt-1.5 text-2xl font-bold text-slate-900 tracking-tight">
        {isAnimatable ? animated.toLocaleString("de-DE") : displayValue}
      </p>
      <div
        className="absolute bottom-0 left-0 right-0 h-[2px] opacity-0 group-hover:opacity-100 transition-opacity duration-300"
        style={{
          background: `linear-gradient(90deg, ${color}, transparent)`,
        }}
      />
    </div>
  );
}

interface AdPerformance {
  id: string;
  impressions: number;
  clicks: number;
  spend: number;
  ctr: number;
  cpc: number;
  cpm: number;
  roas: number;
  conversions: number;
  thumbStopRate: number;
  dateRange: string;
  creative?: {
    headline: string;
    imageUrl: string | null;
    platform: string;
  };
}

export default function PortalAuswertungPage() {
  const { client, token, branding, loading } = usePortal();
  const [notes, setNotes] = useState<Array<{ id: string; content: string; createdAt: string }>>([]);

  useEffect(() => {
    if (!token) return;
    fetch(`/api/portal/${token}/notes?context=auswertung`)
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => setNotes(Array.isArray(data) ? data : []))
      .catch(() => setNotes([]));
  }, [token]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-32">
        <Loader2
          className="h-8 w-8 animate-spin"
          style={{ color: "var(--portal-primary)" }}
        />
      </div>
    );
  }

  if (!client) {
    return (
      <div className="py-20 text-center text-slate-500">
        Daten konnten nicht geladen werden.
      </div>
    );
  }

  const performances = client.adPerformances as unknown as AdPerformance[];

  if (performances.length === 0) {
    return (
      <div className="space-y-6">
        <div
          className="relative overflow-hidden rounded-2xl p-6 lg:p-8"
          style={{
            background: `linear-gradient(135deg, var(--portal-accent), color-mix(in srgb, var(--portal-accent) 65%, var(--portal-primary)))`,
          }}
        >
          <div className="absolute top-0 right-0 w-48 h-48 rounded-full opacity-10" style={{ background: "radial-gradient(circle, white, transparent 70%)", transform: "translate(30%, -30%)" }} />
          <div className="relative flex items-start gap-4">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/15 backdrop-blur-sm shrink-0">
              <BarChart3 className="h-5 w-5 text-white" />
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-white/50 mb-1">
                Analytics
              </p>
              <h1 className="text-2xl font-bold text-white tracking-tight">
                Auswertung
              </h1>
              <p className="mt-1 text-sm text-white/60">
                Performance-Daten Ihrer Kampagnen
              </p>
            </div>
          </div>
        </div>
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/30 py-20">
          <div
            className="flex h-12 w-12 items-center justify-center rounded-2xl mb-5"
            style={{
              backgroundColor:
                "color-mix(in srgb, var(--portal-primary) 10%, transparent)",
            }}
          >
            <BarChart3 className="h-5 w-5" style={{ color: "var(--portal-primary)" }} />
          </div>
          <p className="text-sm font-medium text-slate-900">
            Noch keine Daten
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Performance-Daten werden nach Kampagnenstart angezeigt.
          </p>
        </div>
      </div>
    );
  }

  // Aggregate stats
  const totalImpressions = performances.reduce(
    (s, p) => s + p.impressions,
    0
  );
  const totalClicks = performances.reduce((s, p) => s + p.clicks, 0);
  const totalSpend = performances.reduce((s, p) => s + p.spend, 0);
  const totalConversions = performances.reduce(
    (s, p) => s + p.conversions,
    0
  );
  const avgCtr =
    totalImpressions > 0 ? (totalClicks / totalImpressions) * 100 : 0;
  const avgCpc = totalClicks > 0 ? totalSpend / totalClicks : 0;
  const avgCpm =
    totalImpressions > 0 ? (totalSpend / totalImpressions) * 1000 : 0;
  const avgRoas =
    performances.length > 0
      ? performances.reduce((s, p) => s + p.roas, 0) / performances.length
      : 0;

  const kpiCards = [
    {
      label: "Impressionen",
      rawValue: totalImpressions,
      displayValue: totalImpressions.toLocaleString("de-DE"),
      color: "var(--portal-primary)",
      isAnimatable: true,
      icon: Eye,
    },
    {
      label: "Klicks",
      rawValue: totalClicks,
      displayValue: totalClicks.toLocaleString("de-DE"),
      color: "var(--portal-accent)",
      isAnimatable: true,
      icon: MousePointerClick,
    },
    {
      label: "CTR",
      rawValue: 0,
      displayValue: avgCtr.toFixed(2) + "%",
      color: "#10B981",
      isAnimatable: false,
      icon: Percent,
    },
    {
      label: "Ausgaben",
      rawValue: 0,
      displayValue: totalSpend.toLocaleString("de-DE", {
        style: "currency",
        currency: "EUR",
      }),
      color: "#F59E0B",
      isAnimatable: false,
      icon: Wallet,
    },
    {
      label: "CPC",
      rawValue: 0,
      displayValue: avgCpc.toLocaleString("de-DE", {
        style: "currency",
        currency: "EUR",
      }),
      color: "#8B5CF6",
      isAnimatable: false,
      icon: CreditCard,
    },
    {
      label: "CPM",
      rawValue: 0,
      displayValue: avgCpm.toLocaleString("de-DE", {
        style: "currency",
        currency: "EUR",
      }),
      color: "#EC4899",
      isAnimatable: false,
      icon: BarChart3,
    },
    {
      label: "Conversions",
      rawValue: totalConversions,
      displayValue: totalConversions.toLocaleString("de-DE"),
      color: "#10B981",
      isAnimatable: true,
      icon: Repeat,
    },
    {
      label: "ROAS",
      rawValue: 0,
      displayValue: avgRoas.toFixed(2) + "x",
      color: "var(--portal-primary)",
      isAnimatable: false,
      icon: TrendingUp,
    },
  ];

  // Sort by CTR for top performers
  const topPerformers = [...performances]
    .sort((a, b) => b.ctr - a.ctr)
    .slice(0, 5);
  const maxCtr = topPerformers.length > 0 ? topPerformers[0].ctr : 1;

  return (
    <div className="space-y-8">
      {/* Header with gradient */}
      <div
        className="relative overflow-hidden rounded-2xl p-6 lg:p-8"
        style={{
          background: `linear-gradient(135deg, var(--portal-accent), color-mix(in srgb, var(--portal-accent) 65%, var(--portal-primary)))`,
        }}
      >
        <div className="absolute top-0 right-0 w-48 h-48 rounded-full opacity-10" style={{ background: "radial-gradient(circle, white, transparent 70%)", transform: "translate(30%, -30%)" }} />
        <div className="relative flex items-start gap-4">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/15 backdrop-blur-sm shrink-0">
            <BarChart3 className="h-5 w-5 text-white" />
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-white/50 mb-1">
              Analytics
            </p>
            <h1 className="text-2xl font-bold text-white tracking-tight">
              Auswertung
            </h1>
            <p className="mt-1 text-sm text-white/60">
              Performance-Daten Ihrer Kampagnen
            </p>
          </div>
        </div>
      </div>

      {/* Agency Notes */}
      <PortalNoteInline notes={notes} agencyName={branding?.name} />

      {/* KPI Grid */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {kpiCards.map((kpi) => (
          <KpiCard
            key={kpi.label}
            label={kpi.label}
            rawValue={kpi.rawValue}
            displayValue={kpi.displayValue}
            color={kpi.color}
            isAnimatable={kpi.isAnimatable}
            icon={kpi.icon}
          />
        ))}
      </div>

      {/* Top Performers */}
      <div className="rounded-2xl border border-slate-100 bg-white p-6">
        <div className="flex items-center gap-3 mb-6">
          <div
            className="flex h-9 w-9 items-center justify-center rounded-xl"
            style={{
              backgroundColor:
                "color-mix(in srgb, var(--portal-primary) 10%, transparent)",
            }}
          >
            <Trophy
              className="h-[18px] w-[18px]"
              style={{ color: "var(--portal-primary)" }}
            />
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
              Top Performer
            </p>
            <p className="mt-0.5 text-sm text-slate-500">
              Beste Creatives nach CTR
            </p>
          </div>
        </div>

        <div className="space-y-3">
          {topPerformers.map((perf, i) => (
            <div
              key={perf.id}
              className="flex items-center gap-4 rounded-2xl border border-slate-100 p-3 transition-all duration-200 hover:bg-slate-50/50 hover:shadow-sm"
            >
              {/* Rank */}
              <div
                className="flex h-8 w-8 items-center justify-center rounded-lg text-xs font-bold text-white shrink-0"
                style={{
                  background: `linear-gradient(135deg, var(--portal-primary), var(--portal-accent))`,
                }}
              >
                {i + 1}
              </div>

              {/* Image */}
              {perf.creative?.imageUrl ? (
                <img
                  src={perf.creative.imageUrl}
                  alt={perf.creative.headline || "Creative"}
                  className="h-12 w-12 rounded-xl object-cover shrink-0"
                />
              ) : (
                <div className="h-12 w-12 rounded-xl bg-slate-50 shrink-0" />
              )}

              {/* Info */}
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-slate-900 truncate">
                  {perf.creative?.headline || "Creative"}
                </p>
                <p className="text-[11px] text-slate-400">
                  {perf.creative?.platform || ""}
                  {perf.dateRange
                    ? ` · ${perf.dateRange.replace("_", " - ")}`
                    : ""}
                </p>
              </div>

              {/* CTR Bar */}
              <div className="hidden sm:flex items-center gap-3 w-40 shrink-0">
                <div className="flex-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-1000"
                    style={{
                      width: `${(perf.ctr / maxCtr) * 100}%`,
                      backgroundColor: "var(--portal-primary)",
                    }}
                  />
                </div>
                <span className="text-xs font-semibold text-slate-700 w-14 text-right">
                  {perf.ctr.toFixed(2)}%
                </span>
              </div>

              {/* Stats */}
              <div className="flex gap-6 text-right shrink-0">
                <div className="hidden lg:block">
                  <p className="text-[10px] text-slate-400">Klicks</p>
                  <p className="text-sm font-semibold text-slate-900">
                    {perf.clicks.toLocaleString("de-DE")}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-400">Ausgaben</p>
                  <p className="text-sm font-semibold text-slate-900">
                    {perf.spend.toLocaleString("de-DE", {
                      style: "currency",
                      currency: "EUR",
                    })}
                  </p>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
