"use client";

/**
 * KAMPAGNEN-BOARD · Reiter Funnels: jede Zielseite, die je beworben wurde (auch alte Advertorials und Presale-Seiten),
 * mit dem Weg bis zum Checkout und dem Ergebnis über die ganze Laufzeit ihrer Anzeigen.
 *
 * Frage: Welche Funnels haben wir schon getestet, und was hat getragen? Oben die Antwort in einem Satz, darunter eine
 * Zeile je Funnel (Media-Buyer-Tabelle: Zahlen rechtsbündig, Farbe nur am CPA gegen den Ziel-CPA). Klick öffnet den
 * Funnel groß mit allen Seiten.
 */

import { useMemo, useState } from "react";
import { ArrowUpDown } from "lucide-react";
import { cn } from "@/lib/utils";
import type { FunnelAnsicht } from "@/types/kampagnen-board";
import { geld, kaeufe as kaeufeText, spanne } from "../format";
import { useBoard } from "../kontext";
import { SeitenBild } from "../funnel";
import { funnelZaehler, kurzUrl } from "../whiteboard/eintraege";
import { zielArt } from "./auswahl";

type Stand = "live" | "getestet" | "geplant";
type Filter = "alle" | Stand;
type Sortierung = "spend" | "cpa" | "neu";

function standVon(f: FunnelAnsicht): Stand {
  if (f.anzeigen.some((a) => a.status === "live")) return "live";
  if (f.leistung || f.anzeigen.some((a) => a.status === "pausiert" || a.status === "archiviert")) return "getestet";
  return "geplant";
}

const STAND_TEXT: Record<Stand, string> = { live: "live", getestet: "getestet", geplant: "geplant" };
const STAND_PUNKT: Record<Stand, string> = { live: "bg-emerald-600", getestet: "bg-slate-400", geplant: "bg-amber-500" };

const prozent = (teil: number, ganz: number): string | null => (ganz > 0 ? `${((teil / ganz) * 100).toLocaleString("de-DE", { maximumFractionDigits: 1 })} %` : null);

