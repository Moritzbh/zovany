"use client";

import { useState, useEffect, useRef } from "react";
import { Badge } from "@/components/ui/badge";
import {
  Globe,
  Loader2,
  CheckCircle2,
  Palette,
  ArrowRight,
} from "lucide-react";
import type { ClientData } from "./types";

interface ClientOverviewTabProps {
  client: ClientData;
  onTabChange?: (tab: string) => void;
}

/* ── Count-up hook ── */
function useCountUp(target: number, duration = 1000): number {
  const [value, setValue] = useState(0);
  const startRef = useRef<number | null>(null);
  const rafRef = useRef<number>(0);

  useEffect(() => {
    if (target === 0) { setValue(0); return; } // eslint-disable-line react-hooks/set-state-in-effect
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

/* ── Status badge ── */
function getStatusBadge(status: string) {
  const configs: Record<string, { label: string; border: string; bg: string; text: string; dot: string }> = {
    ANALYZING: { label: "Wird analysiert", border: "border-indigo-200", bg: "bg-indigo-50", text: "text-indigo-700", dot: "bg-indigo-500" },
    READY: { label: "Analyse abgeschlossen", border: "border-emerald-200", bg: "bg-emerald-50", text: "text-emerald-700", dot: "bg-emerald-500" },
    STRATEGY_PENDING: { label: "Strategie ausstehend", border: "border-amber-200", bg: "bg-amber-50", text: "text-amber-700", dot: "bg-amber-500" },
    COMPLETE: { label: "Abgeschlossen", border: "border-emerald-200", bg: "bg-emerald-50", text: "text-emerald-700", dot: "bg-emerald-500" },
  };
  const c = configs[status] || { label: "Neu", border: "border-slate-200", bg: "bg-slate-50", text: "text-slate-600", dot: "bg-slate-400" };

  return (
    <Badge variant="outline" className={`gap-1.5 ${c.border} ${c.bg} ${c.text}`}>
      {status === "ANALYZING" ? (
        <Loader2 className="h-3 w-3 animate-spin" />
      ) : (
        <div className={`h-1.5 w-1.5 rounded-full ${c.dot}`} />
      )}
      {c.label}
    </Badge>
  );
}

/* ── Workflow steps ── */
const WORKFLOW_STEPS = [
  { key: "analyse", label: "Analyse", tab: "analyse" },
  { key: "strategie", label: "Strategie", tab: "strategie" },
  { key: "creatives", label: "Creatives", tab: "creatives" },
  { key: "kampagne", label: "Kampagne", tab: "kalender" },
  { key: "auswertung", label: "Auswertung", tab: "auswertung" },
];

function getStepStatus(key: string, client: ClientData): "completed" | "active" | "pending" {
  const hasStyleguide = client.styleguide?.status === "COMPLETED";
  const isAnalyzing = client.workflowStatus === "ANALYZING";
  const hasStrategy = client.strategies?.some((s) => s.status === "COMPLETED");
  const hasCampaigns = (client.campaigns?.length ?? 0) > 0;

  switch (key) {
    case "analyse": return hasStyleguide ? "completed" : isAnalyzing ? "active" : "pending";
    case "strategie": return hasStrategy ? "completed" : hasStyleguide ? "active" : "pending";
    case "creatives": return hasCampaigns ? "completed" : hasStrategy ? "active" : "pending";
    case "kampagne": return hasCampaigns ? "completed" : "pending";
    case "auswertung": return hasCampaigns ? "active" : "pending";
    default: return "pending";
  }
}

export function ClientOverviewTab({ client, onTabChange }: ClientOverviewTabProps) {
  const strategiesCount = client.strategies?.length ?? 0;
  const campaignsCount = client.campaigns?.length ?? 0;
  const completedStrategies = client.strategies?.filter((s) => s.status === "COMPLETED").length ?? 0;

  const animStrategies = useCountUp(strategiesCount);
  const animCampaigns = useCountUp(campaignsCount);
  const animPerf = useCountUp(completedStrategies > 0 ? Math.min(completedStrategies * 25, 100) : 0);

  return (
    <div className="animate-app-fade-in space-y-8">
      {/* Status */}
      <div className="card-premium rounded-2xl p-5">
        <p className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
          Status
        </p>
        {getStatusBadge(client.workflowStatus)}
      </div>

      {/* Workflow Progress */}
      <div>
        <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
          Workflow
        </p>
        <div className="card-premium rounded-2xl p-6">
          <div className="flex items-center">
            {WORKFLOW_STEPS.map((step, i) => {
              const status = getStepStatus(step.key, client);
              const isLast = i === WORKFLOW_STEPS.length - 1;

              return (
                <div key={step.key} className="flex flex-1 items-center">
                  <button
                    onClick={() => onTabChange?.(step.tab)}
                    className="group flex flex-col items-center gap-2"
                  >
                    <div
                      className={`flex h-8 w-8 items-center justify-center rounded-lg transition-all duration-200 ${
                        status === "completed"
                          ? "bg-emerald-50 border border-emerald-200"
                          : status === "active"
                            ? "bg-orange-50 border border-orange-200"
                            : "bg-slate-50 border border-slate-100"
                      } group-hover:scale-105`}
                    >
                      {status === "completed" ? (
                        <svg className="h-3 w-3 text-emerald-500" viewBox="0 0 12 12" fill="none">
                          <path d="M2 6l3 3 5-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      ) : status === "active" && client.workflowStatus === "ANALYZING" && step.key === "analyse" ? (
                        <Loader2 className="h-3 w-3 animate-spin text-orange-500" />
                      ) : (
                        <div className={`h-1.5 w-1.5 rounded-full ${
                          status === "active" ? "bg-orange-400" : "bg-slate-300"
                        }`} />
                      )}
                    </div>
                    <span className={`text-[10px] font-medium ${
                      status === "completed" ? "text-emerald-600"
                        : status === "active" ? "text-slate-900"
                        : "text-slate-400"
                    }`}>
                      {step.label}
                    </span>
                  </button>

                  {!isLast && (
                    <div className="mx-3 h-px flex-1">
                      <div className={`h-full ${
                        status === "completed" ? "bg-emerald-200" : "bg-slate-100"
                      }`} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Cycle loop indicator */}
          {getStepStatus("auswertung", client) === "active" && (
            <div className="mt-4 flex items-center gap-3 rounded-xl bg-gradient-to-r from-indigo-50/60 to-violet-50/40 border border-indigo-100/60 px-4 py-3">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-indigo-100">
                <svg className="h-3.5 w-3.5 text-indigo-600" viewBox="0 0 16 16" fill="none">
                  <path d="M13.5 8A5.5 5.5 0 1 1 8 2.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                  <path d="M8 1l2 1.5L8 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[12px] font-medium text-slate-700">
                  Optimierungs-Zyklus aktiv
                </p>
                <p className="text-[11px] text-slate-400">
                  Auswertung → Learnings → Neue Creatives — dein Brain lernt kontinuierlich
                </p>
              </div>
              <button
                onClick={() => onTabChange?.("auswertung")}
                className="shrink-0 flex items-center gap-1.5 rounded-lg bg-white border border-slate-200 px-3 py-1.5 text-[11px] font-medium text-slate-600 hover:border-indigo-200 hover:text-indigo-600 transition-colors shadow-sm"
              >
                Zur Auswertung
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Stats Grid */}
      <div>
        <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
          Kennzahlen
        </p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { label: "Strategien", value: animStrategies, color: "bg-indigo-500" },
            { label: "Creatives", value: animCampaigns, color: "bg-violet-500" },
            { label: "Kampagnen", value: animCampaigns, color: "bg-orange-500" },
            { label: "Performance", value: completedStrategies > 0 ? `${animPerf}%` : "—", color: "bg-emerald-500" },
          ].map((stat, i) => (
            <div
              key={stat.label}
              className={`card-premium rounded-2xl p-5 animate-app-fade-in-up app-stagger-${i + 1}`}
            >
              <div className={`h-1.5 w-6 rounded-full ${stat.color} opacity-60 mb-4`} />
              <p className="text-[24px] font-bold tabular-nums tracking-tight text-slate-900">
                {stat.value}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400">{stat.label}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Client Info */}
      <div>
        <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
          Kundeninformationen
        </p>
        <div className="card-premium rounded-2xl px-6 py-5">
          <div className="grid gap-4 sm:grid-cols-2">
            {client.website && (
              <div className="flex items-center gap-2">
                <Globe className="h-3.5 w-3.5 text-slate-400" />
                <a
                  href={client.website}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[13px] text-indigo-600 hover:text-indigo-700 hover:underline"
                >
                  {client.website.replace(/^https?:\/\//, "")}
                </a>
              </div>
            )}
            {client.industry && (
              <div className="flex items-center gap-2">
                <Palette className="h-3.5 w-3.5 text-slate-400" />
                <span className="text-[13px] text-slate-600">{client.industry}</span>
              </div>
            )}
            {client.styleguide?.status === "COMPLETED" && (
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                <span className="text-[13px] text-slate-600">Style Guide erstellt</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Quick Actions */}
      <div>
        <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
          Schnellaktionen
        </p>
        <div className="grid gap-3 sm:grid-cols-3">
          {[
            { label: "Analyse", desc: "Brand Style Guide", tab: "analyse", color: "bg-indigo-500" },
            { label: "Strategie", desc: "Kampagnenstrategie", tab: "strategie", color: "bg-violet-500" },
            { label: "Creatives", desc: "Ad Creatives", tab: "creatives", color: "bg-orange-500" },
          ].map((action) => (
            <button
              key={action.tab}
              onClick={() => onTabChange?.(action.tab)}
              className="group card-premium rounded-2xl p-4 text-left"
            >
              <div className="flex items-center justify-between">
                <div>
                  <div className={`h-1.5 w-5 rounded-full ${action.color} opacity-50 mb-3`} />
                  <p className="text-[13px] font-semibold text-slate-900">{action.label}</p>
                  <p className="text-[11px] text-slate-400">{action.desc}</p>
                </div>
                <ArrowRight className="h-3.5 w-3.5 text-slate-300 transition-all duration-200 group-hover:text-orange-500 group-hover:translate-x-0.5" />
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
