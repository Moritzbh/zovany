"use client";

/**
 * ANGLE-BILANZ: Welcher Angle trägt gerade? Gilt für die aktive Brand.
 *
 * Zwei Ansichten desselben Themas: „Im Zeitraum“ (Urteil je Angle aus Meta, Standard) und „Gewinn über Zeit“
 * (Gewinn je Neukunde über 30, 60 und 90 Tage). Zeitraum und Ansicht stehen in der Adresse (`tage`, `ansicht`, `erstkaeufe`).
 */

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Hinweis } from "@/components/app/baukasten";
import { KeineBrand } from "@/components/layout/keine-brand";
import { SeitenKopf } from "@/components/layout/seiten-kopf";
import { useAktiveBrand } from "@/components/layout/brand-provider";
import { DetailPanel, FehlerZeile, LadeZeile, Umschalter } from "@/components/features/werkzeuge/zustaende";
import { ANALYSE_ZEITRAEUME, type AnalyseZeitraum, type AngleAnalyse } from "@/types/angle-analyse";
import { AnalyseView } from "./analyse-view";
import { AnglePanel } from "./angle-panel";
import { angleApi } from "./api";
import { ERSTKAUF_ZEITRAEUME, GewinnUeberZeit, type ErstkaufZeitraum } from "./gewinn-ueber-zeit";
import { KatalogFormular } from "./katalog-formular";
import { TEXTLINK } from "./texte";
import { ZuordnungPanel } from "./zuordnung-panel";

const ANSICHTEN = ["zeitraum", "gewinn"] as const;
type Ansicht = (typeof ANSICHTEN)[number];
const ANSICHT_TEXT: Record<Ansicht, string> = { zeitraum: "Im Zeitraum", gewinn: "Gewinn über Zeit" };

export function AngleSeite() {
  const { brand } = useAktiveBrand();
  if (!brand) return <KeineBrand titel="Angle-Bilanz" />;
  return <Bereich key={brand.id} clientId={brand.id} brandName={brand.name} metaAktiv={brand.metaAktiv} />;
}

function Bereich({ clientId, brandName, metaAktiv }: { clientId: string; brandName: string; metaAktiv: boolean }) {
  const router = useRouter();
  const pfad = usePathname();
  const params = useSearchParams();

  const [ansicht, setAnsicht] = useState<Ansicht>(() => (params.get("ansicht") === "gewinn" ? "gewinn" : "zeitraum"));
  const [tage, setTage] = useState<AnalyseZeitraum>(() => {
    const t = Number(params.get("tage"));
    return (ANALYSE_ZEITRAEUME as readonly number[]).includes(t) ? (t as AnalyseZeitraum) : 30;
  });
  const [erstkaeufe, setErstkaeufe] = useState<ErstkaufZeitraum>(() => {
    const t = Number(params.get("erstkaeufe"));
    return (ERSTKAUF_ZEITRAEUME as readonly number[]).includes(t) ? (t as ErstkaufZeitraum) : 180;
  });

  function adresse(a: Ansicht, t: AnalyseZeitraum, e: ErstkaufZeitraum) {
    const q = new URLSearchParams();
    if (a !== "zeitraum") q.set("ansicht", a);
    if (t !== 30) q.set("tage", String(t));
    if (e !== 180) q.set("erstkaeufe", String(e));
    const s = q.toString();
    router.replace(`${pfad}${s ? `?${s}` : ""}`, { scroll: false });
  }

  return (
    <>
      <SeitenKopf
        titel="Angle-Bilanz"
        text={
          ansicht === "zeitraum" ? (
            <>Welcher Angle von {brandName} gerade trägt und was als Nächstes in den Test gehört.</>
          ) : (
            <>Gewinn je Neukunde von {brandName} je Angle über 30, 60 und 90 Tage, mit Folgekäufen.</>
          )
        }
        aktionen={
          ansicht === "zeitraum" ? (
            <Umschalter
              label="Zeitraum"
              werte={ANALYSE_ZEITRAEUME}
              wert={tage}
              onWahl={(t) => {
                setTage(t);
                adresse(ansicht, t, erstkaeufe);
              }}
              anzeige={(t) => `${t} Tage`}
            />
          ) : (
            <Umschalter
              label="Erstkäufe der letzten"
              werte={ERSTKAUF_ZEITRAEUME}
              wert={erstkaeufe}
              onWahl={(e) => {
                setErstkaeufe(e);
                adresse(ansicht, tage, e);
              }}
              anzeige={(t) => `${t} Tage`}
            />
          )
        }
      />
      <div className="-mt-3 mb-8">
        <Umschalter
          label="Ansicht"
          werte={ANSICHTEN}
          wert={ansicht}
          onWahl={(a) => {
            setAnsicht(a);
            adresse(a, tage, erstkaeufe);
          }}
          anzeige={(a) => ANSICHT_TEXT[a]}
        />
      </div>

      {ansicht === "gewinn" ? (
        <GewinnUeberZeit clientId={clientId} metaAktiv={metaAktiv} tage={erstkaeufe} />
      ) : !metaAktiv ? (
        <Hinweis ton="warnung">
          Meta ist für {brandName} noch nicht verbunden oder es ist kein Werbekonto gewählt. Ohne Meta gibt es keine Zahlen je Angle.{" "}
          <Link href="/brand#verbindungen" className={TEXTLINK}>
            Meta verbinden
          </Link>
        </Hinweis>
      ) : (
        <ImZeitraum clientId={clientId} tage={tage} />
      )}
    </>
  );
}