export function FunnelListe({ funnels, onOeffnen }: { funnels: FunnelAnsicht[]; onOeffnen: (f: FunnelAnsicht) => void }) {
  const { waehrung, zielCpaKonto } = useBoard();
  const [filter, setFilter] = useState<Filter>("alle");
  const [art, setArt] = useState<string>("alle");
  const [sortierung, setSortierung] = useState<Sortierung>("spend");

  const zeilen = useMemo(() => funnels.filter((f) => f.anzeigen.length || f.leistung).map((f) => ({ f, stand: standVon(f), art: (f.durchlauf?.ziel ?? zielArt(f.url)) })), [funnels]);
  const arten = useMemo(() => [...new Set(zeilen.map((z) => z.art))], [zeilen]);
  const gezeigt = useMemo(() => {
    const liste = zeilen.filter((z) => (filter === "alle" || z.stand === filter) && (art === "alle" || z.art === art));
    const cpa = (f: FunnelAnsicht) => f.leistung?.cpa ?? (f.leistung?.spend ? Number.POSITIVE_INFINITY : Number.NaN);
    return liste.sort((a, b) => {
      if (sortierung === "cpa") {
        const x = cpa(a.f);
        const y = cpa(b.f);
        if (Number.isNaN(x) !== Number.isNaN(y)) return Number.isNaN(x) ? 1 : -1;
        return x - y;
      }
      if (sortierung === "neu") return (b.f.leistung?.bis ?? "").localeCompare(a.f.leistung?.bis ?? "");
      return (b.stand === "live" ? 1 : 0) - (a.stand === "live" ? 1 : 0) || (b.f.leistung?.spend ?? 0) - (a.f.leistung?.spend ?? 0);
    });
  }, [zeilen, filter, art, sortierung]);

  const live = zeilen.filter((z) => z.stand === "live").length;
  const getestet = zeilen.filter((z) => z.stand === "getestet").length;
  const mitKauf = zeilen.filter((z) => z.f.leistung?.cpa != null && (z.f.leistung?.kaeufe ?? 0) >= 3);
  const bester = mitKauf.sort((a, b) => (a.f.leistung!.cpa ?? 0) - (b.f.leistung!.cpa ?? 0))[0] ?? null;

  if (!zeilen.length) return <p className="rounded-lg border border-dashed border-slate-300 px-6 py-10 text-center text-sm text-slate-600">Noch keine Zielseite beworben.</p>;

  const SEGMENT = "min-h-9 rounded-md px-3 text-[13px] font-medium text-slate-600 transition-colors hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 sm:min-h-8";

  return (
    <div>
      <p className="max-w-[75ch] text-[15px] text-slate-800">
        {zeilen.length} Funnels beworben, {live} davon live, {getestet} getestet und beendet.
        {bester && (
          <>
            {" "}
            Bester CPA mit mindestens drei Käufen: <span className="font-medium">{bester.f.label}</span> mit {geld(bester.f.leistung!.cpa, waehrung)}.
          </>
        )}
      </p>
      <p className="mt-1 text-xs text-slate-500">Zahlen über die ganze Laufzeit aller Anzeigen, die auf die Seite führen. Käufe und CPA im 7-Tage-Klickfenster laut Meta.</p>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <div role="radiogroup" aria-label="Stand" className="flex w-fit rounded-lg bg-slate-100 p-1">
          {(["alle", "live", "getestet", "geplant"] as const).map((w) => (
            <button key={w} type="button" role="radio" aria-checked={filter === w} onClick={() => setFilter(w)} className={cn(SEGMENT, filter === w && "bg-white text-slate-900 shadow-sm")}>
              {w === "alle" ? "Alle" : STAND_TEXT[w].replace(/^./, (c) => c.toUpperCase())}
            </button>
          ))}
        </div>
        <label className="sr-only" htmlFor="funnel-art">
          Art der Seite
        </label>
        <select id="funnel-art" value={art} onChange={(e) => setArt(e.target.value)} className="h-9 rounded-md border border-slate-200 bg-white px-2 text-[13px] text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400">
          <option value="alle">Alle Seitenarten</option>
          {arten.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => setSortierung((s) => (s === "spend" ? "cpa" : s === "cpa" ? "neu" : "spend"))}
          className="inline-flex h-9 items-center gap-1.5 rounded-md px-2 text-[13px] text-slate-600 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
        >
          <ArrowUpDown className="size-3.5" aria-hidden /> Sortiert nach {sortierung === "spend" ? "Spend" : sortierung === "cpa" ? "CPA" : "zuletzt beworben"}
        </button>
      </div>

      {/* Kopf der Tabelle, nur breit */}
      <div className="mt-5 hidden grid-cols-[minmax(0,1fr)_6rem_7.5rem_5.5rem_5.5rem_6rem_5.5rem] gap-4 border-b border-slate-200 pb-2 text-xs text-slate-500 lg:grid">
        <span>Funnel</span>
        <span>Stand</span>
        <span>Laufzeit</span>
        <span className="text-right">Spend</span>
        <span className="text-right">Käufe</span>
        <span className="text-right">CPA</span>
        <span className="text-right">Klick zu Kauf</span>
      </div>
      <ul className="divide-y divide-slate-200 border-b border-slate-200 lg:border-t-0">
        {gezeigt.map(({ f, stand, art: a }) => {
          const l = f.leistung;
          const cpaTon = l?.cpa != null && zielCpaKonto !== null ? (l.cpa <= zielCpaKonto ? "text-emerald-700" : "text-red-700") : l && !l.kaeufe && zielCpaKonto !== null && l.spend > zielCpaKonto ? "text-red-700" : "";
          const weg = [a, ...f.schritte.map((s) => s.label.replace(/ \(Seitenleiste\)/, ""))].join(" → ");
          const z = funnelZaehler(f.anzeigen);
          return (
            <li key={f.schluessel}>
              <button
                type="button"
                onClick={() => onOeffnen(f)}
                className="grid w-full grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-2 py-3 text-left transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-500 lg:grid-cols-[minmax(0,1fr)_6rem_7.5rem_5.5rem_5.5rem_6rem_5.5rem] lg:items-center lg:gap-4"
              >
                <span className="flex min-w-0 items-center gap-3">
                  <SeitenBild url={f.screenshotUrl} alt="" className="h-20 w-10 shrink-0 rounded border border-slate-200" />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-slate-900">{f.label}</span>
                    <span className="block truncate text-xs text-slate-500">{kurzUrl(f.url)}</span>
                    <span className="mt-0.5 block truncate text-xs text-slate-600" title={weg}>
                      {weg}
                    </span>
                    <span className="block text-[11px] text-slate-500">
                      {z.zahl} {z.text}
                    </span>
                  </span>
                </span>
                <span className="flex items-center gap-1.5 self-start text-xs text-slate-700 lg:self-center">
                  <span aria-hidden className={cn("size-2 rounded-full", STAND_PUNKT[stand])} />
                  {STAND_TEXT[stand]}
                </span>
                <span className="col-span-2 text-xs text-slate-600 lg:col-span-1">{l ? spanne(l.von, l.bis) : "ohne Spend"}</span>
                {/* Zahlen: schmal als eine Zeile, breit als Spalten */}
                <span className="col-span-2 flex flex-wrap gap-x-4 gap-y-0.5 text-xs tabular-nums text-slate-700 lg:contents">
                  <span className="lg:text-right lg:text-sm">
                    <span className="lg:hidden">Spend </span>
                    {l ? geld(l.spend, waehrung, 0) : "keine Daten"}
                  </span>
                  <span className="lg:text-right lg:text-sm">
                    <span className="lg:hidden">Käufe </span>
                    {l ? kaeufeText(l.kaeufe) : ""}
                  </span>
                  <span className={cn("font-medium lg:text-right lg:text-sm", cpaTon)}>
                    <span className="font-normal text-slate-700 lg:hidden">CPA </span>
                    {l ? (l.cpa != null ? geld(l.cpa, waehrung, 0) : l.spend > 0 ? "kein Kauf" : "") : ""}
                  </span>
                  <span className="lg:text-right lg:text-sm">
                    <span className="lg:hidden">Klick zu Kauf </span>
                    {l ? prozent(l.kaeufe, l.linkClicks) ?? "" : ""}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {!gezeigt.length && <p className="py-6 text-sm text-slate-500">Kein Funnel passt zu diesem Filter.</p>}
    </div>
  );
}
