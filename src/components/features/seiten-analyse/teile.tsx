"use client";

/**
 * SEITEN-ANALYSE · Bausteine: Block mit Quelle, Tabelle mit Sortierung, Marken, Balken, Zustände.
 *
 * Tabelle: Zahlen rechts und tabellarisch, Kopf klebt, erste Spalte klebt und kürzt lange Namen. Zeilen unter der
 * Mindestmenge sind zurückgenommen und tragen den Vermerk „nur Richtung“, sie verschwinden nie. Nicht gemessen ist
 * eine leere Zelle mit dem Hinweis „nicht gemessen“, nie eine 0.
 */

import { Fragment, useId, useMemo, useState } from "react";
import { AlertTriangle, ArrowDown, ArrowUp, ChevronRight, ChevronsUpDown, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { BELASTBAR_AB_SITZUNGEN, type Quelle } from "@/types/seiten-analyse";
import { anzahl, prozent } from "../kampagnen-board/seiten-funnel/daten";
import { BALKEN } from "../kampagnen-board/seiten-funnel/teile";
import { QuelleAufklapper } from "./quelle";

export const FOKUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400";

// ─────────────── Block ───────────────

/** Ein Abschnitt mit Überschrift, Inhalt und der Quelle unten rechts */
export function Block({
  titel,
  beschreibung,
  aktionen,
  quelle,
  ebene = 2,
  children,
  className,
}: {
  titel: string;
  beschreibung?: React.ReactNode;
  aktionen?: React.ReactNode;
  quelle?: Quelle;
  ebene?: 2 | 3;
  children: React.ReactNode;
  className?: string;
}) {
  const hid = useId();
  const H = ebene === 2 ? "h2" : "h3";
  return (
    <section aria-labelledby={hid} className={cn("min-w-0", className)}>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <H id={hid} className={cn("font-semibold tracking-tight text-slate-900", ebene === 2 ? "text-lg" : "text-base")}>
            {titel}
          </H>
          {beschreibung && <p className="max-w-[75ch] text-sm text-slate-600">{beschreibung}</p>}
        </div>
        {aktionen && <div className="flex flex-wrap items-center gap-2">{aktionen}</div>}
      </div>
      {children}
      {quelle && <QuelleAufklapper quelle={quelle} was={titel} className="mt-1" />}
    </section>
  );
}

/** Block ohne Daten: ein Satz, warum */
export function BlockLeer({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={cn("rounded-lg border border-dashed border-slate-300 px-4 py-5 text-sm text-slate-600", className)}>{children}</p>;
}

export function FehlerKasten({ children, aktionen }: { children: React.ReactNode; aktionen?: React.ReactNode }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
      <AlertTriangle className="size-4 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{children}</span>
      {aktionen}
    </div>
  );
}

/** Ruhiger Vermerk in einer Zeile */
export function Vermerk({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={cn("rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-950", className)}>{children}</p>;
}

// ─────────────── Skelett ───────────────

function Grau({ className }: { className?: string }) {
  return <div aria-hidden className={cn("rounded-md bg-slate-200/70 motion-safe:animate-pulse", className)} />;
}

export function Skelett() {
  return (
    <div role="status" aria-label="Lade die Seiten-Analyse" className="space-y-8">
      <div className="grid gap-6 rounded-xl border bg-white p-5 @3xl:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="space-y-3">
          <Grau className="h-6 w-4/5" />
          {[92, 64, 22, 16, 11, 6].map((b) => (
            <Grau key={b} className="h-3" />
          ))}
        </div>
        <div className="grid grid-cols-2 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <Grau key={i} className="h-14" />
          ))}
          <Grau className="col-span-2 h-20" />
        </div>
      </div>
      <div className="space-y-3">
        <Grau className="h-5 w-32" />
        {[0, 1, 2].map((i) => (
          <Grau key={i} className="h-16" />
        ))}
      </div>
      <Grau className="h-64" />
    </div>
  );
}

// ─────────────── Kleine Teile ───────────────

export function AussenLink({ href, children, label, className }: { href: string; children: React.ReactNode; label?: string; className?: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" aria-label={label} className={cn("inline-flex min-h-11 items-center gap-1 rounded px-1 text-sm font-medium text-indigo-700 underline-offset-2 hover:underline sm:min-h-7", FOKUS, className)}>
      {children} <ExternalLink className="size-3 shrink-0" aria-hidden />
    </a>
  );
}

