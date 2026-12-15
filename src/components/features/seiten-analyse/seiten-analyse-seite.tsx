"use client";

/**
 * SEITEN-ANALYSE · Seite für die aktive Brand (Brand-Switcher oben). Zeitraum, Seite, Gerät, Ebene, Filter (Anzeige,
 * Traffic, Ergebnis), Vergleich und Reiter stehen in der Adresse, damit sich jede Ansicht teilen und wieder öffnen lässt: ohne `seite` die Übersicht, mit
 * `seite=<Schlüssel>` der Steckbrief dieser Seite. Lädt die Ansicht und stößt den Import an; verbunden wird PostHog in
 * den Brand-Einstellungen.
 */

import { useCallback, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import type { AnalyseFilter } from "@/types/seiten-analyse";
import { importAnstossen, kundeNeuLaden } from "../kampagnen-board/seiten-funnel/daten";
import { useAktiveBrand } from "@/components/layout/brand-provider";
import { KeineBrand } from "@/components/layout/keine-brand";
import { FRAGEN, FRAGEN_STECKBRIEF, analyseNeuLaden, filterAus, frageAus, geraetAus, heatmapHolen, liveAdresse, seitAus, seiteAufnehmen, sitzungenHolen, useSeitenAnalyse, zeitraumAus, type Frage, type GeraetWahl, type Seit, type ZeitraumWahl } from "./daten";
import { ebeneAus, type Ebene } from "./heatmap";
import { SeitenAnalyseOberflaeche } from "./oberflaeche";

export function SeitenAnalyseSeite({ pfad = "/seiten-analyse" }: { pfad?: string }) {
  const router = useRouter();
  const sp = useSearchParams();
  const { brand } = useAktiveBrand();
  const [importLaeuft, setImportLaeuft] = useState(false);

  const clientId = brand?.id ?? "";
  const tage = sp.get("tage");
  const von = sp.get("von");
  const bis = sp.get("bis");
  const seite = sp.get("seite");
  const kennung = sp.get("kennung");
  const traffic = sp.get("traffic");
  const ergebnis = sp.get("ergebnis");
  const vergleich = sp.get("vergleich") === "1";
  const zeitraum = useMemo(() => zeitraumAus(tage, von, bis), [tage, von, bis]);
  const filter = useMemo(() => filterAus(seite, kennung, traffic, ergebnis), [seite, kennung, traffic, ergebnis]);
  const reiter = filter.seite ? FRAGEN_STECKBRIEF : FRAGEN;
  const frage = frageAus(sp.get("frage"), reiter);
  const geraet = geraetAus(sp.get("geraet"));
  const ebene = ebeneAus(sp.get("ebene"));
  const seit = seitAus(sp.get("seit"));

  const schreiben = useCallback(
    (teil: { zeitraum?: ZeitraumWahl; filter?: AnalyseFilter; frage?: Frage; geraet?: GeraetWahl; ebene?: Ebene; seit?: Seit; vergleich?: boolean }) => {
      const z = teil.zeitraum ?? zeitraum;
      const f = teil.filter ?? filter;
      const wechsel = (teil.filter?.seite ?? filter.seite) !== filter.seite;
      const liste = f.seite ? FRAGEN_STECKBRIEF : FRAGEN;
      // beim Wechsel der Seite beginnt der Steckbrief oben: erster Reiter, Ebene Tiefe
      const q = wechsel ? liste[0].id : teil.frage ?? frage;
      const g = teil.geraet ?? geraet;
      const e = wechsel ? "tiefe" : teil.ebene ?? ebene;
      const s = wechsel ? "zeitraum" : teil.seit ?? seit;
      const v = wechsel ? false : teil.vergleich ?? vergleich;
      const p = new URLSearchParams();
      if (z.art === "eigen") {
        p.set("von", z.von);
        p.set("bis", z.bis);
      } else p.set("tage", z.art);
      if (f.seite) p.set("seite", f.seite);
      if (f.kennung) p.set("kennung", f.kennung);
      if (f.traffic !== "alle") p.set("traffic", f.traffic);
      if ((f.ergebnis ?? "alle") !== "alle") p.set("ergebnis", f.ergebnis as string);
      if (f.seite && v) p.set("vergleich", "1");
      if (q !== liste[0].id) p.set("frage", q);
      if (f.seite && g !== "handy") p.set("geraet", g);
      if (f.seite && e !== "tiefe") p.set("ebene", e);
      if (f.seite && s === "aenderung") p.set("seit", s);
      const ziel = `${pfad}?${p.toString()}`;
      // Übersicht und Steckbrief sind zwei Ebenen: der Wechsel gehört in den Verlauf des Browsers
      if (wechsel) router.push(ziel, { scroll: false });
      else router.replace(ziel, { scroll: false });
    },
    [zeitraum, filter, frage, geraet, ebene, seit, vergleich, router, pfad]
  );

  const analyse = useSeitenAnalyse(clientId || null, zeitraum.von, zeitraum.bis, filter, seit);
  const sitzungenLaden = useMemo(() => sitzungenHolen(clientId), [clientId]);
  const heatmap = useMemo(() => heatmapHolen(clientId), [clientId]);
  const aufnehmen = useMemo(() => seiteAufnehmen(clientId), [clientId]);
  const live = useMemo(() => liveAdresse(clientId), [clientId]);

  async function importieren() {
    if (!clientId) return;
    setImportLaeuft(true);
    try {
      const e = await importAnstossen(clientId, zeitraum.von, zeitraum.bis);
      const tage = e.tage === 1 ? "1 Tag" : `${e.tage} Tage`;
      if (e.faktenFehler) toast.error(`Funnel importiert, Klicks und Segmente nicht: ${e.faktenFehler}`);
      else if (e.sitzungen === 0) toast.info(`${tage} gelesen, PostHog hat in diesem Zeitraum keine Sitzung. Wähle einen Zeitraum, der den heutigen Tag enthält.`);
      else toast.success(`${e.sitzungen.toLocaleString("de-DE")} Sitzungen aus ${tage === "1 Tag" ? "1 Tag" : tage.replace("Tage", "Tagen")} importiert`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Import fehlgeschlagen.");
    } finally {
      setImportLaeuft(false);
      void analyseNeuLaden(clientId);
      void kundeNeuLaden(clientId);
    }
  }

  if (!brand) return <KeineBrand titel="Seiten-Analyse" />;

  return (
    <SeitenAnalyseOberflaeche
      key={brand.id}
      kunden={[{ id: brand.id, name: brand.name }]}
      clientId={clientId}
      onKunde={() => undefined}
      zeitraum={zeitraum}
      onZeitraum={(z) => schreiben({ zeitraum: z })}
      filter={filter}
      onFilter={(f) => schreiben({ filter: f })}
      frage={frage}
      onFrage={(f) => schreiben({ frage: f })}
      geraet={geraet}
      onGeraet={(g) => schreiben({ geraet: g })}
      ebene={ebene}
      onEbene={(e) => schreiben({ ebene: e })}
      zustand={analyse}
      onNeuLaden={() => void analyse.neuLaden()}
      onImport={() => void importieren()}
      importLaeuft={importLaeuft}
      onVerbinden={() => router.push("/brand#verbindungen")}
      sitzungenLaden={sitzungenLaden}
      heatmapHolen={heatmap}
      seit={seit}
      onSeit={(s) => schreiben({ seit: s })}
      vergleich={vergleich}
      // Der Vergleich beginnt beim Anzeigen-Traffic: dort ist der Kauf die Frage, die eine Seite beantworten soll
      onVergleich={(an) => schreiben({ vergleich: an, ...(an && filter.traffic === "alle" && !filter.kennung ? { filter: { ...filter, traffic: "anzeigen" } } : {}) })}
      liveAdresse={live}
      seiteAufnehmen={aufnehmen}
    />
  );
}
