"use client";

/**
 * SEITEN-ANALYSE · „Was wird geklickt?“
 *
 * Geklickte Elemente je Seite mit Rolle, Anteil der Sitzungen und was danach geschah (Kaufknopf, Kauf). Rage-Klicks
 * zeigen Stellen, die wie ein Knopf aussehen und keiner sind. Dazu die Wege zum Kaufknopf.
 */

import type { ElementRolle, KlickElement } from "@/types/seiten-analyse";
import { MAX_ELEMENTE_JE_TAG_UND_SEITE } from "@/types/seiten-analyse";
import { anzahl, prozent } from "../../kampagnen-board/seiten-funnel/daten";
import { BalkenListe, Block, DatenTabelle, Marke, Name, Vermerk, anteilBalken, type Spalte } from "../teile";
import { SEITE_OEFFNEN, seiteUnter, type FragenKontext } from "./spalten";

const ROLLE_LABEL: Record<ElementRolle, string> = {
  kaufknopf: "Kaufknopf",
  link: "Link",
  knopf: "Knopf",
  faq: "FAQ",
  galerie: "Galerie",
  variante: "Variante",
  menue: "Menü",
  formular: "Formular",
  bild: "Bild",
  sonst: "Sonstiges",
};

function elementName(e: KlickElement): string {
  return e.text?.trim() || `<${e.tag}> ohne Text`;
}

function elementUnter(e: KlickElement): string {
  return [`<${e.tag}>`, e.abschnitt ? `in ${e.abschnitt}` : null, e.href ? `nach ${e.href}` : null].filter(Boolean).join(", ");
}

function danach(zahl: number | null, sitzungen: number): React.ReactNode {
  if (zahl === null) return null;
  return (
    <>
      <span className="block">{sitzungen > 0 ? prozent(zahl / sitzungen) : ""}</span>
      <span className="block text-xs font-normal text-slate-600">{anzahl(zahl)}</span>
    </>
  );
}

