"use client";

/**
 * SEITEN-ANALYSE · „Sitzungen ansehen“
 *
 * Einzelne Sitzungen live aus PostHog mit Link zur Aufnahme. Der Filter „erreicht“ und „nicht erreicht“ holt genau die
 * Sitzungen, die eine Frage beantworten, z. B. Kaufknopf im Bild und nicht geklickt. Zielseite, Anzeige, Traffic und
 * Ergebnis kommen aus dem Filter der Seite.
 */

import { useEffect, useId, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { FUNNEL_SCHRITT_LABEL } from "@/types/seiten-funnel";
import { ERGEBNIS_LABEL, type SitzungZeile, type SitzungenAbfrage, type SitzungenAnsicht } from "@/types/seiten-analyse";
import { anzahl, scrollTiefe, sekunden } from "../../kampagnen-board/seiten-funnel/daten";
import { Auswahl } from "../../kampagnen-board/bausteine";
import { TRAFFIC_LABEL, beginnText, type SitzungenLaden } from "../daten";
import { QuelleAufklapper } from "../quelle";
import { AussenLink, Block, DatenTabelle, FOKUS, FehlerKasten, Marke, Name, Vermerk, type Spalte } from "../teile";
import { SEITE_OEFFNEN, seitenName, seiteUnter, type FragenKontext } from "./spalten";

type Schritt = NonNullable<SitzungenAbfrage["erreicht"]>;
type Wahl = Schritt | "";

const SCHRITT_WAHL: readonly (readonly [Wahl, string])[] = [
  ["", "egal"],
  ["kaufblock", "Kaufblock gesehen"],
  ["kaufbereich", "Kaufknopf im Bild"],
  ["kaufknopf", "Kaufknopf geklickt"],
  ["warenkorb", "Warenkorb"],
  ["checkout", "Checkout"],
  ["kauf", "Kauf"],
];

const VORLAGEN: { label: string; erreicht: Wahl; nicht: Wahl }[] = [
  { label: "Kaufknopf im Bild, nicht geklickt", erreicht: "kaufbereich", nicht: "kaufknopf" },
  { label: "Kaufblock gesehen, Kaufknopf nie im Bild", erreicht: "kaufblock", nicht: "kaufbereich" },
  { label: "Kaufknopf geklickt, nichts im Warenkorb", erreicht: "kaufknopf", nicht: "warenkorb" },
  { label: "Checkout begonnen, kein Kauf", erreicht: "checkout", nicht: "kauf" },
  { label: "Kaufknopf nie im Bild", erreicht: "", nicht: "kaufbereich" },
];

const LIMIT = 50;

interface Stand {
  schluessel: string;
  daten: SitzungenAnsicht | null;
  fehler: string | null;
}

export function FrageSitzungen({ d, onFilter, sitzungenLaden }: FragenKontext & { sitzungenLaden: SitzungenLaden }) {
  const traffic = d.filter.traffic;
  const ergebnis = d.filter.ergebnis ?? "alle";
  // Mit Filter Ergebnis beginnt die Liste ohne Schritte: Käufer haben den Kaufknopf geklickt, die Vorlage träfe niemanden
  const [erreicht, setErreicht] = useState<Wahl>(ergebnis === "alle" ? "kaufbereich" : "");
  const [nicht, setNicht] = useState<Wahl>(ergebnis === "alle" ? "kaufknopf" : "");
  const [gemerkt, setGemerkt] = useState(ergebnis);
  if (gemerkt !== ergebnis) {
    setGemerkt(ergebnis);
    if (ergebnis !== "alle") {
      setErreicht("");
      setNicht("");
    }
  }
  const [geraet, setGeraet] = useState("");
  const [versuch, setVersuch] = useState(0);
  const [stand, setStand] = useState<Stand | null>(null);
  const idErreicht = useId();
  const idNicht = useId();
  const idGeraet = useId();

  const { von, bis, zeitzone } = d.zeitraum;
  const seite = d.filter.seite;
  const kennung = d.filter.kennung;
  const widerspruch = !!erreicht && erreicht === nicht;
  const schluessel = [von, bis, seite, kennung, traffic, ergebnis, geraet, erreicht, nicht, versuch].join("|");

  useEffect(() => {
    if (widerspruch) return;
    let aktuell = true;
    const abfrage: SitzungenAbfrage = { von, bis, limit: LIMIT, ...(seite ? { seite } : {}), ...(kennung ? { kennung } : {}), ...(traffic !== "alle" ? { traffic } : {}), ...(ergebnis !== "alle" ? { ergebnis } : {}), ...(geraet ? { geraet } : {}), ...(erreicht ? { erreicht } : {}), ...(nicht ? { nicht } : {}) };
    sitzungenLaden(abfrage)
      .then((daten) => aktuell && setStand({ schluessel, daten, fehler: null }))
      .catch((e: unknown) => aktuell && setStand((alt) => ({ schluessel, daten: alt?.daten ?? null, fehler: e instanceof Error ? e.message : "Sitzungen konnten nicht geladen werden." })));
    return () => {
      aktuell = false;
    };
  }, [schluessel, widerspruch, sitzungenLaden, von, bis, seite, kennung, traffic, ergebnis, geraet, erreicht, nicht]);

  const laedt = !widerspruch && stand?.schluessel !== schluessel;
  const daten = stand?.daten ?? null;
  const fehler = !laedt && !widerspruch ? stand?.fehler ?? null : null;
  const geraete = d.segmente.find((b) => b.art === "geraet")?.zeilen ?? [];

  const spalten: Spalte<SitzungZeile>[] = [
    {
      id: "name",
      kopf: "Beginn, Anzeige",
      links: true,
      sortWert: (s) => s.beginn,
      zelle: (s) => {
        const k = s.kennung;
        return <Name text={beginnText(s.beginn, zeitzone)} unter={`${s.anzeige ?? k ?? "ohne Anzeige"}${s.ohneZustimmung ? ", ohne Zustimmung" : ""}`} />;
      },
    },
    { id: "bis", kopf: "Kam bis", titel: "Letzter erreichter Schritt", links: true, sortWert: (s) => SCHRITT_WAHL.findIndex(([w]) => w === s.bis), zelle: (s) => <Marke>{FUNNEL_SCHRITT_LABEL[s.bis]}</Marke> },
    {
      id: "seite",
      kopf: "Zielseite",
      links: true,
      klasse: "max-w-[15rem]",
      sortWert: (s) => (s.zielseite ? seitenName(d, s.zielseite).toLocaleLowerCase("de") : null),
      zelle: (s) => {
        const z = s.zielseite;
        return z ? <Name text={s.seiteInfo?.name ?? seitenName(d, z)} unter={s.seiteInfo ? seiteUnter(s.seiteInfo) : s.einstieg} onClick={() => onFilter({ seite: z })} klickLabel={SEITE_OEFFNEN} /> : null;
      },
    },
    { id: "dauer", kopf: "Dauer", sortWert: (s) => s.dauerSek, zelle: (s) => sekunden(s.dauerSek) },
    { id: "seiten", kopf: "Seiten", titel: "Seitenaufrufe", sortWert: (s) => s.seitenaufrufe, zelle: (s) => anzahl(s.seitenaufrufe) },
    { id: "scroll", kopf: "Scrolltiefe", sortWert: (s) => s.scroll, zelle: (s) => scrollTiefe(s.scroll) },
    { id: "klicks", kopf: "Klicks", sortWert: (s) => s.klicks, zelle: (s) => anzahl(s.klicks) },
    { id: "rage", kopf: "Rage-Klicks", sortWert: (s) => s.rageKlicks, zelle: (s) => (s.rageKlicks > 0 ? anzahl(s.rageKlicks) : "keine") },
    { id: "geraet", kopf: "Gerät, Browser, Land", links: true, sortWert: (s) => [s.geraet, s.browser, s.land].join(" "), zelle: (s) => [s.geraet, s.browser, s.land].filter(Boolean).join(", ") || null, klasse: "whitespace-nowrap font-normal" },
    {
      id: "aufnahme",
      kopf: "Aufnahme",
      links: true,
      klasse: "py-0 sm:py-1",
      sortWert: (s) => (s.aufnahmeLink ? 1 : 0),
      zelle: (s) =>
        s.aufnahmeLink ? (
          <AussenLink href={s.aufnahmeLink} label={`Aufnahme der Sitzung vom ${beginnText(s.beginn, zeitzone)} in PostHog öffnen`}>
            Ansehen
          </AussenLink>
        ) : (
          <span className="text-xs font-normal text-slate-600">keine Aufnahme</span>
        ),
    },
  ];

  return (
    <Block titel="Einzelne Sitzungen" beschreibung="Live aus PostHog, neueste zuerst. Wähle, was die Sitzung erreicht haben soll und was nicht.">
      <div className="space-y-4">
        {(traffic !== "alle" || ergebnis !== "alle") && (
          <Vermerk>
            Die Liste folgt den Filtern oben: {[traffic !== "alle" ? `Traffic ${TRAFFIC_LABEL[traffic]}` : null, ergebnis !== "alle" ? `Ergebnis ${ERGEBNIS_LABEL[ergebnis]}` : null].filter(Boolean).join(", ")}.
          </Vermerk>
        )}
        <div className="flex flex-wrap gap-2" role="group" aria-label="Vorlagen">
          {VORLAGEN.map((v) => {
            const an = erreicht === v.erreicht && nicht === v.nicht;
            return (
              <button
                key={v.label}
                type="button"
                aria-pressed={an}
                onClick={() => {
                  setErreicht(v.erreicht);
                  setNicht(v.nicht);
                }}
                className={cn("min-h-11 rounded-lg border px-3 text-left text-[13px] font-medium transition-colors motion-reduce:transition-none sm:min-h-8", an ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white text-slate-700 hover:border-slate-500 hover:text-slate-900", FOKUS)}
              >
                {v.label}
              </button>
            );
          })}
        </div>

        <div className="grid gap-3 @xl:grid-cols-3">
          <Wahlfeld id={idErreicht} label="Erreicht">
            <Auswahl id={idErreicht} value={erreicht} onChange={setErreicht} optionen={SCHRITT_WAHL} className="h-11 sm:h-10" />
          </Wahlfeld>
          <Wahlfeld id={idNicht} label="Nicht erreicht">
            <Auswahl id={idNicht} value={nicht} onChange={setNicht} optionen={SCHRITT_WAHL} className="h-11 sm:h-10" />
          </Wahlfeld>
          <Wahlfeld id={idGeraet} label="Gerät">
            <Auswahl id={idGeraet} value={geraet} onChange={setGeraet} optionen={[["", "alle Geräte"], ...geraete.map((g) => [g.key, g.name] as const)]} className="h-11 sm:h-10" />
          </Wahlfeld>
        </div>

        {widerspruch ? (
          <Vermerk>„Erreicht“ und „Nicht erreicht“ nennen denselben Schritt. Wähle zwei verschiedene Schritte.</Vermerk>
        ) : (
          <>
            {fehler && (
              <FehlerKasten
                aktionen={
                  <Button size="sm" variant="outline" className="h-11 sm:h-8" onClick={() => setVersuch((x) => x + 1)}>
                    Nochmal laden
                  </Button>
                }
              >
                {fehler} PostHog wird hier live gefragt. Die Aufnahmen findest du auch direkt in PostHog.
              </FehlerKasten>
            )}
            {!daten && laedt && (
              <p className="flex items-center gap-2 text-sm text-slate-600" aria-live="polite">
                <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden /> Frage PostHog nach den Sitzungen …
              </p>
            )}
            {daten && (
              <div className={cn("space-y-2 transition-opacity motion-reduce:transition-none", laedt && "opacity-60")} aria-busy={laedt || undefined}>
                <p className="text-sm tabular-nums text-slate-600" aria-live="polite">
                  {daten.sitzungen.length === 0 ? "Keine Treffer." : `${anzahl(daten.sitzungen.length)} ${daten.sitzungen.length === 1 ? "Sitzung" : "Sitzungen"}${daten.gekuerzt ? `, gekürzt auf die neuesten ${anzahl(daten.sitzungen.length)}` : ""}.`}
                </p>
                <DatenTabelle
                  label="Einzelne Sitzungen"
                  spalten={spalten}
                  zeilen={daten.sitzungen}
                  schluessel={(s) => s.id}
                  minBreite={1180}
                  was="Sitzungen"
                  leer="Keine Sitzung passt zu dieser Auswahl. Nimm einen Schritt heraus oder wähle einen längeren Zeitraum."
                />
                {daten.gekuerzt && <p className="text-xs text-slate-600">Es gibt mehr Treffer als gezeigt. Enger filtern (Zielseite, Anzeige, Gerät) bringt die übrigen nach vorn.</p>}
                <QuelleAufklapper quelle={daten.quelle} was="Einzelne Sitzungen" />
              </div>
            )}
          </>
        )}
      </div>
    </Block>
  );
}

function Wahlfeld({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 space-y-1">
      <label htmlFor={id} className="block text-xs font-medium text-slate-600">
        {label}
      </label>
      {children}
    </div>
  );
}