type Panel = { art: "angle"; angle: string } | { art: "zuordnen" } | { art: "anlegen" } | null;

function ImZeitraum({ clientId, tage }: { clientId: string; tage: AnalyseZeitraum }) {
  const [analyse, setAnalyse] = useState<AngleAnalyse | null>(null);
  const [laedt, setLaedt] = useState(true);
  const [fehler, setFehler] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const lauf = useRef(0);
  /** im Panel wurde etwas umgehängt: nach dem Schließen neu rechnen */
  const offeneAenderung = useRef(false);

  const lade = useCallback(async (cid: string, t: AnalyseZeitraum, neu = false) => {
    const nr = ++lauf.current;
    setLaedt(true);
    setFehler(null);
    try {
      const d = await angleApi.analyse(cid, t, neu);
      if (nr !== lauf.current) return;
      setAnalyse(d);
    } catch (e) {
      if (nr !== lauf.current) return;
      setFehler(e instanceof Error ? e.message : "Die Angle-Analyse konnte nicht geladen werden");
    } finally {
      if (nr === lauf.current) setLaedt(false);
    }
  }, []);

  useEffect(() => {
    lade(clientId, tage);
  }, [clientId, tage, lade]);

  function schliesse() {
    setPanel(null);
    if (offeneAenderung.current) {
      offeneAenderung.current = false;
      void lade(clientId, tage, true);
    }
  }

  const passt = analyse && analyse.zeitraum.tage === tage;

  return (
    <div className="space-y-6">
      {fehler && <FehlerZeile text={fehler} onNeu={() => lade(clientId, tage, true)} />}
      {laedt && !analyse && <LadeZeile text="Lese die Anzeigen aus Meta. Das dauert einige Sekunden …" />}
      {laedt && analyse && (
        <p className="sr-only" aria-live="polite">
          Lese die Anzeigen neu aus Meta
        </p>
      )}

      {analyse && (
        <>
          <AnalyseView
            analyse={analyse}
            laedt={laedt || !passt}
            onAngle={(angle) => setPanel({ art: "angle", angle })}
            onZuordnen={() => setPanel({ art: "zuordnen" })}
            onAnlegen={() => setPanel({ art: "anlegen" })}
            onNeuLesen={() => lade(clientId, tage, true)}
          />

          <AnglePanel
            clientId={clientId}
            analyse={analyse}
            angle={panel?.art === "angle" ? panel.angle : null}
            onSchliessen={schliesse}
            onGeaendert={() => {
              offeneAenderung.current = true;
            }}
            onGespeichert={(neuerName) => {
              offeneAenderung.current = false;
              setPanel(null);
              void lade(clientId, tage, true).then(() => {
                if (neuerName) setPanel({ art: "angle", angle: neuerName });
              });
            }}
          />

          <ZuordnungPanel
            clientId={clientId}
            analyse={analyse}
            offen={panel?.art === "zuordnen"}
            onSchliessen={schliesse}
            onGeaendert={() => {
              offeneAenderung.current = true;
            }}
            onUebernommen={() => {
              offeneAenderung.current = false;
              setPanel(null);
              void lade(clientId, tage, true);
            }}
            onAnlegen={() => setPanel({ art: "anlegen" })}
          />

          <DetailPanel
            offen={panel?.art === "anlegen"}
            onSchliessen={schliesse}
            titel="Angle anlegen"
            untertitel="Für ein Argument, das du testen willst. Ohne Ausgaben steht es als ungetestet in der Tabelle."
          >
            {panel?.art === "anlegen" && (
              <KatalogFormular
                aktionText="Angle anlegen"
                onAbbrechen={schliesse}
                onSpeichern={async (e) => {
                  await angleApi.anlegen(clientId, e);
                  toast.success(`Angle „${e.name}“ angelegt`);
                  offeneAenderung.current = false;
                  setPanel(null);
                  void lade(clientId, tage, true);
                }}
              />
            )}
          </DetailPanel>
        </>
      )}
    </div>
  );
}
