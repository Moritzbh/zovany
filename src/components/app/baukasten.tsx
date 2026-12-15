/**
 * Baukasten für das Innenleben der Brand-Seiten (APP-STRUKTUR-DOKTRIN Teil B):
 * Antwort oben (Kennzahlen), Aufschlüsselung (Abschnitt mit Tabelle), Detail auf Anforderung.
 * Jede Seite nutzt diese Teile statt eigener Varianten, damit alle Seiten gleich lesbar sind.
 */

import { cn } from "@/lib/utils";

export type Ton = "gut" | "schlecht" | "neutral";

const TON: Record<Ton, string> = {
  gut: "text-emerald-700",
  schlecht: "text-red-600",
  neutral: "text-slate-900",
};

export interface Kennzahl {
  label: string;
  wert: string;
  /** kleine Zeile unter dem Wert, z. B. „davon 76 nach Klick“ oder „Vortag 312 €“ */
  zusatz?: React.ReactNode;
  /** Wertung nur an der Zahl, an der entschieden wird */
  ton?: Ton;
  /** die eine Hauptzahl der Seite, größer */
  haupt?: boolean;
}

/** Antwort oben: drei bis fünf Kennzahlen, eine davon die Hauptzahl. */
export function Kennzahlen({ werte, className }: { werte: Kennzahl[]; className?: string }) {
  return (
    // Container und Raster getrennt: eine Container-Query misst nie das Element, auf dem sie sitzt
    <div className="@container">
    <dl className={cn("grid grid-cols-2 gap-x-8 gap-y-5 @xl:grid-cols-3 @3xl:grid-cols-5", className)}>
      {werte.map((k) => (
        <div key={k.label} className="min-w-0">
          <dt className="text-[12px] font-medium text-slate-500">{k.label}</dt>
          <dd className={cn("mt-1 tabular-nums tracking-tight", k.haupt ? "text-[28px] font-semibold" : "text-[22px] font-semibold", TON[k.ton ?? "neutral"])}>
            {k.wert}
          </dd>
          {k.zusatz && <dd className="mt-0.5 text-[12px] text-slate-500">{k.zusatz}</dd>}
        </div>
      ))}
    </dl>
    </div>
  );
}

/** Ein Abschnitt der Seite: Überschrift, eine Zeile Erklärung, optional Aktionen rechts. Keine Karte. */
export function Abschnitt({
  titel,
  text,
  aktionen,
  id,
  children,
  className,
}: {
  titel: string;
  text?: React.ReactNode;
  aktionen?: React.ReactNode;
  id?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section id={id} aria-label={titel} className={cn("scroll-mt-24 border-t border-slate-100 pt-8", className)}>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[17px] font-semibold tracking-tight text-slate-900">{titel}</h2>
          {text && <p className="mt-0.5 text-[13px] text-slate-500">{text}</p>}
        </div>
        {aktionen && <div className="flex flex-wrap items-center gap-2">{aktionen}</div>}
      </div>
      {children}
    </section>
  );
}

/** Eine ruhige Zeile: Herkunft der Zahlen, fehlende Verbindung, Hinweis. */
export function Hinweis({ ton = "info", children }: { ton?: "info" | "warnung" | "fehler"; children: React.ReactNode }) {
  const k = {
    info: "text-slate-500",
    warnung: "text-amber-800",
    fehler: "text-red-700",
  }[ton];
  return (
    <p role={ton === "fehler" ? "alert" : undefined} className={cn("text-[12px] leading-relaxed", k)}>
      {children}
    </p>
  );
}

/** Tabellen-Stil: Zahlen rechtsbündig mit tabular-nums, Kopf klein und grau, feine Zeilenlinien. */
export const tabelle = {
  // relative: sonst entkommen absolut positionierte Screenreader-Texte dem Scrollrahmen und verbreitern mobil die Seite
  huelle: "relative overflow-x-auto",
  tabelle: "w-full text-[13px]",
  kopf: "border-b border-slate-200 text-left text-[12px] text-slate-500",
  th: "py-2 pr-4 font-medium",
  thZahl: "py-2 pr-4 text-right font-medium",
  zeile: "border-b border-slate-100 align-top",
  td: "py-2.5 pr-4 text-slate-700",
  tdZahl: "py-2.5 pr-4 text-right tabular-nums text-slate-900",
  summe: "font-semibold text-slate-900",
  neben: "block text-[11px] font-normal text-slate-400",
} as const;