/** Name in der ersten Spalte: kürzt, zeigt den vollen Text als title, optional als Knopf, der den Filter setzt */
export function Name({ text, unter, onClick, klickLabel, stark = false, marken }: { text: string; unter?: string | null; onClick?: () => void; klickLabel?: string; stark?: boolean; marken?: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="flex min-w-0 items-center gap-x-2">
        {onClick ? (
          <button type="button" onClick={onClick} title={`${text}\n${klickLabel ?? "Als Filter setzen"}`} aria-label={`${text}: ${klickLabel ?? "als Filter setzen"}`} className={cn("-my-3 block min-w-0 truncate rounded py-3 text-left text-slate-900 underline decoration-slate-300 underline-offset-4 hover:decoration-slate-900 sm:my-0 sm:py-0", stark && "font-semibold", FOKUS)}>
            {text}
          </button>
        ) : (
          <span title={text} className={cn("block min-w-0 truncate text-slate-900", stark && "font-semibold")}>
            {text}
          </span>
        )}
        {marken}
      </div>
      {unter && (
        <p title={unter} className="truncate text-xs text-slate-600">
          {unter}
        </p>
      )}
    </div>
  );
}

/** Kleine Marke mit Wort, für Rollen und Zustände ohne Wertung */
export function Marke({ children, className, title }: { children: React.ReactNode; className?: string; title?: string }) {
  return (
    <span title={title} className={cn("inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md bg-slate-100 px-1.5 py-0.5 text-xs font-medium text-slate-700", className)}>
      {children}
    </span>
  );
}

/** Anteil als schmaler Balken mit Zahl daneben; die Zahl trägt, der Balken hilft beim Vergleichen */
export function anteilBalken(anteil: number | null | undefined, className?: string): React.ReactNode {
  if (anteil === null || anteil === undefined) return null;
  const breite = Math.max(0, Math.min(1, anteil));
  return (
    <span className={cn("inline-flex w-full items-center justify-end gap-2", className)}>
      <span aria-hidden className="relative hidden h-2 w-16 shrink-0 overflow-hidden rounded-sm bg-slate-100 sm:block">
        {breite > 0 && <span className="absolute inset-y-0 left-0 rounded-r-[3px]" style={{ width: `max(${breite * 100}%, 2px)`, background: BALKEN }} />}
      </span>
      <span className="w-14 shrink-0 text-right">{prozent(anteil)}</span>
    </span>
  );
}

/** Quote, darunter die Sitzungen. null bleibt leer. */
export function quoteMitAnzahl(quote: number | null | undefined, zahl: number | null | undefined): React.ReactNode {
  if (zahl === null || zahl === undefined) return null;
  return (
    <>
      <span className="block">{prozent(quote) ?? ""}</span>
      <span className="block text-xs font-normal text-slate-600">{anzahl(zahl)}</span>
    </>
  );
}

// ─────────────── Tabelle ───────────────

export interface Spalte<T> {
  id: string;
  kopf: string;
  /** Erklärung am Spaltenkopf */
  titel?: string;
  /** Text statt Zahl: linksbündig */
  links?: boolean;
  /** Wert zum Sortieren; ohne ihn ist die Spalte nicht sortierbar. null sortiert immer ans Ende. */
  sortWert?: (z: T) => number | string | null;
  /** Inhalt der Zelle; null oder undefined heißt nicht gemessen und bleibt leer */
  zelle: (z: T, tiefe: number) => React.ReactNode;
  klasse?: string;
}

interface Sortierung {
  id: string;
  richtung: "auf" | "ab";
}

function vergleichen(a: number | string | null, b: number | string | null, richtung: Sortierung["richtung"]): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  const v = typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b), "de", { numeric: true });
  return richtung === "auf" ? v : -v;
}

