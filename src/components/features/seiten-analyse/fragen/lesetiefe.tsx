"use client";

/**
 * SEITEN-ANALYSE · „Wie weit wird gelesen?“
 *
 * Je Seite der Anteil der Sitzungen, der eine Tiefe erreicht (10 bis 100 Prozent). Die Fläche hinter der Zahl wird mit
 * dem Anteil dunkler (ein Farbton), die Zahl steht immer da. Dazu die Zeit bis Kaufblock und Kaufknopf und wohin
 * die Sitzungen nach dem Einstieg gehen.
 */

import { BELASTBAR_AB_SITZUNGEN, type LesetiefeSeite, type ZeitBis } from "@/types/seiten-analyse";
import { anzahl, prozent, scrollTiefe, sekunden } from "../../kampagnen-board/seiten-funnel/daten";
import { FUNNEL_SCHRITT_LABEL } from "@/types/seiten-funnel";
import { AussenLink, BalkenListe, Block, DatenTabelle, Name, type Spalte } from "../teile";
import { SEITE_OEFFNEN, seiteUnter, type FragenKontext } from "./spalten";

const TIEFEN = [10, 25, 50, 75, 90, 100] as const;

function erreicht(s: LesetiefeSeite, tiefe: number): number | null {
  return s.erreicht.find((e) => e.tiefe === tiefe)?.anteil ?? null;
}

export function FrageLesetiefe({ d, onFilter }: FragenKontext) {
  const l = d.lesetiefe;
  const w = d.wege;

  const spalten: Spalte<LesetiefeSeite>[] = [
    { id: "name", kopf: "Seite", links: true, sortWert: (s) => s.name.toLocaleLowerCase("de"), zelle: (s) => <Name text={s.seiteInfo.name} unter={seiteUnter(s.seiteInfo)} stark onClick={() => onFilter({ seite: s.seite })} klickLabel={SEITE_OEFFNEN} /> },
    { id: "sitzungen", kopf: "Sitzungen", titel: "Sitzungen mit gemessener Scrolltiefe", sortWert: (s) => s.sitzungen, zelle: (s) => anzahl(s.sitzungen) },
    { id: "median", kopf: "Median", titel: "Median der größten Scrolltiefe", sortWert: (s) => s.median, zelle: (s) => scrollTiefe(s.median) },
    ...TIEFEN.map(
      (t): Spalte<LesetiefeSeite> => ({
        id: `t${t}`,
        kopf: `${t} %`,
        titel: `Anteil der Sitzungen, die mindestens ${t} % der Seite erreichen`,
        klasse: "p-0",
        sortWert: (s) => erreicht(s, t),
        zelle: (s) => {
          const a = erreicht(s, t);
          if (a === null) return null;
          return (
            <span className="block px-3 py-2 text-slate-900" style={{ backgroundColor: `rgba(13, 148, 136, ${Math.round(Math.max(0, Math.min(1, a)) * 38) / 100})` }}>
              {prozent(a)}
            </span>
          );
        },
      })
    ),
    {
      id: "heatmap",
      kopf: "PostHog",
      links: true,
      klasse: "py-0 sm:py-1",
      zelle: (s) =>
        s.heatmap ? (
          <AussenLink href={s.heatmap} label={`Heatmap ${s.name} in PostHog öffnen`}>
            Heatmap
          </AussenLink>
        ) : (
          <span className="sr-only">kein Link</span>
        ),
    },
  ];

  const zeitSpalten: Spalte<ZeitBis>[] = [
    { id: "name", kopf: "Bis zum Schritt", links: true, zelle: (z) => <Name text={FUNNEL_SCHRITT_LABEL[z.schritt]} /> },
    { id: "sitzungen", kopf: "Sitzungen", titel: "Sitzungen, die den Schritt erreicht haben", sortWert: (z) => z.sitzungen, zelle: (z) => anzahl(z.sitzungen) },
    { id: "p25", kopf: "Schnelles Viertel", titel: "25. Perzentil: ein Viertel ist schneller", sortWert: (z) => z.p25, zelle: (z) => sekunden(z.p25) },
    { id: "median", kopf: "Median", sortWert: (z) => z.median, zelle: (z) => sekunden(z.median) },
    { id: "p75", kopf: "Langsames Viertel", titel: "75. Perzentil: ein Viertel braucht länger", sortWert: (z) => z.p75, zelle: (z) => sekunden(z.p75) },
  ];

  return (
    <div className="space-y-10">
      <Block titel="Lesetiefe je Seite" beschreibung="Anteil der Sitzungen, die mindestens diese Tiefe der Einstiegsseite erreichen. Je dunkler die Fläche, desto mehr." quelle={l.quelle}>
        <div className="space-y-8">
          <DatenTabelle
            label="Lesetiefe je Seite"
            spalten={spalten}
            zeilen={l.seiten}
            schluessel={(s) => s.seite}
            zurueckgenommen={(s) => s.sitzungen < BELASTBAR_AB_SITZUNGEN}
            minBreite={980}
            grenze={10}
            was="Seiten"
            leer="Keine Scrolltiefe gemessen. PostHog meldet sie beim Verlassen der Seite ($pageleave), im Ausschnitt kam keins an."
          />
          <div>
            <h3 className="mb-1 text-sm font-semibold text-slate-900">Zeit bis zum Schritt</h3>
            <p className="mb-3 text-sm text-slate-600">Vom ersten Seitenaufruf bis zum ersten Ereignis des Schritts.</p>
            <DatenTabelle
              label="Zeit bis zum Schritt"
              spalten={zeitSpalten}
              zeilen={l.zeitBis}
              schluessel={(z) => z.schritt}
              zurueckgenommen={(z) => z.sitzungen < BELASTBAR_AB_SITZUNGEN}
              minBreite={560}
              was="Schritte"
              leer="Keine Zeiten gemessen, weil im Ausschnitt kein Schritt nach dem Besuch erreicht wurde."
            />
          </div>
        </div>
      </Block>

      <Block titel="Wege nach dem Einstieg" beschreibung="Wohin die Sitzungen nach der Einstiegsseite gehen und wo sie enden." quelle={w.quelle}>
        <div className="grid gap-x-10 gap-y-8 @3xl:grid-cols-2">
          <div className="min-w-0">
            <h3 className="mb-3 text-sm font-semibold text-slate-900">Folgeseite</h3>
            <BalkenListe label="Folgeseiten" zeilen={w.folgeseiten.map((x) => ({ key: x.seite, name: x.seiteInfo ? x.seiteInfo.name : "keine: die Sitzung bleibt auf der Einstiegsseite", unter: x.seiteInfo ? seiteUnter(x.seiteInfo) : null, sitzungen: x.sitzungen, anteil: x.anteil }))} leer="Keine Folgeseiten im Ausschnitt." grenze={6} />
          </div>
          <div className="min-w-0">
            <h3 className="mb-3 text-sm font-semibold text-slate-900">Ausstieg</h3>
            <BalkenListe label="Ausstiegsseiten" zeilen={w.ausstieg.map((x) => ({ key: x.seite, name: x.seiteInfo ? x.seiteInfo.name : "unbekannt", unter: x.seiteInfo ? seiteUnter(x.seiteInfo) : null, sitzungen: x.sitzungen, anteil: x.anteil }))} leer="Die Ausstiegsseiten sind für diese Tage nicht importiert. Ein neuer Import der Tage holt sie nach." grenze={6} />
          </div>
        </div>
      </Block>
    </div>
  );
}
