"use client";

/**
 * Aufschlüsselung der Profitabilität: Kampagne, darunter Anzeigengruppe und Anzeige, je Ebene nach DB2 sortiert.
 * Oben trägt, unten zieht runter. Die Summe aller Zeilen (inklusive Rest) ist genau die Bilanz; blended steht nur als
 * Summenzeile. Vorgabe (16.09.2026): nie nur blended entscheiden.
 * Beitrag zum DB2 als Balken auf einer gemeinsamen Skala für alle Ebenen, Null in der Mitte: rechts trägt, links zieht runter.
 */

import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { Abschnitt, Hinweis, tabelle } from "@/components/app/baukasten";
import { cn } from "@/lib/utils";
import type { Profitabilitaet, ProfitEbene } from "@/types/profitabilitaet";
import { csvKampagnen } from "./csv";
import { db2Farbe, eur, int, num, pct, sichtbarImBaum } from "./format";

const kaeufe = (n: number) => `${int(n)} ${n === 1 ? "Kauf" : "Käufe"}`;

const textLink = "text-[13px] font-medium text-slate-600 underline-offset-4 hover:text-slate-900 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 rounded-sm";

/** Spalten, die in schmalen Containern wegfallen (Umsatz, Beitrag). Die Tabelle scrollt so nie seitlich. */
const mittel = "hidden @md:table-cell";
const breit = "hidden @2xl:table-cell";
const sehrBreit = "hidden @2xl:table-cell";

