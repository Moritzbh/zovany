"use client";

/** Diese Woche: Top 10 nach Ausgaben der letzten sieben Tage, Rangänderung zur Vorwoche, Wochen in den Top 10. */

import { ArrowDown, ArrowUp, Minus } from "lucide-react";
import { tabelle } from "@/components/app/baukasten";
import { int, type Geld } from "@/components/features/werkzeuge/format";
import { cn } from "@/lib/utils";
import type { LeaderboardZeile } from "@/types/creatives";
import { Vorschau } from "./teile";

const TREND: Record<LeaderboardZeile["trend"], string> = { steigt: "steigt", faellt: "fällt", stabil: "stabil", neu: "neu dabei" };

function Bewegung({ z }: { z: LeaderboardZeile }) {
  if (z.rangVorwoche === null) return <span className="text-[11px] font-medium text-slate-900">neu</span>;
  const d = z.rangVorwoche - z.rang;
  if (d === 0)
    return (
      <span>
        <Minus className="h-3 w-3 text-slate-400" aria-hidden />
        <span className="sr-only">Rang gleich</span>
      </span>
    );
  return (
    <span className={cn("inline-flex items-center gap-0.5 text-[11px] tabular-nums", d > 0 ? "text-emerald-700" : "text-red-600")}>
      {d > 0 ? <ArrowUp className="h-3 w-3" aria-hidden /> : <ArrowDown className="h-3 w-3" aria-hidden />}
      {Math.abs(d)}
      <span className="sr-only">{d > 0 ? " Plätze hoch" : " Plätze runter"}</span>
    </span>
  );
}

export function Leaderboard({ zeilen, geld, oeffenbar, onOeffnen }: {
  zeilen: LeaderboardZeile[];
  geld: Geld;
  /** Nur Creatives mit Ausgaben im gewählten Zeitraum haben ein Detail */
  oeffenbar: (key: string) => boolean;
  onOeffnen: (key: string) => void;
}) {
  if (!zeilen.length) return <p className="py-6 text-[13px] text-slate-500">In den letzten sieben Tagen hatte kein Creative Ausgaben.</p>;
  return (
    <div className={cn(tabelle.huelle, "relative")}>
      <table className={tabelle.tabelle}>
        <caption className="sr-only">Top 10 Creatives der letzten sieben Tage</caption>
        <thead className={tabelle.kopf}>
          <tr>
            <th scope="col" className={cn(tabelle.th, "w-10")}>Rang</th>
            <th scope="col" className={cn(tabelle.th, "w-12")}><span className="sr-only">Veränderung</span></th>
            <th scope="col" className={tabelle.th}>Creative</th>
            <th scope="col" className={tabelle.thZahl}>Ausgaben 7 Tage</th>
            <th scope="col" className={tabelle.thZahl}>Vorwoche</th>
            <th scope="col" className={tabelle.th}>Trend</th>
            <th scope="col" className={tabelle.thZahl}>Wochen in Top 10</th>
            <th scope="col" className={tabelle.thZahl}>CPA 7 Tage</th>
          </tr>
        </thead>
        <tbody>
          {zeilen.map((z) => (
            <tr key={z.creativeKey} className={cn(tabelle.zeile, oeffenbar(z.creativeKey) && "cursor-pointer hover:bg-slate-50")} onClick={() => oeffenbar(z.creativeKey) && onOeffnen(z.creativeKey)}>
              <td className={cn(tabelle.td, "font-semibold tabular-nums text-slate-900")}>{z.rang}</td>
              <td className={tabelle.td}><Bewegung z={z} /></td>
              <td className={tabelle.td}>
                <span className="flex items-center gap-3">
                  <Vorschau z={{ vorschauBild: z.vorschauBild, titel: z.titel, format: null }} groesse="mini" dekorativ />
                  {oeffenbar(z.creativeKey) ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOeffnen(z.creativeKey);
                      }}
                      className="line-clamp-1 text-left text-slate-900 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300 rounded-sm"
                    >
                      {z.titel}
                    </button>
                  ) : (
                    <span className="line-clamp-1 text-slate-900" title="Im gewählten Zeitraum ohne Ausgaben, Detail über einen längeren Zeitraum">
                      {z.titel}
                    </span>
                  )}
                </span>
              </td>
              <td className={tabelle.tdZahl}>{geld(z.spend7)}</td>
              <td className={cn(tabelle.tdZahl, "text-slate-500")}>{geld(z.spendVorwoche)}</td>
              <td className={tabelle.td}>{TREND[z.trend]}</td>
              <td className={tabelle.tdZahl}>{int(z.wochenImBoard)}</td>
              <td className={tabelle.tdZahl}>{geld(z.cpa7)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
