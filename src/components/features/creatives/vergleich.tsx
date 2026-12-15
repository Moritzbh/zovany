"use client";

/**
 * Vergleich nach Merkmalen (Motion: Comparative Analysis): Creatives nach Format, Hook-Typ und Video-Format gruppiert,
 * je Gruppe Ausgaben, Anteil, CPA, ROAS, DB2 und Anzahl. Immer Summe durch Summe, nie Mittel von Quoten. Gruppen ohne
 * Kauf zeigen keinen CPA statt einer erfundenen Zahl. Hook-Typ und Video-Format kommen aus der Videoanalyse (Gemini).
 */

import { useMemo, useState } from "react";
import { tabelle } from "@/components/app/baukasten";
import { Umschalter } from "@/components/features/werkzeuge/zustaende";
import { int, pct, LEER, type Geld } from "@/components/features/werkzeuge/format";
import { cn } from "@/lib/utils";
import type { CreativeZeile } from "@/types/creatives";
import { formatName } from "./teile";

const MERKMALE = ["format", "hook", "videoformat"] as const;
type Merkmal = (typeof MERKMALE)[number];
const MERKMAL_TEXT: Record<Merkmal, string> = { format: "Format", hook: "Hook-Typ", videoformat: "Video-Format" };

interface Gruppe {
  name: string;
  anzahl: number;
  spend: number;
  kaeufe: number;
  umsatz: number;
  db2: number | null;
}

export function Vergleich({ zeilen, geld, mitProfit }: { zeilen: CreativeZeile[]; geld: Geld; mitProfit: boolean }) {
  const [merkmal, setMerkmal] = useState<Merkmal>("format");
  const mitVideo = zeilen.filter((z) => z.video).length;

  const gruppen = useMemo(() => {
    const wert = (z: CreativeZeile): string | null => {
      if (merkmal === "format") return formatName(z.format);
      if (merkmal === "hook") return z.video?.hookTyp ?? null;
      return z.video?.format ?? null;
    };
    const je = new Map<string, Gruppe>();
    for (const z of zeilen) {
      const w = wert(z);
      if (!w) continue;
      const g = je.get(w) ?? { name: w, anzahl: 0, spend: 0, kaeufe: 0, umsatz: 0, db2: null };
      g.anzahl++;
      g.spend += z.spend;
      g.kaeufe += z.kaeufe;
      g.umsatz += z.umsatz;
      if (z.db2 !== null) g.db2 = (g.db2 ?? 0) + z.db2;
      je.set(w, g);
    }
    return [...je.values()].sort((a, b) => b.spend - a.spend);
  }, [zeilen, merkmal]);

  const gesamt = gruppen.reduce((a, g) => a + g.spend, 0);
  const maxSpend = Math.max(1, ...gruppen.map((g) => g.spend));

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="max-w-full overflow-x-auto">
          <Umschalter label="Merkmal" werte={MERKMALE} wert={merkmal} onWahl={setMerkmal} anzeige={(m) => MERKMAL_TEXT[m]} />
        </div>
        {merkmal !== "format" && (
          <p className="text-[12px] text-slate-500">
            Aus der Videoanalyse, {int(mitVideo)} von {int(zeilen.length)} Creatives sind analysiert.
          </p>
        )}
      </div>
      {gruppen.length === 0 ? (
        <p className="py-4 text-[13px] text-slate-500">Noch keine analysierten Videos in dieser Auswahl.</p>
      ) : (
        <div className={tabelle.huelle}>
          <table className={tabelle.tabelle}>
            <caption className="sr-only">Creatives nach {MERKMAL_TEXT[merkmal]}</caption>
            <thead className={tabelle.kopf}>
              <tr>
                <th scope="col" className={tabelle.th}>{MERKMAL_TEXT[merkmal]}</th>
                <th scope="col" className={tabelle.thZahl}>Creatives</th>
                <th scope="col" className={cn(tabelle.thZahl, "w-[28%]")}>Ausgaben</th>
                <th scope="col" className={tabelle.thZahl}>CPA</th>
                <th scope="col" className={tabelle.thZahl}>ROAS</th>
                {mitProfit && <th scope="col" className={tabelle.thZahl}>DB2</th>}
              </tr>
            </thead>
            <tbody>
              {gruppen.map((g) => (
                <tr key={g.name} className={tabelle.zeile}>
                  <th scope="row" className={cn(tabelle.td, "font-medium text-slate-900")}>{g.name}</th>
                  <td className={tabelle.tdZahl}>{int(g.anzahl)}</td>
                  <td className={tabelle.tdZahl}>
                    <span className="flex items-center justify-end gap-3">
                      {/* Balken auf gemeinsamer Skala: die größte Gruppe füllt die Spalte */}
                      <span aria-hidden className="hidden h-1.5 w-24 overflow-hidden rounded-full bg-slate-100 sm:block">
                        <span className="block h-full rounded-full bg-slate-500" style={{ width: `${(g.spend / maxSpend) * 100}%` }} />
                      </span>
                      <span>
                        {geld(g.spend)}
                        <span className={tabelle.neben}>{gesamt > 0 ? pct(g.spend / gesamt) : LEER}</span>
                      </span>
                    </span>
                  </td>
                  <td className={tabelle.tdZahl}>
                    {g.kaeufe > 0 ? geld(g.spend / g.kaeufe) : LEER}
                    <span className={tabelle.neben}>{int(g.kaeufe)} {g.kaeufe === 1 ? "Kauf" : "Käufe"}</span>
                  </td>
                  <td className={tabelle.tdZahl}>{g.spend > 0 ? (g.umsatz / g.spend).toFixed(2).replace(".", ",") : LEER}</td>
                  {mitProfit && <td className={cn(tabelle.tdZahl, g.db2 !== null && (g.db2 >= 0 ? "text-emerald-700" : "text-red-600"))}>{geld(g.db2)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
