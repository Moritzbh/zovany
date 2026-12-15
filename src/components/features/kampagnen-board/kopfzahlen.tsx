"use client";

/**
 * KAMPAGNEN-BOARD · Kopfzahlen: Tagesbudget Plan gegen live, Ziel-CPA ohne und mit Upsell, CPA bisher.
 * Die Antwort der Seite (Ausgaben, CPA, live, geplant, Freigaben) steht in `uebersicht.tsx` über den Reitern.
 */

import { useState } from "react";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Betrag, BoardAnsicht, BoardStatus } from "@/types/kampagnen-board";
import { Abschnitt, BetragEingabe, Feld, Textfeld } from "./bausteine";
import { DialogRahmen } from "./dialog-rahmen";
import { KEINE_DATEN, betragText, geld, geldKurz } from "./format";
import { useBoard } from "./kontext";

/** Anzeigen im Baum nach Status zählen (beendete Kampagnen aus dem Konto stehen im Archiv, nicht hier) */
export function anzeigenZaehlen(a: BoardAnsicht): Record<BoardStatus, number> {
  const z: Record<BoardStatus, number> = { entwurf: 0, geplant: 0, live: 0, pausiert: 0, archiviert: 0 };
  for (const k of a.kampagnen) {
    if (k.quelle === "konto" && k.status === "archiviert") continue;
    for (const s of k.adsets) for (const x of s.anzeigen) z[x.status] += 1;
  }
  return z;
}

function Wert({ label, wert, unter, ton }: { label: string; wert: string | null; unter?: React.ReactNode; ton?: "gut" | "schlecht" }) {
  return (
    <div className="min-w-0">
      <dt className="text-[12px] text-slate-500">{label}</dt>
      <dd className={cn("mt-0.5 text-[17px] font-semibold tabular-nums tracking-tight text-slate-900", !wert && "text-sm font-normal text-muted-foreground", ton === "gut" && "text-emerald-700", ton === "schlecht" && "text-red-600")}>
        {wert ?? KEINE_DATEN}
      </dd>
      {unter && <dd className="mt-0.5 text-[12px] text-slate-500">{unter}</dd>}
    </div>
  );
}

/** Planwerte (Budget und Ziele) im Reiter Liste. Was live läuft, steht oben auf der Seite, hier nur der Plan dagegen. */
export function Kopfzahlen() {
  const { ansicht, planen, waehrung } = useBoard();
  const [bearbeiten, setBearbeiten] = useState(false);
  const k = ansicht.kopf;
  const liveText = k.tagesbudgetLive === null ? `live: ${KEINE_DATEN}` : `live ${geldKurz(k.tagesbudgetLive, waehrung)} am Tag`;
  const altCpa = k.altCpaPlan && k.altCpaPlan.wert !== null ? { wert: betragText(k.altCpaPlan), unter: "laut Analyse" } : k.altCpaArchiv !== null ? { wert: geld(k.altCpaArchiv, waehrung), unter: "aus dem Archiv gerechnet" } : { wert: null, unter: "Archiv ohne Käufe oder leer" };
  const kurz = [betragText(k.tagesbudgetPlan) && `Tagesbudget ${betragText(k.tagesbudgetPlan)}`, betragText(k.zielCpa) && `Ziel-CPA ${betragText(k.zielCpa)}`].filter(Boolean).join(", ") || "noch nicht eingetragen";

  return (
    <Abschnitt
      id="budget"
      titel="Budget und Ziele"
      aufklappbar
      oeffnen={planen}
      kurz={kurz}
      aktionen={
        planen && (
          <Button variant="outline" size="sm" onClick={() => setBearbeiten(true)}>
            <Pencil /> Bearbeiten
          </Button>
        )
      }
    >
      <div className="@container">
      <dl className="grid grid-cols-2 gap-x-8 gap-y-4 @xl:grid-cols-4">
        <Wert label="Tagesbudget Plan" wert={betragText(k.tagesbudgetPlan)} unter={liveText} />
        <Wert label="Ziel-CPA" wert={betragText(k.zielCpa)} unter={k.zielCpaUpsell?.wert != null ? `mit Upsell ${betragText(k.zielCpaUpsell)}` : `mit Upsell: ${KEINE_DATEN}`} />
        <Wert label="CPA bisher" wert={altCpa.wert} unter={altCpa.unter} />
      </dl>
      </div>
      {ansicht.plan.dokument.kopf.notiz && <p className="max-w-[75ch] whitespace-pre-wrap text-sm text-muted-foreground">{ansicht.plan.dokument.kopf.notiz}</p>}
      {bearbeiten && <KopfDialog onSchliessen={() => setBearbeiten(false)} />}
    </Abschnitt>
  );
}

function KopfDialog({ onSchliessen }: { onSchliessen: () => void }) {
  const { doc, aendernDialog, waehrung } = useBoard();
  const [tagesbudget, setTagesbudget] = useState<Betrag | null>(doc.kopf.tagesbudget);
  const [zielCpa, setZielCpa] = useState<Betrag | null>(doc.kopf.zielCpa);
  const [zielCpaUpsell, setZielCpaUpsell] = useState<Betrag | null>(doc.kopf.zielCpaUpsell);
  const [altCpa, setAltCpa] = useState<Betrag | null>(doc.kopf.altCpa);
  const [notiz, setNotiz] = useState(doc.kopf.notiz ?? "");
  const std = waehrung || "EUR";

  return (
    <DialogRahmen
      offen
      onSchliessen={onSchliessen}
      titel="Kopfzahlen"
      beschreibung="Budget und Zielwerte aus der Planung. Leere Felder zeigt das Board als „keine Daten“."
      onSpeichern={() => {
        for (const [n, b] of [["Tagesbudget", tagesbudget], ["Ziel-CPA", zielCpa], ["Ziel-CPA mit Upsell", zielCpaUpsell], ["CPA bisher", altCpa]] as const)
          if (b && b.wert === null) return `${n}: bitte eine Zahl eintragen oder das Feld leeren.`;
        return aendernDialog("Kopfzahlen", (d) => {
          d.kopf = { tagesbudget, zielCpa, zielCpaUpsell, altCpa, ...(notiz.trim() ? { notiz: notiz.trim() } : {}) };
        });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <BetragEingabe label="Tagesbudget gesamt" wert={tagesbudget} onChange={setTagesbudget} standardWaehrung={std} zusatz />
        <BetragEingabe label="CPA bisher (leer: aus dem Archiv gerechnet)" wert={altCpa} onChange={setAltCpa} standardWaehrung={std} />
        <BetragEingabe label="Ziel-CPA ohne Upsell" wert={zielCpa} onChange={setZielCpa} standardWaehrung={std} />
        <BetragEingabe label="Ziel-CPA mit Upsell" wert={zielCpaUpsell} onChange={setZielCpaUpsell} standardWaehrung={std} />
      </div>
      <Feld label="Notiz">{(id) => <Textfeld id={id} value={notiz} onChange={(e) => setNotiz(e.target.value)} rows={2} placeholder="z. B. Upsell nicht umgesetzt, deshalb gilt der Wert ohne Upsell" />}</Feld>
    </DialogRahmen>
  );
}
