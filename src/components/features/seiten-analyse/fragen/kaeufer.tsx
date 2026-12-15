"use client";

/**
 * SEITEN-ANALYSE · „Wer kauft?“
 *
 * Segmente des Ausschnitts: Gerät, Browser (In-App), Betriebssystem, Bildschirmbreite, Land, Uhrzeit, neu oder wieder,
 * Kanal. Oben stehen die Segmente, deren Kaufknopf-Quote sich vom Rest abhebt, darunter je Art die ganze Tabelle.
 */

import { useState } from "react";
import { cn } from "@/lib/utils";
import { BELASTBAR_AB_SITZUNGEN, SEGMENT_LABEL, type SegmentArt, type SegmentBlock, type SegmentZeile } from "@/types/seiten-analyse";
import { anzahl, pWert, prozent } from "../../kampagnen-board/seiten-funnel/daten";
import { SCHRITT_KURZ } from "../../kampagnen-board/seiten-funnel/teile";
import { AussenLink, Block, BlockLeer, DatenTabelle, FOKUS, Marke, Name, Umschalter, anteilBalken, type Spalte } from "../teile";
import { ohneKaufknopfErsatz, schrittSpalten, sitzungenSpalte, verhaltenSpalten, type FragenKontext } from "./spalten";

const REIHENFOLGE: SegmentArt[] = ["geraet", "browser", "os", "breite", "land", "stunde", "besucher", "kanal"];
const AUFFAELLIG_AB = 0.05;

const LEER_SATZ: Record<SegmentArt, string> = {
  geraet: "Für den Ausschnitt ist kein Gerät gemeldet.",
  browser: "Für den Ausschnitt ist kein Browser gemeldet.",
  os: "Für den Ausschnitt ist kein Betriebssystem gemeldet.",
  breite: "Die Bildschirmbreite ist für diese Tage nicht importiert. Ein neuer Import der Tage holt sie nach.",
  land: "Für den Ausschnitt ist kein Land gemeldet (GeoIP in PostHog aus oder blockiert).",
  stunde: "Für den Ausschnitt liegen keine Uhrzeiten vor.",
  besucher: "Ob neu oder wiederkehrend, ist für den Ausschnitt nicht gemeldet.",
  kanal: "Für den Ausschnitt ist kein Kanal gemeldet.",
};

