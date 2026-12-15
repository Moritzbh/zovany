"use client";

/**
 * KAMPAGNEN-BOARD · Struktur: A/B-Test einer Kampagne. Die Varianten stehen untereinander, je Zeile was sich
 * unterscheidet (Zielseite mit Funnel oder Hook), dann die Zahlen im Zeitraum der Seite nebeneinander. Oben das Creative,
 * rechts der Stand (vorne erst ab genug Käufen, sonst „noch offen“).
 */

import { createContext, useContext } from "react";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";
import type { FunnelAnsicht } from "@/types/kampagnen-board";
import { geld, spanne } from "../format";
import { eintragKeys, funnelFuer } from "../funnel";
import { useBoard } from "../kontext";
import { SeitenBild } from "../funnel";
import { einzelEintrag, kurzUrl, zitat } from "../whiteboard/eintraege";
import { zielArt } from "./auswahl";
import type { AbTest, TestVariante } from "./tests";

const TestKontext = createContext<Map<string, { test: AbTest; buchstabe: string }>>(new Map());
export const TestJeAnzeige = TestKontext.Provider;
export function useTestFuer(key: string) {
  return useContext(TestKontext).get(key) ?? null;
}

export const TEST_NAME = { funnel: "Funnel-Test", copy: "Copy-Test" } as const;
const TEST_ERKLAERUNG = { funnel: "gleiche Anzeige, verschiedene Zielseiten", copy: "gleiches Creative und gleiche Zielseite, anderer Text" } as const;

const prozent = (x: number | null) => (x === null ? "keine Klicks" : `${(x * 100).toLocaleString("de-DE", { maximumFractionDigits: 2 })} %`);

function erstesSatz(text: string | null | undefined): string | null {
  const t = (text ?? "").trim();
  if (!t) return null;
  return t.split(/\n|(?<=[.!?])\s/)[0].slice(0, 120);
}

export function TestBlock({
  t,
  onAnzeige,
  onFunnel,
}: {
  t: AbTest;
  onAnzeige: (key: string, liste: string[]) => void;
  onFunnel: (f: FunnelAnsicht) => void;
}) {
  const { ansicht, waehrung, zielCpaKonto } = useBoard();
  const v0 = t.vertreter;
  const alleKeys = t.varianten.flatMap((v) => v.anzeigen.map((a) => a.key));
  const tage = t.varianten.flatMap((v) => [v.von, v.bis]).filter((x): x is string => !!x).sort();
  const laufzeit = tage.length ? `gesamte Laufzeit ${spanne(tage[0], tage.at(-1))}` : "gesamte Laufzeit";

  return (
    <section aria-label={`${TEST_NAME[t.art]} ${v0.name}`} className="mb-3 ml-5 rounded-lg border border-slate-200">
      <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-slate-100 px-3 py-2">
        <p className="text-sm">
          <span className="font-semibold text-slate-900">{TEST_NAME[t.art]}</span>
          <span className="text-slate-500"> · {TEST_ERKLAERUNG[t.art]}</span>
        </p>
        <p className="text-xs text-slate-500">
          Zahlen über die {laufzeit} · <span className={cn(t.stand.art === "vorne" && "font-medium text-emerald-700")}>{t.stand.text}</span>
        </p>
      </header>
      <div className="flex flex-col gap-3 p-3 sm:flex-row">
        <button type="button" onClick={() => onAnzeige(v0.key, alleKeys)} className="flex shrink-0 gap-3 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 sm:w-36 sm:flex-col">
          <SeitenBild url={v0.bildUrl} alt={`Creative ${v0.name}`} className="h-24 w-20 shrink-0 rounded border border-slate-200 sm:h-auto sm:w-full sm:aspect-[4/5]" />
          {t.art === "funnel" && v0.hook && <span className="line-clamp-3 text-xs font-medium text-slate-800">{zitat(v0.hook)}</span>}
        </button>
        <ol className="min-w-0 flex-1 divide-y divide-slate-100">
          {t.varianten.map((v) => (
            <VarianteZeile key={v.buchstabe} t={t} v={v} fuehrt={t.stand.buchstabe === v.buchstabe} onAnzeige={() => onAnzeige(v.anzeigen[0].key, alleKeys)} onFunnel={onFunnel} funnels={ansicht.funnels} waehrung={waehrung} zielCpa={zielCpaKonto} />
          ))}
        </ol>
      </div>
    </section>
  );
}

