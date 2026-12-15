"use client";

import { useScrollReveal } from "./use-scroll-reveal";
import {
  BarChart3,
  Search,
  Lightbulb,
  ImageIcon,
  Rocket,
  TrendingUp,
  ArrowRight,
} from "lucide-react";
import { landingStrings } from "@/lib/landing-i18n";
import { useT } from "./language-context";

export function CycleSection() {
  const ref = useScrollReveal();
  const t = useT();

  const steps = [
    { icon: BarChart3, title: t(landingStrings.cycle.stepAnalysisTitle), desc: t(landingStrings.cycle.stepAnalysisDesc), color: "text-blue-500", bg: "bg-blue-50", border: "border-blue-100" },
    { icon: Search, title: t(landingStrings.cycle.stepResearchTitle), desc: t(landingStrings.cycle.stepResearchDesc), color: "text-cyan-500", bg: "bg-cyan-50", border: "border-cyan-100" },
    { icon: Lightbulb, title: t(landingStrings.cycle.stepStrategyTitle), desc: t(landingStrings.cycle.stepStrategyDesc), color: "text-indigo-500", bg: "bg-indigo-50", border: "border-indigo-100" },
    { icon: ImageIcon, title: t(landingStrings.cycle.stepCreativesTitle), desc: t(landingStrings.cycle.stepCreativesDesc), color: "text-violet-500", bg: "bg-violet-50", border: "border-violet-100" },
    { icon: Rocket, title: t(landingStrings.cycle.stepLaunchTitle), desc: t(landingStrings.cycle.stepLaunchDesc), color: "text-orange-500", bg: "bg-orange-50", border: "border-orange-100" },
    { icon: TrendingUp, title: t(landingStrings.cycle.stepFeedbackTitle), desc: t(landingStrings.cycle.stepFeedbackDesc), color: "text-emerald-500", bg: "bg-emerald-50", border: "border-emerald-100" },
  ];

  return (
    <section id="cycle" className="relative py-20 sm:py-40 overflow-hidden" ref={ref}>
      {/* Background depth */}
      <div className="absolute inset-0 bg-gradient-to-b from-transparent via-slate-50/40 to-transparent" />

      <div className="relative mx-auto max-w-5xl px-6">
        {/* Header */}
        <div className="text-center mb-12 sm:mb-20">
          <p className="reveal mb-5 text-[13px] font-semibold uppercase tracking-[0.15em] text-indigo-500">
            {t(landingStrings.cycle.eyebrow)}
          </p>
          <h2 className="reveal reveal-delay-1 text-2xl sm:text-4xl md:text-[3.25rem] font-bold tracking-tight text-slate-900 sm:leading-[1.15] max-w-2xl mx-auto">
            {t(landingStrings.cycle.headlinePart1)}
            <span className="text-gradient-hero-warm">{t(landingStrings.cycle.headlineAccent)}</span>
          </h2>
          <p className="reveal reveal-delay-2 mt-6 text-lg text-slate-500 max-w-lg mx-auto">
            {t(landingStrings.cycle.body)}
          </p>
        </div>

        {/* Steps — horizontal scroll on mobile, grid on desktop */}
        <div className="reveal-scale reveal-delay-2">
          {/* Mobile: horizontal scroll strip */}
          <div className="-mx-6 px-6 overflow-x-auto scrollbar-hide scroll-fade-x snap-x snap-mandatory sm:!overflow-visible sm:mx-0 sm:px-0">
            <div className="flex gap-3 w-max sm:w-auto sm:grid sm:grid-cols-3 lg:grid-cols-6">
              {steps.map((step, i) => (
                <div key={i} className="group relative min-w-[140px] max-w-[160px] sm:min-w-0 sm:max-w-none snap-center shrink-0 sm:shrink">
                  <div className={`hover-lift flex flex-col items-center text-center rounded-2xl border ${step.border} bg-white p-4 sm:p-5 h-full transition-all duration-300`}>
                    {/* Step number */}
                    <span className="hidden sm:block text-[10px] font-mono text-slate-300 mb-3">
                      {String(i + 1).padStart(2, "0")}
                    </span>

                    {/* Icon */}
                    <div className={`flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-xl ${step.bg} mb-2 sm:mb-3 transition-transform group-hover:scale-110`}>
                      <step.icon className={`h-4 w-4 sm:h-5 sm:w-5 ${step.color}`} />
                    </div>

                    {/* Title */}
                    <h3 className="text-[13px] sm:text-sm font-semibold text-slate-800 mb-1">
                      {step.title}
                    </h3>

                    {/* Description */}
                    <p className="text-[10px] sm:text-[11px] text-slate-400 leading-relaxed">
                      {step.desc}
                    </p>
                  </div>

                  {/* Arrow between steps (desktop only) */}
                  {i < steps.length - 1 && (
                    <div className="hidden lg:flex absolute -right-2 top-1/2 -translate-y-1/2 z-10">
                      <ArrowRight className="h-3 w-3 text-slate-300" />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Loop-back indicator */}
          <div className="mt-10 flex items-center justify-center gap-4">
            <div className="h-px flex-1 max-w-32 bg-gradient-to-r from-transparent to-slate-200" />
            <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2">
              <div className="h-1.5 w-1.5 rounded-full bg-orange-400 animate-pulse" />
              <span className="text-[11px] font-medium text-slate-500">
                {t(landingStrings.cycle.loopBack)}
              </span>
            </div>
            <div className="h-px flex-1 max-w-32 bg-gradient-to-l from-transparent to-slate-200" />
          </div>
        </div>
      </div>
    </section>
  );
}
