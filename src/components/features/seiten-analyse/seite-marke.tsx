"use client";

/**
 * SEITEN-ANALYSE · wer eine Seite ist, immer gleich gezeigt: Vorschaubild, Name, Seitenart als Wort, Adresse.
 *
 * Steht überall, wo von einer Seite die Rede ist (Liste, Befund, Steckbrief), damit nie nur „vorsorge“ dasteht. Der
 * Name öffnet den Steckbrief, „Seite öffnen“ die Seite selbst in einem neuen Tab. Ohne Screenshot steht eine ruhige
 * Fläche mit der Seitenart als Wort.
 */

import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { cn } from "@/lib/utils";
import { adresseText } from "@/lib/seiten-identitaet";
import type { SeitenArt, SeitenIdentitaet } from "@/types/seiten-analyse";
import { FOKUS } from "./teile";

/** Seitenart als kurzes Wort für den Platzhalter (steht senkrecht in der schmalen Fläche) */
const ART_WORT: Record<SeitenArt, string> = {
  produktseite: "Produkt",
  landingpage: "Landing",
  presale: "Pre-Sale",
  advertorial: "Advertorial",
  listicle: "Listicle",
  startseite: "Start",
  kollektion: "Kollektion",
  blog: "Blog",
  warenkorb: "Warenkorb",
  sonstige: "Seite",
};

const GROESSE = {
  klein: { box: "h-[76px] w-[36px]" },
  mittel: { box: "h-[88px] w-[50px]" },
  gross: { box: "h-[132px] w-[76px]" },
} as const;

/** Oberer Ausschnitt des Handy-Screenshots; ohne Bild eine ruhige Fläche mit der Seitenart als Wort, nie ein erfundenes Bild */
export function SeitenBild({ seite, groesse = "mittel", className }: { seite: SeitenIdentitaet; groesse?: keyof typeof GROESSE; className?: string }) {
  const [kaputt, setKaputt] = useState(false);
  const g = GROESSE[groesse];
  return (
    <span aria-hidden className={cn("relative block shrink-0 overflow-hidden rounded-[5px] border border-slate-200 bg-slate-100", g.box, className)}>
      {seite.bild && !kaputt ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={seite.bild} alt="" loading="lazy" draggable={false} onError={() => setKaputt(true)} className="absolute inset-x-0 top-0 block w-full" />
      ) : (
        <span className="absolute inset-0 grid place-items-center overflow-hidden text-[12px] font-medium leading-none text-slate-500 [writing-mode:vertical-rl]">{ART_WORT[seite.art]}</span>
      )}
    </span>
  );
}

/** Adresse lesbar: Host leise, Pfad deutlich, Ansicht als eigener Teil */
export function Adresse({ seite, className }: { seite: Pick<SeitenIdentitaet, "host" | "pfad" | "view">; className?: string }) {
  return (
    <span title={adresseText(seite)} className={cn("block min-w-0 truncate text-[12px] text-slate-500", className)}>
      {seite.host}
      <span className="text-slate-700">{seite.pfad === "/" ? "/" : seite.pfad}</span>
      {seite.view && <span className="text-slate-700">?view={seite.view}</span>}
    </span>
  );
}

export function SeiteOeffnen({ seite, className, kurz = false }: { seite: SeitenIdentitaet; className?: string; kurz?: boolean }) {
  if (!seite.url) return null;
  return (
    <a
      href={seite.url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${seite.name} in einem neuen Tab öffnen`}
      className={cn("inline-flex min-h-11 shrink-0 items-center gap-1 rounded px-1 text-[12px] font-medium text-slate-600 underline-offset-2 hover:text-slate-900 hover:underline sm:min-h-6", FOKUS, className)}
    >
      {kurz ? "öffnen" : "Seite öffnen"} <ExternalLink className="size-3 shrink-0" aria-hidden />
    </a>
  );
}

/**
 * Eine Seite in einer Zeile: Bild, Name, Seitenart, Adresse. Mit `onOeffnen` ist der Name der Weg in den Steckbrief.
 * `ohneBild` für enge Stellen, an denen das Bild schon daneben steht.
 */
export function SeitenMarke({
  seite,
  onOeffnen,
  groesse = "mittel",
  ohneBild = false,
  mitLink = true,
  zusatz,
  className,
}: {
  seite: SeitenIdentitaet;
  onOeffnen?: (key: string) => void;
  groesse?: keyof typeof GROESSE;
  ohneBild?: boolean;
  /** „Seite öffnen“ zeigen */
  mitLink?: boolean;
  /** kleine Zeile unter der Adresse */
  zusatz?: React.ReactNode;
  className?: string;
}) {
  const name = (
    <span className="min-w-0 [overflow-wrap:anywhere]">
      {seite.name}
    </span>
  );
  return (
    <div className={cn("flex min-w-0 items-start gap-3", className)}>
      {!ohneBild && <SeitenBild seite={seite} groesse={groesse} />}
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
          {onOeffnen ? (
            <button
              type="button"
              onClick={() => onOeffnen(seite.key)}
              aria-label={`Steckbrief von ${seite.name} öffnen`}
              className={cn("-my-2 min-w-0 rounded py-2 text-left text-[14px] font-semibold leading-snug text-slate-900 underline decoration-slate-300 underline-offset-4 hover:decoration-slate-900 sm:my-0 sm:py-0", FOKUS)}
            >
              {name}
            </button>
          ) : (
            <span className="min-w-0 text-[14px] font-semibold leading-snug text-slate-900">{name}</span>
          )}
          <span className="shrink-0 text-[12px] text-slate-500">{seite.artLabel}</span>
        </div>
        <div className="flex min-w-0 items-center gap-x-2">
          <Adresse seite={seite} />
          {mitLink && <SeiteOeffnen seite={seite} kurz className="-my-3 sm:my-0" />}
        </div>
        {zusatz}
      </div>
    </div>
  );
}
