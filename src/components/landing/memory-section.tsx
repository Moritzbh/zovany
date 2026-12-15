"use client";

import { useEffect, useRef, useState } from "react";
import { useScrollReveal } from "./use-scroll-reveal";
import { Brain, Lock, Database, TrendingUp, Sparkles } from "lucide-react";
import { landingStrings } from "@/lib/landing-i18n";
import { useT } from "./language-context";

/* ── Animation helpers ── */
function easeOutExpo(t: number): number {
  return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t);
}

function AnimatedBar({
  targetPct,
  delay,
  triggered,
}: {
  targetPct: number;
  delay: number;
  triggered: boolean;
}) {
  const [width, setWidth] = useState(0);
  const rafRef = useRef(0);

  useEffect(() => {
    if (!triggered) return;
    const timeout = setTimeout(() => {
      const start = performance.now();
      function tick(now: number) {
        const p = Math.min((now - start) / 2000, 1);
        setWidth(easeOutExpo(p) * targetPct);
        if (p < 1) rafRef.current = requestAnimationFrame(tick);
      }
      rafRef.current = requestAnimationFrame(tick);
    }, delay);
    return () => { clearTimeout(timeout); cancelAnimationFrame(rafRef.current); };
  }, [triggered, targetPct, delay]);

  return (
    <div
      className="h-1.5 rounded-full bg-gradient-to-r from-orange-300/80 to-indigo-300/60"
      style={{ width: `${width}%` }}
    />
  );
}

function AnimatedCount({
  target,
  triggered,
}: {
  target: number;
  triggered: boolean;
}) {
  const [value, setValue] = useState(0);
  const rafRef = useRef(0);

  useEffect(() => {
    if (!triggered) return;
    const start = performance.now();
    function tick(now: number) {
      const p = Math.min((now - start) / 2000, 1);
      setValue(Math.round(easeOutExpo(p) * target));
      if (p < 1) rafRef.current = requestAnimationFrame(tick);
    }
    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [triggered, target]);

  return <>{value}</>;
}

export function MemorySection() {
  const ref = useScrollReveal();
  const cardRef = useRef<HTMLDivElement>(null);
  const [triggered, setTriggered] = useState(false);
  const t = useT();

  const memoryLayers = [
    { label: t(landingStrings.memory.layerCampaignHistory), pct: 95 },
    { label: t(landingStrings.memory.layerCreativePerformance), pct: 88 },
    { label: t(landingStrings.memory.layerBrandContext), pct: 82 },
    { label: t(landingStrings.memory.layerWinningPatterns), pct: 76 },
    { label: t(landingStrings.memory.layerAngleLearnings), pct: 70 },
  ];

  const properties = [
    { icon: Lock, label: t(landingStrings.memory.propIsolated) },
    { icon: Database, label: t(landingStrings.memory.propHistory) },
    { icon: TrendingUp, label: t(landingStrings.memory.propCompound) },
  ];

  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => { if (entry.isIntersecting && !triggered) setTriggered(true); },
      { threshold: 0.3 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [triggered]);

  return (
    <section id="memory" className="relative py-20 sm:py-40 overflow-hidden" ref={ref}>
      {/* Background */}
      <div className="absolute inset-0 bg-gradient-to-b from-slate-50/60 via-transparent to-transparent" />

      <div className="relative mx-auto max-w-5xl px-6">
        <div className="grid gap-12 sm:gap-20 lg:grid-cols-2 lg:items-center">
          {/* Left: Visual — Brain architecture */}
          <div className="reveal-left">
            <div className="relative">
              {/* Glow behind */}
              <div className="absolute -inset-4 rounded-3xl bg-gradient-to-br from-orange-50 to-indigo-50 blur-[40px] opacity-60" />

              <div ref={cardRef} className="relative rounded-2xl border border-slate-200/80 bg-white/90 backdrop-blur-sm p-8">
                {/* Brain icon center */}
                <div className="flex items-center justify-center mb-10">
                  <div className="relative">
                    <div className="absolute inset-0 rounded-full bg-orange-100/60 blur-[30px] animate-float-slow" />
                    <div className="relative flex h-14 w-14 sm:h-20 sm:w-20 items-center justify-center rounded-xl sm:rounded-2xl border border-orange-200/60 bg-gradient-to-br from-orange-50 to-white">
                      <Brain className="h-6 w-6 sm:h-9 sm:w-9 text-orange-500" />
                    </div>
                  </div>
                </div>

                {/* Memory layers — animated bars */}
                <div className="space-y-3 sm:space-y-3.5">
                  {memoryLayers.map((layer, i) => (
                    <div key={i}>
                      {/* Mobile: label above bar | Desktop: label beside bar */}
                      <div className="flex items-center gap-4">
                        <span className="hidden sm:block text-[12px] text-slate-400 w-32 text-right shrink-0 font-medium">
                          {layer.label}
                        </span>
                        <div className="flex-1">
                          <span className="block sm:hidden text-[10px] text-slate-500 font-medium mb-1">
                            {layer.label}
                          </span>
                          <div className="flex items-center gap-2">
                            <div className="flex-1 h-1.5 rounded-full bg-slate-100">
                              <AnimatedBar
                                targetPct={layer.pct}
                                delay={i * 150}
                                triggered={triggered}
                              />
                            </div>
                            <span className="text-[10px] text-slate-300 font-mono sm:hidden">{layer.pct}%</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Client label with animated count */}
                <div className="mt-8 flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/80 px-4 py-3">
                  <div className="flex items-center gap-2">
                    <div className="h-2 w-2 rounded-full bg-emerald-400" />
                    <span className="text-[13px] text-slate-600">
                      <span className="font-medium text-slate-800">{t(landingStrings.memory.sampleClientName)}</span>
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-400">
                    <AnimatedCount target={142} triggered={triggered} /> {t(landingStrings.memory.campaignsLabel)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Right: Content */}
          <div>
            <p className="reveal mb-5 text-[13px] font-semibold uppercase tracking-[0.15em] text-indigo-500">
              {t(landingStrings.memory.eyebrow)}
            </p>
            <h2 className="reveal reveal-delay-1 text-2xl sm:text-4xl md:text-[3.25rem] font-bold tracking-tight text-slate-900 sm:leading-[1.15]">
              {t(landingStrings.memory.headlineLine1)}
              <span className="text-gradient-hero-warm">{t(landingStrings.memory.headlineLine2)}</span>
            </h2>
            <p className="reveal reveal-delay-2 mt-6 text-lg text-slate-500 leading-relaxed">
              {t(landingStrings.memory.body)}
            </p>

            {/* Key properties — compact vertical list */}
            <div className="reveal reveal-delay-3 mt-10 space-y-4">
              {properties.map((item, i) => (
                <div key={i} className="flex items-center gap-3.5">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-50">
                    <item.icon className="h-4 w-4 text-indigo-500" />
                  </div>
                  <span className="text-[15px] text-slate-600">{item.label}</span>
                </div>
              ))}
            </div>

            {/* Dual-level note — subtle */}
            <div className="reveal reveal-delay-4 mt-10 flex items-start gap-3 rounded-xl border border-indigo-100/60 bg-indigo-50/30 p-5">
              <Sparkles className="h-4 w-4 text-indigo-400 mt-0.5 shrink-0" />
              <div className="text-[13px] text-slate-500 leading-relaxed">
                <span className="font-medium text-slate-700">{t(landingStrings.memory.twoLayersTitle)}</span>{" "}
                {t(landingStrings.memory.twoLayersBody)}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
