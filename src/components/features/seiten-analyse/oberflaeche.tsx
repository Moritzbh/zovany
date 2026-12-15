"use client";

/**
 * SEITEN-ANALYSE · Oberfläche (ohne Laden), seitenzentriert in zwei Ebenen derselben Route.
 *
 * Ebene 1, Übersicht (ohne `seite`): Absicht: Du willst sehen, welche Seiten Traffic bekommen und wo eine auffällt, und
 * sollst den Steckbrief der Seite öffnen, an der du arbeiten willst. Oben die ruhige Lage des ganzen Shops, dann die
 * Liste der Seiten (die eine betonte Stelle), darunter die Befunde über alle Seiten, jeder mit seiner Seite vorn.
 *
 * Ebene 2, Steckbrief (mit `seite`): alles zu einer Seite, siehe steckbrief.tsx. Dort ist „Seite lesen“ die betonte
 * Stelle: die echte Seite, live vom Shop, mit Reichweiten-Marken und ihren Abschnitten.
 *
 * Modus Operate: dicht, ruhig, scanbar, im System der Daten-Fläche (hell und dunkel über den Umschalter der App).
 * Die echte Seite und die Vorschau geben Zustand und Handler herein, damit beide dasselbe zeigen.
 */

import { useId, useState } from "react";
import { ArrowLeft, ChevronDown, Loader2, PlugZap, RefreshCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { SCHWELLE_SITZUNGEN_JE_TAG } from "@/types/seiten-funnel";
import { ERGEBNISSE, ERGEBNIS_LABEL, type AnalyseFilter, type Ergebnis, type SeitenAnalyseAnsicht } from "@/types/seiten-analyse";
import { anzahl } from "../kampagnen-board/seiten-funnel/daten";
import { Auswahl } from "../kampagnen-board/bausteine";
import { spanne, tag } from "../kampagnen-board/format";
// Farben der Balken (Funnel-Teal, Abbruch-Orange) kommen aus den Tokens des Boards
import "../kampagnen-board/board.css";
import { BefundeListe, type BefundZiel } from "./befunde";
import { FRAGEN, GERAET_WAHL, TRAFFIC_LABEL, ZEITRAUM_ARTEN, ergebnisVon, istTag, zeitraumFuer, type AnalyseLaden, type Frage, type GeraetWahl, type HeatmapHolen, type LiveAdresse, type Seit, type SeiteAufnehmen, type SitzungenLaden, type ZeitraumWahl } from "./daten";
import { FrageCheckout } from "./fragen/checkout";
import { FrageKaeufer } from "./fragen/kaeufer";
import { FrageKlicks } from "./fragen/klicks";
import { FrageLesetiefe } from "./fragen/lesetiefe";
import { FrageMessung } from "./fragen/messung";
import { FrageSitzungen } from "./fragen/sitzungen";
import { FrageTempo } from "./fragen/tempo";
import { FrageVerlieren } from "./fragen/verlieren";
import type { Ebene } from "./heatmap";
import { LageFeld } from "./lage";
import { SeitenListe } from "./seiten-liste";
import { Reiter, Steckbrief, SteckbriefKopf, seiteDesSteckbriefs } from "./steckbrief";
import { FOKUS, FehlerKasten, Skelett, Umschalter, Vermerk } from "./teile";

export interface OberflaecheProps {
  kunden: { id: string; name: string }[];
  clientId: string;
  onKunde: (id: string) => void;
  zeitraum: ZeitraumWahl;
  onZeitraum: (z: ZeitraumWahl) => void;
  /** `filter.seite` gesetzt heißt: Steckbrief dieser Seite */
  filter: AnalyseFilter;
  onFilter: (f: AnalyseFilter) => void;
  frage: Frage;
  onFrage: (f: Frage) => void;
  geraet: GeraetWahl;
  onGeraet: (g: GeraetWahl) => void;
  /** Ebene auf dem Seiten-Rechteck im Steckbrief */
  ebene: Ebene;
  onEbene: (e: Ebene) => void;
  zustand: AnalyseLaden;
  onNeuLaden: () => void;
  onImport?: () => void;
  importLaeuft?: boolean;
  onVerbinden?: () => void;
  sitzungenLaden: SitzungenLaden;
  heatmapHolen?: HeatmapHolen;
  /** Zahlen des Steckbriefs: ganzer Zeitraum oder seit der letzten Änderung der Seite */
  seit?: Seit;
  onSeit?: (s: Seit) => void;
  /** Adresse der Live-Ansicht (die Seite frisch vom Shop, ohne Skripte) */
  liveAdresse?: LiveAdresse;
  seiteAufnehmen?: SeiteAufnehmen;
  /** Vergleich Käufer gegen Nichtkäufer in „Seite lesen“ */
  vergleich?: boolean;
  onVergleich?: (an: boolean) => void;
  /** Ansicht von „Seite lesen“ beim Öffnen (nur für die Vorschau) */
  startModus?: "live" | "aufnahme";
  /** Hinweis über dem Inhalt, z. B. „Vorschau mit Beispieldaten“ */
  hinweis?: string;
}

export function SeitenAnalyseOberflaeche(p: OberflaecheProps) {
  const { zustand, filter } = p;
  const d = zustand.daten;
  const kunde = p.kunden.find((k) => k.id === p.clientId)?.name ?? d?.kunde.name ?? "diesen Kunden";
  const seite = filter.seite ? seiteDesSteckbriefs(d, filter.seite) : null;
  const zuSeite = (key: string | null) => {
    p.onFilter({ ...filter, seite: key });
    requestAnimationFrame(() => document.getElementById("seiten-analyse-kopf")?.scrollIntoView({ block: "start" }));
  };
  const teilFilter = (teil: Partial<AnalyseFilter>) => {
    if (teil.seite !== undefined && Object.keys(teil).length === 1) return zuSeite(teil.seite);
    p.onFilter({ ...filter, ...teil });
  };

  return (
    <div id="seiten-analyse-kopf" className="@container mx-auto w-full min-w-0 max-w-[1400px] scroll-mt-24 space-y-6">
      {seite ? (
        <div className="space-y-4">
          <button type="button" onClick={() => zuSeite(null)} className={cn("-ml-1 inline-flex min-h-11 items-center gap-1.5 rounded px-1 text-[13px] font-medium text-slate-600 hover:text-slate-900 sm:min-h-7", FOKUS)}>
            <ArrowLeft className="size-3.5" aria-hidden /> Zurück zu allen Seiten
          </button>
          <SteckbriefKopf seite={seite} />
        </div>
      ) : (
        <div>
          <h1 className="text-[24px] font-semibold tracking-tight text-slate-900">Seiten-Analyse</h1>
          <p className="mt-1 max-w-[70ch] text-[14px] text-slate-500">Was Besucher auf deinen Seiten tun und was du an einer Seite ändern kannst. Jede Zahl zeigt ihre Quelle.</p>
        </div>
      )}

      {p.hinweis && <p className="w-fit rounded-md border border-dashed border-slate-400 px-2.5 py-1 text-xs font-medium text-slate-700">{p.hinweis}</p>}

      <Kopf {...p} imSteckbrief={!!seite} />
      <FilterZeile d={d} filter={filter} onFilter={p.onFilter} imSteckbrief={!!seite} />

      {!p.clientId ? null : !d ? (
        zustand.fehler ? (
          <FehlerKasten
            aktionen={
              <>
                <Button size="sm" variant="outline" className="h-11 sm:h-8" onClick={p.onNeuLaden}>
                  Neu laden
                </Button>
                {p.onVerbinden && (
                  <Button size="sm" variant="ghost" className="h-11 sm:h-8" onClick={p.onVerbinden}>
                    PostHog-Verbindung prüfen
                  </Button>
                )}
              </>
            }
          >
            {zustand.fehler}
          </FehlerKasten>
        ) : (
          <Skelett />
        )
      ) : !d.messung.verbindung.verbunden ? (
        <div className="rounded-lg border border-dashed border-slate-300 px-6 py-10 text-center">
          <PlugZap className="mx-auto size-6 text-slate-500" aria-hidden />
          <h2 className="mt-3 text-lg font-semibold text-slate-900">PostHog ist für {kunde} nicht verbunden</h2>
          <p className="mx-auto mt-1 max-w-[58ch] text-sm text-slate-600">Verbinde das PostHog-Projekt des Shops. Danach siehst du hier je Seite, wie weit die Besucher kommen, was sie klicken, welche Bilder sie sehen und wie schnell die Seite lädt.</p>
          {p.onVerbinden && (
            <Button className="mt-4 h-11 sm:h-9" onClick={p.onVerbinden}>
              <PlugZap /> PostHog verbinden
            </Button>
          )}
        </div>
      ) : (
        <Inhalt {...p} d={d} onTeilFilter={teilFilter} onSeite={zuSeite} />
      )}
    </div>
  );
}

// ─────────────── Kopf ───────────────

function Kopf({ kunden, clientId, onKunde, zeitraum, onZeitraum, geraet, onGeraet, imSteckbrief }: OberflaecheProps & { imSteckbrief: boolean }) {
  const [von, setVon] = useState(zeitraum.von);
  const [bis, setBis] = useState(zeitraum.bis);
  const [gemerkt, setGemerkt] = useState(zeitraum);
  if (gemerkt !== zeitraum) {
    setGemerkt(zeitraum);
    setVon(zeitraum.von);
    setBis(zeitraum.bis);
  }
  const idVon = useId();
  const idBis = useId();
  const verkehrt = istTag(von) && istTag(bis) && von > bis;

  function eigen(v: string, b: string) {
    setVon(v);
    setBis(b);
    if (istTag(v) && istTag(b) && v <= b) onZeitraum({ art: "eigen", von: v, bis: b });
  }

  return (
    <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
      {/* Brand kommt aus dem Brand-Switcher oben; eine eigene Wahl nur, wenn mehrere übergeben werden */}
      <div className={kunden.length > 1 ? "flex min-w-0 flex-col gap-1" : "hidden"}>
        <span id="sa-kunde-label" className="block text-xs font-medium text-slate-600">
          Kunde
        </span>
        <Select value={clientId} onValueChange={(v) => v && onKunde(v)} items={Object.fromEntries(kunden.map((c) => [c.id, c.name]))}>
          <SelectTrigger className="w-[240px] max-w-full bg-white data-[size=default]:h-11 sm:data-[size=default]:h-9" aria-labelledby="sa-kunde-label">
            <SelectValue placeholder="Kunde wählen">{kunden.find((c) => c.id === clientId)?.name}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {kunden.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="min-w-0 space-y-1">
        <span className="block text-xs font-medium text-slate-600">Zeitraum</span>
        <Umschalter label="Zeitraum" wert={zeitraum.art} onChange={(a) => onZeitraum(a === "eigen" ? { art: "eigen", von: zeitraum.von, bis: zeitraum.bis } : zeitraumFuer(a))} optionen={ZEITRAUM_ARTEN} />
      </div>

      {zeitraum.art === "eigen" ? (
        <div className="flex min-w-0 flex-wrap items-end gap-2">
          <div className="space-y-1">
            <label htmlFor={idVon} className="block text-xs font-medium text-slate-600">
              Von
            </label>
            <Input id={idVon} type="date" value={von} max={bis || undefined} aria-invalid={verkehrt || undefined} onChange={(e) => eigen(e.target.value, bis)} className="h-11 w-[9.75rem] bg-white tabular-nums sm:h-9" />
          </div>
          <div className="space-y-1">
            <label htmlFor={idBis} className="block text-xs font-medium text-slate-600">
              Bis
            </label>
            <Input id={idBis} type="date" value={bis} min={von || undefined} aria-invalid={verkehrt || undefined} onChange={(e) => eigen(von, e.target.value)} className="h-11 w-[9.75rem] bg-white tabular-nums sm:h-9" />
          </div>
          {verkehrt && (
            <p role="alert" className="pb-2 text-xs text-red-800">
              „Von“ liegt nach „Bis“. Tausche die beiden Tage.
            </p>
          )}
        </div>
      ) : (
        <p className="pb-2.5 text-sm tabular-nums text-slate-600 sm:pb-2">{spanne(zeitraum.von, zeitraum.bis)}, bis heute</p>
      )}

      {imSteckbrief && (
        <div className="min-w-0 space-y-1 sm:ml-auto">
          <span className="block text-xs font-medium text-slate-600">Gerät</span>
          <Umschalter label="Gerät" wert={geraet} onChange={onGeraet} optionen={GERAET_WAHL} />
        </div>
      )}
    </div>
  );
}

// ─────────────── Filter ───────────────

const OHNE_FILTER = { kennung: null, traffic: "alle", ergebnis: "alle" } as const;

/**
 * Anzeige, Traffic und Ergebnis grenzen ein; die Seite wählst du in der Liste, nicht hier.
 *
 * Absicht: Du willst wissen, wessen Verhalten du gerade siehst, und sollst den Ausschnitt an jeder Stelle der Seite
 * ändern können. In der Übersicht stehen die drei Felder offen. Im Steckbrief klebt eine schmale Zeile oben: sie nennt
 * die aktiven Filter als entfernbare Marken und öffnet mit „Filter ändern“ dieselben Felder. Drei offene Felder wären
 * am Handy als klebende Zeile höher als ein Drittel des Bildschirms.
 */
function FilterZeile({ d, filter, onFilter, imSteckbrief }: { d: SeitenAnalyseAnsicht | null; filter: AnalyseFilter; onFilter: (f: AnalyseFilter) => void; imSteckbrief: boolean }) {
  const idAnzeige = useId();
  const idFelder = useId();
  const [offen, setOffen] = useState(false);
  const anzeigen = d?.auswahl.anzeigen ?? [];
  const ergebnis = ergebnisVon(filter);
  // Zahlen je Gruppe gehören zur Antwort desselben Ausschnitts, sonst stehen sie nicht da
  const e = d?.ergebnis && (d.filter.seite ?? null) === (filter.seite ?? null) && (d.filter.kennung ?? null) === (filter.kennung ?? null) && d.filter.traffic === filter.traffic ? d.ergebnis : null;
  const zahlFuer: Record<Ergebnis, number | null> = { alle: e?.sitzungen.alle ?? null, gekauft: e?.sitzungen.gekauft ?? null, abbrecher: e?.sitzungen.abbrecher ?? null, nicht_gekauft: e?.sitzungen.nichtGekauft ?? null };

  const anzeigenOptionen: (readonly [string, string])[] = [["", "Alle Anzeigen"], ...anzeigen.map((a) => [a.kennung, `${a.name} (${anzahl(a.sitzungen)})${a.status && a.status !== "live" ? `, ${a.status === "pausiert" ? "pausiert" : "beendet"}` : ""}`] as const)];
  if (filter.kennung && !anzeigen.some((a) => a.kennung === filter.kennung)) anzeigenOptionen.push([filter.kennung, filter.kennung]);

  const chips: { key: string; art: string; wert: string; ohne: AnalyseFilter }[] = [];
  if (filter.kennung) chips.push({ key: "kennung", art: "Anzeige", wert: anzeigen.find((a) => a.kennung === filter.kennung)?.name ?? filter.kennung, ohne: { ...filter, kennung: null } });
  if (filter.traffic !== "alle") chips.push({ key: "traffic", art: "Traffic", wert: TRAFFIC_LABEL[filter.traffic], ohne: { ...filter, traffic: "alle" } });
  if (ergebnis !== "alle") chips.push({ key: "ergebnis", art: "Ergebnis", wert: ERGEBNIS_LABEL[ergebnis], ohne: { ...filter, ergebnis: "alle" } });

  const felder = (
    <div className="grid gap-x-4 gap-y-3 @2xl:grid-cols-[minmax(0,22rem)_auto] @5xl:grid-cols-[minmax(0,22rem)_auto_auto]">
      <div className="min-w-0 space-y-1">
        <label htmlFor={idAnzeige} className="block text-xs font-medium text-slate-600">
          Nur Besucher dieser Anzeige
        </label>
        <Auswahl id={idAnzeige} value={filter.kennung ?? ""} onChange={(v) => onFilter({ ...filter, kennung: v || null })} optionen={anzeigenOptionen} className="h-11 truncate sm:h-9" />
      </div>
      <div className="min-w-0 space-y-1">
        <span className="block text-xs font-medium text-slate-600">Traffic</span>
        <Umschalter label="Traffic" wert={filter.traffic} onChange={(t) => onFilter({ ...filter, traffic: t })} optionen={(Object.keys(TRAFFIC_LABEL) as AnalyseFilter["traffic"][]).map((t) => [t, TRAFFIC_LABEL[t]] as const)} />
      </div>
      <div className="min-w-0 space-y-1 @2xl:col-span-2 @5xl:col-span-1">
        <span className="block text-xs font-medium text-slate-600">Ergebnis der Sitzung</span>
        <Umschalter
          label="Ergebnis der Sitzung"
          wert={ergebnis}
          onChange={(x) => onFilter({ ...filter, ergebnis: x })}
          optionen={ERGEBNISSE.map((x) => [x, x === "alle" || zahlFuer[x] === null ? ERGEBNIS_LABEL[x] : `${ERGEBNIS_LABEL[x]} (${anzahl(zahlFuer[x])})`] as const)}
        />
      </div>
    </div>
  );

  const marken = chips.length > 0 && (
    <ul aria-label="Aktive Filter" className="flex min-w-0 flex-wrap items-center gap-2">
      {chips.map((c) => (
        <li key={c.key} className="min-w-0 max-w-full">
          <button
            type="button"
            onClick={() => onFilter(c.ohne)}
            aria-label={`Filter ${c.art} ${c.wert} entfernen`}
            title={`${c.art}: ${c.wert}`}
            className={cn("inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-full border border-slate-300 bg-white pl-3 pr-2 text-[13px] text-slate-900 hover:border-slate-500 sm:min-h-8", FOKUS)}
          >
            <span className="shrink-0 text-slate-600">{c.art}</span>
            <span className="min-w-0 max-w-[22rem] truncate font-medium">{c.wert}</span>
            <X className="size-3.5 shrink-0 text-slate-600" aria-hidden />
          </button>
        </li>
      ))}
      {chips.length > 1 && !imSteckbrief && (
        <li>
          <Button type="button" variant="ghost" size="sm" className="h-11 sm:h-8" onClick={() => onFilter({ ...filter, ...OHNE_FILTER })}>
            Alle Filter entfernen
          </Button>
        </li>
      )}
    </ul>
  );

  const ehrlich = ergebnis !== "alle" && (
    <p className="max-w-[85ch] text-[13px] text-slate-700">
      {e?.hinweis ?? "Käufe lassen sich nur Besuchern mit Cookie-Zustimmung zuordnen. Wer ablehnt und kauft, steht bei „Nicht gekauft“."}
      {e && e.tageOhneGruppen.length > 0 && ` ${e.tageOhneGruppen.length === 1 ? "1 Tag zählt" : `${anzahl(e.tageOhneGruppen.length)} Tage zählen`} hier nicht mit, weil der Import noch kein Ergebnis je Sitzung kennt (${e.tageOhneGruppen.slice(0, 3).map((t) => tag(t)?.slice(0, 6)).join(", ")}${e.tageOhneGruppen.length > 3 ? " und weitere" : ""}). Ein neuer Import holt das nach.`}
    </p>
  );

  if (!imSteckbrief) {
    return (
      <div id="seiten-analyse-filter" className="scroll-mt-4 space-y-2 border-t border-slate-100 pt-4">
        {felder}
        {marken}
        {ehrlich}
      </div>
    );
  }

  return (
    <>
      <div id="seiten-analyse-filter" className="sticky top-0 z-30 -mx-1 scroll-mt-4 border-y border-slate-200 px-1 py-2" style={{ background: "var(--z-page, #fff)" }}>
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
          {/* am Handy bleibt die klebende Zeile niedrig: die Marken sprechen für sich */}
          <span className={cn("shrink-0 text-[13px] font-medium text-slate-700", chips.length > 0 && "sr-only sm:not-sr-only")}>{chips.length ? "Du siehst" : "Du siehst alle Besucher"}</span>
          {marken}
          <button
            type="button"
            aria-expanded={offen}
            aria-controls={idFelder}
            onClick={() => setOffen((x) => !x)}
            className={cn("ml-auto inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-[13px] font-medium text-slate-900 hover:border-slate-500 sm:min-h-8", FOKUS)}
          >
            {offen ? "Filter schließen" : "Filter ändern"}
            <ChevronDown className={cn("size-3.5 text-slate-600", offen && "rotate-180")} aria-hidden />
          </button>
        </div>
        <div id={idFelder} hidden={!offen} className="max-h-[60vh] overflow-y-auto overscroll-contain pb-1 pt-3">
          {felder}
          {chips.length > 1 && (
            <Button type="button" variant="ghost" size="sm" className="mt-2 h-11 sm:h-8" onClick={() => onFilter({ ...filter, ...OHNE_FILTER })}>
              Alle Filter entfernen
            </Button>
          )}
        </div>
      </div>
      {ehrlich}
    </>
  );
}

// ─────────────── Inhalt ───────────────

function Inhalt({ d, zustand, frage, onFrage, filter, onFilter, onTeilFilter, onSeite, onImport, importLaeuft, onVerbinden, onNeuLaden, sitzungenLaden, heatmapHolen, liveAdresse, seiteAufnehmen, startModus, seit, onSeit, geraet, ebene, onEbene, vergleich, onVergleich }: OberflaecheProps & { d: SeitenAnalyseAnsicht; onTeilFilter: (teil: Partial<AnalyseFilter>) => void; onSeite: (key: string | null) => void }) {
  const m = d.messung;
  const l = d.lage;
  const leer = l.kennzahlen.sitzungen === 0;
  const eingegrenzt = !!filter.kennung || filter.traffic !== "alle" || ergebnisVon(filter) !== "alle";
  const imSteckbrief = !!filter.seite;
  // Die Antwort gehört erst zur Ansicht, wenn sie dieselbe Seite meint (beim Wechsel steht kurz die letzte Antwort da)
  const passt = (d.filter.seite ?? null) === (filter.seite ?? null);
  const ohneFilter = () => onFilter({ ...filter, ...OHNE_FILTER });

  function zuFrage(f: Frage) {
    onFrage(f);
    requestAnimationFrame(() => document.getElementById("seiten-analyse-fragen")?.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }));
  }
  const zuZiel = (ziel: BefundZiel) => zuFrage(FRAGEN.find((f) => f.id === ziel)?.id ?? "messung");

  const importKnopf = onImport && (
    <Button variant="outline" size="sm" className="h-11 shrink-0 bg-white sm:h-8" onClick={onImport} disabled={importLaeuft}>
      {importLaeuft ? <Loader2 className="animate-spin motion-reduce:animate-none" /> : <RefreshCw />} {importLaeuft ? "Importiert …" : "Jetzt importieren"}
    </Button>
  );

  const fehlend = m.fehlendeTage.length;
  const vermerke = [
    !leer && !l.genug ? `${l.jeTag !== null ? `Im Mittel ${anzahl(Math.round(l.jeTag))} Sitzungen am Tag, unter` : "Unter"} ${anzahl(SCHWELLE_SITZUNGEN_JE_TAG)}: Die Quoten zeigen nur die Richtung.` : null,
    !leer && fehlend > 0 ? `${fehlend === 1 ? "1 Tag ist" : `${anzahl(fehlend)} Tage sind`} nicht importiert (${m.fehlendeTage.slice(0, 3).map((t) => tag(t)?.slice(0, 6)).join(", ")}${fehlend > 3 ? " und weitere" : ""}).` : null,
  ].filter(Boolean);

  return (
    <div className={cn("space-y-10 transition-opacity motion-reduce:transition-none", (zustand.laedt || !passt) && "opacity-60")} aria-busy={zustand.laedt || !passt || undefined}>
      {(zustand.fehler || m.verbindung.importFehler || vermerke.length > 0) && (
        <div className="space-y-2">
          {zustand.fehler && (
            <FehlerKasten
              aktionen={
                <Button size="sm" variant="outline" className="h-11 sm:h-8" onClick={onNeuLaden}>
                  Neu laden
                </Button>
              }
            >
              {zustand.fehler} Du siehst den letzten geladenen Stand.
            </FehlerKasten>
          )}
          {m.verbindung.importFehler && <FehlerKasten aktionen={importKnopf}>Letzter Import fehlgeschlagen: {m.verbindung.importFehler.replace(/[.\s]+$/, "")}. Die Zahlen sind vom letzten erfolgreichen Import.</FehlerKasten>}
          {vermerke.length > 0 && (
            <Vermerk className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <span className="min-w-0">{vermerke.join(" ")}</span>
              {fehlend > 0 && importKnopf}
            </Vermerk>
          )}
        </div>
      )}

      {!passt ? (
        <Skelett />
      ) : leer ? (
        <div className="rounded-lg border border-dashed border-slate-300 px-6 py-10 text-center">
          <h2 className="text-lg font-semibold text-slate-900">{imSteckbrief ? "Keine Sitzungen auf dieser Seite" : eingegrenzt ? "Keine Sitzungen mit diesen Filtern" : "Keine Sitzungen im Zeitraum"}</h2>
          <p className="mx-auto mt-1 max-w-[58ch] text-sm text-slate-600">
            {imSteckbrief
              ? `Für ${spanne(d.zeitraum.von, d.zeitraum.bis)} begann${eingegrenzt ? " mit diesen Filtern" : ""} keine Sitzung auf dieser Seite. ${eingegrenzt ? "Nimm einen Filter heraus oder wähle einen längeren Zeitraum." : "Wähle einen längeren Zeitraum oder eine andere Seite."}`
              : eingegrenzt
                ? `Für ${spanne(d.zeitraum.von, d.zeitraum.bis)} passt keine Sitzung zur Auswahl. Nimm einen Filter heraus oder wähle einen längeren Zeitraum.`
                : `Für ${spanne(d.zeitraum.von, d.zeitraum.bis)} ist ${m.tageImportiert === 0 ? "kein Tag importiert" : "keine Sitzung gezählt"}. Der Import liest die Sitzungen aus PostHog und ordnet sie über utm_content den Anzeigen zu.`}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {eingegrenzt ? (
              <Button className="h-11 sm:h-9" onClick={ohneFilter}>
                Filter entfernen
              </Button>
            ) : imSteckbrief ? (
              <Button className="h-11 sm:h-9" onClick={() => onSeite(null)}>
                Alle Seiten zeigen
              </Button>
            ) : (
              onImport && (
                <Button className="h-11 sm:h-9" onClick={onImport} disabled={importLaeuft}>
                  {importLaeuft ? <Loader2 className="animate-spin motion-reduce:animate-none" /> : <RefreshCw />} {importLaeuft ? "Importiert …" : "Zeitraum importieren"}
                </Button>
              )
            )}
          </div>
        </div>
      ) : imSteckbrief ? (
        <Steckbrief
          key={filter.seite}
          d={d}
          seite={seiteDesSteckbriefs(d, filter.seite as string)}
          geraet={geraet}
          ebene={ebene}
          onEbene={onEbene}
          frage={frage}
          onFrage={onFrage}
          onFilter={onTeilFilter}
          sitzungenLaden={sitzungenLaden}
          heatmapHolen={heatmapHolen}
          liveAdresse={liveAdresse}
          seiteAufnehmen={seiteAufnehmen}
          startModus={startModus}
          seit={seit ?? "zeitraum"}
          onSeit={onSeit}
          vergleich={!!vergleich}
          onVergleich={onVergleich}
          filter={filter}
          onNeuLaden={onNeuLaden}
          onImport={onImport}
          importLaeuft={importLaeuft}
          onVerbinden={onVerbinden}
        />
      ) : (
        <>
          <LageFeld d={d} />
          <SeitenListe block={d.seiten} onSeite={onSeite} />
          <BefundeListe befunde={d.befunde} sitzungen={l.kennzahlen.sitzungen} onSeite={onSeite} onZiel={zuZiel} titel="Befunde über alle Seiten" text="Auffällige Stellen mit Beleg und Hypothese, größter Verlust zuerst. Vorn steht, um welche Seite es geht. Regeln, keine KI." />
        </>
      )}

      {!imSteckbrief && passt && (
        <section id="seiten-analyse-fragen" aria-labelledby="sa-shop-titel" className="scroll-mt-24 border-t border-slate-100 pt-8">
          <div className="mb-4">
            <h2 id="sa-shop-titel" className="text-[17px] font-semibold tracking-tight text-slate-900">
              Ganzer Shop nach Fragen
            </h2>
            <p className="mt-0.5 text-[13px] text-slate-500">Dieselben Zahlen über alle Seiten: Funnel je Kampagne, Segmente, Klicks, Tempo, Checkout, Sitzungen und der Stand der Messung.</p>
          </div>
          <Reiter liste={FRAGEN} frage={frage} onFrage={onFrage} label="Fragen an den ganzen Shop">
            {frage === "verlieren" && <FrageVerlieren d={d} onFilter={onTeilFilter} ebene={3} />}
            {frage === "kaeufer" && <FrageKaeufer d={d} onFilter={onTeilFilter} />}
            {frage === "klicks" && <FrageKlicks d={d} onFilter={onTeilFilter} ebene={3} />}
            {frage === "lesetiefe" && <FrageLesetiefe d={d} onFilter={onTeilFilter} />}
            {frage === "tempo" && <FrageTempo d={d} onFilter={onTeilFilter} />}
            {frage === "checkout" && <FrageCheckout d={d} onFilter={onTeilFilter} />}
            {frage === "sitzungen" && <FrageSitzungen d={d} onFilter={onTeilFilter} sitzungenLaden={sitzungenLaden} />}
            {frage === "messung" && <FrageMessung d={d} onFilter={onTeilFilter} onImport={onImport} importLaeuft={importLaeuft} onVerbinden={onVerbinden} />}
          </Reiter>
        </section>
      )}
    </div>
  );
}
