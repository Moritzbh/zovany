"use client";

/**
 * SEITEN-ANALYSE · Seite lesen: die eine betonte Stelle im Steckbrief einer Seite.
 *
 * Absicht: Du willst die echte Seite vor dir sehen und an ihr ablesen, bis wohin wie viele Besucher kommen und was an
 * dieser Stelle steht, und sollst daraus entscheiden, was nach oben muss.
 *
 * Links die Seite selbst in lesbarer Größe, in einem eigenen Rahmen zum Scrollen. Standard ist die Live-Ansicht: das
 * HTML kommt bei jedem Öffnen frisch vom Shop, ohne Skripte (kein Pixel, kein Besuch). Die Aufnahme (Screenshot) ist
 * Rückfall und Verlauf. Über der Seite liegen Linien mit Beschriftung direkt an der Linie: das Ende des ersten
 * Bildschirms, die Reichweiten-Marken (90, 75, 50, 25, 10 Prozent, die 50 betont), Kaufblock und Kaufknopf. Rechts am
 * Rand ein schmaler Streifen, dessen Deckkraft mit der Reichweite abnimmt. Unter der Tiefe, die nur noch 10 Prozent
 * erreichen, liegt ein leichter Schleier. Rechts daneben die Abschnitte der Seite in ihrer Reihenfolge, synchron zum
 * Bild. Unter 30 Sitzungen steht „nur Richtung“, unter 5 stehen statt der Marken die einzelnen Sitzungen.
 *
 * Vergleich (seit Version 5). Absicht: Du willst an der echten Seite sehen, was Käufer gelesen und gesehen haben, das
 * Nichtkäufer nicht gesehen haben, und sollst daraus eine Hypothese bilden. Mit „Käufer gegen Nichtkäufer“ liegen zwei
 * Sätze Marken auf der Seite, jede mit ihrem Wort an der Linie (Käufer durchgezogen, Nichtkäufer gestrichelt, zwei
 * Farben aus der Palette des Boards), und jeder Abschnitt zeigt beide Werte und den Unterschied. Wenig Daten ist der
 * Normalfall: unter 5 Sitzungen einer Gruppe steht jede Sitzung einzeln mit Link zu ihrer Aufnahme, unter 30 steht
 * „nur Richtung“, und eine Hypothese gibt es erst, wenn beide Gruppen 30 Sitzungen haben.
 */

import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Camera, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { darfScreenshot } from "@/lib/seiten-identitaet";
import { abschnitteMitReichweite, aufAnsicht, beschrifte, gruppenMarkenText, markenMitAbschnitt, massstab, massstabSatz, seiteLesenSatz, seitenkarteAus, stapleBeschriftungen, vonAnsicht, type Linie } from "@/lib/seite-lesen";
import { leseSeitenkarteImDokument } from "@/lib/seitenkarte-dom";
import {
  ABSCHNITT_ART_LABEL,
  ABSCHNITT_KNOEPFE_MAX,
  ABSCHNITT_KNOPF_MAX,
  ABSCHNITT_SATZ_MAX,
  ABSCHNITT_UEBERSCHRIFT_MAX,
  ANSICHT_FENSTER,
  BELASTBAR_AB_SITZUNGEN,
  ERGEBNIS_LABEL,
  HEATMAP_ART_LABEL,
  MARKEN_AB_SITZUNGEN,
  MAX_ABSCHNITTE,
  VERGLEICH_LABEL,
  type AnalyseFilter,
  type BilderSeite,
  type EinzelneSitzung,
  type ErgebnisBlock,
  type VergleichGruppeId,
  type VergleichSeite,
  type HeatmapGeraet,
  type Quelle,
  type SeiteLesenAbschnitt,
  type Seitenkarte,
  type SeitenverlaufGeraet,
  type SeitenverlaufSeite,
  type TagesPunkt,
} from "@/types/seiten-analyse";
import { anzahl } from "../kampagnen-board/seiten-funnel/daten";
import { ABBRUCH, BALKEN } from "../kampagnen-board/seiten-funnel/teile";
import { TRAFFIC_LABEL, VERGLEICH_FARBE, geraetName, useHeatmap, type GeraetWahl, type HeatmapHolen, type LiveAdresse, type Seit, type SeiteAufnehmen } from "./daten";
import { EBENEN, HeatEbene, HeatZahlen, ebeneZahl, type Ebene } from "./heatmap";
import { QuelleAufklapper } from "./quelle";
import { geraetDerWahl } from "./seitenverlauf";
import type { Geometrie } from "./seitenverlauf-geometrie";
import { VersionsZeile } from "./seiten-versionen";
import { AussenLink, FOKUS, Umschalter } from "./teile";

const ganzProzent = new Intl.NumberFormat("de-DE", { style: "percent", maximumFractionDigits: 0 });
const eineStelle = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const pz = (x: number): string => ganzProzent.format(x);
const bs = (b: number): string => `${eineStelle.format(b)} ${Math.abs(b - 1) < 0.05 ? "Bildschirm" : "Bildschirme"}`;
const uhrzeit = (iso: string): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
};
const datumKurz = (iso: string): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" });
};

/** Breite des Streifens rechts an der Seite und größte Breite der Desktop-Ansicht */
const STREIFEN = 10;
/** Im Vergleich stehen zwei Streifen nebeneinander */
const STREIFEN_JE_GRUPPE = 8;
/** Marken je Gruppe im Vergleich: drei statt fünf, damit zwei Sätze lesbar bleiben */
const VERGLEICH_MARKEN = [0.75, 0.5, 0.25];
const GRUPPEN: readonly VergleichGruppeId[] = ["gekauft", "nicht_gekauft"];
const LINIE_DER_GRUPPE: Record<VergleichGruppeId, "kaeufer" | "nichtkaeufer"> = { gekauft: "kaeufer", nicht_gekauft: "nichtkaeufer" };
const zeigtAnteile = (s: VergleichSeite): boolean => s.stufe === "richtung" || s.stufe === "belastbar";
const punkte = (x: number): string => `${x >= 0 ? "+" : "\u2212"}${Math.round(Math.abs(x) * 100)} Punkte`;

type VergleichOption = "aus" | "an";
const VERGLEICH_WAHL: readonly (readonly [VergleichOption, string])[] = [
  ["aus", "Alle im Ausschnitt"],
  ["an", "Käufer gegen Nichtkäufer"],
];
const DESKTOP_BREITE = 760;
/** Höhe des iframes wächst höchstens so oft nach (Schutz vor Seiten, deren Höhe an der Fensterhöhe hängt) */
const MAX_NACHMESSEN = 8;
const MAX_HOEHE = 32_000;

