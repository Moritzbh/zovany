"use client";

/**
 * HISTORIE: „Was lief im Quartal, und was davon hat verkauft?“ Fläche Galerie: wiedererkennen statt erinnern.
 *
 * Aufbau nach APP-STRUKTUR-DOKTRIN Teil B:
 * 1. Antwort: fünf Kennzahlen des Quartals, ROAS als Hauptzahl. Herkunft der Zahlen einmal darunter.
 * 2. Aufschlüsselung: nach Kampagne, dann die besten Anzeigen als Galerie mit großen Vorschauen (umschaltbar auf
 *    Funnel je Anzeige oder Tabelle, gruppierbar nach Kampagne oder Zielseite, zwei nebeneinander vergleichen),
 *    dann nach Monat.
 * 3. Detail auf Anforderung: Seitenpanel je Anzeige mit dem kompletten Funnel als Bildstrecke (Anzeige, Zielseite,
 *    Warenkorb, Checkout, Kauf), Vorschau, Angaben, Texten und Links.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Camera, ChevronLeft, ChevronRight, ExternalLink, Loader2, RefreshCw, X } from "lucide-react";
import { toast } from "sonner";
import { Abschnitt, Hinweis, Kennzahlen, tabelle } from "@/components/app/baukasten";
import { Umschalter } from "@/components/features/werkzeuge/zustaende";
import { SkalenBalken } from "@/components/flaeche/skalen-balken";
import { SeitenKopf } from "@/components/layout/seiten-kopf";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import {
  standardQuartal,
  waehlbareQuartale,
  type HistorieAnzeige,
  type HistorieAuswertung,
  type HistorieKennzahlen,
  type HistorieSeitenBild,
} from "@/types/historie";
import { FunnelStrecke, seitenTyp, streckeLueckenhaft, zielPfad } from "./funnel-strecke";

// ── Formatierung ─────────────────────────────────────────────────────────────

function geld(v: number | null, waehrung: string, stellen = 2): string {
  if (v === null) return "k. A.";
  return new Intl.NumberFormat("de-DE", {
    style: "currency",
    currency: waehrung,
    minimumFractionDigits: stellen,
    maximumFractionDigits: stellen,
  }).format(v);
}
const zahl = (v: number | null, stellen = 0) =>
  v === null
    ? "k. A."
    : new Intl.NumberFormat("de-DE", {
        minimumFractionDigits: stellen,
        maximumFractionDigits: stellen,
      }).format(v);
const prozent = (v: number | null, stellen = 2) => (v === null ? "k. A." : `${zahl(v, stellen)} %`);
const datum = (d: string | null) => (d ? `${d.slice(8, 10)}.${d.slice(5, 7)}.` : "k. A.");
const quartalLabel = (q: string) => q.replace(/^(\d{4})-Q(\d)$/, "Q$2 $1");
const MONATE = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];

/** Wertungsfarbe nur am ROAS, der Zahl, an der entschieden wird. */
function roasKlasse(r: number | null): string {
  if (r === null) return "text-slate-400";
  return r >= 1 ? "text-emerald-700" : "text-red-600";
}

const FORMAT: Record<HistorieAnzeige["format"], string> = {
  video: "Video",
  bild: "Bild",
  karussell: "Karussell",
  unbekannt: "Format unbekannt",
};

const ANSICHTEN = ["Galerie", "Funnel", "Tabelle"] as const;
type Ansicht = (typeof ANSICHTEN)[number];
const GRUPPEN = ["Rang", "Kampagne", "Zielseite"] as const;
type Gruppe = (typeof GRUPPEN)[number];

// ── Seite ────────────────────────────────────────────────────────────────────

export function HistorieAnsicht({
  brandId,
  brandName,
  kopf = true,
}: {
  brandId: string;
  brandName?: string;
  /** false, wenn die Ansicht in eine Seite mit eigenem Titel eingebettet ist (alte Kundenseite) */
  kopf?: boolean;
}) {
  const quartale = useMemo(() => waehlbareQuartale(), []);
  const [quartal, setQuartal] = useState(standardQuartal());
  const [daten, setDaten] = useState<HistorieAuswertung | null>(null);
  const [laedt, setLaedt] = useState(true);
  const [fehler, setFehler] = useState<string | null>(null);
  const [offen, setOffen] = useState<number | null>(null);
  /** Screenshots der Zielseiten je Anzeige; wächst, wenn im Seitenpanel einer aufgenommen wird */
  const [bilder, setBilder] = useState<Record<string, HistorieSeitenBild>>({});

  const laden = useCallback(
    async (neu = false) => {
      setLaedt(true);
      setFehler(null);
      try {
        const res = await fetch(`/api/clients/${brandId}/historie?quartal=${quartal}${neu ? "&neu=1" : ""}`);
        const body = await res.json();
        if (!res.ok) throw new Error(body.error ?? "Laden fehlgeschlagen");
        const d = body as HistorieAuswertung;
        setDaten(d);
        setBilder(d.seitenBilder ?? {});
      } catch (err) {
        setDaten(null);
        setFehler(err instanceof Error ? err.message : "Laden fehlgeschlagen");
      } finally {
        setLaedt(false);
      }
    },
    [brandId, quartal],
  );

  useEffect(() => {
    setOffen(null);
    laden();
  }, [laden]);

  /** Neuer Screenshot gilt für alle Anzeigen mit derselben Zielseite */
  const bildGespeichert = useCallback(
    (zielUrl: string, bild: HistorieSeitenBild) => {
      const pfad = zielPfad(zielUrl);
      setBilder((b) => {
        const neu = { ...b };
        for (const a of daten?.topAnzeigen ?? []) if (zielPfad(a.zielUrl) === pfad) neu[a.id] = bild;
        return neu;
      });
    },
    [daten],
  );

  const auswahl = (
    <select
      aria-label="Quartal"
      value={quartal}
      onChange={(e) => setQuartal(e.target.value)}
      className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-[14px] font-semibold text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
    >
      {quartale.map((q) => (
        <option key={q} value={q}>
          {quartalLabel(q)}
        </option>
      ))}
    </select>
  );
  const neuLesen = (
    <Button variant="outline" size="sm" className="h-9" onClick={() => laden(true)} disabled={laedt || !daten}>
      <RefreshCw className={cn(laedt && daten && "animate-spin motion-reduce:animate-none")} aria-hidden />
      Neu von Meta lesen
    </Button>
  );

  return (
    <div>
      {kopf ? (
        <SeitenKopf
          titel="Historie"
          text={
            <>
              Was im Quartal lief und was davon verkauft hat
              {brandName ? <>, aus dem Meta-Werbekonto von {brandName}</> : null}.
            </>
          }
          aktionen={
            <>
              {auswahl}
              {neuLesen}
            </>
          }
        />
      ) : (
        <div className="mb-8 flex justify-end gap-2">
          {auswahl}
          {neuLesen}
        </div>
      )}

      {laedt && !daten && (
        <div className="flex items-center gap-2 py-16 text-[13px] text-slate-500" role="status">
          <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />
          Lese {quartalLabel(quartal)} aus dem Werbekonto. Das dauert rund 15 Sekunden.
        </div>
      )}

      {fehler && !laedt && (
        <div className="space-y-2 py-10">
          <Hinweis ton="fehler">{fehler}</Hinweis>
          <button
            onClick={() => laden()}
            className="text-[13px] font-medium text-slate-900 underline decoration-slate-300 underline-offset-2 hover:decoration-slate-600"
          >
            Neu laden
          </button>
        </div>
      )}

      {daten && daten.gesamt.ausgaben === 0 && !laedt && (
        <p className="py-16 text-[14px] text-slate-500">In {quartalLabel(daten.quartal)} hat das Konto nichts ausgegeben. Wähl oben ein anderes Quartal.</p>
      )}

      {daten && daten.gesamt.ausgaben > 0 && (
        <div className={cn("space-y-10 transition-opacity motion-reduce:transition-none", laedt && "opacity-50")} aria-busy={laedt}>
          <Antwort d={daten} />
          <Kampagnen d={daten} />
          <TopAnzeigen d={daten} bilder={bilder} onOeffnen={setOffen} />
          <Monate d={daten} />
          <AnzeigeDetail d={daten} bilder={bilder} brandId={brandId} onBild={bildGespeichert} index={offen} onIndex={setOffen} />
        </div>
      )}
    </div>
  );
}

