"use client";

/**
 * ANGLE-BILANZ, Ansicht „Im Zeitraum“.
 *
 * Frage der Seite: Welcher Angle trägt gerade?
 * Aufbau nach APP-STRUKTUR-DOKTRIN Teil B:
 *   1. Antwort: Gewinner-Angles (Hauptzahl), Anteil der Ausgaben auf Gewinnern, CPA Konto, ungetestete Angles, Ausgaben.
 *      Darunter Phase des Kontos und Herkunft der Zahlen mit den Grenzen aus dem Kostenmodell.
 *   2. Nächste Schritte: die Empfehlungen in ihrer Rangfolge.
 *   3. Aufschlüsselung: eine Tabelle, eine Zeile je Angle. Farbe nur am Urteil und an einer starken Veränderung des CPA.
 *   4. Detail auf Anforderung: Klick auf die Zeile öffnet das Seitenpanel.
 * Hook, Format, Avatar und Angebot beurteilt diese Seite nicht.
 */

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Abschnitt, Hinweis, Kennzahlen, tabelle, type Kennzahl } from "@/components/app/baukasten";
import { ErsterSchritt } from "@/components/features/werkzeuge/zustaende";
import { TON_TEXT, geldFormat, int, pct, tag, zeitpunkt, type Geld } from "@/components/features/werkzeuge/format";
import { OHNE_ANGLE, type AngleAnalyse, type AngleEmpfehlung, type AngleZeile } from "@/types/angle-analyse";
import { ART_TEXT, PHASE_TEXT, SIGNAL_TEXT, STATUS_TEXT, STUFE_TEXT, TEXTLINK, URTEIL_TEXT, cpaTrend, prozent, signaleGeordnet, urteilFarbe } from "./texte";

const ZAHL = `${tabelle.tdZahl} whitespace-nowrap`;
const SICHTBAR = 5;

export interface AnalyseViewProps {
  analyse: AngleAnalyse;
  laedt: boolean;
  onAngle: (angle: string) => void;
  onZuordnen: () => void;
  onAnlegen: () => void;
  onNeuLesen: () => void;
}

/** Noch kein Katalog und keine Zuordnung: alle Ausgaben stehen unter „Ohne Angle“ */
export function ohneKatalog(a: AngleAnalyse): boolean {
  return a.zeilen.every((z) => z.angle === OHNE_ANGLE);
}

export function AnalyseView({ analyse: a, laedt, onAngle, onZuordnen, onAnlegen, onNeuLesen }: AnalyseViewProps) {
  const eur = geldFormat(a.waehrung);

  if (ohneKatalog(a)) {
    const ohne = a.zeilen.find((z) => z.angle === OHNE_ANGLE);
    return (
      <div className="space-y-6">
        <ErsterSchritt
          titel="Noch kein Angle zugeordnet"
          text={
            <>
              Ein Angle ist das Argument, aus dem jemand kaufen soll, zum Beispiel „hält länger als die günstige Alternative“ oder „gibt Sicherheit
              für den Ernstfall“. Hook, Format, Avatar und Angebot gehören nicht dazu. Ordne deine Anzeigen einmal ihren Angles zu, danach zeigt
              die Seite, welches Argument trägt.
            </>
          }
          aktion={
            <>
              <Button size="sm" onClick={onZuordnen} disabled={!ohne || ohne.anzeigen.length === 0}>
                Anzeigen zuordnen
              </Button>
              <button type="button" onClick={onAnlegen} className={cn(TEXTLINK, "text-[13px]")}>
                Angle anlegen
              </button>
            </>
          }
        />
        <Hinweis>
          {ohne && ohne.anzeigen.length > 0
            ? `Im Zeitraum ${tag(a.zeitraum.von)} bis ${tag(a.zeitraum.bis)}: ${int(ohne.anzeigenMitAusgaben)} Anzeigen mit ${eur(a.konto.ausgaben)} Ausgaben und ${int(a.konto.kaeufe)} Käufen, alle ohne Angle.`
            : `Im Zeitraum ${tag(a.zeitraum.von)} bis ${tag(a.zeitraum.bis)} hatte keine Anzeige Ausgaben. Wähle oben einen längeren Zeitraum oder lege Angles an, die du testen willst.`}
        </Hinweis>
      </div>
    );
  }

  return (
    <div className={cn("space-y-10 transition-opacity motion-reduce:transition-none", laedt && "opacity-60")} aria-busy={laedt}>
      <Antwort a={a} eur={eur} onZuordnen={onZuordnen} onNeuLesen={onNeuLesen} laedt={laedt} />
      {a.empfehlungen.length > 0 && <Empfehlungen a={a} onAngle={onAngle} onZuordnen={onZuordnen} />}
      <Abschnitt
        titel="Angles im Zeitraum"
        text="Alle Anzeigen eines Angles zusammengezählt. Klick auf eine Zeile zeigt die Anzeigen dahinter."
        aktionen={
          <>
            <Button variant="outline" size="sm" onClick={onAnlegen}>
              Angle anlegen
            </Button>
            {a.anteilOhneAngle <= 0.3 && (
              <Button variant="outline" size="sm" onClick={onZuordnen}>
                Anzeigen zuordnen
              </Button>
            )}
          </>
        }
      >
        <AngleTabelle a={a} eur={eur} onAngle={onAngle} onZuordnen={onZuordnen} />
      </Abschnitt>
    </div>
  );
}