export function FrageKlicks({ d, onFilter, ebene = 2 }: FragenKontext) {
  const k = d.klicks;

  const nameSpalte: Spalte<KlickElement> = {
    id: "name",
    kopf: "Element",
    links: true,
    sortWert: (e) => elementName(e).toLocaleLowerCase("de"),
    zelle: (e) => <Name text={elementName(e)} unter={elementUnter(e)} />,
  };
  const rolleSpalte: Spalte<KlickElement> = { id: "rolle", kopf: "Rolle", links: true, sortWert: (e) => ROLLE_LABEL[e.rolle], zelle: (e) => <Marke>{ROLLE_LABEL[e.rolle]}</Marke> };
  const seiteSpalte: Spalte<KlickElement> = {
    id: "seite",
    kopf: "Seite",
    links: true,
    klasse: "max-w-[14rem]",
    sortWert: (e) => e.seiteInfo.name.toLocaleLowerCase("de"),
    zelle: (e) => <Name text={e.seiteInfo.name} unter={seiteUnter(e.seiteInfo)} onClick={() => onFilter({ seite: e.seite })} klickLabel={SEITE_OEFFNEN} />,
  };

  const spalten: Spalte<KlickElement>[] = [
    nameSpalte,
    rolleSpalte,
    seiteSpalte,
    { id: "anteil", kopf: "Anteil", titel: "Anteil an den Sitzungen, die die Seite gesehen haben", sortWert: (e) => e.anteil, zelle: (e) => anteilBalken(e.anteil) },
    { id: "sitzungen", kopf: "Sitzungen", titel: "Sitzungen mit mindestens einem Klick auf das Element", sortWert: (e) => e.sitzungen, zelle: (e) => anzahl(e.sitzungen) },
    { id: "klicks", kopf: "Klicks", sortWert: (e) => e.klicks, zelle: (e) => anzahl(e.klicks) },
    { id: "kaufknopf", kopf: "Danach Kaufknopf", titel: "Von den Sitzungen mit Klick: Anteil, der danach den Kaufknopf klickt", sortWert: (e) => (e.danachKaufknopf === null || !e.sitzungen ? null : e.danachKaufknopf / e.sitzungen), zelle: (e) => danach(e.danachKaufknopf, e.sitzungen) },
    { id: "kauf", kopf: "Danach Kauf", titel: "Von den Sitzungen mit Klick: Anteil, der danach kauft", sortWert: (e) => (e.danachKauf === null || !e.sitzungen ? null : e.danachKauf / e.sitzungen), zelle: (e) => danach(e.danachKauf, e.sitzungen) },
    { id: "rage", kopf: "Rage-Klicks", titel: "Schnelle Mehrfachklicks auf dieselbe Stelle", sortWert: (e) => e.rageKlicks, zelle: (e) => (e.rageKlicks > 0 ? anzahl(e.rageKlicks) : "keine") },
  ];

  const rageSpalten: Spalte<KlickElement>[] = [
    nameSpalte,
    rolleSpalte,
    seiteSpalte,
    { id: "rage", kopf: "Rage-Klicks", sortWert: (e) => e.rageKlicks, zelle: (e) => anzahl(e.rageKlicks) },
    { id: "sitzungen", kopf: "Sitzungen", sortWert: (e) => e.sitzungen, zelle: (e) => anzahl(e.sitzungen) },
    { id: "klicks", kopf: "Klicks", sortWert: (e) => e.klicks, zelle: (e) => anzahl(e.klicks) },
  ];

  return (
    <div className="space-y-10">
      <Block
        ebene={ebene}
        titel="Geklickte Elemente"
        beschreibung={
          k.mitKlick.anteil !== null
            ? `${anzahl(k.mitKlick.sitzungen)} Sitzungen klicken überhaupt etwas (${prozent(k.mitKlick.anteil)} des Ausschnitts). Meistgeklickt zuerst.`
            : "Meistgeklickt zuerst."
        }
        quelle={k.quelle}
      >
        <div className="space-y-3">
          {k.gekuerzt && <Vermerk>Gekürzt: Der Import behält je Tag und Seite die {MAX_ELEMENTE_JE_TAG_UND_SEITE} meistgeklickten Elemente. Seltene Klicks fehlen hier, die Heatmap in PostHog zeigt alle.</Vermerk>}
          <DatenTabelle
            label="Geklickte Elemente"
            spalten={spalten}
            zeilen={k.elemente}
            schluessel={(e) => e.key}
            start={{ id: "sitzungen", richtung: "ab" }}
            zurueckgenommen={(e) => e.anteil !== null && e.anteil > 0 && e.sitzungen / e.anteil < 30}
            minBreite={1120}
            grenze={10}
            was="Elemente"
            leer="Im Ausschnitt ist kein Klick erfasst. Autocapture ist in PostHog aus oder die Tage sind ohne Klicks importiert."
          />
        </div>
      </Block>

      <div className="grid gap-x-10 gap-y-10 @4xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Block ebene={ebene} titel="Rage-Klicks" beschreibung="Stellen, auf die mehrfach schnell geklickt wird: sie sehen nach Knopf aus oder reagieren nicht.">
          <DatenTabelle
            label="Elemente mit Rage-Klicks"
            spalten={rageSpalten}
            zeilen={k.rage}
            schluessel={(e) => e.key}
            minBreite={620}
            grenze={6}
            was="Elemente"
            leer="Keine Rage-Klicks im Ausschnitt."
          />
        </Block>

        <Block ebene={ebene} titel="Wege zum Kaufknopf" beschreibung="Über welchen Knopf die Sitzungen den Kauf beginnen.">
          <BalkenListe label="Wege zum Kaufknopf" zeilen={k.kaufknopfWege} leer="Kein Klick auf einen Kaufknopf im Ausschnitt." />
        </Block>
      </div>
    </div>
  );
}
