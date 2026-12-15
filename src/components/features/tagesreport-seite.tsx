"use client";

/**
 * TAGESREPORT · Ansicht „Seite“ im Anzeigen-Detail: was die Besucher jeder Anzeige an dem Tag auf der Seite taten
 * (PostHog). Sitzungen, dann Kaufblock gesehen, Kaufknopf im Bild, Warenkorb und Checkout je Besuch einer Seite mit
 * Kaufknopf. Ältere gespeicherte Reports kennen den Kaufblock nicht, die Zelle bleibt dann leer. Erscheint nur, wenn mindestens eine
 * Anzeige `seite` hat; fehlende Werte bleiben leer, nie 0.
 */

import { tabelle } from "@/components/app/baukasten";
import { cn } from "@/lib/utils";
import type { Tagesreport, TagesreportAd } from "@/types/tagesreport";
import { ohneKaufknopf, quoteWert, type TagesreportSeite } from "@/types/seiten-funnel";

const prozentFormat = new Intl.NumberFormat("de-DE", { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 });
const ganz = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 });

export function hatSeite(ads: TagesreportAd[]): boolean {
  return ads.some((a) => !!a.seite);
}

function Leer() {
  return (
    <span title="nicht gemessen" className="relative text-slate-300">
      <span aria-hidden>–</span>
      <span className="sr-only">nicht gemessen</span>
    </span>
  );
}

function Zellen({ s, stark }: { s: TagesreportSeite | null | undefined; stark?: boolean }) {
  const q = (x: number | null | undefined) => (x === null || x === undefined ? <Leer /> : prozentFormat.format(x));
  const k = cn(tabelle.tdZahl, stark && "font-semibold");
  return (
    <>
      <td className={k}>{s ? ganz.format(s.sitzungen) : <Leer />}</td>
      {s && ohneKaufknopf(s) ? (
        <td colSpan={4} className={cn(tabelle.td, "text-xs text-slate-600")}>
          kein Kaufknopf auf der Seite
        </td>
      ) : (
        <>
          <td className={k}>{s ? q(quoteWert(s, "kaufblock")) : <Leer />}</td>
          <td className={k}>{s ? q(quoteWert(s, "kaufbereich")) : <Leer />}</td>
          <td className={k}>{s ? q(quoteWert(s, "warenkorb")) : <Leer />}</td>
          <td className={k}>{s ? q(quoteWert(s, "checkout")) : <Leer />}</td>
        </>
      )}
    </>
  );
}

/** Seiten-Funnel je Anzeige, dazu die Summe aller Meta-Sitzungen des Tages, wenn der Report sie hat. */
export function SeiteTabelle({ r, ads }: { r: Tagesreport; ads: TagesreportAd[] }) {
  return (
    <table className={cn(tabelle.tabelle, "min-w-[600px]")}>
      <thead>
        <tr className={tabelle.kopf}>
          <th className={tabelle.th}>Anzeige</th>
          <th className={tabelle.thZahl}>Sitzungen</th>
          <th className={tabelle.thZahl} title="Kaufblock gesehen">Kaufblock</th>
          <th className={tabelle.thZahl} title="Kaufknopf im Bild">Knopf im Bild</th>
          <th className={tabelle.thZahl}>Warenkorb</th>
          <th className={tabelle.thZahl}>Checkout</th>
        </tr>
      </thead>
      <tbody>
        {ads.map((a) => (
          <tr key={a.adId} className={tabelle.zeile}>
            <td className={cn(tabelle.td, "break-words")}>{a.anzeige}</td>
            <Zellen s={a.seite} />
          </tr>
        ))}
        {r.seite && (
          <tr>
            <td className={cn(tabelle.td, tabelle.summe)}>Alle Meta-Sitzungen</td>
            <Zellen s={r.seite} stark />
          </tr>
        )}
      </tbody>
    </table>
  );
}
