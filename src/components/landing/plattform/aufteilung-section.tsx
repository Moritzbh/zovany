"use client";

import { Check, GitPullRequest } from "lucide-react";
import { plattformStrings } from "@/lib/landing-plattform-i18n";
import { useT } from "../language-context";

/* Wer betreibt was, wie Updates ankommen, warum monatlich */
export function AufteilungSection() {
  const t = useT();
  const s = plattformStrings.aufteilung;

  const spalten = [
    { titel: s.kernTitel, unter: s.kernUnter, punkt: "bg-slate-900", zeilen: [s.kern1, s.kern2, s.kern3, s.kern4, s.kern5, s.kern6] },
    { titel: s.duTitel, unter: s.duUnter, punkt: "bg-orange-500", zeilen: [s.du1, s.du2, s.du3, s.du4, s.du5, s.du6] },
  ];
  const updates = [
    [s.update1Titel, s.update1Text],
    [s.update2Titel, s.update2Text],
    [s.update3Titel, s.update3Text],
  ] as const;

  return (
    <section id="aufteilung" className="relative scroll-mt-16 px-4 py-16 sm:px-6 sm:py-28">
      <div className="mx-auto max-w-6xl">
        <div className="max-w-3xl">
          <h2 className="text-3xl font-semibold leading-[1.1] tracking-tight sm:text-5xl">
            <span className="block text-slate-900">{t(s.headlineLine1)}</span>
            <span className="block text-slate-400">{t(s.headlineLine2)}</span>
          </h2>
          <p className="mt-6 max-w-2xl text-[16px] leading-relaxed text-slate-500 sm:text-[17px]">{t(s.body)}</p>
        </div>

        <div className="mt-14 grid border-t border-slate-200 md:grid-cols-2">
          {spalten.map((sp, i) => (
            <div key={sp.titel.de} className={`pt-8 ${i === 1 ? "mt-10 border-t border-slate-200 md:mt-0 md:border-l md:border-t-0 md:pl-10" : "md:pr-10"}`}>
              <div className="flex items-center gap-2.5">
                <span className={`h-2.5 w-2.5 rounded-full ${sp.punkt}`} aria-hidden />
                <h3 className="text-[20px] font-semibold tracking-tight text-slate-900">{t(sp.titel)}</h3>
              </div>
              <p className="mt-1 pl-5 text-[14px] text-slate-500">{t(sp.unter)}</p>
              <ul className="mt-6 divide-y divide-slate-100">
                {sp.zeilen.map((z) => (
                  <li key={z.de} className="py-3 text-[15px] text-slate-700">
                    {t(z)}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {/* Updates */}
        <div className="mt-20 grid gap-10 rounded-[24px] bg-slate-100/80 p-6 sm:p-10 lg:grid-cols-[1fr_0.9fr] lg:items-center">
          <div>
            <h3 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-[2rem] sm:leading-tight">{t(s.updatesTitel)}</h3>
            <p className="mt-4 text-[16px] leading-relaxed text-slate-500">{t(s.updatesBody)}</p>
            <dl className="mt-8 space-y-4">
              {updates.map(([titel, text]) => (
                <div key={titel.de} className="grid gap-1 sm:grid-cols-[10rem_1fr] sm:gap-4">
                  <dt className="text-[14px] font-semibold text-slate-900">{t(titel)}</dt>
                  <dd className="text-[14px] leading-relaxed text-slate-500">{t(text)}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_12px_32px_-12px_rgba(15,23,42,0.14)]">
            <div className="flex items-start gap-3">
              <GitPullRequest className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden />
              <div className="min-w-0">
                <p className="text-[15px] font-semibold text-slate-900">{t(s.prTitel)}</p>
                <p className="mt-0.5 font-mono text-[12px] text-slate-500">zovany-bot · nordhain-zovany #42</p>
              </div>
            </div>
            <ul className="mt-5 space-y-2.5 border-t border-slate-100 pt-4">
              {[s.prZeile1, s.prZeile2, s.prZeile3].map((z) => (
                <li key={z.de} className="flex items-center gap-2.5 text-[14px] text-slate-700">
                  <Check className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
                  {t(z)}
                </li>
              ))}
            </ul>
            <div className="mt-5 flex justify-end">
              <span className="inline-flex min-h-10 items-center rounded-lg bg-emerald-600 px-4 text-[14px] font-semibold text-white">
                {t(s.prMerge)}
              </span>
            </div>
          </div>
        </div>

        {/* Abo */}
        <div className="mt-6 grid gap-4 px-1 pt-6 sm:px-10 lg:grid-cols-[1fr_1.4fr] lg:gap-10">
          <h3 className="text-[20px] font-semibold tracking-tight text-slate-900">{t(s.aboTitel)}</h3>
          <p className="text-[15px] leading-relaxed text-slate-500">{t(s.aboBody)}</p>
        </div>
      </div>
    </section>
  );
}
