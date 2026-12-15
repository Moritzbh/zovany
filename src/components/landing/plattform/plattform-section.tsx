"use client";

import { useState } from "react";
import { plattformStrings } from "@/lib/landing-plattform-i18n";
import { useLanguage, useT } from "../language-context";
import "./plattform.css";

type Modus = "web" | "code";

const QUELLEN = ["Meta", "Shopify", "Venon", "PostHog", "Klaviyo", "KnightVision"];

const ANSICHTEN = {
  de: ["Tagesreport", "Angle-Bilanz", "Historie", "Kampagnen-Board", "Creative-Matrix", "Seiten-Analyse"],
  en: ["Daily report", "Angle balance", "History", "Campaign board", "Creative matrix", "Page analysis"],
};

/* Die mutige Stelle der Seite: Kern unten, Oberfläche oben, ein Schalter zeigt beide Wege. */
export function PlattformSection() {
  const t = useT();
  const s = plattformStrings.plattform;
  const [modus, setModus] = useState<Modus>("web");
  const { lang } = useLanguage();

  const kern = [s.kernMeta, s.kernShopify, s.kernImport, s.kernGewinn, s.kernGedaechtnis, s.kernBetrieb];
  const fakten = [
    [s.fakt1Titel, s.fakt1Text],
    [s.fakt2Titel, s.fakt2Text],
    [s.fakt3Titel, s.fakt3Text],
  ] as const;

  return (
    <section id="plattform" className="relative scroll-mt-16 px-4 py-16 sm:px-6 sm:py-28">
      <div className="zv-plattform relative mx-auto max-w-7xl overflow-hidden rounded-[28px] bg-[#0b0f17] px-5 py-12 text-white sm:px-10 sm:py-16 lg:px-14 lg:py-20">
        <div className="relative grid gap-12 lg:grid-cols-[0.85fr_1.15fr] lg:gap-16">
          <div>
            <h2 className="text-3xl font-semibold leading-[1.1] tracking-tight sm:text-5xl lg:text-[3.4rem]">
              <span className="block text-white">{t(s.headlineLine1)}</span>
              <span className="block text-slate-400">{t(s.headlineLine2)}</span>
            </h2>
            <p className="mt-6 max-w-md text-[16px] leading-relaxed text-slate-400 sm:text-[17px]">{t(s.body)}</p>

            <p id="zv-modus-label" className="mt-10 text-[13px] font-medium text-slate-400">
              {t(s.schalterLabel)}
            </p>
            <div
              role="radiogroup"
              aria-labelledby="zv-modus-label"
              className="mt-3 inline-flex rounded-full border border-white/10 bg-white/[0.04] p-1"
            >
              {(["web", "code"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={modus === m}
                  onClick={() => setModus(m)}
                  className={`min-h-11 rounded-full px-5 text-[14px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 motion-reduce:transition-none ${
                    modus === m ? "bg-white text-slate-900" : "text-slate-300 hover:text-white"
                  }`}
                >
                  {m === "web" ? t(s.schalterWeb) : t(s.schalterCode)}
                </button>
              ))}
            </div>

            <dl className="mt-12 divide-y divide-white/10 border-y border-white/10">
              {fakten.map(([titel, text]) => (
                <div key={titel.de} className="grid gap-1 py-4 sm:grid-cols-[9rem_1fr] sm:gap-6">
                  <dt className="text-[14px] font-semibold text-white">{t(titel)}</dt>
                  <dd className="text-[14px] leading-relaxed text-slate-400">{t(text)}</dd>
                </div>
              ))}
            </dl>
          </div>

          {/* Schichten-Diagramm */}
          <div className="min-w-0" aria-live="polite">
            <EbenenKopf titel={t(s.ebeneOberflaeche)} wer={t(s.duBestimmst)} />
            <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_11rem]">
              {modus === "web" ? (
                <div key="web" className="zv-einblenden rounded-2xl border border-white/10 bg-white/[0.04] p-4">
                  <Adresse text={t(s.webAdresse)} />
                  <p className="mt-4 text-[15px] font-semibold text-white">{t(s.webTitel)}</p>
                  <p className="mt-1 text-[13px] leading-relaxed text-slate-400">{t(s.webText)}</p>
                  <ul className="mt-4 flex flex-wrap gap-1.5">
                    {ANSICHTEN[lang].map((a) => (
                      <li key={a} className="rounded-md bg-white/[0.06] px-2 py-1 text-[12px] text-slate-300">
                        {a}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <div key="code" className="zv-einblenden rounded-2xl border border-orange-400/40 bg-orange-400/[0.06] p-4">
                  <Adresse text={t(s.codeAdresse)} />
                  <p className="mt-4 text-[15px] font-semibold text-white">{t(s.codeTitel)}</p>
                  <p className="mt-1 text-[13px] leading-relaxed text-slate-400">{t(s.codeText)}</p>
                  <ul className="mt-4 space-y-1 font-mono text-[12px] leading-5 text-slate-400">
                    <li>CLAUDE.md</li>
                    <li>app/tagesreport/page.tsx</li>
                    <li>app/angles/page.tsx</li>
                    <li className="flex flex-wrap items-center gap-2 text-orange-300">
                      app/creator/page.tsx
                      <span className="rounded bg-orange-400/15 px-1.5 font-sans text-[11px] font-medium text-orange-200">
                        {t(s.neuVonClaude)}
                      </span>
                    </li>
                    <li>package.json · @zovany/sdk · @zovany/ui</li>
                  </ul>
                </div>
              )}
              <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
                <p className="font-mono text-[12px] text-slate-500">Claude</p>
                <p className="mt-4 text-[15px] font-semibold text-white">{t(s.agentTitel)}</p>
                <p className="mt-1 text-[13px] leading-relaxed text-slate-400">{t(s.agentText)}</p>
              </div>
            </div>

            <Leitung text={t(s.leitung)} />

            <EbenenKopf titel={t(s.ebeneKern)} wer={t(s.wirBetreiben)} />
            <div className="mt-3 rounded-2xl border border-white/15 bg-white/[0.07] p-4 sm:p-5">
              <ul className="grid gap-x-6 gap-y-2.5 sm:grid-cols-2">
                {kern.map((k) => (
                  <li key={k.de} className="flex gap-2.5 text-[13px] leading-snug text-slate-200">
                    <span className="mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full bg-orange-400" aria-hidden />
                    {t(k)}
                  </li>
                ))}
              </ul>
            </div>

            <Leitung />

            <EbenenKopf titel={t(s.ebeneQuellen)} />
            <ul className="mt-3 flex flex-wrap gap-2">
              {QUELLEN.map((q) => (
                <li key={q} className="rounded-full border border-white/10 px-3 py-1.5 text-[12px] font-medium text-slate-300">
                  {q}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}

function EbenenKopf({ titel, wer }: { titel: string; wer?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <p className="text-[13px] font-semibold text-white">{titel}</p>
      {wer && <p className="text-[12px] text-slate-500">{wer}</p>}
    </div>
  );
}

function Adresse({ text }: { text: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="flex gap-1" aria-hidden>
        <span className="h-2 w-2 rounded-full bg-white/15" />
        <span className="h-2 w-2 rounded-full bg-white/15" />
        <span className="h-2 w-2 rounded-full bg-white/15" />
      </span>
      <span className="truncate rounded-md bg-white/[0.06] px-2 py-0.5 font-mono text-[11px] text-slate-400">{text}</span>
    </div>
  );
}

function Leitung({ text }: { text?: string }) {
  return (
    <div className="relative flex min-h-12 items-center py-3 pl-6">
      <span className="absolute bottom-0 left-[11px] top-0 w-px border-l border-dashed border-white/20" aria-hidden />
      {text && <span className="font-mono text-[11px] leading-snug text-slate-500">{text}</span>}
    </div>
  );
}
