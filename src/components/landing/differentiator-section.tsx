"use client";

import { useScrollReveal } from "./use-scroll-reveal";
import { Check, Minus } from "lucide-react";
import { landingStrings } from "@/lib/landing-i18n";
import { useT } from "./language-context";

export function DifferentiatorSection() {
  const ref = useScrollReveal();
  const t = useT();

  const d = landingStrings.differentiator;
  type Zelle = boolean | string;
  const zeilen: { name: string; tool: Zelle; zovany: Zelle }[] = [
    { name: t(d.zeileGewinn), tool: false, zovany: true },
    { name: t(d.zeileReports), tool: true, zovany: true },
    { name: t(d.zeileAngle), tool: false, zovany: true },
    { name: t(d.zeileSeite), tool: false, zovany: true },
    { name: t(d.zeileRadar), tool: true, zovany: true },
    { name: t(d.zeileKi), tool: t(d.kiTool), zovany: t(d.kiZovany) },
    { name: t(d.zeileCode), tool: t(d.codeTool), zovany: t(d.codeZovany) },
    { name: t(d.zeilePreis), tool: t(d.preisTool), zovany: t(d.preisZovany) },
  ];

  const zelle = (w: Zelle, hervor: boolean) => {
    if (typeof w === "string") return <span className={hervor ? "font-medium text-slate-900" : "text-slate-500"}>{w}</span>;
    return w ? (
      <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
        <Check className="h-4 w-4" aria-hidden />
        {t(d.ja)}
      </span>
    ) : (
      <span className="inline-flex items-center gap-1.5 text-slate-400">
        <Minus className="h-4 w-4" aria-hidden />
        {t(d.nein)}
      </span>
    );
  };

  return (
    <section className="relative py-20 sm:py-40 overflow-hidden" ref={ref}>
      {/* Subtle background */}
      <div className="absolute inset-0 bg-gradient-to-b from-transparent via-slate-50/50 to-transparent" />

      <div className="relative mx-auto max-w-5xl px-6">
        <div className="grid gap-12 sm:gap-20 lg:grid-cols-[1fr_1.15fr] lg:items-center">
          {/* Left: Statement */}
          <div>
            <p className="reveal mb-5 text-[13px] font-semibold uppercase tracking-[0.15em] text-orange-500">
              {t(landingStrings.differentiator.eyebrow)}
            </p>
            <h2 className="reveal reveal-delay-1 text-2xl sm:text-4xl md:text-[3.25rem] font-bold tracking-tight text-slate-900 sm:leading-[1.15]">
              {t(landingStrings.differentiator.headlineLine1)}
            </h2>
            <p className="reveal reveal-delay-2 mt-3 text-2xl sm:text-4xl md:text-[3.25rem] font-bold tracking-tight sm:leading-[1.15]">
              <span className="text-gradient-hero-warm">{t(landingStrings.differentiator.headlineLine2)}</span>
            </p>
            <p className="reveal reveal-delay-3 mt-5 sm:mt-8 text-lg text-slate-500 leading-relaxed max-w-lg">
              {t(landingStrings.differentiator.body)}
            </p>
          </div>

          {/* Right: Vergleich */}
          <div className="reveal-right reveal-delay-3 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-left text-[14px]">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[12px] font-semibold text-slate-500">
                  <th scope="col" className="px-4 py-3 sm:px-5" />
                  <th scope="col" className="px-3 py-3 font-semibold">
                    {t(d.spalteTool)}
                  </th>
                  <th scope="col" className="px-3 py-3 pr-4 font-semibold text-orange-600 sm:pr-5">
                    {t(d.spalteZovany)}
                  </th>
                </tr>
              </thead>
              <tbody>
                {zeilen.map((z) => (
                  <tr key={z.name} className="border-b border-slate-100 last:border-0">
                    <th scope="row" className="px-4 py-3 text-[13px] font-medium text-slate-700 sm:px-5">
                      {z.name}
                    </th>
                    <td className="px-3 py-3 text-[13px]">{zelle(z.tool, false)}</td>
                    <td className="bg-orange-50/40 px-3 py-3 pr-4 text-[13px] sm:pr-5">{zelle(z.zovany, true)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}
