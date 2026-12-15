"use client";

/**
 * TAGESREPORT · kleine Bausteine, die nur der Tagesreport braucht:
 * Ampel als Punkt mit Wort (ruhig, für Tabellen), Ampel als Streifen am Zeilenrand, CPA als Punkt auf einer Skala,
 * aufklappbarer Abschnitt (Detail auf Anforderung), Ansichtswahl (dieselben Daten, andere Spalten) und eine Zelle mit kleiner zweiter Zeile.
 * Allgemein nützlich wären `Klappbar` und `AnsichtWahl` auch im Baukasten (src/components/app/baukasten.tsx).
 */

import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { AMPEL_LABEL, type Ampel } from "@/types/tagesreport";

const PUNKT: Record<Ampel, string> = {
  skalieren: "bg-emerald-500",
  halten: "bg-amber-400",
  beobachten: "bg-orange-500",
  ueber_break_even: "bg-red-500",
  kein_kauf: "bg-slate-300",
  ohne_spend: "bg-slate-200",
};

const WORT: Record<Ampel, string> = {
  skalieren: "text-emerald-700",
  halten: "text-amber-700",
  beobachten: "text-orange-700",
  ueber_break_even: "text-red-700",
  kein_kauf: "text-slate-500",
  ohne_spend: "text-slate-400",
};

/** Ampel als Punkt plus Wort. Die Farbe steht nur hier, die Zahlen daneben bleiben schwarz. */
export function AmpelPunkt({ ampel, className, wortKlasse }: { ampel: Ampel; className?: string; wortKlasse?: string }) {
  return (
    <span title={AMPEL_LABEL[ampel]} className={cn("inline-flex items-center gap-1.5 whitespace-nowrap text-[12px] font-medium", WORT[ampel], className)}>
      <span aria-hidden className={cn("size-2 shrink-0 rounded-full", PUNKT[ampel])} />
      <span className={wortKlasse}>{AMPEL_LABEL[ampel]}</span>
    </span>
  );
}

/**
 * Abschnitt, der erst auf Klick aufgeht: ruhige Zeile mit Titel und Inhaltsangabe, Linie oben.
 * Der Inhalt wird erst beim ersten Öffnen gebaut und bleibt danach stehen (gewählte Ansicht geht beim Zuklappen nicht verloren).
 */
export function Klappbar({
  titel,
  text,
  offen,
  children,
}: {
  titel: string;
  text?: React.ReactNode;
  offen?: boolean;
  children: React.ReactNode;
}) {
  const [gesehen, setGesehen] = useState(!!offen);
  return (
    <details open={offen} onToggle={(e) => e.currentTarget.open && setGesehen(true)} className="group border-t border-slate-200 last:border-b">
      <summary className="grid cursor-pointer list-none grid-cols-[16px_minmax(0,1fr)] gap-x-2 gap-y-0.5 rounded-md py-3.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300 [&::-webkit-details-marker]:hidden">
        <ChevronRight aria-hidden className="mt-0.5 size-3.5 text-slate-400 transition-transform group-open:rotate-90 motion-reduce:transition-none" />
        <span className="text-[14px] font-semibold text-slate-900 decoration-slate-300 underline-offset-4 group-hover:underline">{titel}</span>
        {text && <span className="col-start-2 text-[12.5px] text-slate-500">{text}</span>}
      </summary>
      <div className="@container space-y-4 pb-6 sm:pl-6">{gesehen ? children : null}</div>
    </details>
  );
}

// Farbe nur für Ausnahmen: skalieren, Beobachtung, Verlust, Spend ohne Kauf. Halten und ohne Spend bleiben ohne Streifen.
const STREIFEN: Record<Ampel, string> = {
  skalieren: "bg-emerald-500",
  halten: "bg-transparent",
  beobachten: "bg-amber-400",
  ueber_break_even: "bg-red-500",
  kein_kauf: "bg-red-500",
  ohne_spend: "bg-transparent",
};

/** Farbiger Streifen am linken Rand einer Tabellenzeile, nach der Ampel. */
export function AmpelStreifen({ ampel }: { ampel: Ampel }) {
  return (
    <td className="w-[3px] p-0 pr-2 align-top" title={AMPEL_LABEL[ampel]}>
      <span aria-hidden className={cn("mt-2 block h-6 w-[3px] rounded-full", STREIFEN[ampel])} />
      <span className="sr-only">{AMPEL_LABEL[ampel]}</span>
    </td>
  );
}

