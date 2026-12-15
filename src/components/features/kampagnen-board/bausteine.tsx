"use client";

/**
 * KAMPAGNEN-BOARD · kleine Bausteine: Status-Pills, Zahlenreihe, Formularfelder, Knöpfe mit Bestätigung, Bild-Upload.
 */

import { useId, useRef, useState } from "react";
import { ChevronDown, ChevronRight, ChevronUp, ImageOff, Loader2, Pencil, Trash2, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { Abgleich, Betrag, BoardStatus, Zahlen } from "@/types/kampagnen-board";
import { ABGLEICH_LABEL, KEINE_DATEN, STATUS_LABEL, WAEHRUNGEN, geld, kaeufe, parseZahl, zahl, zahlEingabe } from "./format";

// ─────────────── Pills ───────────────

export type PillTon = "live" | "plan" | "entwurf" | "neutral" | "leise" | "schlecht" | "primaer" | "hinweis";

const PILL_TON: Record<PillTon, string> = {
  live: "border-emerald-600/25 bg-emerald-50 text-emerald-800",
  plan: "border-amber-600/25 bg-amber-50 text-amber-800",
  entwurf: "border-dashed border-slate-400 bg-white text-slate-600",
  neutral: "border-slate-300 bg-slate-100 text-slate-700",
  leise: "border-transparent bg-slate-100 text-slate-500",
  schlecht: "border-red-600/25 bg-red-50 text-red-800",
  primaer: "border-indigo-600/25 bg-indigo-50 text-indigo-800",
  hinweis: "border-orange-600/30 bg-orange-50 text-orange-800",
};

export function Pill({ ton, children, className, punkt = true }: { ton: PillTon; children: React.ReactNode; className?: string; punkt?: boolean }) {
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium", PILL_TON[ton], className)}>
      {punkt && <span aria-hidden className="size-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}

export const STATUS_TON: Record<BoardStatus, PillTon> = {
  live: "live",
  geplant: "plan",
  entwurf: "entwurf",
  pausiert: "neutral",
  archiviert: "leise",
};

export function StatusPill({ status }: { status: BoardStatus }) {
  return <Pill ton={STATUS_TON[status]}>{STATUS_LABEL[status]}</Pill>;
}

export function AbgleichText({ abgleich }: { abgleich: Abgleich }) {
  if (!abgleich) return null;
  return <span className="text-xs text-muted-foreground">verknüpft {ABGLEICH_LABEL[abgleich]}</span>;
}

// ─────────────── Zahlen ───────────────

/** Einzelwert mit Beschriftung. Fehlender Wert heißt „keine Daten“, nie 0. */
export function Wert({ label, wert, ton, className }: { label: string; wert: string | null; ton?: "gut" | "schlecht"; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn("truncate text-sm font-semibold tabular-nums", !wert && "font-normal text-muted-foreground", ton === "gut" && "text-emerald-700", ton === "schlecht" && "text-red-700")}>
        {wert ?? KEINE_DATEN}
      </dd>
    </div>
  );
}

export function cpaTon(cpa: number | null, ziel: number | null): "gut" | "schlecht" | undefined {
  if (cpa === null || ziel === null) return undefined;
  return cpa <= ziel ? "gut" : "schlecht";
}

/**
 * Spend, Käufe Klick und View getrennt, CPA (Klick). Link-Klicks optional.
 * `zahlen` null heißt: für den Zeitraum liefert das Konto nichts.
 */
export function ZahlenReihe({ zahlen, waehrung, zielCpa, klicks = false, className }: { zahlen: Zahlen | null; waehrung: string | null; zielCpa: number | null; klicks?: boolean; className?: string }) {
  if (!zahlen) return <p className={cn("text-xs text-muted-foreground", className)}>Zahlen: {KEINE_DATEN} für diesen Zeitraum</p>;
  const cpa = zahlen.cpaKlick;
  return (
    <dl className={cn("grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-4", klicks && "sm:grid-cols-5", className)}>
      <Wert label="Spend" wert={geld(zahlen.spend, waehrung)} />
      <Wert label="Käufe Klick" wert={kaeufe(zahlen.kaeufeKlick)} />
      <Wert label="Käufe View" wert={kaeufe(zahlen.kaeufeView)} />
      <Wert label="CPA Klick" wert={cpa === null ? (zahlen.spend > 0 ? "kein Kauf" : null) : geld(cpa, waehrung)} ton={cpa === null ? (zahlen.spend > 0 && zielCpa !== null && zahlen.spend > zielCpa ? "schlecht" : undefined) : cpaTon(cpa, zielCpa)} />
      {klicks && <Wert label="Link-Klicks" wert={zahl(zahlen.linkClicks)} />}
    </dl>
  );
}

// ─────────────── Formular ───────────────

export function Feld({ label, hinweis, children, className }: { label: string; hinweis?: string; children: (id: string) => React.ReactNode; className?: string }) {
  const id = useId();
  return (
    <div className={cn("min-w-0 space-y-1", className)}>
      <label htmlFor={id} className="block text-xs font-medium text-slate-600">
        {label}
      </label>
      {children(id)}
      {hinweis && <p className="text-xs text-muted-foreground">{hinweis}</p>}
    </div>
  );
}

/** Mehrzeiliges Feld, sieht aus wie die Eingabefelder (weiß, gleicher Fokusring) */
export function Textfeld({ className, ...props }: React.ComponentProps<typeof Textarea>) {
  return <Textarea className={cn("border-slate-200 bg-white focus-visible:border-slate-400 focus-visible:ring-2 focus-visible:ring-slate-100 dark:bg-white", className)} {...props} />;
}

const AUSWAHL_KLASSE =
  "h-10 w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none transition-colors focus-visible:border-slate-400 focus-visible:ring-2 focus-visible:ring-slate-100 disabled:opacity-60";

export function Auswahl<T extends string>({ id, value, onChange, optionen, className, disabled, "aria-label": ariaLabel }: { id?: string; value: T; onChange: (v: T) => void; optionen: readonly (readonly [T, string])[]; className?: string; disabled?: boolean; "aria-label"?: string }) {
  return (
    <select id={id} value={value} disabled={disabled} aria-label={ariaLabel} onChange={(e) => onChange(e.target.value as T)} className={cn(AUSWAHL_KLASSE, className)}>
      {optionen.map(([v, l]) => (
        <option key={v} value={v}>
          {l}
        </option>
      ))}
    </select>
  );
}

/** Betrag: Zahl (Komma erlaubt), Währung, Zusatz („am Tag“). Leeres Feld heißt null. */
export function BetragEingabe({ label, wert, onChange, standardWaehrung, zusatz = false }: { label: string; wert: Betrag | null; onChange: (b: Betrag | null) => void; standardWaehrung: string; zusatz?: boolean }) {
  const [text, setText] = useState(zahlEingabe(wert?.wert));
  const waehrung = wert?.waehrung || standardWaehrung;
  const idZahl = useId();
  const optionen = [...new Set([waehrung, ...WAEHRUNGEN])].map((w) => [w, w] as const);
  function setzen(t: string, w: string, z: string | undefined) {
    const n = parseZahl(t);
    if (n === null && !t.trim()) onChange(null);
    else onChange({ wert: n, waehrung: w, ...(z ? { zusatz: z } : {}) });
  }
  const ungueltig = text.trim() !== "" && parseZahl(text) === null;
  return (
    <div className="min-w-0 space-y-1">
      <label htmlFor={idZahl} className="block text-xs font-medium text-slate-600">
        {label}
      </label>
      <div className="flex gap-2">
        <Input
          id={idZahl}
          inputMode="decimal"
          value={text}
          aria-invalid={ungueltig || undefined}
          onChange={(e) => {
            setText(e.target.value);
            setzen(e.target.value, waehrung, wert?.zusatz);
          }}
          placeholder="leer"
          className="min-w-0 flex-1 tabular-nums"
        />
        <Auswahl aria-label={`${label}: Währung`} value={waehrung} onChange={(w) => setzen(text, w, wert?.zusatz)} optionen={optionen} className="w-24 shrink-0" />
      </div>
      {zusatz && (
        <Input aria-label={`${label}: Zusatz`} value={wert?.zusatz ?? ""} onChange={(e) => setzen(text, waehrung, e.target.value || undefined)} placeholder="Zusatz, z. B. am Tag" />
      )}
      {ungueltig && <p className="text-xs text-red-700">Bitte eine Zahl eintragen, z. B. 46,68.</p>}
    </div>
  );
}

// ─────────────── Knöpfe ───────────────

/** Icon-Knopf: auf dem Handy 44 px, am Rechner 32 px */
export function IconKnopf({ label, onClick, children, disabled, className }: { label: string; onClick: () => void; children: React.ReactNode; disabled?: boolean; className?: string }) {
  return (
    <Button type="button" variant="ghost" size="icon-sm" aria-label={label} title={label} onClick={onClick} disabled={disabled} className={cn("size-11 text-slate-500 hover:text-slate-900 sm:size-8", className)}>
      {children}
    </Button>
  );
}

export function BearbeitenKnopf({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <IconKnopf label={label} onClick={onClick}>
      <Pencil />
    </IconKnopf>
  );
}

export function ReihenfolgeKnoepfe({ was, onHoch, onRunter, erstes, letztes }: { was: string; onHoch: () => void; onRunter: () => void; erstes: boolean; letztes: boolean }) {
  return (
    <>
      <IconKnopf label={`${was} nach oben`} onClick={onHoch} disabled={erstes}>
        <ChevronUp />
      </IconKnopf>
      <IconKnopf label={`${was} nach unten`} onClick={onRunter} disabled={letztes}>
        <ChevronDown />
      </IconKnopf>
    </>
  );
}

/** Löschen mit Bestätigung in der Seite: erst Mülleimer, dann „Löschen“ oder „Behalten“ */
export function LoeschenKnopf({ was, onLoeschen, frage }: { was: string; onLoeschen: () => void; frage?: string }) {
  const [fragen, setFragen] = useState(false);
  if (!fragen)
    return (
      <IconKnopf label={`${was} löschen`} onClick={() => setFragen(true)}>
        <Trash2 />
      </IconKnopf>
    );
  return (
    <span role="group" aria-label={`${was} löschen?`} className="inline-flex flex-wrap items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2 py-1">
      <span className="text-xs text-red-800">{frage ?? `${was} löschen?`}</span>
      <Button
        type="button"
        size="xs"
        variant="destructive"
        className="h-8 border-red-300 bg-white sm:h-6"
        onClick={() => {
          setFragen(false);
          onLoeschen();
        }}
      >
        Löschen
      </Button>
      <Button type="button" size="xs" variant="ghost" className="h-8 sm:h-6" onClick={() => setFragen(false)}>
        Behalten
      </Button>
    </span>
  );
}

// ─────────────── Bild ───────────────

export function Bild({ url, alt, className }: { url: string | null; alt: string; className?: string }) {
  const [kaputt, setKaputt] = useState(false);
  if (!url || kaputt)
    return (
      <div className={cn("flex flex-col items-center justify-center gap-1 bg-slate-100 text-xs text-slate-500", className)}>
        <ImageOff className="size-5" aria-hidden />
        {url ? "Bild nicht erreichbar" : "kein Bild"}
      </div>
    );
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt={alt} loading="lazy" onError={() => setKaputt(true)} className={cn("object-cover", className)} />
  );
}

/** Bild hochladen (bis 2 MB) mit Vorschau. Gibt bildId und url nach oben. */
export function BildFeld({ label, url, onHochgeladen, onEntfernen, hochladen }: { label: string; url: string | null; onHochgeladen: (b: { bildId: string; url: string }) => void; onEntfernen: () => void; hochladen: (f: File) => Promise<{ bildId: string; url: string }> }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [laeuft, setLaeuft] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  const id = useId();

  async function waehlen(f: File | undefined) {
    if (!f) return;
    setFehler(null);
    setLaeuft(true);
    try {
      onHochgeladen(await hochladen(f));
    } catch (e) {
      setFehler(e instanceof Error ? e.message : "Bild konnte nicht hochgeladen werden.");
    } finally {
      setLaeuft(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-xs font-medium text-slate-600">
        {label}
      </label>
      <div className="flex items-start gap-3">
        <Bild url={url} alt="Vorschau" className="h-24 w-20 shrink-0 rounded-md border" />
        <div className="flex min-w-0 flex-col gap-2">
          <input id={id} ref={inputRef} type="file" accept="image/*" className="sr-only" onChange={(e) => void waehlen(e.target.files?.[0])} />
          <Button type="button" variant="outline" size="sm" disabled={laeuft} onClick={() => inputRef.current?.click()}>
            {laeuft ? <Loader2 className="animate-spin" /> : <Upload />} {url ? "Anderes Bild" : "Bild hochladen"}
          </Button>
          {url && (
            <Button type="button" variant="ghost" size="sm" onClick={onEntfernen} disabled={laeuft}>
              <X /> Bild entfernen
            </Button>
          )}
          <p className="text-xs text-muted-foreground">JPG, PNG oder WebP, bis 2 MB.</p>
        </div>
      </div>
      {fehler && (
        <p role="alert" className="text-xs text-red-700">
          {fehler}
        </p>
      )}
    </div>
  );
}

// ─────────────── Abschnitt ───────────────

/**
 * Abschnitt der Seite. Mit `aufklappbar` ist er zu und zeigt nur Titel und eine kurze Zeile (Detail auf Anforderung);
 * Klick auf den Titel öffnet ihn. Eine Sprungmarke auf seine `id` oder `oeffnen` (z. B. Plan bearbeiten) öffnet ihn sofort.
 */
export function Abschnitt({
  id,
  titel,
  beschreibung,
  aktionen,
  children,
  className,
  aufklappbar = false,
  kurz,
  oeffnen = false,
}: {
  id?: string;
  titel: string;
  beschreibung?: React.ReactNode;
  aktionen?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  aufklappbar?: boolean;
  /** eine Zeile neben dem Titel, solange der Abschnitt zu ist */
  kurz?: React.ReactNode;
  oeffnen?: boolean;
}) {
  const hid = useId();
  const bid = useId();
  const [offen, setOffen] = useState(() => !aufklappbar || (typeof window !== "undefined" && !!id && window.location.hash === `#${id}`));
  const sichtbar = !aufklappbar || offen || oeffnen;

  if (aufklappbar)
    return (
      <section id={id} aria-labelledby={hid} className={cn("scroll-mt-24", className)}>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <h2 id={hid} className="min-w-0 flex-1">
            <button
              type="button"
              aria-expanded={sichtbar}
              aria-controls={bid}
              onClick={() => setOffen(!sichtbar)}
              className="group flex min-h-12 w-full min-w-0 items-center gap-2 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
            >
              <ChevronRight className={cn("size-4 shrink-0 text-slate-400 transition-transform group-hover:text-slate-700 motion-reduce:transition-none", sichtbar && "rotate-90")} aria-hidden />
              <span className="shrink-0 text-[15px] font-semibold tracking-tight text-slate-900">{titel}</span>
              {kurz && <span className="min-w-0 truncate text-[13px] font-normal text-slate-500">{kurz}</span>}
            </button>
          </h2>
          {sichtbar && aktionen && <div className="flex flex-wrap items-center gap-2">{aktionen}</div>}
        </div>
        {sichtbar && (
          <div id={bid} className="space-y-3 pb-6 pt-1 sm:pl-6">
            {beschreibung && <p className="max-w-[75ch] text-sm text-muted-foreground">{beschreibung}</p>}
            {children}
          </div>
        )}
      </section>
    );

  return (
    <section id={id} aria-labelledby={hid} className={cn("scroll-mt-24 space-y-3", className)}>
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h2 id={hid} className="text-lg font-semibold tracking-tight text-slate-900">
            {titel}
          </h2>
          {beschreibung && <p className="max-w-[75ch] text-sm text-muted-foreground">{beschreibung}</p>}
        </div>
        {aktionen && <div className="flex flex-wrap items-center gap-2">{aktionen}</div>}
      </div>
      {children}
    </section>
  );
}

/** Tabelle in eigenem Scrollbereich, damit die Seite nie seitlich scrollt */
export function TabelleRahmen({ children, label, minBreite = 720 }: { children: React.ReactNode; label: string; minBreite?: number }) {
  return (
    <div role="region" aria-label={label} tabIndex={0} className="relative overflow-x-auto rounded-xl border bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300">
      <table style={{ minWidth: minBreite }} className="w-full text-sm tabular-nums [&_td]:border-t [&_td]:px-3 [&_td]:py-2.5 [&_td]:align-top [&_th]:bg-slate-50 [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_th]:text-xs [&_th]:font-medium [&_th]:text-slate-600">
        {children}
      </table>
    </div>
  );
}