// ── 1. Antwort ───────────────────────────────────────────────────────────────

function Antwort({ d }: { d: HistorieAuswertung }) {
  const g = d.gesamt;
  const w = d.waehrung;
  const fenster = [...new Set(d.kampagnen.map((k) => k.attribution).filter(Boolean))];
  return (
    <div className="@container space-y-5">
      <Kennzahlen
        werte={[
          {
            label: `ROAS, ${quartalLabel(d.quartal)}`,
            wert: zahl(g.roas, 2),
            haupt: true,
            ton: g.roas === null ? "neutral" : g.roas >= 1 ? "gut" : "schlecht",
            zusatz: "Umsatz je Euro Werbung",
          },
          { label: "Umsatz", wert: geld(g.umsatz, w, 0) },
          { label: "Ausgaben", wert: geld(g.ausgaben, w, 0) },
          {
            label: "Käufe",
            wert: zahl(g.kaeufe),
            zusatz: `davon ${zahl(g.kaeufeKlick)} nach Klick`,
          },
          { label: "Kosten je Kauf", wert: geld(g.kostenJeKauf, w) },
        ]}
      />
      <Hinweis>
        Quelle: Meta-Werbekonto {d.konto.name ?? d.konto.id}, {datum(d.von)}
        {d.von.slice(0, 4)} bis {datum(d.bis)}
        {d.bis.slice(0, 4)}. Käufe und Umsatz so, wie Meta sie meldet
        {fenster.length === 1 ? <> (Attribution {fenster[0]})</> : fenster.length > 1 ? <> (Attributionsfenster je Kampagne beim Überfahren des Namens)</> : null}. Gelesen{" "}
        {new Date(d.gelesenAm).toLocaleString("de-DE", {
          dateStyle: "short",
          timeStyle: "short",
        })}
        .
      </Hinweis>
      <details className="group text-[13px]">
        <summary className="inline-flex min-h-8 cursor-pointer list-none items-center gap-1 rounded-sm font-medium text-slate-600 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 [&::-webkit-details-marker]:hidden">
          <ChevronRight className="h-3.5 w-3.5 transition-transform group-open:rotate-90 motion-reduce:transition-none" aria-hidden />
          Funnel und Reichweite des Quartals
        </summary>
        <div className="mt-4 space-y-2">
          <FunnelRaster stufen={funnelAus(g)} />
          <Hinweis>
            CPM {geld(g.cpm, w)} · Link-CTR {prozent(g.linkCtr)} · CPC {geld(g.cpc, w)} · Reichweite {zahl(g.reichweite)} Personen
          </Hinweis>
        </div>
      </details>
    </div>
  );
}


function funnelAus(g: HistorieKennzahlen): { label: string; wert: number }[] {
  return [
    { label: "Impressionen", wert: g.impressionen },
    { label: "Link-Klicks", wert: g.linkKlicks },
    { label: "Landingpage", wert: g.landingpageAufrufe },
    { label: "Warenkorb", wert: g.warenkorb },
    { label: "Checkout", wert: g.checkout },
    { label: "Käufe", wert: g.kaeufe },
  ];
}

/**
 * Funnel als Raster: Wert groß, Anteil der Vorstufe klein. Mehr Ereignisse als in der Vorstufe heißt,
 * dass Meta die Vorstufe lückenhaft erfasst hat: dann keine Quote, sondern ein Hinweis.
 */