const sanft = (): ScrollBehavior => (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");

type Modus = "live" | "aufnahme";

/** Seiten, für die in dieser Sitzung des Browsers schon eine Aufnahme angestoßen wurde */
const angestossen = new Set<string>();

export interface SeiteLesenProps {
  seite: SeitenverlaufSeite;
  geraet: GeraetWahl;
  zeitraum: { von: string; bis: string; seitAenderung?: { aktiv: boolean; tagDerAenderung: string | null; angefragtVon: string; grund: string | null } };
  quelle: Quelle;
  /** Bilder im Seiteninhalt dieser Seite, für „Bilder im Abschnitt gesehen“ */
  bilder: BilderSeite | null;
  verlauf: TagesPunkt[];
  ebene: Ebene;
  onEbene: (e: Ebene) => void;
  seit: Seit;
  onSeit?: (s: Seit) => void;
  /** Sitzungen je Ergebnis, der Satz zur Zuordnung und der Vergleich dieser Seite; null vor Version 5 */
  ergebnis?: ErgebnisBlock | null;
  /** Ausschnitt der Antwort: Anzeige, Traffic, Ergebnis (für die Heatmap und den Text am Block) */
  filter?: AnalyseFilter;
  vergleich?: boolean;
  onVergleich?: (an: boolean) => void;
  /** Schlüssel des Kunden, trennt die geladenen Heatmaps */
  kunde: string;
  heatmapHolen?: HeatmapHolen;
  heatmapLink: string | null;
  liveAdresse?: LiveAdresse;
  seiteAufnehmen?: SeiteAufnehmen;
  onNeuLaden: () => void;
  /** Ansicht beim Öffnen, Standard live */
  startModus?: Modus;
}

export function SeiteLesen(p: SeiteLesenProps) {
  const hid = useId();
  const { seite } = p;
  const g = geraetDerWahl(seite, p.geraet);
  // Die Ansicht folgt dem Gerät der Zahlen; ohne Sitzungen des gewählten Geräts dem gewählten Gerät selbst
  const ansichtGeraet: HeatmapGeraet = (g ? g.geraet === "Desktop" : p.geraet === "desktop") ? "desktop" : "handy";
  return <Block key={`${seite.seite}|${ansichtGeraet}|${g?.geraet ?? ""}`} {...p} hid={hid} g={g} ansichtGeraet={ansichtGeraet} />;
}

function Block({ seite, g, ansichtGeraet, hid, geraet, zeitraum, quelle, bilder, verlauf, ebene, onEbene, seit, onSeit, ergebnis, filter, vergleich, onVergleich, kunde, heatmapHolen, heatmapLink, liveAdresse, seiteAufnehmen, onNeuLaden, startModus }: SeiteLesenProps & { hid: string; g: SeitenverlaufGeraet | null; ansichtGeraet: HeatmapGeraet }) {
  const fenster = ANSICHT_FENSTER[ansichtGeraet];
  // Vergleich: beide Gruppen dieses Geräts, im Ausschnitt von Anzeige und Traffic
  const vg = (vergleich && ergebnis?.vergleich?.geraete.find((x) => x.geraet === (g?.geraet ?? (ansichtGeraet === "desktop" ? "Desktop" : "Mobile")))) || null;
  const vergleichAn = !!vergleich && !!ergebnis?.vergleich;
  const streifen = vergleichAn ? STREIFEN_JE_GRUPPE * 2 : STREIFEN;
  const kannLive = !!liveAdresse && !!seite.seiteInfo.url && darfScreenshot(seite.seiteInfo);
  const hatAufnahme = ansichtGeraet === "handy" && !!seite.screenshot;
  const [modus, setModus] = useState<Modus>(startModus ?? (kannLive ? "live" : "aufnahme"));
  const [runde, setRunde] = useState(1);
  const [live, setLive] = useState<{ zustand: "laedt" | "bereit" | "fehler"; geladen: string | null; hoehe: number | null; karte: Seitenkarte | null; fehler: string | null }>({ zustand: "laedt", geladen: null, hoehe: null, karte: null, fehler: null });
  const [bildHoehe, setBildHoehe] = useState<number | null>(null);
  const [bildKaputt, setBildKaputt] = useState(false);
  const [aktiv, setAktiv] = useState<number | null>(null);
  const [aufnahme, setAufnahme] = useState<{ laeuft: boolean; fehler: string | null }>({ laeuft: false, fehler: null });

  const spalte = useRef<HTMLDivElement>(null);
  const rahmen = useRef<HTMLDivElement>(null);
  const liste = useRef<HTMLOListElement>(null);
  const iframe = useRef<HTMLIFrameElement>(null);
  const [platz, setPlatz] = useState<number>(fenster.breite);

  // ── Breite der Seite in der Spalte
  useEffect(() => {
    const el = spalte.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const messen = () => setPlatz(Math.max(240, Math.floor(el.clientWidth - STREIFEN - 2)));
    messen();
    const b = new ResizeObserver(messen);
    b.observe(el);
    return () => b.disconnect();
  }, []);
  const breite = Math.min(ansichtGeraet === "handy" ? fenster.breite : DESKTOP_BREITE, platz - (streifen - STREIFEN));
  const k = breite / fenster.breite;

  // ── Live-Ansicht: nach dem Laden Höhe und Abschnitte aus dem Dokument lesen
  const messen = useCallback(() => {
    const f = iframe.current;
    const doc = f?.contentDocument;
    const win = f?.contentWindow;
    if (!f || !doc || !win || !doc.body) return;
    try {
      const roh = leseSeitenkarteImDokument(doc, win, { fensterHoehe: fenster.hoehe, fensterBreite: fenster.breite, maxAbschnitte: MAX_ABSCHNITTE, ueberschriftMax: ABSCHNITT_UEBERSCHRIFT_MAX, satzMax: ABSCHNITT_SATZ_MAX, knopfMax: ABSCHNITT_KNOPF_MAX, knoepfeMax: ABSCHNITT_KNOEPFE_MAX });
      const karte = seitenkarteAus(roh, { schluessel: seite.seite, quelle: "live", geraet: ansichtGeraet, stand: new Date().toISOString() });
      setLive((alt) => ({ ...alt, karte }));
    } catch {
      // ohne Abschnitte bleibt die Seite mit ihren Marken lesbar
    }
  }, [fenster, seite.seite, ansichtGeraet]);

  const nachmessen = useRef(0);
  const hoeheLesen = useCallback(() => {
    const doc = iframe.current?.contentDocument;
    if (!doc || !doc.body) return;
    const h = Math.min(MAX_HOEHE, Math.ceil(Math.max(doc.documentElement.scrollHeight, doc.body.scrollHeight)));
    setLive((alt) => {
      if (alt.hoehe !== null && (h <= alt.hoehe + 2 || nachmessen.current >= MAX_NACHMESSEN)) return alt;
      nachmessen.current++;
      return { ...alt, hoehe: h };
    });
  }, []);

  const geladenMerker = useRef<string | null>(null);
  function nachDemLaden() {
    const doc = iframe.current?.contentDocument;
    if (!doc || !doc.body) return setLive({ zustand: "fehler", geladen: null, hoehe: null, karte: null, fehler: "Die Live-Ansicht ist nicht lesbar." });
    const meta = (name: string): string | null => doc.querySelector(`meta[name="${name}"]`)?.getAttribute("content") ?? null;
    if (meta("zovany-live") !== "1") {
      let text = "Der Shop hat die Seite nicht geliefert.";
      try {
        const j = JSON.parse(doc.body.textContent ?? "") as { error?: unknown };
        if (typeof j.error === "string" && j.error.trim()) text = j.error.trim();
      } catch {
        // keine lesbare Meldung
      }
      setLive({ zustand: "fehler", geladen: null, hoehe: null, karte: null, fehler: text });
      if (hatAufnahme) setModus("aufnahme");
      return;
    }
    doc.documentElement.style.setProperty("overflow", "hidden");
    nachmessen.current = 0;
    const h = Math.min(MAX_HOEHE, Math.ceil(Math.max(doc.documentElement.scrollHeight, doc.body.scrollHeight)));
    setLive({ zustand: "bereit", geladen: meta("zovany-geladen"), hoehe: h, karte: null, fehler: null });
    // Die Fassung hat sich geändert: Versionen und Aufnahme neu holen, je Fassung einmal
    const abdruck = meta("zovany-fingerabdruck");
    if (meta("zovany-neue-version") === "1" && abdruck && geladenMerker.current !== abdruck) {
      geladenMerker.current = abdruck;
      angestossen.delete(`${kunde}|${seite.seite}`);
      onNeuLaden();
    }
  }

  // Bilder laden nach, die Seite wächst: Höhe und Abschnitte nachführen
  useEffect(() => {
    if (modus !== "live" || live.zustand !== "bereit") return;
    const doc = iframe.current?.contentDocument;
    if (!doc || !doc.body) return;
    let zeit: ReturnType<typeof setTimeout> | null = null;
    const spaeter = () => {
      if (zeit) clearTimeout(zeit);
      zeit = setTimeout(() => {
        hoeheLesen();
        messen();
      }, 180);
    };
    spaeter();
    const b = typeof ResizeObserver !== "undefined" ? new ResizeObserver(spaeter) : null;
    b?.observe(doc.body);
    const takt = setInterval(spaeter, 1500);
    const ende = setTimeout(() => clearInterval(takt), 20_000);
    return () => {
      if (zeit) clearTimeout(zeit);
      b?.disconnect();
      clearInterval(takt);
      clearTimeout(ende);
    };
  }, [modus, live.zustand, live.hoehe, runde, hoeheLesen, messen]);

  function neuLaden() {
    setLive({ zustand: "laedt", geladen: null, hoehe: null, karte: null, fehler: null });
    setRunde((n) => n + 1);
  }

  // ── Aufnahme: entsteht von selbst, wenn sie fehlt oder veraltet ist
  const lebt = useRef(true);
  useEffect(() => {
    lebt.current = true;
    return () => {
      lebt.current = false;
    };
  }, []);
  const faellig = useRef(!!seite.aufnahmeFaellig);
  useEffect(() => {
    faellig.current = !!seite.aufnahmeFaellig;
  }, [seite.aufnahmeFaellig]);

  const aufnehmen = useCallback(
    async (erzwingen: boolean) => {
      if (!seiteAufnehmen) return;
      setAufnahme({ laeuft: true, fehler: null });
      try {
        let r = await seiteAufnehmen(seite.seite, erzwingen);
        // ein anderer Lauf nimmt die Seite schon auf: warten, bis seine Aufnahme da ist
        for (let i = 0; r.zustand === "laeuft" && i < 8 && lebt.current; i++) {
          await new Promise((ok) => setTimeout(ok, 15_000));
          if (!lebt.current) return;
          onNeuLaden();
          r = await seiteAufnehmen(seite.seite, false);
        }
        if (!lebt.current) return;
        setAufnahme({ laeuft: false, fehler: r.zustand === "laeuft" ? "Die Aufnahme läuft noch. Lade die Seite in einer Minute neu." : null });
        setBildKaputt(false);
        onNeuLaden();
      } catch (e) {
        if (lebt.current) setAufnahme({ laeuft: false, fehler: e instanceof Error ? e.message : "Die Seite konnte nicht aufgenommen werden." });
      }
    },
    [seiteAufnehmen, seite.seite, onNeuLaden]
  );

  useEffect(() => {
    if (!seiteAufnehmen || !seite.aufnahmeFaellig || !darfScreenshot(seite.seiteInfo)) return;
    const merk = `${kunde}|${seite.seite}`;
    if (angestossen.has(merk)) return;
    angestossen.add(merk);
    void aufnehmen(false);
  }, [seiteAufnehmen, seite.aufnahmeFaellig, seite.seiteInfo, seite.seite, kunde, aufnehmen]);

  // ── Was gezeigt wird: Höhe der Ansicht, Abschnitte, Maßstab
  const gespeichert = ansichtGeraet === "handy" ? (seite.seitenkarte ?? null) : null;
  const karte = modus === "live" ? live.karte : gespeichert;
  const ansichtHoehe = modus === "live" ? live.hoehe : (gespeichert?.seitenHoehe ?? bildHoehe);
  const l = g?.seiteLesen ?? null;
  const m = useMemo(() => massstab(ansichtHoehe, g?.seitenHoehe ?? null), [ansichtHoehe, g?.seitenHoehe]);
  const hoehe = ansichtHoehe ? Math.round(ansichtHoehe * k) : null;
  const zuY = useCallback((tiefe: number): number => aufAnsicht(m, tiefe) * k, [m, k]);

  // Klicks je Abschnitt: die Klick-Ebene der Heatmap, einmal je Seite und Zeitraum
  const heatGeraet: HeatmapGeraet = g?.geraet === "Desktop" ? "desktop" : "handy";
  // Die Heatmap folgt demselben Ausschnitt wie die Zahlen: Anzeige, Traffic und Ergebnis
  const fKennung = filter?.kennung ?? null;
  const fTraffic = filter?.traffic ?? "alle";
  const fErgebnis = filter?.ergebnis ?? "alle";
  const klickFrage = useMemo(() => (heatmapHolen && g && g.sitzungen > 0 ? ({ seite: seite.seite, von: zeitraum.von, bis: zeitraum.bis, geraet: heatGeraet, art: "klick", kennung: fKennung, traffic: fTraffic, ergebnis: fErgebnis } as const) : null), [heatmapHolen, g, seite.seite, zeitraum.von, zeitraum.bis, heatGeraet, fKennung, fTraffic, fErgebnis]);
  const klicks = useHeatmap(heatmapHolen, kunde, klickFrage);
  const ebeneFrage = useMemo(() => (ebene !== "tiefe" && heatmapHolen ? ({ seite: seite.seite, von: zeitraum.von, bis: zeitraum.bis, geraet: heatGeraet, art: ebene, kennung: fKennung, traffic: fTraffic, ergebnis: fErgebnis } as const) : null), [ebene, heatmapHolen, seite.seite, zeitraum.von, zeitraum.bis, heatGeraet, fKennung, fTraffic, fErgebnis]);
  const heat = useHeatmap(heatmapHolen, kunde, ebeneFrage);

  const inhaltBilder = useMemo(() => bilder?.inhalt.find((x) => x.geraet === g?.geraet)?.bilder.map((x) => ({ bild: x.bild, oben: x.oben, anteil: x.anteil })) ?? [], [bilder, g?.geraet]);
  const abschnitte: SeiteLesenAbschnitt[] = useMemo(
    () => (karte ? abschnitteMitReichweite({ abschnitte: karte.abschnitte, kurve: l?.kurve ?? [], massstab: m, fensterHoehe: g?.fensterHoehe ?? null, bilder: inhaltBilder, klicks: klicks.daten?.punkte ?? null }) : []),
    [karte, l, m, g?.fensterHoehe, inhaltBilder, klicks.daten]
  );
  const marken = useMemo(() => markenMitAbschnitt(l?.marken ?? [], karte?.abschnitte ?? [], m), [l, karte, m]);
  const satz = useMemo(() => (l ? seiteLesenSatz({ marken, einzeln: l.einzeln, abschnitte, mitTiefe: l.mitTiefe, fensterHoehe: g?.fensterHoehe ?? null }) : null), [l, marken, abschnitte, g?.fensterHoehe]);

  // ── Vergleich: je Abschnitt der Wert beider Gruppen, an den Abschnitten der gezeigten Seite gerechnet
  const vergleichFenster = vg?.fensterHoehe ?? g?.fensterHoehe ?? null;
  const jeAbschnitt: Map<number, AbschnittVergleich> = useMemo(() => {
    const out = new Map<number, AbschnittVergleich>();
    if (!vg || !karte) return out;
    const wert = (s: VergleichSeite): Map<number, GruppenWert> => {
      const je = new Map<number, GruppenWert>();
      if (zeigtAnteile(s)) {
        for (const a of abschnitteMitReichweite({ abschnitte: karte.abschnitte, kurve: s.seiteLesen?.kurve ?? [], massstab: m, fensterHoehe: vergleichFenster })) je.set(a.nr, { anteil: a.erreicht, von: null, n: null });
      } else if (s.stufe === "beispiele") {
        const tiefen = s.seiteLesen?.einzelnSitzungen?.map((x) => x.tiefe) ?? s.seiteLesen?.einzeln ?? [];
        for (const a of karte.abschnitte) {
          const oben = vonAnsicht(m, a.oben);
          const n = vergleichFenster && oben <= vergleichFenster ? tiefen.length : tiefen.filter((t) => t >= oben - 5).length;
          je.set(a.nr, { anteil: null, von: tiefen.length, n });
        }
      }
      return je;
    };
    const k = wert(vg.kaeufer);
    const n = wert(vg.nichtkaeufer);
    for (const a of karte.abschnitte) {
      const kw = k.get(a.nr) ?? null;
      const nw = n.get(a.nr) ?? null;
      out.set(a.nr, { kaeufer: kw, nichtkaeufer: nw, unterschied: kw?.anteil !== null && kw?.anteil !== undefined && nw?.anteil !== null && nw?.anteil !== undefined ? kw.anteil - nw.anteil : null });
    }
    return out;
  }, [vg, karte, m, vergleichFenster]);

  // ── Linien mit Beschriftung
  const zehn = l?.marken.find((x) => Math.abs(x.anteil - 0.1) < 1e-9) ?? null;
  const ySchleier = zehn && hoehe && zuY(zehn.tiefe) < hoehe - 40 ? zuY(zehn.tiefe) : null;
  const pos = g?.position ?? null;
  // Kaufblock und Kaufknopf stehen dort, wo sie in der gezeigten Seite wirklich sind; ohne Messung an der Seite dort, wo die Besucher sie melden
  const kaufblock = karte?.kaufblock ? { oben: karte.kaufblock.oben * k, unten: karte.kaufblock.unten * k } : pos && pos.blockOben !== null && pos.blockUnten !== null ? { oben: zuY(pos.blockOben), unten: zuY(pos.blockUnten) } : null;
  const yKnopf = karte?.kaufknopfOben !== null && karte?.kaufknopfOben !== undefined ? karte.kaufknopfOben * k : pos ? zuY(pos.knopfOben) : null;
  const linien: Linie[] = useMemo(() => {
    if (!hoehe) return [];
    const out: Linie[] = [];
    // Das Ende des ersten Bildschirms ist die Fensterhöhe der Besucher, ohne Besucher die der Ansicht
    out.push({ art: "falz", y: g?.fensterHoehe ? zuY(g.fensterHoehe) : fenster.hoehe * k, text: "Ende des ersten Bildschirms" });
    if (vergleichAn) {
      // zwei Sätze Marken, jede mit ihrem Wort; unter 5 Sitzungen einer Gruppe jede Sitzung als kurzer Strich
      for (const id of GRUPPEN) {
        const s = vg ? (id === "gekauft" ? vg.kaeufer : vg.nichtkaeufer) : null;
        if (!s) continue;
        const wer = VERGLEICH_LABEL[id];
        if (zeigtAnteile(s)) {
          for (const a of VERGLEICH_MARKEN) {
            const x = s.seiteLesen?.marken.find((y) => Math.abs(y.anteil - a) < 1e-9);
            if (x) out.push({ art: LINIE_DER_GRUPPE[id], y: zuY(x.tiefe), anteil: a, text: gruppenMarkenText(wer, a) });
          }
        } else if (s.stufe === "beispiele") {
          const tiefen = s.seiteLesen?.einzelnSitzungen?.map((x) => x.tiefe) ?? s.seiteLesen?.einzeln ?? [];
          for (const t of tiefen) out.push({ art: LINIE_DER_GRUPPE[id], y: zuY(t), strich: true, text: vergleichFenster ? `${wer}: 1 Sitzung kam bis hier (${bs(t / vergleichFenster)})` : `${wer}: 1 Sitzung kam bis hier` });
        }
      }
    } else {
      for (const x of marken) out.push({ art: "marke", y: zuY(x.tiefe), anteil: x.anteil });
      (l?.einzeln ?? []).forEach((t) => out.push({ art: "sitzung", y: zuY(t), text: g?.fensterHoehe ? `1 Sitzung kam bis hier (${bs(t / g.fensterHoehe)})` : "1 Sitzung kam bis hier" }));
    }
    if (kaufblock) out.push({ art: "kaufblock", y: kaufblock.oben, text: "Kaufblock beginnt" });
    if (yKnopf !== null) out.push({ art: "kaufknopf", y: yKnopf, text: g?.bisKaufknopf && !vergleichAn ? `Kaufknopf, ${pz(g.bisKaufknopf.anteil)} kommen so weit` : "Kaufknopf" });
    if (ySchleier !== null && !vergleichAn) out.push({ art: "schleier", y: ySchleier, text: "was darunter steht, sehen 9 von 10 nicht" });
    return out.map((x) => ({ ...x, y: Math.max(0, Math.min(hoehe - 1, x.y)) }));
  }, [hoehe, g, fenster.hoehe, k, zuY, marken, l, kaufblock, yKnopf, ySchleier, vergleichAn, vg, vergleichFenster]);
  const beschriftungen = useMemo(() => beschrifte(linien), [linien]);

  // ── Synchron: beim Scrollen ist der sichtbare Abschnitt markiert
  const abschnitteRef = useRef(abschnitte);
  useEffect(() => {
    abschnitteRef.current = abschnitte;
  }, [abschnitte]);
  useEffect(() => {
    const el = rahmen.current;
    if (!el) return;
    let bild = 0;
    const lesen = () => {
      bild = 0;
      const stelle = (el.scrollTop + el.clientHeight * 0.3) / k;
      let treffer: number | null = null;
      for (const a of abschnitteRef.current) if (a.oben <= stelle) treffer = a.nr;
      setAktiv((alt) => (alt === treffer ? alt : treffer));
    };
    const beiScroll = () => {
      if (!bild) bild = requestAnimationFrame(lesen);
    };
    el.addEventListener("scroll", beiScroll, { passive: true });
    lesen();
    return () => {
      el.removeEventListener("scroll", beiScroll);
      if (bild) cancelAnimationFrame(bild);
    };
  }, [k, hoehe, abschnitte.length]);

  // der markierte Abschnitt bleibt in der Liste sichtbar, ohne die Seite zu bewegen
  useEffect(() => {
    const ul = liste.current;
    if (!ul || aktiv === null || ul.scrollHeight <= ul.clientHeight + 4) return;
    const li = ul.querySelector<HTMLElement>(`[data-abschnitt="${aktiv}"]`);
    if (!li) return;
    const oben = li.offsetTop - ul.offsetTop;
    if (oben < ul.scrollTop || oben + li.offsetHeight > ul.scrollTop + ul.clientHeight) ul.scrollTo({ top: Math.max(0, oben - 56), behavior: sanft() });
  }, [aktiv]);

  function zuAbschnitt(a: SeiteLesenAbschnitt) {
    const el = rahmen.current;
    if (!el) return;
    el.scrollTo({ top: Math.max(0, a.oben * k - 16), behavior: sanft() });
    const r = el.getBoundingClientRect();
    if (r.top < 0 || r.bottom > window.innerHeight) el.scrollIntoView({ block: "nearest", behavior: sanft() });
    setAktiv(a.nr);
  }

  const geo: Geometrie | null = hoehe && (heat.daten?.fensterHoehe ?? g?.fensterHoehe) ? { hoehe, breite, jeBildschirm: (heat.daten?.fensterHoehe ?? (g?.fensterHoehe as number)) * (m?.faktor ?? 1) * k, bildschirme: 1e6, grenze: null, restHoehe: 0 } : null;
  const heatFenster = heat.daten?.fensterHoehe ?? g?.fensterHoehe ?? null;
  const h = ebene !== "tiefe" ? heat.daten : null;

  const stand =
    modus === "live"
      ? live.zustand === "bereit"
        ? `Live vom Shop, geladen um ${live.geladen ? uhrzeit(live.geladen) : "eben"}, ohne Skripte. Nachgeladene Inhalte (z. B. Bewertungs-Widgets) können fehlen.`
        : live.zustand === "fehler"
          ? (live.fehler ?? "Die Live-Ansicht konnte nicht geladen werden.")
          : "Die Seite wird frisch vom Shop geladen …"
      : seite.screenshot
        ? `Aufnahme vom ${datumKurz(seite.screenshot.stand)}, ${uhrzeit(seite.screenshot.stand)} Uhr, im Handy-Format mit Skripten aufgenommen. Sie zeigt den Stand von damals.`
        : aufnahme.laeuft
          ? "Seite wird aufgenommen, rund 30 Sekunden."
          : "Von dieser Seite gibt es noch keine Aufnahme.";

  const ausschnitt = [fKennung ? `Anzeige ${fKennung}` : null, fTraffic !== "alle" ? `Traffic ${TRAFFIC_LABEL[fTraffic]}` : null, fErgebnis !== "alle" && !vergleichAn ? `Ergebnis ${ERGEBNIS_LABEL[fErgebnis]}` : null].filter((x): x is string => !!x);
  const einzelne: { gruppe: VergleichGruppeId | null; sitzungen: EinzelneSitzung[] }[] = vergleichAn
    ? GRUPPEN.map((id) => ({ gruppe: id, sitzungen: (vg ? (id === "gekauft" ? vg.kaeufer : vg.nichtkaeufer) : null)?.seiteLesen?.einzelnSitzungen ?? [] })).filter((x) => x.sitzungen.length > 0)
    : l?.einzelnSitzungen?.length
      ? [{ gruppe: fErgebnis === "gekauft" ? "gekauft" : fErgebnis === "nicht_gekauft" ? "nicht_gekauft" : null, sitzungen: l.einzelnSitzungen }]
      : [];
  const vermerke = vergleichAn
    ? [
        ...(vg ? vg.vermerke : [`Für ${geraet === "desktop" ? "den Desktop" : "das Handy"} gibt es im Ausschnitt keine Sitzung mit gemessenem Ergebnis. Du siehst die Seite ohne Marken.`]),
        ergebnis?.hinweis ?? null,
        ergebnis && ergebnis.tageOhneGruppen.length > 0 ? `${ergebnis.tageOhneGruppen.length === 1 ? "1 Tag zählt" : `${anzahl(ergebnis.tageOhneGruppen.length)} Tage zählen`} im Vergleich nicht mit, weil der Import dort noch kein Ergebnis je Sitzung kennt. Ein neuer Import holt das nach.` : null,
        fErgebnis !== "alle" ? `Der Vergleich zeigt beide Gruppen. Der Filter Ergebnis (${ERGEBNIS_LABEL[fErgebnis]}) gilt für die übrigen Blöcke der Seite.` : null,
        massstabSatz(m, modus === "live" ? "Live-Ansicht" : "Aufnahme"),
      ].filter((x): x is string => !!x)
    : [
    fErgebnis !== "alle" ? (ergebnis?.hinweis ?? null) : null,
    l && l.mitTiefe >= MARKEN_AB_SITZUNGEN && !l.belastbar ? `Nur Richtung, ${anzahl(l.mitTiefe)} Sitzungen mit gemessener Tiefe (unter ${BELASTBAR_AB_SITZUNGEN}).` : null,
    l && l.mitTiefe < MARKEN_AB_SITZUNGEN ? `${l.mitTiefe === 1 ? "1 Sitzung" : `${anzahl(l.mitTiefe)} Sitzungen`} mit gemessener Tiefe: zu wenige für Prozent-Marken, jede Sitzung steht als Strich an ihrer Tiefe.` : null,
    !l && g ? "Für dieses Gerät ist keine Tiefe gemessen, deshalb stehen keine Marken auf der Seite." : null,
    !g ? `Für ${geraet === "desktop" ? "den Desktop" : "das Handy"} hat diese Seite im Zeitraum keine Sitzung. Du siehst die Seite ohne Marken.` : null,
    massstabSatz(m, modus === "live" ? "Live-Ansicht" : "Aufnahme"),
    modus === "aufnahme" && ansichtGeraet === "desktop" ? "Die Aufnahme gibt es nur im Handy-Format. Für den Desktop zeigt die Live-Ansicht die Seite." : null,
  ].filter((x): x is string => !!x);
  const ueberschrift = vergleichAn ? (vg?.satz || "Käufer gegen Nichtkäufer: für dieses Gerät gibt es im Ausschnitt keine Sitzungen.") : (satz ?? "So sieht die Seite aus und so weit wird sie gelesen.");

  const optionen: (readonly [Modus, string])[] = [
    ["live", "Live"],
    ["aufnahme", seite.screenshot ? `Aufnahme vom ${datumKurz(seite.screenshot.stand)}` : "Aufnahme"],
  ];

  return (
    <section aria-labelledby={hid} className="min-w-0">
      <h2 id={hid} className="max-w-[62ch] text-balance text-[22px] font-semibold leading-snug tracking-tight text-slate-900 sm:text-[26px]">
        {ueberschrift}
      </h2>
      {vergleichAn && vg?.bilderSatz && <p className="mt-1.5 max-w-[62ch] text-[15px] font-medium text-slate-900">{vg.bilderSatz}</p>}
      <p className="mt-1.5 max-w-[75ch] text-[13px] text-slate-600">
        {vergleichAn
          ? `Seite lesen im Vergleich${vg ? `, ${geraetName(vg.geraet)}: ${anzahl(vg.kaeufer.sitzungen)} ${vg.kaeufer.sitzungen === 1 ? "Käufer-Sitzung" : "Käufer-Sitzungen"} (${anzahl(vg.kaeufer.mitTiefe)} mit gemessener Tiefe), ${anzahl(vg.nichtkaeufer.sitzungen)} ${vg.nichtkaeufer.sitzungen === 1 ? "Nichtkäufer-Sitzung" : "Nichtkäufer-Sitzungen"} (${anzahl(vg.nichtkaeufer.mitTiefe)} mit gemessener Tiefe)` : ""}.`
          : `Seite lesen${g ? `, ${geraetName(g.geraet)}${geraet === "alle" ? " (das Gerät mit den meisten Sitzungen)" : ""}, ${anzahl(g.sitzungen)} ${g.sitzungen === 1 ? "Sitzung" : "Sitzungen"}, davon ${anzahl(g.mitTiefe)} mit gemessener Tiefe` : ""}.`}{" "}
        {ausschnitt.length > 0 && `Ausschnitt: ${ausschnitt.join(", ")}. `}
        Eine Marke steht an der Tiefe, bis zu der der untere Rand des Fensters kam.
      </p>
      {vergleichAn && vg?.hypothese && (
        <p className="mt-3 max-w-[75ch] border-l-2 border-slate-900 pl-3 text-[14px] text-slate-900">
          <span className="font-semibold">Hypothese aus dem Vergleich.</span> {vg.hypothese}
        </p>
      )}

      <VersionsZeile className="mt-4" versionen={seite.versionen ?? []} verlauf={verlauf} seit={seit} onSeit={onSeit} seitAenderung={zeitraum.seitAenderung ?? null} />

      <div className="mt-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="flex min-w-0 flex-wrap items-end gap-x-5 gap-y-3">
          {kannLive && (
            <div className="min-w-0 space-y-1">
              <span className="block text-[12px] font-medium text-slate-600">Ansicht</span>
              <Umschalter label="Ansicht der Seite" wert={modus} onChange={setModus} optionen={optionen} />
            </div>
          )}
          {heatmapHolen && (
            <div className="min-w-0 space-y-1">
              <span className="block text-[12px] font-medium text-slate-600">Ebene auf der Seite</span>
              <Umschalter label="Ebene auf der Seite" wert={ebene} onChange={onEbene} optionen={EBENEN} />
            </div>
          )}
          {onVergleich && ergebnis?.vergleich && (
            <div className="min-w-0 space-y-1">
              <span className="block text-[12px] font-medium text-slate-600">Vergleichen</span>
              <Umschalter label="Vergleichen" wert={vergleichAn ? "an" : "aus"} onChange={(x: VergleichOption) => onVergleich(x === "an")} optionen={VERGLEICH_WAHL} />
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {modus === "live" && kannLive && (
            <Button type="button" variant="outline" size="sm" className="h-11 bg-white sm:h-8" onClick={neuLaden} disabled={live.zustand === "laedt"}>
              {live.zustand === "laedt" ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden /> : <RefreshCw aria-hidden />} Neu laden
            </Button>
          )}
          {seiteAufnehmen && darfScreenshot(seite.seiteInfo) && ansichtGeraet === "handy" && (
            <Button type="button" variant="outline" size="sm" className="h-11 bg-white sm:h-8" onClick={() => void aufnehmen(true)} disabled={aufnahme.laeuft}>
              {aufnahme.laeuft ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden /> : <Camera aria-hidden />} {aufnahme.laeuft ? "Nimmt auf …" : "Neu aufnehmen"}
            </Button>
          )}
        </div>
      </div>

      <p role="status" className={cn("mt-3 max-w-[85ch] text-[13px]", modus === "live" && live.zustand === "fehler" ? "text-red-700" : "text-slate-600")}>
        {stand}
        {aufnahme.laeuft && modus === "live" && <span className="ml-2 text-slate-500">Im Hintergrund wird die Seite aufgenommen, rund 30 Sekunden.</span>}
      </p>
      {aufnahme.fehler && (
        <p role="alert" className="mt-1 text-[13px] text-red-700">
          Aufnahme: {aufnahme.fehler}
        </p>
      )}

      <div className="mt-4 grid gap-x-8 gap-y-6 @4xl:grid-cols-[auto_minmax(0,1fr)]">
        {/* Die Seite */}
        <div ref={spalte} className={cn("min-w-0", ansichtGeraet === "handy" ? "@4xl:w-[26rem]" : "@4xl:w-[48.5rem]")}>
          <div
            ref={rahmen}
            role="region"
            tabIndex={0}
            aria-label={`Seite ${seite.name} zum Scrollen, ${modus === "live" ? "Live-Ansicht" : "Aufnahme"}`}
            className={cn("relative h-[80vh] [scrollbar-color:var(--color-slate-400)_transparent] [scrollbar-width:thin] max-h-[900px] min-h-[420px] overflow-y-auto overflow-x-hidden overscroll-contain rounded-lg border border-slate-300 bg-slate-100", FOKUS)}
            style={{ width: breite + streifen + 2 }}
          >
            <div className="relative" style={{ width: breite + streifen, height: hoehe ?? undefined, minHeight: hoehe ? undefined : "100%" }}>
              {/* Inhalt: die Seite selbst */}
              <div className="absolute left-0 top-0 overflow-hidden bg-white" style={{ width: breite, height: hoehe ?? "100%" }}>
                {modus === "live" && kannLive && liveAdresse ? (
                  <iframe
                    key={runde}
                    ref={iframe}
                    title={`Live-Ansicht von ${seite.name}`}
                    src={liveAdresse(seite.seite, ansichtGeraet, runde)}
                    sandbox="allow-same-origin"
                    scrolling="no"
                    tabIndex={-1}
                    aria-hidden
                    onLoad={nachDemLaden}
                    className="block border-0"
                    style={{ width: fenster.breite, height: live.hoehe ?? fenster.hoehe, transform: `scale(${k})`, transformOrigin: "0 0", pointerEvents: "none" }}
                  />
                ) : seite.screenshot && !bildKaputt && ansichtGeraet === "handy" ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={seite.screenshot.url}
                    alt={`Screenshot der Seite ${seite.name} im Handy-Format, aufgenommen am ${datumKurz(seite.screenshot.stand)}`}
                    draggable={false}
                    onLoad={(e) => setBildHoehe(Math.round((e.currentTarget.naturalHeight / Math.max(1, e.currentTarget.naturalWidth)) * fenster.breite))}
                    onError={() => setBildKaputt(true)}
                    className="block h-auto w-full"
                  />
                ) : null}
              </div>

              {!hoehe && (
                <div className="absolute inset-0 grid place-items-center px-6 text-center" style={{ width: breite }}>
                  <p role="status" className="flex max-w-[30ch] flex-col items-center gap-2 text-[13px] text-slate-600">
                    {(modus === "live" ? live.zustand === "laedt" : aufnahme.laeuft) && <Loader2 className="size-5 animate-spin motion-reduce:animate-none" aria-hidden />}
                    {modus === "live" ? (live.zustand === "fehler" ? "Die Live-Ansicht ist nicht da. Wähle die Aufnahme oder lade neu." : "Die Seite wird geladen …") : aufnahme.laeuft ? "Seite wird aufgenommen, rund 30 Sekunden." : seite.seiteInfo.artLabel}
                  </p>
                </div>
              )}

              {hoehe && (
                <>
                  {/* Schleier: was nur noch 10 Prozent erreichen */}
                  {ySchleier !== null && !vergleichAn && <div aria-hidden className="pointer-events-none absolute left-0" style={{ top: ySchleier, width: breite, height: hoehe - ySchleier, background: "color-mix(in srgb, var(--z-page, #fff) 46%, transparent)" }} />}

                  {h && h.punkte.length > 0 && geo && heatFenster && <HeatEbene punkte={h.punkte} max={h.max} geo={geo} fensterHoehe={heatFenster} einzeln={!h.belastbar} gross />}

                  {/* Kaufblock als Spanne am linken Rand */}
                  {kaufblock && kaufblock.unten > kaufblock.oben && <div aria-hidden className="pointer-events-none absolute left-0 w-1 rounded-r-sm" style={{ top: kaufblock.oben, height: Math.max(6, kaufblock.unten - kaufblock.oben), background: BALKEN }} />}

                  <Linien linien={linien} beschriftungen={beschriftungen} breite={breite} vergleich={vergleichAn} />

                  {/* Streifen: wie viele noch da sind; im Vergleich je Gruppe einer */}
                  {vergleichAn ? (
                    GRUPPEN.map((id, i) => {
                      const s = vg ? (id === "gekauft" ? vg.kaeufer : vg.nichtkaeufer) : null;
                      return <Streifen key={id} kurve={s && zeigtAnteile(s) ? (s.seiteLesen?.kurve ?? []) : []} zuY={zuY} hoehe={hoehe} links={breite + i * STREIFEN_JE_GRUPPE} fensterY={vergleichFenster ? zuY(vergleichFenster) : 0} breite={STREIFEN_JE_GRUPPE} farbe={VERGLEICH_FARBE[id]} />;
                    })
                  ) : (
                    <Streifen kurve={l?.kurve ?? []} zuY={zuY} hoehe={hoehe} links={breite} fensterY={g?.fensterHoehe ? zuY(g.fensterHoehe) : 0} />
                  )}
                </>
              )}
            </div>
          </div>

          <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-slate-600" style={{ maxWidth: breite + streifen + 2 }}>
            {vergleichAn ? (
              <>
                <li className="inline-flex items-center gap-1.5">
                  <GruppenZeichen gruppe="gekauft" /> Käufer, durchgezogen, die kräftige Linie ist die Hälfte
                </li>
                <li className="inline-flex items-center gap-1.5">
                  <GruppenZeichen gruppe="nicht_gekauft" /> Nichtkäufer, gestrichelt
                </li>
                <li>Streifen rechts: links Käufer, rechts Nichtkäufer, je blasser, desto weniger sind noch da</li>
              </>
            ) : (
              <>
                <li className="inline-flex items-center gap-1.5">
                  <span aria-hidden className="inline-block h-0.5 w-4 rounded-full" style={{ background: BALKEN }} /> Reichweite, die kräftige Linie ist die Hälfte
                </li>
                <li className="inline-flex items-center gap-1.5">
                  <span aria-hidden className="inline-block h-3 w-1.5 rounded-sm" style={{ background: `linear-gradient(to bottom, ${BALKEN}, color-mix(in srgb, ${BALKEN} 15%, transparent))` }} /> Streifen rechts: je blasser, desto weniger sind noch da
                </li>
              </>
            )}
            {yKnopf !== null && (
              <li className="inline-flex items-center gap-1.5">
                <span aria-hidden className={cn("inline-block h-0.5 w-4 rounded-full", vergleichAn && "bg-slate-900")} style={vergleichAn ? undefined : { background: ABBRUCH }} /> Kaufknopf
              </li>
            )}
            {h && h.punkte.length > 0 && ebene !== "tiefe" && (
              <li className="inline-flex items-center gap-1.5">
                <span aria-hidden className="inline-block size-2.5 rounded-full bg-current text-indigo-600" /> {HEATMAP_ART_LABEL[ebene]}, {h.belastbar ? "je kräftiger, desto mehr" : "jeder Punkt eine Stelle"}
              </li>
            )}
          </ul>
        </div>

        {/* Die Abschnitte: so hoch wie der Rahmen der Seite, die Liste scrollt in sich */}
        <div className="flex min-w-0 flex-col gap-4 @4xl:h-[80vh] @4xl:max-h-[900px] @4xl:min-h-[420px]">
          {vermerke.length > 0 && (
            <ul className="space-y-1 text-[13px] text-slate-700">
              {vermerke.map((v) => (
                <li key={v} className="w-fit max-w-full rounded-md border border-dashed border-slate-400 px-2 py-1">
                  {v}
                </li>
              ))}
            </ul>
          )}

          {einzelne.map((e) => (
            <EinzelneSitzungen key={e.gruppe ?? "alle"} gruppe={e.gruppe} sitzungen={e.sitzungen} fensterHoehe={(vergleichAn ? vergleichFenster : g?.fensterHoehe) ?? null} />
          ))}

          <AbschnittListe ref={liste} abschnitte={abschnitte} aktiv={aktiv} onWahl={zuAbschnitt} vergleich={vergleichAn ? jeAbschnitt : null} mitReichweite={!!l} laedt={modus === "live" ? live.zustand !== "fehler" && !live.karte : aufnahme.laeuft} modus={modus} klicksGeladen={!!klicks.daten} />
        </div>
      </div>

      {(ebene !== "tiefe" || heatmapLink) && (
        <div className="mt-6 grid max-w-[44rem] gap-4">
          {ebene !== "tiefe" &&
            (heat.fehler ? (
              <div role="alert" className="space-y-2 text-[13px] text-red-700">
                <p>{heat.fehler}</p>
                <Button type="button" size="sm" variant="outline" className="h-11 sm:h-8" onClick={heat.neu}>
                  Noch einmal laden
                </Button>
              </div>
            ) : heat.daten ? (
              <HeatZahlen h={heat.daten} ebene={ebene} />
            ) : (
              <p role="status" className="flex items-center gap-2 text-[13px] text-slate-600">
                <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden /> {HEATMAP_ART_LABEL[ebene]} werden aus PostHog geladen …
              </p>
            ))}
          {h && ebene !== "tiefe" && <p className="sr-only">{`Ebene ${HEATMAP_ART_LABEL[ebene]}: ${ebeneZahl(ebene, h.anzahl)} auf der Seite.`}</p>}

          {heatmapLink && (
            <p>
              <AussenLink href={heatmapLink} label={`Heatmap von ${seite.name} in PostHog öffnen`}>
                Heatmap in PostHog
              </AussenLink>
            </p>
          )}
        </div>
      )}

      {/* Dieselben Linien als Liste, für Vorleser */}
      <div className="sr-only">
        <h3>Linien auf der Seite</h3>
        <ul>
          {g?.fensterHoehe ? <li>{`Ende des ersten Bildschirms bei ${anzahl(g.fensterHoehe)} Pixeln.`}</li> : null}
          {vergleichAn && linien.filter((x) => x.art === "kaeufer" || x.art === "nichtkaeufer").map((x, i) => <li key={`v${i}`}>{x.text}</li>)}
          {!vergleichAn && marken.map((x) => (
            <li key={x.anteil}>{`${pz(x.anteil)} der Sitzungen kommen mindestens ${x.bildschirme !== null ? bs(x.bildschirme) : `${anzahl(x.tiefe)} Pixel`} tief${x.abschnitt ? `, bis zum Abschnitt ${x.abschnitt.name}` : ""}.`}</li>
          ))}
          {(vergleichAn ? [] : (l?.einzeln ?? [])).map((t, i) => (
            <li key={`${t}-${i}`}>{`Eine Sitzung kam ${g?.fensterHoehe ? bs(t / g.fensterHoehe) : `${anzahl(t)} Pixel`} tief.`}</li>
          ))}
          {pos && g?.fensterHoehe ? <li>{`Der Kaufknopf liegt ${bs(pos.knopfOben / g.fensterHoehe)} tief${g.bisKaufknopf ? `, ${pz(g.bisKaufknopf.anteil)} kommen so weit` : ""}.`}</li> : null}
        </ul>
      </div>

      <QuelleAufklapper quelle={quelle} was="Seite lesen" className="mt-1" />
      {vergleichAn && ergebnis && <QuelleAufklapper quelle={ergebnis.quelle} was="Vergleich Käufer gegen Nichtkäufer" className="mt-1" />}
    </section>
  );
}

// ─────────────── Linien ───────────────

const STAERKE: Record<string, number> = { "0.9": 0.95, "0.75": 0.8, "0.5": 1, "0.25": 0.6, "0.1": 0.5 };

/** Zeichen einer Gruppe: Käufer durchgezogen, Nichtkäufer gestrichelt, dazu die Farbe */
function GruppenZeichen({ gruppe, className }: { gruppe: VergleichGruppeId; className?: string }) {
  return <span aria-hidden className={cn("inline-block w-4 shrink-0 border-t-[3px]", gruppe === "nicht_gekauft" ? "border-dashed" : "border-solid", className)} style={{ borderColor: VERGLEICH_FARBE[gruppe] }} />;
}

interface GruppenWert {
  /** Anteil, der den Anfang erreicht; null unter 5 Sitzungen */
  anteil: number | null;
  /** unter 5 Sitzungen: n von so vielen Sitzungen kamen bis hier */
  von: number | null;
  n: number | null;
}
interface AbschnittVergleich {
  kaeufer: GruppenWert | null;
  nichtkaeufer: GruppenWert | null;
  unterschied: number | null;
}

/** Wenige Sitzungen: jede einzeln mit ihrer Tiefe und dem Link zu ihrer Aufnahme */
function EinzelneSitzungen({ gruppe, sitzungen, fensterHoehe }: { gruppe: VergleichGruppeId | null; sitzungen: EinzelneSitzung[]; fensterHoehe: number | null }) {
  const wer = gruppe ? VERGLEICH_LABEL[gruppe] : null;
  return (
    <div className="min-w-0">
      <h3 className="flex items-center gap-2 text-[15px] font-semibold text-slate-900">
        {gruppe && <GruppenZeichen gruppe={gruppe} />}
        {sitzungen.length === 1 ? `Die eine ${wer ? `${wer}-Sitzung` : "Sitzung"}` : `Die ${sitzungen.length} ${wer ? `${wer}-Sitzungen` : "Sitzungen"} einzeln`}
      </h3>
      <p className="mt-0.5 max-w-[70ch] text-[12px] text-slate-500">Sieh dir an, was diese Besucher auf der Seite getan haben. Eine Aufnahme gibt es nur, wenn der Besucher zugestimmt hat.</p>
      <ul className="mt-2 divide-y divide-slate-100 border-y border-slate-200">
        {sitzungen.map((x) => (
          <li key={x.id} className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1 px-2 py-1.5 text-[13px] text-slate-900">
            <span className="tabular-nums">kam {fensterHoehe ? bs(x.tiefe / fensterHoehe) : `${anzahl(x.tiefe)} Pixel`} tief</span>
            {x.aufnahme ? (
              <AussenLink href={x.aufnahme} label={`Aufnahme der ${wer ? `${wer}-Sitzung` : "Sitzung"} in PostHog öffnen, sie kam ${fensterHoehe ? bs(x.tiefe / fensterHoehe) : `${anzahl(x.tiefe)} Pixel`} tief`}>
                Aufnahme ansehen
              </AussenLink>
            ) : (
              <span className="text-slate-600">keine Aufnahme</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Linien({ linien, beschriftungen, breite, vergleich = false }: { linien: Linie[]; beschriftungen: ReturnType<typeof beschrifte>; breite: number; vergleich?: boolean }) {
  const huelle = useRef<HTMLDivElement>(null);
  const [oben, setOben] = useState<number[]>([]);

  // Beschriftungen beginnen an ihrer Linie und rutschen unter die davor, wenn sie sich sonst überdecken würden
  useLayoutEffect(() => {
    const el = huelle.current;
    if (!el) return;
    const chips = Array.from(el.querySelectorAll<HTMLElement>("[data-beschriftung]"));
    const neu = stapleBeschriftungen(beschriftungen.map((b, i) => ({ y: b.y + 3, hoehe: chips[i]?.offsetHeight ?? 22 })));
    setOben((alt) => (alt.length === neu.length && alt.every((x, i) => Math.abs(x - neu[i]) < 0.5) ? alt : neu));
  }, [beschriftungen, breite]);

  return (
    <div ref={huelle} aria-hidden className="pointer-events-none absolute left-0 top-0" style={{ width: breite }}>
      {linien.map((l, i) => {
        if (l.art === "kaufblock" || l.art === "schleier") return null;
        if (l.art === "sitzung") return <span key={`s${i}`} className="absolute right-0 block h-0.5 w-9 rounded-l-full" style={{ top: l.y - 1, background: BALKEN }} />;
        if (l.art === "falz") return <span key={`f${i}`} className="absolute inset-x-0 block h-px bg-slate-900" style={{ top: l.y }} />;
        if (l.art === "kaufknopf") return <span key={`k${i}`} className={cn("absolute inset-x-0 block h-0.5", vergleich && "bg-slate-900")} style={{ top: l.y - 1, ...(vergleich ? {} : { background: ABBRUCH }) }} />;
        if (l.art === "kaeufer" || l.art === "nichtkaeufer") {
          const gruppe: VergleichGruppeId = l.art === "kaeufer" ? "gekauft" : "nicht_gekauft";
          const dick = l.strich || Math.abs((l.anteil ?? 0) - 0.5) < 1e-9 ? 3 : 2;
          return <span key={`g${i}`} className={cn("absolute block", l.strich ? "right-0 w-12" : "inset-x-0", gruppe === "nicht_gekauft" ? "border-dashed" : "border-solid")} style={{ top: l.y - dick / 2, borderTopWidth: dick, borderColor: VERGLEICH_FARBE[gruppe] }} />;
        }
        const halb = Math.abs((l.anteil ?? 0) - 0.5) < 1e-9;
        return <span key={`m${i}`} className="absolute inset-x-0 block" style={{ top: l.y - (halb ? 1.5 : 0.5), height: halb ? 3 : 1, background: BALKEN, opacity: STAERKE[String(l.anteil)] ?? 0.7 }} />;
      })}
      {beschriftungen.map((b, i) => (
        <span
          key={`${b.y}-${b.text}`}
          data-beschriftung
          className={cn("absolute left-2 block w-fit rounded-[5px] px-1.5 py-0.5 text-[12px] leading-[1.35] text-slate-900 shadow-[0_1px_2px_rgb(0_0_0/0.18)]", b.betont || b.linien.some((x) => (x.art === "kaeufer" || x.art === "nichtkaeufer") && Math.abs((x.anteil ?? 0) - 0.5) < 1e-9) ? "font-semibold" : "font-medium")}
          style={{ top: oben[i] ?? b.y + 3, maxWidth: breite - 16, background: "var(--z-card, #fff)" }}
        >
          {b.linien.some((x) => x.art === "kaeufer") && <GruppenZeichen gruppe="gekauft" className="mr-1.5 align-middle" />}
          {b.linien.some((x) => x.art === "nichtkaeufer") && <GruppenZeichen gruppe="nicht_gekauft" className="mr-1.5 align-middle" />}
          {b.text}
        </span>
      ))}
    </div>
  );
}

/** Schmaler Streifen rechts an der Seite: die Deckkraft folgt der Reichweite */
function Streifen({ kurve, zuY, hoehe, links, fensterY, breite = STREIFEN, farbe: ton = BALKEN }: { kurve: { tiefe: number; anteil: number }[]; zuY: (t: number) => number; hoehe: number; links: number; fensterY: number; breite?: number; farbe?: string }) {
  const verlauf = useMemo(() => {
    if (!kurve.length) return null;
    const farbe = (a: number) => `color-mix(in srgb, ${ton} ${Math.round(Math.max(0.04, Math.min(1, a)) * 100)}%, transparent)`;
    const stopps: string[] = [];
    let von = 0;
    // bis zum Ende des ersten Bildschirms sind alle da
    const erste = Math.max(0, Math.min(hoehe, fensterY));
    if (erste > 0) {
      stopps.push(`${farbe(1)} 0px`, `${farbe(1)} ${erste}px`);
      von = erste;
    }
    for (const p of kurve) {
      const bis = Math.max(von, Math.min(hoehe, zuY(p.tiefe)));
      if (bis <= von) continue;
      stopps.push(`${farbe(p.anteil)} ${von}px`, `${farbe(p.anteil)} ${bis}px`);
      von = bis;
    }
    if (von < hoehe) stopps.push(`${farbe(0)} ${von}px`, `${farbe(0)} ${hoehe}px`);
    return `linear-gradient(to bottom, ${stopps.join(", ")})`;
  }, [kurve, zuY, hoehe, fensterY, ton]);
  return <div aria-hidden className="pointer-events-none absolute top-0 border-l border-slate-300" style={{ left: links, width: breite, height: hoehe, background: verlauf ?? undefined }} />;
}

// ─────────────── Abschnitte ───────────────

function GruppenAnteil({ gruppe, wert }: { gruppe: VergleichGruppeId; wert: GruppenWert | null }) {
  const wer = VERGLEICH_LABEL[gruppe];
  if (!wert || (wert.anteil === null && wert.von === null)) return <span className="inline-flex items-center gap-1.5 text-slate-600"><GruppenZeichen gruppe={gruppe} /> {wer}: nicht gemessen</span>;
  if (wert.anteil === null) return <span className="inline-flex items-center gap-1.5 text-slate-900"><GruppenZeichen gruppe={gruppe} /> {wer}: <span className="font-semibold tabular-nums">{wert.n} von {wert.von}</span> {wert.von === 1 ? "Sitzung" : "Sitzungen"}</span>;
  return (
    <span className="inline-flex items-center gap-1.5 text-slate-900">
      <GruppenZeichen gruppe={gruppe} /> {wer} <span className="font-semibold tabular-nums">{pz(wert.anteil)}</span>
      <span aria-hidden className="inline-block h-1 w-12 overflow-hidden rounded-full bg-slate-100">
        <span className="block h-full rounded-full" style={{ width: `max(${wert.anteil * 100}%, 2px)`, background: VERGLEICH_FARBE[gruppe] }} />
      </span>
    </span>
  );
}

function AbschnittListe({ ref, abschnitte, aktiv, onWahl, mitReichweite, laedt, modus, klicksGeladen, vergleich = null }: { ref: React.Ref<HTMLOListElement>; abschnitte: SeiteLesenAbschnitt[]; aktiv: number | null; onWahl: (a: SeiteLesenAbschnitt) => void; mitReichweite: boolean; laedt: boolean; modus: Modus; klicksGeladen: boolean; vergleich?: Map<number, AbschnittVergleich> | null }) {
  const ersteOhneMehrheit = vergleich ? null : (abschnitte.find((a) => a.mehrheit === false)?.nr ?? null);
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <h3 className="text-[15px] font-semibold text-slate-900">
        {abschnitte.length ? `${abschnitte.length} Abschnitte der Seite` : "Abschnitte der Seite"}
      </h3>
      <p className="mt-0.5 max-w-[70ch] text-[12px] text-slate-500">
        In der Reihenfolge der Seite, {modus === "live" ? "eben an der Live-Ansicht gemessen" : "aus der Aufnahme"}. Ein Abschnitt bringt dich im Bild an seine Stelle. {vergleich ? "Je Abschnitt steht, wie viele Käufer und wie viele Nichtkäufer seinen Anfang erreichen, und der Unterschied in Prozentpunkten." : mitReichweite ? "Die Zahl rechts sagt, wie viele Besucher seinen Anfang erreichen." : ""}
      </p>
      {!abschnitte.length ? (
        <p role="status" className="mt-3 flex items-center gap-2 rounded-lg border border-dashed border-slate-300 px-4 py-5 text-[13px] text-slate-600">
          {laedt && <Loader2 className="size-4 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden />}
          {laedt ? "Die Abschnitte werden gelesen …" : modus === "live" ? "Die Abschnitte dieser Seite ließen sich nicht lesen." : "Die Abschnitte werden mit der nächsten Aufnahme gelesen."}
        </p>
      ) : (
        <ol ref={ref} className="mt-3 min-h-0 flex-1 divide-y divide-slate-100 border-y border-slate-200 [scrollbar-color:var(--color-slate-400)_transparent] [scrollbar-width:thin] @4xl:overflow-y-auto @4xl:overscroll-contain">
          {abschnitte.map((a) => {
            const v = vergleich?.get(a.nr) ?? null;
            const leise = !vergleich && a.mehrheit === false;
            const an = aktiv === a.nr;
            const zeile = [
              ABSCHNITT_ART_LABEL[a.art],
              a.vonBildschirme !== null && a.bisBildschirme !== null ? `${eineStelle.format(a.vonBildschirme)} bis ${bs(a.bisBildschirme)}` : null,
              a.klicks !== null && klicksGeladen ? `${anzahl(a.klicks)} ${a.klicks === 1 ? "Klick" : "Klicks"}` : null,
              a.bilderGesehen.length ? a.bilderGesehen.slice(0, 3).map((b) => `Bild ${b.bild} sehen ${b.anteil === null ? "?" : pz(b.anteil)}`).join(", ") + (a.bilderGesehen.length > 3 ? ` und ${a.bilderGesehen.length - 3} weitere` : "") : a.bilder ? `${a.bilder} ${a.bilder === 1 ? "Bild" : "Bilder"}` : null,
            ].filter(Boolean);
            return (
              <li key={a.nr} data-abschnitt={a.nr}>
                {a.nr === ersteOhneMehrheit && (
                  <p className="flex items-center gap-2 px-2 pb-1 pt-3 text-[12px] font-medium text-slate-700">
                    <span aria-hidden className="block h-0.5 w-5 rounded-full" style={{ background: ABBRUCH }} />
                    Ab hier sieht die Mehrheit nicht, was auf der Seite steht
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => onWahl(a)}
                  aria-current={an ? "true" : undefined}
                  className={cn("grid min-h-11 w-full grid-cols-[1.75rem_minmax(0,1fr)_auto] items-start gap-x-2 rounded-md px-2 py-2.5 text-left transition-colors hover:bg-slate-100 motion-reduce:transition-none", an && "bg-slate-100", FOKUS)}
                >
                  <span className="pt-0.5 text-[12px] tabular-nums text-slate-500">{a.nr}</span>
                  <span className="min-w-0">
                    <span className={cn("block text-[14px] leading-snug [overflow-wrap:anywhere]", leise ? "font-medium text-slate-600" : "font-semibold text-slate-900")}>{a.ueberschrift ?? a.ersterSatz ?? ABSCHNITT_ART_LABEL[a.art]}</span>
                    {a.ueberschrift && a.ersterSatz && <span className="mt-0.5 line-clamp-2 block text-[12px] leading-snug text-slate-500">{a.ersterSatz}</span>}
                    <span className="mt-1 block text-[12px] leading-snug text-slate-600">{zeile.join(" · ")}</span>
                    {leise && <span className="mt-0.5 block text-[12px] text-slate-600">sieht die Mehrheit nicht</span>}
                    {vergleich && (
                      <span className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px]">
                        <GruppenAnteil gruppe="gekauft" wert={v?.kaeufer ?? null} />
                        <GruppenAnteil gruppe="nicht_gekauft" wert={v?.nichtkaeufer ?? null} />
                        {v && v.unterschied !== null && <span className="font-medium tabular-nums text-slate-900">Unterschied {punkte(v.unterschied)}</span>}
                      </span>
                    )}
                  </span>
                  <span className={cn("shrink-0 text-right", vergleich ? "w-0" : "w-[4.25rem]")}>
                    {vergleich ? null : a.erreicht !== null ? (
                      <>
                        <span className={cn("block text-[14px] tabular-nums", leise ? "text-slate-600" : "font-semibold text-slate-900")}>{pz(a.erreicht)}</span>
                        <span aria-hidden className="mt-1 block h-1 overflow-hidden rounded-full bg-slate-100">
                          <span className="block h-full rounded-full" style={{ width: `max(${a.erreicht * 100}%, 2px)`, background: leise ? ABBRUCH : BALKEN }} />
                        </span>
                        <span className="sr-only">erreichen den Anfang</span>
                      </>
                    ) : (
                      <span className="sr-only">Reichweite nicht gemessen</span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
