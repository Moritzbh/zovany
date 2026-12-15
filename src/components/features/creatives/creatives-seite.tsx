"use client";

/**
 * CREATIVES · Seite (APP-STRUKTUR-DOKTRIN B1): Welche Creatives tragen, welche nicht, und was ist neu?
 *
 * Absicht: Der Media Buyer sieht je Creative (ein Medium, egal in wie vielen Anzeigen), ob es trägt, und entscheidet
 * skalieren, iterieren oder abschalten. Antwort oben (Anteil der Ausgaben auf Trägern, daneben was über dem Konto-CPA
 * verbrennt), Aufschlüsselung als Tabelle mit Bild in der Zeile und fünf Scores, Detail im Seitenpanel. Darunter die
 * Woche (Leaderboard) und zugeklappt Hit Rate und Rechenweg. Fläche „galerie“: Bilder groß, neutrales Grau.
 * Zeitraum, Stufe, Format und Sortierung stehen in der Adresse.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowDown, ArrowUp } from "lucide-react";
import { Abschnitt, Hinweis, tabelle } from "@/components/app/baukasten";
import { DatenAntwort, type NebenZahl } from "@/components/flaeche/daten-antwort";
import { KeineBrand } from "@/components/layout/keine-brand";
import { SeitenKopf } from "@/components/layout/seiten-kopf";
import { useAktiveBrand } from "@/components/layout/brand-provider";
import { Aufklapper, FehlerZeile, LadeZeile, Umschalter } from "@/components/features/werkzeuge/zustaende";
import { geldFormat, int, pct, tag, LEER, type Geld } from "@/components/features/werkzeuge/format";
import { cn } from "@/lib/utils";
import { CREATIVE_ZEITRAEUME, STUFE_LABEL, type CreativeAnalyse, type CreativeStufe, type CreativeZeile, type CreativeZeitraum, type VideoAnalyseDetail } from "@/types/creatives";
import { CreativePanel } from "./creative-panel";
import type { IterationsZugang } from "./iteration-abschnitt";
import { TeilenDialog } from "./teilen-dialog";
import { Button } from "@/components/ui/button";
import { HitRateBalken } from "./diagramme";
import { Leaderboard } from "./leaderboard";
import { Vergleich } from "./vergleich";
import { SCORE_NAMEN, ScoreZelle } from "./scores";
import { formatName, Vorschau } from "./teile";
import {
  AUFSTEIGEND_ZUERST,
  FORMATE,
  FORMAT_TEXT,
  SORT_FELDER,
  STATUS,
  STATUS_TEXT,
  STUFEN,
  STUFEN_TEXT,
  basisFiltern,
  stufeUndSortierung,
  waehle,
  type Ansicht,
  type SortFeld,
} from "@/lib/creative-ansicht";

export type { Ansicht };

const TEXTLINK = "font-medium text-slate-700 underline underline-offset-4 decoration-slate-300 hover:text-slate-950 hover:decoration-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 rounded-sm";

export function CreativesSeite() {
  const { brand } = useAktiveBrand();
  if (!brand) return <KeineBrand titel="Creatives" />;
  return <Bereich key={brand.id} clientId={brand.id} brandName={brand.name} metaAktiv={brand.metaAktiv} />;
}


function Bereich({ clientId, brandName, metaAktiv }: { clientId: string; brandName: string; metaAktiv: boolean }) {
  const router = useRouter();
  const pfad = usePathname();
  const params = useSearchParams();
  const [ansicht, setAnsicht] = useState<Ansicht>(() => {
    const t = Number(params.get("tage"));
    const sort = waehle(SORT_FELDER, params.get("sort"), "spend");
    return {
      tage: (CREATIVE_ZEITRAEUME as readonly number[]).includes(t) ? (t as CreativeZeitraum) : 30,
      stufe: waehle(STUFEN, params.get("stufe"), "alle"),
      status: waehle(STATUS, params.get("status"), "alle"),
      format: waehle(FORMATE, params.get("format"), "alle"),
      sort,
      ab: params.get("richtung") ? params.get("richtung") === "ab" : !AUFSTEIGEND_ZUERST.includes(sort),
    };
  });
  const [daten, setDaten] = useState<CreativeAnalyse | null>(null);
  const [laedt, setLaedt] = useState(true);
  const [fehler, setFehler] = useState<string | null>(null);
  const [teilen, setTeilen] = useState(false);
  const lauf = useRef(0);

  function aendern(neu: Partial<Ansicht>) {
    const a = { ...ansicht, ...neu };
    setAnsicht(a);
    const q = new URLSearchParams();
    if (a.tage !== 30) q.set("tage", String(a.tage));
    if (a.stufe !== "alle") q.set("stufe", a.stufe);
    if (a.status !== "alle") q.set("status", a.status);
    if (a.format !== "alle") q.set("format", a.format);
    if (a.sort !== "spend") q.set("sort", a.sort);
    if (a.ab === AUFSTEIGEND_ZUERST.includes(a.sort)) q.set("richtung", a.ab ? "ab" : "auf");
    const s = q.toString();
    router.replace(`${pfad}${s ? `?${s}` : ""}`, { scroll: false });
  }

  const lade = useCallback(
    async (t: CreativeZeitraum) => {
      const nr = ++lauf.current;
      setLaedt(true);
      setFehler(null);
      try {
        const res = await fetch(`/api/clients/${clientId}/creatives?tage=${t}`);
        const d = await res.json();
        if (nr !== lauf.current) return;
        if (!res.ok) throw new Error(d.error || "Creatives konnten nicht geladen werden.");
        setDaten(d as CreativeAnalyse);
      } catch (e) {
        if (nr !== lauf.current) return;
        setFehler(e instanceof Error ? e.message : "Creatives konnten nicht geladen werden.");
        // Umschalter zurück auf den Zeitraum, dessen Zahlen noch zu sehen sind
        setDaten((alt) => {
          if (alt) setAnsicht((a) => ({ ...a, tage: alt.zeitraum.tage as CreativeZeitraum }));
          return alt;
        });
      } finally {
        if (nr === lauf.current) setLaedt(false);
      }
    },
    [clientId],
  );

  useEffect(() => {
    if (metaAktiv) lade(ansicht.tage);
  }, [lade, ansicht.tage, metaAktiv]);

  const iteration = useMemo<IterationsZugang>(
    () => ({
      lade: async (key) => {
        const res = await fetch(`/api/clients/${clientId}/creatives/iteration?creative=${encodeURIComponent(key)}`);
        // Fehler werfen statt null: null hieße „noch kein Brief“ und lädt zum bezahlten Neuschreiben ein
        if (!res.ok) throw new Error("Brief nicht geladen");
        return ((await res.json()) as { brief: Awaited<ReturnType<IterationsZugang["lade"]>> }).brief;
      },
      erstelle: async (key) => {
        const res = await fetch(`/api/clients/${clientId}/creatives/iteration`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ creative: key, tage: ansicht.tage }),
        });
        const d = (await res.json().catch(() => ({}))) as { error?: string; brief?: Awaited<ReturnType<IterationsZugang["erstelle"]>> };
        if (!res.ok || !d.brief) throw new Error(d.error || (res.status === 504 ? "Das hat zu lange gedauert. Bitte noch einmal versuchen." : "Der Brief konnte nicht geschrieben werden."));
        return d.brief;
      },
    }),
    [clientId, ansicht.tage],
  );

  const ladeVideo = useCallback(async (key: string): Promise<VideoAnalyseDetail | null> => {
    const res = await fetch(`/api/clients/${clientId}/creatives/video?creative=${encodeURIComponent(key)}`);
    return res.ok ? ((await res.json()) as VideoAnalyseDetail) : null;
  }, [clientId]);

  return (
    <>
      <SeitenKopf
        titel="Creatives"
        text={
          <>
            Welche Creatives von {brandName} tragen, gemessen an den anderen Creatives ihrer Kampagne.
            {daten && <span className="whitespace-nowrap text-slate-700"> {tag(daten.zeitraum.von)} bis {tag(daten.zeitraum.bis)}</span>}
          </>
        }
        aktionen={
          <>
            <Umschalter label="Zeitraum" werte={CREATIVE_ZEITRAEUME} wert={ansicht.tage} onWahl={(t) => aendern({ tage: t })} anzeige={(t) => `${t} Tage`} />
            {metaAktiv && (
              <Button type="button" variant="outline" size="sm" className="h-9" disabled={!daten} onClick={() => setTeilen(true)}>
                Teilen
              </Button>
            )}
          </>
        }
      />
      {daten && (
        <TeilenDialog
          offen={teilen}
          onOffen={setTeilen}
          clientId={clientId}
          brandName={brandName}
          ansicht={ansicht}
          zeitraumText={`${tag(daten.zeitraum.von)} bis ${tag(daten.zeitraum.bis)}`}
        />
      )}
      {!metaAktiv ? (
        <Hinweis ton="warnung">
          Meta ist für {brandName} noch nicht verbunden. Ohne Meta gibt es keine Creatives.{" "}
          <Link href="/brand#verbindungen" className={TEXTLINK}>
            Meta verbinden
          </Link>
        </Hinweis>
      ) : fehler && !daten ? (
        <FehlerZeile text={fehler} onNeu={() => lade(ansicht.tage)} />
      ) : !daten ? (
        <LadeZeile text="Rechne Creatives …" />
      ) : (
        <Inhalt daten={daten} laedt={laedt} fehler={fehler} onNeu={() => lade(ansicht.tage)} ansicht={ansicht} onAnsicht={aendern} ladeVideo={ladeVideo} iteration={iteration} />
      )}
    </>
  );
}

export function Inhalt({
  daten,
  laedt,
  fehler,
  onNeu,
  ansicht,
  onAnsicht,
  ladeVideo,
  profitAusgeblendet,
  iteration,
}: {
  daten: CreativeAnalyse;
  laedt: boolean;
  fehler: string | null;
  onNeu: () => void;
  ansicht: Ansicht;
  onAnsicht: (a: Partial<Ansicht>) => void;
  ladeVideo: (creativeKey: string) => Promise<VideoAnalyseDetail | null>;
  /** Geteilter Link ohne Profitzahlen */
  profitAusgeblendet?: boolean;
  /** Iterations-Brief im Panel; fehlt in geteilten Links */
  iteration?: IterationsZugang;
}) {
  const geld = useMemo(() => geldFormat(daten.waehrung), [daten.waehrung]);
  const [offenKey, setOffenKey] = useState<string | null>(null);
  const offen = offenKey ? daten.zeilen.find((z) => z.creativeKey === offenKey) ?? null : null;

  // Zählung je Stufe über die Menge nach Status und Format, damit die Zahlen zum Ergebnis passen
  const basis = useMemo(() => basisFiltern(daten.zeilen, ansicht), [daten.zeilen, ansicht]);
  const zeilen = useMemo(() => stufeUndSortierung(basis, ansicht), [basis, ansicht]);
  const anzahlErmuedet = daten.zeilen.filter((z) => z.ermuedung).length;

  const gefiltert = ansicht.stufe !== "alle" || ansicht.status !== "alle" || ansicht.format !== "alle";
  const profitHinweis = profitAusgeblendet
    ? " DB2 und Profit Score sind in diesem Link ausgeblendet."
    : daten.mitProfit
    ? " DB2 und Profit Score aus den Tagesreports."
    : daten.tageMitReport > 0
      ? ` DB2 und Profit Score erst ab 80 % Abdeckung, Tagesreports liegen für ${daten.tageMitReport} von ${daten.zeitraum.tage} Tagen vor.`
      : " DB2 und Profit Score brauchen den Tagesreport (Shop-Anbindung).";

  if (daten.zeilen.length === 0) {
    return (
      <div className="border-t border-slate-100 py-10">
        <p className="text-[15px] font-medium text-slate-900">Im Zeitraum hatte kein Creative Ausgaben.</p>
        <p className="mt-1 text-[13px] text-slate-500">Wähle oben einen längeren Zeitraum. Der Meta-Import läuft täglich.</p>
      </div>
    );
  }

  return (
    <div className={cn("space-y-10 transition-opacity motion-reduce:transition-none", laedt && "opacity-60")} aria-busy={laedt}>
      <div className="space-y-3">
        <Antwort daten={daten} geld={geld} />
        {fehler && <FehlerZeile text={`${fehler} Zu sehen bleibt ${tag(daten.zeitraum.von)} bis ${tag(daten.zeitraum.bis)}.`} onNeu={onNeu} />}
        <Hinweis>Quelle: Meta-Import, Käufe 7 Tage nach Klick. Ein Creative ist ein Medium, egal in wie vielen Anzeigen es läuft.{profitHinweis}</Hinweis>
      </div>

      <Abschnitt
        titel="Alle Creatives im Zeitraum"
        text={`${zeilen.length} von ${daten.zeilen.length} Creatives. Scores von 1 bis 100 gegen die Creatives derselben Kampagne, ab ${geld(daten.grenzen.mindestSpend)} Ausgaben.`}
      >
        {/* Mobil scrollen die Filter in sich, statt die Seite breiter zu machen */}
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div className="max-w-full overflow-x-auto">
            <Umschalter
              label="Stufe"
              werte={STUFEN}
              wert={ansicht.stufe}
              onWahl={(s) => onAnsicht({ stufe: s })}
              anzeige={(s) => `${STUFEN_TEXT[s]} ${basis.filter((z) => s === "alle" || z.stufe === s).length}`}
            />
          </div>
          <div className="max-w-full overflow-x-auto">
            <Umschalter
              label="Status"
              werte={anzahlErmuedet > 0 || ansicht.status === "ermuedet" ? STATUS : STATUS.filter((s) => s !== "ermuedet")}
              wert={ansicht.status}
              onWahl={(s) => onAnsicht({ status: s })}
              anzeige={(s) => (s === "ermuedet" ? `${STATUS_TEXT[s]} (${int(anzahlErmuedet)})` : STATUS_TEXT[s])}
            />
          </div>
          <div className="max-w-full overflow-x-auto">
            <Umschalter label="Format" werte={FORMATE} wert={ansicht.format} onWahl={(f) => onAnsicht({ format: f })} anzeige={(f) => FORMAT_TEXT[f]} />
          </div>
          {gefiltert && (
            <button type="button" onClick={() => onAnsicht({ stufe: "alle", status: "alle", format: "alle" })} className={cn("min-h-8 text-[13px]", TEXTLINK)}>
              Filter zurücksetzen
            </button>
          )}
        </div>
        {zeilen.length === 0 ? (
          <p className="py-8 text-[13px] text-slate-500">
            Keine Creatives für diese Auswahl.{" "}
            <button type="button" onClick={() => onAnsicht({ stufe: "alle", status: "alle", format: "alle" })} className={TEXTLINK}>
              Filter zurücksetzen
            </button>
          </p>
        ) : (
          <CreativeTabelle
            zeilen={zeilen}
            daten={daten}
            geld={geld}
            sort={{ feld: ansicht.sort, ab: ansicht.ab }}
            onSort={(feld) => onAnsicht({ sort: feld, ab: ansicht.sort === feld ? !ansicht.ab : !AUFSTEIGEND_ZUERST.includes(feld) })}
            onOeffnen={(z) => setOffenKey(z.creativeKey)}
          />
        )}
      </Abschnitt>

      <Abschnitt titel="Was funktioniert" text="Creatives der Auswahl nach Merkmal gruppiert, Ausgaben, CPA und ROAS je Gruppe, Summe durch Summe.">
        <Vergleich zeilen={zeilen} geld={geld} mitProfit={daten.mitProfit && !profitAusgeblendet} />
      </Abschnitt>

      <Abschnitt titel="Diese Woche" text="Die zehn Creatives mit den meisten Ausgaben der letzten sieben Tage, mit Rang der Vorwoche und Wochen in den Top 10.">
        <Leaderboard
          zeilen={daten.leaderboard}
          geld={geld}
          oeffenbar={(k) => daten.zeilen.some((z) => z.creativeKey === k)}
          onOeffnen={(k) => setOffenKey(k)}
        />
      </Abschnitt>

      <div className="border-b border-slate-100">
        <Aufklapper titel="Hit Rate je Woche" zusatz={daten.summe.hitRate === null ? "noch keine reife Woche" : `${pct(daten.summe.hitRate)} über die reifen Wochen`}>
          <HitRateBalken wochen={daten.hitRate} winnerAb={geld(daten.grenzen.winnerAb)} />
        </Aufklapper>
        <Aufklapper titel="So wird gerechnet" zusatz="Scores, Stufen, Schwellen">
          <Rechenweg daten={daten} geld={geld} />
        </Aufklapper>
      </div>

      <CreativePanel zeile={offen} daten={daten} geld={geld} onSchliessen={() => setOffenKey(null)} ladeVideo={ladeVideo} iteration={iteration} />
    </div>
  );
}

