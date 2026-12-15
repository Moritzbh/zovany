"use client";

/**
 * SEITEN-ANALYSE · „Wo verliere ich?“
 *
 * Der Funnel je Zielseite (darunter die Anzeigen, die dorthin führen) oder je Kampagne, Ad Set, Anzeige. Ein Klick auf
 * eine Zielseite oder Anzeige setzt den Filter für die ganze Seite. Darunter die Ankunft: kommen die bezahlten Klicks
 * überhaupt als Sitzung an.
 */

import { useMemo, useState } from "react";
import type { FunnelZeile } from "@/types/seiten-funnel";
import { BELASTBAR_AB_SITZUNGEN, type Ankunft } from "@/types/seiten-analyse";
import { anzahl, prozent, signaleJeZeile, zeilenSchluessel } from "../../kampagnen-board/seiten-funnel/daten";
import { PosthogLinks, SignalText } from "../../kampagnen-board/seiten-funnel/teile";
import { Block, DatenTabelle, Marke, Name, Umschalter, anteilBalken, type Spalte } from "../teile";
import { SEITE_OEFFNEN, ohneKaufknopfErsatz, schrittSpalten, seiteUnter, seiteVon, sitzungenSpalte, verhaltenSpalten, type FragenKontext } from "./spalten";

type Sicht = "zielseiten" | "kampagnen";
const SICHTEN: readonly (readonly [Sicht, string])[] = [
  ["zielseiten", "je Zielseite"],
  ["kampagnen", "je Kampagne"],
];

const EBENE_TEXT: Partial<Record<FunnelZeile["ebene"], string>> = { kampagne: "Kampagne", adset: "Ad Set", anzeige: "Anzeige" };
const STATUS_TEXT = { pausiert: "pausiert", archiviert: "beendet" } as const;

export function FrageVerlieren({ d, onFilter, ebene = 2 }: FragenKontext) {
  const [sicht, setSicht] = useState<Sicht>("zielseiten");
  const f = d.funnel;
  const jeZeile = useMemo(() => signaleJeZeile(f.signale), [f.signale]);

  const zeilen = useMemo(() => {
    const rest = [f.ohneAnzeige, f.unzugeordnet].filter((z): z is FunnelZeile => !!z);
    return sicht === "zielseiten" ? f.zielseiten : [...f.baum, ...rest];
  }, [sicht, f]);

  const offenStart = useMemo(() => {
    if (sicht === "zielseiten") return f.zielseiten.map((z) => zeilenSchluessel(z.ebene, z.key));
    return f.baum.flatMap((k) => [zeilenSchluessel(k.ebene, k.key), ...k.kinder.map((s) => `${zeilenSchluessel(k.ebene, k.key)}/${zeilenSchluessel(s.ebene, s.key)}`)]);
  }, [sicht, f]);

  const summe: FunnelZeile = { ...d.lage.kennzahlen, ebene: "summe", key: "summe", name: "Summe des Ausschnitts", kennung: null, zielseite: null, status: null, genug: d.lage.genug, links: { heatmap: null, aufnahmen: null }, kinder: [] };

  const spalten: Spalte<FunnelZeile>[] = [
    {
      id: "name",
      kopf: sicht === "zielseiten" ? "Zielseite, Anzeige" : "Kampagne, Ad Set, Anzeige",
      links: true,
      sortWert: (z) => (z.ebene === "zielseite" ? seiteVon(d, z.key).name : z.name).toLocaleLowerCase("de"),
      zelle: (z) => {
        const marke = z.status && z.status !== "live" ? <Marke>{STATUS_TEXT[z.status]}</Marke> : undefined;
        if (z.ebene === "summe") return <Name text={z.name} stark />;
        if (z.ebene === "zielseite") {
          const seite = seiteVon(d, z.key);
          return <Name text={seite.name} unter={seiteUnter(seite)} stark onClick={d.filter.seite === z.key ? undefined : () => onFilter({ seite: z.key })} klickLabel={SEITE_OEFFNEN} />;
        }
        if (z.ebene === "anzeige") {
          const kennung = z.kennung;
          return <Name text={z.name || kennung || "ohne Namen"} unter="Anzeige" marken={marke} onClick={kennung ? () => onFilter({ kennung }) : undefined} klickLabel="Nur diese Anzeige zeigen" />;
        }
        if (z.ebene === "ohne_anzeige") return <Name text={z.name} unter={z.key === "ohne_anzeige" ? "organisch, direkt, Mail" : z.key.startsWith("quelle:") ? "Quelle" : z.key.startsWith("utm:") ? "utm_content ohne passende Anzeige" : "passt zu keiner Meta-Anzeige"} />;
        return <Name text={z.name} unter={EBENE_TEXT[z.ebene]} stark={z.ebene === "kampagne"} marken={marke} />;
      },
    },
    sitzungenSpalte(),
    ...schrittSpalten<FunnelZeile>(),
    ...verhaltenSpalten<FunnelZeile>(false),
    {
      id: "posthog",
      kopf: "PostHog",
      links: true,
      klasse: "py-0 sm:py-1",
      zelle: (z) => (z.links.heatmap || z.links.aufnahmen ? <PosthogLinks links={z.links} was={z.name} className="flex-nowrap whitespace-nowrap font-normal [&>a]:min-h-11 sm:[&>a]:min-h-7" /> : <span className="sr-only">kein Link</span>),
    },
  ];

  return (
    <div className="space-y-10">
      <Block
        ebene={ebene}
        titel={d.filter.seite ? "Funnel je Anzeige" : "Funnel je Zielseite und Anzeige"}
        beschreibung={d.filter.seite ? "Quote je Besuch der Seite, darunter die Sitzungen. Ein Klick auf eine Anzeige zeigt nur ihre Sitzungen." : "Quote je Besuch einer Seite mit Kaufknopf, darunter die Sitzungen. Ein Klick auf eine Zielseite öffnet ihren Steckbrief, ein Klick auf eine Anzeige zeigt nur ihre Sitzungen."}
        aktionen={<Umschalter label="Funnel gliedern" wert={sicht} onChange={setSicht} optionen={SICHTEN} />}
        quelle={f.quelle}
      >
        <DatenTabelle
          key={sicht}
          label={sicht === "zielseiten" ? "Funnel je Zielseite und Anzeige" : "Funnel je Kampagne, Ad Set und Anzeige"}
          spalten={spalten}
          zeilen={zeilen}
          schluessel={(z) => zeilenSchluessel(z.ebene, z.key)}
          kinder={(z) => z.kinder}
          offenStart={offenStart}
          zurueckgenommen={(z) => z.sitzungen < BELASTBAR_AB_SITZUNGEN}
          ersatz={ohneKaufknopfErsatz}
          zeilenTon={(z, tiefe) => (tiefe === 0 && z.ebene !== "ohne_anzeige" ? "bg-slate-50" : "bg-white")}
          unterzeile={(z) => {
            const hinweise = jeZeile.get(zeilenSchluessel(z.ebene, z.key));
            if (!hinweise?.length) return null;
            return (
              <div className="space-y-2">
                {hinweise.map((s, i) => (
                  <SignalText key={i} s={s} />
                ))}
              </div>
            );
          }}
          fuss={[summe]}
          minBreite={1140}
          leer={sicht === "zielseiten" ? "Keine Zielseite mit Sitzungen im Ausschnitt." : "Keine Sitzung ließ sich einer Anzeige zuordnen. Prüfe im Reiter „Stimmt die Messung?“ die Kennungen."}
        />
      </Block>

      <AnkunftBlock ankunft={d.lage.ankunft} onFilter={onFilter} ebene={ebene} />
    </div>
  );
}

