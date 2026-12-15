"use client";

import { useState } from "react";
import {
  Sheet,
  SheetTrigger,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import {
  HelpCircle,
  Globe,
  Search,
  Target,
  Palette,
  Zap,
  Image,
  Rocket,
  BarChart3,
  Brain,
  RefreshCw,
  CheckCircle2,
  Clock,
  TrendingUp,
  ChevronDown,
  Layers,
  Activity,
  type LucideIcon,
} from "lucide-react";
import {
  workflowSteps,
  workflowPhases,
  type WorkflowStep,
  type WorkflowPhase,
} from "@/config/workflow-steps";
import { ALTE_OBERFLAECHE } from "@/config/features";

// ── Icon Lookup (String → Component) ────────────────────────
const iconMap: Record<string, LucideIcon> = {
  Globe,
  Search,
  Target,
  Palette,
  Image,
  Rocket,
  BarChart3,
  Brain,
  RefreshCw,
  TrendingUp,
};

// ── Phase Icons ─────────────────────────────────────────────
const phaseIconMap: Record<WorkflowPhase, LucideIcon> = {
  understand: Search,
  create: Layers,
  optimize: Activity,
};

// ── Timing Badge Colors ─────────────────────────────────────
const timingColors = {
  once: { bg: "bg-blue-50", text: "text-blue-600", dot: "bg-blue-400" },
  regular: { bg: "bg-emerald-50", text: "text-emerald-600", dot: "bg-emerald-400" },
  continuous: { bg: "bg-purple-50", text: "text-purple-600", dot: "bg-purple-400" },
} as const;

// ── Step Card Component ─────────────────────────────────────
function StepCard({
  step,
  isLast,
}: {
  step: WorkflowStep;
  isLast: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const Icon = iconMap[step.iconName] || Globe;
  const timing = timingColors[step.timingType];

  return (
    <div className="relative flex gap-3">
      {/* Timeline line + dot */}
      <div className="flex flex-col items-center">
        <div
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2"
          style={{
            borderColor: step.color,
            backgroundColor: `${step.color}14`,
          }}
        >
          <Icon className="h-3.5 w-3.5" style={{ color: step.color }} />
        </div>
        {!isLast && (
          <div className="w-px flex-1 bg-gradient-to-b from-slate-200 to-slate-100" />
        )}
      </div>

      {/* Content */}
      <div className="flex-1 pb-5">
        <button
          onClick={() => setExpanded(!expanded)}
          className="w-full text-left rounded-xl border border-slate-100 bg-white p-3.5 transition-all hover:border-slate-200 hover:shadow-sm"
        >
          {/* Header row */}
          <div className="flex items-start justify-between gap-2">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-0.5">
                <span
                  className="text-[10px] font-bold leading-none"
                  style={{ color: step.color }}
                >
                  {step.number}
                </span>
                <h3 className="text-[13px] font-semibold text-slate-900 leading-tight">
                  {step.title}
                </h3>
              </div>
              <p className="text-[11.5px] text-slate-500 leading-relaxed">
                {step.description}
              </p>
            </div>
            <ChevronDown
              className={`h-3.5 w-3.5 shrink-0 mt-1 text-slate-300 transition-transform duration-200 ${
                expanded ? "rotate-180" : ""
              }`}
            />
          </div>

          {/* Expandable details */}
          <div
            className={`overflow-hidden transition-all duration-200 ${
              expanded ? "max-h-96 opacity-100 mt-3" : "max-h-0 opacity-0"
            }`}
          >
            <div className="space-y-1.5 border-t border-slate-50 pt-3">
              {step.details.map((detail, j) => (
                <div key={j} className="flex items-start gap-2">
                  <CheckCircle2
                    className="h-3 w-3 shrink-0 mt-0.5"
                    style={{ color: `${step.color}99` }}
                  />
                  <span className="text-[11px] text-slate-600 leading-relaxed">
                    {detail}
                  </span>
                </div>
              ))}
            </div>

            {/* Timing badge */}
            <div className="mt-3">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-medium ${timing.bg} ${timing.text}`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${timing.dot}`} />
                {step.timing}
              </span>
            </div>
          </div>
        </button>
      </div>
    </div>
  );
}

// ── Main Component ──────────────────────────────────────────
export function WorkflowHelp() {
  const [open, setOpen] = useState(false);

  // Erklärt den Creative-Zyklus der alten Agentur-Oberfläche; in der Brand-Oberfläche übernimmt das die Tour im Hilfe-Menü
  if (!ALTE_OBERFLAECHE) return null;

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger>
        <button
          className="flex items-center justify-center h-8 w-8 rounded-lg text-slate-400 transition-colors hover:text-slate-600 hover:bg-slate-100"
          title="Wie funktioniert Zovany?"
        >
          <HelpCircle className="h-[18px] w-[18px]" />
        </button>
      </SheetTrigger>
      <SheetContent
        side="right"
        className="!max-w-[520px] !w-[520px] overflow-y-auto p-0"
      >
        {/* ── Header ── */}
        <div className="sticky top-0 z-10 bg-white/95 backdrop-blur-sm border-b border-slate-100">
          <SheetHeader className="p-5 pb-0">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 shadow-sm">
                <Zap className="h-4.5 w-4.5 text-white" />
              </div>
              <div>
                <SheetTitle className="text-[17px]">
                  So funktioniert Zovany
                </SheetTitle>
                <SheetDescription className="text-[12px]">
                  Der KI-gestützte Creative-Zyklus im Detail
                </SheetDescription>
              </div>
            </div>
          </SheetHeader>

          {/* ── Stats Bar ── */}
          <div className="px-5 py-3.5 flex items-center gap-3">
            <div className="flex items-center gap-1.5 rounded-full bg-green-50 px-2.5 py-1">
              <span className="relative flex h-1.5 w-1.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-green-500" />
              </span>
              <span className="text-[10px] font-semibold text-green-700">
                Aktiv
              </span>
            </div>
            <div className="flex items-center gap-1 text-[10px] text-slate-400 font-medium">
              <Layers className="h-3 w-3" />
              {workflowSteps.length} Schritte
            </div>
            <div className="flex items-center gap-1 text-[10px] text-slate-400 font-medium">
              <Clock className="h-3 w-3" />
              24/7 aktiv
            </div>
            <div className="flex items-center gap-1 text-[10px] text-slate-400 font-medium">
              <RefreshCw className="h-3 w-3" />
              Alle 2–24h
            </div>
          </div>
        </div>

        {/* ── Intro ── */}
        <div className="px-5 pt-4 pb-1">
          <div className="rounded-xl bg-gradient-to-br from-slate-50 via-indigo-50/50 to-purple-50/30 p-4 border border-slate-100/80">
            <p className="text-[11.5px] text-slate-600 leading-relaxed">
              Zovany arbeitet als dein KI-gestützter Creative Strategist mit einem
              3-Layer Intelligence System (Global Brain → Industry Brain → Client Brain).
              Nach dem Onboarding analysiert das System Markt und Marke, erstellt
              Strategien und Creatives, deployed Kampagnen auf Meta und optimiert autonom
              die Performance. Jeder Kunde hat sein eigenes Client Brain, das mit
              jeder Kampagne dazulernt. Du behältst die volle Kontrolle.
            </p>
          </div>
        </div>

        {/* ── Phases + Steps ── */}
        <div className="px-5 pt-2 pb-4">
          {workflowPhases.map((phase) => {
            const phaseSteps = workflowSteps.filter(
              (s) => s.phase === phase.id
            );
            if (phaseSteps.length === 0) return null;
            const PhaseIcon = phaseIconMap[phase.id];

            return (
              <div key={phase.id} className="mb-4">
                {/* Phase header */}
                <div className="flex items-center gap-2.5 mb-3 mt-2">
                  <div
                    className={`flex h-6 items-center gap-1.5 rounded-full bg-gradient-to-r ${phase.gradient} px-3 shadow-sm`}
                  >
                    <PhaseIcon className="h-3 w-3 text-white" />
                    <span className="text-[10px] font-bold text-white tracking-wide uppercase">
                      {phase.label}
                    </span>
                  </div>
                  <span className="text-[10.5px] text-slate-400">
                    {phase.subtitle}
                  </span>
                </div>

                {/* Steps timeline */}
                <div>
                  {phaseSteps.map((step, i) => (
                    <StepCard
                      key={step.id}
                      step={step}
                      isLast={i === phaseSteps.length - 1}
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        {/* ── Loop Indicator ── */}
        <div className="px-5 pb-2">
          <div className="flex items-center justify-center">
            <div className="flex items-center gap-2 rounded-full bg-indigo-50 px-4 py-2 border border-indigo-100/50">
              <RefreshCw className="h-3.5 w-3.5 text-indigo-500" />
              <span className="text-[11px] font-medium text-indigo-600">
                Zyklus wiederholt sich automatisch
              </span>
            </div>
          </div>
        </div>

        {/* ── Bottom Note ── */}
        <div className="px-5 pt-2 pb-6">
          <div className="rounded-xl border border-amber-100 bg-amber-50/50 p-4">
            <div className="flex items-start gap-2.5">
              <Brain className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
              <div>
                <p className="text-[11.5px] font-semibold text-amber-900">
                  Autonomes System
                </p>
                <p className="text-[10.5px] text-amber-700 mt-1 leading-relaxed">
                  Das System entscheidet eigenständig über den optimalen
                  Zeitpunkt und die Reihenfolge aller Aktionen. Bei hoher
                  Aktivität prüft es häufiger (alle 2h), bei wenig Aktivität
                  seltener (alle 24h). Jede Entscheidung wird transparent
                  geloggt und kann von Ihnen eingesehen oder rückgängig gemacht
                  werden.
                </p>
              </div>
            </div>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