function Antwort({ daten, geld }: { daten: CreativeAnalyse; geld: Geld }) {
  const s = daten.summe;
  const cpaBesser = s.cpa !== null && s.cpaVorperiode !== null ? s.cpa <= s.cpaVorperiode : null;
  const reif = daten.hitRate.filter((w) => !w.offen);
  const reifGestartet = reif.reduce((a, w) => a + w.gestartet, 0);
  const reifWinner = reif.reduce((a, w) => a + w.winner, 0);
  const neben: NebenZahl[] = [
    {
      label: "Ausgaben",
      wert: geld(s.spend),
      zusatz: `${int(s.creatives)} Creatives, ${int(s.neu)} im Zeitraum gestartet. Vorperiode ${geld(s.spendVorperiode)}`,
    },
    {
      label: "Über dem Konto-CPA",
      wert: s.spend > 0 ? pct(s.teuerSpend / s.spend) : LEER,
      zusatz: `${geld(s.teuerSpend)} auf ${int(s.teuerAnzahl)} ${s.teuerAnzahl === 1 ? "Creative" : "Creatives"} ohne Kauf oder mit CPA über ${geld(s.cpa)}`,
    },
    {
      label: "CPA",
      wert: geld(s.cpa),
      zusatz: <span className={cn(cpaBesser === false && "text-red-600")}>Vorperiode {geld(s.cpaVorperiode)}</span>,
    },
    {
      label: "Hit Rate",
      wert: s.hitRate === null ? LEER : pct(s.hitRate),
      zusatz: reifGestartet ? `${int(reifWinner)} Winner aus ${int(reifGestartet)} gestarteten` : "noch keine reife Woche",
    },
  ];
  const satz =
    s.traeger === 0
      ? `Kein Creative hat die Skalierungsschwelle von ${geld(daten.grenzen.skaliertAb)} Ausgaben seit Start erreicht. Die Ausgaben verteilen sich auf Tests.`
      : `${int(s.traeger)} von ${int(s.creatives)} Creatives ${s.traeger === 1 ? "ist" : "sind"} skaliert oder Winner und ${s.traeger === 1 ? "trägt" : "tragen"} ${pct(s.anteilTraeger)} der Ausgaben.`;
  const satzMitErmuedung = s.ermuedet > 0 ? `${satz} ${int(s.ermuedet)} ${s.ermuedet === 1 ? "Creative ermüdet" : "Creatives ermüden"} gerade.` : satz;
  return (
    <DatenAntwort
      ariaLabel={s.ermuedet > 0 ? "Antwort: Anteil der Ausgaben auf tragenden Creatives und ermüdende Creatives" : "Antwort: Anteil der Ausgaben auf tragenden Creatives"}
      label="Anteil der Ausgaben auf skalierten Creatives und Winnern"
      wert={s.anteilTraeger === null ? LEER : pct(s.anteilTraeger)}
      satz={satzMitErmuedung}
      neben={neben}
    />
  );
}