type AnkunftZeile = Ankunft["jeAnzeige"][number];
const SUMME = "__summe__";

function AnkunftBlock({ ankunft, onFilter, ebene }: { ankunft: Ankunft; onFilter: FragenKontext["onFilter"]; ebene: 2 | 3 }) {
  const spalten: Spalte<AnkunftZeile>[] = [
    { id: "name", kopf: "Anzeige", links: true, sortWert: (z) => z.name.toLocaleLowerCase("de"), zelle: (z) => (z.kennung === SUMME ? <Name text={z.name} stark /> : <Name text={z.name} unter={z.kennung !== z.name ? z.kennung : null} onClick={() => onFilter({ kennung: z.kennung })} klickLabel="Nur diese Anzeige zeigen" />) },
    { id: "klicks", kopf: "Link-Klicks", titel: "Link-Klicks laut Meta, gleiche Tage", sortWert: (z) => z.linkKlicks, zelle: (z) => anzahl(z.linkKlicks) },
    { id: "sitzungen", kopf: "Sitzungen", titel: "Sitzungen mit dieser Kennung in PostHog", sortWert: (z) => z.sitzungen, zelle: (z) => anzahl(z.sitzungen) },
    { id: "quote", kopf: "Ankunft", titel: "Sitzungen je Link-Klick. Über 100 % ist möglich: eine Person, mehrere Sitzungen.", sortWert: (z) => z.quote, zelle: (z) => anteilBalken(z.quote) },
    {
      id: "luecke",
      kopf: "Klicks ohne Sitzung",
      titel: "Link-Klicks minus Sitzungen",
      sortWert: (z) => z.linkKlicks - z.sitzungen,
      zelle: (z) => (z.linkKlicks - z.sitzungen > 0 ? anzahl(z.linkKlicks - z.sitzungen) : "keine"),
    },
  ];
  const summe: AnkunftZeile | null = ankunft.linkKlicks !== null ? { kennung: SUMME, name: "Summe der zugeordneten Anzeigen", linkKlicks: ankunft.linkKlicks, sitzungen: ankunft.sitzungen, quote: ankunft.quote } : null;
  return (
    <Block
      ebene={ebene}
      titel="Ankunft je Anzeige"
      beschreibung={
        ankunft.quote !== null
          ? `Von ${anzahl(ankunft.linkKlicks)} bezahlten Link-Klicks kommen ${anzahl(ankunft.sitzungen)} als Sitzung an (${prozent(ankunft.quote)}). Größte Lücke zuerst.`
          : "Kommen die bezahlten Klicks als Sitzung an? Größte Lücke zuerst."
      }
      quelle={ankunft.quelle}
    >
      <DatenTabelle
        label="Ankunft je Anzeige"
        spalten={spalten}
        zeilen={ankunft.jeAnzeige}
        schluessel={(z) => z.kennung}
        zurueckgenommen={(z) => z.linkKlicks < BELASTBAR_AB_SITZUNGEN}
        fuss={summe ? [summe] : undefined}
        minBreite={640}
        grenze={10}
        was="Anzeigen"
        leer={ankunft.linkKlicks === null ? "Für den Zeitraum liegen keine Link-Klicks aus Meta vor, deshalb lässt sich die Ankunft nicht rechnen." : "Keine Anzeige mit Link-Klicks im Ausschnitt."}
      />
    </Block>
  );
}
