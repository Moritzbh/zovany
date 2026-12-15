"use client";

/**
 * CREATIVE-MATRIX · Spalten anpassen: Namen, Gruppen, Reihenfolge, Typ und Optionen je Kunde.
 * Optionen behalten ihre ID beim Umbenennen, bestehende Zuordnungen bleiben also erhalten. Eine gelöschte Spalte
 * verschwindet aus der Ansicht; die Werte bleiben in den Zeilen liegen und sind wieder da, wenn die Spalte mit
 * derselben ID zurückkommt.
 */

import { useState } from "react";
import { ChevronDown, ChevronRight, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { BEDEUTUNGEN, MATRIX_FARBEN, ROLLEN, SpaltenSchema, type MatrixOption, type MatrixSpalte, type SpaltenTyp } from "@/types/creative-matrix";
import { LoeschenKnopf, ReihenfolgeKnoepfe } from "../bausteine";
import { DialogRahmen } from "../dialog-rahmen";

const TYP_LABEL: Record<SpaltenTyp, string> = {
  auswahl: "Auswahl",
  text: "Text",
  zahl: "Zahl",
};
const FARBE_LABEL: Record<(typeof MATRIX_FARBEN)[number], string> = {
  grau: "Grau",
  rot: "Rot",
  orange: "Orange",
  gelb: "Gelb",
  gruen: "Grün",
  dunkelgruen: "Dunkelgrün",
  blau: "Blau",
  lila: "Lila",
};
const BEDEUTUNG_LABEL: Record<(typeof BEDEUTUNGEN)[number], string> = {
  offen: "offen",
  loser: "Loser",
  winner: "Winner",
  breakthrough: "Breakthrough",
};
const ROLLE_LABEL: Record<(typeof ROLLEN)[number], string> = {
  performance: "Performance (Auswertung)",
  plattform: "Plattform (beim Übernehmen: Meta)",
  format: "Format (aus der Anzeige)",
  hook: "Hook (aus der Angle-Bilanz)",
  angle: "Angle (aus der Angle-Bilanz)",
  angebot: "Angebot (aus der Ziel-URL)",
  funnel: "Funnel-Stufe (aus den Kampagnennamen)",
  avatar: "Avatar (per KI, konkrete Namen)",
  hooktyp: "Hook-Typ (aus der Videoanalyse)",
  videoformat: "Video-Format (aus der Videoanalyse)",
};

const KLEIN = "h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm outline-none focus-visible:border-slate-400 focus-visible:ring-2 focus-visible:ring-slate-100";

function slug(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/ä/g, "ae")
      .replace(/ö/g, "oe")
      .replace(/ü/g, "ue")
      .replace(/ß/g, "ss")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 36) || "x"
  );
}
function freieId(text: string, belegt: string[]): string {
  const basis = slug(text);
  if (!belegt.includes(basis)) return basis;
  for (let i = 2; ; i++) if (!belegt.includes(`${basis}-${i}`)) return `${basis}-${i}`;
}

