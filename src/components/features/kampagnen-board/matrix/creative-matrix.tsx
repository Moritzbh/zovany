"use client";

/**
 * CREATIVE-MATRIX · Reiter im Kampagnen-Board.
 *
 * Absicht: Du willst jedes Creative strategisch einordnen (Angebot, Avatar, Motiv, Content-Säule, Format …) und sehen,
 * welche Merkmale Winner und Breakthroughs bringen. Eine Zeile je Creative, jede Zelle speichert sofort. Unter der
 * Tabelle die Auswertung je Merkmal. Spalten sind je Kunde anpassbar, Zugriff auch per API-Schlüssel (Claude).
 */

import { useId, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Columns3, Download, ImageOff, Loader2, MoreHorizontal, Plug, Plus, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { bedeutungVon } from "@/lib/creative-matrix-logik";
import type { AuswertungSpalte, MatrixFarbe, MatrixSpalte, ZeileAnsicht } from "@/types/creative-matrix";
import { Abschnitt, Bild, Feld, LoeschenKnopf, Textfeld } from "../bausteine";
import { DialogRahmen } from "../dialog-rahmen";
import { geldKurz } from "../format";
import { useCreativeMatrix, type AusfuellStand, type CreativeMatrixZustand } from "./use-creative-matrix";
import { SpaltenDialog } from "./spalten-dialog";
import { ApiZugangDialog } from "./api-zugang-dialog";

export const FARBE_KLASSE: Record<MatrixFarbe, string> = {
  grau: "border-slate-300 bg-slate-100 text-slate-700",
  rot: "border-red-200 bg-red-50 text-red-800",
  orange: "border-orange-200 bg-orange-50 text-orange-800",
  gelb: "border-amber-200 bg-amber-50 text-amber-900",
  gruen: "border-emerald-200 bg-emerald-50 text-emerald-800",
  dunkelgruen: "border-emerald-800 bg-emerald-700 text-white",
  blau: "border-sky-200 bg-sky-50 text-sky-800",
  lila: "border-violet-200 bg-violet-50 text-violet-800",
};

const MONATE = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];
function monatText(m: string | null): string | null {
  if (!m) return null;
  const [j, mm] = m.split("-");
  return `${MONATE[Number(mm) - 1] ?? mm} ${j}`;
}

function prozent(x: number | null): string | null {
  if (x === null) return null;
  return `${(x * 100).toLocaleString("de-DE", { maximumFractionDigits: x < 0.1 ? 1 : 0 })} %`;
}

const ZELLE =
  "h-8 w-full min-w-0 rounded-md border border-transparent bg-transparent px-2 text-[13px] text-slate-900 outline-none transition-colors hover:border-slate-300 focus-visible:border-slate-400 focus-visible:bg-white focus-visible:ring-2 focus-visible:ring-slate-100";

const BREITE: Record<MatrixSpalte["typ"], number> = {
  auswahl: 156,
  text: 210,
  zahl: 96,
};
const breiteVon = (s: MatrixSpalte) => (s.rolle === "performance" ? 190 : BREITE[s.typ]);

