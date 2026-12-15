/**
 * Scores der Creatives: Zahl von 1 bis 100 mit schmalem Balken darunter. Neutral, damit die Tabelle nicht bunt wird
 * (APP-STRUKTUR-DOKTRIN B3); Farbe nur an den Rändern: ab 80 grün, unter 20 rot. Die Zahl trägt die Aussage, die
 * Wertung steht zusätzlich als Text für Screenreader, nie nur als Farbe.
 */

import { cn } from "@/lib/utils";
import { LEER } from "@/components/features/werkzeuge/format";
import type { CreativeScores } from "@/types/creatives";

export const SCORE_NAMEN: Record<keyof CreativeScores, { kurz: string; name: string; erklaerung: string }> = {
  hook: { kurz: "Hook", name: "Hook Score", erklaerung: "Retention nach 1 s und Hook Rate, nur Video" },
  watch: { kurz: "Watch", name: "Watch Score", erklaerung: "Hold Rate, 100 % gesehen und Watch Time, nur Video" },
  click: { kurz: "Klick", name: "Klick Score", erklaerung: "Link-CTR, bei Video zusätzlich Klick je 3-Sekunden-View" },
  convert: { kurz: "Kauf", name: "Kauf Score", erklaerung: "Kauf je Klick und CPA (niedriger ist besser)" },
  profit: { kurz: "Profit", name: "Profit Score", erklaerung: "DB2 nach Werbekosten je Euro Ausgaben, aus den Tagesreports; bei negativem DB2 höchstens 49" },
};

export function scoreBand(w: number): { text: string; balken: string; wort: string } {
  if (w >= 80) return { text: "text-emerald-700", balken: "bg-emerald-600", wort: "stark" };
  if (w >= 60) return { text: "text-slate-900", balken: "bg-slate-500", wort: "gut" };
  if (w >= 40) return { text: "text-slate-700", balken: "bg-slate-400", wort: "Mitte" };
  if (w >= 20) return { text: "text-slate-500", balken: "bg-slate-300", wort: "schwach" };
  return { text: "text-red-600", balken: "bg-red-500", wort: "sehr schwach" };
}

export function ScoreZelle({ wert }: { wert: number | null }) {
  if (wert === null)
    return (
      <span className="text-slate-300">
        <span aria-hidden>{LEER}</span>
        <span className="sr-only">kein Score</span>
      </span>
    );
  const b = scoreBand(wert);
  return (
    <span className="inline-flex w-9 flex-col items-end gap-1">
      <span className={cn("font-medium tabular-nums", b.text)}>
        {wert}
        <span className="sr-only"> von 100, {b.wort}</span>
      </span>
      <span aria-hidden className="block h-[3px] w-full overflow-hidden rounded-full bg-slate-100">
        <span className={cn("block h-full rounded-full", b.balken)} style={{ width: `${wert}%` }} />
      </span>
    </span>
  );
}
