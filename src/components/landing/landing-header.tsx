"use client";

import Link from "next/link";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { useState, useEffect } from "react";
import { Menu, X, ArrowRight, Mail } from "lucide-react";
import { landingStrings } from "@/lib/landing-i18n";
import { useLanguage, useT } from "./language-context";
import { CLIENT_PORTAL_ENABLED } from "@/config/features";

export function LandingHeader() {
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const t = useT();
  const { lang, setLang } = useLanguage();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const langToggle = (
    <div
      role="group"
      aria-label="Language"
      className="inline-flex items-center rounded-full border border-slate-200 bg-white p-0.5 text-[11px] font-semibold"
    >
      <button
        type="button"
        onClick={() => setLang("en")}
        aria-pressed={lang === "en"}
        aria-label={t(landingStrings.header.switchToEn)}
        className={`px-2.5 py-1 rounded-full transition-colors ${
          lang === "en"
            ? "bg-orange-50 text-orange-500"
            : "text-slate-400 hover:text-slate-600"
        }`}
      >
        EN
      </button>
      <button
        type="button"
        onClick={() => setLang("de")}
        aria-pressed={lang === "de"}
        aria-label={t(landingStrings.header.switchToDe)}
        className={`px-2.5 py-1 rounded-full transition-colors ${
          lang === "de"
            ? "bg-orange-50 text-orange-500"
            : "text-slate-400 hover:text-slate-600"
        }`}
      >
        DE
      </button>
    </div>
  );

  return (
    <header
      className={`fixed top-0 z-50 w-full transition-all duration-300 ${
        scrolled
          ? "border-b border-slate-200 bg-white/80 glass"
          : "bg-transparent"
      }`}
    >
      <div className="mx-auto flex h-20 max-w-7xl items-center justify-between px-6">
        <Link href="/" className="flex items-center gap-2.5">
          <Image src="/logo-icon.png" alt="Zovany" width={240} height={135} className="h-10 w-auto" />
        </Link>

        {/* Desktop nav */}
        <nav className="hidden items-center gap-5 whitespace-nowrap md:flex lg:gap-8">
          <a href="#problem" className="text-sm text-slate-600 hover:text-slate-900 transition-colors">
            {t(landingStrings.header.navWhy)}
          </a>
          <a href="#plattform" className="text-sm text-slate-600 hover:text-slate-900 transition-colors">
            {t(landingStrings.header.navSystem)}
          </a>
          <a href="#code" className="text-sm text-slate-600 hover:text-slate-900 transition-colors">
            {t(landingStrings.header.navCode)}
          </a>
          <a href="#intelligence" className="text-sm text-slate-600 hover:text-slate-900 transition-colors">
            {t(landingStrings.header.navFeatures)}
          </a>
          <a href="#agenten" className="text-sm text-slate-600 hover:text-slate-900 transition-colors">
            {t(landingStrings.header.navBrain)}
          </a>
          {CLIENT_PORTAL_ENABLED && (
            <a href="#whitelabel" className="text-sm text-slate-600 hover:text-slate-900 transition-colors">
              {t(landingStrings.header.navWhitelabel)}
            </a>
          )}
        </nav>

        <div className="hidden items-center gap-3 md:flex">
          {langToggle}
          <a
            href="#newsletter"
            className="nav-newsletter-btn relative inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold text-white overflow-hidden"
          >
            <Mail className="relative z-10 h-3.5 w-3.5" />
            <span className="relative z-10">{t(landingStrings.header.newsletter)}</span>
          </a>
          <Link href="/login">
            <Button
              variant="ghost"
              size="sm"
              className="text-slate-600 hover:text-slate-900 hover:bg-slate-100"
            >
              {t(landingStrings.header.signIn)}
            </Button>
          </Link>
          <Link href="/register">
            <Button
              size="sm"
              className="rounded-lg btn-orange px-5 text-white font-semibold border-0 gap-1.5"
            >
              {t(landingStrings.header.ctaDemo)}
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </Link>
        </div>

        {/* Mobile menu button */}
        <button
          className="md:hidden text-slate-600 hover:text-slate-900"
          onClick={() => setMobileOpen(!mobileOpen)}
          aria-label={t(landingStrings.header.openMenu)}
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {/* Mobile menu */}
      {mobileOpen && (
        <div className="md:hidden border-t border-slate-200 bg-white/95 glass px-6 pb-6 pt-4">
          <nav className="flex flex-col gap-4">
            <a href="#problem" className="text-sm text-slate-600 hover:text-slate-900" onClick={() => setMobileOpen(false)}>
              {t(landingStrings.header.navWhy)}
            </a>
            <a href="#plattform" className="text-sm text-slate-600 hover:text-slate-900" onClick={() => setMobileOpen(false)}>
              {t(landingStrings.header.navSystem)}
            </a>
            <a href="#code" className="text-sm text-slate-600 hover:text-slate-900" onClick={() => setMobileOpen(false)}>
              {t(landingStrings.header.navCode)}
            </a>
            <a href="#intelligence" className="text-sm text-slate-600 hover:text-slate-900" onClick={() => setMobileOpen(false)}>
              {t(landingStrings.header.navFeatures)}
            </a>
            <a href="#agenten" className="text-sm text-slate-600 hover:text-slate-900" onClick={() => setMobileOpen(false)}>
              {t(landingStrings.header.navBrain)}
            </a>
            {CLIENT_PORTAL_ENABLED && (
              <a href="#whitelabel" className="text-sm text-slate-600 hover:text-slate-900" onClick={() => setMobileOpen(false)}>
                {t(landingStrings.header.navWhitelabel)}
              </a>
            )}
            <div className="flex flex-col gap-2 pt-4 border-t border-slate-200">
              <div className="flex justify-center">{langToggle}</div>
              <a
                href="#newsletter"
                className="nav-newsletter-btn relative flex items-center justify-center gap-1.5 rounded-full px-4 py-2.5 text-sm font-semibold text-white overflow-hidden"
                onClick={() => setMobileOpen(false)}
              >
                <Mail className="relative z-10 h-3.5 w-3.5" />
                <span className="relative z-10">{t(landingStrings.header.newsletter)}</span>
              </a>
              <Link href="/login">
                <Button variant="ghost" size="sm" className="w-full text-slate-600 hover:text-slate-900 hover:bg-slate-100">
                  {t(landingStrings.header.signIn)}
                </Button>
              </Link>
              <Link href="/register">
                <Button size="sm" className="w-full rounded-lg btn-orange text-white font-semibold border-0 gap-1.5">
                  {t(landingStrings.header.ctaDemo)}
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