function FunnelRaster({ stufen }: { stufen: { label: string; wert: number }[] }) {
  const luecke = stufen.some((s, i) => i > 0 && s.wert > stufen[i - 1].wert);
  return (
    <div className="@container">
      <ol className="grid grid-cols-3 gap-px overflow-hidden rounded-xl border border-slate-100 bg-slate-100 @xl:grid-cols-6">
        {stufen.map((s, i) => {
          const vor = i > 0 ? stufen[i - 1].wert : 0;
          const quote = i === 0 ? null : s.wert > vor ? "lueckenhaft" : vor > 0 ? (s.wert / vor) * 100 : null;
          return (
            <li key={s.label} className="bg-white px-3 py-2">
              <span className="block text-[11px] text-slate-500">{s.label}</span>
              <span className="block text-[15px] font-semibold tabular-nums text-slate-900">{zahl(s.wert)}</span>
              <span className="block text-[11px] tabular-nums text-slate-400">
                {quote === null ? " " : quote === "lueckenhaft" ? "Vorstufe lückenhaft" : `${zahl(quote, quote < 10 ? 1 : 0)} %`}
              </span>
            </li>
          );
        })}
      </ol>
      <p className="mt-1.5 text-[11px] text-slate-400">
        Prozent = Anteil der Vorstufe.
        {luecke && " Meta hat mehr Käufe als Checkouts gezählt, der Checkout ist lückenhaft erfasst."}
      </p>
    </div>
  );
}

// ── 2. Aufschlüsselung: Kampagnen ────────────────────────────────────────────

