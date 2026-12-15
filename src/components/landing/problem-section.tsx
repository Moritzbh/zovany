"use client";

import { useScrollReveal } from "./use-scroll-reveal";
import {
  BarChart3,
  Search,
  Lightbulb,
  Pen,
  ImageIcon,
  TestTubeDiagonal,
  RotateCcw,
  ArrowRight,
  CheckCircle2,
} from "lucide-react";
import { landingStrings } from "@/lib/landing-i18n";
import { useT } from "./language-context";

export function ProblemSection() {
  const ref = useScrollReveal();
  const t = useT();

  const painPoints = [
    { icon: BarChart3, label: t(landingStrings.problem.painAnalyze) },
    { icon: Search, label: t(landingStrings.problem.painResearch) },
    { icon: Lightbulb, label: t(landingStrings.problem.painBrainstorm) },
    { icon: Pen, label: t(landingStrings.problem.painWrite) },
    { icon: ImageIcon, label: t(landingStrings.problem.painDesign) },
    { icon: TestTubeDiagonal, label: t(landingStrings.problem.painTest) },
    { icon: RotateCcw, label: t(landingStrings.problem.painRepeat) },
  ];

  return (
    <section id="problem" className="relative py-20 sm:py-40 overflow-hidden" ref={ref}>
      <div className="gradient-line mx-auto max-w-xl" />

      <div className="relative mx-auto max-w-5xl px-6 pt-16 sm:pt-32">
        {/* Header */}
        <div className="text-center mb-12 sm:mb-20">
          <p className="reveal mb-5 text-[13px] font-semibold uppercase tracking-[0.15em] text-orange-500">
            {t(landingStrings.problem.eyebrow)}
          </p>
          <h2 className="reveal reveal-delay-1 text-2xl sm:text-4xl md:text-[3.25rem] font-bold tracking-tight text-slate-900 sm:leading-[1.15] max-w-2xl mx-auto">
            {t(landingStrings.problem.headlinePart1)}
            <span className="text-gradient-orange">{t(landingStrings.problem.headlineAccent)}</span>
          </h2>
        </div>

        {/* Pain chain — horizontal scroll on mobile, wrapped on desktop */}
        <div className="reveal reveal-delay-2 -mx-6 px-6 overflow-x-auto scrollbar-hide scroll-fade-x sm:!overflow-visible sm:mx-0 sm:px-0 max-w-3xl sm:mx-auto">
          <div className="flex items-center gap-3 sm:flex-wrap sm:justify-center w-max sm:w-auto">
            {painPoints.map((point, i) => (
              <div key={i} className="flex items-center gap-3 shrink-0">
                <div className="group flex items-center gap-2.5 rounded-full border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-500 transition-all hover:border-orange-200 hover:text-slate-700 hover:bg-orange-50/30">
                  <point.icon className="h-4 w-4 text-slate-400 group-hover:text-orange-500 transition-colors" />
                  {point.label}
                </div>
                {i < painPoints.length - 1 && (
                  <ArrowRight className="h-3 w-3 text-slate-300" />
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Transition to solution */}
        <div className="reveal reveal-delay-3 mt-12 sm:mt-24 max-w-3xl mx-auto">
          <div className="relative rounded-2xl border border-orange-100/60 bg-gradient-to-b from-orange-50/40 to-white p-5 sm:p-8 md:p-10">
            <div className="flex items-start gap-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-100/80">
                <CheckCircle2 className="h-5 w-5 text-orange-500" />
              </div>
              <div>
                <h3 className="text-lg font-semibold text-slate-900 mb-2">
                  {t(landingStrings.problem.solutionTitle)}
                </h3>
                <p className="text-[15px] text-slate-500 leading-relaxed">
                  {t(landingStrings.problem.solutionBody)}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