export function DatenTabelle<T>({
  label,
  spalten,
  zeilen,
  schluessel,
  kinder,
  zurueckgenommen,
  unterzeile,
  ersatz,
  zeilenTon,
  start,
  offenStart,
  minBreite = 720,
  grenze,
  fuss,
  leer,
  was = "Zeilen",
}: {
  /** Name der Tabelle für Vorleser */
  label: string;
  /** Die erste Spalte ist der Name: klebt links, kürzt */
  spalten: Spalte<T>[];
  zeilen: T[];
  schluessel: (z: T) => string;
  kinder?: (z: T) => T[];
  /** Zeile unter der Mindestmenge */
  zurueckgenommen?: (z: T) => boolean;
  /** Satz unter der Zeile über die volle Breite (Hinweis mit Beleg) */
  unterzeile?: (z: T) => React.ReactNode;
  /** Ruhiger Vermerk statt der Zellen von Spalte `von` bis Spalte `bis` (beide eingeschlossen), z. B. „kein Kaufknopf auf der Seite“ */
  ersatz?: (z: T) => { von: string; bis: string; text: string } | null;
  zeilenTon?: (z: T, tiefe: number) => string | undefined;
  start?: Sortierung;
  /** Zeilen, die aufgeklappt beginnen: Schlüssel, bei Kindern der Pfad „Eltern/Kind“ */
  offenStart?: string[];
  minBreite?: number;
  /** So viele Zeilen der obersten Ebene zeigen, der Rest hinter „alle zeigen“ */
  grenze?: number;
  fuss?: T[];
  /** Satz, wenn es keine Zeilen gibt */
  leer: string;
  was?: string;
}) {
  const [sortierung, setSortierung] = useState<Sortierung | null>(start ?? null);
  const [offen, setOffen] = useState<Set<string>>(() => new Set(offenStart ?? []));
  const [alle, setAlle] = useState(false);

  const sortiert = useMemo(() => {
    const spalte = sortierung ? spalten.find((s) => s.id === sortierung.id) : undefined;
    const wert = spalte?.sortWert;
    if (!sortierung || !wert) return zeilen;
    return [...zeilen].sort((a, b) => vergleichen(wert(a), wert(b), sortierung.richtung));
  }, [zeilen, sortierung, spalten]);

  const kinderSortiert = (z: T): T[] => {
    const k = kinder?.(z) ?? [];
    const spalte = sortierung ? spalten.find((s) => s.id === sortierung.id) : undefined;
    const wert = spalte?.sortWert;
    if (!sortierung || !wert || k.length < 2) return k;
    return [...k].sort((a, b) => vergleichen(wert(a), wert(b), sortierung.richtung));
  };

  if (!zeilen.length && !fuss?.length) return <BlockLeer>{leer}</BlockLeer>;

  const oben = grenze && !alle ? sortiert.slice(0, grenze) : sortiert;
  const sichtbar: { z: T; tiefe: number; id: string }[] = [];
  const sammeln = (l: T[], tiefe: number, eltern: string | null) => {
    for (const z of l) {
      const id = eltern ? `${eltern}/${schluessel(z)}` : schluessel(z);
      sichtbar.push({ z, tiefe, id });
      if (offen.has(id)) sammeln(kinderSortiert(z), tiefe + 1, id);
    }
  };
  sammeln(oben, 0, null);

  const zurueck = zurueckgenommen ? sichtbar.filter((x) => zurueckgenommen(x.z)).length : 0;

  function sortieren(s: Spalte<T>) {
    setSortierung((alt) => {
      if (alt?.id !== s.id) return { id: s.id, richtung: s.links ? "auf" : "ab" };
      return { id: s.id, richtung: alt.richtung === "ab" ? "auf" : "ab" };
    });
  }

  function umschalten(id: string) {
    setOffen((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  const erste = "sticky left-0 w-[11rem] min-w-[11rem] max-w-[11rem] sm:w-[19rem] sm:min-w-[19rem] sm:max-w-[19rem]";

  const zeile = ({ z, tiefe, id }: { z: T; tiefe: number; id: string }, imFuss = false) => {
    const k = kinder?.(z) ?? [];
    const leise = !imFuss && !!zurueckgenommen?.(z);
    const ton = imFuss ? "bg-slate-100" : zeilenTon?.(z, tiefe) ?? "bg-white";
    const unter = imFuss ? null : unterzeile?.(z);
    const statt = ersatz?.(z) ?? null;
    const stattVon = statt ? spalten.findIndex((s) => s.id === statt.von) : -1;
    const stattBis = statt ? spalten.findIndex((s) => s.id === statt.bis) : -1;
    const ersetzt = stattVon > 0 && stattBis >= stattVon;
    return (
      <Fragment key={id}>
        <tr className={cn(ton, imFuss && "font-semibold")}>
          {spalten.map((s, i) => {
            if (i === 0)
              return (
                <th key={s.id} scope="row" className={cn(erste, "border-b px-3 py-3 text-left align-top font-normal [--einzug:12px] sm:py-2 sm:[--einzug:18px]", imFuss ? "bottom-0 z-20 border-t" : "z-10", ton)} style={{ paddingLeft: `calc(12px + ${tiefe} * var(--einzug))` }}>
                  <div className="flex min-w-0 items-start gap-1">
                    {kinder &&
                      (k.length ? (
                        <button
                          type="button"
                          aria-expanded={offen.has(id)}
                          aria-label={offen.has(id) ? "Zeile zuklappen" : "Zeile aufklappen"}
                          onClick={() => umschalten(id)}
                          className={cn("-my-3 -ml-1.5 inline-flex size-11 shrink-0 items-center justify-center rounded-md text-slate-600 hover:bg-slate-200/60 hover:text-slate-900 sm:-my-1 sm:size-8", FOKUS)}
                        >
                          <ChevronRight className={cn("size-4 transition-transform motion-reduce:transition-none", offen.has(id) && "rotate-90")} aria-hidden />
                        </button>
                      ) : (
                        <span className="-ml-1.5 inline-block w-11 shrink-0 sm:w-8" aria-hidden />
                      ))}
                    <div className="min-w-0 flex-1">
                      {s.zelle(z, tiefe)}
                      {leise && <p className="text-xs text-slate-600">nur Richtung, unter {BELASTBAR_AB_SITZUNGEN} Sitzungen</p>}
                    </div>
                  </div>
                </th>
              );
            if (ersetzt && statt && i === stattVon)
              return (
                <td key={s.id} colSpan={stattBis - stattVon + 1} className={cn("border-b px-3 py-3 text-left align-top text-xs text-slate-600 sm:py-2", imFuss && cn("sticky bottom-0 z-10 border-t", ton))}>
                  {statt.text}
                </td>
              );
            if (ersetzt && i > stattVon && i <= stattBis) return null;
            const inhalt = s.zelle(z, tiefe);
            const fehltWert = inhalt === null || inhalt === undefined || inhalt === false;
            return (
              <td key={s.id} title={fehltWert ? "nicht gemessen" : undefined} className={cn("border-b px-3 py-3 align-top sm:py-2", s.links ? "text-left" : "whitespace-nowrap text-right", leise ? "text-slate-600" : "font-medium text-slate-900", imFuss && cn("sticky bottom-0 z-10 border-t", ton), s.klasse)}>
                {fehltWert ? (
                  <span className="relative">
                    <span className="sr-only">nicht gemessen</span>
                  </span>
                ) : (
                  inhalt
                )}
              </td>
            );
          })}
        </tr>
        {unter && (
          <tr>
            <td colSpan={spalten.length} className="border-b bg-orange-50/70 px-3 py-2.5 text-left">
              <div className="sticky left-3 max-w-[min(80ch,calc(100vw-4rem))]">{unter}</div>
            </td>
          </tr>
        )}
      </Fragment>
    );
  };

  return (
    <div className="min-w-0 space-y-2">
      <div role="region" aria-label={label} tabIndex={0} className={cn("relative max-h-[85vh] overflow-auto rounded-xl border bg-white", FOKUS)}>
        <table style={{ minWidth: minBreite }} className="w-full border-separate border-spacing-0 text-sm tabular-nums">
          <thead>
            <tr>
              {spalten.map((s, i) => {
                const aktiv = sortierung?.id === s.id ? sortierung.richtung : null;
                return (
                  <th
                    key={s.id}
                    scope="col"
                    title={s.titel}
                    aria-sort={s.sortWert ? (aktiv === "auf" ? "ascending" : aktiv === "ab" ? "descending" : "none") : undefined}
                    className={cn("sticky top-0 whitespace-nowrap border-b bg-slate-50 px-3 py-1 text-xs font-medium text-slate-600 sm:py-0.5", i === 0 ? cn(erste, "z-30 text-left") : "z-20", i > 0 && (s.links ? "text-left" : "text-right"))}
                  >
                    {s.sortWert ? (
                      <button type="button" onClick={() => sortieren(s)} className={cn("-mx-1 inline-flex min-h-11 items-center gap-1 rounded px-1 hover:text-slate-900 sm:min-h-8", aktiv && "text-slate-900", FOKUS)}>
                        {s.kopf}
                        {aktiv === "auf" ? <ArrowUp className="size-3 shrink-0" aria-hidden /> : aktiv === "ab" ? <ArrowDown className="size-3 shrink-0" aria-hidden /> : <ChevronsUpDown className="size-3 shrink-0 text-slate-400" aria-hidden />}
                      </button>
                    ) : (
                      <span className="inline-flex min-h-11 items-center sm:min-h-8">{s.kopf}</span>
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>{sichtbar.map((x) => zeile(x))}</tbody>
          {fuss && fuss.length > 0 && <tfoot>{fuss.map((z) => zeile({ z, tiefe: 0, id: `fuss:${schluessel(z)}` }, true))}</tfoot>}
        </table>
      </div>
      {(zurueck > 0 || (grenze !== undefined && sortiert.length > grenze)) && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <p className="text-xs text-slate-600">{zurueck > 0 ? `${anzahl(zurueck)} von ${anzahl(sichtbar.length)} ${was} liegen unter ${BELASTBAR_AB_SITZUNGEN} Sitzungen und zeigen nur die Richtung.` : ""}</p>
          {grenze !== undefined && sortiert.length > grenze && (
            <Button type="button" variant="ghost" size="sm" className="h-11 sm:h-8" aria-expanded={alle} onClick={() => setAlle((x) => !x)}>
              {alle ? `Nur die ersten ${grenze} zeigen` : `Alle ${anzahl(sortiert.length)} zeigen`}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

// ─────────────── Balkenliste ───────────────

export interface BalkenZeile {
  key: string;
  name: string;
  /** zweite Zeile, z. B. die Adresse */
  unter?: string | null;
  sitzungen: number;
  anteil: number | null;
}

/** Wenige Werte im Vergleich: Name, Balken, Sitzungen, Anteil. Ein Farbton, die Zahl steht immer daneben. */
export function BalkenListe({ label, zeilen, leer, grenze = 8 }: { label: string; zeilen: BalkenZeile[]; leer: string; grenze?: number }) {
  const [alle, setAlle] = useState(false);
  if (!zeilen.length) return <BlockLeer>{leer}</BlockLeer>;
  const max = Math.max(...zeilen.map((z) => z.anteil ?? 0), 0.0001);
  const liste = alle ? zeilen : zeilen.slice(0, grenze);
  return (
    <div className="min-w-0">
      <ul aria-label={label} className="space-y-2.5">
        {liste.map((z) => (
          <li key={z.key} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-end gap-x-3 gap-y-1 text-sm">
            <div className="min-w-0">
              <p title={z.name} className="truncate text-slate-900">
                {z.name}
              </p>
              {z.unter && (
                <p title={z.unter} className="truncate text-xs text-slate-600">
                  {z.unter}
                </p>
              )}
            </div>
            <p className="text-right tabular-nums">
              <span className="font-semibold text-slate-900">{prozent(z.anteil) ?? ""}</span>
              <span className="ml-2 text-xs text-slate-600">{anzahl(z.sitzungen)}</span>
            </p>
            <span aria-hidden className="relative col-span-2 block h-2 overflow-hidden rounded-sm bg-slate-100">
              {z.anteil !== null && z.anteil > 0 && <span className="absolute inset-y-0 left-0 rounded-r-[3px]" style={{ width: `max(${(z.anteil / max) * 100}%, 2px)`, background: BALKEN }} />}
            </span>
          </li>
        ))}
      </ul>
      {zeilen.length > grenze && (
        <Button type="button" variant="ghost" size="sm" className="mt-2 h-11 sm:h-8" aria-expanded={alle} onClick={() => setAlle((x) => !x)}>
          {alle ? `Nur die ersten ${grenze} zeigen` : `Alle ${anzahl(zeilen.length)} zeigen`}
        </Button>
      )}
    </div>
  );
}

// ─────────────── Umschalter ───────────────

/** Auswahl aus wenigen Werten als Knopfreihe (radiogroup) */
export function Umschalter<T extends string>({ label, wert, onChange, optionen, className }: { label: string; wert: T; onChange: (v: T) => void; optionen: readonly (readonly [T, string])[]; className?: string }) {
  return (
    <div role="radiogroup" aria-label={label} className={cn("flex w-fit max-w-full flex-wrap rounded-lg bg-slate-100 p-1", className)}>
      {optionen.map(([v, l]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={wert === v}
          onClick={() => onChange(v)}
          className={cn("min-h-11 rounded-md px-3 text-[13px] font-medium text-slate-600 transition-colors hover:text-slate-900 motion-reduce:transition-none sm:min-h-7", wert === v && "bg-white text-slate-900 shadow-sm", FOKUS)}
        >
          {l}
        </button>
      ))}
    </div>
  );
}
