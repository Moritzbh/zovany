"use client";

/**
 * SEITEN-ANALYSE · Heatmap als Ebene auf dem Seiten-Rechteck.
 *
 * Eine Farbe, die Deckkraft folgt der Anzahl (kein Regenbogen). Bei genug Daten weiche Flecken, unter 30 Ereignissen
 * einzelne Punkte mit dem Vermerk „nur Richtung“. Fixierte Elemente (Sticky-Leiste, Kopf) stehen nicht auf der
 * Seitenhöhe, sondern als Zahl daneben. Die Zahlen je Bildschirm stehen immer als Liste dabei: die Zeichnung zeigt,
 * wo geklickt wird, die Liste sagt wie oft.
 */

import { useEffect, useRef } from "react";
import { useTheme } from "next-themes";
import { cn } from "@/lib/utils";
import { HEATMAP_ART_LABEL, HEATMAP_BELASTBAR_AB, type HeatmapAnsicht, type HeatmapArt, type HeatmapPunkt } from "@/types/seiten-analyse";
import { anzahl, prozent } from "../kampagnen-board/seiten-funnel/daten";
import { heatDeckkraft, yFuer, type Geometrie } from "./seitenverlauf-geometrie";

export type Ebene = "tiefe" | Exclude<HeatmapArt, "scroll">;

export const EBENEN: readonly (readonly [Ebene, string])[] = [
  ["tiefe", "Tiefe"],
  ["klick", HEATMAP_ART_LABEL.klick],
  ["rage", HEATMAP_ART_LABEL.rage],
  ["tot", HEATMAP_ART_LABEL.tot],
  ["bewegung", HEATMAP_ART_LABEL.bewegung],
];

export function ebeneAus(x: string | null | undefined): Ebene {
  return EBENEN.find(([id]) => id === x)?.[0] ?? "tiefe";
}

/** Was eine Ebene zählt, in der Einzahl und Mehrzahl */
export const EBENE_WORT: Record<Exclude<Ebene, "tiefe">, [string, string]> = {
  klick: ["Klick", "Klicks"],
  rage: ["Rage-Klick", "Rage-Klicks"],
  tot: ["toter Klick", "tote Klicks"],
  bewegung: ["Bewegung", "Bewegungen"],
};

export const ebeneZahl = (e: Exclude<Ebene, "tiefe">, n: number): string => `${anzahl(n)} ${EBENE_WORT[e][n === 1 ? 0 : 1]}`;

/** Farbe der Heatmap: ein Ton aus den Tokens der Fläche, in Hell und Dunkel lesbar auf dem Screenshot */
const FARBE_KLASSE = "text-indigo-600";

/**
 * Zeichnet die Stellen auf eine Leinwand über dem Seiten-Rechteck. `punkte` in Seitenkoordinaten (y in CSS-Pixeln ab
 * Seitenanfang, x als Anteil der Breite), `fensterHoehe` rechnet die Höhe in Bildschirme um.
 */
export function HeatEbene({ punkte, max, geo, fensterHoehe, einzeln, gross, className }: { punkte: HeatmapPunkt[]; max: number; geo: Geometrie; fensterHoehe: number; einzeln: boolean; gross: boolean; className?: string }) {
  const leinwand = useRef<HTMLCanvasElement>(null);
  const farbe = useRef<HTMLSpanElement>(null);
  const { resolvedTheme } = useTheme();

  useEffect(() => {
    const c = leinwand.current;
    if (!c) return;
    // Die große Ansicht ist so lang wie die Seite: die Leinwand bleibt unter den Grenzen der Browser (Kante und Fläche)
    const dichte = Math.max(0.25, Math.min(2, window.devicePixelRatio || 1, 16_000 / Math.max(1, geo.hoehe), Math.sqrt(16_000_000 / Math.max(1, geo.breite * geo.hoehe))));
    c.width = Math.max(1, Math.round(geo.breite * dichte));
    c.height = Math.max(1, Math.round(geo.hoehe * dichte));
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dichte, 0, 0, dichte, 0, 0);
    ctx.clearRect(0, 0, geo.breite, geo.hoehe);
    const ton = (farbe.current ? getComputedStyle(farbe.current).color : "") || "rgb(79, 70, 229)";
    const radius = einzeln ? (gross ? 5 : 3) : gross ? 18 : 7;
    // kühlste zuerst, damit die heißesten Stellen oben liegen
    for (const p of [...punkte].reverse()) {
      const x = p.x * geo.breite;
      const y = yFuer(geo, p.y / fensterHoehe);
      if (einzeln) {
        ctx.globalAlpha = 0.9;
        ctx.fillStyle = ton;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = "rgba(255, 255, 255, 0.9)";
        ctx.stroke();
        continue;
      }
      const verlauf = ctx.createRadialGradient(x, y, 0, x, y, radius);
      verlauf.addColorStop(0, ton);
      verlauf.addColorStop(1, "transparent");
      ctx.globalAlpha = heatDeckkraft(p.anzahl, max);
      ctx.fillStyle = verlauf;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }, [punkte, max, geo, fensterHoehe, einzeln, gross, resolvedTheme]);

  return (
    <>
      <span ref={farbe} aria-hidden className={cn("pointer-events-none absolute size-0 overflow-hidden", FARBE_KLASSE)} />
      <canvas ref={leinwand} aria-hidden className={cn("pointer-events-none absolute left-0 top-0 block", className)} style={{ width: geo.breite, height: geo.hoehe }} />
    </>
  );
}

