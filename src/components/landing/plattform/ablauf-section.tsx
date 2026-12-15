"use client";

import { useEffect, useRef, useState } from "react";
import { Link2 } from "lucide-react";
import { plattformStrings } from "@/lib/landing-plattform-i18n";
import { useLanguage, useT } from "../language-context";
import "./plattform.css";

type Zeile = { art: "befehl" | "eingabe" | "ok" | "info" | "datei"; text: string };

/* Beispielzahlen der erfundenen Brand Nordhain, DB2 in Euro über 30 Tage */
const CREATOR = [
  { name: "Lena K.", anzeigen: 3, db2: 1240, beste: { de: "NH-01 · 3 Uhr nachts wach", en: "NH-01 · 3 a.m. Awake again." } },
  { name: "Jonas R.", anzeigen: 2, db2: 610, beste: { de: "NH-04 · 6 Wochen durchgeschlafen", en: "NH-04 · 6 weeks of sleeping through." } },
  { name: "Mira S.", anzeigen: 2, db2: 180, beste: { de: "NH-07 · Abendroutine", en: "NH-07 · Evening routine" } },
  { name: "Tom B.", anzeigen: 1, db2: -95, beste: { de: "NH-09 · Kissen-Test", en: "NH-09 · Pillow test" } },
];

