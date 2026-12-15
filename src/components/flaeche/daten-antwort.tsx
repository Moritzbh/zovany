/**
 * Antwort oben auf der Daten-Fläche (Tagesreport, Profitabilität): eine große Hauptzahl in Mono, grün oder rot,
 * darunter ein Satz, daneben wenige Nebenkennzahlen als geteilte Leiste. Farbe trägt nur die Hauptzahl.
 */

import { cn } from "@/lib/utils";

export type AntwortTon = "gut" | "schlecht" | "neutral";

export interface NebenZahl {
  label: string;
  wert: React.ReactNode;
  /** kleine Zeile unter dem Wert: Grenze, Vergleich, Link */
  zusatz?: React.ReactNode;
}

const TON: Record<AntwortTon, string> = {
  gut: "text-emerald-700",
  schlecht: "text-red-600",
  neutral: "text-slate-900",
};

export function DatenAntwort({
  label,
  wert,
  ton = "neutral",
  satz,
  neben,
  ariaLabel,
  gedimmt,
}: {
  label: React.ReactNode;
  wert: string;
  ton?: AntwortTon;
  satz?: React.ReactNode;
  neben: NebenZahl[];
  ariaLabel: string;
  /** während neu geladen wird */
  gedimmt?: boolean;
}) {
  return (
    <section aria-label={ariaLabel} className={cn("@container border-b border-slate-200 pb-5 transition-opacity", gedimmt && "opacity-60")}>
      <div className="grid items-end gap-x-8 gap-y-6 @4xl:grid-cols-[minmax(0,1.05fr)_minmax(0,1.4fr)]">
        <div className="min-w-0">
          <p className="text-[12px] text-slate-500">{label}</p>
          <p className={cn("zahl mt-1.5 mb-2 text-[40px] font-semibold leading-none tracking-[-0.04em] @md:text-[52px]", TON[ton])}>{wert}</p>
          {satz && <p className="max-w-[52ch] text-[13.5px] leading-snug text-slate-600">{satz}</p>}
        </div>
        <dl className="grid grid-cols-2 gap-y-4 @xl:grid-cols-4 @xl:border-l @xl:border-slate-200">
          {neben.map((n) => (
            <div key={n.label} className="min-w-0 pr-3 @xl:border-r @xl:border-slate-200 @xl:px-3.5">
              <dt className="text-[11.5px] text-slate-500">{n.label}</dt>
              <dd className="zahl mt-1 mb-0.5 truncate text-[20px] font-medium tracking-[-0.02em] text-slate-900">{n.wert}</dd>
              {n.zusatz && <dd className="text-[11.5px] leading-snug text-slate-500">{n.zusatz}</dd>}
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
