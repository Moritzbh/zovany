"use client";

import { useScrollReveal } from "./use-scroll-reveal";
import { NewsletterForm } from "./newsletter-form";
import { Mail, Brain, BarChart3 } from "lucide-react";
import { landingStrings } from "@/lib/landing-i18n";
import { useT } from "./language-context";

export function NewsletterSection() {
  const ref = useScrollReveal();
  const t = useT();

  return (
    <section id="newsletter" className="relative py-16 sm:py-32 overflow-hidden" ref={ref}>
      {/* Ambient background */}
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute top-1/2 left-1/4 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[400px] rounded-full bg-orange-100/30 blur-[120px]" />
        <div className="absolute top-1/2 right-1/4 translate-x-1/2 -translate-y-1/2 w-[500px] h-[400px] rounded-full bg-indigo-100/25 blur-[120px]" />
      </div>

      <div className="relative mx-auto max-w-5xl px-6">
        {/* Glassmorphism Card */}
        <div className="relative rounded-3xl border border-slate-200/60 bg-white/60 glass p-5 sm:p-8 md:p-14 shadow-premium">
          <div className="grid md:grid-cols-2 gap-12 items-center">
            {/* Left: Content */}
            <div className="space-y-6">
              <div className="reveal inline-flex items-center gap-2 rounded-full bg-orange-50 px-4 py-1.5 text-xs font-semibold uppercase tracking-widest text-orange-600">
                <Mail className="h-3.5 w-3.5" />
                {t(landingStrings.newsletter.badge)}
              </div>

              <h2 className="reveal reveal-delay-1 text-2xl sm:text-3xl md:text-4xl font-bold tracking-tight text-slate-900 sm:leading-[1.15]">
                {t(landingStrings.newsletter.headlineLine1)}
                <span className="text-gradient-hero-warm">{t(landingStrings.newsletter.headlineLine2)}</span>
              </h2>

              <p className="reveal reveal-delay-2 text-slate-500 leading-relaxed">
                {t(landingStrings.newsletter.body)}
              </p>

              {/* Value props */}
              <div className="reveal reveal-delay-3 space-y-3 pt-2">
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50">
                    <Brain className="h-4 w-4 text-indigo-600" />
                  </div>
                  <span className="text-sm text-slate-600">{t(landingStrings.newsletter.valueAi)}</span>
                </div>
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-orange-50">
                    <BarChart3 className="h-4 w-4 text-orange-600" />
                  </div>
                  <span className="text-sm text-slate-600">{t(landingStrings.newsletter.valueInsights)}</span>
                </div>
              </div>
            </div>

            {/* Right: Form */}
            <div className="reveal reveal-delay-2">
              <div className="rounded-2xl border border-slate-100 bg-white p-6 md:p-8 shadow-elevation-1">
                <NewsletterForm />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