function VarianteZeile({
  t,
  v,
  fuehrt,
  onAnzeige,
  onFunnel,
  funnels,
  waehrung,
  zielCpa,
}: {
  t: AbTest;
  v: TestVariante;
  fuehrt: boolean;
  onAnzeige: () => void;
  onFunnel: (f: FunnelAnsicht) => void;
  funnels: FunnelAnsicht[];
  waehrung: string | null;
  zielCpa: number | null;
}) {
  const a = v.anzeigen[0];
  const ziel = a.meta?.linkUrl ?? a.zielseite?.url ?? null;
  const f = funnelFuer(funnels, v.anzeigen.flatMap((x) => eintragKeys(einzelEintrag(x, null, null))), ziel);
  const stufen = f ? [{ id: "ziel", label: f.durchlauf?.ziel ?? zielArt(f.url), bildUrl: f.screenshotUrl }, ...f.schritte] : [];
  const cpaTon = v.cpa !== null && zielCpa !== null ? (v.cpa <= zielCpa ? "text-emerald-700" : "text-red-700") : "";
  const namen = v.anzeigen.map((x) => x.kennung || x.name).join(", ");

  return (
    <li className={cn("grid gap-x-4 gap-y-2 py-2.5 lg:grid-cols-[minmax(0,1fr)_minmax(0,auto)] lg:items-center", fuehrt && "bg-emerald-50/60")}>
      <div className="flex min-w-0 items-start gap-3">
        <span className={cn("flex size-6 shrink-0 items-center justify-center rounded text-xs font-semibold", fuehrt ? "bg-emerald-700 text-white" : "bg-slate-900 text-white")}>{v.buchstabe}</span>
        <div className="min-w-0">
          <button type="button" onClick={onAnzeige} className="block max-w-full truncate text-left text-sm font-medium text-slate-900 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500">
            {t.art === "funnel" ? (f ? `${f.durchlauf?.ziel ?? zielArt(f.url)} · ${f.label}` : kurzUrl(ziel)) : zitat(a.hook || erstesSatz(a.primaryText) || a.headline || a.name)}
          </button>
          <span className="block truncate text-[11px] text-slate-500" title={namen}>
            {namen}
            {v.anzeigen.length > 1 && ` (${v.anzeigen.length} Anzeigen)`}
            {v.von && ` · läuft ${spanne(v.von, v.bis)}`}
          </span>
          {t.art === "funnel" && f && (
            <button type="button" onClick={() => onFunnel(f)} aria-label={`Funnel ${f.label} öffnen`} className="mt-1.5 flex max-w-full items-center gap-1 overflow-x-auto rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500">
              {stufen.map((s, i) => (
                <span key={s.id} className="flex shrink-0 items-center gap-1">
                  {i > 0 && <ArrowRight className="size-3 text-slate-400" aria-hidden />}
                  <span className="flex flex-col items-center">
                    <SeitenBild url={s.bildUrl} alt="" className="h-16 w-9 rounded border border-slate-200" />
                    <span className="mt-0.5 max-w-14 truncate text-[10px] text-slate-500">{s.label.replace(/ \(Seitenleiste\)/, "")}</span>
                  </span>
                </span>
              ))}
            </button>
          )}
        </div>
      </div>
      <dl className="grid grid-cols-3 gap-x-4 gap-y-1.5 pl-9 text-right text-xs tabular-nums sm:grid-cols-6 lg:pl-0">
        <Zahl label="Spend" wert={geld(v.spend, waehrung, 0) ?? "0"} />
        <Zahl label="Klicks" wert={v.linkClicks.toLocaleString("de-DE")} />
        <Zahl label="Klick zu Kauf" wert={prozent(v.klickZuKauf)} stark={t.art === "funnel"} />
        <Zahl label="Käufe" wert={String(v.kaeufe)} />
        <Zahl label="CPA" wert={v.cpa !== null ? geld(v.cpa, waehrung, 0) ?? "" : v.spend > 0 ? "kein Kauf" : "keine Daten"} className={cpaTon} stark={t.art === "copy"} />
        <Zahl label="ROAS" wert={v.spend > 0 ? (v.umsatz / v.spend).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "keine Daten"} />
      </dl>
    </li>
  );
}

function Zahl({ label, wert, className, stark }: { label: string; wert: string; className?: string; stark?: boolean }) {
  return (
    <div className="min-w-0 sm:min-w-[4.5rem]">
      <dt className="text-[10px] text-slate-500">{label}</dt>
      <dd className={cn("text-slate-800", stark && "font-semibold", className)}>{wert}</dd>
    </div>
  );
}