function SortKopf({ feld, sort, onSort, children, rechts = true, titel }: {
  feld: SortFeld;
  sort: { feld: SortFeld; ab: boolean };
  onSort: (f: SortFeld) => void;
  children: React.ReactNode;
  rechts?: boolean;
  titel?: string;
}) {
  const aktiv = sort.feld === feld;
  return (
    <th scope="col" className={rechts ? tabelle.thZahl : tabelle.th} aria-sort={aktiv ? (sort.ab ? "descending" : "ascending") : "none"}>
      <button
        type="button"
        title={titel}
        onClick={() => onSort(feld)}
        className={cn("inline-flex min-h-10 items-center gap-1 rounded-sm hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300", aktiv && "text-slate-900")}
      >
        {children}
        {aktiv && (sort.ab ? <ArrowDown className="h-3 w-3" aria-hidden /> : <ArrowUp className="h-3 w-3" aria-hidden />)}
      </button>
    </th>
  );
}

const prozentAenderung = (x: number | null) => (x === null ? LEER : `${x > 0 ? "+" : "−"}${Math.abs(Math.round(x * 100))} %`);

/** Ermüdung in der Zeile: ein Wort in Warnfarbe, die Zahlen dahinter klein */
function ErmuedungText({ e }: { e: NonNullable<CreativeZeile["ermuedung"]> }) {
  return (
    <span className="mt-1 block text-[11px] leading-snug">
      <span className="font-medium text-amber-800">{e.stufe === "deutlich" ? "ermüdet" : "beginnt zu ermüden"}</span>
      <span className="text-slate-500"> · CTR {prozentAenderung(e.ctrVeraenderung)}{e.cpcVeraenderung !== null && `, CPC ${prozentAenderung(e.cpcVeraenderung)}`}</span>
    </span>
  );
}

