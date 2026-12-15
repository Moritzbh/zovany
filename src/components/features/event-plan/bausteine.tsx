"use client";

/** Kleine Teile, die Rabattmatrix, Kongruenz und Creatives im Plan eines Anlasses gemeinsam nutzen. */

import { Plus, X } from "lucide-react";
import { cn } from "@/lib/utils";

export const neueId = (vor: string) => `${vor}-${Math.random().toString(36).slice(2, 10)}`;

/** Dezimalzahl aus deutscher oder englischer Schreibweise, leer = null */
export const zahl = (s: string): number | null => {
  const t = s.trim().replace(/\./g, "").replace(",", ".");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : null;
};
export const alsText = (n: number | null | undefined) => (n === null || n === undefined ? "" : String(n).replace(".", ","));

export const feld = "h-9 text-[13px]";

export function Teil({ titel, text, aktionen, children }: { titel: string; text?: React.ReactNode; aktionen?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section aria-label={titel} className="border-t border-slate-100 pt-6">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-[15px] font-semibold tracking-tight text-slate-900">{titel}</h3>
          {text && <p className="mt-0.5 max-w-[62ch] text-[12px] leading-relaxed text-slate-500">{text}</p>}
        </div>
        {aktionen && <div className="flex flex-wrap items-center gap-2">{aktionen}</div>}
      </div>
      {children}
    </section>
  );
}

export function Weg({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300"
    >
      <X className="h-4 w-4" aria-hidden />
    </button>
  );
}

export function Dazu({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex min-h-9 items-center gap-1.5 rounded-md px-1 text-[13px] font-medium text-slate-700 underline-offset-4 hover:text-slate-950 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300"
    >
      <Plus className="h-3.5 w-3.5" aria-hidden /> {children}
    </button>
  );
}

/** Auswahl aus Vorlagen als schlichtes Menü; die Wahl fügt ein und setzt sich zurück. */
export function VorlagenWahl({ label, vorlagen, onWahl }: { label: string; vorlagen: readonly { schluessel: string; name: string; quelle: string }[]; onWahl: (schluessel: string) => void }) {
  return (
    <select
      aria-label={label}
      value=""
      onChange={(e) => {
        if (e.target.value) onWahl(e.target.value);
      }}
      className={cn(feld, "rounded-md border border-slate-200 bg-white px-2 text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300")}
    >
      <option value="">{label}</option>
      {vorlagen.map((v) => (
        <option key={v.schluessel} value={v.schluessel}>
          {v.name}
        </option>
      ))}
    </select>
  );
}

/** Kleines Zahlenfeld mit Einheit dahinter, für Schwellen und Regeln */
export function ZahlFeld({ id, label, wert, onChange, einheit, breit }: { id: string; label: string; wert: string; onChange: (s: string) => void; einheit?: string; breit?: boolean }) {
  return (
    <label htmlFor={id} className="flex min-w-0 flex-col gap-1 text-[12px] text-slate-600">
      <span className="truncate">{label}</span>
      <span className="flex items-center gap-1.5">
        <input
          id={id}
          inputMode="decimal"
          value={wert}
          onChange={(e) => onChange(e.target.value)}
          className={cn("h-9 rounded-md border border-slate-200 bg-white px-2 text-right text-[13px] tabular-nums text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300", breit ? "w-24" : "w-16")}
        />
        {einheit && <span className="shrink-0 text-slate-500">{einheit}</span>}
      </span>
    </label>
  );
}
