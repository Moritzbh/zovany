"use client";

/**
 * SEITEN-ANALYSE · Lage: der ruhige Überblick des ganzen Shops über der Liste der Seiten (die in der Übersicht die
 * eine betonte Stelle ist). Ohne Karte, im System der Daten-Fläche.
 *
 * Ein Satz sagt, wie viele Besuche an welchem Schritt übrig bleiben. Links der Funnel als Balken mit
 * dem größten Abbruch in Orange (aus dem Seiten-Funnel), rechts vier Kennzahlen gegen den Zeitraum davor und der
 * Verlauf je Tag. Nicht importierte Tage stehen als schraffierte Lücke da, nie als 0.
 */

import { useState } from "react";
import { ArrowDownRight, ArrowRight, ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Lage, SeitenAnalyseAnsicht, TagesPunkt } from "@/types/seiten-analyse";
import { schrittWert } from "@/types/seiten-funnel";
import { anzahl, prozent } from "../kampagnen-board/seiten-funnel/daten";
import { BALKEN, FunnelBalken } from "../kampagnen-board/seiten-funnel/teile";
import { spanne } from "../kampagnen-board/format";
import { tagKurz, veraenderungAnzahl, veraenderungQuote, type Veraenderung } from "./daten";
import { QuelleAufklapper } from "./quelle";
import { FOKUS } from "./teile";

/** Der Satz über dem Funnel, nur aus gemessenen Schritten */
function lageSatz(l: Lage): string {
  const s = l.kennzahlen.schritte;
  const teile: string[] = [];
  const kaufblock = schrittWert(l.kennzahlen, "kaufblock");
  const imBild = schrittWert(l.kennzahlen, "kaufbereich");
  if (kaufblock !== null) teile.push(`sehen ${anzahl(kaufblock)} den Kaufblock`);
  if (imBild !== null) teile.push(`${imBild === 1 ? "hat" : "haben"} ${anzahl(imBild)} den Kaufknopf im Bild`);
  if (s.kaufknopf !== null) teile.push(`${s.kaufknopf === 1 ? "klickt" : "klicken"} ${anzahl(s.kaufknopf)} den Kaufknopf`);
  if (s.kauf !== null) teile.push(`${s.kauf === 1 ? "kauft" : "kaufen"} ${anzahl(s.kauf)}`);
  const besuche = `${anzahl(l.kennzahlen.sitzungen)} ${l.kennzahlen.sitzungen === 1 ? "Besuch" : "Besuchen"}`;
  if (!teile.length) return `${besuche.replace("Besuchen", "Besuche")} im Zeitraum, die Schritte danach sind nicht gemessen.`;
  const liste = teile.length > 1 ? `${teile.slice(0, -1).join(", ")} und ${teile[teile.length - 1]}` : teile[0];
  return `Von ${besuche} ${liste}.${s.kauf === null ? " Käufe sind nicht gemessen." : ""}`;
}

export function LageFeld({ d }: { d: SeitenAnalyseAnsicht }) {
  const l = d.lage;
  const k = l.kennzahlen;
  const v = l.vorher;
  const a = l.ankunft;
  return (
    <section aria-labelledby="lage-titel" className="min-w-0 border-b border-slate-200 pb-2">
      <div>
        <h2 id="lage-titel" className="max-w-[70ch] text-pretty text-[15px] font-semibold leading-snug text-slate-900">
          {lageSatz(l)}
        </h2>
        <p className="mt-1 text-[13px] text-slate-500">
          Ganzer Shop, {spanne(d.zeitraum.von, d.zeitraum.bis)}, Quoten je Besuch einer Seite mit Kaufknopf.
        </p>

        <div className="mt-5 grid gap-x-8 gap-y-6 @3xl:grid-cols-[minmax(0,1fr)_21rem]">
          <FunnelBalken k={k} />

          <div className="min-w-0 space-y-5 @3xl:border-l @3xl:border-slate-200 @3xl:pl-8">
            <dl className="grid grid-cols-2 gap-x-5 gap-y-4">
              <Kennzahl label="Sitzungen" wert={anzahl(k.sitzungen)} aenderung={veraenderungAnzahl(k.sitzungen, v?.sitzungen)} ohneVergleich={!v} />
              <Kennzahl label="Kaufknopf geklickt" titel="Anteil der Besuche einer Seite mit Kaufknopf, die den Kaufknopf klicken" wert={prozent(k.quoten.kaufknopf)} aenderung={veraenderungQuote(k.quoten.kaufknopf, v?.quoten.kaufknopf)} ohneVergleich={!v} />
              <Kennzahl label="Kauf" titel="Anteil der Besuche einer Seite mit Kaufknopf, die kaufen" wert={prozent(k.quoten.kauf)} aenderung={veraenderungQuote(k.quoten.kauf, v?.quoten.kauf)} ohneVergleich={!v} />
              <Kennzahl
                label="Ankunft"
                titel="Sitzungen mit Kennung einer Anzeige je Link-Klick laut Meta"
                wert={prozent(a.quote)}
                zusatz={a.linkKlicks !== null ? `${anzahl(a.sitzungen)} Sitzungen auf ${anzahl(a.linkKlicks)} Link-Klicks` : "ohne Link-Klicks aus Meta"}
              />
            </dl>
            <Verlauf tage={l.verlauf} jeTag={l.jeTag} />
          </div>
        </div>
      </div>
      <QuelleAufklapper quelle={l.quelle} was="Lage" className="mt-1" />
    </section>
  );
}