export function SpaltenDialog({ spalten: start, onSchliessen, onSpeichern }: { spalten: MatrixSpalte[]; onSchliessen: () => void; onSpeichern: (s: MatrixSpalte[]) => Promise<string | void> }) {
  const [spalten, setSpalten] = useState<MatrixSpalte[]>(() => structuredClone(start));
  const [offen, setOffen] = useState<string | null>(null);
  const gruppen = [...new Set(spalten.map((s) => s.gruppe))];

  const aendere = (i: number, teil: Partial<MatrixSpalte>) => setSpalten((l) => l.map((s, j) => (j === i ? { ...s, ...teil } : s)));
  const tausche = (i: number, j: number) =>
    setSpalten((l) => {
      const n = [...l];
      [n[i], n[j]] = [n[j], n[i]];
      return n;
    });

  function neueSpalte() {
    const id = freieId(
      "neue-spalte",
      spalten.map((s) => s.id),
    );
    setSpalten((l) => [
      ...l,
      {
        id,
        name: `Neue Spalte ${l.length + 1}`,
        gruppe: l[l.length - 1]?.gruppe ?? "Sonstiges",
        typ: "auswahl",
        optionen: [],
      },
    ]);
    setOffen(id);
  }

  async function speichern() {
    // Leere Optionen fallen weg, IDs für neue Optionen aus dem Namen
    const sauber = spalten.map((s) => {
      if (s.typ !== "auswahl") return { ...s, optionen: undefined };
      const ids: string[] = [];
      const optionen = (s.optionen ?? [])
        .filter((o) => o.wert.trim())
        .map((o) => {
          const id = o.id && !ids.includes(o.id) ? o.id : freieId(o.wert, ids);
          ids.push(id);
          return { ...o, id, wert: o.wert.trim() };
        });
      return {
        ...s,
        name: s.name.trim(),
        gruppe: s.gruppe.trim() || "Sonstiges",
        optionen,
      };
    });
    const p = SpaltenSchema.safeParse(sauber);
    if (!p.success) return p.error.issues[0]?.message ?? "Spalten ungültig";
    return onSpeichern(p.data);
  }

  return (
    <DialogRahmen
      offen
      onSchliessen={onSchliessen}
      titel="Spalten anpassen"
      beschreibung="Gilt für diese Brand. Umbenennen behält alle Zuordnungen; gelöschte Spalten verschwinden nur aus der Ansicht."
      onSpeichern={speichern}
    >
      <datalist id="matrix-gruppen">
        {gruppen.map((g) => (
          <option key={g} value={g} />
        ))}
      </datalist>
      <ol className="space-y-2">
        {spalten.map((s, i) => {
          const auf = offen === s.id;
          return (
            <li key={s.id} className="rounded-lg border border-slate-200 bg-white">
              <div className="flex flex-wrap items-center gap-2 p-2">
                <button
                  type="button"
                  onClick={() => setOffen(auf ? null : s.id)}
                  aria-expanded={auf}
                  aria-label={`${s.name} ${auf ? "zuklappen" : "aufklappen"}`}
                  className="inline-flex size-9 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                >
                  {auf ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
                </button>
                <Input aria-label="Spaltenname" value={s.name} onChange={(e) => aendere(i, { name: e.target.value })} className="h-9 min-w-[140px] flex-1 bg-white" />
                <Input aria-label="Gruppe" list="matrix-gruppen" value={s.gruppe} onChange={(e) => aendere(i, { gruppe: e.target.value })} className="h-9 w-[130px] bg-white" />
                <select
                  aria-label="Typ"
                  value={s.typ}
                  onChange={(e) =>
                    aendere(i, {
                      typ: e.target.value as SpaltenTyp,
                      optionen: e.target.value === "auswahl" ? (s.optionen ?? []) : s.optionen,
                    })
                  }
                  className={cn(KLEIN, "w-[104px]")}
                >
                  {Object.entries(TYP_LABEL).map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
                <ReihenfolgeKnoepfe was={s.name} onHoch={() => tausche(i, i - 1)} onRunter={() => tausche(i, i + 1)} erstes={i === 0} letztes={i === spalten.length - 1} />
                <LoeschenKnopf was={`Spalte ${s.name}`} onLoeschen={() => setSpalten((l) => l.filter((_, j) => j !== i))} />
              </div>
              {auf && <SpaltenDetails s={s} alle={spalten} onAendere={(t) => aendere(i, t)} />}
            </li>
          );
        })}
      </ol>
      <Button type="button" variant="outline" size="sm" onClick={neueSpalte}>
        <Plus /> Spalte hinzufügen
      </Button>
    </DialogRahmen>
  );
}

function SpaltenDetails({ s, alle, onAendere }: { s: MatrixSpalte; alle: MatrixSpalte[]; onAendere: (t: Partial<MatrixSpalte>) => void }) {
  const optionen = s.optionen ?? [];
  const setzeOpt = (j: number, teil: Partial<MatrixOption>) =>
    onAendere({
      optionen: optionen.map((o, k) => (k === j ? { ...o, ...teil } : o)),
    });
  const vergeben = new Set(alle.filter((x) => x.id !== s.id && x.rolle).map((x) => x.rolle));
  const perf = s.rolle === "performance";
  return (
    <div className="space-y-3 border-t border-slate-100 px-3 pb-3 pt-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block space-y-1 text-xs font-medium text-slate-600">
          Rolle
          <select
            value={s.rolle ?? ""}
            onChange={(e) =>
              onAendere({
                rolle: (e.target.value || undefined) as MatrixSpalte["rolle"],
              })
            }
            className={cn(KLEIN, "block w-full")}
          >
            <option value="">keine</option>
            {ROLLEN.map((r) => (
              <option key={r} value={r} disabled={vergeben.has(r)}>
                {ROLLE_LABEL[r]}
                {vergeben.has(r) ? " (schon vergeben)" : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-1 text-xs font-medium text-slate-600">
          Hinweis in der Kopfzeile
          <Input value={s.hinweis ?? ""} onChange={(e) => onAendere({ hinweis: e.target.value || undefined })} className="h-9 bg-white text-sm font-normal" />
        </label>
      </div>
      {s.typ === "auswahl" && (
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-slate-600">Optionen</p>
          {optionen.length === 0 && <p className="text-xs text-muted-foreground">Noch keine Option.</p>}
          <ul className="space-y-1.5">
            {optionen.map((o, j) => (
              <li key={o.id || `neu-${j}`} className="flex flex-wrap items-center gap-2">
                <Input aria-label={`Option ${j + 1}`} value={o.wert} onChange={(e) => setzeOpt(j, { wert: e.target.value })} className="h-9 min-w-[140px] flex-1 bg-white" />
                <select
                  aria-label={`Farbe von ${o.wert || "Option"}`}
                  value={o.farbe ?? ""}
                  onChange={(e) =>
                    setzeOpt(j, {
                      farbe: (e.target.value || undefined) as MatrixOption["farbe"],
                    })
                  }
                  className={cn(KLEIN, "w-[120px]")}
                >
                  <option value="">ohne Farbe</option>
                  {MATRIX_FARBEN.map((f) => (
                    <option key={f} value={f}>
                      {FARBE_LABEL[f]}
                    </option>
                  ))}
                </select>
                {perf && (
                  <select
                    aria-label={`Bedeutung von ${o.wert || "Option"}`}
                    value={o.bedeutung ?? ""}
                    onChange={(e) =>
                      setzeOpt(j, {
                        bedeutung: (e.target.value || undefined) as MatrixOption["bedeutung"],
                      })
                    }
                    className={cn(KLEIN, "w-[130px]")}
                  >
                    <option value="">ohne</option>
                    {BEDEUTUNGEN.map((b) => (
                      <option key={b} value={b}>
                        {BEDEUTUNG_LABEL[b]}
                      </option>
                    ))}
                  </select>
                )}
                <ReihenfolgeKnoepfe
                  was={o.wert || "Option"}
                  onHoch={() =>
                    onAendere({
                      optionen: optionen.map((x, k) => (k === j - 1 ? optionen[j] : k === j ? optionen[j - 1] : x)),
                    })
                  }
                  onRunter={() =>
                    onAendere({
                      optionen: optionen.map((x, k) => (k === j + 1 ? optionen[j] : k === j ? optionen[j + 1] : x)),
                    })
                  }
                  erstes={j === 0}
                  letztes={j === optionen.length - 1}
                />
                <LoeschenKnopf was={`Option ${o.wert || j + 1}`} onLoeschen={() => onAendere({ optionen: optionen.filter((_, k) => k !== j) })} />
              </li>
            ))}
          </ul>
          <Button type="button" variant="ghost" size="sm" onClick={() => onAendere({ optionen: [...optionen, { id: "", wert: "" }] })}>
            <Plus /> Option hinzufügen
          </Button>
          {perf && <p className="text-xs text-muted-foreground">Die Bedeutung steuert die Auswertung: Winner und Breakthrough zählen als Treffer, offen zählt nicht mit.</p>}
        </div>
      )}
    </div>
  );
}
