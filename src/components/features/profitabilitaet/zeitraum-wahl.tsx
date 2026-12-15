"use client";

/**
 * Zeitraum der Profitabilität: drei feste Knöpfe (7, 14, 30 Tage bis gestern), dahinter ein Menü mit Wochen, Monaten,
 * „Seit Beginn“ und dem eigenen Zeitraum. Der eigene Zeitraum klappt zwei Datumsfelder unter der Leiste auf.
 */

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { monatsanfang, montagVon, verschieben } from "./format";

interface Preset {
  label: string;
  von: string;
  bis: string;
}

export function ZeitraumWahl({
  von,
  bis,
  heute,
  ersterTag,
  onRangeChange,
}: {
  von: string;
  bis: string;
  heute: string;
  ersterTag: string | null;
  onRangeChange: (von: string, bis: string) => void;
}) {
  const gestern = verschieben(heute, -1);
  const [eigenOffen, setEigenOffen] = useState(false);
  const [vonEingabe, setVonEingabe] = useState(von);
  const [bisEingabe, setBisEingabe] = useState(bis);

  const fest: Preset[] = [
    { label: "7 Tage", von: verschieben(gestern, -6), bis: gestern },
    { label: "14 Tage", von: verschieben(gestern, -13), bis: gestern },
    { label: "30 Tage", von: verschieben(gestern, -29), bis: gestern },
  ];
  const dieseWocheStart = montagVon(heute);
  const dieserMonat = monatsanfang(heute);
  const letzterMonatEnde = verschieben(dieserMonat, -1);
  const weitere: Preset[] = [
    { label: "Diese Woche", von: dieseWocheStart, bis: heute },
    { label: "Letzte Woche", von: verschieben(dieseWocheStart, -7), bis: verschieben(dieseWocheStart, -1) },
    { label: "Dieser Monat", von: dieserMonat, bis: heute },
    { label: "Letzter Monat", von: monatsanfang(letzterMonatEnde), bis: letzterMonatEnde },
  ];
  if (ersterTag) weitere.push({ label: "Seit Beginn", von: ersterTag, bis: gestern });

  const trifft = (p: Preset) => p.von === von && p.bis === bis;
  const festAktiv = fest.find(trifft);
  const weitererAktiv = weitere.find(trifft);
  const mehrLabel = festAktiv ? "Mehr" : (weitererAktiv?.label ?? "Eigener Zeitraum");

  function anwenden(v: string, b: string) {
    setVonEingabe(v);
    setBisEingabe(b);
    onRangeChange(v, b);
  }

  const knopf = "inline-flex h-7 items-center gap-1 rounded-md px-2.5 text-[12.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400";
  const eingabeOk = !!vonEingabe && !!bisEingabe && vonEingabe <= bisEingabe;

  return (
    <div className="flex flex-col items-start gap-2 sm:items-end">
      <div role="group" aria-label="Zeitraum" className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-white p-0.5">
        {fest.map((p) => (
          <button
            key={p.label}
            type="button"
            aria-pressed={trifft(p)}
            onClick={() => {
              setEigenOffen(false);
              anwenden(p.von, p.bis);
            }}
            className={cn(knopf, trifft(p) ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900")}
          >
            {p.label}
          </button>
        ))}
        <DropdownMenu>
          <DropdownMenuTrigger className={cn(knopf, !festAktiv ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900")}>
            {mehrLabel}
            <ChevronDown aria-hidden className="h-3.5 w-3.5" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            {weitere.map((p) => (
              <DropdownMenuItem
                key={p.label}
                onClick={() => {
                  setEigenOffen(false);
                  anwenden(p.von, p.bis);
                }}
                className={cn(trifft(p) && "font-semibold")}
              >
                {p.label}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => {
                setVonEingabe(von);
                setBisEingabe(bis);
                setEigenOffen(true);
              }}
            >Eigener Zeitraum …</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {eigenOffen && (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (eingabeOk) anwenden(vonEingabe, bisEingabe);
          }}
        >
          <label className="flex flex-col gap-1 text-[12px] font-medium text-slate-500">
            Von
            <Input type="date" value={vonEingabe} max={bisEingabe || heute} onChange={(e) => setVonEingabe(e.target.value)} className="tabular-nums h-8 w-[148px] text-[13px]" />
          </label>
          <label className="flex flex-col gap-1 text-[12px] font-medium text-slate-500">
            Bis
            <Input type="date" value={bisEingabe} min={vonEingabe} max={heute} onChange={(e) => setBisEingabe(e.target.value)} className="tabular-nums h-8 w-[148px] text-[13px]" />
          </label>
          <button
            type="submit"
            disabled={!eingabeOk}
            className="h-8 rounded-md bg-slate-900 px-3 text-[13px] font-medium text-white hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 disabled:opacity-40"
          >
            Anzeigen
          </button>
          <button type="button" onClick={() => setEigenOffen(false)} className="h-8 px-2 text-[13px] text-slate-500 hover:text-slate-900">
            Schließen
          </button>
        </form>
      )}
    </div>
  );
}
