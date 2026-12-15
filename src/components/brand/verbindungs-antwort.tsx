"use client";

/**
 * ANTWORT OBEN auf „Ist die Brand vollständig angeschlossen, und was fehlt noch?“:
 * Zuerst ein Satz mit dem nächsten Schritt (Lesetext), darunter die Zahlen in einer Reihe: Grundlage (Hauptzahl),
 * Ergänzungen, Warnungen, letzter Abgleich mit „neu prüfen“. Farbe nur für Ausnahmen: fehlende Grundlage, Warnungen.
 */

import { Hinweis } from "@/components/app/baukasten";
import { cn } from "@/lib/utils";
import { istVerbunden, letzterAbgleich, naechsterSchritt, type Eintrag } from "./stand";
import { kurzZeit } from "./typen";

/** „2 von 4“: Zahlen in Mono, das Wort leise in der Oberflächenschrift, damit die Monospace-Lücken nicht klaffen */
function Anteil({ wert }: { wert: string }) {
  const m = /^(\d+) von (\d+)$/.exec(wert);
  if (!m) return <>{wert}</>;
  return (
    <>
      {m[1]}
      <span className="mx-1.5 font-[family-name:var(--font-app)] text-[0.55em] font-normal tracking-normal text-slate-500">von</span>
      {m[2]}
    </>
  );
}

function namen(liste: Eintrag[]): string {
  const n = liste.map((e) => e.name);
  return n.length <= 1 ? n.join("") : `${n.slice(0, -1).join(", ")} und ${n[n.length - 1]}`;
}

export function VerbindungsAntwort({
  eintraege,
  geladen,
  start,
  onNeuPruefen,
}: {
  eintraege: Eintrag[];
  geladen: boolean;
  /** direkt nach dem Anlegen (?start=1) */
  start: boolean;
  onNeuPruefen: () => void;
}) {
  if (!geladen) {
    return (
      <div aria-busy className="py-2">
        <p className="text-[13px] text-slate-400">Prüfe Verbindungen …</p>
      </div>
    );
  }

  if (eintraege.every((e) => e.zustand === "unbekannt")) {
    return (
      <Hinweis ton="fehler">
        Die Verbindungen konnten nicht gelesen werden.{" "}
        <button type="button" onClick={onNeuPruefen} className="font-medium underline underline-offset-2">
          Neu laden
        </button>
      </Hinweis>
    );
  }

  const grundlage = eintraege.filter((e) => e.pflicht);
  // Slack ist eine Routine, keine Datenquelle: zählt nicht zu den Ergänzungen, die die Zahlen schärfen
  const ergaenzung = eintraege.filter((e) => !e.pflicht && e.schluessel !== "slack");
  const grundlageDa = grundlage.filter(istVerbunden);
  const ergaenzungDa = ergaenzung.filter(istVerbunden);
  const warnungen = eintraege.filter((e) => e.zustand === "warnung");
  const abgleich = letzterAbgleich(eintraege);
  const schritt = naechsterSchritt(eintraege);
  const komplett = grundlageDa.length === grundlage.length;

  const werte: { label: string; wert: string; zusatz?: React.ReactNode; haupt?: boolean; ton?: string }[] = [
    {
      label: "Grundlage",
      wert: `${grundlageDa.length} von ${grundlage.length}`,
      haupt: true,
      ton: komplett ? undefined : "text-red-700",
      zusatz: komplett ? `${namen(grundlage)}, Pflicht` : `fehlt: ${namen(grundlage.filter((e) => !istVerbunden(e)))}`,
    },
    {
      label: "Ergänzungen",
      wert: `${ergaenzungDa.length} von ${ergaenzung.length}`,
      zusatz: ergaenzungDa.length === ergaenzung.length ? "alle verbunden" : `offen: ${namen(ergaenzung.filter((e) => !istVerbunden(e)))}`,
    },
    {
      label: "Warnungen",
      wert: String(warnungen.length),
      ton: warnungen.length ? "text-amber-700" : undefined,
      zusatz: warnungen.length ? namen(warnungen) : "keine",
    },
    {
      label: "Letzter Abgleich",
      wert: abgleich ? kurzZeit(abgleich.zeit) : "noch keiner",
      zusatz: (
        <>
          {abgleich ? `${abgleich.name}, ` : ""}
          <button type="button" onClick={onNeuPruefen} className="font-medium text-slate-700 underline underline-offset-2 hover:text-slate-900">
            neu prüfen
          </button>
        </>
      ),
    },
  ];

  return (
    <div>
      <p className="lese mb-4 max-w-[52ch] text-[19px] leading-snug text-slate-900 [text-wrap:balance] sm:text-[22px]">
        {schritt ? schritt.grund : "Alles Nötige ist angeschlossen. Ergänzungen sind freiwillig und schärfen die Zahlen im Tagesreport."}
      </p>
      {/* Eigener Container: die Reihe richtet sich nach der Breite des Inhalts, nicht des Fensters */}
      <div className="@container">
        <dl className="grid grid-cols-2 gap-y-4 @2xl:grid-cols-[1.25fr_repeat(3,minmax(0,1fr))] @2xl:border-l @2xl:border-slate-200">
          {werte.map((k) => (
            <div key={k.label} className={cn("min-w-0 pr-3 @2xl:border-r @2xl:border-slate-200 @2xl:px-4", k.haupt && "col-span-2 @2xl:col-span-1")}>
              <dt className="text-[12px] text-slate-500">{k.label}</dt>
              <dd className={cn("zahl mt-1 tracking-[-0.02em] text-slate-900", k.haupt ? "text-[30px] font-semibold leading-tight sm:text-[34px]" : "text-[20px] font-medium", k.ton)}>
                <Anteil wert={k.wert} />
              </dd>
              {k.zusatz && <dd className="text-[12px] leading-snug text-slate-500">{k.zusatz}</dd>}
            </div>
          ))}
        </dl>
      </div>
      <p className="mt-3 text-[12px] text-slate-500">Stand beim Laden der Seite.</p>
      {start && (
        <div className="mt-2">
          <Hinweis>
            Brand angelegt. Verbinde zuerst Meta und Shopify, der Import startet danach von selbst. Sobald Daten da sind, leitest du unten das Markenprofil ab.
          </Hinweis>
        </div>
      )}
    </div>
  );
}
