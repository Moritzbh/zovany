"use client";

/**
 * SEITEN-ANALYSE · Versionen einer Seite: eine ruhige Zeile im Steckbrief.
 *
 * Absicht: Du hast die Seite geändert und willst wissen, ob Zovany das gesehen hat und wie die Zahlen seitdem stehen.
 * Die Zeile nennt die letzte Änderung mit Zeitpunkt und was sich geändert hat. Der Umschalter begrenzt die Zahlen des
 * Steckbriefs auf die Tage nach der Änderung (der Tag der Änderung zählt zur neuen Fassung erst ab dem Folgetag). Der
 * Verlauf je Tag zeigt die Sitzungen und trägt am Tag einer Änderung eine Marke.
 */

import { cn } from "@/lib/utils";
import type { SeitenAnalyseAnsicht, SeitenVersion, TagesPunkt } from "@/types/seiten-analyse";
import { anzahl } from "../kampagnen-board/seiten-funnel/daten";
import { ABBRUCH, BALKEN } from "../kampagnen-board/seiten-funnel/teile";
import { SEIT_WAHL, tagKurz, type Seit } from "./daten";
import { FOKUS, Umschalter } from "./teile";

const zeitpunkt = (iso: string): string => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" })}, ${d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}`;
};

const aufzaehlung = (teile: string[], max: number): string => {
  const gezeigt = teile.slice(0, max);
  const rest = teile.length - gezeigt.length;
  return `${gezeigt.join(", ")}${rest > 0 ? ` und ${rest} weitere ${rest === 1 ? "Änderung" : "Änderungen"}` : ""}`;
};

export function VersionsZeile({ versionen, verlauf, seit, onSeit, seitAenderung, className }: { versionen: SeitenVersion[]; verlauf: TagesPunkt[]; seit: Seit; onSeit?: (s: Seit) => void; seitAenderung: NonNullable<SeitenAnalyseAnsicht["zeitraum"]["seitAenderung"]> | null; className?: string }) {
  if (!versionen.length) return null;
  const letzte = versionen.find((v) => !v.erste) ?? null;
  const erste = versionen[versionen.length - 1];
  const max = Math.max(1, ...verlauf.map((t) => t.sitzungen));
  const mitMarke = verlauf.some((t) => t.aenderungen?.length);

  return (
    <div className={cn("min-w-0 border-y border-slate-200 py-3", className)}>
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 max-w-[80ch]">
          <p className="text-[13px] leading-relaxed text-slate-700">
            {letzte ? (
              <>
                <span className="font-semibold text-slate-900">Seite zuletzt geändert am {zeitpunkt(letzte.zeit)}:</span> {aufzaehlung(letzte.aenderungen, 3)}.
              </>
            ) : (
              <>
                <span className="font-semibold text-slate-900">Seit {zeitpunkt(erste.zeit)} unverändert.</span> Zovany liest die Seite bei jedem Öffnen und bei jedem Import. Eine Änderung steht dann hier.
              </>
            )}
          </p>
          {seit === "aenderung" && seitAenderung && (
            <p className="mt-1 text-[13px] text-slate-600">{seitAenderung.aktiv ? `Die Zahlen zählen ab dem ${tagKurz(tagNach(seitAenderung.tagDerAenderung))}, dem ersten vollen Tag der neuen Fassung.` : seitAenderung.grund}</p>
          )}
          {versionen.length > 1 && (
            <details className="mt-1 text-[13px] text-slate-600">
              <summary className={cn("inline-flex min-h-11 cursor-pointer items-center rounded px-1 font-medium text-slate-700 underline decoration-slate-300 underline-offset-4 hover:decoration-slate-900 sm:min-h-7", FOKUS)}>Alle {versionen.length} Fassungen</summary>
              <ol className="mt-1 space-y-1.5 border-l border-slate-200 pl-3">
                {versionen.map((v) => (
                  <li key={v.zeit}>
                    <span className="tabular-nums text-slate-900">{zeitpunkt(v.zeit)}</span>
                    {v.erste ? ": erste gelesene Fassung" : `: ${v.aenderungen.join(", ")}`}
                  </li>
                ))}
              </ol>
            </details>
          )}
        </div>

        {letzte && onSeit && (
          <div className="min-w-0 space-y-1">
            <span className="block text-[12px] font-medium text-slate-600">Zahlen des Steckbriefs</span>
            <Umschalter label="Zahlen des Steckbriefs" wert={seit} onChange={onSeit} optionen={SEIT_WAHL} />
          </div>
        )}
      </div>

      {verlauf.length > 1 && mitMarke && (
        <figure className="mt-3 min-w-0">
          <figcaption className="text-[12px] text-slate-500">Sitzungen je Tag. Der Strich über einem Tag heißt: an diesem Tag wurde die Seite geändert.</figcaption>
          <ol className="mt-2 flex items-end gap-0.5 overflow-hidden" style={{ height: 64 }}>
            {verlauf.map((t) => {
              const geaendert = !!t.aenderungen?.length;
              return (
                <li key={t.tag} title={`${tagKurz(t.tag)}: ${t.importiert ? `${anzahl(t.sitzungen)} Sitzungen` : "nicht importiert"}${geaendert ? `. Geändert: ${t.aenderungen?.join(", ")}` : ""}`} className="relative flex h-full min-w-0 max-w-6 flex-1 flex-col justify-end">
                  {geaendert && <span aria-hidden className="absolute inset-x-0 top-0 block h-1 rounded-full" style={{ background: ABBRUCH }} />}
                  <span aria-hidden className="block w-full rounded-t-[3px]" style={{ height: t.importiert ? `max(${(t.sitzungen / max) * 46}px, 2px)` : 2, background: t.importiert ? BALKEN : "var(--color-slate-300)" }} />
                  <span className="sr-only">{`${tagKurz(t.tag)}: ${t.importiert ? `${anzahl(t.sitzungen)} Sitzungen` : "nicht importiert"}${geaendert ? ", Seite geändert" : ""}`}</span>
                </li>
              );
            })}
          </ol>
          <p className="mt-1 flex justify-between text-[11px] tabular-nums text-slate-500" style={{ maxWidth: `${verlauf.length * 1.625}rem` }}>
            <span>{tagKurz(verlauf[0].tag)}</span>
            <span>{tagKurz(verlauf[verlauf.length - 1].tag)}</span>
          </p>
        </figure>
      )}
    </div>
  );
}

function tagNach(tag: string | null): string {
  if (!tag) return "";
  const d = new Date(`${tag}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}