/** Die Streifenfarben als Legende unter der Tabelle. */
export function AmpelLegende({ className }: { className?: string }) {
  const eintrag = (klasse: string, text: string) => (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden className={cn("h-3 w-[3px] rounded-full", klasse)} />
      {text}
    </span>
  );
  return (
    <p className={cn("flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-slate-500", className)}>
      {eintrag(STREIFEN.skalieren, "skalieren, Marge ab 20 %")}
      {eintrag(STREIFEN.beobachten, "beobachten, 0 bis 10 %")}
      {eintrag(STREIFEN.ueber_break_even, "unter 0 oder Spend ohne Kauf")}
      {eintrag("bg-slate-200", "halten, ohne Streifen")}
    </p>
  );
}

/**
 * Media-CPA als Punkt auf einer kleinen Skala gegen die Grenzen aus dem Kostenmodell:
 * Striche bei skalieren und Break-even, Punkt grün unter skalieren, neutral bis halten, gelb bis Break-even, rot darüber.
 */
export function CpaSkala({ cpa, grenzen: roh, className }: { cpa: number | null | undefined; grenzen: { skalieren: number | null; halten: number | null; breakEven: number | null }; className?: string }) {
  // Ohne CPA-Grenzen im Kostenmodell (seit Stufe 2 kein Standard mehr) gibt es keine Skala
  if (roh.skalieren === null || roh.halten === null || roh.breakEven === null) return null;
  const grenzen = { skalieren: roh.skalieren, halten: roh.halten, breakEven: roh.breakEven };
  const max = Math.max(grenzen.breakEven * 1.8, 1);
  const x = (v: number) => Math.max(2, Math.min(78, (v / max) * 80));
  const farbe =
    cpa === null || cpa === undefined
      ? ""
      : cpa < grenzen.skalieren
        ? "var(--color-emerald-600)"
        : cpa < grenzen.halten
          ? "var(--color-slate-600)"
          : cpa < grenzen.breakEven
            ? "var(--color-amber-500)"
            : "var(--color-red-600)";
  return (
    <svg viewBox="0 0 80 12" aria-hidden className={cn("block h-3 w-20", className)}>
      <rect x="0" y="5.5" width="80" height="1" fill="var(--color-slate-200)" />
      <line x1={x(grenzen.skalieren)} x2={x(grenzen.skalieren)} y1="1" y2="11" stroke="var(--color-slate-400)" />
      <line x1={x(grenzen.breakEven)} x2={x(grenzen.breakEven)} y1="1" y2="11" stroke="var(--color-slate-400)" />
      {cpa !== null && cpa !== undefined && <circle cx={x(cpa)} cy="6" r="3.5" fill={farbe} />}
    </svg>
  );
}

/** Umschalter für Ansichten derselben Daten. */
export function AnsichtWahl<T extends string>({
  werte,
  wert,
  onWahl,
  label,
}: {
  werte: { id: T; label: string }[];
  wert: T;
  onWahl: (w: T) => void;
  label: string;
}) {
  return (
    <div role="tablist" aria-label={label} className="inline-flex flex-wrap gap-1 rounded-lg bg-slate-100 p-0.5">
      {werte.map((w) => (
        <button
          key={w.id}
          type="button"
          role="tab"
          aria-selected={w.id === wert}
          onClick={() => onWahl(w.id)}
          className={cn(
            "rounded-md px-2.5 py-1 text-[12px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400",
            w.id === wert ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-900"
          )}
        >
          {w.label}
        </button>
      ))}
    </div>
  );
}

/** Wert mit kleiner zweiter Zeile (Quote, Kosten je Schritt, Herkunft). */
export function Zwei({ wert, neben, nebenKlasse }: { wert: React.ReactNode; neben?: React.ReactNode; nebenKlasse?: string }) {
  return (
    <>
      {wert}
      {neben !== undefined && neben !== null && neben !== "" && (
        <span className={cn("block text-[11px] font-normal text-slate-400", nebenKlasse)}>{neben}</span>
      )}
    </>
  );
}