function Kampagnen({ d }: { d: HistorieAuswertung }) {
  const w = d.waehrung;
  const summe = d.gesamt.ausgaben || 1;
  return (
    <Abschnitt titel="Nach Kampagne" text={`${d.kampagnen.length} Kampagnen mit Ausgaben, nach Ausgaben sortiert.`}>
      <div className={cn("@container", tabelle.huelle)}>
        <table className={tabelle.tabelle}>
          <thead>
            <tr className={tabelle.kopf}>
              <th className={tabelle.th}>Kampagne</th>
              <th className={cn(tabelle.thZahl, "hidden @lg:table-cell")}>Ausgaben</th>
              <th className={tabelle.thZahl}>Käufe</th>
              <th className={cn(tabelle.thZahl, "hidden @2xl:table-cell")}>Umsatz</th>
              <th className={tabelle.thZahl}>ROAS</th>
              <th className={cn(tabelle.thZahl, "pr-0")}>Je Kauf</th>
            </tr>
          </thead>
          <tbody>
            {d.kampagnen.map((k) => (
              <tr key={k.id} className={tabelle.zeile}>
                <td className={tabelle.td}>
                  <span className="font-medium text-slate-900" title={k.attribution ? `Attribution: ${k.attribution}` : undefined}>
                    {k.name}
                  </span>
                  <span className={tabelle.neben}>
                    {datum(k.ersterTag)} bis {datum(k.letzterTag)} · {k.tageMitAusgaben} Tage
                    {k.budgetJeTag !== null ? ` · ${geld(k.budgetJeTag, w, 0)}/Tag${k.budgetArt ? ` ${k.budgetArt}` : ""}` : ""} · {k.anzahlAnzeigen} Anzeigen
                  </span>
                </td>
                <td className={cn(tabelle.tdZahl, "hidden @lg:table-cell")}>
                  {geld(k.werte.ausgaben, w, 0)}
                  <span className={tabelle.neben}>{zahl((k.werte.ausgaben / summe) * 100)} %</span>
                </td>
                <td className={tabelle.tdZahl}>
                  {zahl(k.werte.kaeufe)}
                  {k.werte.kaeufe > 0 && <span className={tabelle.neben}>{zahl(k.werte.kaeufeKlick)} Klick</span>}
                </td>
                <td className={cn(tabelle.tdZahl, "hidden @2xl:table-cell")}>{geld(k.werte.umsatz, w, 0)}</td>
                <td className={cn(tabelle.tdZahl, "font-semibold", roasKlasse(k.werte.roas))}>{zahl(k.werte.roas, 2)}</td>
                <td className={cn(tabelle.tdZahl, "pr-0")}>{geld(k.werte.kostenJeKauf, w)}</td>
              </tr>
            ))}
            <tr className={tabelle.summe}>
              <td className={cn(tabelle.td, "font-semibold text-slate-900")}>Gesamt</td>
              <td className={cn(tabelle.tdZahl, "hidden @lg:table-cell")}>{geld(d.gesamt.ausgaben, w, 0)}</td>
              <td className={tabelle.tdZahl}>{zahl(d.gesamt.kaeufe)}</td>
              <td className={cn(tabelle.tdZahl, "hidden @2xl:table-cell")}>{geld(d.gesamt.umsatz, w, 0)}</td>
              <td className={cn(tabelle.tdZahl, roasKlasse(d.gesamt.roas))}>{zahl(d.gesamt.roas, 2)}</td>
              <td className={cn(tabelle.tdZahl, "pr-0")}>{geld(d.gesamt.kostenJeKauf, w)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </Abschnitt>
  );
}

// ── 2. Aufschlüsselung: beste Anzeigen als Galerie ───────────────────────────

function summe(liste: HistorieAnzeige[]) {
  const ausgaben = liste.reduce((s, a) => s + a.werte.ausgaben, 0);
  const umsatz = liste.reduce((s, a) => s + a.werte.umsatz, 0);
  const kaeufe = liste.reduce((s, a) => s + a.werte.kaeufe, 0);
  return { kaeufe, roas: ausgaben > 0 ? umsatz / ausgaben : null, kostenJeKauf: kaeufe > 0 ? ausgaben / kaeufe : null };
}

function TopAnzeigen({ d, bilder, onOeffnen }: { d: HistorieAuswertung; bilder: Record<string, HistorieSeitenBild>; onOeffnen: (i: number) => void }) {
  const w = d.waehrung;
  const [ansicht, setAnsicht] = useState<Ansicht>("Galerie");
  const [gruppe, setGruppe] = useState<Gruppe>("Rang");
  const [aufgeklappt, setAufgeklappt] = useState<Set<string>>(new Set());
  const [gewaehlt, setGewaehlt] = useState<string[]>([]);
  const [vergleich, setVergleich] = useState(false);

  if (d.topAnzeigen.length === 0) {
    return (
      <Abschnitt titel="Beste Anzeigen">
        <p className="text-[13px] text-slate-500">
          Keine Anzeige mit Kauf in diesem Zeitraum. {d.anzeigenGesamt > 0 && `${d.anzeigenGesamt} Anzeigen liefen ohne Kauf.`}
        </p>
      </Abschnitt>
    );
  }

  // Gemeinsame Skala für alle Karten: bis knapp über den besten ROAS, mindestens bis 1
  const maxRoas = Math.max(1, ...d.topAnzeigen.map((a) => a.werte.roas ?? 0)) * 1.05;
  const schluessel = (a: HistorieAnzeige) => (gruppe === "Kampagne" ? a.kampagne || "Ohne Kampagne" : gruppe === "Zielseite" ? (zielPfad(a.zielUrl) ?? "Ohne Zielseite") : "");
  const gruppen: { name: string; liste: HistorieAnzeige[] }[] = [];
  for (const a of d.topAnzeigen) {
    const k = schluessel(a);
    const g = gruppen.find((x) => x.name === k);
    if (g) g.liste.push(a);
    else gruppen.push({ name: k, liste: [a] });
  }
  const oeffnen = (a: HistorieAnzeige) => onOeffnen(d.topAnzeigen.findIndex((x) => x.id === a.id));
  const umschalten = (id: string) =>
    setAufgeklappt((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const waehlen = (id: string, an: boolean) => setGewaehlt((g) => (an ? [...g, id].slice(-2) : g.filter((x) => x !== id)));

  return (
    <Abschnitt
      titel={`Beste ${d.topAnzeigen.length} Anzeigen`}
      text={
        <>
          Nach Käufen, bei Gleichstand nach Kosten je Kauf. {d.anzeigenMitKauf} von {d.anzeigenGesamt} Anzeigen hatten mindestens einen Kauf. Bild öffnet Vorschau, Funnel und
          Texte.
        </>
      }
    >
      <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-2">
        <Umschalter label="Ansicht" werte={ANSICHTEN} wert={ansicht} onWahl={setAnsicht} />
        {ansicht !== "Tabelle" && (
          <span className="inline-flex items-center gap-2">
            <span className="text-[12px] text-slate-500">Gruppieren</span>
            <Umschalter label="Gruppieren" werte={GRUPPEN} wert={gruppe} onWahl={setGruppe} />
          </span>
        )}
      </div>

      {ansicht === "Tabelle" ? (
        <TopTabelle d={d} onOeffnen={onOeffnen} />
      ) : (
        <div className="space-y-8">
          {gruppen.map((g) => {
            const s = summe(g.liste);
            return (
              <section key={g.name || "alle"} aria-label={g.name || undefined}>
                {g.name && (
                  <header className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-slate-200 pb-2">
                    <h3 className="min-w-0 break-words text-[15px] font-medium text-slate-900">{g.name}</h3>
                    <span className="text-[12px] text-slate-500">
                      {g.liste.length} {g.liste.length === 1 ? "Anzeige" : "Anzeigen"} · {zahl(s.kaeufe)} Käufe · {geld(s.kostenJeKauf, w)} je Kauf
                    </span>
                    <span className={cn("zahl ml-auto text-[13px] font-medium", roasKlasse(s.roas))}>ROAS {zahl(s.roas, 2)}</span>
                  </header>
                )}
                <div className={cn("grid gap-x-4 gap-y-6", ansicht === "Funnel" ? "grid-cols-1" : "grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(200px,1fr))]")}>
                  {g.liste.map((a) => (
                    <AnzeigeKarte
                      key={a.id}
                      a={a}
                      waehrung={w}
                      maxRoas={maxRoas}
                      offen={ansicht === "Funnel" || aufgeklappt.has(a.id)}
                      funnelAnsicht={ansicht === "Funnel"}
                      bild={bilder[a.id]}
                      gewaehlt={gewaehlt.includes(a.id)}
                      gedimmt={gewaehlt.length >= 2 && !gewaehlt.includes(a.id)}
                      onOeffnen={() => oeffnen(a)}
                      onFunnel={() => umschalten(a.id)}
                      onWaehlen={(an) => waehlen(a.id, an)}
                    />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {gewaehlt.length > 0 && ansicht !== "Tabelle" && (
        <div className="sticky bottom-3 z-10 mx-auto mt-6 flex w-max max-w-full items-center gap-3 rounded-xl bg-slate-900 py-2 pl-4 pr-2 text-[13px] text-white shadow-lg" role="region" aria-label="Vergleich">
          <span aria-live="polite">{gewaehlt.length} von 2 gewählt</span>
          <Button size="sm" variant="outline" className="border-white bg-white text-slate-900 hover:bg-slate-100" disabled={gewaehlt.length < 2} onClick={() => setVergleich(true)}>
            Nebeneinander vergleichen
          </Button>
          <Button size="icon-sm" variant="ghost" className="size-9 text-white hover:bg-white/10 hover:text-white" aria-label="Auswahl leeren" onClick={() => setGewaehlt([])}>
            <X />
          </Button>
        </div>
      )}
      <Vergleich
        offen={vergleich}
        onSchliessen={() => setVergleich(false)}
        liste={gewaehlt.map((id) => d.topAnzeigen.find((a) => a.id === id)).filter((a): a is HistorieAnzeige => !!a)}
        d={d}
      />
    </Abschnitt>
  );
}

function AnzeigeKarte({
  a,
  waehrung: w,
  maxRoas,
  offen,
  funnelAnsicht,
  bild,
  gewaehlt,
  gedimmt,
  onOeffnen,
  onFunnel,
  onWaehlen,
}: {
  a: HistorieAnzeige;
  waehrung: string;
  maxRoas: number;
  offen: boolean;
  funnelAnsicht: boolean;
  bild?: HistorieSeitenBild;
  gewaehlt: boolean;
  gedimmt: boolean;
  onOeffnen: () => void;
  onFunnel: () => void;
  onWaehlen: (an: boolean) => void;
}) {
  const roas = a.werte.roas;
  const pfad = ["Zielseite", "Warenkorb", "Checkout", "Kauf"].join(", ");
  return (
    <article
      className={cn(
        "min-w-0 transition-opacity motion-reduce:transition-none",
        gedimmt && "opacity-40",
        offen && "col-span-full grid grid-cols-1 items-start gap-4 border-b border-slate-200 pb-5 sm:grid-cols-[200px_minmax(0,1fr)] sm:gap-6",
      )}
    >
      <div className={cn("relative flex min-w-0 flex-col gap-2", offen && "max-w-[260px] sm:max-w-none")}>
        <label className="absolute right-2 top-2 z-10 flex min-h-8 cursor-pointer items-center gap-1.5 rounded-md bg-black/55 px-2 text-[11px] text-white has-[:disabled]:cursor-default">
          <input
            type="checkbox"
            checked={gewaehlt}
            disabled={gedimmt}
            onChange={(e) => onWaehlen(e.target.checked)}
            className="size-3.5 accent-white"
          />
          Vergleichen
        </label>
        <button
          type="button"
          onClick={onOeffnen}
          aria-label={`${a.name} öffnen`}
          className="block w-full overflow-hidden rounded-xl bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
        >
          <Vorschaubild a={a} className="aspect-[4/5] w-full" />
        </button>
        <SkalenBalken
          wert={roas}
          max={maxRoas}
          marke={1}
          ton={roas === null ? "leise" : roas >= 1 ? "gut" : "schlecht"}
          text={zahl(roas, 2)}
          label={`ROAS ${zahl(roas, 2)}, Linie bei ROAS 1`}
        />
        <h3 className="text-[13px] font-medium leading-snug text-slate-900">
          <button type="button" onClick={onOeffnen} title={a.name} className="line-clamp-2 text-left hover:underline focus-visible:underline focus-visible:outline-none">
            <span className="zahl mr-1.5 text-[12px] font-normal text-slate-500">{a.rang}</span>
            {a.name}
          </button>
        </h3>
        <p className="text-[11.5px] text-slate-500">
          <span className="zahl">{zahl(a.werte.kaeufe)}</span> Käufe · <span className="zahl">{geld(a.werte.kostenJeKauf, w)}</span> je Kauf · {FORMAT[a.format]}
        </p>
        {!funnelAnsicht && (
          <button
            type="button"
            onClick={onFunnel}
            aria-expanded={offen}
            className="flex min-h-10 items-start gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-left text-[12px] font-medium text-slate-900 hover:border-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
          >
            {offen ? <ChevronLeft className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden /> : <ChevronRight className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />}
            <span className="flex min-w-0 flex-col">
              {offen ? "Funnel zuklappen" : "Funnel ansehen"}
              <small className="truncate text-[11px] font-normal text-slate-500">{pfad}</small>
            </span>
          </button>
        )}
      </div>
      {offen && (
        <div className="min-w-0">
          <FunnelStrecke a={a} groesse="klein" bild={bild} />
          <p className="mt-1 text-[11px] text-slate-500">
            {zielPfad(a.zielUrl) ?? "Zielseite unbekannt"}
            {streckeLueckenhaft(a) ? ". Meta hat eine Stufe lückenhaft erfasst, dort steht keine Quote." : ""}
          </p>
        </div>
      )}
    </article>
  );
}

function Vorschaubild({ a, className }: { a: HistorieAnzeige; className?: string }) {
  const [kaputt, setKaputt] = useState(false);
  if (!a.vorschauBild || kaputt) {
    return (
      <span className={cn("flex items-center justify-center bg-slate-200 text-[12px] text-slate-500", className)} aria-hidden>
        {FORMAT[a.format]}, kein Bild von Meta
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={a.vorschauBild} alt="" loading="lazy" onError={() => setKaputt(true)} className={cn("bg-slate-200 object-cover", className)} />
  );
}

function TopTabelle({ d, onOeffnen }: { d: HistorieAuswertung; onOeffnen: (i: number) => void }) {
  const w = d.waehrung;
  return (
    <div className={cn("@container", tabelle.huelle)}>
      <table className={tabelle.tabelle}>
        <thead>
          <tr className={tabelle.kopf}>
            <th className={cn(tabelle.thZahl, "w-8 pr-3")}>
              <span className="sr-only">Rang</span>#
            </th>
            <th className={tabelle.th}>Anzeige</th>
            <th className={tabelle.thZahl}>Käufe</th>
            <th className={tabelle.thZahl}>Je Kauf</th>
            <th className={tabelle.thZahl}>ROAS</th>
            <th className={cn(tabelle.thZahl, "hidden @xl:table-cell")}>Ausgaben</th>
            <th className="hidden w-6 @md:table-cell" aria-hidden />
          </tr>
        </thead>
        <tbody>
          {d.topAnzeigen.map((a, i) => (
            <tr key={a.id} onClick={() => onOeffnen(i)} className={cn(tabelle.zeile, "cursor-pointer align-middle transition-colors hover:bg-slate-100")}>
              <td className={cn(tabelle.tdZahl, "pr-3 text-slate-400")}>{a.rang}</td>
              <td className={cn(tabelle.td, "py-2")}>
                <div className="flex min-w-0 items-center gap-3">
                  <span className="hidden shrink-0 overflow-hidden rounded-md @sm:block">
                    <Vorschaubild a={a} className="h-12 w-10 text-[0px]" />
                  </span>
                  <div className="min-w-0">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onOeffnen(i);
                      }}
                      title={a.name}
                      className="line-clamp-2 text-left font-medium text-slate-900 hover:underline focus:outline-none focus-visible:underline"
                    >
                      {a.name}
                    </button>
                    <span className={cn(tabelle.neben, "line-clamp-1 break-words")}>
                      {FORMAT[a.format]} · {datum(a.ersterTag)} bis {datum(a.letzterTag)} · {a.kampagne}
                    </span>
                  </div>
                </div>
              </td>
              <td className={tabelle.tdZahl}>{zahl(a.werte.kaeufe)}</td>
              <td className={tabelle.tdZahl}>{geld(a.werte.kostenJeKauf, w)}</td>
              <td className={cn(tabelle.tdZahl, "font-semibold", roasKlasse(a.werte.roas))}>{zahl(a.werte.roas, 2)}</td>
              <td className={cn(tabelle.tdZahl, "hidden @xl:table-cell")}>{geld(a.werte.ausgaben, w, 0)}</td>
              <td className="hidden py-2 text-slate-300 @md:table-cell">
                <ChevronRight className="h-4 w-4" aria-hidden />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Zwei Anzeigen nebeneinander; grün ist der bessere Wert je Zeile, Ausgaben werden nicht gewertet. */
function Vergleich({ offen, onSchliessen, liste, d }: { offen: boolean; onSchliessen: () => void; liste: HistorieAnzeige[]; d: HistorieAuswertung }) {
  const w = d.waehrung;
  const zeilen: [string, (a: HistorieAnzeige) => number | null, (v: number) => string, 1 | -1 | null][] = [
    ["ROAS", (a) => a.werte.roas, (v) => zahl(v, 2), 1],
    ["Käufe", (a) => a.werte.kaeufe, (v) => zahl(v), 1],
    ["Kosten je Kauf", (a) => a.werte.kostenJeKauf, (v) => geld(v, w), -1],
    ["Umsatz", (a) => a.werte.umsatz, (v) => geld(v, w, 0), 1],
    ["Ausgaben", (a) => a.werte.ausgaben, (v) => geld(v, w, 0), null],
    ["Link-CTR", (a) => a.werte.linkCtr, (v) => prozent(v), 1],
    ["Warenkorb je Landingpage-Aufruf", (a) => (a.werte.landingpageAufrufe > 0 ? (a.werte.warenkorb / a.werte.landingpageAufrufe) * 100 : null), (v) => prozent(v, 1), 1],
    ["Kauf je Link-Klick", (a) => (a.werte.linkKlicks > 0 ? (a.werte.kaeufe / a.werte.linkKlicks) * 100 : null), (v) => prozent(v), 1],
  ];
  return (
    <Sheet open={offen && liste.length === 2} onOpenChange={(o) => !o && onSchliessen()}>
      <SheetContent side="right" showCloseButton={false} data-flaeche="galerie" className="gap-0 bg-white p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-2xl">
        <header className="flex items-center gap-2 border-b border-slate-200 py-2 pl-5 pr-2">
          <div className="min-w-0 flex-1">
            <SheetTitle className="text-base font-semibold text-slate-900">Nebeneinander</SheetTitle>
            <SheetDescription className="text-xs text-slate-500">{quartalLabel(d.quartal)}</SheetDescription>
          </div>
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Schließen" onClick={onSchliessen} className="size-11 sm:size-9">
            <X />
          </Button>
        </header>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
          <div className="grid grid-cols-2 gap-4">
            {liste.map((a) => (
              <div key={a.id} className="min-w-0">
                <span className="block overflow-hidden rounded-xl bg-slate-200">
                  <Vorschaubild a={a} className="aspect-[4/5] w-full" />
                </span>
                <h3 className="mt-2 text-[13px] font-medium text-slate-900">{a.name}</h3>
                <p className="text-[11.5px] text-slate-500">
                  Rang {a.rang} · {seitenTyp(a.zielUrl)}
                </p>
              </div>
            ))}
          </div>
          <table className="w-full text-[13px]">
            <tbody>
              {zeilen.map(([label, holen, fmt, richtung]) => {
                const werte = liste.map(holen);
                let besser = -1;
                if (richtung && werte.every((v) => v !== null) && werte[0] !== werte[1]) {
                  const [x, y] = werte as number[];
                  besser = richtung > 0 ? (x > y ? 0 : 1) : x < y ? 0 : 1;
                }
                return (
                  <tr key={label} className="border-b border-slate-200">
                    <th className="py-2 pr-3 text-left text-[12px] font-medium text-slate-500">{label}</th>
                    {werte.map((v, i) => (
                      <td key={i} className={cn("zahl py-2 text-right", i === besser ? "font-semibold text-emerald-700" : "text-slate-900")}>
                        {v === null ? "keiner" : fmt(v)}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="text-[12px] text-slate-500">Grün ist der bessere Wert je Zeile. Ausgaben werden nicht gewertet.</p>
        </div>
      </SheetContent>
    </Sheet>
  );
}

// ── 2. Aufschlüsselung: Monate ───────────────────────────────────────────────

function Monate({ d }: { d: HistorieAuswertung }) {
  if (d.monate.length < 2) return null;
  const w = d.waehrung;
  return (
    <Abschnitt titel="Nach Monat">
      <div className={cn("@container", tabelle.huelle)}>
        <table className={tabelle.tabelle}>
          <thead>
            <tr className={tabelle.kopf}>
              <th className={tabelle.th}>Monat</th>
              <th className={cn(tabelle.thZahl, "hidden @lg:table-cell")}>Ausgaben</th>
              <th className={tabelle.thZahl}>Käufe</th>
              <th className={cn(tabelle.thZahl, "hidden @2xl:table-cell")}>Umsatz</th>
              <th className={tabelle.thZahl}>ROAS</th>
              <th className={cn(tabelle.thZahl, "pr-0")}>Je Kauf</th>
            </tr>
          </thead>
          <tbody>
            {d.monate.map((m) => (
              <tr key={m.monat} className={tabelle.zeile}>
                <td className={tabelle.td}>{MONATE[Number(m.monat.slice(5, 7)) - 1]}</td>
                <td className={cn(tabelle.tdZahl, "hidden @lg:table-cell")}>{geld(m.werte.ausgaben, w, 0)}</td>
                <td className={tabelle.tdZahl}>{zahl(m.werte.kaeufe)}</td>
                <td className={cn(tabelle.tdZahl, "hidden @2xl:table-cell")}>{geld(m.werte.umsatz, w, 0)}</td>
                <td className={cn(tabelle.tdZahl, "font-semibold", roasKlasse(m.werte.roas))}>{zahl(m.werte.roas, 2)}</td>
                <td className={cn(tabelle.tdZahl, "pr-0")}>{geld(m.werte.kostenJeKauf, w)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Abschnitt>
  );
}

// ── 3. Detail auf Anforderung: Seitenpanel ───────────────────────────────────

function AnzeigeDetail({
  d,
  bilder,
  brandId,
  onBild,
  index,
  onIndex,
}: {
  d: HistorieAuswertung;
  bilder: Record<string, HistorieSeitenBild>;
  brandId: string;
  onBild: (zielUrl: string, bild: HistorieSeitenBild) => void;
  index: number | null;
  onIndex: (i: number | null) => void;
}) {
  const liste = d.topAnzeigen;
  // letzte Anzeige merken, damit der Inhalt beim Schließen nicht vor der Animation verschwindet
  const [zeigen, setZeigen] = useState<number | null>(index);
  if (index !== null && index !== zeigen) setZeigen(index);
  const a = zeigen !== null ? liste[zeigen] : undefined;
  const vorher = index !== null && index > 0 ? index - 1 : null;
  const nachher = index !== null && index < liste.length - 1 ? index + 1 : null;

  function taste(e: React.KeyboardEvent) {
    const ziel = e.target as HTMLElement;
    if (ziel.closest("input, textarea, select")) return;
    if (e.key === "ArrowLeft" && vorher !== null) onIndex(vorher);
    if (e.key === "ArrowRight" && nachher !== null) onIndex(nachher);
  }

  const knopf = "size-11 text-slate-600 hover:text-slate-900 sm:size-9";

  return (
    <Sheet open={index !== null} onOpenChange={(o) => !o && onIndex(null)}>
      <SheetContent
        side="right"
        showCloseButton={false}
        onKeyDown={taste}
        data-flaeche="galerie"
        className="gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-2xl data-[side=right]:lg:max-w-4xl"
      >
        {a && (
          <>
            <header className="flex min-w-0 items-center gap-1 border-b border-slate-200 py-1.5 pl-1.5 pr-1.5 sm:gap-2 sm:pl-3 sm:pr-3">
              <div role="group" aria-label="Blättern" className="flex shrink-0 items-center">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Vorherige Anzeige"
                  title="Vorherige Anzeige (Pfeil links)"
                  disabled={vorher === null}
                  onClick={() => vorher !== null && onIndex(vorher)}
                  className={knopf}
                >
                  <ChevronLeft />
                </Button>
                <span className="min-w-[4.5rem] text-center text-xs tabular-nums text-slate-600" aria-live="polite">
                  Rang {a.rang} von {liste.length}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Nächste Anzeige"
                  title="Nächste Anzeige (Pfeil rechts)"
                  disabled={nachher === null}
                  onClick={() => nachher !== null && onIndex(nachher)}
                  className={knopf}
                >
                  <ChevronRight />
                </Button>
              </div>
              <div className="min-w-0 flex-1 px-1">
                <SheetTitle className="truncate text-base font-semibold text-slate-900" title={a.name}>
                  {a.name}
                </SheetTitle>
                <SheetDescription className="truncate text-xs text-slate-500" title={`${a.kampagne} › ${a.anzeigengruppe}`}>
                  {FORMAT[a.format]} · {datum(a.ersterTag)} bis {datum(a.letzterTag)} · {a.kampagne} › {a.anzeigengruppe}
                </SheetDescription>
              </div>
              <Button type="button" variant="ghost" size="icon-sm" aria-label="Schließen" title="Schließen" onClick={() => onIndex(null)} className={knopf}>
                <X />
              </Button>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <DetailKoerper key={a.id} a={a} waehrung={d.waehrung} bild={bilder[a.id]} brandId={brandId} onBild={onBild} />
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function DetailKoerper({
  a,
  waehrung: w,
  bild,
  brandId,
  onBild,
}: {
  a: HistorieAnzeige;
  waehrung: string;
  bild?: HistorieSeitenBild;
  brandId: string;
  onBild: (zielUrl: string, bild: HistorieSeitenBild) => void;
}) {
  const [alleTexte, setAlleTexte] = useState(false);
  const pfad = zielPfad(a.zielUrl);
  const texte = alleTexte ? a.texte : a.texte.slice(0, 1);
  const klickCr = a.werte.linkKlicks > 0 ? (a.werte.kaeufe / a.werte.linkKlicks) * 100 : null;

  return (
    <div className="@container space-y-8 p-4 sm:p-6">
      <Kennzahlen
        werte={[
          {
            label: "ROAS",
            wert: zahl(a.werte.roas, 2),
            haupt: true,
            ton: a.werte.roas === null ? "neutral" : a.werte.roas >= 1 ? "gut" : "schlecht",
          },
          {
            label: "Käufe",
            wert: zahl(a.werte.kaeufe),
            zusatz: `${zahl(a.werte.kaeufeKlick)} nach Klick`,
          },
          { label: "Kosten je Kauf", wert: geld(a.werte.kostenJeKauf, w) },
          { label: "Umsatz", wert: geld(a.werte.umsatz, w, 0) },
          { label: "Ausgaben", wert: geld(a.werte.ausgaben, w, 0) },
        ]}
      />

      <section aria-label="Funnel der Anzeige" className="space-y-3">
        <div>
          <h3 className="text-[14px] font-semibold text-slate-900">Funnel der Anzeige</h3>
          <p className="mt-0.5 text-[12px] text-slate-500">
            Von der Anzeige bis zum Kauf, jede Stufe so, wie der Käufer sie gesehen hat. Am Pfeil der Anteil der Vorstufe, darunter der Abbruch.
          </p>
        </div>
        <FunnelStrecke a={a} groesse="gross" bild={bild} />
        <ScreenshotZeile a={a} bild={bild} brandId={brandId} onBild={onBild} />
        <Hinweis>
          CPM {geld(a.werte.cpm, w)} · Link-CTR {prozent(a.werte.linkCtr)} · CPC {geld(a.werte.cpc, w)} · Kauf je Link-Klick {prozent(klickCr)}
          {streckeLueckenhaft(a) ? ". Meta hat mehr Ereignisse gezählt als in der Stufe davor, dort ist die Vorstufe lückenhaft erfasst." : ""}
        </Hinweis>
      </section>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 border-t border-slate-200 pt-6 @2xl:grid-cols-[300px_minmax(0,1fr)]">
        <div className="mx-auto w-full min-w-0 max-w-[335px]">
          {a.vorschauIframe ? (
            <MetaVorschau src={a.vorschauIframe} hoehe={a.vorschauHoehe ?? 560} titel={`Vorschau ${a.name}`} />
          ) : a.vorschauBild ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={a.vorschauBild} alt={a.name} className="w-full rounded-xl border border-slate-200" />
          ) : (
            <div className="flex aspect-square items-center justify-center rounded-xl bg-slate-200 text-[12px] text-slate-500">Keine Vorschau von Meta</div>
          )}
          <p className="mt-2 text-[11px] text-slate-500">Die Anzeige ist inaktiv, die Vorschau zeigt sie so, wie sie im Feed lief.</p>
        </div>

        <div className="min-w-0 space-y-5 text-[13px]">
          <dl className="space-y-5">
            {a.angebot.length > 0 && (
              <Zeile label="Angebot">
                <span className="text-slate-900">{a.angebot.join(" · ")}</span>
              </Zeile>
            )}
            <Zeile label="Ziel">
              {a.zielUrl ? (
                <a
                  href={a.zielUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="break-all text-slate-800 underline decoration-slate-300 underline-offset-2 hover:decoration-slate-600"
                >
                  {pfad}
                </a>
              ) : (
                <span className="text-slate-400">keine Angabe</span>
              )}
              <span className="block text-[12px] text-slate-500">
                {a.cta ? <>Button „{a.cta}“ · </> : null}
                {seitenTyp(a.zielUrl)}
              </span>
            </Zeile>
            {a.headlines.length > 0 && (
              <Zeile label={a.headlines.length > 1 ? `Headlines (${a.headlines.length})` : "Headline"}>
                <ul className="space-y-0.5">
                  {a.headlines.map((h) => (
                    <li key={h} className="font-medium text-slate-900">
                      {h}
                    </li>
                  ))}
                </ul>
              </Zeile>
            )}
            {a.texte.length > 0 && (
              <Zeile label={a.texte.length > 1 ? `Texte (${a.texte.length})` : "Text"}>
                <div className="space-y-3">
                  {texte.map((t, i) => (
                    <p key={i} className="max-w-[68ch] whitespace-pre-line text-slate-700">
                      {t}
                    </p>
                  ))}
                  {a.texte.length > 1 && (
                    <button
                      onClick={() => setAlleTexte((v) => !v)}
                      className="text-[12px] font-medium text-slate-700 underline decoration-slate-300 underline-offset-2 hover:decoration-slate-600"
                    >
                      {alleTexte ? "Nur ersten Text zeigen" : `Alle ${a.texte.length} Textvarianten zeigen`}
                    </button>
                  )}
                </div>
              </Zeile>
            )}
          </dl>
          <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-slate-200 pt-4">
            {a.links.adsLibrary && <Link href={a.links.adsLibrary}>Ads Library der Seite</Link>}
            {a.links.beitrag && <Link href={a.links.beitrag}>Beitrag auf Facebook</Link>}
            <Link href={a.links.adsManager}>Im Ads Manager</Link>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Screenshot der Zielseite über den Screenshot-Dienst des Kampagnen-Boards (Chromium, ohne Tracking, keine Kosten
 * außer Rechenzeit). Nur https, nie Warenkorb oder Checkout; der Dienst prüft das selbst und antwortet mit einer Meldung.
 */
function ScreenshotZeile({ a, bild, brandId, onBild }: { a: HistorieAnzeige; bild?: HistorieSeitenBild; brandId: string; onBild: (zielUrl: string, bild: HistorieSeitenBild) => void }) {
  const [laeuft, setLaeuft] = useState(false);
  if (!a.zielUrl || !/^https:\/\//i.test(a.zielUrl)) return null;
  const zielUrl = a.zielUrl;

  async function aufnehmen() {
    setLaeuft(true);
    try {
      const res = await fetch(`/api/clients/${brandId}/kampagnen-board/funnel/screenshot`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: zielUrl }),
      });
      const d = (await res.json().catch(() => ({}))) as { url?: string; stand?: string; error?: string; message?: string };
      if (!res.ok || !d.url) {
        toast.error(d.error || d.message || `Screenshot fehlgeschlagen (${res.status}).`);
        return;
      }
      onBild(zielUrl, { url: d.url, stand: d.stand ?? new Date().toISOString() });
      toast.success("Screenshot aufgenommen");
    } catch {
      toast.error("Keine Verbindung. Der Screenshot wurde nicht aufgenommen.");
    } finally {
      setLaeuft(false);
    }
  }

  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-slate-500">
      <span>
        {bild
          ? `Zielseite: Screenshot vom ${new Date(bild.stand).toLocaleDateString("de-DE")}, heute kann sie anders aussehen.`
          : "Zielseite als Skizze. Ein echter Screenshot lädt die Seite einmal ohne Tracking."}
      </span>
      <button
        type="button"
        onClick={aufnehmen}
        disabled={laeuft}
        className="inline-flex min-h-8 items-center gap-1.5 rounded-md font-medium text-slate-800 underline decoration-slate-300 underline-offset-2 hover:decoration-slate-600 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
      >
        {laeuft ? <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden /> : <Camera className="h-3.5 w-3.5" aria-hidden />}
        {laeuft ? "Nimmt auf, bis zu 1 Minute" : bild ? "Screenshot aktualisieren" : "Screenshot aufnehmen"}
      </button>
    </p>
  );
}

/** Metas Vorschau ist fest 335 px breit; auf schmalen Flächen maßstäblich verkleinern statt abschneiden. */
function MetaVorschau({ src, hoehe, titel }: { src: string; hoehe: number; titel: string }) {
  const BREITE = 335;
  const box = useRef<HTMLDivElement>(null);
  const [faktor, setFaktor] = useState(1);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setFaktor(Math.min(1, e.contentRect.width / BREITE)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={box} className="w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-200" style={{ height: hoehe * faktor }}>
      <iframe
        src={src}
        title={titel}
        width={BREITE}
        height={hoehe}
        loading="lazy"
        scrolling="no"
        className="block origin-top-left border-0"
        style={{ width: BREITE, height: hoehe, transform: `scale(${faktor})` }}
      />
    </div>
  );
}

function Zeile({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="mb-1 text-[12px] font-medium text-slate-500">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}

function Link({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex min-h-8 items-center gap-1 text-[12px] font-medium text-slate-700 underline decoration-slate-300 underline-offset-2 hover:decoration-slate-600"
    >
      {children}
      <ExternalLink className="h-3 w-3 text-slate-400" aria-hidden />
    </a>
  );
}
