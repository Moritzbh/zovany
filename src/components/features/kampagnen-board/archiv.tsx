"use client";

/**
 * KAMPAGNEN-BOARD · Archiv: beendete Kampagnen aus dem Konto mit Laufzeitwerten und Summenzeile.
 * Summen nur über vorhandene Werte; CPA der Summe = Spend / Käufe Klick.
 */

import { cn } from "@/lib/utils";
import { Abschnitt, TabelleRahmen, cpaTon } from "./bausteine";
import { KEINE_DATEN, geld, kaeufe, spanne, zahl, zeitpunkt } from "./format";
import { useBoard } from "./kontext";

export function Archiv() {
  const { ansicht, waehrung, zielCpaKonto } = useBoard();
  const zeilen = [...ansicht.archiv].sort((a, b) => (b.spend ?? -1) - (a.spend ?? -1));
  if (!zeilen.length) return null;

  const summe = (f: (z: (typeof zeilen)[number]) => number | null) => {
    const w = zeilen.map(f).filter((x): x is number => x !== null);
    return w.length ? w.reduce((s, x) => s + x, 0) : null;
  };
  const spend = summe((z) => z.spend);
  const klick = summe((z) => z.kaeufeKlick);
  const view = summe((z) => z.kaeufeView);
  const anzeigen = zeilen.reduce((s, z) => s + z.anzeigen, 0);
  const cpa = spend !== null && klick ? spend / klick : null;
  const staende = zeilen.map((z) => z.stand).filter((x): x is string => !!x).sort();
  const nieGelesen = zeilen.filter((z) => !z.stand).length;

  const cpaZelle = (c: number | null, s: number | null) =>
    c !== null ? <span className={cn(cpaTon(c, zielCpaKonto) === "schlecht" && "font-semibold text-red-700", cpaTon(c, zielCpaKonto) === "gut" && "font-semibold text-emerald-700")}>{geld(c, waehrung)}</span> : s ? <span className="text-muted-foreground">kein Kauf</span> : <span className="text-muted-foreground">{KEINE_DATEN}</span>;

  return (
    <Abschnitt
      id="archiv"
      titel="Archiv"
      aufklappbar
      kurz={`${zeilen.length} beendete ${zeilen.length === 1 ? "Kampagne" : "Kampagnen"}${spend !== null ? `, zusammen ${geld(spend, waehrung, 0)}` : ""}`}
      beschreibung={
        <>
          Beendete Kampagnen im Konto, Werte über die ganze Laufzeit
          {staende.length ? `, gelesen am ${zeitpunkt(staende[staende.length - 1])}` : ""}
          {nieGelesen ? `. ${nieGelesen} ${nieGelesen === 1 ? "Kampagne wurde" : "Kampagnen wurden"} noch nie gelesen` : ""}.
        </>
      }
    >
      <TabelleRahmen label="Archiv" minBreite={880}>
        <thead>
          <tr>
            <th>Kampagne</th>
            <th>Laufzeit</th>
            <th className="text-right">Anzeigen</th>
            <th className="text-right">Spend</th>
            <th className="text-right">Käufe Klick</th>
            <th className="text-right">Käufe View</th>
            <th className="text-right">CPA Klick</th>
          </tr>
        </thead>
        <tbody>
          {zeilen.map((z) => (
            <tr key={z.campaignId}>
              <td className="max-w-[22rem]">
                <div className="font-medium text-slate-900 [overflow-wrap:anywhere]">{z.name}</div>
                <div className="text-xs text-muted-foreground">{z.status}</div>
              </td>
              <td className="whitespace-nowrap text-slate-700">{spanne(z.von, z.bis) ?? KEINE_DATEN}</td>
              <td className="text-right">{zahl(z.anzeigen)}</td>
              <td className="text-right">{geld(z.spend, waehrung) ?? <span className="text-muted-foreground">{KEINE_DATEN}</span>}</td>
              <td className="text-right">{kaeufe(z.kaeufeKlick) ?? <span className="text-muted-foreground">{KEINE_DATEN}</span>}</td>
              <td className="text-right">{kaeufe(z.kaeufeView) ?? <span className="text-muted-foreground">{KEINE_DATEN}</span>}</td>
              <td className="text-right">{cpaZelle(z.cpaKlick, z.spend)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="font-semibold text-slate-900 [&_td]:border-t-2 [&_td]:border-slate-900 [&_td]:px-3 [&_td]:py-2.5">
            <td>Summe, {zeilen.length} Kampagnen</td>
            <td />
            <td className="text-right">{zahl(anzeigen)}</td>
            <td className="text-right">{geld(spend, waehrung) ?? KEINE_DATEN}</td>
            <td className="text-right">{kaeufe(klick) ?? KEINE_DATEN}</td>
            <td className="text-right">{kaeufe(view) ?? KEINE_DATEN}</td>
            <td className="text-right">{cpaZelle(cpa, spend)}</td>
          </tr>
        </tfoot>
      </TabelleRahmen>
    </Abschnitt>
  );
}
