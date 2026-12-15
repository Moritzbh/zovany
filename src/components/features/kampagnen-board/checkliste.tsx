"use client";

/**
 * KAMPAGNEN-BOARD · Checkliste vor dem Start. Status umschalten speichert sofort.
 */

import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { CHECK_STATUS, type Checkpunkt } from "@/types/kampagnen-board";
import { Abschnitt, BearbeitenKnopf, Feld, LoeschenKnopf, ReihenfolgeKnoepfe, Textfeld } from "./bausteine";
import { DialogRahmen } from "./dialog-rahmen";
import { useBoard } from "./kontext";
import { entfernen, neueId, verschieben } from "./plan-ansicht";

type CheckStatus = (typeof CHECK_STATUS)[number];
const LABEL: Record<CheckStatus, string> = { offen: "offen", erledigt: "erledigt", abgelegt: "abgelegt" };
const AKTIV: Record<CheckStatus, string> = {
  offen: "bg-amber-100 text-amber-900",
  erledigt: "bg-emerald-100 text-emerald-900",
  abgelegt: "bg-slate-200 text-slate-700",
};

export function Checkliste() {
  const { ansicht, planen, aendern } = useBoard();
  const [dialog, setDialog] = useState<Checkpunkt | "neu" | null>(null);
  const punkte = ansicht.checkliste;
  const offen = punkte.filter((p) => p.status === "offen").length;

  if (!punkte.length && !planen) return null;

  return (
    <Abschnitt
      id="checkliste"
      titel="Checkliste vor dem Start"
      aufklappbar
      oeffnen={planen}
      kurz={punkte.length ? (offen ? `${offen} von ${punkte.length} offen` : "alles erledigt oder abgelegt") : "noch keine Punkte"}
      aktionen={
        planen && (
          <Button variant="outline" size="sm" onClick={() => setDialog("neu")}>
            <Plus /> Punkt
          </Button>
        )
      }
    >
      {punkte.length === 0 ? (
        <p className="rounded-xl border border-dashed px-4 py-5 text-sm text-muted-foreground">Noch keine Punkte. Was muss stimmen, bevor der erste Euro läuft?</p>
      ) : (
        <ul className="divide-y rounded-xl border bg-white">
          {punkte.map((p, i) => (
            <li key={p.id} className="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className={cn("text-sm text-slate-900", p.status !== "offen" && "text-slate-500", p.status === "abgelegt" && "line-through decoration-slate-300")}>{p.text}</p>
                {p.notiz && <p className="text-xs text-muted-foreground">{p.notiz}</p>}
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-1">
                <div role="radiogroup" aria-label={`Status: ${p.text}`} className="flex rounded-lg bg-slate-100 p-0.5">
                  {CHECK_STATUS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      role="radio"
                      aria-checked={p.status === s}
                      onClick={() => p.status !== s && aendern(`Checkliste: ${LABEL[s]}`, (d) => { const x = d.checkliste.find((c) => c.id === p.id); if (x) x.status = s; })}
                      className={cn(
                        "min-h-9 rounded-md px-2.5 text-xs font-medium text-slate-500 transition-colors hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 sm:min-h-7",
                        p.status === s && AKTIV[s]
                      )}
                    >
                      {LABEL[s]}
                    </button>
                  ))}
                </div>
                {planen && (
                  <>
                    <BearbeitenKnopf label="Punkt bearbeiten" onClick={() => setDialog(p)} />
                    <ReihenfolgeKnoepfe was="Punkt" erstes={i === 0} letztes={i === punkte.length - 1} onHoch={() => aendern("Checkliste sortiert", (d) => verschieben(d.checkliste, p.id, -1))} onRunter={() => aendern("Checkliste sortiert", (d) => verschieben(d.checkliste, p.id, 1))} />
                    <LoeschenKnopf was="Punkt" onLoeschen={() => aendern("Punkt gelöscht", (d) => entfernen(d.checkliste, p.id))} />
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {dialog && <PunktDialog punkt={dialog === "neu" ? null : dialog} onSchliessen={() => setDialog(null)} />}
    </Abschnitt>
  );
}

function PunktDialog({ punkt, onSchliessen }: { punkt: Checkpunkt | null; onSchliessen: () => void }) {
  const { aendernDialog } = useBoard();
  const [text, setText] = useState(punkt?.text ?? "");
  const [notiz, setNotiz] = useState(punkt?.notiz ?? "");
  return (
    <DialogRahmen
      offen
      breit={false}
      onSchliessen={onSchliessen}
      titel={punkt ? "Punkt bearbeiten" : "Neuer Punkt"}
      onSpeichern={() => {
        if (!text.trim()) return "Bitte den Punkt eintragen.";
        const id = punkt?.id ?? neueId();
        return aendernDialog(punkt ? "Punkt geändert" : "Punkt angelegt", (d) => {
          const x = d.checkliste.find((c) => c.id === id);
          if (x) {
            x.text = text.trim();
            x.notiz = notiz.trim() || undefined;
          } else d.checkliste.push({ id, text: text.trim(), status: "offen", ...(notiz.trim() ? { notiz: notiz.trim() } : {}) });
        });
      }}
    >
      <Feld label="Punkt">{(id) => <Input id={id} value={text} onChange={(e) => setText(e.target.value)} placeholder="Purchase-Event aus dem Checkout-Link testen" autoFocus />}</Feld>
      <Feld label="Notiz">{(id) => <Textfeld id={id} value={notiz} onChange={(e) => setNotiz(e.target.value)} rows={2} />}</Feld>
    </DialogRahmen>
  );
}
