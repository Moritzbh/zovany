"use client";

import { usePortal } from "@/components/portal/portal-provider";
import { PortalNoteInline } from "@/components/portal/portal-note-inline";
import { usePortalBg } from "@/components/portal/portal-bg-context";
import { useState, useEffect } from "react";
import { Badge } from "@/components/ui/badge";
import {
  Loader2,
  Maximize2,
  Minimize2,
  ArrowDown,
  Compass,
  Wallet,
  Users,
  RefreshCcw,
  Sparkles,
  Target,
  Share2,
} from "lucide-react";

interface Strategy {
  id: string;
  title: string;
  description: string;
  targetAudience: string;
  budget: number;
  exactBudget?: number;
  frequencyDays: number;
  aiRecommendation: string;
  goal?: string;
  kpis?: string;
  budgetAllocation?: string;
  channelStrategy?: string;
  status: string;
}

function parseJson(val: unknown): unknown {
  if (typeof val !== "string") return val;
  try {
    return JSON.parse(val);
  } catch {
    return null;
  }
}

export default function PortalStrategiePage() {
  const { client, token, branding, loading } = usePortal();
  const { setColors, resetToAgency } = usePortalBg();
  const [hasHtml, setHasHtml] = useState<boolean | null>(null);
  const [iframeLoading, setIframeLoading] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [notes, setNotes] = useState<Array<{ id: string; content: string; createdAt: string }>>([]);

  // Set background to client brand colors
  useEffect(() => {
    if (client?.styleguide) {
      const sg = client.styleguide as Record<string, unknown>;
      const brandColors = (sg.colors as string[]) || [];
      if (brandColors.length >= 2) {
        setColors(brandColors.slice(0, 4));
      }
    }
    return () => resetToAgency();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client]);

  useEffect(() => {
    if (!token) return;
    fetch(`/api/portal/${token}/notes?context=strategie`)
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => setNotes(Array.isArray(data) ? data : []))
      .catch(() => setNotes([]));
  }, [token]);

  const [strategyStatus, setStrategyStatus] = useState<string | null>(null);

  // Track strategy status from client data
  useEffect(() => {
    if (client?.strategies) {
      const strategies = client.strategies as unknown as Strategy[];
      const latest = strategies[0];
      if (latest) {
        setStrategyStatus(latest.status);
      }
    }
  }, [client]);

  // Check if Manus HTML is available — poll while still generating
  useEffect(() => {
    if (!token) return;

    const checkHtml = () => {
      fetch(`/api/portal/${token}/strategy-html`, { method: "HEAD" })
        .then((res) => {
          if (res.status === 200) {
            setHasHtml(true);
          } else if (res.status === 202) {
            setHasHtml(false);
            setStrategyStatus("GENERATING");
          } else {
            setHasHtml(false);
          }
        })
        .catch(() => setHasHtml(false));
    };

    checkHtml();

    const isGenerating = strategyStatus === "GENERATING" || strategyStatus === "PENDING";
    if (isGenerating || hasHtml === false) {
      const interval = setInterval(() => {
        checkHtml();
        if (isGenerating) {
          fetch(`/api/portal/${token}/client`)
            .then((res) => res.ok ? res.json() : null)
            .then((data) => {
              if (data?.client?.strategies?.[0]?.status) {
                setStrategyStatus(data.client.strategies[0].status);
              }
            })
            .catch(() => {});
        }
      }, 10_000);
      return () => clearInterval(interval);
    }
  }, [token, strategyStatus, hasHtml]);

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

  // Manus HTML iframe with browser chrome
  if (hasHtml === true) {
    return (
      <div className="space-y-6">
        <div
          className="relative overflow-hidden rounded-2xl p-6 lg:p-8"
          style={{
            background: `linear-gradient(135deg, var(--portal-secondary), color-mix(in srgb, var(--portal-secondary) 75%, var(--portal-primary)))`,
          }}
        >
          <div className="absolute top-0 right-0 w-48 h-48 rounded-full opacity-10" style={{ background: "radial-gradient(circle, white, transparent 70%)", transform: "translate(30%, -30%)" }} />
          <div className="relative flex items-start justify-between">
            <div className="flex items-start gap-4">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/15 backdrop-blur-sm shrink-0">
                <Compass className="h-5 w-5 text-white" />
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-white/50 mb-1">
                  Strategie
                </p>
                <h1 className="text-2xl font-bold text-white tracking-tight">
                  Ihre Social-Media-Strategie
                </h1>
                <p className="mt-1 text-sm text-white/60">
                  Detaillierte Strategie, visuell aufbereitet
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <a
                href={`/api/portal/${token}/pdf?type=strategie`}
                className="flex items-center gap-2 rounded-xl bg-white/15 backdrop-blur-sm px-4 py-2 text-xs font-medium text-white transition-all hover:bg-white/25"
              >
                <ArrowDown className="h-3.5 w-3.5" />
                PDF
              </a>
              <button
                onClick={() => setFullscreen(!fullscreen)}
                className="flex items-center gap-2 rounded-xl bg-white/15 backdrop-blur-sm px-4 py-2 text-xs font-medium text-white transition-all hover:bg-white/25"
              >
                {fullscreen ? (
                  <Minimize2 className="h-4 w-4" />
                ) : (
                  <Maximize2 className="h-4 w-4" />
                )}
                {fullscreen ? "Verkleinern" : "Vollbild"}
              </button>
            </div>
          </div>
        </div>

        {/* Agency Notes */}
        <PortalNoteInline notes={notes} agencyName={branding?.name} />

        {/* Document Viewer with browser chrome */}
        <div
          className={`relative overflow-hidden rounded-2xl border border-slate-200/60 bg-white transition-all duration-500 ${
            fullscreen ? "fixed inset-4 z-50" : ""
          }`}
        >
          {/* Browser chrome bar */}
          <div className="flex items-center gap-2 px-4 py-3 border-b border-slate-100 bg-slate-50/80">
            <div className="flex gap-1.5">
              <div className="h-2.5 w-2.5 rounded-full bg-slate-200" />
              <div className="h-2.5 w-2.5 rounded-full bg-slate-200" />
              <div className="h-2.5 w-2.5 rounded-full bg-slate-200" />
            </div>
            <div className="flex-1 mx-4">
              <div className="h-6 rounded-md bg-slate-100 flex items-center px-3">
                <span className="text-[10px] text-slate-400 truncate">
                  Social-Media-Strategie
                </span>
              </div>
            </div>
            {fullscreen && (
              <button
                onClick={() => setFullscreen(false)}
                className="flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100 transition-colors"
              >
                <Minimize2 className="h-3 w-3" />
                Schließen
              </button>
            )}
          </div>

          {iframeLoading && (
            <div className="absolute inset-0 top-[41px] flex items-center justify-center bg-white">
              <div className="flex flex-col items-center gap-3">
                <Loader2
                  className="h-8 w-8 animate-spin"
                  style={{ color: "var(--portal-primary)" }}
                />
                <p className="text-sm text-slate-400">
                  Strategie wird geladen...
                </p>
              </div>
            </div>
          )}
          <iframe
            src={`/api/portal/${token}/strategy-html`}
            className={`w-full border-0 ${fullscreen ? "h-[calc(100%-41px)]" : "h-[800px]"}`}
            onLoad={() => setIframeLoading(false)}
            title="Strategie"
          />
        </div>

        {fullscreen && (
          <div
            className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm"
            onClick={() => setFullscreen(false)}
          />
        )}
      </div>
    );
  }

  // If strategy is still generating, show loading state
  const isStillGenerating = strategyStatus === "GENERATING" || strategyStatus === "PENDING";
  if (isStillGenerating && !hasHtml) {
    return (
      <div className="space-y-6">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400 mb-1">
            Strategie
          </p>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Social-Media-Strategie
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Ihre Strategie wird gerade erstellt
          </p>
        </div>
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/30 py-20">
          <Loader2
            className="h-8 w-8 animate-spin mb-4"
            style={{ color: "var(--portal-primary)" }}
          />
          <Sparkles className="h-5 w-5 mb-3" style={{ color: "var(--portal-primary)", opacity: 0.5 }} />
          <p className="text-sm font-medium text-slate-900">
            Ihre Strategie wird gerade von unserer KI erstellt
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Das dauert in der Regel 5–15 Minuten. Diese Seite aktualisiert sich automatisch.
          </p>
        </div>
      </div>
    );
  }

  const strategies = client.strategies as unknown as Strategy[];

  if (strategies.length === 0) {
    return (
      <div className="space-y-6">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400 mb-1">
            Strategie
          </p>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Strategien
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Ihre Social-Media-Strategien
          </p>
        </div>
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/30 py-20">
          <div
            className="h-3 w-10 rounded-full mb-5"
            style={{
              backgroundColor:
                "color-mix(in srgb, var(--portal-primary) 20%, transparent)",
            }}
          />
          <p className="text-sm font-medium text-slate-900">
            Noch keine Strategien
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Strategien werden hier angezeigt, sobald sie erstellt wurden.
          </p>
        </div>
      </div>
    );
  }

  // Premium data-driven fallback
  return (
    <div className="space-y-8">
      <div
        className="relative overflow-hidden rounded-2xl p-6 lg:p-8"
        style={{
          background: `linear-gradient(135deg, var(--portal-secondary), color-mix(in srgb, var(--portal-secondary) 75%, var(--portal-primary)))`,
        }}
      >
        <div className="absolute top-0 right-0 w-48 h-48 rounded-full opacity-10" style={{ background: "radial-gradient(circle, white, transparent 70%)", transform: "translate(30%, -30%)" }} />
        <div className="relative flex items-start justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/15 backdrop-blur-sm shrink-0">
              <Compass className="h-5 w-5 text-white" />
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-white/50 mb-1">
                Strategie
              </p>
              <h1 className="text-2xl font-bold text-white tracking-tight">
                Ihre Social-Media-Strategien
              </h1>
              <p className="mt-1 text-sm text-white/60">
                Strategien und Empfehlungen für Ihren Erfolg
              </p>
            </div>
          </div>
          <a
            href={`/api/portal/${token}/pdf?type=strategie`}
            className="flex items-center gap-2 rounded-xl bg-white/15 backdrop-blur-sm px-4 py-2 text-xs font-medium text-white transition-all hover:bg-white/25 shrink-0"
          >
            <ArrowDown className="h-3.5 w-3.5" />
            PDF herunterladen
          </a>
        </div>
      </div>

      {/* Agency Notes */}
      <PortalNoteInline notes={notes} agencyName={branding?.name} />

      {strategies.map((strategy) => {
        const kpis = parseJson(strategy.kpis) as Array<
          Record<string, string>
        > | null;
        const channelStrategy = parseJson(strategy.channelStrategy) as Record<
          string,
          unknown
        > | null;

        return (
          <div
            key={strategy.id}
            className="rounded-2xl border border-slate-100 bg-white overflow-hidden"
          >
            {/* Strategy header with gradient */}
            <div
              className="px-8 py-6"
              style={{
                background: `linear-gradient(135deg, var(--portal-primary), color-mix(in srgb, var(--portal-primary) 70%, var(--portal-accent)))`,
              }}
            >
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="text-xl font-bold text-white tracking-tight">
                    {strategy.title}
                  </h2>
                  <p className="mt-1 text-sm text-white/60">
                    {strategy.description}
                  </p>
                </div>
                {strategy.goal && (
                  <Badge className="bg-white/20 text-white border-white/20 text-[10px] shrink-0">
                    {strategy.goal}
                  </Badge>
                )}
              </div>
            </div>

            <div className="p-8 space-y-8">
              {/* Key metrics */}
              <div className="grid gap-4 sm:grid-cols-3">
                {[
                  {
                    label: "Budget",
                    value: (
                      strategy.exactBudget || strategy.budget
                    ).toLocaleString("de-DE", {
                      style: "currency",
                      currency: "EUR",
                    }),
                    color: "var(--portal-primary)",
                    icon: Wallet,
                  },
                  {
                    label: "Zielgruppe",
                    value: strategy.targetAudience,
                    color: "var(--portal-accent)",
                    icon: Users,
                  },
                  {
                    label: "Frequenz",
                    value: `Alle ${strategy.frequencyDays} Tage`,
                    color: "var(--portal-secondary)",
                    icon: RefreshCcw,
                  },
                ].map((metric) => {
                  const MetricIcon = metric.icon;
                  return (
                    <div
                      key={metric.label}
                      className="rounded-xl bg-slate-50/80 p-4"
                    >
                      <div className="flex items-center gap-2.5 mb-3">
                        <div
                          className="flex h-7 w-7 items-center justify-center rounded-lg"
                          style={{ backgroundColor: `color-mix(in srgb, ${metric.color} 12%, transparent)` }}
                        >
                          <MetricIcon className="h-3.5 w-3.5" style={{ color: metric.color }} />
                        </div>
                        <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
                          {metric.label}
                        </p>
                      </div>
                      <p className="text-sm font-semibold text-slate-900 line-clamp-2">
                        {metric.value}
                      </p>
                    </div>
                  );
                })}
              </div>

              {/* AI Recommendation */}
              <div
                className="rounded-xl p-5 border"
                style={{
                  borderColor:
                    "color-mix(in srgb, var(--portal-accent) 20%, transparent)",
                  backgroundColor:
                    "color-mix(in srgb, var(--portal-accent) 4%, white)",
                }}
              >
                <div className="flex items-center gap-2.5 mb-3">
                  <div
                    className="flex h-7 w-7 items-center justify-center rounded-lg"
                    style={{ backgroundColor: "color-mix(in srgb, var(--portal-accent) 12%, transparent)" }}
                  >
                    <Sparkles className="h-3.5 w-3.5" style={{ color: "var(--portal-accent)" }} />
                  </div>
                  <p
                    className="text-xs font-semibold"
                    style={{ color: "var(--portal-accent)" }}
                  >
                    KI-Empfehlung
                  </p>
                </div>
                <p className="text-sm text-slate-700 leading-relaxed">
                  {strategy.aiRecommendation}
                </p>
              </div>

              {/* KPIs */}
              {kpis && Array.isArray(kpis) && kpis.length > 0 && (
                <div>
                  <div className="flex items-center gap-2.5 mb-3">
                    <div className="flex h-7 w-7 items-center justify-center rounded-lg" style={{ backgroundColor: "color-mix(in srgb, var(--portal-primary) 10%, transparent)" }}>
                      <Target className="h-3.5 w-3.5" style={{ color: "var(--portal-primary)" }} />
                    </div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
                      KPIs
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {kpis.map((kpi, i) => (
                      <span
                        key={i}
                        className="inline-flex items-center rounded-full px-3 py-1.5 text-xs font-medium"
                        style={{
                          backgroundColor:
                            "color-mix(in srgb, var(--portal-primary) 8%, transparent)",
                          color: "var(--portal-primary)",
                        }}
                      >
                        {typeof kpi === "string"
                          ? kpi
                          : kpi.name ||
                            kpi.metric ||
                            JSON.stringify(kpi)}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Channel Strategy */}
              {channelStrategy && (
                <div>
                  <div className="flex items-center gap-2.5 mb-3">
                    <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100">
                      <Share2 className="h-3.5 w-3.5 text-slate-500" />
                    </div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
                      Kanalstrategie
                    </p>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {Object.entries(channelStrategy).map(
                      ([channel, details]) => (
                        <div
                          key={channel}
                          className="rounded-xl border border-slate-100 p-4 transition-colors hover:bg-slate-50/50"
                        >
                          <p className="text-sm font-semibold text-slate-900">
                            {channel}
                          </p>
                          <p className="mt-1 text-xs text-slate-500 line-clamp-3">
                            {typeof details === "string"
                              ? details
                              : JSON.stringify(details)}
                          </p>
                        </div>
                      )
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })}

      {hasHtml === null && (
        <div className="text-center py-4">
          <Loader2 className="h-5 w-5 animate-spin mx-auto text-slate-300" />
        </div>
      )}
    </div>
  );
}
