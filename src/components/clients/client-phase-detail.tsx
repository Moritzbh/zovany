"use client";

import {
  ArrowRight,
  RefreshCw,
  Sparkles,
  Target,
  Image,
  CalendarDays,
  BarChart3,
  Settings,
  ShoppingBag,
  Gauge,
  CheckCircle2,
  Clock,
  Loader2,
  History,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";

interface Phase {
  key: string;
  label: string;
  color: string;
  status: "completed" | "active" | "pending";
}

interface ClientPhaseDetailProps {
  activePhase: string;
  phaseConfig: Phase;
  children: React.ReactNode;
  nextPhase?: { label: string; key: string };
  onNavigate: (key: string) => void;
  showCycleLoop?: boolean;
}

const PHASE_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  analyse: Sparkles,
  strategie: Target,
  produktkatalog: ShoppingBag,
  creatives: Image,
  deploy: CalendarDays,
  kampagnen: Gauge,
  auswertung: BarChart3,
  einstellungen: Settings,
  historie: History,
};

const STATUS_BADGES: Record<
  string,
  { label: string; className: string; icon: React.ComponentType<{ className?: string }> }
> = {
  completed: {
    label: "Abgeschlossen",
    className: "bg-green-50 text-green-700 border-green-200",
    icon: CheckCircle2,
  },
  active: {
    label: "Aktiv",
    className: "bg-orange-50 text-orange-700 border-orange-200",
    icon: Loader2,
  },
  pending: {
    label: "Ausstehend",
    className: "bg-slate-50 text-slate-500 border-slate-200",
    icon: Clock,
  },
};

export function ClientPhaseDetail({
  activePhase,
  phaseConfig,
  children,
  nextPhase,
  onNavigate,
  showCycleLoop,
}: ClientPhaseDetailProps) {
  const Icon = PHASE_ICONS[activePhase] ?? Sparkles;
  const statusConfig = STATUS_BADGES[phaseConfig.status] ?? STATUS_BADGES.pending;
  const StatusIcon = statusConfig.icon;

  return (
    <div className="flex flex-col gap-0">
      {/* Header bar */}
      <div className="flex items-center justify-between rounded-t-2xl border border-slate-100 bg-white px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100">
            <Icon className="h-4.5 w-4.5 text-slate-600" />
          </div>
          <h2 className="text-[16px] font-semibold text-slate-900">
            {phaseConfig.label}
          </h2>
        </div>

        {activePhase !== "historie" && (
        <Badge
          variant="outline"
          className={`gap-1.5 text-[11px] font-medium ${statusConfig.className}`}
        >
          <StatusIcon
            className={`h-3 w-3 ${
              phaseConfig.status === "active" ? "animate-spin" : ""
            }`}
          />
          {statusConfig.label}
        </Badge>
        )}
      </div>

      {/* Content area — children render here unchanged */}
      <div className="border-x border-slate-100 bg-white px-5 py-6">
        <div className="animate-app-fade-in">{children}</div>
      </div>

      {/* Footer */}
      <div className="rounded-b-2xl border border-slate-100 bg-slate-50/60 px-5 py-4">
        {showCycleLoop ? (
          <button
            onClick={() => onNavigate("creatives")}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 px-5 py-2.5 text-[13px] font-semibold text-white shadow-sm transition-all hover:from-indigo-600 hover:to-violet-600 hover:shadow-md active:scale-[0.98]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Zyklus neu starten — Neue Creatives
          </button>
        ) : nextPhase ? (
          <button
            onClick={() => onNavigate(nextPhase.key)}
            className="inline-flex items-center gap-2 rounded-xl bg-orange-500 px-5 py-2.5 text-[13px] font-semibold text-white shadow-sm transition-all hover:bg-orange-600 hover:shadow-md active:scale-[0.98]"
          >
            Nächster Schritt: {nextPhase.label}
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>
    </div>
  );
}
