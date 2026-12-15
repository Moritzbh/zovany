"use client";

/**
 * TAGESREPORT · Verlauf der letzten Tage: DB2 der Meta-Bestellungen je Tag als Balken auf einer Grundlinie,
 * Minus-Tage rot, der gewählte Tag dunkel hervorgehoben, Spend als ruhige gestrichelte Linie mit eigener Skala.
 * Ein Klick auf einen Balken wählt den Tag. Tage ohne Report stehen als leerer Rahmen auf der Grundlinie.
 * Die Tabelle aller Tage liegt aufklappbar darunter.
 */

import { useMemo } from "react";
import { tabelle } from "@/components/app/baukasten";
import { cn } from "@/lib/utils";
import { ampelGewinn, type TagesreportVerlaufZeile } from "@/types/tagesreport";
import { eur, eur0, int, pct, shift, tagKurz } from "./format";
import { AmpelPunkt, Zwei } from "./teile";

const kurz = (tag: string) => `${tag.slice(8, 10)}.${tag.slice(5, 7)}.`;

/** Lückenlose Tagesreihe vom ersten bis zum letzten Tag des Verlaufs, fehlende Tage als null. */
function reihe(verlauf: TagesreportVerlaufZeile[]): { tag: string; z: TagesreportVerlaufZeile | null }[] {
  if (verlauf.length === 0) return [];
  const nachTag = new Map(verlauf.map((z) => [z.tag, z]));
  const tage = [...nachTag.keys()].sort();
  const out: { tag: string; z: TagesreportVerlaufZeile | null }[] = [];
  for (let t = tage[0], n = 0; t <= tage[tage.length - 1] && n < 400; t = shift(t, 1), n++) out.push({ tag: t, z: nachTag.get(t) ?? null });
  return out;
}

function Balken({ verlauf, date, onDateChange }: { verlauf: TagesreportVerlaufZeile[]; date: string; onDateChange: (tag: string) => void }) {
  const tage = useMemo(() => reihe(verlauf), [verlauf]);
  const werte = verlauf.map((z) => z.db2Meta);
  const hi = Math.max(1, ...werte);
  const lo = Math.min(0, ...werte);
  const spanne = hi - lo || 1;
  const null0 = (hi / spanne) * 100;
  const spendMax = Math.max(1, ...verlauf.map((z) => z.spend));
  const n = tage.length;
  const punkte = tage
    .map((t, i) => (t.z ? `${(((i + 0.5) / n) * 1000).toFixed(1)},${(100 - (t.z.spend / spendMax) * 92).toFixed(1)}` : null))
    .filter(Boolean)
    .join(" ");
  const mitte = tage[Math.floor((n - 1) / 2)];
  const letzter = tage[n - 1];

  return (
    <div>
      <div className="relative h-28" role="group" aria-label="DB2 Meta je Tag, ein Balken je Tag. Auswählen öffnet den Tag.">
        <div aria-hidden className="absolute inset-x-0 h-px bg-slate-300" style={{ top: `${null0}%` }} />
        <div className="absolute inset-0 flex gap-[2px] sm:gap-[3px]">
          {tage.map(({ tag, z }) => {
            const gewaehlt = tag === date;
            const titel = z
              ? `${tagKurz(tag)}${z.intraday ? ", läuft" : ""}: DB2 ${eur0(z.db2Meta)}, Spend ${eur0(z.spend)}`
              : `${tagKurz(tag)}: kein Report`;
            const v = z?.db2Meta ?? 0;
            const hoehe = Math.max(1.5, (Math.abs(v) / spanne) * 100);
            return (
              <button
                key={tag}
                type="button"
                title={titel}
                aria-label={titel}
                aria-pressed={gewaehlt}
                onClick={() => onDateChange(tag)}
                className="group relative h-full min-w-0 flex-1 cursor-pointer rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
              >
                <span aria-hidden className="absolute inset-0 rounded-sm bg-slate-100 opacity-0 transition-opacity group-hover:opacity-100 motion-reduce:transition-none" />
                {z ? (
                  <span
                    aria-hidden
                    className={cn(
                      "absolute inset-x-0 rounded-[2px]",
                      !gewaehlt && (v < 0 ? "bg-red-500" : "bg-slate-400"),
                      !gewaehlt && (z.intraday ? "opacity-35" : v < 0 ? "opacity-90" : "opacity-70")
                    )}
                    // Gewählter Tag in der Textfarbe der Fläche (hell: fast schwarz, dunkel: fast weiß)
                    style={{
                      ...(v >= 0 ? { bottom: `${100 - null0}%`, height: `${hoehe}%` } : { top: `${null0}%`, height: `${hoehe}%` }),
                      ...(gewaehlt ? { background: "var(--color-slate-900)" } : {}),
                    }}
                  />
                ) : (
                  <span aria-hidden className="absolute inset-x-0 h-1.5 -translate-y-1/2 rounded-[2px] border border-dashed border-slate-300" style={{ top: `${null0}%` }} />
                )}
              </button>
            );
          })}
        </div>
        {punkte && (
          <svg aria-hidden viewBox="0 0 1000 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full">
            <polyline points={punkte} fill="none" stroke="var(--color-slate-500)" strokeWidth="1.2" strokeDasharray="3 3" opacity="0.7" vectorEffect="non-scaling-stroke" />
          </svg>
        )}
      </div>
      {n > 0 && (
        <div aria-hidden className="tabular-nums mt-1.5 flex justify-between text-[10.5px] text-slate-400">
          <span>{kurz(tage[0].tag)}</span>
          {n > 2 && <span>{kurz(mitte.tag)}</span>}
          <span>{letzter.z?.intraday ? "heute" : kurz(letzter.tag)}</span>
        </div>
      )}
    </div>
  );
}

