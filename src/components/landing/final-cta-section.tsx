"use client";

import Link from "next/link";
import { useScrollReveal } from "./use-scroll-reveal";
import { Button } from "@/components/ui/button";
import { ArrowRight } from "lucide-react";
import { landingStrings } from "@/lib/landing-i18n";
import { useT } from "./language-context";

export function FinalCTASection() {
  const ref = useScrollReveal();
  const t = useT();

  return (
    <section className="relative py-20 sm:py-48 overflow-hidden" ref={ref}>
      {/* Ambient background */}
      <div className="absolute inset-0">
        <div className="absolute top-1/2 left-1/3 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[500px] rounded-full bg-orange-100/20 blur-[140px]" />
        <div className="absolute top-1/2 right-1/3 translate-x-1/2 -translate-y-1/2 w-[600px] h-[500px] rounded-full bg-indigo-100/25 blur-[140px]" />
      </div>

      <div className="relative mx-auto max-w-3xl px-6 text-center">
        <h2 className="reveal text-2xl sm:text-4xl md:text-[3.5rem] font-bold tracking-tight text-slate-900 sm:leading-[1.1]">
          {t(landingStrings.finalCta.headlinePart1)}
          <span className="text-gradient-hero-warm">{t(landingStrings.finalCta.headlineAccent)}</span>{t(landingStrings.finalCta.headlinePart2)}
        </h2>

        <p className="reveal reveal-delay-1 mt-8 text-lg text-slate-500 max-w-xl mx-auto leading-relaxed">
          {t(landingStrings.finalCta.body)}
        </p>

        {/* MVP offer */}
        <p className="reveal reveal-delay-2 mt-8 text-[13px] font-medium text-orange-500/80">
          {t(landingStrings.finalCta.mvpOffer)}
        </p>

        <div className="reveal reveal-delay-3 mt-10">
          <Link href="/register">
            <Button
              size="lg"
              className="h-12 sm:h-16 gap-3 rounded-xl sm:rounded-2xl btn-orange px-8 sm:px-14 text-lg font-semibold text-white border-0"
            >
              {t(landingStrings.finalCta.cta)}
              <ArrowRight className="h-5 w-5" />
            </Button>
          </Link>
        </div>

        <p className="reveal reveal-delay-4 mt-6 text-[13px] text-slate-400">
          {t(landingStrings.finalCta.note)}
        </p>
      </div>
    </section>
  );
}
