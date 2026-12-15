"use client";

/**
 * SEITEN-FUNNEL · kompakte Schrittleiste für den Bereich Funnel auf dem Board: je Zielseite unter dem Anzeigen-Stapel,
 * letzte 7 Tage, Quote je Besuch einer Seite mit Kaufknopf von Besuch bis Kauf, dazu Heatmap und Aufnahmen in PostHog.
 * Die Daten lädt das Board einmal (geteilt mit der Detailansicht), nicht je Zielseite.
 */

import { ArrowDownRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { FUNNEL_SCHRITTE, FUNNEL_SCHRITT_LABEL, ohneKaufknopf, schrittWert, type SeitenKennzahlen } from "@/types/seiten-funnel";
import { useBoard } from "../kontext";
import { anzahl, groessterAbbruch, prozent, quoteDavor, quoteVon, siebenTage, useSeitenFunnel } from "./daten";
import { ABBRUCH, BALKEN, OHNE_KAUFKNOPF_TEXT, PosthogLinks, SCHRITT_KURZ } from "./teile";


/** Die letzten 7 Tage bis zum Stand des Boards, geteilt über alle Stellen des Boards */
export function useSeitenFunnelSiebenTage() {
  const { ansicht } = useBoard();
  const t = siebenTage(ansicht.zeitraum.bis);
  return { ...useSeitenFunnel(ansicht.client.id, t?.von ?? null, t?.bis ?? null), zeitraum: t };
}

export function SeitenLeisteBrett({ schluessel, label }: { schluessel: string; label: string }) {
  const f = useSeitenFunnelSiebenTage();
  const d = f.daten;
  const leise = "text-sm leading-5 text-(--wb-tinte)/65";

  if (!d) return <p className={leise}>{f.fehler ? "Seiten-Funnel nicht geladen" : "Lade Seiten-Funnel …"}</p>;
  if (!d.verbindung.verbunden) return <p className={leise}>PostHog nicht verbunden. Verbinden in der Liste unter Seiten-Funnel.</p>;
  const z = d.zielseiten.find((x) => x.key === schluessel);
  if (!z || z.sitzungen === 0) return <p className={leise}>Keine Sitzungen in den letzten 7 Tagen.</p>;

  return (
    <div className="w-full space-y-2.5 text-(--wb-tinte)">
      <p className="flex items-baseline justify-between gap-2">
        <span className="text-[15px] font-semibold tabular-nums">{anzahl(z.sitzungen)} Sitzungen</span>
        <span className="text-xs text-(--wb-tinte)/65">7 Tage</span>
      </p>
      <SchrittLeiste k={z} />
      {!z.genug && <p className="text-xs font-medium text-(--wb-tinte)/80">Unter {anzahl(d.schwelleSitzungenJeTag)} am Tag, nicht belastbar</p>}
      <PosthogLinks links={z.links} was={label} brett />
    </div>
  );
}

/**
 * Schritte untereinander: Name, schmaler Balken, Quote je Besuch einer Seite mit Kaufknopf; der größte Abbruch mit
 * Pfeil und oranger Fläche. Ohne Kaufknopf auf der Seite steht der Vermerk statt der Quoten.
 */
export function SchrittLeiste({ k, className }: { k: SeitenKennzahlen; className?: string }) {
  const abbruch = groessterAbbruch(k);
  if (ohneKaufknopf(k)) return <p className={cn("text-xs text-[#1a1a1a]/65", className)}>{OHNE_KAUFKNOPF_TEXT.charAt(0).toUpperCase() + OHNE_KAUFKNOPF_TEXT.slice(1)}, deshalb keine Quoten.</p>;
  const davor = quoteDavor(k);
  return (
    <ol aria-label="Quote je Besuch einer Seite mit Kaufknopf, Besuch bis Kauf" className={cn("space-y-1", className)}>
      {FUNNEL_SCHRITTE.map((s) => {
        const wert = schrittWert(k, s);
        const q = quoteVon(k, s);
        const breite = q !== null ? Math.max(0, Math.min(1, q)) : 0;
        const vorBreite = davor[s] ?? 0;
        const betont = abbruch?.nach === s;
        return (
          <li key={s} title={wert === null ? `${FUNNEL_SCHRITT_LABEL[s]}: nicht gemessen` : `${FUNNEL_SCHRITT_LABEL[s]}: ${anzahl(wert)} Sitzungen, ${prozent(q) ?? "ohne Quote"} je Besuch einer Seite mit Kaufknopf`} className="grid grid-cols-[6.25rem_minmax(0,1fr)_4rem] items-center gap-x-2 text-[13px] leading-5">
            <span className={cn("truncate", betont && "font-semibold")}>{SCHRITT_KURZ[s]}</span>
            {wert === null ? (
              <span className="col-span-2 text-xs text-(--wb-tinte)/60">nicht gemessen</span>
            ) : (
              <>
                <span aria-hidden className="relative block h-2.5 overflow-hidden bg-(--wb-karte)" style={{ boxShadow: "inset 0 0 0 1px color-mix(in srgb, var(--wb-rand) 25%, transparent)" }}>
                  {betont && vorBreite > breite && <span className="absolute inset-y-0" style={{ left: `${breite * 100}%`, width: `${(vorBreite - breite) * 100}%`, background: ABBRUCH }} />}
                  {breite > 0 && <span className="absolute inset-y-0 left-0" style={{ width: `max(${breite * 100}%, 2px)`, background: BALKEN }} />}
                </span>
                <span className="inline-flex items-center justify-end gap-0.5 text-right font-semibold tabular-nums">
                  {betont && <ArrowDownRight className="size-3.5 shrink-0 text-orange-700" aria-label="größter Abbruch" />}
                  {prozent(q)}
                </span>
              </>
            )}
          </li>
        );
      })}
    </ol>
  );
}