// ── 1 · Antwort ─────────────────────────────────────────────────────────────────────────────────────────────

function Antwort({ a, eur, onZuordnen, onNeuLesen, laedt }: { a: AngleAnalyse; eur: Geld; onZuordnen: () => void; onNeuLesen: () => void; laedt: boolean }) {
  const beurteilt = a.zeilen.filter((z) => z.angle !== OHNE_ANGLE && (z.urteil === "gewinner" || z.urteil === "knapp" || z.urteil === "verlierer"));
  const treffer = beurteilt.filter((z) => z.urteil !== "verlierer").length;
  const g = a.grenzen;

  const werte: Kennzahl[] = [
    {
      label: "Gewinner-Angles",
      wert: int(a.gewinner),
      haupt: true,
      ton: a.gewinner > 0 ? "gut" : "neutral",
      zusatz:
        beurteilt.length > 0
          ? `von ${int(beurteilt.length)} beurteilbaren, Trefferquote ${pct(treffer / beurteilt.length)}`
          : "noch kein Angle beurteilbar",
    },
    { label: "Ausgaben auf Gewinnern", wert: pct(a.anteilAufGewinnern), zusatz: `${eur(a.konto.ausgaben * a.anteilAufGewinnern)} von ${eur(a.konto.ausgaben)}` },
    { label: "CPA Konto", wert: eur(a.konto.cpa), zusatz: `${int(a.konto.kaeufe)} Käufe, halten bis ${eur(g.cpaHalten)}` },
    { label: "Ungetestete Angles", wert: int(a.ungetestet), zusatz: a.ungetestet > 0 ? "im Katalog, ohne Ausgaben" : "Katalog ist durchgetestet" },
    { label: "Ausgaben im Zeitraum", wert: eur(a.konto.ausgaben), zusatz: `${tag(a.zeitraum.von)} bis ${tag(a.zeitraum.bis)}` },
  ];

  return (
    <section aria-label="Antwort" className="space-y-5">
      <Kennzahlen werte={werte} />

      {a.anteilOhneAngle > 0.3 && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-l-2 border-amber-500 pl-3">
          <p className="min-w-0 max-w-[70ch] flex-1 basis-64 text-[13px] leading-relaxed text-amber-900">
            {pct(a.anteilOhneAngle)} der Ausgaben laufen auf Anzeigen ohne Angle. Für diesen Teil ist die Analyse blind, Urteile und Anteile gelten
            nur für den Rest.
          </p>
          <Button size="sm" onClick={onZuordnen}>
            Anzeigen zuordnen
          </Button>
        </div>
      )}

      {(() => {
        // Zuordnung nur aus Kampagne und Namenskürzel: das sind Ablagen, keine geprüften Angles
        const mit = a.zeilen.flatMap((z) => z.anzeigen).filter((x) => x.zuordnung);
        const ausNamen = mit.filter((x) => x.zuordnung?.quelle === "namen").length;
        if (mit.length === 0 || ausNamen / mit.length <= 0.3) return null;
        return (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-l-2 border-amber-500 pl-3">
            <p className="min-w-0 max-w-[70ch] flex-1 basis-64 text-[13px] leading-relaxed text-amber-900">
              {ausNamen} von {mit.length} Anzeigen sind nur nach Kampagne und Namenskürzel gruppiert. Das sind vorläufige Gruppen, keine geprüften
              Angles: die Urteile unten beurteilen die Ablage, nicht das Argument. Ordne die Anzeigen echten Angles zu, dann gelten die Urteile.
            </p>
            <Button size="sm" variant="outline" onClick={onZuordnen}>
              Zuordnung prüfen
            </Button>
          </div>
        );
      })()}

      <div className="space-y-1.5">
        <p className="max-w-[80ch] text-[13px] leading-relaxed text-slate-700">
          <span className="font-semibold text-slate-900">{PHASE_TEXT[a.phase]}.</span> {a.phaseBegruendung}
        </p>
        <Hinweis>
          Quelle: Meta, Käufe 7 Tage nach Klick, gelesen {zeitpunkt(a.gelesenAm)}. DB2 aus den Tagesreports. Grenzen aus dem Kostenmodell: CPA
          skalieren bis {eur(g.cpaSkalieren)}, halten bis {eur(g.cpaHalten)}, Break-even {eur(g.cpaBreakEven)}, Urteil ab {eur(g.urteilAb)} Ausgaben
          je Angle.{" "}
          <Link href="/brand#kostenmodell" className={TEXTLINK}>
            Kostenmodell öffnen
          </Link>{" "}
          <button type="button" onClick={onNeuLesen} disabled={laedt} className={cn(TEXTLINK, "ml-2 disabled:opacity-50")}>
            Neu aus Meta lesen
          </button>
        </Hinweis>
      </div>
    </section>
  );
}

