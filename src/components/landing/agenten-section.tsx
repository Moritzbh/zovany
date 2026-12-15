"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { useScrollReveal } from "./use-scroll-reveal";
import { landingStrings } from "@/lib/landing-i18n";
import { useLanguage, useT } from "./language-context";
import { AgentSitzung } from "./vorschau/agent-sitzung";

const ADRESSE = "http://127.0.0.1:3194/api/mcp";

export function AgentenSection() {
  const ref = useScrollReveal();
  const t = useT();
  const { lang } = useLanguage();
  const [kopiert, setKopiert] = useState(false);
  const s = landingStrings.agenten;

  async function kopieren() {
    try {
      await navigator.clipboard.writeText(ADRESSE);
      setKopiert(true);
      setTimeout(() => setKopiert(false), 2000);
    } catch {
      // Zwischenablage gesperrt: die Adresse steht sichtbar daneben
    }
  }

  const punkte = [
    { titel: t(s.punkt1Titel), text: t(s.punkt1Text) },
    { titel: t(s.punkt2Titel), text: t(s.punkt2Text) },
    { titel: t(s.punkt3Titel), text: t(s.punkt3Text) },
  ];

  return (
    <section id="agenten" className="relative overflow-hidden py-20 sm:py-40" ref={ref}>
      <div className="absolute inset-0 bg-gradient-to-b from-transparent via-slate-50/60 to-transparent" />

      <div className="relative mx-auto max-w-6xl px-6">
        <div className="grid gap-12 lg:grid-cols-[1fr_1.1fr] lg:items-start lg:gap-16">
          <div>
            <h2 className="reveal text-2xl font-bold tracking-tight text-slate-900 sm:text-4xl sm:leading-[1.15] md:text-[3.25rem]">
              {t(s.headlineLine1)}
              <span className="text-gradient-hero-warm">{t(s.headlineLine2)}</span>
            </h2>
            <p className="reveal reveal-delay-1 mt-6 max-w-lg text-lg leading-relaxed text-slate-500">{t(s.body)}</p>

            <dl className="reveal reveal-delay-2 mt-10 space-y-6 border-t border-slate-200 pt-8">
              {punkte.map((p) => (
                <div key={p.titel}>
                  <dt className="text-[15px] font-semibold text-slate-900">{p.titel}</dt>
                  <dd className="mt-1 max-w-lg text-[15px] leading-relaxed text-slate-500">{p.text}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="reveal-right reveal-delay-2 min-w-0">
            <AgentSitzung sprache={lang} titel={t(s.sitzungTitel)} />
            <p className="mt-3 text-[12px] text-slate-400">{t(s.sitzungHinweis)}</p>

            <div className="mt-8">
              <p className="text-[13px] font-medium text-slate-600">{t(s.adresseLabel)}</p>
              <div className="mt-2 flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-1.5 pl-4 shadow-sm">
                <code className="min-w-0 flex-1 truncate font-mono text-[13px] text-slate-800">{ADRESSE}</code>
                <button
                  type="button"
                  onClick={kopieren}
                  className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg bg-slate-900 px-4 text-[13px] font-semibold text-white transition-colors hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 focus-visible:ring-offset-2"
                >
                  {kopiert ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  <span aria-live="polite">{kopiert ? t(s.kopiert) : t(s.kopieren)}</span>
                </button>
              </div>
              <p className="mt-3 text-[13px] leading-relaxed text-slate-500">{t(s.clients)}</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
