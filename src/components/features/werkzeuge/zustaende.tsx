"use client";

/**
 * Gemeinsame Bausteine für das Innenleben der Seiten (APP-STRUKTUR-DOKTRIN Teil B), ergänzend zum Baukasten:
 * Laden, Fehler, erster Schritt, Aufklappen (Detail auf Anforderung), Umschalter für Ansichten und das Seitenpanel.
 * Gebaut für Angle-Bilanz, Testrunden, Morgenbrief und Radar; allgemein genug für jede Brand-Seite.
 */

import { useState } from "react";
import Link from "next/link";
import { Check, ChevronRight, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

/** Laden an der Stelle des Inhalts, ohne dass der Kopf springt. */
export function LadeZeile({ text = "Lade …" }: { text?: string }) {
  return (
    <p className="flex items-center gap-2 py-6 text-[13px] text-slate-500" aria-live="polite">
      <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden /> {text}
    </p>
  );
}

/** Fehler: eine Zeile, die sagt was, und ein Ausweg. */
export function FehlerZeile({ text, onNeu }: { text: string; onNeu?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-red-700">
      <span>{text}</span>
      {onNeu && (
        <button type="button" onClick={onNeu} className="font-medium underline underline-offset-4 hover:text-red-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300 rounded-sm">
          Neu laden
        </button>
      )}
    </div>
  );
}

export interface Voraussetzung {
  text: React.ReactNode;
  /** erfüllt, offen oder unbekannt (dann ohne Haken) */
  erfuellt?: boolean;
  /** Link zur Stelle, an der man es erfüllt */
  href?: string;
  linkText?: string;
}

/**
 * Erster Schritt: was die Seite beantwortet, was vorher da sein muss, und die eine nächste Aktion.
 * Das ist der Zustand, den neue Brands zuerst sehen, deshalb ruhig und ohne Karte.
 */
export function ErsterSchritt({
  titel,
  text,
  voraussetzungen,
  aktion,
}: {
  titel: string;
  text: React.ReactNode;
  voraussetzungen?: Voraussetzung[];
  aktion?: React.ReactNode;
}) {
  return (
    <section aria-label={titel} className="border-t border-slate-100 pt-8">
      <h2 className="text-[17px] font-semibold tracking-tight text-slate-900">{titel}</h2>
      <p className="mt-1 max-w-[62ch] text-[14px] leading-relaxed text-slate-600">{text}</p>
      {voraussetzungen && voraussetzungen.length > 0 && (
        <ol className="mt-5 max-w-[62ch] space-y-2.5">
          {voraussetzungen.map((v, i) => (
            <li key={i} className="flex items-start gap-3 text-[13px]">
              <span
                aria-hidden
                className={cn(
                  "mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[11px] tabular-nums",
                  v.erfuellt ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-300 text-slate-500",
                )}
              >
                {v.erfuellt ? <Check className="h-3 w-3" /> : i + 1}
              </span>
              <span className={cn("min-w-0", v.erfuellt ? "text-slate-500" : "text-slate-800")}>
                {v.text}
                {v.erfuellt !== undefined && <span className="sr-only">{v.erfuellt ? " (erledigt)" : " (offen)"}</span>}
                {v.href && !v.erfuellt && (
                  <>
                    {" "}
                    <Link href={v.href} className="font-medium text-slate-900 underline underline-offset-4 hover:text-slate-600">
                      {v.linkText ?? "Öffnen"}
                    </Link>
                  </>
                )}
              </span>
            </li>
          ))}
        </ol>
      )}
      {aktion && <div className="mt-6 flex flex-wrap items-center gap-3">{aktion}</div>}
    </section>
  );
}

/** Detail auf Anforderung: eine Zeile, die aufklappt. Kein Kasten, nur die feine Linie wie beim Abschnitt. */
export function Aufklapper({
  titel,
  zusatz,
  children,
  anfangsOffen,
  offen: offenVonAussen,
  onOffen,
  id,
  className,
}: {
  titel: React.ReactNode;
  zusatz?: React.ReactNode;
  children: React.ReactNode;
  anfangsOffen?: boolean;
  /** gesteuert von außen (zum Beispiel ein Link oben auf der Seite, der hierher springt) */
  offen?: boolean;
  onOffen?: (offen: boolean) => void;
  id?: string;
  className?: string;
}) {
  const [eigen, setEigen] = useState(!!anfangsOffen);
  const offen = offenVonAussen ?? eigen;
  return (
    <details
      id={id}
      className={cn("group scroll-mt-24 border-t border-slate-100", className)}
      open={offen}
      onToggle={(e) => {
        const o = e.currentTarget.open;
        if (o === offen) return;
        setEigen(o);
        onOffen?.(o);
      }}
    >
      <summary className="flex min-h-11 cursor-pointer select-none list-none items-center gap-2 py-3 text-[14px] font-medium text-slate-800 hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300 rounded-sm [&::-webkit-details-marker]:hidden">
        <ChevronRight className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-open:rotate-90 motion-reduce:transition-none" aria-hidden />
        <span className="min-w-0">{titel}</span>
        {zusatz && <span className="ml-auto shrink-0 text-[12px] font-normal text-slate-500 tabular-nums">{zusatz}</span>}
      </summary>
      <div className="pb-6 pl-6">{children}</div>
    </details>
  );
}

/** Umschalter für Ansichten derselben Daten (Zeitraum, Filter). */
export function Umschalter<T extends string | number>({
  label,
  werte,
  wert,
  onWahl,
  anzeige,
}: {
  label: string;
  werte: readonly T[];
  wert: T;
  onWahl: (w: T) => void;
  anzeige?: (w: T) => string;
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
      {werte.map((w) => (
        <button
          key={String(w)}
          type="button"
          aria-pressed={wert === w}
          onClick={() => onWahl(w)}
          className={cn(
            "h-8 whitespace-nowrap rounded-md px-3 text-[13px] tabular-nums transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300",
            wert === w ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
          )}
        >
          {anzeige ? anzeige(w) : String(w)}
        </button>
      ))}
    </div>
  );
}

/** Seitenpanel für das Detail eines Elements (eine Runde, eine Anzeige). Öffnet über der Seite, keine neue Ebene. */
export function DetailPanel({
  offen,
  onSchliessen,
  titel,
  untertitel,
  aktionen,
  breit,
  children,
}: {
  offen: boolean;
  onSchliessen: () => void;
  titel: string;
  untertitel?: React.ReactNode;
  aktionen?: React.ReactNode;
  /** breit für Tabellen (bis 960 px), sonst Lesebreite */
  breit?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Sheet open={offen} onOpenChange={(o) => !o && onSchliessen()}>
      <SheetContent
        side="right"
        showCloseButton={false}
        className={cn("gap-0 p-0 data-[side=right]:w-full", breit ? "data-[side=right]:sm:max-w-[960px]" : "data-[side=right]:sm:max-w-xl")}
      >
        <div className="flex items-start gap-3 border-b border-slate-100 px-5 py-4">
          <div className="min-w-0 flex-1">
            <SheetTitle className="text-[17px] font-semibold tracking-tight text-slate-900">{titel}</SheetTitle>
            <SheetDescription className={cn("mt-0.5 text-[13px] text-slate-500", !untertitel && "sr-only")}>{untertitel ?? titel}</SheetDescription>
          </div>
          {aktionen}
          <Button variant="ghost" size="sm" onClick={onSchliessen}>
            Schließen
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">{children}</div>
      </SheetContent>
    </Sheet>
  );
}
