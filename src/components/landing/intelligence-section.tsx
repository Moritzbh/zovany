"use client";

import { useScrollReveal } from "./use-scroll-reveal";
import { ParticleBackground } from "./particle-background";
import {
  BarChart3,
  Search,
  Lightbulb,
  ImageIcon,
  Rocket,
  RefreshCw,
  Video,
  FileText,
  TrendingUp,
} from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ArrowRight } from "lucide-react";
import { landingStrings } from "@/lib/landing-i18n";
import { useT } from "./language-context";

export function IntelligenceSection() {
  const ref = useScrollReveal();
  const t = useT();

  const capabilities = [
    {
      icon: BarChart3,
      title: t(landingStrings.intelligence.capAnalysisTitle),
      desc: t(landingStrings.intelligence.capAnalysisDesc),
      accent: "from-blue-500/8 to-blue-500/3",
      iconBg: "bg-blue-50",
      iconColor: "text-blue-500",
    },
    {
      icon: Search,
      title: t(landingStrings.intelligence.capTrendTitle),
      desc: t(landingStrings.intelligence.capTrendDesc),
      accent: "from-cyan-500/8 to-cyan-500/3",
      iconBg: "bg-cyan-50",
      iconColor: "text-cyan-500",
    },
    {
      icon: Lightbulb,
      title: t(landingStrings.intelligence.capStrategyTitle),
      desc: t(landingStrings.intelligence.capStrategyDesc),
      accent: "from-indigo-500/8 to-indigo-500/3",
      iconBg: "bg-indigo-50",
      iconColor: "text-indigo-500",
    },
    {
      icon: ImageIcon,
      title: t(landingStrings.intelligence.capCreativeTitle),
      desc: t(landingStrings.intelligence.capCreativeDesc),
      accent: "from-violet-500/8 to-violet-500/3",
      iconBg: "bg-violet-50",
      iconColor: "text-violet-500",
    },
    {
      icon: Rocket,
      title: t(landingStrings.intelligence.capLaunchTitle),
      desc: t(landingStrings.intelligence.capLaunchDesc),
      accent: "from-orange-500/8 to-orange-500/3",
      iconBg: "bg-orange-50",
      iconColor: "text-orange-500",
    },
    {
      icon: RefreshCw,
      title: t(landingStrings.intelligence.capIterationTitle),
      desc: t(landingStrings.intelligence.capIterationDesc),
      accent: "from-emerald-500/8 to-emerald-500/3",
      iconBg: "bg-emerald-50",
      iconColor: "text-emerald-500",
    },
  ];

  const pills = [
    { icon: Video, label: t(landingStrings.intelligence.pillVideo), color: "text-rose-500", bg: "bg-rose-50" },
    { icon: FileText, label: t(landingStrings.intelligence.pillStandup), color: "text-amber-500", bg: "bg-amber-50" },
    { icon: TrendingUp, label: t(landingStrings.intelligence.pillInsights), color: "text-teal-500", bg: "bg-teal-50" },
  ];

  return (
    <section id="intelligence" className="relative py-20 sm:py-40 overflow-hidden" ref={ref}>
      {/* Animated particle background — subtle floating pixels */}
      <ParticleBackground />

      {/* Background depth */}
      <div className="absolute inset-0 gradient-section-glow" />
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[600px] h-[600px] rounded-full bg-indigo-50/40 blur-[160px]" />

      <div className="relative z-[2] mx-auto max-w-5xl px-6">
        {/* Header */}
        <div className="text-center mb-12 sm:mb-24">
          <p className="reveal mb-5 text-[13px] font-semibold uppercase tracking-[0.15em] text-indigo-500">
            {t(landingStrings.intelligence.eyebrow)}
          </p>
          <h2 className="reveal reveal-delay-1 text-2xl sm:text-4xl md:text-[3.25rem] font-bold tracking-tight text-slate-900 sm:leading-[1.15] max-w-2xl mx-auto">
            {t(landingStrings.intelligence.headlineLine1)}
            <span className="text-gradient-hero">{t(landingStrings.intelligence.headlineLine2)}</span>
          </h2>
          <p className="reveal reveal-delay-2 mt-6 text-lg text-slate-500 max-w-lg mx-auto">
            {t(landingStrings.intelligence.body)}
          </p>
        </div>

        {/* Capability grid — 2-col on mobile, 3-col on desktop */}
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
          {capabilities.map((cap, i) => (
            <div
              key={i}
              className={`reveal reveal-delay-${Math.min(i + 1, 6)} hover-lift group relative rounded-xl sm:rounded-2xl border border-slate-100 bg-gradient-to-b ${cap.accent} p-4 sm:p-6 cursor-default`}
            >
              <div className={`flex h-9 w-9 sm:h-11 sm:w-11 items-center justify-center rounded-lg sm:rounded-xl ${cap.iconBg} mb-3 sm:mb-5 transition-transform group-hover:scale-110`}>
                <cap.icon className={`h-4 w-4 sm:h-5 sm:w-5 ${cap.iconColor}`} />
              </div>
              <h3 className="text-[13px] sm:text-base font-semibold text-slate-900 mb-1">
                {cap.title}
              </h3>
              <p className="text-[11px] sm:text-sm text-slate-500 leading-relaxed">
                {cap.desc}
              </p>
              <span className="absolute top-3 right-3 sm:top-5 sm:right-5 text-[10px] sm:text-[11px] font-mono text-slate-300/60">
                {String(i + 1).padStart(2, "0")}
              </span>
            </div>
          ))}
        </div>

        {/* Additional capabilities — horizontal scroll on mobile */}
        <div className="reveal reveal-delay-6 mt-6 sm:mt-8 -mx-6 px-6 overflow-x-auto scrollbar-hide scroll-fade-x sm:!overflow-visible sm:mx-0 sm:px-0">
          <div className="flex items-center gap-3 sm:flex-wrap sm:justify-center w-max sm:w-auto">
            {pills.map((item, i) => (
              <div
                key={i}
                className="flex items-center gap-2.5 rounded-full border border-slate-100 bg-white/80 px-4 py-2.5 text-sm text-slate-600 shrink-0"
              >
                <div className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${item.bg}`}>
                  <item.icon className={`h-3.5 w-3.5 ${item.color}`} />
                </div>
                {item.label}
              </div>
            ))}
          </div>
        </div>

        {/* CTA */}
        <div className="reveal reveal-delay-6 mt-12 flex flex-col items-center gap-3 sm:mt-16">
          <Link href="/register">
            <Button
              size="lg"
              className="h-12 gap-2.5 rounded-full btn-orange px-8 text-base font-bold text-white border-0 shadow-xl shadow-orange-500/25"
            >
              {t(landingStrings.intelligence.cta)}
              <ArrowRight className="h-5 w-5" />
            </Button>
          </Link>
          <p className="text-[13px] text-slate-500">{t(landingStrings.intelligence.ctaHint)}</p>
        </div>
      </div>
    </section>
  );
}