function Kennzahl({ label, titel, wert, aenderung, zusatz, ohneVergleich = false }: { label: string; titel?: string; wert: string | null; aenderung?: Veraenderung | null; zusatz?: string; ohneVergleich?: boolean }) {
  const Pfeil = aenderung?.richtung === "mehr" ? ArrowUpRight : aenderung?.richtung === "weniger" ? ArrowDownRight : ArrowRight;
  return (
    <div className="min-w-0" title={titel}>
      <dt className="text-xs text-slate-600">{label}</dt>
      <dd>
        <span title={wert ? undefined : "nicht gemessen"} className={cn("block text-2xl font-semibold leading-8 tracking-tight text-slate-900", !wert && "text-sm font-normal text-slate-600")}>
          {wert ?? "nicht gemessen"}
        </span>
        {wert && aenderung && (
          <span className="flex items-start gap-1 text-xs leading-4 text-slate-600">
            <Pfeil className="mt-px size-3.5 shrink-0 text-slate-500" aria-hidden />
            <span className="tabular-nums">{aenderung.text}</span>
          </span>
        )}
        {wert && !aenderung && !zusatz && <span className="block text-xs leading-4 text-slate-600">{ohneVergleich ? "Zeitraum davor nicht importiert" : "davor nicht gemessen"}</span>}
        {zusatz && <span className="block text-xs leading-4 tabular-nums text-slate-600">{zusatz}</span>}
      </dd>
    </div>
  );
}

const SCHRAFFUR = "repeating-linear-gradient(135deg, var(--color-slate-300) 0 1.5px, transparent 1.5px 6px)";

/** Sitzungen je Tag als schmale Säulen. Zeigen oder Pfeiltasten nennen den Tag, nicht importierte Tage sind schraffiert. */
function Verlauf({ tage, jeTag }: { tage: TagesPunkt[]; jeTag: number | null }) {
  const [aktiv, setAktiv] = useState<number | null>(null);
  if (!tage.length) return null;
  const max = Math.max(1, ...tage.map((t) => t.sitzungen));
  const fehlend = tage.filter((t) => !t.importiert).length;
  const t = aktiv !== null ? tage[aktiv] : null;
  const ruhe = jeTag !== null ? `im Mittel ${anzahl(Math.round(jeTag))} am Tag` : "";

  function taste(e: React.KeyboardEvent) {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight" && e.key !== "Escape") return;
    e.preventDefault();
    if (e.key === "Escape") return setAktiv(null);
    setAktiv((i) => {
      const start = i ?? (e.key === "ArrowRight" ? -1 : tage.length);
      return Math.max(0, Math.min(tage.length - 1, start + (e.key === "ArrowRight" ? 1 : -1)));
    });
  }

  return (
    <figure className="min-w-0">
      <figcaption className="mb-2 flex items-baseline justify-between gap-3 text-xs text-slate-600">
        <span>Sitzungen je Tag</span>
        <span aria-live="polite" className="min-w-0 truncate text-right tabular-nums text-slate-900">
          {t ? `${tagKurz(t.tag)} ${t.importiert ? `${anzahl(t.sitzungen)} Sitzungen` : "nicht importiert"}` : <span className="text-slate-600">{ruhe}</span>}
        </span>
      </figcaption>
      <div
        role="group"
        tabIndex={0}
        aria-label={`Sitzungen je Tag, ${tage.length} Tage. Mit den Pfeiltasten einen Tag wählen.`}
        onKeyDown={taste}
        onBlur={() => setAktiv(null)}
        onMouseLeave={() => setAktiv(null)}
        className={cn("flex h-16 items-stretch gap-0.5 rounded-sm border-b border-slate-300", FOKUS)}
      >
        {tage.map((x, i) => (
          <div key={x.tag} onMouseEnter={() => setAktiv(i)} onTouchStart={() => setAktiv(i)} className={cn("flex min-w-0 flex-1 items-end justify-center", aktiv === i && "bg-slate-100")}>
            {x.importiert ? (
              x.sitzungen > 0 && <span className="block w-full max-w-6 rounded-t-[4px]" style={{ height: `max(${(x.sitzungen / max) * 100}%, 2px)`, background: BALKEN, opacity: aktiv === null || aktiv === i ? 1 : 0.55 }} />
            ) : (
              <span className="block h-full w-full max-w-6 rounded-t-[4px]" style={{ backgroundImage: SCHRAFFUR }} />
            )}
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[11px] tabular-nums text-slate-600">
        <span>{tagKurz(tage[0].tag)}</span>
        {fehlend > 0 && (
          <span className="inline-flex items-center gap-1">
            <span aria-hidden className="inline-block size-2.5 rounded-[2px]" style={{ backgroundImage: SCHRAFFUR }} /> nicht importiert
          </span>
        )}
        <span>{tagKurz(tage[tage.length - 1].tag)}</span>
      </div>
      <table className="sr-only">
        <caption>Sitzungen je Tag</caption>
        <tbody>
          {tage.map((x) => (
            <tr key={x.tag}>
              <th scope="row">{tagKurz(x.tag)}</th>
              <td>{x.importiert ? anzahl(x.sitzungen) : "nicht importiert"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
