"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ArrowRight } from "lucide-react";
import { ProduktVorschau } from "./produkt-vorschau";
import { KineticWaveCanvas } from "./kinetic-wave-canvas";
import { MetaLogo } from "./meta-logo";
import { landingStrings } from "@/lib/landing-i18n";
import { useT } from "./language-context";

export function HeroSection() {
  const t = useT();
  return (
    <section className="relative pt-24 sm:pt-36 pb-12 sm:pb-20 px-6 overflow-hidden">
      {/* Wave background — only in hero */}
      <KineticWaveCanvas />

      <div className="relative z-10 max-w-5xl mx-auto text-center">
        {/* Badge */}
        <a
          href="#code"
          className="animate-lp-fade-in-up inline-flex min-h-9 items-center gap-2 px-3.5 py-1.5 rounded-full bg-white border border-gray-200 text-slate-700 text-[13px] font-medium mb-6 sm:mb-10 shadow-sm hover:border-orange-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
        >
          <span className="flex h-1.5 w-1.5 rounded-full bg-orange-500" />
          {t(landingStrings.hero.badge)}
          <ArrowRight className="h-3.5 w-3.5 text-slate-400" aria-hidden />
        </a>

        {/* Headline */}
        <h1 className="animate-lp-fade-in-up animation-delay-150 text-3xl sm:text-5xl md:text-7xl font-extrabold leading-[1.1] mb-5 sm:mb-8 tracking-tight text-slate-900 xl:-mx-16">
          {t(landingStrings.hero.headlineLine1)} <br />
          {t(landingStrings.hero.headlineLine2Prefix)}
          <span className="text-gradient-kinetic">{t(landingStrings.hero.headlineLine2Accent)}</span>
        </h1>

        {/* Subheadline */}
        <p className="animate-lp-fade-in-up animation-delay-300 text-base sm:text-lg md:text-xl text-gray-500/80 max-w-2xl mx-auto mb-8 sm:mb-12 leading-relaxed font-medium">
          {t(landingStrings.hero.subheadlinePart1)}{" "}
          <br className="hidden md:block" />
          {t(landingStrings.hero.subheadlinePart2)}
        </p>

        {/* CTA Buttons */}
        <div className="animate-lp-fade-in-up animation-delay-500 flex flex-col sm:flex-row items-center justify-center gap-4 mb-10 sm:mb-14">
          <Link href="/register">
            <Button
              size="lg"
              className="group h-12 sm:h-[3.25rem] gap-2.5 rounded-full btn-orange px-6 sm:px-9 text-base sm:text-lg font-bold text-white border-0 shadow-2xl shadow-orange-500/30 hover-glow-cta"
            >
              {t(landingStrings.hero.ctaPrimary)}
              <ArrowRight className="h-5 w-5 transform group-hover:translate-x-1 transition-transform" />
            </Button>
          </Link>
          <a href="#plattform">
            <Button
              variant="outline"
              size="lg"
              className="h-12 sm:h-[3.25rem] gap-2.5 rounded-full border-gray-100 bg-white hover:bg-gray-50 px-6 sm:px-9 text-base sm:text-lg font-bold text-gray-800 shadow-sm"
            >
              {t(landingStrings.hero.ctaSecondary)}
            </Button>
          </a>
        </div>

        {/* Pricing Info */}
        <div className="animate-lp-fade-in-up animation-delay-700 space-y-1 mb-6">
          <p className="text-[13px] font-bold text-gray-700">
            {t(landingStrings.hero.pricingMain)}
          </p>
          <p className="text-[11px] font-medium text-gray-400">
            {t(landingStrings.hero.pricingNote)}
          </p>
          <p className="text-[11px] font-medium text-gray-400">
            {t(landingStrings.hero.trackingNote)}
          </p>
          <p className="text-[12px] font-medium text-gray-600">
            {t(landingStrings.hero.builtNote)}
          </p>
        </div>

        {/* Trust */}
        <div className="animate-lp-fade-in-up animation-delay-700 flex flex-col items-center gap-4 mb-16 sm:mb-24">
          <p className="text-[10px] text-gray-400">
            <span className="text-emerald-500 mr-1">&#9679;</span>
            {t(landingStrings.hero.trustPrivacy)}
          </p>

          {/* Meta Trust Badge */}
          <div
            className="inline-flex items-center gap-3 sm:gap-4 px-5 sm:px-6 py-2.5 sm:py-3 rounded-full bg-white border border-gray-100 shadow-md"
            title={t(landingStrings.hero.metaBadgeTitle)}
          >
            <MetaLogo className="text-[20px] sm:text-[24px]" />
            <span className="h-4 sm:h-5 w-px bg-gray-200" aria-hidden="true" />
            <span className="text-[13px] sm:text-[15px] font-semibold text-slate-800 tracking-tight">
              {t(landingStrings.hero.metaBadgeLabel)}
            </span>
            <span className="hidden sm:inline-flex items-center gap-1.5 text-[12px] sm:text-[13px] font-semibold text-emerald-600">
              <svg
                className="h-4 w-4"
                viewBox="0 0 20 20"
                fill="currentColor"
                aria-hidden="true"
              >
                <path
                  fillRule="evenodd"
                  d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.7-9.3a1 1 0 00-1.4-1.4L9 10.6 7.7 9.3a1 1 0 00-1.4 1.4l2 2a1 1 0 001.4 0l4-4z"
                  clipRule="evenodd"
                />
              </svg>
              {t(landingStrings.hero.metaBadgeVerified)}
            </span>
          </div>
        </div>

      </div>

      {/* Vorschau der Software, breiter als der Textblock */}
      <div className="relative z-10 mx-auto max-w-7xl text-center">
        <ProduktVorschau />
      </div>
    </section>
  );
}