export function CreativeMatrix({ clientId }: { clientId: string }) {
  const m = useCreativeMatrix(clientId);
  const { ansicht, fehler } = m;
  const [monat, setMonat] = useState("");
  const [perf, setPerf] = useState("");
  const [zeileDialog, setZeileDialog] = useState<ZeileAnsicht | "neu" | null>(null);
  const [spaltenOffen, setSpaltenOffen] = useState(false);
  const [apiOffen, setApiOffen] = useState(false);
  const [uebernimmt, setUebernimmt] = useState(false);

  const spalten = ansicht?.matrix.spalten ?? [];
  const perfSpalte = spalten.find((s) => s.rolle === "performance" && s.typ === "auswahl");
  const monate = [...new Set((ansicht?.zeilen ?? []).map((z) => z.monat).filter((x): x is string => !!x))].sort().reverse();
  const sichtbar = (ansicht?.zeilen ?? []).filter((z) => {
    if (monat && z.monat !== monat) return false;
    if (perf === "leer" && perfSpalte) return z.werte[perfSpalte.id] === undefined;
    if (perf && perfSpalte) return z.werte[perfSpalte.id] === perf;
    return true;
  });

  async function uebernehmen() {
    setUebernimmt(true);
    const r = await m.uebernehmen();
    setUebernimmt(false);
    if (r.ok) toast.success(r.meldung);
    else toast.error(r.meldung);
  }

  if (!ansicht) {
    if (fehler)
      return (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <AlertTriangle className="size-4 shrink-0" aria-hidden /> <span className="min-w-0 flex-1">{fehler}</span>
          <Button size="sm" variant="outline" onClick={() => void m.laden()}>
            Neu laden
          </Button>
        </div>
      );
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground" aria-live="polite">
        <Loader2 className="size-4 animate-spin" aria-hidden /> Lade die Matrix …
      </div>
    );
  }

  const mitSpend = ansicht.spendGesamt28 !== null;
  const gruppen: { name: string; spalten: MatrixSpalte[] }[] = [];
  for (const s of spalten) {
    const letzte = gruppen[gruppen.length - 1];
    if (letzte && letzte.name === s.gruppe) letzte.spalten.push(s);
    else gruppen.push({ name: s.gruppe, spalten: [s] });
  }

  return (
    <div className="space-y-8">
      <Abschnitt
        titel="Creative-Matrix"
        beschreibung={
          <>
            Eine Zeile je Creative, eine Spalte je strategische Entscheidung. Jede Zelle speichert sofort; blau hinterlegt hat Zovany zugeordnet, deine Änderungen bleiben.
            {ansicht.matrix.geaendertAm ? "" : " Die Spalten sind der Startvorschlag, passe sie an die Brand an."}
          </>
        }
        aktionen={
          <>
            <Button variant="outline" size="sm" className="h-9" onClick={() => setZeileDialog("neu")}>
              <Plus /> Creative hinzufügen
            </Button>
            <Button variant="outline" size="sm" className="h-9" onClick={uebernehmen} disabled={uebernimmt}>
              {uebernimmt ? <Loader2 className="animate-spin" /> : <Download />} Aus dem Konto übernehmen
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger className="inline-flex size-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400" aria-label="Weitere Werkzeuge der Matrix">
                <MoreHorizontal className="size-4" aria-hidden />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuItem onClick={() => void m.ausfuellen()} disabled={m.ausfuellStand.art === "laeuft" || ansicht.zeilen.length === 0}>
                  <Sparkles /> Automatisch ausfüllen
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setSpaltenOffen(true)}>
                  <Columns3 /> Spalten anpassen
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setApiOffen(true)}>
                  <Plug /> Mit Claude verbinden
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      >
        <AusfuellHinweis stand={m.ausfuellStand} onSchliessen={() => m.setAusfuellStand({ art: "ruhe" })} onClaude={() => setApiOffen(true)} />
        {ansicht.zeilen.length > 0 && (
          <div className="flex flex-wrap items-end gap-3">
            <FilterAuswahl label="Monat" value={monat} onChange={setMonat} optionen={[["", "Alle Monate"], ...monate.map((x) => [x, monatText(x) ?? x] as [string, string])]} />
            {perfSpalte && (
              <FilterAuswahl
                label={perfSpalte.name}
                value={perf}
                onChange={setPerf}
                optionen={[["", "Alle"], ...(perfSpalte.optionen ?? []).map((o) => [o.id, o.wert] as [string, string]), ["leer", "Nicht bewertet"]]}
              />
            )}
            <p className="pb-2 text-xs text-muted-foreground tabular-nums" aria-live="polite">
              {sichtbar.length === ansicht.zeilen.length ? `${ansicht.zeilen.length} Creatives` : `${sichtbar.length} von ${ansicht.zeilen.length} Creatives`}
            </p>
          </div>
        )}

        {ansicht.zeilen.length === 0 ? (
          <div className="rounded-xl border border-dashed bg-white px-6 py-10 text-center">
            <h3 className="font-semibold text-slate-900">Noch keine Creatives in der Matrix</h3>
            <p className="mx-auto mt-1 max-w-[60ch] text-sm text-muted-foreground">
              Übernimm die Anzeigen, die in den letzten 90 Tagen Geld ausgegeben haben. Plattform, Format, Angle und Hook werden dabei vorausgefüllt, den Rest ordnest du zu.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Button onClick={uebernehmen} disabled={uebernimmt}>
                {uebernimmt ? <Loader2 className="animate-spin" /> : <Download />} Aus dem Konto übernehmen
              </Button>
              <Button variant="outline" onClick={() => setZeileDialog("neu")}>
                <Plus /> Creative von Hand
              </Button>
            </div>
          </div>
        ) : sichtbar.length === 0 ? (
          <p className="rounded-lg border bg-white px-4 py-6 text-center text-sm text-muted-foreground">Kein Creative passt zu diesem Filter.</p>
        ) : (
          <MatrixTabelle m={m} spalten={spalten} gruppen={gruppen} zeilen={sichtbar} mitSpend={mitSpend} waehrung={ansicht.client.waehrung} onZeile={setZeileDialog} />
        )}
      </Abschnitt>

      {ansicht.zeilen.length > 0 && <Auswertung auswertung={m.auswertung} perfSpalte={perfSpalte} />}

      {zeileDialog && <ZeileDialog m={m} zeile={zeileDialog === "neu" ? null : zeileDialog} onSchliessen={() => setZeileDialog(null)} />}
      {spaltenOffen && <SpaltenDialog spalten={spalten} onSchliessen={() => setSpaltenOffen(false)} onSpeichern={m.speichereSpalten} />}
      {apiOffen && <ApiZugangDialog clientId={clientId} onSchliessen={() => setApiOffen(false)} />}
    </div>
  );
}

