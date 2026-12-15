"use client";

import { Check, Clock } from "lucide-react";
import { plattformStrings } from "@/lib/landing-plattform-i18n";
import { useT } from "../language-context";
import "./plattform.css";

/* Zwei Einstiege nebeneinander, jeder mit einer kleinen echten Vorschau statt Icon */
export function WegeSection() {
  const t = useT();
  const s = plattformStrings.wege;

  const webSchritte = [s.webSchritt1, s.webSchritt2, s.webSchritt3];
  const gemeinsam = [s.gemeinsam1, s.gemeinsam2, s.gemeinsam3, s.gemeinsam4];

  return (
    <section id="wege" className="relative scroll-mt-16 px-4 py-16 sm:px-6 sm:py-28">
      <div className="mx-auto max-w-6xl">
        <div className="mx-auto max-w-3xl text-center">
          <h2 className="text-3xl font-semibold leading-[1.1] tracking-tight sm:text-5xl">
            <span className="block text-slate-900">{t(s.headlineLine1)}</span>
            <span className="block text-slate-400">{t(s.headlineLine2)}</span>
          </h2>
          <p className="mx-auto mt-6 max-w-2xl text-[16px] leading-relaxed text-slate-500 sm:text-[17px]">{t(s.body)}</p>
        </div>

        <div className="mt-14 grid gap-4 lg:grid-cols-2">
          {/* Browser */}
          <article className="flex flex-col rounded-[24px] bg-slate-100/80 p-6 sm:p-8">
            <h3 className="text-2xl font-semibold tracking-tight text-slate-900">{t(s.webTitel)}</h3>
            <p className="mt-1 text-[16px] text-slate-500">{t(s.webUntertitel)}</p>

            <div className="mt-8 flex-1 rounded-2xl border border-slate-200 bg-white p-2 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_12px_32px_-12px_rgba(15,23,42,0.12)]">
              <div className="flex items-center gap-2 border-b border-slate-100 px-2 pb-2">
                <span className="flex gap-1" aria-hidden>
                  <span className="h-2 w-2 rounded-full bg-slate-200" />
                  <span className="h-2 w-2 rounded-full bg-slate-200" />
                  <span className="h-2 w-2 rounded-full bg-slate-200" />
                </span>
                <span className="rounded-md bg-slate-50 px-2 py-0.5 font-mono text-[11px] text-slate-500">app.example.invalid</span>
              </div>
              <ol className="divide-y divide-slate-100 px-3">
                {webSchritte.map((schritt) => (
                  <li key={schritt.de} className="flex items-center justify-between gap-4 py-3.5 text-[14px] text-slate-700">
                    {t(schritt)}
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                      <Check className="h-3.5 w-3.5" aria-hidden />
                    </span>
                  </li>
                ))}
                <li className="flex items-center justify-between gap-4 py-3.5 text-[14px] font-semibold text-slate-900">
                  {t(s.webSchritt4)}
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-orange-50 text-orange-500">
                    <Clock className="h-3.5 w-3.5" aria-hidden />
                  </span>
                </li>
              </ol>
            </div>

            <p className="mt-6 text-[14px] leading-relaxed text-slate-500">{t(s.webFuer)}</p>
          </article>

          {/* Code */}
          <article className="flex flex-col rounded-[24px] bg-[#0b0f17] p-6 text-white sm:p-8">
            <h3 className="text-2xl font-semibold tracking-tight text-white">{t(s.codeTitel)}</h3>
            <p className="mt-1 text-[16px] text-slate-400">{t(s.codeUntertitel)}</p>

            <div className="mt-8 flex-1 overflow-hidden rounded-2xl border border-white/10 bg-black/40 p-4 font-mono text-[12.5px] leading-6 sm:text-[13px]">
              <p>
                <span className="text-slate-500">$ </span>npx zovany create nordhain
              </p>
              <p className="text-emerald-400">✓ nordhain-zovany</p>
              <p>
                <span className="text-slate-500">$ </span>claude
              </p>
              <p className="text-orange-300">
                <span className="text-slate-500">&gt; </span>
                {t({ en: "add profit per creator", de: "füg Gewinn je Creator hinzu" })}
              </p>
              <p className="text-slate-400">+ app/creator/page.tsx</p>
              <p>
                <span className="text-slate-500">$ </span>git push
              </p>
              <p className="text-emerald-400">
                ✓ nordhain.zovany.app <span className="zv-terminal-cursor ml-1" aria-hidden />
              </p>
            </div>

            <p className="mt-6 text-[14px] leading-relaxed text-slate-400">{t(s.codeFuer)}</p>
          </article>
        </div>

        <div className="mt-8 flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
          <p className="text-[13px] font-medium text-slate-500">{t(s.gemeinsam)}</p>
          <ul className="flex flex-wrap justify-center gap-2">
            {gemeinsam.map((g) => (
              <li key={g.de} className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[13px] text-slate-700">
                {t(g)}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
