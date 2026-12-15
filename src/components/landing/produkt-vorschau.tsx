"use client";

import { useEffect, useRef, useState } from "react";
import { landingStrings } from "@/lib/landing-i18n";
import { useLanguage, useT } from "./language-context";
import { SpracheKontext } from "./vorschau/sprache";
import { AppFenster, VORSCHAU_SEITEN, type VorschauSeite } from "./vorschau/app-fenster";

/*
 * Vorschau der Software im Hero: Reiter oben, darunter das App-Fenster mit Beispieldaten.
 * Das Fenster hat eine feste Entwurfsgröße und wird auf die verfügbare Breite skaliert.
 * Unter 900 px fällt die Seitenleiste weg (die Reiter übernehmen), unter dem Mindestmaßstab wird seitlich gescrollt.
 */

const HOEHE = 740;
const MIN_MASSSTAB = 0.58;

const v = landingStrings.vorschau;
const TEXTE: Record<VorschauSeite, { tab: { en: string; de: string }; frage: { en: string; de: string } }> = {
  tagesreport: { tab: v.tabTagesreport, frage: v.frageTagesreport },
  angles: { tab: v.tabAngles, frage: v.frageAngles },
  historie: { tab: v.tabHistorie, frage: v.frageHistorie },
  board: { tab: v.tabBoard, frage: v.frageBoard },
  matrix: { tab: v.tabMatrix, frage: v.frageMatrix },
  seiten: { tab: v.tabSeiten, frage: v.frageSeiten },
};

export function ProduktVorschau() {
  const t = useT();
  const { lang } = useLanguage();
  const [seite, setSeite] = useState<VorschauSeite>("tagesreport");
  const [breite, setBreite] = useState(0);
  const huelle = useRef<HTMLDivElement>(null);
  const tabs = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = huelle.current;
    if (!el) return;
    const messen = () => setBreite(el.clientWidth);
    messen();
    const ro = new ResizeObserver(messen);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const schmal = breite > 0 && breite < 900;
  const entwurf = schmal ? 760 : 1200;
  const massstab = breite > 0 ? Math.max(breite / entwurf, MIN_MASSSTAB) : 1;

  function taste(e: React.KeyboardEvent) {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const i = VORSCHAU_SEITEN.indexOf(seite);
    const n = VORSCHAU_SEITEN.length;
    const ziel = VORSCHAU_SEITEN[(i + (e.key === "ArrowRight" ? 1 : n - 1)) % n];
    setSeite(ziel);
    tabs.current?.querySelector<HTMLButtonElement>(`[data-seite="${ziel}"]`)?.focus();
  }

  return (
    <div id="produkt" className="animate-lp-fade-in-up animation-delay-700 relative scroll-mt-28">
      {/* Reiter */}
      <div className="-mx-6 overflow-x-auto px-6 scrollbar-hide sm:mx-0 sm:px-0">
        <div
          ref={tabs}
          role="tablist"
          aria-label={t(v.tabsLabel)}
          onKeyDown={taste}
          className="mx-auto flex w-max items-center gap-1 rounded-full border border-slate-200/80 bg-white/80 p-1 shadow-sm backdrop-blur"
        >
          {VORSCHAU_SEITEN.map((s) => {
            const an = s === seite;
            return (
              <button
                key={s}
                type="button"
                role="tab"
                data-seite={s}
                aria-selected={an}
                aria-controls="produkt-fenster"
                tabIndex={an ? 0 : -1}
                onClick={() => setSeite(s)}
                className={`min-h-11 whitespace-nowrap rounded-full px-4 text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 sm:px-5 sm:text-sm ${
                  an ? "bg-slate-900 text-white" : "text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                }`}
              >
                {t(TEXTE[s].tab)}
              </button>
            );
          })}
        </div>
      </div>

      {/* Frage der Seite */}
      <p className="mx-auto mt-5 max-w-xl text-center text-[15px] font-medium leading-relaxed text-slate-600 sm:min-h-0 min-h-[3.25rem]">
        {t(TEXTE[seite].frage)}
      </p>

      {/* Fenster */}
      <div className="relative mt-6 rounded-[1.25rem] border border-slate-200/70 bg-slate-100/70 p-1.5 sm:rounded-[1.75rem] sm:p-3">
        <div className="overflow-hidden rounded-[0.9rem] border border-slate-200 bg-white shadow-2xl shadow-slate-300/40 sm:rounded-[1.25rem]">
          <div className="hidden items-center gap-3 border-b border-slate-100 bg-slate-50/80 px-5 py-2.5 sm:flex">
            <div className="flex gap-1.5" aria-hidden>
              <div className="h-2.5 w-2.5 rounded-full bg-slate-200" />
              <div className="h-2.5 w-2.5 rounded-full bg-slate-200" />
              <div className="h-2.5 w-2.5 rounded-full bg-slate-200" />
            </div>
            <div className="flex flex-1 justify-center">
              <div className="min-w-[260px] rounded-lg border border-slate-200 bg-white px-4 py-1 text-center text-[11px] text-slate-400">
                app.example.invalid
              </div>
            </div>
            <div className="w-12" />
          </div>
          <div
            ref={huelle}
            id="produkt-fenster"
            role="tabpanel"
            aria-label={t(TEXTE[seite].tab)}
            className="overflow-x-auto overflow-y-hidden"
            style={{ height: breite > 0 ? HOEHE * massstab : undefined, aspectRatio: breite > 0 ? undefined : "1200 / 740" }}
          >
            {breite > 0 && (
              <div style={{ width: entwurf * massstab, height: HOEHE * massstab, overflow: "clip" }}>
                <SpracheKontext.Provider value={lang}>
                  <AppFenster
                    key={seite}
                    seite={seite}
                    onSeite={setSeite}
                    schmal={schmal}
                    style={{ transform: `scale(${massstab})`, transformOrigin: "0 0" }}
                  />
                </SpracheKontext.Provider>
              </div>
            )}
          </div>
        </div>
      </div>

      <p className="mt-4 text-center text-[12px] text-slate-400">{t(v.hinweis)}</p>
    </div>
  );
}
