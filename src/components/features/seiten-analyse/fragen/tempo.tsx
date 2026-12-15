"use client";

/**
 * SEITEN-ANALYSE · „Ist die Seite schnell?“
 *
 * Web Vitals je Seite und Gerät als 75. Perzentil. Das Urteil gut, mittel, schlecht kommt aus den Schwellen im Vertrag
 * und steht immer als Wort mit Zeichen da, die Farbe hilft nur.
 */

import { CircleCheck, CircleMinus, CircleX, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { TEMPO_SCHWELLEN, type TempoUrteil, type TempoWert, type TempoZeile } from "@/types/seiten-analyse";
import { anzahl } from "../../kampagnen-board/seiten-funnel/daten";
import { millis, ohneEinheit } from "../daten";
import { Block, BlockLeer, DatenTabelle, Name, type Spalte } from "../teile";
import { SEITE_OEFFNEN, seiteUnter, type FragenKontext } from "./spalten";

const WERTE: { id: TempoWert; kurz: string; lang: string }[] = [
  { id: "lcp", kurz: "LCP", lang: "Largest Contentful Paint: wann das größte Element steht" },
  { id: "inp", kurz: "INP", lang: "Interaction to Next Paint: wie schnell die Seite auf eine Eingabe antwortet" },
  { id: "cls", kurz: "CLS", lang: "Cumulative Layout Shift: wie stark die Seite beim Laden springt" },
  { id: "fcp", kurz: "FCP", lang: "First Contentful Paint: wann das erste Element steht" },
];

const URTEIL: Record<TempoUrteil, { label: string; icon: LucideIcon; farbe: string }> = {
  gut: { label: "gut", icon: CircleCheck, farbe: "text-emerald-800" },
  mittel: { label: "mittel", icon: CircleMinus, farbe: "text-amber-800" },
  schlecht: { label: "schlecht", icon: CircleX, farbe: "text-red-800" },
};

const RANG: Record<TempoUrteil, number> = { gut: 0, mittel: 1, schlecht: 2 };

function wertText(id: TempoWert, x: number | null): string | null {
  return id === "cls" ? ohneEinheit(x) : millis(x);
}

export function UrteilMarke({ urteil, className }: { urteil: TempoUrteil; className?: string }) {
  const u = URTEIL[urteil];
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold", u.farbe, className)}>
      <u.icon className="size-3.5 shrink-0" aria-hidden />
      {u.label}
    </span>
  );
}

export function FrageTempo({ d, onFilter }: FragenKontext) {
  const t = d.tempo;

  const spalten: Spalte<TempoZeile>[] = [
    { id: "name", kopf: "Seite, Gerät", links: true, sortWert: (z) => `${z.name} ${z.geraet}`.toLocaleLowerCase("de"), zelle: (z) => <Name text={z.seiteInfo.name} unter={`${z.geraet === "Mobile" ? "Handy" : z.geraet}, ${seiteUnter(z.seiteInfo)}`} stark onClick={() => onFilter({ seite: z.seite })} klickLabel={SEITE_OEFFNEN} /> },
    { id: "messungen", kopf: "Messungen", titel: "Seitenaufrufe mit Messwert", sortWert: (z) => z.messungen, zelle: (z) => anzahl(z.messungen) },
    ...WERTE.map(
      (w): Spalte<TempoZeile> => ({
        id: w.id,
        kopf: w.kurz,
        titel: `${w.lang}. 75. Perzentil.`,
        sortWert: (z) => z.werte[w.id].p75,
        zelle: (z) => {
          const x = z.werte[w.id];
          if (x.p75 === null) return null;
          return (
            <span title={`${anzahl(x.messungen)} Messungen`}>
              <span className="block">{wertText(w.id, x.p75)}</span>
              {x.urteil && <UrteilMarke urteil={x.urteil} />}
            </span>
          );
        },
      })
    ),
    {
      id: "urteil",
      kopf: "Schwächster Wert",
      titel: "Das schlechteste Urteil der vier Werte",
      links: true,
      sortWert: (z) => {
        const u = WERTE.map((w) => z.werte[w.id].urteil).filter((x): x is TempoUrteil => !!x);
        return u.length ? Math.max(...u.map((x) => RANG[x])) : null;
      },
      zelle: (z) => {
        const u = WERTE.map((w) => ({ w, urteil: z.werte[w.id].urteil })).filter((x): x is { w: (typeof WERTE)[number]; urteil: TempoUrteil } => !!x.urteil);
        if (!u.length) return null;
        const schwach = u.reduce((a, b) => (RANG[b.urteil] > RANG[a.urteil] ? b : a));
        return (
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <UrteilMarke urteil={schwach.urteil} />
            {schwach.urteil !== "gut" && <span className="text-xs font-normal text-slate-600">{schwach.w.kurz}</span>}
          </span>
        );
      },
    },
  ];

  return (
    <Block titel="Web Vitals je Seite und Gerät" beschreibung="75. Perzentil: drei von vier Aufrufen sind mindestens so schnell. Langsamste zuerst." quelle={t.quelle}>
      {!t.gemessen ? (
        <BlockLeer>Das PostHog-Projekt sendet keine Web Vitals. Sobald die Erfassung in den Projekteinstellungen von PostHog an ist und ein Tag neu importiert wurde, stehen hier LCP, INP, CLS und FCP.</BlockLeer>
      ) : (
        <div className="space-y-3">
          <DatenTabelle
            label="Web Vitals je Seite und Gerät"
            spalten={spalten}
            zeilen={t.zeilen}
            schluessel={(z) => `${z.seite}|${z.geraet}`}
            start={{ id: "lcp", richtung: "ab" }}
            zurueckgenommen={(z) => !z.belastbar}
            minBreite={900}
            was="Zeilen"
            leer="Im Ausschnitt kam kein Messwert an, obwohl das Projekt Web Vitals sendet. Meist sind es zu wenige Aufrufe."
          />
          <dl className="grid gap-x-6 gap-y-1 text-xs text-slate-600 @2xl:grid-cols-2">
            {WERTE.map((w) => {
              const s = TEMPO_SCHWELLEN[w.id];
              return (
                <div key={w.id} className="flex gap-1.5">
                  <dt className="font-semibold text-slate-800">{w.kurz}</dt>
                  <dd className="tabular-nums">
                    gut bis {wertText(w.id, s.gut)}, schlecht über {wertText(w.id, s.schlecht)}
                  </dd>
                </div>
              );
            })}
          </dl>
        </div>
      )}
    </Block>
  );
}