function FilterAuswahl({ label, value, onChange, optionen }: { label: string; value: string; onChange: (v: string) => void; optionen: [string, string][] }) {
  const id = useId();
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-xs font-medium text-slate-600">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 min-w-[160px] rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus-visible:border-slate-400 focus-visible:ring-2 focus-visible:ring-slate-100"
      >
        {optionen.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </div>
  );
}

// ─────────────── Tabelle ───────────────

function MatrixTabelle({
  m,
  spalten,
  gruppen,
  zeilen,
  mitSpend,
  waehrung,
  onZeile,
}: {
  m: CreativeMatrixZustand;
  spalten: MatrixSpalte[];
  gruppen: { name: string; spalten: MatrixSpalte[] }[];
  zeilen: ZeileAnsicht[];
  mitSpend: boolean;
  waehrung: string | null;
  onZeile: (z: ZeileAnsicht) => void;
}) {
  const perfIndex = spalten.findIndex((s) => s.rolle === "performance");
  const breite = 280 + spalten.reduce((s, x) => s + breiteVon(x), 0) + (mitSpend ? 180 : 0);

  async function setze(z: ZeileAnsicht, s: MatrixSpalte, wert: string | number | null) {
    const f = await m.setzeZelle(z.id, s, wert);
    if (f) toast.error(`${s.name} nicht gespeichert: ${f}`);
  }

  const kopfZelle = "border-b border-slate-200 bg-slate-50 px-2 text-left text-xs font-medium text-slate-600";
  return (
    <div
      role="region"
      aria-label="Creative-Matrix"
      tabIndex={0}
      className="relative max-h-[72vh] overflow-auto rounded-xl border bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300"
    >
      <table style={{ minWidth: breite }} className="w-full border-separate border-spacing-0 text-sm tabular-nums">
        <thead className="sticky top-0 z-20">
          <tr>
            <th scope="col" rowSpan={2} className={cn(kopfZelle, "sticky left-0 z-10 h-[60px] w-[168px] border-r py-2 pl-3 align-bottom sm:w-[280px]")}>
              Creative
            </th>
            {gruppen.map((g, i) => {
              const spend = mitSpend && perfIndex >= 0 && g.spalten.some((s) => s.rolle === "performance");
              return (
                <th
                  key={`${g.name}-${i}`}
                  scope="colgroup"
                  colSpan={g.spalten.length + (spend ? 2 : 0)}
                  className={cn(kopfZelle, "h-7 border-l py-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500")}
                >
                  {g.name}
                </th>
              );
            })}
            {mitSpend && perfIndex < 0 && (
              <th scope="colgroup" colSpan={2} className={cn(kopfZelle, "h-7 border-l py-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500")}>
                Spend
              </th>
            )}
          </tr>
          <tr>
            {spalten.map((s, i) => (
              <SpaltenKopf key={s.id} s={s} erste={i === 0 || spalten[i - 1].gruppe !== s.gruppe} vorSpend={mitSpend && s.rolle === "performance"} klasse={kopfZelle} />
            ))}
            {mitSpend && perfIndex < 0 && <SpendKoepfe klasse={kopfZelle} />}
          </tr>
        </thead>
        <tbody>
          {zeilen.map((z) => {
            const b = bedeutungVon(spalten, z.werte);
            return (
              <tr key={z.id} className="group">
                <th scope="row" className="sticky left-0 z-10 border-b border-r border-slate-100 bg-white px-3 py-2 text-left align-top font-normal group-hover:bg-slate-50">
                  <div className="flex items-start gap-2.5">
                    {z.anzeige?.bildUrl ? (
                      <Bild url={z.anzeige.bildUrl} alt="" className="hidden size-10 shrink-0 rounded-md sm:block" />
                    ) : (
                      <span aria-hidden className="hidden size-10 shrink-0 items-center justify-center rounded-md border border-dashed sm:flex border-slate-300 bg-slate-50 text-slate-400">
                        <ImageOff className="size-4" />
                      </span>
                    )}
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onZeile(z)}
                        className="block max-w-[112px] truncate rounded sm:max-w-[200px] text-left text-[13px] font-medium text-slate-900 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                        title={z.titel ?? z.anzeige?.name ?? undefined}
                      >
                        {z.titel || z.anzeige?.name || "Ohne Titel"}
                      </button>
                      <p className="mt-0.5 max-w-[140px] truncate text-xs text-muted-foreground sm:max-w-[200px]">
                        {[`Nr. ${z.nummer}`, z.kennung, monatText(z.monat), z.anzeige ? statusText(z.anzeige.status) : null].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                  </div>
                </th>
                {spalten.map((s, i) => (
                  <ZellGruppe
                    key={s.id}
                    s={s}
                    z={z}
                    erste={i === 0 || spalten[i - 1].gruppe !== s.gruppe}
                    vorSpend={mitSpend && s.rolle === "performance"}
                    waehrung={waehrung}
                    breakthrough={b === "breakthrough"}
                    onSetze={setze}
                  />
                ))}
                {mitSpend && perfIndex < 0 && <SpendZellen z={z} waehrung={waehrung} erste />}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function statusText(s: string | null): string | null {
  if (!s) return null;
  if (s === "ACTIVE") return "live";
  if (s.includes("PAUSED")) return "pausiert";
  if (s === "ARCHIVED" || s === "DELETED") return "archiviert";
  return null;
}

function SpaltenKopf({ s, erste, vorSpend, klasse }: { s: MatrixSpalte; erste: boolean; vorSpend: boolean; klasse: string }) {
  return (
    <>
      {vorSpend && <SpendKoepfe klasse={klasse} ersteInGruppe={erste} />}
      <th scope="col" style={{ minWidth: breiteVon(s) }} className={cn(klasse, "h-8 py-1.5", erste && !vorSpend && "border-l")} title={s.hinweis}>
        {s.name}
      </th>
    </>
  );
}

function SpendKoepfe({ klasse, ersteInGruppe = true }: { klasse: string; ersteInGruppe?: boolean }) {
  return (
    <>
      <th scope="col" className={cn(klasse, "h-8 w-[90px] py-1.5 text-right", ersteInGruppe && "border-l")} title="Spend der verknüpften Anzeige in den letzten 28 Tagen">
        Spend 28 T
      </th>
      <th scope="col" className={cn(klasse, "h-8 w-[90px] py-1.5 text-right")} title="Anteil am Spend der Brand in den letzten 28 Tagen. Ab 5 % zählt ein Konzept als Breakthrough-Kandidat.">
        Anteil
      </th>
    </>
  );
}

function SpendZellen({ z, waehrung, erste }: { z: ZeileAnsicht; waehrung: string | null; erste: boolean }) {
  const hoch = (z.anteil28 ?? 0) >= 0.05;
  return (
    <>
      <td className={cn("border-b border-slate-100 px-2 py-2 text-right align-top text-[13px] text-slate-700 group-hover:bg-slate-50", erste && "border-l")}>
        {z.spend28 !== null ? geldKurz(z.spend28, waehrung) : <span className="text-slate-400">nicht verknüpft</span>}
      </td>
      <td className={cn("border-b border-slate-100 px-2 py-2 text-right align-top text-[13px] group-hover:bg-slate-50", hoch ? "font-semibold text-emerald-800" : "text-slate-700")}>
        {prozent(z.anteil28) ?? ""}
      </td>
    </>
  );
}

function ZellGruppe({
  s,
  z,
  erste,
  vorSpend,
  waehrung,
  breakthrough,
  onSetze,
}: {
  s: MatrixSpalte;
  z: ZeileAnsicht;
  erste: boolean;
  vorSpend: boolean;
  waehrung: string | null;
  breakthrough: boolean;
  onSetze: (z: ZeileAnsicht, s: MatrixSpalte, w: string | number | null) => void;
}) {
  const label = `${s.name}, Creative Nr. ${z.nummer}`;
  return (
    <>
      {vorSpend && <SpendZellen z={z} waehrung={waehrung} erste={erste} />}
      <td className={cn("border-b border-slate-100 px-1 py-2 align-top group-hover:bg-slate-50", erste && !vorSpend && "border-l", s.rolle === "performance" && breakthrough && "bg-emerald-50")}>
        {s.typ === "auswahl" ? (
          <AuswahlZelle s={s} wert={z.werte[s.id]} quelle={z.quelle[s.id]} label={label} onWert={(w) => onSetze(z, s, w)} />
        ) : (
          <FreiZelle key={`${z.id}-${s.id}-${z.werte[s.id] ?? ""}`} s={s} wert={z.werte[s.id]} quelle={z.quelle[s.id]} label={label} onWert={(w) => onSetze(z, s, w)} />
        )}
      </td>
    </>
  );
}

const QUELLE_TITEL = { auto: "Automatisch aus den Anzeigendaten zugeordnet", ki: "Von der KI zugeordnet, bitte prüfen" } as const;
const QUELLE_KLASSE = "bg-sky-50 hover:border-sky-300";

function AuswahlZelle({ s, wert, quelle, label, onWert }: { s: MatrixSpalte; wert: string | number | undefined; quelle?: "auto" | "ki"; label: string; onWert: (w: string | null) => void }) {
  const o = s.optionen?.find((x) => x.id === wert);
  const farbe = o?.farbe ? FARBE_KLASSE[o.farbe] : null;
  return (
    <select
      aria-label={label}
      value={o ? o.id : ""}
      title={o && quelle ? QUELLE_TITEL[quelle] : undefined}
      onChange={(e) => onWert(e.target.value || null)}
      className={cn(ZELLE, !o && "text-slate-400", o && quelle && !farbe && QUELLE_KLASSE, farbe && cn("rounded-full border px-2.5 font-medium hover:border-current", farbe))}
    >
      <option value="">{o ? "Leeren" : "wählen"}</option>
      {(s.optionen ?? []).map((x) => (
        <option key={x.id} value={x.id}>
          {x.wert}
        </option>
      ))}
    </select>
  );
}

function FreiZelle({ s, wert, quelle, label, onWert }: { s: MatrixSpalte; wert: string | number | undefined; quelle?: "auto" | "ki"; label: string; onWert: (w: string | number | null) => void }) {
  const start = wert === undefined ? "" : typeof wert === "number" ? wert.toLocaleString("de-DE") : wert;
  const [text, setText] = useState(start);
  function uebernehmen() {
    const t = text.trim();
    if (t === String(start).trim()) return;
    if (!t) return onWert(null);
    if (s.typ === "zahl") {
      const n = Number(t.replace(/\./g, "").replace(",", "."));
      if (!Number.isFinite(n)) {
        toast.error(`${s.name}: „${t}“ ist keine Zahl`);
        setText(start);
        return;
      }
      return onWert(n);
    }
    onWert(t);
  }
  return (
    <input
      aria-label={label}
      value={text}
      inputMode={s.typ === "zahl" ? "decimal" : undefined}
      placeholder={s.typ === "zahl" ? "0" : "eintragen"}
      onChange={(e) => setText(e.target.value)}
      onBlur={uebernehmen}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          setText(start);
          requestAnimationFrame(() => e.currentTarget?.blur());
        }
      }}
      title={wert !== undefined && quelle ? QUELLE_TITEL[quelle] : undefined}
      className={cn(ZELLE, "placeholder:text-slate-400", s.typ === "zahl" && "text-right", wert !== undefined && quelle && QUELLE_KLASSE)}
    />
  );
}

function ZeileLoeschen({ z, onLoeschen, onFertig }: { z: ZeileAnsicht; onLoeschen: (id: string) => Promise<string | null>; onFertig: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-3">
      <p className="text-xs text-muted-foreground">Löscht nur die Zeile in der Matrix, nie die Anzeige in Meta.</p>
      <LoeschenKnopf
        was={`Creative Nr. ${z.nummer}`}
        frage="Zeile löschen?"
        onLoeschen={async () => {
          const f = await onLoeschen(z.id);
          if (f) toast.error(f);
          else onFertig();
        }}
      />
    </div>
  );
}

// ─────────────── Zeile bearbeiten ───────────────

function ZeileDialog({ m, zeile, onSchliessen }: { m: CreativeMatrixZustand; zeile: ZeileAnsicht | null; onSchliessen: () => void }) {
  const [titel, setTitel] = useState(zeile?.titel ?? "");
  const [monat, setMonat] = useState(zeile?.monat ?? new Date().toISOString().slice(0, 7));
  const [kennung, setKennung] = useState(zeile?.kennung ?? "");
  const [adId, setAdId] = useState(zeile?.adId ?? "");
  const [notiz, setNotiz] = useState(zeile?.notiz ?? "");

  async function speichern() {
    const a = adId.trim();
    if (a && !/^\d{5,25}$/.test(a)) return "Die Meta-Anzeigen-ID besteht nur aus Ziffern (im Ads Manager in der Spalte „Anzeigen-ID“).";
    if (!titel.trim() && !a) return "Gib einen Titel ein oder verknüpfe eine Anzeige.";
    const felder = {
      titel: titel.trim() || null,
      monat: monat || null,
      kennung: kennung.trim() || null,
      adId: a || null,
      notiz: notiz.trim() || null,
    };
    return zeile ? m.aendereZeile(zeile.id, felder) : m.legeAn(felder);
  }

  return (
    <DialogRahmen
      offen
      onSchliessen={onSchliessen}
      titel={zeile ? `Creative Nr. ${zeile.nummer}` : "Creative hinzufügen"}
      beschreibung={zeile ? (zeile.geaendertVon ? `Zuletzt geändert von ${zeile.geaendertVon}.` : undefined) : "Die Merkmale ordnest du danach direkt in der Tabelle zu."}
      speichernText={zeile ? "Speichern" : "Hinzufügen"}
      onSpeichern={speichern}
    >
      <Feld label="Titel">{(id) => <Input id={id} value={titel} onChange={(e) => setTitel(e.target.value)} placeholder="z. B. Unboxing mit Reaktion" className="h-10 bg-white" autoFocus />}</Feld>
      <div className="grid gap-4 sm:grid-cols-2">
        <Feld label="Monat">{(id) => <Input id={id} type="month" value={monat} onChange={(e) => setMonat(e.target.value)} className="h-10 bg-white" />}</Feld>
        <Feld label="Kennung" hinweis="Wie im Namensschema oder utm_content, z. B. HE-03.">
          {(id) => <Input id={id} value={kennung} onChange={(e) => setKennung(e.target.value)} className="h-10 bg-white" />}
        </Feld>
      </div>
      <Feld label="Meta-Anzeigen-ID" hinweis="Verknüpft die Zeile mit der Anzeige im Konto: Bild, Status und Spend-Anteil erscheinen dann in der Matrix.">
        {(id) => <Input id={id} value={adId} inputMode="numeric" onChange={(e) => setAdId(e.target.value)} className="h-10 bg-white font-mono text-[13px]" />}
      </Feld>
      <Feld label="Notiz">{(id) => <Textfeld id={id} value={notiz} onChange={(e) => setNotiz(e.target.value)} rows={3} />}</Feld>
      {zeile && <ZeileLoeschen z={zeile} onLoeschen={m.loesche} onFertig={onSchliessen} />}
    </DialogRahmen>
  );
}

// ─────────────── Auswertung ───────────────

function Auswertung({ auswertung, perfSpalte }: { auswertung: AuswertungSpalte[]; perfSpalte: MatrixSpalte | undefined }) {
  if (!perfSpalte) return <p className="text-sm text-muted-foreground">Für die Auswertung braucht die Matrix eine Spalte mit der Rolle Performance (Spalten anpassen).</p>;
  const bewertet = auswertung.some((a) => a.optionen.some((o) => o.anzahl - o.offen > 0));
  return (
    <Abschnitt titel="Woher die Winner kommen" beschreibung="Je Merkmal: wie viele Creatives es hat und wie viele davon Winner oder Breakthrough wurden. Trefferquote nur über bewertete Creatives.">
      {!bewertet ? (
        <p className="rounded-lg border bg-white px-4 py-6 text-center text-sm text-muted-foreground">
          Sobald Creatives in der Spalte {perfSpalte.name} bewertet sind, steht hier, welche Merkmale gewinnen.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-white">
          <table className="w-full min-w-[720px] border-separate border-spacing-0 text-sm tabular-nums">
            <thead>
              <tr className="text-left text-xs font-medium text-slate-600">
                <th scope="col" className="border-b bg-slate-50 px-3 py-2">
                  Merkmal
                </th>
                <th scope="col" className="border-b bg-slate-50 px-3 py-2 text-right">
                  Creatives
                </th>
                <th scope="col" className="border-b bg-slate-50 px-3 py-2 text-right">
                  Bewertet
                </th>
                <th scope="col" className="border-b bg-slate-50 px-3 py-2 text-right">
                  Breakthrough
                </th>
                <th scope="col" className="border-b bg-slate-50 px-3 py-2 text-right">
                  Winner
                </th>
                <th scope="col" className="border-b bg-slate-50 px-3 py-2 text-right">
                  Loser
                </th>
                <th scope="col" className="border-b bg-slate-50 px-3 py-2 text-right">
                  Trefferquote
                </th>
              </tr>
            </thead>
            {auswertung.map((a) => {
              const reihen = a.optionen.filter((o) => o.anzahl > 0).sort((x, y) => y.breakthrough - x.breakthrough || y.winner - x.winner || y.anzahl - x.anzahl);
              return (
                <tbody key={a.spalteId}>
                  <tr>
                    <th scope="rowgroup" colSpan={7} className="border-b bg-white px-3 pb-1.5 pt-4 text-left text-xs font-semibold text-slate-900">
                      {a.name}
                    </th>
                  </tr>
                  {reihen.map((o) => {
                    const bewertetN = o.anzahl - o.offen;
                    const quote = bewertetN > 0 ? (o.winner + o.breakthrough) / bewertetN : null;
                    return (
                      <tr key={o.optionId} className="text-[13px] text-slate-700">
                        <th scope="row" className="border-b border-slate-100 px-3 py-1.5 pl-6 text-left font-normal text-slate-900">
                          {o.wert}
                        </th>
                        <td className="border-b border-slate-100 px-3 py-1.5 text-right">{o.anzahl}</td>
                        <td className="border-b border-slate-100 px-3 py-1.5 text-right">{bewertetN}</td>
                        <td className={cn("border-b border-slate-100 px-3 py-1.5 text-right", o.breakthrough > 0 && "font-semibold text-emerald-800")}>{o.breakthrough}</td>
                        <td className="border-b border-slate-100 px-3 py-1.5 text-right">{o.winner}</td>
                        <td className="border-b border-slate-100 px-3 py-1.5 text-right">{o.loser}</td>
                        <td className="border-b border-slate-100 px-3 py-1.5 text-right">{quote === null ? <span className="text-slate-400">offen</span> : prozent(quote)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              );
            })}
          </table>
        </div>
      )}
    </Abschnitt>
  );
}

// ─────────────── Hinweis „Automatisch ausfüllen“ ───────────────

function AusfuellHinweis({ stand, onSchliessen, onClaude }: { stand: AusfuellStand; onSchliessen: () => void; onClaude: () => void }) {
  if (stand.art === "ruhe") return null;
  if (stand.art === "laeuft")
    return (
      <p role="status" aria-live="polite" className="flex items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-4 py-2.5 text-sm text-sky-900">
        <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden />
        {stand.gesamt ? `Zovany füllt die Matrix aus: ${stand.fertig} von ${stand.gesamt} Creatives …` : "Zovany füllt die Matrix aus …"}
      </p>
    );
  const schliessen = (
    <Button size="sm" variant="ghost" className="ml-auto h-8" onClick={onSchliessen}>
      Ausblenden
    </Button>
  );
  if (stand.art === "kein_claude")
    return (
      <div role="status" className="flex flex-wrap items-start gap-x-3 gap-y-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
        <p className="min-w-0 max-w-[80ch] flex-1">
          {stand.regelFelder ? `${stand.regelFelder} Zellen sind ohne KI zugeordnet (Angebot, Funnel-Stufe, Format …). ` : "Angebot, Funnel-Stufe und Format sind ohne KI zugeordnet. "}
          Avatar, Kaufmotiv, Emotion und die übrigen Spalten füllt Claude: am einfachsten über den Connector im Chat (
          <button type="button" onClick={onClaude} className="font-medium underline underline-offset-2">
            Mit Claude verbinden
          </button>
          ), oder hier mit einem Anthropic-Schlüssel unter{" "}
          <Link href="/settings?tab=api-keys" className="font-medium underline underline-offset-2">
            Einstellungen, API-Schlüssel
          </Link>
          . {stand.offen} Creatives warten.
        </p>
        {schliessen}
      </div>
    );
  if (stand.art === "fehler")
    return (
      <div role="alert" className="flex flex-wrap items-start gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
        <p className="min-w-0 flex-1">Ausfüllen abgebrochen: {stand.meldung}. Was schon zugeordnet war, ist gespeichert.</p>
        {schliessen}
      </div>
    );
  return (
    <div role="status" className="flex flex-wrap items-start gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
      <p className="min-w-0 flex-1">
        {stand.felder ? `${stand.felder} Zellen zugeordnet${stand.kiZeilen ? `, ${stand.kiZeilen} Creatives von der KI gelesen` : ""}. Blau hinterlegt heißt automatisch, bitte kurz prüfen.` : "Nichts mehr offen: alle Creatives sind schon ausgefüllt."}
      </p>
      {schliessen}
    </div>
  );
}