export function KampagnenBaum({ data }: { data: Profitabilitaet }) {
  const s = data.summe;
  const baum = data.baum.filter(sichtbarImBaum);
  const kampagnen = baum.filter((e) => e.ebene === "kampagne");
  const [offen, setOffen] = useState<Set<string>>(() => new Set(kampagnen.length === 1 ? [`k|${kampagnen[0].name}`] : []));
  const aufklappbar = kampagnen.flatMap((k) => [`k|${k.name}`, ...k.kinder.filter(sichtbarImBaum).map((g) => `g|${k.name}|${g.name}`)]);
  const allesOffen = aufklappbar.length > 0 && aufklappbar.every((x) => offen.has(x));
  const umschalten = (schluessel: string) =>
    setOffen((vorher) => {
      const neu = new Set(vorher);
      if (neu.has(schluessel)) neu.delete(schluessel);
      else neu.add(schluessel);
      return neu;
    });
  const max = Math.max(1, ...baum.map((e) => Math.abs(e.db2)));

  // Einordnung nur über Kampagnen mit Spend: eine Kampagne ohne Spend im Zeitraum trägt nichts, ihr Kauf kam aus einem Klick davor
  const mitSpend = kampagnen.filter((e) => e.spend >= 0.5);
  const nachlaufend = kampagnen.filter((e) => e.spend < 0.5);
  const plus = mitSpend.filter((e) => e.db2 >= 0);
  const minus = mitSpend.filter((e) => e.db2 < 0);
  const summeVon = (l: ProfitEbene[], f: (e: ProfitEbene) => number) => l.reduce((a, e) => a + f(e), 0);
  const anteil = (l: ProfitEbene[]) => (s.spend > 0 ? summeVon(l, (e) => e.spend) / s.spend : null);
  const traegt = plus[0];
  const zieht = minus[minus.length - 1];

  return (
    <Abschnitt
      titel="Je Kampagne"
      text="Nach DB2 sortiert: oben trägt, unten zieht runter. Ein Klick auf den Namen zeigt Anzeigengruppen und Anzeigen."
      aktionen={
        kampagnen.length > 0 && (
          <>
            <button type="button" className={textLink} onClick={() => setOffen(allesOffen ? new Set() : new Set(aufklappbar))}>
              {allesOffen ? "Alle zuklappen" : "Alle aufklappen"}
            </button>
            <span aria-hidden className="text-slate-300">|</span>
            <button type="button" className={textLink} onClick={() => csvKampagnen(data)}>
              CSV
            </button>
          </>
        )
      }
    >
      {kampagnen.length === 0 ? (
        <p className="py-6 text-[14px] text-slate-500">Keine Auslieferung im Zeitraum. Sobald Meta ausliefert und ein Tagesreport gezogen ist, steht hier jede Kampagne.</p>
      ) : (
        <div className="@container">
          {mitSpend.length > 1 && (
            <div className="mb-4 grid gap-x-8 gap-y-2 text-[13px] text-slate-600 @xl:grid-cols-2">
              <p>
                <span className="font-medium text-slate-900">
                  {plus.length} von {mitSpend.length} im Plus
                </span>
                , zusammen <span className="tabular-nums text-slate-900">{eur(summeVon(plus, (e) => e.db2))}</span> bei {pct(anteil(plus))} des Spends.
                {traegt && (
                  <>
                    {" "}
                    Trägt am meisten: <span className="text-slate-900">{traegt.name}</span>.
                  </>
                )}
              </p>
              <p>
                <span className="font-medium text-slate-900">
                  {minus.length} von {mitSpend.length} im Minus
                </span>
                {minus.length > 0 ? (
                  <>
                    , zusammen <span className="tabular-nums text-slate-900">{eur(summeVon(minus, (e) => e.db2))}</span> bei {pct(anteil(minus))} des Spends. Zieht am stärksten runter:{" "}
                    <span className="text-slate-900">{zieht.name}</span>.
                  </>
                ) : (
                  "."
                )}
              </p>
            </div>
          )}

          <div className={tabelle.huelle}>
            <table className={tabelle.tabelle}>
              <thead>
                <tr className={tabelle.kopf}>
                  <th className={tabelle.th}>Kampagne, Anzeigengruppe, Anzeige</th>
                  <th className={tabelle.thZahl}>
                    Spend<span className={tabelle.neben}>Anteil</span>
                  </th>
                  <th className={cn(tabelle.thZahl, mittel)}>
                    Käufe<span className={tabelle.neben}>CPA</span>
                  </th>
                  <th className={cn(tabelle.thZahl, breit)}>
                    Umsatz<span className={tabelle.neben}>ROAS</span>
                  </th>
                  <th className={tabelle.thZahl}>
                    DB2<span className={tabelle.neben}>Marge</span>
                  </th>
                  <th className={cn(tabelle.th, sehrBreit, "w-44")}>
                    Beitrag<span className={tabelle.neben}>zum DB2, Null in der Mitte</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {baum.map((k) => (
                  <BaumZeilen key={`${k.ebene}|${k.name}`} e={k} schluessel={`k|${k.name}`} tiefe={0} offen={offen} umschalten={umschalten} max={max} />
                ))}
                <tr className="border-t-2 border-slate-300 align-top">
                  <td className={cn(tabelle.td, tabelle.summe)}>
                    Meta gesamt
                    <span className={tabelle.neben}>blended, gleich der Bilanz</span>
                  </td>
                  <td className={cn(tabelle.tdZahl, tabelle.summe)}>{eur(s.spend)}</td>
                  <td className={cn(tabelle.tdZahl, tabelle.summe, mittel)}>
                    {int(s.nMeta)}
                    <span className={tabelle.neben}>{eur(s.cpa)}</span>
                  </td>
                  <td className={cn(tabelle.tdZahl, tabelle.summe, breit)}>
                    {eur(s.metaUmsatz)}
                    <span className={tabelle.neben}>{num(s.roasEcht)}</span>
                  </td>
                  <td className={cn(tabelle.tdZahl, tabelle.summe)}>
                    <span className={s.spend > 0 ? db2Farbe(s.db2Meta) : undefined}>{eur(s.db2Meta)}</span>
                    <span className={tabelle.neben}>{pct(s.db2Marge)}</span>
                  </td>
                  <td className={cn(tabelle.td, sehrBreit)} />
                </tr>
              </tbody>
            </table>
          </div>

          <div className="mt-3 space-y-1">
            {mitSpend.length > 1 && nachlaufend.length > 0 && (
              <Hinweis>
                Nicht in der Einordnung oben: {kaeufe(summeVon(nachlaufend, (e) => e.conversions))} über Anzeigen ohne Spend im Zeitraum (der Klick lag davor), DB2{" "}
                {eur(summeVon(nachlaufend, (e) => e.db2))}. Sie stehen in der Tabelle unter den Kampagnen mit Spend.
              </Hinweis>
            )}
            <Hinweis>
              „Keiner Anzeige zugeordnet“ sind gezählte Käufe ohne eindeutige Anzeige und Korrekturen, die nur in der Tagessumme stehen. Rechnung und Kostenmodell stehen unten unter „So wird gerechnet“.
            </Hinweis>
          </div>
        </div>
      )}
    </Abschnitt>
  );
}