/* Vier Schritte vom Code holen bis zum geteilten Link; das Terminal wächst mit jedem Schritt */
export function AblaufSection() {
  const t = useT();
  const { lang } = useLanguage();
  const s = plattformStrings.ablauf;
  const [aktiv, setAktiv] = useState(0);
  const terminalRef = useRef<HTMLDivElement>(null);

  // Neue Zeilen unten sichtbar halten, ohne die Seite zu scrollen
  useEffect(() => {
    const el = terminalRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [aktiv]);

  const schritte: { titel: string; text: string; zeilen: Zeile[] }[] = [
    {
      titel: t(s.schritt1Titel),
      text: t(s.schritt1Text),
      zeilen: [
        { art: "befehl", text: "npx zovany create nordhain" },
        { art: "ok", text: t(s.out1a) },
        { art: "ok", text: t(s.out1b) },
        { art: "ok", text: t(s.out1c) },
      ],
    },
    {
      titel: t(s.schritt2Titel),
      text: t(s.schritt2Text),
      zeilen: [
        { art: "befehl", text: "cd nordhain-zovany && npm run dev" },
        { art: "info", text: t(s.out2a) },
        { art: "ok", text: t(s.out2b) },
      ],
    },
    {
      titel: t(s.schritt3Titel),
      text: t(s.schritt3Text),
      zeilen: [
        { art: "befehl", text: "claude" },
        { art: "eingabe", text: t(s.prompt) },
        { art: "info", text: `● ${t(s.out3a)}` },
        { art: "info", text: `● ${t(s.out3b)}` },
        { art: "datei", text: t(s.out3c) },
        { art: "datei", text: t(s.out3d) },
      ],
    },
    {
      titel: t(s.schritt4Titel),
      text: t(s.schritt4Text),
      zeilen: [
        { art: "befehl", text: "git push" },
        { art: "info", text: t(s.out4a) },
        { art: "ok", text: t(s.out4b) },
        { art: "ok", text: t(s.out4c) },
      ],
    },
  ];

  const zeilen = schritte.slice(0, aktiv + 1).flatMap((x) => x.zeilen);
  const euro = (n: number) =>
    new Intl.NumberFormat(lang === "de" ? "de-DE" : "en-GB", {
      style: "currency",
      currency: "EUR",
      maximumFractionDigits: 0,
    }).format(n);

  const adresse = aktiv < 1 ? null : aktiv < 3 ? `localhost:3000${aktiv === 2 ? "/creator" : ""}` : "nordhain.zovany.app/creator";

  return (
    <section id="code" className="relative scroll-mt-16 px-4 py-16 sm:px-6 sm:py-28">
      <div className="mx-auto grid max-w-6xl gap-12 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
        <div>
          <h2 className="text-3xl font-semibold leading-[1.1] tracking-tight sm:text-[2.75rem]">
            <span className="block text-slate-900">{t(s.headlineLine1)}</span>
            <span className="block text-slate-400">{t(s.headlineLine2)}</span>
          </h2>
          <p className="mt-6 text-[16px] leading-relaxed text-slate-500">{t(s.body)}</p>

          <ol className="mt-10 border-t border-slate-200">
            {schritte.map((x, i) => {
              const an = i === aktiv;
              return (
                <li key={i} className="border-b border-slate-200">
                  <button
                    type="button"
                    onClick={() => setAktiv(i)}
                    aria-expanded={an}
                    aria-controls="zv-ablauf-terminal"
                    className="flex min-h-14 w-full items-baseline gap-4 py-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
                  >
                    <span className={`font-mono text-[13px] ${an ? "text-orange-500" : "text-slate-400"}`}>0{i + 1}</span>
                    <span className="flex-1">
                      <span className={`block text-[17px] font-semibold ${an ? "text-slate-900" : "text-slate-500 hover:text-slate-800"}`}>
                        {x.titel}
                      </span>
                      {an && <span className="mt-2 block text-[15px] leading-relaxed text-slate-500">{x.text}</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>

        <div className="min-w-0 lg:pt-2">
          {/* Terminal */}
          <div
            id="zv-ablauf-terminal"
            className="overflow-hidden rounded-2xl bg-[#0b0f17] shadow-[0_24px_60px_-24px_rgba(15,23,42,0.45)]"
          >
            <div className="flex items-center gap-2 border-b border-white/10 px-4 py-3">
              <span className="flex gap-1.5" aria-hidden>
                <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
                <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
                <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
              </span>
              <span className="ml-2 font-mono text-[11px] text-slate-500">{t(s.terminal)} · nordhain-zovany</span>
            </div>
            <div ref={terminalRef} className="h-[19rem] space-y-1 overflow-auto p-5 font-mono text-[12.5px] leading-6 sm:text-[13px]">
              {zeilen.map((z, i) => (
                <TerminalZeile key={`${aktiv}-${i}`} zeile={z} />
              ))}
              <p>
                <span className="text-slate-500">$ </span>
                <span className="zv-terminal-cursor" aria-hidden />
              </p>
            </div>
          </div>

          {/* Ergebnis */}
          <div className="mt-4 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_12px_32px_-12px_rgba(15,23,42,0.12)]">
            <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-2.5">
              <span className="flex gap-1" aria-hidden>
                <span className="h-2 w-2 rounded-full bg-slate-200" />
                <span className="h-2 w-2 rounded-full bg-slate-200" />
                <span className="h-2 w-2 rounded-full bg-slate-200" />
              </span>
              <span className="truncate rounded-md bg-slate-50 px-2 py-0.5 font-mono text-[11px] text-slate-500">
                {adresse ?? "github.com/nordhain/nordhain-zovany"}
              </span>
            </div>

            {aktiv === 0 && (
              <ul key="repo" className="zv-einblenden divide-y divide-slate-100 font-mono text-[12.5px] text-slate-600">
                {["CLAUDE.md", ".env.local", "app/", "components/", "package.json"].map((d) => (
                  <li key={d} className="px-4 py-2.5">
                    {d}
                  </li>
                ))}
              </ul>
            )}

            {aktiv === 1 && (
              <div key="lokal" className="zv-einblenden grid grid-cols-2 gap-px bg-slate-100 sm:grid-cols-4">
                {[
                  [t({ en: "CM2 Meta, yesterday", de: "DB2 Meta, gestern" }), euro(140)],
                  [t({ en: "Meta spend", de: "Meta-Spend" }), euro(380)],
                  [t({ en: "Conversions", de: "Käufe" }), "16"],
                  [t({ en: "True ROAS", de: "Echter ROAS" }), lang === "de" ? "2,61" : "2.61"],
                ].map(([k, v]) => (
                  <div key={k} className="bg-white px-4 py-4">
                    <p className="text-[12px] text-slate-500">{k}</p>
                    <p className="mt-1 text-[20px] font-semibold tabular-nums text-slate-900">{v}</p>
                  </div>
                ))}
              </div>
            )}

            {aktiv >= 2 && (
              <div key="creator" className="zv-einblenden p-4 sm:p-5">
                <p className="text-[15px] font-semibold text-slate-900">{t(s.ergebnisTitel)}</p>
                <p className="mt-0.5 text-[13px] text-slate-500">{t(s.ergebnisFrage)}</p>
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full min-w-[30rem] text-left text-[13px]">
                    <thead>
                      <tr className="border-b border-slate-200 text-[12px] text-slate-500">
                        <th scope="col" className="py-2 pr-3 font-medium">{t(s.spalteCreator)}</th>
                        <th scope="col" className="py-2 pr-3 text-right font-medium">{t(s.spalteAnzeigen)}</th>
                        <th scope="col" className="py-2 pr-3 text-right font-medium">{t(s.spalteDb2)}</th>
                        <th scope="col" className="py-2 font-medium">{t(s.spalteBeste)}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {CREATOR.map((c) => (
                        <tr key={c.name} className="border-b border-slate-100 last:border-0">
                          <th scope="row" className="py-2.5 pr-3 font-medium text-slate-900">{c.name}</th>
                          <td className="py-2.5 pr-3 text-right tabular-nums text-slate-600">{c.anzeigen}</td>
                          <td className={`py-2.5 pr-3 text-right font-semibold tabular-nums ${c.db2 < 0 ? "text-rose-600" : "text-emerald-700"}`}>
                            {euro(c.db2)}
                          </td>
                          <td className="py-2.5 text-slate-600">{t(c.beste)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {aktiv === 3 && (
                  <div className="zv-einblenden mt-4 flex items-start gap-3 rounded-xl bg-slate-900 px-4 py-3 text-white">
                    <Link2 className="mt-0.5 h-4 w-4 shrink-0 text-orange-300" aria-hidden />
                    <div>
                      <p className="text-[13px] font-semibold">{t(s.teilenTitel)}</p>
                      <p className="text-[12px] text-slate-400">{t(s.teilenText)}</p>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
          <p className="mt-3 text-[12px] text-slate-400">{t(s.hinweis)}</p>
        </div>
      </div>
    </section>
  );
}

function TerminalZeile({ zeile }: { zeile: Zeile }) {
  switch (zeile.art) {
    case "befehl":
      return (
        <p className="pt-2 text-white first:pt-0">
          <span className="text-slate-500">$ </span>
          {zeile.text}
        </p>
      );
    case "eingabe":
      return (
        <p className="whitespace-pre-wrap text-orange-300">
          <span className="text-slate-500">&gt; </span>
          {zeile.text}
        </p>
      );
    case "ok":
      return <p className="text-emerald-400">{zeile.text}</p>;
    case "datei":
      return <p className="text-sky-300">{zeile.text}</p>;
    default:
      return <p className="text-slate-400">{zeile.text}</p>;
  }
}