// ── 2 · Nächste Schritte ────────────────────────────────────────────────────────────────────────────────────

function Empfehlungen({ a, onAngle, onZuordnen }: { a: AngleAnalyse; onAngle: (angle: string) => void; onZuordnen: () => void }) {
  const [alle, setAlle] = useState(false);
  const liste = [...a.empfehlungen].sort((x, y) => x.rang - y.rang);
  const sichtbar = alle ? liste : liste.slice(0, SICHTBAR);
  const bekannt = new Set(a.zeilen.map((z) => z.angle));

  function ziel(e: AngleEmpfehlung): { text: string; los: () => void } | null {
    if (e.art === "zuordnen") return { text: "Zuordnen", los: onZuordnen };
    if (e.angle && bekannt.has(e.angle)) return { text: "Angle öffnen", los: () => onAngle(e.angle as string) };
    return null;
  }

  return (
    <Abschnitt titel="Nächste Schritte" text="Was auf Ebene der Angles als Nächstes ansteht, das Wichtigste zuerst.">
      <div className="@container">
        <ol className="divide-y divide-slate-100">
          {sichtbar.map((e, i) => {
            const z = ziel(e);
            return (
              <li key={`${e.rang}-${i}`} className="grid grid-cols-1 gap-x-4 gap-y-0.5 py-3 first:pt-0 @xl:grid-cols-[7rem_minmax(0,1fr)_auto]">
                <span className="text-[13px] font-semibold text-slate-900">{ART_TEXT[e.art]}</span>
                <div className="min-w-0">
                  <p className="text-[13px] leading-relaxed text-slate-800">{e.text}</p>
                  <p className="mt-0.5 text-[12px] leading-relaxed text-slate-500">{e.beleg}</p>
                </div>
                {z && (
                  <button type="button" onClick={z.los} className={cn(TEXTLINK, "justify-self-start self-start text-[12px] @xl:justify-self-end")}>
                    {z.text}
                  </button>
                )}
              </li>
            );
          })}
        </ol>
        {liste.length > SICHTBAR && (
          <button type="button" onClick={() => setAlle((x) => !x)} aria-expanded={alle} className={cn(TEXTLINK, "mt-2 text-[12px]")}>
            {alle ? "Weniger zeigen" : `${liste.length - SICHTBAR} mehr zeigen`}
          </button>
        )}
      </div>
    </Abschnitt>
  );
}

