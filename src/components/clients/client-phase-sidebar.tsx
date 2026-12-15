"use client";

import { useState, useEffect, useCallback } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Settings,
  Sparkles,
  Target,
  Image,
  CalendarDays,
  BarChart3,
  ShoppingBag,
  ShieldCheck,
  Gauge,
  Zap,
  Activity,
  History,
} from "lucide-react";
import { ClientCycleRing } from "@/components/clients/client-cycle-ring";
import type { ClientData } from "@/components/clients/types";

interface Phase {
  key: string;
  label: string;
  color: string;
  status: "completed" | "active" | "pending";
}

interface ClientPhaseSidebarProps {
  client: ClientData;
  phases: Phase[];
  activePhase: string;
  onPhaseClick: (key: string) => void;
}

const PHASE_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  analyse: Sparkles,
  strategie: Target,
  produktkatalog: ShoppingBag,
  creatives: Image,
  deploy: CalendarDays,
  kampagnen: Gauge,
  auswertung: BarChart3,
};

interface QuickBrainStats {
  pendingApprovals: number;
  spendToday: number;
  brainActionsToday: number;
  activeAds: number;
}

interface LastEventInfo {
  title: string;
  description: string;
  severity: "info" | "success" | "warning" | "error";
  time: string;
}

export function ClientPhaseSidebar({
  client,
  phases,
  activePhase,
  onPhaseClick,
}: ClientPhaseSidebarProps) {
  const [statsOpen, setStatsOpen] = useState(true);
  const [brainStats, setBrainStats] = useState<QuickBrainStats | null>(null);
  const [lastEvent, setLastEvent] = useState<LastEventInfo | null>(null);

  const strategieCount = client.strategies?.length ?? 0;
  const creativesCount = client._count?.creativeBatches ?? 0;
  const campaignsCount = client.campaigns?.length ?? 0;

  // Fetch live brain stats + last event
  const fetchBrainStats = useCallback(async () => {
    try {
      const [brainRes, eventsRes] = await Promise.all([
        fetch(`/api/brain/dashboard?clientId=${client.id}`),
        fetch(`/api/clients/${client.id}/events?limit=1`).catch(() => null),
      ]);

      if (brainRes.ok) {
        const data = await brainRes.json();
        setBrainStats({
          pendingApprovals: data.pendingActions?.length ?? 0,
          spendToday: data.queue?.todayBudget ?? 0,
          brainActionsToday: data.queue?.todayActions ?? 0,
          activeAds: data.lastCycle?.activeAds ?? 0,
        });
      }

      if (eventsRes?.ok) {
        const eventsJson = await eventsRes.json();
        const eventsList = Array.isArray(eventsJson) ? eventsJson : (eventsJson.events ?? []);
        if (eventsList.length > 0) {
          const e = eventsList[0];
          const diff = Date.now() - new Date(e.timestamp).getTime();
          const mins = Math.floor(diff / 60_000);
          let time = "Gerade eben";
          if (mins >= 1 && mins < 60) time = `vor ${mins} Min.`;
          else if (mins >= 60) {
            const hours = Math.floor(mins / 60);
            time = hours < 24 ? `vor ${hours} Std.` : `vor ${Math.floor(hours / 24)} Tagen`;
          }
          setLastEvent({
            title: e.title,
            description: e.description,
            severity: e.severity,
            time,
          });
        }
      }
    } catch {
      // Non-critical
    }
  }, [client.id]);

  // Always fetch events for sidebar context; brain stats only when campaigns exist
  useEffect(() => {
    fetchBrainStats();
    const interval = setInterval(fetchBrainStats, 60000);
    return () => clearInterval(interval);
  }, [fetchBrainStats]);

  return (
    <div className="flex flex-col gap-5">
      {/* Cycle Ring */}
      <div className="rounded-2xl border border-slate-100 bg-white p-4">
        <ClientCycleRing
          phases={phases}
          activePhase={activePhase}
          onPhaseClick={onPhaseClick}
        />
      </div>

      {/* Phase List */}
      <div className="rounded-2xl border border-slate-100 bg-white">
        <nav className="flex flex-col">
          {phases.map((phase) => {
            const Icon = PHASE_ICONS[phase.key];
            const isActive = phase.key === activePhase;

            return (
              <button
                key={phase.key}
                onClick={() => onPhaseClick(phase.key)}
                data-tour={`client-tab-${phase.key}`}
                className={`flex items-center gap-3 px-4 py-3 text-left transition-colors first:rounded-t-2xl ${
                  isActive
                    ? "bg-orange-50/80 text-slate-900"
                    : "text-slate-600 hover:bg-slate-50"
                }`}
              >
                {/* Status indicator */}
                <span className="flex h-5 w-5 shrink-0 items-center justify-center">
                  {phase.status === "completed" ? (
                    <CheckCircle2 className="h-4 w-4 text-green-500" />
                  ) : phase.status === "active" || isActive ? (
                    <span className="h-2.5 w-2.5 rounded-full bg-orange-500" />
                  ) : (
                    <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
                  )}
                </span>

                {/* Icon */}
                {Icon && (
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isActive ? "text-orange-600" : "text-slate-400"
                    }`}
                  />
                )}

                {/* Label */}
                <span
                  className={`text-[13px] font-medium ${
                    isActive ? "text-slate-900" : ""
                  }`}
                >
                  {phase.label}
                </span>
              </button>
            );
          })}

          {/* Historie + Settings separator */}
          <div className="border-t border-slate-100">
            <button
              onClick={() => onPhaseClick("historie")}
              className={`flex w-full items-center gap-3 px-4 py-3 text-left transition-colors ${
                activePhase === "historie"
                  ? "bg-orange-50/80 text-slate-900"
                  : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              <span className="flex h-5 w-5 shrink-0 items-center justify-center">
                <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
              </span>
              <History
                className={`h-4 w-4 shrink-0 ${
                  activePhase === "historie" ? "text-orange-600" : "text-slate-400"
                }`}
              />
              <span className="text-[13px] font-medium">Historie</span>
            </button>
            <button
              onClick={() => onPhaseClick("einstellungen")}
              className={`flex w-full items-center gap-3 px-4 py-3 text-left transition-colors rounded-b-2xl ${
                activePhase === "einstellungen"
                  ? "bg-orange-50/80 text-slate-900"
                  : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              <span className="flex h-5 w-5 shrink-0 items-center justify-center">
                <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
              </span>
              <Settings
                className={`h-4 w-4 shrink-0 ${
                  activePhase === "einstellungen"
                    ? "text-orange-600"
                    : "text-slate-400"
                }`}
              />
              <span className="text-[13px] font-medium">Einstellungen</span>
            </button>
          </div>
        </nav>
      </div>

      {/* Quick Stats */}
      <div className="rounded-2xl border border-slate-100 bg-white">
        <button
          onClick={() => setStatsOpen((v) => !v)}
          className="flex w-full items-center justify-between px-4 py-3 text-[13px] font-semibold text-slate-700"
        >
          Quick Stats
          {statsOpen ? (
            <ChevronUp className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          )}
        </button>

        {statsOpen && (
          <div className="border-t border-slate-100 px-4 py-3 space-y-2.5">
            <div className="flex items-center justify-between text-[13px]">
              <span className="text-slate-500">Strategien</span>
              <span className="font-semibold text-slate-800">
                {strategieCount}
              </span>
            </div>
            <div className="flex items-center justify-between text-[13px]">
              <span className="text-slate-500">Creative-Batches</span>
              <span className="font-semibold text-slate-800">
                {creativesCount}
              </span>
            </div>
            <div className="flex items-center justify-between text-[13px]">
              <span className="text-slate-500">Kampagnen</span>
              <span className="font-semibold text-slate-800">
                {campaignsCount}
              </span>
            </div>

            {/* Live Brain Stats — only when campaigns exist */}
            {brainStats && (
              <>
                <div className="border-t border-slate-100 pt-2.5" />
                {brainStats.activeAds > 0 && (
                  <div className="flex items-center justify-between text-[13px]">
                    <span className="flex items-center gap-1.5 text-slate-500">
                      <Activity className="h-3 w-3" />
                      Aktive Ads
                    </span>
                    <span className="font-semibold text-slate-800">
                      {brainStats.activeAds}
                    </span>
                  </div>
                )}
                {brainStats.pendingApprovals > 0 && (
                  <button
                    onClick={() => onPhaseClick("kampagnen")}
                    className="flex w-full items-center justify-between text-[13px] group"
                  >
                    <span className="flex items-center gap-1.5 text-amber-600 group-hover:text-amber-700">
                      <ShieldCheck className="h-3 w-3" />
                      Freigaben
                    </span>
                    <span className="flex items-center gap-1 font-semibold text-amber-600">
                      {brainStats.pendingApprovals}
                      <span className="h-1.5 w-1.5 rounded-full bg-amber-500 animate-pulse" />
                    </span>
                  </button>
                )}
                {brainStats.brainActionsToday > 0 && (
                  <div className="flex items-center justify-between text-[13px]">
                    <span className="flex items-center gap-1.5 text-slate-500">
                      <Zap className="h-3 w-3" />
                      Brain heute
                    </span>
                    <span className="font-semibold text-slate-800">
                      {brainStats.brainActionsToday}
                    </span>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Last Event Preview — quick context */}
      {lastEvent && (
        <div className="rounded-2xl border border-slate-100 bg-white p-4">
          <p className="text-[10px] font-semibold uppercase tracking-[0.15em] text-slate-400 mb-2">
            Letztes Ereignis
          </p>
          <div className="flex items-start gap-2">
            <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${
              lastEvent.severity === "error" ? "bg-red-500"
                : lastEvent.severity === "warning" ? "bg-amber-500"
                : lastEvent.severity === "success" ? "bg-emerald-500"
                : "bg-slate-400"
            }`} />
            <div className="min-w-0">
              <p className="text-[12px] font-medium text-slate-700 truncate">
                {lastEvent.title}
              </p>
              <p className="text-[11px] text-slate-400 truncate">
                {lastEvent.description}
              </p>
              <p className="mt-1 text-[10px] text-slate-400">
                {lastEvent.time}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
