"use client";

import { ChevronDown } from "lucide-react";
import { useScrollReveal } from "./use-scroll-reveal";
import { landingStrings } from "@/lib/landing-i18n";
import { useT } from "./language-context";
import { plattformStrings } from "@/lib/landing-plattform-i18n";

/* Einwände vor dem Start, als aufklappbare Liste ohne Karten */
export function FaqSection() {
  const ref = useScrollReveal();
  const t = useT();
  const f = landingStrings.faq;
  const n = plattformStrings.faqNeu;
  const fragen = [
    [f.f1, f.a1],
    [n.f8, n.a8],
    [n.f9, n.a9],
    [n.f10, n.a10],
    [n.f11, n.a11],
    [f.f2, f.a2],
    [f.f3, f.a3],
    [f.f4, f.a4],
    [f.f5, f.a5],
    [f.f6, f.a6],
    [f.f7, f.a7],
  ] as const;

  return (
    <section id="faq" className="relative py-20 sm:py-32" ref={ref}>
      <div className="mx-auto max-w-3xl px-6">
        <h2 className="reveal text-2xl font-bold tracking-tight text-slate-900 sm:text-4xl sm:leading-[1.15] md:text-[3rem]">
          {t(f.headline)}
        </h2>
        <div className="reveal reveal-delay-1 mt-10 divide-y divide-slate-200 border-y border-slate-200">
          {fragen.map(([frage, antwort], i) => (
            <details key={i} className="group" open={i === 0}>
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-6 py-4 text-left text-[17px] font-semibold text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 [&::-webkit-details-marker]:hidden">
                {t(frage)}
                <ChevronDown
                  className="h-5 w-5 shrink-0 text-slate-400 transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none"
                  aria-hidden
                />
              </summary>
              <p className="pb-6 text-[15px] leading-relaxed text-slate-500">{t(antwort)}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