export function Verlauf({ verlauf, date, onDateChange }: { verlauf: TagesreportVerlaufZeile[]; date: string; onDateChange: (tag: string) => void }) {
  const summe = useMemo(() => {
    const t = { spend: 0, nMeta: 0, metaNetto: 0, db2Meta: 0, shopOrdersEcht: 0, shopUmsatzEcht: 0, amazonUmsatz: 0 };
    for (const z of verlauf) {
      t.spend += z.spend;
      t.nMeta += z.nMeta;
      // loadVerlauf setzt metaNetto immer, auch für ältere Reports (Umsatz ÷ (1 + MwSt.))
      t.metaNetto += z.metaNetto ?? 0;
      t.db2Meta += z.db2Meta;
      t.shopOrdersEcht += z.shopOrdersEcht;
      t.shopUmsatzEcht += z.shopUmsatzEcht;
      t.amazonUmsatz += z.amazonUmsatz ?? 0;
    }
    return t;
  }, [verlauf]);
  const hatAmazon = verlauf.some((z) => z.amazonUmsatz !== null && z.amazonUmsatz !== undefined);
  const margeSumme = summe.metaNetto > 0 ? summe.db2Meta / summe.metaNetto : null;
  const cpaSumme = summe.nMeta ? summe.spend / summe.nMeta : null;
  const neuesteZuerst = useMemo(() => [...verlauf].sort((a, b) => (a.tag < b.tag ? 1 : -1)), [verlauf]);

  return (
    <div className="space-y-3">
      <Balken verlauf={verlauf} date={date} onDateChange={onDateChange} />
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-slate-500">
        <span className="inline-flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-sm bg-slate-400" />DB2 Meta je Tag</span>
        <span className="inline-flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-sm bg-red-500" />Minus-Tag</span>
        <span className="inline-flex items-center gap-1.5"><span aria-hidden className="w-3 border-t border-dashed border-slate-500" />Spend, eigene Skala</span>
        <span>
          Summe {verlauf.length} Tage: DB2 <span className="tabular-nums">{eur0(summe.db2Meta)}</span>, Marge <span className="tabular-nums">{pct(margeSumme)}</span>, Spend{" "}
          <span className="tabular-nums">{eur0(summe.spend)}</span>
        </span>
      </p>

      <details className="group">
        <summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded text-[13px] font-medium text-slate-700 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300 [&::-webkit-details-marker]:hidden">
          <span className="group-open:hidden">Alle Tage als Tabelle zeigen</span>
          <span className="hidden group-open:inline">Tabelle ausblenden</span>
        </summary>
        <div className={cn(tabelle.huelle, "mt-3")}>
          <table className={cn(tabelle.tabelle, "min-w-[600px]")}>
            <thead>
              <tr className={tabelle.kopf}>
                <th className={tabelle.th}>Tag</th>
                <th className={tabelle.thZahl}>Spend</th>
                <th className={tabelle.thZahl} title="gezählte Conversions über Meta, darunter der AOV der Meta-Käufer">Conv.</th>
                <th className={tabelle.thZahl}>Media-CPA</th>
                <th className={tabelle.thZahl}>DB2 Meta</th>
                <th className={tabelle.thZahl}>Marge</th>
                <th className={tabelle.thZahl} title="Umsatz der echten Shop-Bestellungen nach Erstattung, darunter Anzahl und DB2 Shop">Shop gesamt</th>
                {hatAmazon && <th className={tabelle.thZahl}>Amazon</th>}
                <th className={cn(tabelle.th, "pr-0")}>Ampel</th>
              </tr>
            </thead>
            <tbody>
              {neuesteZuerst.map((z) => (
                <tr key={z.tag} className={cn(tabelle.zeile, "hover:bg-slate-50", z.tag === date && "bg-slate-50")}>
                  <td className={tabelle.td}>
                    <button
                      type="button"
                      onClick={() => onDateChange(z.tag)}
                      aria-current={z.tag === date ? "date" : undefined}
                      className={cn("whitespace-nowrap rounded text-left hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300", z.tag === date && "font-semibold text-slate-900")}
                    >
                      {tagKurz(z.tag)}
                      {z.intraday && <span className="ml-1 text-[11px] font-normal text-slate-400">läuft</span>}
                    </button>
                  </td>
                  <td className={tabelle.tdZahl}>{eur(z.spend)}</td>
                  <td className={tabelle.tdZahl}><Zwei wert={int(z.nMeta)} neben={z.aovMeta ? `AOV ${eur0(z.aovMeta)}` : undefined} /></td>
                  <td className={tabelle.tdZahl}>{eur(z.cpa)}</td>
                  <td className={cn(tabelle.tdZahl, "font-medium", z.db2Meta < 0 ? "text-red-600" : "")}>{eur(z.db2Meta)}</td>
                  <td className={tabelle.tdZahl}>{pct(z.db2Marge)}</td>
                  <td className={tabelle.tdZahl}><Zwei wert={eur(z.shopUmsatzEcht)} neben={`${int(z.shopOrdersEcht)} Best. · DB2 ${eur0(z.shopDb2)}`} /></td>
                  {hatAmazon && <td className={tabelle.tdZahl}>{eur(z.amazonUmsatz)}</td>}
                  <td className={cn(tabelle.td, "pr-0")}><AmpelPunkt ampel={z.ampel} /></td>
                </tr>
              ))}
              {verlauf.length > 1 && (
                <tr>
                  <td className={cn(tabelle.td, tabelle.summe)}>Summe</td>
                  <td className={cn(tabelle.tdZahl, "font-semibold")}>{eur(summe.spend)}</td>
                  <td className={cn(tabelle.tdZahl, "font-semibold")}>{int(summe.nMeta)}</td>
                  <td className={cn(tabelle.tdZahl, "font-semibold")}>{eur(cpaSumme)}</td>
                  <td className={cn(tabelle.tdZahl, "font-semibold", summe.db2Meta < 0 ? "text-red-600" : "text-emerald-700")}>{eur(summe.db2Meta)}</td>
                  <td className={cn(tabelle.tdZahl, "font-semibold")}>{pct(margeSumme)}</td>
                  <td className={cn(tabelle.tdZahl, "font-semibold")}><Zwei wert={eur(summe.shopUmsatzEcht)} neben={`${int(summe.shopOrdersEcht)} Best.`} /></td>
                  {hatAmazon && <td className={cn(tabelle.tdZahl, "font-semibold")}>{eur(summe.amazonUmsatz)}</td>}
                  <td className={cn(tabelle.td, "pr-0")}><AmpelPunkt ampel={ampelGewinn(margeSumme, summe.nMeta, summe.spend)} /></td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