// ── 3 · Tabelle je Angle ────────────────────────────────────────────────────────────────────────────────────

/** Ausgaben absteigend, „Ohne Angle“ dahinter, ungetestete am Ende */
export function sortiert(zeilen: AngleZeile[]): AngleZeile[] {
  const stufe = (z: AngleZeile) => (z.urteil === "ungetestet" ? 2 : z.angle === OHNE_ANGLE ? 1 : 0);
  return [...zeilen].sort((x, y) => stufe(x) - stufe(y) || y.werte.ausgaben - x.werte.ausgaben || x.angle.localeCompare(y.angle, "de"));
}

function AngleTabelle({ a, eur, onAngle, onZuordnen }: { a: AngleAnalyse; eur: Geld; onAngle: (angle: string) => void; onZuordnen: () => void }) {
  const zeilen = sortiert(a.zeilen);
  const teilweise = a.konto.db2 !== null && a.konto.db2Tage < a.zeitraum.tage;

  return (
    <div className="@container">
      <table className={cn(tabelle.tabelle, "table-fixed")}>
        <caption className="sr-only">Angles im Zeitraum, nach Ausgaben sortiert</caption>
        <colgroup>
          <col />
          <col className="hidden w-[6.5rem] @2xl:table-column" />
          <col className="w-[5.5rem] @2xl:w-[6rem]" />
          <col className="hidden w-[3.75rem] @md:table-column" />
          <col className="w-[5.75rem] @2xl:w-[6.25rem]" />
          <col className="hidden w-[5.75rem] @3xl:table-column" />
          <col className="hidden w-[4.25rem] @4xl:table-column" />
          <col className="hidden w-[5.5rem] @4xl:table-column" />
          <col className="hidden w-[6rem] @xl:table-column" />
        </colgroup>
        <thead>
          <tr className={tabelle.kopf}>
            <th scope="col" className={tabelle.th}>Angle</th>
            <th scope="col" className={cn(tabelle.th, "hidden @2xl:table-cell")}>Urteil</th>
            <th scope="col" className={tabelle.thZahl}>Ausgaben</th>
            <th scope="col" className={cn(tabelle.thZahl, "hidden @md:table-cell")}>Käufe</th>
            <th scope="col" className={tabelle.thZahl}>CPA</th>
            <th scope="col" className={cn(tabelle.thZahl, "hidden @3xl:table-cell")}>DB2</th>
            <th scope="col" className={cn(tabelle.thZahl, "hidden @4xl:table-cell")}>CTR</th>
            <th scope="col" className={cn(tabelle.thZahl, "hidden @4xl:table-cell")}>Warenkorb je Klick</th>
            <th scope="col" className={cn(tabelle.thZahl, "hidden pr-0 @xl:table-cell")}>Anzeigen</th>
          </tr>
        </thead>
        <tbody>
          {zeilen.map((z) => (
            <Zeile key={z.katalogId ?? z.angle} z={z} a={a} eur={eur} onOeffnen={() => (z.angle === OHNE_ANGLE ? onZuordnen() : onAngle(z.angle))} />
          ))}
        </tbody>
        <tfoot>
          <tr className={cn("align-top", tabelle.summe)}>
            <td className={tabelle.td}>
              <span className="text-slate-900">Konto gesamt</span>
            </td>
            <td className={cn(tabelle.td, "hidden @2xl:table-cell")} />
            <td className={ZAHL}>{eur(a.konto.ausgaben)}</td>
            <td className={cn(ZAHL, "hidden @md:table-cell")}>{int(a.konto.kaeufe)}</td>
            <td className={ZAHL}>{eur(a.konto.cpa)}</td>
            <td className={cn(ZAHL, "hidden @3xl:table-cell")}>{a.konto.db2 === null ? <KeineAngabe /> : eur(a.konto.db2)}</td>
            <td className={cn(ZAHL, "hidden @4xl:table-cell")}>{prozent(a.konto.ctr)}</td>
            <td className={cn(ZAHL, "hidden @4xl:table-cell")}>{prozent(a.konto.warenkorbJeKlick)}</td>
            <td className={cn(ZAHL, "hidden pr-0 @xl:table-cell")}>{int(a.zeilen.reduce((s, z) => s + z.anzeigenMitAusgaben, 0))}</td>
          </tr>
        </tfoot>
      </table>
      <div className="mt-3 space-y-1">
        {teilweise && (
          <Hinweis>
            DB2 zählt nur Tage mit Tagesreport: {int(a.konto.db2Tage)} von {int(a.zeitraum.tage)} Tagen im Zeitraum.
          </Hinweis>
        )}
        {a.konto.db2 === null && <Hinweis>DB2 ohne Angabe: für den Zeitraum liegt kein Tagesreport vor.</Hinweis>}
        <Hinweis>
          CTR und Warenkorb je Klick vergleichst du nur zwischen Angles derselben Funnel-Stufe. Bottom of Funnel holt wenige, teure, qualifizierte
          Klicks, das ist die Bauart und kein Befund. Über Stufen hinweg zählt der Deckungsbeitrag.
        </Hinweis>
        <Hinweis>
          „vorher“ ist der CPA im gleich langen Zeitraum davor ({tag(a.zeitraum.vorVon)} bis {tag(a.zeitraum.vorBis)}). Farbe trägt er nur bei mehr
          als 25 % Veränderung.
        </Hinweis>
      </div>
    </div>
  );
}