function BaumZeilen({
  e,
  schluessel,
  tiefe,
  offen,
  umschalten,
  max,
}: {
  e: ProfitEbene;
  schluessel: string;
  tiefe: number;
  offen: Set<string>;
  umschalten: (schluessel: string) => void;
  max: number;
}) {
  const kinder = e.kinder.filter(sichtbarImBaum);
  const istOffen = offen.has(schluessel);
  const ohneSpend = e.ebene !== "rest" && e.spend < 0.5;
  const tageText = ohneSpend ? "ohne Spend im Zeitraum, Kauf nach einem Klick davor" : `${e.tage} ${e.tage === 1 ? "Tag" : "Tage"} mit Spend`;
  const unterzeile =
    e.ebene === "kampagne"
      ? `${kinder.length} ${kinder.length === 1 ? "Anzeigengruppe" : "Anzeigengruppen"}, ${tageText}`
      : e.ebene === "adset"
        ? `${kinder.length} ${kinder.length === 1 ? "Anzeige" : "Anzeigen"}${ohneSpend ? `, ${tageText}` : ""}`
        : e.ebene === "anzeige"
          ? tageText
          : null;
  const leer = (x: number) => e.conversions === 0 && Math.abs(x) < 0.005;
  const kampagne = e.ebene === "kampagne";
  const rest = e.ebene === "rest";
  const zahl = cn(tabelle.tdZahl, !kampagne && "text-slate-700");

  return (
    <>
      <tr className={cn(tabelle.zeile, kampagne && "bg-slate-50")}>
        <td className={cn(tabelle.td, "min-w-[128px] @xl:min-w-[160px]", kampagne ? "font-medium text-slate-900" : "text-slate-700", rest && "italic text-slate-500")}>
          <div style={{ paddingLeft: `${tiefe * 1.25}rem` }}>
            {kinder.length > 0 ? (
              <button
                type="button"
                onClick={() => umschalten(schluessel)}
                aria-expanded={istOffen}
                className="flex items-start gap-1.5 rounded-sm text-left hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
              >
                <ChevronRight aria-hidden className={cn("mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform motion-reduce:transition-none", istOffen && "rotate-90")} />
                <span className="[overflow-wrap:anywhere]">{e.name}</span>
              </button>
            ) : (
              <div className="pl-5 [overflow-wrap:anywhere]">{e.name}</div>
            )}
            {unterzeile && <span className={cn(tabelle.neben, "pl-5")}>{unterzeile}</span>}
          </div>
        </td>
        <td className={zahl}>
          {eur(e.spend)}
          {e.spend >= 0.5 && <span className={tabelle.neben}>{pct(e.anteilSpend)}</span>}
        </td>
        <td className={cn(zahl, mittel)}>
          {int(e.conversions)}
          {e.cpa !== null && e.spend >= 0.5 && <span className={tabelle.neben}>{eur(e.cpa)}</span>}
        </td>
        <td className={cn(zahl, breit)}>
          {leer(e.umsatz) ? "" : eur(e.umsatz)}
          {e.roasEcht !== null && !leer(e.umsatz) && <span className={tabelle.neben}>{num(e.roasEcht)}</span>}
        </td>
        <td className={cn(tabelle.tdZahl, "font-medium")}>
          <span className={db2Farbe(e.db2)}>{eur(e.db2)}</span>
          {e.db2Marge !== null && <span className={tabelle.neben}>{pct(e.db2Marge)}</span>}
        </td>
        <td className={cn(tabelle.td, sehrBreit, "align-middle")}>
          <BeitragBalken wert={e.db2} max={max} />
        </td>
      </tr>
      {istOffen &&
        kinder.map((c) => (
          <BaumZeilen key={`${c.ebene}|${c.adset ?? ""}|${c.name}`} e={c} schluessel={`g|${e.kampagne}|${c.name}`} tiefe={tiefe + 1} offen={offen} umschalten={umschalten} max={max} />
        ))}
    </>
  );
}

/** DB2 als Balken um eine Nulllinie: rechts trägt, links zieht runter. Maßstab ist die größte Zeile im Baum. */
function BeitragBalken({ wert, max }: { wert: number; max: number }) {
  const breite = Math.min(50, (Math.abs(wert) / max) * 50);
  return (
    <div className="relative mt-1 h-2.5 w-36 rounded-[2px] bg-slate-100" aria-hidden>
      <div className="absolute -inset-y-1 left-1/2 w-px bg-slate-400" />
      <div
        className={cn("absolute inset-y-0", wert < 0 ? "rounded-l-[2px] bg-red-500" : "rounded-r-[2px] bg-emerald-600")}
        style={wert < 0 ? { right: "50%", width: `${breite}%` } : { left: "50%", width: `${breite}%` }}
      />
    </div>
  );
}
