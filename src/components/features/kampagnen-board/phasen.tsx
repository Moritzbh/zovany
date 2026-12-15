"use client";

/**
 * KAMPAGNEN-BOARD · Phasen: Reihenfolge mit Budget, Zeitraum, Regel und Status.
 */

import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { PHASEN_STATUS, type Phase } from "@/types/kampagnen-board";
import { Abschnitt, Auswahl, BearbeitenKnopf, Feld, LoeschenKnopf, Pill, ReihenfolgeKnoepfe, type PillTon, Textfeld } from "./bausteine";
import { DialogRahmen } from "./dialog-rahmen";
import { useBoard } from "./kontext";
import { entfernen, neueId, verschieben } from "./plan-ansicht";

type PhasenStatus = (typeof PHASEN_STATUS)[number];
const PHASE_LABEL: Record<PhasenStatus, string> = { geplant: "Geplant", aktiv: "Läuft", erledigt: "Erledigt" };
const PHASE_TON: Record<PhasenStatus, PillTon> = { geplant: "plan", aktiv: "primaer", erledigt: "live" };
const PHASE_BALKEN: Record<PhasenStatus, string> = { geplant: "bg-slate-200", aktiv: "bg-indigo-600", erledigt: "bg-emerald-600" };

function phasenKurz(phasen: Phase[]): string {
  const aktiv = phasen.find((p) => p.status === "aktiv");
  return aktiv ? `läuft: ${aktiv.name}${aktiv.titel ? `, ${aktiv.titel}` : ""}` : `${phasen.length} ${phasen.length === 1 ? "Phase" : "Phasen"}`;
}

export function Phasen() {
  const { ansicht, planen, aendern } = useBoard();
  const [dialog, setDialog] = useState<Phase | "neu" | null>(null);
  const phasen = ansicht.phasen;

  if (!phasen.length && !planen) return null;

  return (
    <Abschnitt
      id="phasen"
      titel="Phasen"
      aufklappbar
      oeffnen={planen}
      kurz={phasen.length ? phasenKurz(phasen) : "noch keine"}
      aktionen={
        planen && (
          <Button variant="outline" size="sm" onClick={() => setDialog("neu")}>
            <Plus /> Phase
          </Button>
        )
      }
    >
      {phasen.length === 0 ? (
        <p className="rounded-xl border border-dashed px-4 py-5 text-sm text-muted-foreground">Noch keine Phasen. Eine Phase sagt, wann welches Budget läuft und woran die nächste beginnt.</p>
      ) : (
        <ol className="grid gap-x-6 gap-y-5 md:grid-cols-[repeat(auto-fit,minmax(15rem,1fr))]">
          {phasen.map((p, i) => (
            <li key={p.id} className="min-w-0">
              <div aria-hidden className={cn("mb-3 h-1 rounded-full", PHASE_BALKEN[p.status])} />
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <h3 className="font-semibold text-slate-900">
                  {p.name}
                  {p.titel && <span className="font-normal text-muted-foreground">, {p.titel}</span>}
                </h3>
                <Pill ton={PHASE_TON[p.status]}>{PHASE_LABEL[p.status]}</Pill>
              </div>
              {(p.budget || p.wann) && (
                <p className="mt-1 text-sm font-medium tabular-nums text-slate-700">
                  {[p.budget, p.wann].filter(Boolean).join(", ")}
                </p>
              )}
              {p.regel && <p className="mt-1 text-sm text-muted-foreground">{p.regel}</p>}
              {planen && (
                <div className="mt-1 flex flex-wrap items-center">
                  <BearbeitenKnopf label={`${p.name} bearbeiten`} onClick={() => setDialog(p)} />
                  <ReihenfolgeKnoepfe was={p.name} erstes={i === 0} letztes={i === phasen.length - 1} onHoch={() => aendern("Phase verschoben", (d) => verschieben(d.phasen, p.id, -1))} onRunter={() => aendern("Phase verschoben", (d) => verschieben(d.phasen, p.id, 1))} />
                  <LoeschenKnopf was={p.name} onLoeschen={() => aendern(`${p.name} gelöscht`, (d) => entfernen(d.phasen, p.id))} />
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
      {dialog && <PhaseDialog phase={dialog === "neu" ? null : dialog} nummer={phasen.length + 1} onSchliessen={() => setDialog(null)} />}
    </Abschnitt>
  );
}

function PhaseDialog({ phase, nummer, onSchliessen }: { phase: Phase | null; nummer: number; onSchliessen: () => void }) {
  const { aendernDialog } = useBoard();
  const [p, setP] = useState<Phase>(phase ?? { id: neueId(), name: `Phase ${nummer}`, titel: "", wann: "", budget: "", regel: "", status: "geplant" });
  const set = <K extends keyof Phase>(k: K, v: Phase[K]) => setP((x) => ({ ...x, [k]: v }));

  return (
    <DialogRahmen
      offen
      onSchliessen={onSchliessen}
      titel={phase ? `${phase.name} bearbeiten` : "Neue Phase"}
      onSpeichern={() => {
        if (!p.name.trim()) return "Die Phase braucht einen Namen.";
        const fertig = { ...p, name: p.name.trim(), titel: p.titel.trim() };
        return aendernDialog(phase ? `${fertig.name} geändert` : `${fertig.name} angelegt`, (d) => {
          const i = d.phasen.findIndex((x) => x.id === fertig.id);
          if (i >= 0) d.phasen[i] = fertig;
          else d.phasen.push(fertig);
        });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <Feld label="Name">{(id) => <Input id={id} value={p.name} onChange={(e) => set("name", e.target.value)} placeholder="Phase 1" />}</Feld>
        <Feld label="Titel" className="sm:col-span-2">{(id) => <Input id={id} value={p.titel} onChange={(e) => set("titel", e.target.value)} placeholder="BoF-Test" />}</Feld>
        <Feld label="Wann">{(id) => <Input id={id} value={p.wann} onChange={(e) => set("wann", e.target.value)} placeholder="Tag 1 bis 6" />}</Feld>
        <Feld label="Budget">{(id) => <Input id={id} value={p.budget} onChange={(e) => set("budget", e.target.value)} placeholder="T1 100 €" />}</Feld>
        <Feld label="Status">{(id) => <Auswahl id={id} value={p.status} onChange={(v) => set("status", v)} optionen={PHASEN_STATUS.map((s) => [s, PHASE_LABEL[s]] as const)} />}</Feld>
      </div>
      <Feld label="Regel, wann die nächste Phase beginnt">{(id) => <Textfeld id={id} value={p.regel} onChange={(e) => set("regel", e.target.value)} rows={3} />}</Feld>
    </DialogRahmen>
  );
}
