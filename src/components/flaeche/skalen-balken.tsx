import { cn } from "@/lib/utils";

/**
 * Galerie-Fläche: ein Wert als Länge auf einer Skala, die für alle Karten derselben Liste gilt, mit einer feinen
 * Marke (etwa ROAS 1 oder 30 Tage Laufzeit). So vergleicht das Auge Längen statt Zahlen; die Zahl steht rechts daneben.
 */
export function SkalenBalken({
  wert,
  max,
  marke,
  ton = "neutral",
  text,
  label,
}: {
  wert: number | null;
  /** Ende der gemeinsamen Skala */
  max: number;
  /** Position der Marke auf derselben Skala */
  marke?: number;
  ton?: "gut" | "schlecht" | "neutral" | "leise";
  /** Zahl rechts, schon formatiert */
  text: string;
  /** Vorlesetext, z. B. „ROAS 2,4, Linie bei 1“ */
  label: string;
}) {
  const breite = wert !== null && max > 0 ? Math.max(0.8, Math.min(100, (wert / max) * 100)) : 0;
  const markeLinks = marke !== undefined && max > 0 ? Math.min(100, (marke / max) * 100) : null;
  const farbe = { gut: "bg-emerald-600", schlecht: "bg-red-600", neutral: "bg-slate-700", leise: "bg-slate-400" }[ton];
  const textFarbe = { gut: "text-emerald-700", schlecht: "text-red-600", neutral: "text-slate-900", leise: "text-slate-500" }[ton];
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2" role="img" aria-label={label}>
      <span className="relative h-2 rounded-full bg-slate-200">
        {markeLinks !== null && <span aria-hidden className="absolute -top-[3px] -bottom-[3px] w-px bg-slate-400" style={{ left: `${markeLinks}%` }} />}
        <span aria-hidden className={cn("absolute left-0 top-0 h-2 rounded-full", farbe)} style={{ width: `${breite}%` }} />
      </span>
      <b className={cn("zahl min-w-10 text-right text-[13px] font-semibold", textFarbe)}>{text}</b>
    </div>
  );
}
