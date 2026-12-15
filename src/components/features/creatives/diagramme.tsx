"use client";

/**
 * Diagramme der Seite „Creatives“ (dataviz: je eine Reihe, Tinte statt Palette, keine Legende nötig, Tooltip je Punkt,
 * Tabelle der Werte daneben für Screenreader). Wiedergabekurve als Linie, Hit Rate je Woche als Balken.
 */

import { useState } from "react";
import { int, pct } from "@/components/features/werkzeuge/format";
import { cn } from "@/lib/utils";
import type { HitRateWoche } from "@/types/creatives";

/** Metas Kurve: Werte 0 bis 14 sind einzelne Sekunden, danach Stufen. */
const KURVE_LABEL = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15 bis 20", "20 bis 25", "25 bis 30", "30 bis 40", "40 bis 50", "50 bis 60", "über 60"];

export function Wiedergabekurve({ kurve, vergleich }: { kurve: number[]; vergleich?: number[] | null }) {
  const [hover, setHover] = useState<number | null>(null);
  const B = 520;
  const H = 180;
  const L = 36;
  const R = 8;
  const T = 10;
  const U = 26;
  const n = kurve.length;
  const x = (i: number) => L + (i / Math.max(1, n - 1)) * (B - L - R);
  const y = (v: number) => T + (1 - Math.min(100, Math.max(0, v)) / 100) * (H - T - U);
  const pfad = (werte: number[]) => werte.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  return (
    <figure className="relative m-0">
      <svg viewBox={`0 0 ${B} ${H}`} className="h-auto w-full" role="img" aria-label="Wiedergabekurve: Anteil der Wiedergaben, die zu jeder Sekunde noch laufen">
        {[0, 25, 50, 75, 100].map((g) => (
          <g key={g}>
            <line x1={L} x2={B - R} y1={y(g)} y2={y(g)} className="stroke-slate-100" strokeWidth={1} />
            <text x={L - 6} y={y(g) + 3} textAnchor="end" className="fill-slate-400 text-[10px] tabular-nums">{g} %</text>
          </g>
        ))}
        {[0, 3, 5, 10, 15].filter((i) => i < n).map((i) => (
          <text key={i} x={x(i)} y={H - 8} textAnchor="middle" className="fill-slate-400 text-[10px] tabular-nums">{i === 15 ? "15+ s" : `${i} s`}</text>
        ))}
        {n > 15 && (
          <g>
            <line x1={x(15)} x2={x(15)} y1={T} y2={H - U} className="stroke-slate-200" strokeWidth={1} strokeDasharray="2 3" />
            <text x={x(15) + 4} y={T + 9} className="fill-slate-400 text-[10px]">ab hier Stufen</text>
          </g>
        )}
        {vergleich && vergleich.length > 1 && <path d={pfad(vergleich.slice(0, n))} fill="none" className="stroke-slate-300" strokeWidth={2} strokeDasharray="4 3" />}
        <path d={pfad(kurve)} fill="none" className="stroke-slate-900" strokeWidth={2} strokeLinejoin="round" />
        {kurve.map((v, i) => (
          <g key={i} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
            <rect x={x(i) - (B - L - R) / (2 * Math.max(1, n - 1))} y={T} width={(B - L - R) / Math.max(1, n - 1)} height={H - T - U} fill="transparent" />
            {hover === i && (
              <>
                <line x1={x(i)} x2={x(i)} y1={T} y2={H - U} className="stroke-slate-300" strokeWidth={1} />
                <circle cx={x(i)} cy={y(v)} r={4} className="fill-slate-900 stroke-white" strokeWidth={2} />
              </>
            )}
            <title>{`${KURVE_LABEL[i] ?? i} s: ${Math.round(v)} % der Wiedergaben laufen noch`}</title>
          </g>
        ))}
      </svg>
      <figcaption className="mt-1 text-[12px] text-slate-500">
        {hover !== null ? `Sekunde ${KURVE_LABEL[hover] ?? hover}: ${Math.round(kurve[hover])} % laufen noch` : "Anteil der Wiedergaben, die zu jeder Sekunde noch laufen."}
        {vergleich && vergleich.length > 1 && " Gestrichelt: Schnitt der Video-Creatives im Konto."}
        {n > 15 && " Ab 15 Sekunden fasst Meta mehrere Sekunden zu einer Stufe zusammen."}
      </figcaption>
      <table className="sr-only">
        <caption>Wiedergabekurve</caption>
        <tbody>
          {kurve.map((v, i) => (
            <tr key={i}><th scope="row">{KURVE_LABEL[i] ?? i} s</th><td>{Math.round(v)} %</td></tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

export function HitRateBalken({ wochen, winnerAb }: { wochen: HitRateWoche[]; winnerAb: string }) {
  const maxGestartet = Math.max(1, ...wochen.map((w) => w.gestartet));
  return (
    <div>
      <p className="mb-4 max-w-[68ch] text-[13px] text-slate-600">
        Je Woche: gestartete Creatives (Balken) und wie viele davon Winner wurden (dunkel, ab {winnerAb} Ausgaben seit Start). Helle Wochen sind jünger als 28 Tage und
        noch offen.
      </p>
      {wochen.length === 0 && <p className="text-[13px] text-slate-500">Der Import reicht noch nicht weit genug zurück.</p>}
      <ol className="grid grid-cols-[repeat(auto-fit,minmax(22px,1fr))] items-end gap-1.5" aria-label="Gestartete Creatives und Winner je Woche">
        {wochen.map((w) => {
          const hoehe = (w.gestartet / maxGestartet) * 96;
          const winnerHoehe = w.gestartet ? (w.winner / w.gestartet) * hoehe : 0;
          const [, m, d] = w.woche.split("-");
          return (
            <li key={w.woche} className="flex flex-col items-center gap-1" title={`Woche ab ${d}.${m}.: ${w.gestartet} gestartet, ${w.winner} Winner${w.offen ? ", noch offen" : ""}`}>
              <span className="text-[11px] tabular-nums text-slate-500">{w.gestartet ? pct(w.hitRate) : ""}</span>
              <span className="relative flex h-24 w-full items-end justify-center">
                <span
                  className={cn("relative w-full max-w-7 overflow-hidden rounded-t", w.offen ? "bg-slate-100" : "bg-slate-200")}
                  style={{ height: `${Math.max(w.gestartet ? 3 : 0, hoehe)}px` }}
                >
                  <span className={cn("absolute inset-x-0 bottom-0", w.offen ? "bg-slate-400" : "bg-slate-900")} style={{ height: `${winnerHoehe}px` }} />
                </span>
              </span>
              <span className="text-[10px] tabular-nums text-slate-400">{`${d}.${m}.`}</span>
              <span className="sr-only">{`${int(w.gestartet)} gestartet, ${int(w.winner)} Winner${w.offen ? ", offen" : ""}`}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
