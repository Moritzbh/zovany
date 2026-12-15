"use client";

import Link from "next/link";
import Image from "next/image";
import { landingStrings } from "@/lib/landing-i18n";
import { useT } from "./language-context";

export function LandingFooter() {
  const t = useT();
  return (
    <footer className="border-t border-slate-100 py-12">
      <div className="mx-auto max-w-5xl px-6">
        {/* Top row */}
        <div className="flex flex-col items-center justify-between gap-8 sm:flex-row">
          <div className="flex items-center gap-2.5">
            <Image src="/orange.png" alt="Zovany" width={240} height={183} className="h-24 w-auto opacity-80" />
          </div>

          {/* Navigation */}
          <div className="flex items-center gap-8">
            <Link href="/login" className="text-[13px] text-slate-400 hover:text-slate-600 transition-colors">
              {t(landingStrings.footer.signIn)}
            </Link>
            <Link href="/register" className="text-[13px] text-orange-500 hover:text-orange-600 font-medium transition-colors">
              {t(landingStrings.footer.ctaDemo)}
            </Link>
          </div>
        </div>

        {/* Trust indicators */}
        <div className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-3 text-[11px] text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            {t(landingStrings.footer.trustEuHosting)}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            {t(landingStrings.footer.trustGdpr)}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            {t(landingStrings.footer.trustDpa)}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            {t(landingStrings.footer.trustArchitecture)}
          </span>
        </div>

        {/* Divider */}
        <div className="mt-6 border-t border-slate-100" />

        {/* Bottom row — Legal links */}
        <div className="mt-6 flex flex-col items-center justify-between gap-4 sm:flex-row">
          <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
            <Link href="/impressum" className="text-[12px] text-slate-400 hover:text-slate-500 transition-colors">
              {t(landingStrings.footer.legalImpressum)}
            </Link>
            <Link href="/datenschutz" className="text-[12px] text-slate-400 hover:text-slate-500 transition-colors">
              {t(landingStrings.footer.legalPrivacy)}
            </Link>
            <Link href="/agb" className="text-[12px] text-slate-400 hover:text-slate-500 transition-colors">
              {t(landingStrings.footer.legalTerms)}
            </Link>
            <Link href="/cookies" className="text-[12px] text-slate-400 hover:text-slate-500 transition-colors">
              {t(landingStrings.footer.legalCookies)}
            </Link>
            <Link href="/widerruf" className="text-[12px] text-slate-400 hover:text-slate-500 transition-colors">
              {t(landingStrings.footer.legalWithdrawal)}
            </Link>
          </div>
          <p className="text-[12px] text-slate-300">
            &copy; {new Date().getFullYear()} Zovany
          </p>
        </div>

        {/* Trademark disclaimer */}
        <p className="mt-6 text-center text-[10px] text-slate-300">
          {t(landingStrings.footer.trademarkDisclaimer)}
        </p>
      </div>
    </footer>
  );
}