export function FrageKaeufer({ d }: FragenKontext) {
  const bloecke = REIHENFOLGE.map((a) => d.segmente.find((b) => b.art === a)).filter((b): b is SegmentBlock => !!b);
  const [art, setArt] = useState<SegmentArt>(bloecke.find((b) => b.zeilen.length)?.art ?? "geraet");
  const block = bloecke.find((b) => b.art === art) ?? bloecke[0];

  const auffaellig = bloecke
    .flatMap((b) => b.zeilen.filter((z) => z.gegenRest && z.gegenRest.p < AUFFAELLIG_AB).map((z) => ({ art: b.art, z, g: z.gegenRest as NonNullable<SegmentZeile["gegenRest"]> })))
    .sort((a, b) => a.g.p - b.g.p);

  if (!block) return <BlockLeer>Für den Ausschnitt sind keine Segmente importiert. Ein neuer Import der Tage holt sie nach.</BlockLeer>;

  const spalten: Spalte<SegmentZeile>[] = [
    { id: "name", kopf: SEGMENT_LABEL[block.art], links: true, sortWert: (z) => (block.art === "stunde" ? z.key : z.name.toLocaleLowerCase("de")), zelle: (z) => <Name text={z.name} unter={z.name !== z.key && block.art !== "stunde" ? z.key : null} /> },
    { id: "anteil", kopf: "Anteil", titel: "Anteil an den Sitzungen des Ausschnitts", sortWert: (z) => z.anteil, zelle: (z) => anteilBalken(z.anteil) },
    sitzungenSpalte(),
    ...schrittSpalten<SegmentZeile>(),
    {
      id: "rest",
      kopf: "Gegen Rest",
      titel: "Quote des Segments gegen alle übrigen Sitzungen (Zwei-Anteile-Test). Leer unter der Mindestmenge.",
      sortWert: (z) => z.gegenRest?.p ?? null,
      zelle: (z) =>
        z.gegenRest ? (
          <>
            <span className="block whitespace-nowrap">
              {prozent(z.gegenRest.quote)} gegen {prozent(z.gegenRest.rest)}
            </span>
            <span className="block whitespace-nowrap text-xs font-normal text-slate-600">
              {SCHRITT_KURZ[z.gegenRest.schritt]}, {pWert(z.gegenRest.p)}
              {z.gegenRest.p < AUFFAELLIG_AB ? ", auffällig" : ""}
            </span>
          </>
        ) : null,
    },
    ...verhaltenSpalten<SegmentZeile>(),
    {
      id: "aufnahmen",
      kopf: "PostHog",
      links: true,
      klasse: "py-0 sm:py-1",
      zelle: (z) =>
        z.aufnahmen ? (
          <AussenLink href={z.aufnahmen} label={`Aufnahmen ${z.name} in PostHog öffnen`}>
            Aufnahmen
          </AussenLink>
        ) : (
          <span className="sr-only">kein Link</span>
        ),
    },
  ];

  return (
    <div className="space-y-10">
      <Block titel="Segmente, die sich vom Rest abheben" beschreibung="Quote gegen alle übrigen Sitzungen des Ausschnitts, p unter 0,05.">
        {auffaellig.length === 0 ? (
          <BlockLeer>Kein Segment hebt sich belastbar vom Rest ab. Bei {anzahl(d.lage.kennzahlen.sitzungen)} Sitzungen sind die meisten Segmente zu klein für einen Vergleich.</BlockLeer>
        ) : (
          <ul className="divide-y rounded-xl border bg-white">
            {auffaellig.map(({ art: a, z, g }) => (
              <li key={`${a}:${z.key}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 text-sm">
                <Marke>{SEGMENT_LABEL[a]}</Marke>
                <p className="min-w-0 flex-1 text-slate-900">
                  <span className="font-semibold">{z.name}:</span> {SCHRITT_KURZ[g.schritt]} {prozent(g.quote)} gegen {prozent(g.rest)} im Rest.
                  <span className="ml-1.5 text-xs tabular-nums text-slate-600">
                    {anzahl(z.sitzungen)} Sitzungen, {pWert(g.p)}
                  </span>
                </p>
                <button type="button" onClick={() => setArt(a)} className={cn("inline-flex min-h-11 items-center rounded px-1 text-sm font-medium text-slate-900 underline decoration-slate-300 underline-offset-4 hover:decoration-slate-900 sm:min-h-7", FOKUS)}>
                  Tabelle {SEGMENT_LABEL[a]} zeigen
                </button>
              </li>
            ))}
          </ul>
        )}
      </Block>

      <Block
        titel={`Sitzungen nach ${SEGMENT_LABEL[block.art]}`}
        beschreibung="Quote je Besuch einer Seite mit Kaufknopf, darunter die Sitzungen."
        aktionen={<Umschalter label="Segment wählen" wert={block.art} onChange={setArt} optionen={bloecke.map((b) => [b.art, SEGMENT_LABEL[b.art]] as const)} />}
        quelle={block.quelle}
      >
        <DatenTabelle
          key={block.art}
          label={`Sitzungen nach ${SEGMENT_LABEL[block.art]}`}
          spalten={spalten}
          zeilen={block.zeilen}
          schluessel={(z) => z.key}
          zurueckgenommen={(z) => !z.belastbar || z.sitzungen < BELASTBAR_AB_SITZUNGEN}
          ersatz={ohneKaufknopfErsatz}
          start={block.art === "stunde" ? { id: "name", richtung: "auf" } : undefined}
          minBreite={1340}
          grenze={block.art === "stunde" ? undefined : 12}
          was="Segmente"
          leer={LEER_SATZ[block.art]}
        />
      </Block>
    </div>
  );
}