/** Ereignisse in einem Band um eine Tiefe (in Bildschirmen), für die Zeile beim Zeigen */
export function imBand(punkte: HeatmapPunkt[], fensterHoehe: number, tiefe: number, halbeBreite = 0.25): number {
  let n = 0;
  for (const p of punkte) if (Math.abs(p.y / fensterHoehe - tiefe) <= halbeBreite) n += p.anzahl;
  return n;
}

/** Zusammenfassung neben der Zeichnung: Summe, Ereignisse je Bildschirm, fixierte Elemente, Vermerk */
export function HeatZahlen({ h, ebene }: { h: HeatmapAnsicht; ebene: Exclude<Ebene, "tiefe"> }) {
  const zeilen = h.jeBildschirm;
  const letzte = zeilen.reduce((n, z, i) => (z.anzahl > 0 ? i + 1 : n), 0);
  const sichtbar = zeilen.slice(0, Math.min(letzte, 10));
  const rest = zeilen.slice(10, letzte).reduce((n, z) => n + z.anzahl, 0);
  const hoechste = Math.max(1, ...sichtbar.map((z) => z.anzahl));
  const wort = EBENE_WORT[ebene][1];
  return (
    <div className="min-w-0">
      <h3 className="text-[13px] font-semibold text-slate-900">{wort} je Bildschirm</h3>
      <p className="text-[12px] text-slate-500">
        {ebeneZahl(ebene, h.anzahl)} auf der Seite in {anzahl(h.sitzungen)} {h.sitzungen === 1 ? "Sitzung" : "Sitzungen"}, live aus PostHog.
      </p>
      {h.anzahl === 0 ? (
        <p className="mt-2 text-[13px] text-slate-600">Im Zeitraum kam auf dieser Seite nichts davon an.</p>
      ) : (
        <table className="mt-2 w-full text-[13px]">
          <caption className="sr-only">
            {wort} je Bildschirm, Bildschirm 1 ist der erste ohne Scrollen
          </caption>
          <thead className="sr-only">
            <tr>
              <th scope="col">Bildschirm</th>
              <th scope="col">{wort}</th>
              <th scope="col">Anteil</th>
            </tr>
          </thead>
          <tbody>
            {sichtbar.map((z) => (
              <tr key={z.bildschirm} className="border-b border-slate-100">
                <th scope="row" className="w-8 py-1.5 pr-2 text-left font-normal tabular-nums text-slate-500">
                  {z.bildschirm}
                </th>
                <td className="py-1.5 pr-3">
                  <span aria-hidden className="relative block h-2 overflow-hidden rounded-sm bg-slate-100">
                    {z.anzahl > 0 && <span className="absolute inset-y-0 left-0 rounded-r-[3px] bg-current text-indigo-600" style={{ width: `max(${(z.anzahl / hoechste) * 100}%, 2px)` }} />}
                  </span>
                </td>
                <td className="w-10 py-1.5 text-right tabular-nums text-slate-900">{anzahl(z.anzahl)}</td>
                <td className="w-16 py-1.5 text-right tabular-nums text-slate-500">{prozent(z.anteil)}</td>
              </tr>
            ))}
            {rest > 0 && (
              <tr>
                <th scope="row" colSpan={2} className="py-1.5 pr-2 text-left font-normal text-slate-500">
                  tiefer als Bildschirm 10
                </th>
                <td className="py-1.5 text-right tabular-nums text-slate-900">{anzahl(rest)}</td>
                <td />
              </tr>
            )}
          </tbody>
        </table>
      )}
      {h.anzahlFixiert > 0 && (
        <p className="mt-2 text-[12px] leading-relaxed text-slate-500">
          Dazu {ebeneZahl(ebene, h.anzahlFixiert)} auf fixierten Elementen (Sticky-Leiste, Kopf). Sie wandern mit dem Fenster und stehen deshalb nicht auf der Seitenhöhe.
        </p>
      )}
      {h.anzahl > 0 && !h.belastbar && (
        <p className="mt-2 w-fit rounded-md border border-dashed border-slate-400 px-1.5 py-0.5 text-[12px] font-medium text-slate-700">
          nur Richtung, unter {HEATMAP_BELASTBAR_AB} {wort}
        </p>
      )}
      {h.gekuerzt && <p className="mt-2 text-[12px] text-slate-500">Die Zeichnung zeigt die heißesten Stellen, die Zahlen zählen alle.</p>}
    </div>
  );
}