function KeineAngabe() {
  return (
    <abbr title="keine Angabe" className="font-normal text-slate-400 no-underline">
      k. A.
    </abbr>
  );
}

/** Urteil als Text. Ein Status von Hand steht davor, das Urteil aus den Zahlen bleibt sichtbar. */
export function UrteilText({ z, klein }: { z: Pick<AngleZeile, "urteil" | "statusHand" | "angle">; klein?: boolean }) {
  if (z.angle === OHNE_ANGLE) return <span className="text-slate-500">Nicht zugeordnet</span>;
  if (z.statusHand) {
    return (
      <>
        <span className={cn("font-medium", urteilFarbe(z.statusHand))}>{STATUS_TEXT[z.statusHand]}</span>
        <span className={cn("text-slate-500", klein ? "" : "block text-[11px]")}>
          {klein ? ", " : ""}von Hand, Zahlen: {URTEIL_TEXT[z.urteil]}
        </span>
      </>
    );
  }
  return <span className={cn("font-medium", urteilFarbe(z.urteil))}>{URTEIL_TEXT[z.urteil]}</span>;
}

function Zeile({ z, a, eur, onOeffnen }: { z: AngleZeile; a: AngleAnalyse; eur: Geld; onOeffnen: () => void }) {
  const ungetestet = z.urteil === "ungetestet";
  const ohne = z.angle === OHNE_ANGLE;
  const trend = cpaTrend(z.werte.cpa, z.vorperiode?.cpa);
  // Der Warenkorb-Abbruch steht zuerst und trägt als einziges Signal Farbe
  const signale = signaleGeordnet(z.signale).map((s) => ({ ...SIGNAL_TEXT[s], lang: z.signalBelege[s] ?? SIGNAL_TEXT[s].lang, warnung: s === "warenkorb_bricht_ab" }));
  const stufe = z.stufe ? STUFE_TEXT[z.stufe] : null;
  const db2Teil = z.werte.db2 !== null && z.werte.db2Tage < a.zeitraum.tage;
  const zahl = cn(ZAHL, ungetestet && "text-slate-400");

  return (
    <tr
      className={cn(tabelle.zeile, "cursor-pointer transition-colors hover:bg-slate-50 motion-reduce:transition-none")}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest("button, a")) return;
        onOeffnen();
      }}
    >
      <th scope="row" className={cn(tabelle.td, "text-left font-normal")}>
        <button
          type="button"
          onClick={onOeffnen}
          className={cn(
            "max-w-full rounded-sm text-left font-medium [overflow-wrap:anywhere] hover:underline hover:underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300",
            ungetestet ? "text-slate-500" : "text-slate-900",
          )}
        >
          {z.angle}
        </button>
        {(z.tiefe.desire || z.kernaussage || ohne) && (
          <span className={cn(tabelle.neben, "mt-0.5 text-[12px] leading-snug", ungetestet ? "text-slate-400" : "text-slate-500")}>
            {ohne ? "Anzeigen, die noch keinem Angle zugeordnet sind" : z.tiefe.desire || z.kernaussage}
          </span>
        )}
        {/* schmal: Urteil, Signale und die ausgeblendeten Spalten als zweite Zeile */}
        <span className="mt-1 block text-[12px] leading-snug text-slate-500 @2xl:hidden">
          <UrteilText z={z} klein />
          {stufe && <span>{`, ${stufe}`}</span>}
          {signale.map((s) => (
            <span key={s.kurz} className={cn(s.warnung && "font-medium text-amber-900")}>{`, ${s.kurz}`}</span>
          ))}
        </span>
        {!ungetestet && (
          <span className="mt-0.5 block text-[12px] leading-snug tabular-nums text-slate-500 @4xl:hidden">
            <span className="@md:hidden">{int(z.werte.kaeufe)} Käufe, </span>
            <span className="@3xl:hidden">DB2 {z.werte.db2 === null ? "k. A." : eur(z.werte.db2)}, </span>
            CTR {prozent(z.werte.ctr)}, Warenkorb je Klick {prozent(z.werte.warenkorbJeKlick)}
            <span className="@xl:hidden">, {int(z.anzeigenMitAusgaben)} Anzeigen</span>
          </span>
        )}
      </th>
      <td className={cn(tabelle.td, "hidden @2xl:table-cell")}>
        <UrteilText z={z} />
        {stufe && <span className="block text-[11px] leading-snug text-slate-500">{stufe}</span>}
        {signale.map((s) => (
          <span key={s.kurz} title={s.lang} className={cn("block text-[11px] leading-snug", s.warnung ? "font-medium text-amber-900" : "text-slate-500")}>
            {s.kurz}
          </span>
        ))}
      </td>
      <td className={zahl}>
        {ungetestet ? "·" : eur(z.werte.ausgaben)}
        {!ungetestet && <span className={tabelle.neben}>{pct(z.anteilAusgaben)}</span>}
      </td>
      <td className={cn(zahl, "hidden @md:table-cell")}>{ungetestet ? "·" : int(z.werte.kaeufe)}</td>
      <td className={zahl}>
        {ungetestet ? "·" : eur(z.werte.cpa)}
        {!ungetestet && z.vorperiode && z.vorperiode.cpa !== null && (
          <span className={cn(tabelle.neben, trend !== "neutral" && cn("font-medium", TON_TEXT[trend]))}>vorher {eur(z.vorperiode.cpa)}</span>
        )}
      </td>
      <td className={cn(zahl, "hidden @3xl:table-cell")}>
        {ungetestet ? "·" : z.werte.db2 === null ? <KeineAngabe /> : eur(z.werte.db2)}
        {db2Teil && <span className={tabelle.neben}>aus {int(z.werte.db2Tage)} Tagen</span>}
      </td>
      <td className={cn(zahl, "hidden @4xl:table-cell")}>{ungetestet ? "·" : prozent(z.werte.ctr)}</td>
      <td className={cn(zahl, "hidden @4xl:table-cell")}>{ungetestet ? "·" : prozent(z.werte.warenkorbJeKlick)}</td>
      <td className={cn(zahl, "hidden pr-0 @xl:table-cell")}>
        {ungetestet ? "·" : int(z.anzeigenMitAusgaben)}
        {z.trefferquote !== null && !ohne && <span className={tabelle.neben}>{pct(z.trefferquote)} Treffer</span>}
      </td>
    </tr>
  );
}