function StufeText({ stufe }: { stufe: CreativeStufe }) {
  return <span className={cn("whitespace-nowrap text-[12px]", stufe === "winner" || stufe === "skaliert" ? "font-semibold text-slate-900" : "text-slate-600")}>{STUFE_LABEL[stufe]}</span>;
}

const roasText = (x: number | null) => (x === null ? LEER : x.toFixed(2).replace(".", ","));

function CreativeTabelle({ zeilen, daten, geld, sort, onSort, onOeffnen }: {
  zeilen: CreativeZeile[];
  daten: CreativeAnalyse;
  geld: Geld;
  sort: { feld: SortFeld; ab: boolean };
  onSort: (f: SortFeld) => void;
  onOeffnen: (z: CreativeZeile) => void;
}) {
  const scoreFelder = (["hook", "watch", "click", "convert", ...(daten.mitProfit ? ["profit"] : [])] as (keyof typeof SCORE_NAMEN)[]);
  return (
    <div className={cn(tabelle.huelle, "relative")}>
      <table className={tabelle.tabelle}>
        <caption className="sr-only">Creatives mit Ausgaben, Kennzahlen und Scores. Der Titel öffnet das Detail.</caption>
        <thead className={tabelle.kopf}>
          <tr>
            <th scope="col" className={cn(tabelle.th, "w-[60px]")}><span className="sr-only">Vorschau</span></th>
            <th scope="col" className={tabelle.th}>Creative</th>
            <SortKopf feld="stufe" sort={sort} onSort={onSort} rechts={false} titel="Nach Stufe sortieren, innerhalb nach Ausgaben seit Start">Stufe</SortKopf>
            <SortKopf feld="spend" sort={sort} onSort={onSort}>Ausgaben</SortKopf>
            <SortKopf feld="cpa" sort={sort} onSort={onSort}>CPA</SortKopf>
            <SortKopf feld="roas" sort={sort} onSort={onSort}>ROAS</SortKopf>
            {daten.mitProfit && <SortKopf feld="db2" sort={sort} onSort={onSort} titel="Deckungsbeitrag nach Werbekosten aus den Tagesreports">DB2</SortKopf>}
            {scoreFelder.map((f) => (
              <SortKopf key={f} feld={f} sort={sort} onSort={onSort} titel={SCORE_NAMEN[f].erklaerung}>
                {SCORE_NAMEN[f].kurz}
              </SortKopf>
            ))}
          </tr>
        </thead>
        <tbody>
          {zeilen.map((z) => (
            <tr key={z.creativeKey} className={cn(tabelle.zeile, "cursor-pointer hover:bg-slate-50")} onClick={() => onOeffnen(z)}>
              <td className="py-2 pr-3">
                <Vorschau z={z} dekorativ />
              </td>
              <td className={cn(tabelle.td, "max-w-[280px]")}>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOeffnen(z);
                  }}
                  className="line-clamp-2 min-h-6 text-left font-medium text-slate-900 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300 rounded-sm"
                >
                  {z.titel}
                </button>
                {/* Anzeigenname der Anzeige mit den meisten Ausgaben: unterscheidet Schnitte mit derselben Headline */}
                <span className={cn(tabelle.neben, "line-clamp-1 break-all")} title={z.anzeigen[0]?.name}>
                  {z.anzeigen[0]?.name}
                  {z.anzeigen.length > 1 && ` und ${z.anzeigen.length - 1} weitere`}
                </span>
                <span className={tabelle.neben}>
                  {formatName(z.format)} · seit {tag(z.ersterTag)}
                  {!z.aktiv && " · pausiert"}
                </span>
              </td>
              <td className={tabelle.td}>
                <StufeText stufe={z.stufe} />
                <span className={tabelle.neben}>{geld(z.spendGesamt)} seit Start</span>
                {z.ermuedung && <ErmuedungText e={z.ermuedung} />}
              </td>
              <td className={tabelle.tdZahl}>
                {geld(z.spend)}
                <span className={tabelle.neben}>{pct(z.spendAnteil)}</span>
              </td>
              <td className={tabelle.tdZahl}>
                {geld(z.cpa)}
                <span className={tabelle.neben}>{int(z.kaeufe)} {z.kaeufe === 1 ? "Kauf" : "Käufe"}</span>
              </td>
              <td className={tabelle.tdZahl}>{roasText(z.roas)}</td>
              {daten.mitProfit && <td className={cn(tabelle.tdZahl, z.db2 !== null && (z.db2 >= 0 ? "text-emerald-700" : "text-red-600"))}>{geld(z.db2)}</td>}
              {scoreFelder.map((f) => (
                <td key={f} className={cn(tabelle.tdZahl, "pr-3")}>
                  <ScoreZelle wert={z.scores[f]} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t border-slate-200 text-[12px] text-slate-500">
            <td />
            <td className="py-2.5 pr-4 font-medium text-slate-700" colSpan={2}>Konto gesamt, Schnitt</td>
            <td className="py-2.5 pr-4 text-right tabular-nums">{geld(daten.summe.spend)}</td>
            <td className="py-2.5 pr-4 text-right tabular-nums">{geld(daten.schnitt.cpa)}</td>
            <td className="py-2.5 pr-4 text-right tabular-nums">{roasText(daten.schnitt.roas)}</td>
            {daten.mitProfit && <td />}
            <td colSpan={scoreFelder.length} className="py-2.5 text-right">Scores: 50 ist der Durchschnitt der Kampagne</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function Rechenweg({ daten, geld }: { daten: CreativeAnalyse; geld: Geld }) {
  const g = daten.grenzen;
  return (
    <div className="max-w-[68ch] space-y-4 text-[13px] leading-relaxed text-slate-600">
      <p>
        <span className="font-medium text-slate-900">Creative.</span> Alle Anzeigen mit demselben Bild oder Video zählen als ein Creative, über Anzeigengruppen und
        Kampagnen hinweg. Wird dasselbe Video zweimal hochgeladen, vergibt Meta zwei IDs, dann erscheint es doppelt.
      </p>
      <p>
        <span className="font-medium text-slate-900">Scores.</span> Jeder Score ist ein Perzentil von 1 bis 100 innerhalb der Kampagne mit den meisten Ausgaben des
        Creatives. Hat die Kampagne für eine Kennzahl weniger als drei Werte, zählt für diese Kennzahl das ganze Konto. 50 heißt Durchschnitt. Bewertet wird ab{" "}
        {geld(g.mindestSpend)} Ausgaben im Zeitraum. Farbe tragen nur die Ränder: ab 80 grün, unter 20 rot.
      </p>
      <ul className="space-y-1 pl-4">
        {Object.values(SCORE_NAMEN).map((s) => (
          <li key={s.kurz} className="list-disc">
            <span className="font-medium text-slate-800">{s.name}:</span> {s.erklaerung}
          </li>
        ))}
      </ul>
      <p>
        <span className="font-medium text-slate-900">Stufen.</span> Gemessen an den Ausgaben seit dem ersten Tag, relativ zum Konto (Median der Creatives der letzten
        180 Tage: {geld(g.medianSpend)}). Im Test bis {geld(g.skaliertAb)}, skaliert ab {geld(g.skaliertAb)}, Winner ab {geld(g.winnerAb)} (10 × Median, mindestens
        500). Neu heißt jünger als sieben Tage.
      </p>
      <p>
        <span className="font-medium text-slate-900">Über dem Konto-CPA.</span> Ausgaben auf Creatives mit mindestens {geld(g.mindestSpend)} im Zeitraum, die keinen
        Kauf haben oder deren CPA über dem CPA des ganzen Kontos liegt.
      </p>
      <p>
        <span className="font-medium text-slate-900">Ermüdung.</span> Ein aktives Creative, das seit mindestens 14 Tagen läuft und in den letzten
        sieben Tagen mindestens {geld(100)} ausgegeben hat, ermüdet, wenn seine Link-CTR um mindestens 20 % unter die sieben Tage davor fällt und der CPC um
        mindestens 20 % steigt. Beginnend heißt: die CTR fällt so, der CPC hält aber noch, weil günstigere Impressionen den Verlust auffangen. Slack meldet
        nur die erste Stufe.
      </p>
      <p>
        <span className="font-medium text-slate-900">Hit Rate.</span> Winner geteilt durch die in einer Woche gestarteten Creatives. Wochen jünger als 28 Tage sind
        offen, weil ihre Creatives noch Zeit haben, Winner zu werden. Wochen vor dem Importstart fehlen.
      </p>
      <p>
        <span className="font-medium text-slate-900">Kennzahlen.</span> Hook Rate = 3-Sekunden-Views ÷ Impressionen, Hold Rate = ThruPlays ÷ 3-Sekunden-Views, Retention
        nach 1 s aus Metas Wiedergabekurve. Kontoschnitte immer Summe durch Summe über alle Creatives, nie als Mittel von Quoten.
      </p>
    </div>
  );
}
