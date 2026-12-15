/**
 * SEITEN-ANALYSE · alles, was PostHog über das Verhalten auf den Seiten weiß, je Zielseite und je Anzeige.
 *
 * Eigener Bereich `/seiten-analyse`. Baut auf dem Seiten-Funnel auf (src/types/seiten-funnel.ts, gleiche Zählweise,
 * gleiche Zuordnung Kennung → Anzeige) und ergänzt, was ein Performance-Marketer zum Entscheiden braucht:
 *
 *   seiten      Übersicht aller Zielseiten mit Identität (Name, Seitenart, Adresse, Vorschaubild), ergänzt 29.09.2026
 *   bilder      welche Bilder der Galerie und des Seiteninhalts gesehen werden, je Seite und Gerät, ergänzt 29.09.2026
 *   heatmap     Klicks, Rage-Klicks, tote Klicks, Bewegung und Scrolltiefe je Seite (live aus PostHog, eigener Endpunkt)
 *   lage        Funnel des Ausschnitts, Ankunft (Meta-Link-Klicks gegen angekommene Sitzungen), Verlauf je Tag
 *   seitenverlauf  wo Kaufblock und Kaufknopf auf der Seite stehen und wie tief die Sitzungen kommen, je Zielseite
 *                  und Gerät (ergänzt 29.09.2026)
 *   seite lesen    die echte Seite mit Reichweiten-Marken und ihren Abschnitten (am Seitenverlauf je Gerät als
 *                  `seiteLesen`), dazu die Versionen der Seite (`versionen`), ergänzt 29.09.2026 (Version 4)
 *   ergebnis       Filter nach dem Ergebnis der Sitzung (gekauft, Kaufknopf geklickt ohne Kauf, nicht gekauft) und der
 *                  Vergleich Käufer gegen Nichtkäufer an der Seite, ergänzt 29.09.2026 (Version 5)
 *   befunde     auffällige Stellen mit Beleg, sortiert nach verlorenen Sitzungen
 *   funnel      Zielseiten und Kampagne → Ad Set → Anzeige (aus dem Seiten-Funnel)
 *   segmente    Gerät, Browser (In-App Facebook/Instagram), Betriebssystem, Land, Stunde, neu/wieder, Kanal
 *   klicks      geklickte Elemente je Seite ($autocapture), Rage-Klicks ($rageclick), Weg zum Kaufknopf
 *   lesetiefe   wie weit die Einstiegsseite gelesen wird (Scrolltiefe), Zeit bis Kaufblock, Kaufknopf im Bild und Klick
 *   tempo       Web Vitals je Seite und Gerät ($web_vitals): LCP, INP, CLS, FCP als 75. Perzentil
 *   checkout    Schritte im Shopify-Checkout (Custom Pixel) bis zum Kauf
 *   wege        Folgeseite nach dem Einstieg, Ausstiegsseite
 *   sitzungen   einzelne Sitzungen mit Link zur Aufnahme (live aus PostHog, eigener Endpunkt)
 *   messung     Einwilligung, gemessene Schritte, Import-Stand, ausgeschlossene Sitzungen
 *
 * Jeder Block trägt seine `quelle`: Ereignisse, Zählregel, Basis, Stand, Links nach PostHog und das HogQL im Wortlaut.
 * Keine erfundenen Zahlen: nicht gemessen ist `null` und wird leer gezeigt, nie 0.
 *
 * Speicherung: additive Tagesfakten in `SeitenFaktTag` (Sitzung zählt an dem Tag, an dem sie beginnt, Zeitzone der
 * Verbindung). Verteilungen statt Mediane, damit jeder Zeitraum exakt bleibt. Die Ansicht liest nur aus der Datenbank;
 * nur die Sitzungsliste fragt PostHog live.
 */

import { z } from "zod";
import type { FunnelSchrittId, FunnelZeile, PosthogVerbindungAnsicht, SeitenKennzahlen, SeitenSignal, SchrittZahlen } from "./seiten-funnel";

/** Ereignisse des Themes für Bilder (seit dem Theme-Stand vom 29.09.2026) */
export const BILD_EREIGNIS = { galerie: "gallery_image_viewed", seite: "page_image_viewed" } as const;

/** Ab so vielen Sitzungen gilt eine Zeile als belastbar (wie SIGNAL_MIN_SITZUNGEN im Seiten-Funnel) */
export const BELASTBAR_AB_SITZUNGEN = 30;

/** Schwellen nach Google Web Vitals (web.dev/vitals): gut bis einschließlich `gut`, schlecht über `schlecht` */
export const TEMPO_SCHWELLEN = {
  lcp: { gut: 2500, schlecht: 4000, einheit: "ms" },
  inp: { gut: 200, schlecht: 500, einheit: "ms" },
  cls: { gut: 0.1, schlecht: 0.25, einheit: "" },
  fcp: { gut: 1800, schlecht: 3000, einheit: "ms" },
} as const;
export type TempoWert = keyof typeof TEMPO_SCHWELLEN;
export type TempoUrteil = "gut" | "mittel" | "schlecht";

// ───────────────────────────────────────────────────────────── Quelle

/** Woher ein Block seine Zahlen hat. Steht an jedem Block, in der Oberfläche aufklappbar, für Agenten im JSON. */
export interface Quelle {
  system: "posthog" | "meta" | "zovany";
  /** PostHog-Ereignisse bzw. Tabellen (`$pageview`, `sessions`, `$autocapture` …), Meta: Feld der Insights */
  ereignisse: string[];
  /** Zählregel in einem Satz, so dass ein Mensch sie nachrechnen kann */
  regel: string;
  /** Worauf der Block steht */
  basis: { sitzungen: number; ereignisse: number | null };
  /** Jüngster Import der Tage des Zeitraums (ISO), null bei Live-Abfrage oder ohne Import */
  stand: string | null;
  /** Direkt nach PostHog: Heatmap, Aufnahmen, passende Ansicht */
  links: { label: string; url: string }[];
  /** HogQL im Wortlaut (ein Beispieltag), zum Nachrechnen im SQL-Editor von PostHog; null, wenn aus Zovany gerechnet */
  hogql: string | null;
}

// ───────────────────────────────────────────────────────────── Seite

/** Seitenart nach festen Regeln aus Pfad und view (src/lib/seiten-identitaet.ts) */
export const SEITEN_ARTEN = ["produktseite", "landingpage", "presale", "advertorial", "listicle", "startseite", "kollektion", "blog", "warenkorb", "sonstige"] as const;
export type SeitenArt = (typeof SEITEN_ARTEN)[number];
export const SEITEN_ART_LABEL: Record<SeitenArt, string> = {
  produktseite: "Produktseite",
  landingpage: "Landingpage",
  presale: "Pre-Sale-Seite",
  advertorial: "Advertorial",
  listicle: "Listicle",
  startseite: "Startseite",
  kollektion: "Kollektion",
  blog: "Blog",
  warenkorb: "Warenkorb",
  sonstige: "Sonstige",
};

/**
 * Wer eine Seite ist. Steht überall, wo bisher nur ein Name oder Schlüssel stand, damit immer eindeutig ist, welche
 * Seite gemeint ist. Ergänzt 29.09.2026.
 */
export interface SeitenIdentitaet {
  /** Zielseiten-Schlüssel (funnelSchluessel): Host ohne www, Pfad, nur der Parameter view */
  key: string;
  /** Sprechender Name aus dem letzten Pfadteil und der Ansicht, z. B. „Alpenquell Classic · Ansicht Vorsorge“ */
  name: string;
  art: SeitenArt;
  artLabel: string;
  host: string;
  /** Pfad mit Sprachpräfix, dekodiert, z. B. „/en/products/alpenquell-classic“ */
  pfad: string;
  /** Wert von ?view=, null ohne */
  view: string | null;
  /** Öffenbare Adresse ohne Tracking, null wenn der Schlüssel keine gültige Adresse ergibt */
  url: string | null;
  /** Handy-Screenshot der Seite (BoardBild), null wenn keiner gespeichert ist */
  bild: string | null;
  /** Sprache aus dem Präfix des Pfads („en“, „de-at“), null ohne Präfix */
  sprache?: string | null;
}

// ───────────────────────────────────────────────────────────── Filter

/**
 * Ergebnis der Sitzung. `gekauft` = Sitzung mit zugeordnetem Kauf (Zuordnung wie im Seiten-Funnel: `order_completed`
 * über `$session_id`, sonst die letzte Sitzung derselben distinct_id vor dem Kauf). `abbrecher` = Kaufknopf geklickt
 * oder Warenkorb oder Checkout gestartet, aber kein Kauf. `nicht_gekauft` = alle Sitzungen ohne zugeordneten Kauf
 * (enthält die Abbrecher und jeden, der ohne Cookie-Zustimmung gekauft hat).
 */
export const ERGEBNISSE = ["alle", "gekauft", "abbrecher", "nicht_gekauft"] as const;
export type Ergebnis = (typeof ERGEBNISSE)[number];
export const ERGEBNIS_LABEL: Record<Ergebnis, string> = {
  alle: "Alle",
  gekauft: "Gekauft",
  abbrecher: "Kaufknopf geklickt ohne Kauf",
  nicht_gekauft: "Nicht gekauft",
};
/** Gruppen, deren Tagesfakten zusätzlich gespeichert werden; `nicht_gekauft` wird als Gesamt minus `gekauft` gerechnet */
export const FAKT_GRUPPEN = ["gekauft", "abbrecher"] as const;
export type FaktGruppe = (typeof FAKT_GRUPPEN)[number];
/** Trenner zwischen Art und Gruppe in `SeitenFaktTag.art`, z. B. `position#gekauft` */
export const GRUPPEN_TRENNER = "#";
/** Art der Funnel-Tageszeilen einer Gruppe in `SeitenFaktTag` (alle Felder von `SeitenFunnelTag`), z. B. `funnel#gekauft` */
export const ART_FUNNEL_GRUPPE = "funnel";
/** Unter so vielen Sitzungen einer Gruppe stehen keine Prozentwerte, sondern jede Sitzung einzeln */
export const BEISPIELE_UNTER = 5;
/** Höchstens so viele einzelne Sitzungen (ID und Tiefe) trägt eine Zeile der Art `position` */
export const MAX_EINZELNE_JE_ZEILE = 5;

/** Ausschnitt der Ansicht. Leer = alles. */
export interface AnalyseFilter {
  /** Zielseiten-Schlüssel (funnelSchluessel der Einstiegsseite), z. B. "alpenquell-shop.example/products/alpenquell-classic?view=vorsorge" */
  seite: string | null;
  /** utm_content, wie er ankam (Kennung der Anzeige) */
  kennung: string | null;
  /** "anzeigen" = nur Sitzungen mit utm_content · "ohne" = nur ohne · "alle" */
  traffic: "alle" | "anzeigen" | "ohne";
  /** Ergebnis der Sitzung, fehlt = "alle". Ergänzt 29.09.2026 (Version 5) */
  ergebnis?: Ergebnis;
}

export interface FilterAuswahl {
  seiten: { key: string; name: string; url: string | null; sitzungen: number; /** Ergänzt 29.09.2026 */ seiteInfo: SeitenIdentitaet }[];
  anzeigen: { kennung: string; name: string; kampagne: string | null; status: "live" | "pausiert" | "archiviert" | null; sitzungen: number }[];
}

// ───────────────────────────────────────────────────────────── Lage

export interface TagesPunkt {
  tag: string;
  sitzungen: number;
  schritte: SchrittZahlen;
  /** false = Tag nicht importiert (dann sitzungen 0 und schritte null) */
  importiert: boolean;
  /** Änderungen der Seite an diesem Tag (nur im Steckbrief einer Seite), sonst nicht gesetzt. Ergänzt 29.09.2026 (Version 4) */
  aenderungen?: string[];
}

/**
 * Ankunft: kommen die bezahlten Klicks als Sitzung an? Meta-Link-Klicks der zugeordneten Anzeigen gegen die Sitzungen
 * mit deren Kennung, gleiche Tage. Unter 1 heißt: Klicks gehen verloren (Ladeabbruch, Banner ohne Antwort, falsche
 * UTM). Über 1 ist möglich (eine Person, mehrere Sitzungen). null ohne Meta-Tageszahlen.
 */
export interface Ankunft {
  linkKlicks: number | null;
  sitzungen: number;
  quote: number | null;
  /** je Anzeige, größte Lücke zuerst */
  jeAnzeige: { kennung: string; name: string; linkKlicks: number; sitzungen: number; quote: number | null }[];
  quelle: Quelle;
}

export interface Lage {
  kennzahlen: SeitenKennzahlen;
  /** Mittel Sitzungen je importiertem Tag und ob die Schwelle (500 am Tag) erreicht ist */
  jeTag: number | null;
  genug: boolean;
  /** Vergleich mit dem gleich langen Zeitraum davor, null ohne importierte Tage dort */
  vorher: SeitenKennzahlen | null;
  verlauf: TagesPunkt[];
  ankunft: Ankunft;
  quelle: Quelle;
}

// ───────────────────────────────────────────────────────────── Befunde

export type BefundBereich = "funnel" | "segment" | "klick" | "lesetiefe" | "tempo" | "checkout" | "ankunft" | "messung" | "position" | "bilder" | "aenderung";
/** Wer etwas tun kann: Text, Seite (Aufbau, Angebot), Anzeige (Hook, Versprechen), Technik, Tracking */
export type BefundHebel = "copy" | "seite" | "anzeige" | "technik" | "tracking";

/**
 * Eine auffällige Stelle mit Beleg. Regelbasiert, keine KI. Entscheidet über hinsehen und reparieren, nie über
 * abschalten. `belastbar: false` heißt: unter BELASTBAR_AB_SITZUNGEN oder ohne Signifikanz, nur Richtung.
 */
export interface Befund {
  id: string;
  bereich: BefundBereich;
  hebel: BefundHebel;
  /** Ein Satz, was auffällt */
  titel: string;
  /** Ein bis zwei Sätze mit den Zahlen */
  text: string;
  /** Was als Nächstes zu prüfen ist (ansehen, vergleichen), nie „abschalten“ */
  pruefen: string;
  /**
   * Die Seite, um die es geht, null = betrifft den ganzen Shop (Ankunft, Einwilligung, Import, Checkout, Segment über
   * alle Seiten). Ergänzt 29.09.2026
   */
  seite: SeitenIdentitaet | null;
  /**
   * Hypothese im Format „Wenn wir X ändern, dann Y, weil Z (Beleg)“, regelbasiert aus den Messwerten, mit der Stelle
   * der Seite. Nennt eine erwartete Richtung, nie eine Zahl als Versprechen. Ergänzt 29.09.2026
   */
  hypothese: string;
  /** Sitzungen, die an dieser Stelle gegenüber dem Vergleich verloren gehen (Sortierung), null wenn nicht bezifferbar */
  verloren: number | null;
  belastbar: boolean;
  beleg: { wert: number; vergleich: number | null; einheit: "anteil" | "ms" | "sekunden" | "prozent" | "anzahl" | "wert"; sitzungen: number; sitzungenVergleich: number | null; p: number | null };
  links: { label: string; url: string }[];
}

// ───────────────────────────────────────────────────────────── Segmente

export type SegmentArt = "geraet" | "browser" | "os" | "land" | "stunde" | "besucher" | "kanal" | "breite";
export const SEGMENT_LABEL: Record<SegmentArt, string> = {
  geraet: "Gerät",
  browser: "Browser",
  os: "Betriebssystem",
  land: "Land",
  stunde: "Uhrzeit",
  besucher: "Neu oder wieder",
  kanal: "Kanal",
  breite: "Bildschirmbreite",
};

export interface SegmentZeile extends SeitenKennzahlen {
  key: string;
  name: string;
  /** Anteil an den Sitzungen des Ausschnitts, 0 bis 1 */
  anteil: number;
  belastbar: boolean;
  /** Kaufknopf-Quote gegen den Rest des Ausschnitts (Zwei-Anteile-Test), null unter der Mindestmenge */
  gegenRest: { schritt: Exclude<FunnelSchrittId, "besuch">; quote: number; rest: number; p: number } | null;
  aufnahmen: string | null;
}

export interface SegmentBlock {
  art: SegmentArt;
  zeilen: SegmentZeile[];
  quelle: Quelle;
}

// ───────────────────────────────────────────────────────────── Klicks

export type ElementRolle = "kaufknopf" | "link" | "knopf" | "faq" | "galerie" | "variante" | "menue" | "formular" | "bild" | "sonst";

export interface KlickElement {
  key: string;
  /** Sichtbarer Text des Elements (gekürzt auf 120 Zeichen), sonst aria-label, sonst null */
  text: string | null;
  tag: string;
  rolle: ElementRolle;
  /** Ziel bei Links ohne Tracking-Parameter */
  href: string | null;
  /** Nächster benannter Abschnitt darüber (section-Klasse oder id), so wie im Theme */
  abschnitt: string | null;
  /** Seite, auf der geklickt wurde (funnelSchluessel) */
  seite: string;
  /** Ergänzt 29.09.2026 */
  seiteInfo: SeitenIdentitaet;
  /** Sitzungen mit mindestens einem Klick auf das Element */
  sitzungen: number;
  klicks: number;
  /** Anteil an den Sitzungen, die die Seite gesehen haben, 0 bis 1 */
  anteil: number | null;
  /** Von den Sitzungen mit Klick: wie viele danach den Kaufknopf klickten bzw. kauften (null = nicht gemessen) */
  danachKaufknopf: number | null;
  danachKauf: number | null;
  rageKlicks: number;
  /** Ergänzt: Sitzungen mit mindestens einem Rage-Klick auf das Element */
  rageSitzungen?: number;
  /** Ergänzt: unterscheidendes Attribut, wenn der Text fehlt (for, name, aria-controls oder id des Elements) */
  merkmal?: string | null;
}

export interface KlickBlock {
  /** Sitzungen mit mindestens einem Klick überhaupt, Anteil am Ausschnitt */
  mitKlick: { sitzungen: number; anteil: number | null };
  elemente: KlickElement[];
  /** nur Elemente mit Rage-Klicks, meiste zuerst */
  rage: KlickElement[];
  /** Kaufknopf-Klicks nach Art: oben in der Kaufbox, Sticky-Leiste, direkter Link (Eigenschaften `sticky`, `weg`) */
  kaufknopfWege: { key: string; name: string; sitzungen: number; anteil: number | null }[];
  /** Mehr Elemente als gezeigt (Obergrenze je Tag und Seite beim Import) */
  gekuerzt: boolean;
  quelle: Quelle;
}

// ───────────────────────────────────────────────────────────── Lesetiefe

export interface LesetiefeSeite {
  seite: string;
  name: string;
  /** Ergänzt 29.09.2026 */
  seiteInfo: SeitenIdentitaet;
  /** Sitzungen mit gemessener Scrolltiefe ($pageleave vorhanden) */
  sitzungen: number;
  median: number | null;
  /** Anteil der Sitzungen, die mindestens so tief gescrollt haben: Schwellen 10, 25, 50, 75, 90, 100 Prozent */
  erreicht: { tiefe: number; anteil: number }[];
  /** Verteilung in Zehnerschritten 0 bis 100, Sitzungen je Eimer (elf Werte) */
  verteilung: number[];
  heatmap: string | null;
}

export interface ZeitBis {
  schritt: "kaufblock" | "kaufbereich" | "kaufknopf" | "warenkorb" | "checkout";
  sitzungen: number;
  /** Sekunden vom ersten Seitenaufruf bis zum ersten Ereignis des Schritts */
  median: number | null;
  p25: number | null;
  p75: number | null;
}

export interface LesetiefeBlock {
  seiten: LesetiefeSeite[];
  zeitBis: ZeitBis[];
  quelle: Quelle;
}

// ───────────────────────────────────────────────────────────── Seitenverlauf

/** Schritte, die an ihrer Höhe auf der Seite stehen */
export const SEITENVERLAUF_SCHRITTE = ["kaufblock", "kaufbereich", "kaufknopf"] as const;
export type SeitenverlaufSchritt = (typeof SEITENVERLAUF_SCHRITTE)[number];

/** Höchstens so viele Zielseiten trägt der Seitenverlauf (meiste Sitzungen zuerst) */
export const MAX_SEITENVERLAUF_SEITEN = 5;
/** Schrittweite der Erreichenskurve in Prozent der Seitenhöhe */
export const SEITENVERLAUF_SCHRITTWEITE = 5;
/** So viele Bildschirme tief reicht die feine Kurve des Seitenanfangs höchstens */
export const SEITENVERLAUF_MAX_BILDSCHIRME = 12;

/**
 * Wo Kaufblock und Kaufknopf stehen, gemeldet vom Theme am `$pageview` der Einstiegsseite (CSS-Pixel ab Seitenanfang,
 * gemessen beim Seitenaufruf). Jeder Wert ist der Median über die Sitzungen, die ihn gemeldet haben.
 */
export interface SeitenverlaufPosition {
  /** Sitzungen, deren Einstiegs-Seitenaufruf `kauf_knopf_oben` trägt */
  sitzungen: number;
  blockOben: number | null;
  blockUnten: number | null;
  /** Oberkante des Kaufknopfs; eine Position gibt es nur mit diesem Wert */
  knopfOben: number;
  /** Anteil der Sitzungen mit `kauf_block_im_ersten_bildschirm` = true, 0 bis 1 */
  blockImErstenBildschirm: number | null;
  /** Anteil der Sitzungen mit `kauf_knopf_im_ersten_bildschirm` = true, 0 bis 1 */
  knopfImErstenBildschirm: number | null;
}

export interface SeitenverlaufGeraet {
  /** `$device_type` des ersten Seitenaufrufs: Mobile, Desktop, Tablet */
  geraet: string;
  sitzungen: number;
  /** Sitzungen mit gemessener Tiefe (`$pageleave` der Einstiegsseite), Basis der Erreichenskurve */
  mitTiefe: number;
  /** Median der Seitenhöhe in CSS-Pixeln, null ohne Messung */
  seitenHoehe: number | null;
  /** Median der Fensterhöhe (erster Bildschirm, der Falz) in CSS-Pixeln */
  fensterHoehe: number | null;
  /** Median der Fensterbreite in CSS-Pixeln */
  fensterBreite: number | null;
  /** "theme" = `seiten_hoehe` und `fenster_hoehe` vom Theme · "posthog" = aus `$prev_pageview_max_content` und `$viewport_height` gerechnet */
  hoeheQuelle: "theme" | "posthog" | null;
  /** null, solange das Theme die Positionen nicht meldet */
  position: SeitenverlaufPosition | null;
  /**
   * Erreichenskurve: Anteil der Sitzungen mit gemessener Tiefe, deren unterer Fensterrand mindestens so tief kam.
   * `tiefe` in Prozent der Seitenhöhe, 0 bis 100 in Schritten von 5 (21 Werte). Leer ohne gemessene Tiefe.
   */
  erreicht: { tiefe: number; anteil: number }[];
  /**
   * Dieselbe Kurve feiner für den Seitenanfang: Anteil, der mindestens so viele Bildschirme tief kam (Tiefe geteilt
   * durch die Fensterhöhe), von 1 in Schritten von 0,5 bis zum Seitenende, höchstens 12. Bei 1 immer 1: den ersten
   * Bildschirm sieht jede Sitzung. Leer ohne Tiefe, Seitenhöhe oder Fensterhöhe.
   */
  erreichtJeBildschirm: { bildschirme: number; anteil: number }[];
  /** Tiefe des Kaufknopfs in Prozent der Seitenhöhe und der Anteil der Sitzungen, die so tief kamen; null ohne Position oder Tiefe */
  bisKaufknopf: { tiefe: number; anteil: number } | null;
  /** dasselbe für die Oberkante des Kaufblocks */
  bisKaufblock: { tiefe: number; anteil: number } | null;
  /**
   * Median der erreichten Tiefe (unterer Fensterrand) in CSS-Pixeln über die Sitzungen mit gemessener Tiefe; geteilt
   * durch `fensterHoehe` ergibt sich die Lesetiefe in Bildschirmen. null ohne Messung. Ergänzt 29.09.2026
   */
  tiefeMedian?: number | null;
  /** gemessene Schritte dieser Sitzungen: Anzahl und Quote je Sitzung der Tage mit Messung, null = nicht gemessen */
  schritte: Record<SeitenverlaufSchritt, { sitzungen: number | null; quote: number | null }>;
  /** „Seite lesen“: Reichweiten-Marken, Kurve in Pixeln und die Abschnitte der gespeicherten Seitenkarte. Ergänzt 29.09.2026 (Version 4) */
  seiteLesen?: SeiteLesen | null;
}

export interface SeitenverlaufSeite {
  /** Zielseiten-Schlüssel */
  seite: string;
  name: string;
  /** Ergänzt 29.09.2026 */
  seiteInfo: SeitenIdentitaet;
  url: string | null;
  sitzungen: number;
  /** Seite hat einen Kaufknopf (Regel wie bei den Quoten) */
  hatKaufknopf: boolean;
  /** Handy-Screenshot aus dem Kampagnen-Board (390 px breit), null wenn keiner gespeichert ist */
  screenshot: { url: string; stand: string } | null;
  /** Geräte mit Sitzungen, meiste zuerst */
  geraete: SeitenverlaufGeraet[];
  /** Gespeicherte Seitenkarte aus dem letzten Screenshot-Lauf (Handy), null wenn keine gespeichert ist. Ergänzt 29.09.2026 (Version 4) */
  seitenkarte?: Seitenkarte | null;
  /** Versionen der Seite, jüngste zuerst, höchstens MAX_SEITENVERSIONEN. Leer, solange die Seite nie gelesen wurde. Ergänzt 29.09.2026 (Version 4) */
  versionen?: SeitenVersion[];
  /** true, wenn Screenshot oder Seitenkarte fehlen, älter als AUFNAHME_FRISCH_TAGE sind oder vor der letzten Änderung der Seite liegen */
  aufnahmeFaellig?: boolean;
}

export interface SeitenverlaufBlock {
  /** mit Filter Zielseite genau diese, sonst die Zielseiten mit den meisten Sitzungen (höchstens 5) */
  seiten: SeitenverlaufSeite[];
  quelle: Quelle;
}

// ───────────────────────────────────────────────────────────── Seite lesen

/** Art eines Abschnitts der Seite, nach festen Regeln aus Klassen, IDs und Inhalt (src/lib/seite-lesen.ts) */
export const ABSCHNITT_ARTEN = ["kopf", "galerie", "kaufblock", "bewertungen", "faq", "vergleich", "garantie", "video", "formular", "produkte", "bild", "text", "fuss", "sonstige"] as const;
export type AbschnittArt = (typeof ABSCHNITT_ARTEN)[number];
export const ABSCHNITT_ART_LABEL: Record<AbschnittArt, string> = {
  kopf: "Kopf",
  galerie: "Galerie",
  kaufblock: "Kaufblock",
  bewertungen: "Bewertungen",
  faq: "FAQ",
  vergleich: "Vergleich",
  garantie: "Garantie",
  video: "Video",
  formular: "Formular",
  produkte: "Produkte",
  bild: "Bild",
  text: "Text",
  fuss: "Fuß",
  sonstige: "Sonstige",
};

/** Längen der gespeicherten Texte: Seiteninhalt des Kunden wird gekürzt gespeichert, nie ganze Seiten */
export const ABSCHNITT_UEBERSCHRIFT_MAX = 120;
export const ABSCHNITT_SATZ_MAX = 160;
export const ABSCHNITT_KNOPF_MAX = 60;
export const ABSCHNITT_KNOEPFE_MAX = 6;
/** Höchstens so viele Abschnitte trägt eine Seitenkarte */
export const MAX_ABSCHNITTE = 60;
/** Reichweiten-Marken: Anteil der Sitzungen, die mindestens so tief kommen */
export const REICHWEITEN = [0.9, 0.75, 0.5, 0.25, 0.1] as const;
/** Unter so vielen Sitzungen mit Tiefe stehen statt der Marken die einzelnen Sitzungen */
export const MARKEN_AB_SITZUNGEN = 5;
/** Weichen die Seitenhöhen von Ansicht und Besuchern um weniger ab (Anteil), gilt Pixel gleich Pixel, sonst Prozent der Seitenhöhe */
export const MASSSTAB_TOLERANZ = 0.15;
/** Liegen zwei Marken enger beieinander (Pixel der Ansicht), werden ihre Beschriftungen zusammengefasst */
export const MARKEN_MIN_ABSTAND = 28;
/** Screenshot und Seitenkarte gelten so viele Tage als frisch */
export const AUFNAHME_FRISCH_TAGE = 7;
/** Höchstens so viele Versionen einer Seite trägt die Ansicht */
export const MAX_SEITENVERSIONEN = 12;
/** Breite und Höhe des Fensters der Live-Ansicht und der Aufnahme in CSS-Pixeln */
export const ANSICHT_FENSTER = { handy: { breite: 390, hoehe: 844 }, desktop: { breite: 1280, hoehe: 800 } } as const;

/** Ein Abschnitt der Seite, gemessen im Browser (Live-Ansicht) oder im Screenshot-Lauf */
export interface SeitenkarteAbschnitt {
  /** 1 bis n in Dokumentreihenfolge */
  nr: number;
  /** id des Elements (z. B. „shopify-section-template--1__main“), gekürzt, null ohne */
  id: string | null;
  art: AbschnittArt;
  /** Ober- und Unterkante in CSS-Pixeln ab Seitenanfang */
  oben: number;
  unten: number;
  /** erstes h1 bis h3 im Wortlaut, höchstens 120 Zeichen */
  ueberschrift: string | null;
  /** erster Satz des Textes, höchstens 160 Zeichen */
  ersterSatz: string | null;
  /** Zahl der Bilder und Videos im Abschnitt */
  bilder: number;
  /** Dateinamen der Bilder ohne Pfad und Query (höchstens 12), für den Vergleich der Versionen */
  bildDateien?: string[];
  /** Beschriftung der Knöpfe und der Links mit Knopf-Aussehen, höchstens 6, je 60 Zeichen */
  knoepfe: string[];
  /** Zahl der Links im Abschnitt */
  links: number;
}

/** Was steht wo: die Abschnitte einer Seite mit ihrer Lage. Gespeichert als `BoardBild` (mime application/json, Name `seitenkarte:<Schlüssel>`) */
export interface Seitenkarte {
  version: 1;
  schluessel: string;
  /** Zeitpunkt der Messung, ISO */
  stand: string;
  /** "aufnahme" = im Screenshot-Lauf gemessen (mit Skripten), "live" = im Browser aus der Live-Ansicht (ohne Skripte) */
  quelle: "aufnahme" | "live";
  geraet: HeatmapGeraet;
  /** Höhe der ganzen Seite und Maße des Fensters der Messung in CSS-Pixeln */
  seitenHoehe: number;
  fensterHoehe: number;
  fensterBreite: number;
  /** Ober- und Unterkante des Kaufblocks und Oberkante des Kaufknopfs in dieser Messung, null ohne */
  kaufblock: { oben: number; unten: number } | null;
  kaufknopfOben: number | null;
  abschnitte: SeitenkarteAbschnitt[];
}

export interface ReichweitenMarke {
  /** 0,9 heißt: 90 Prozent der Sitzungen kommen mindestens so tief */
  anteil: number;
  /** Tiefe des unteren Fensterrands in CSS-Pixeln, wie die Besucher sie melden */
  tiefe: number;
  /** dieselbe Tiefe in Bildschirmen */
  bildschirme: number | null;
  /** Nummer und Name des Abschnitts der gespeicherten Seitenkarte, in dem die Marke liegt; null ohne Seitenkarte */
  abschnitt: { nr: number; name: string; art: AbschnittArt } | null;
}

/** Maßstab Besucher gegen Ansicht: wie eine Tiefe der Besucher auf die gezeigte Seite abgebildet wird */
export interface Massstab {
  /** "pixel" = Pixel gleich Pixel (Seitenhöhen weichen um weniger als 15 Prozent ab), "anteil" = in Prozent der Seitenhöhe, Lage geschätzt */
  art: "pixel" | "anteil";
  /** Höhe der gezeigten Seite (Live-Dokument oder Aufnahme) und Median der Seitenhöhe der Besucher, CSS-Pixel */
  ansichtHoehe: number;
  besucherHoehe: number;
  /** Abweichung als Anteil der Seitenhöhe der Besucher, 0,05 heißt 5 Prozent */
  abweichung: number;
  /** Faktor: Pixel der Ansicht je Pixel der Besucher (1 bei "pixel") */
  faktor: number;
}

export interface SeiteLesenAbschnitt extends SeitenkarteAbschnitt {
  /** Name zum Nennen: Überschrift, sonst erster Satz, sonst die Art */
  name: string;
  /** Tiefe von Ober- und Unterkante in Bildschirmen der Besucher */
  vonBildschirme: number | null;
  bisBildschirme: number | null;
  /** Anteil der Sitzungen mit Tiefe, deren unterer Fensterrand mindestens die Oberkante erreichte, null ohne Tiefe */
  erreicht: number | null;
  /** false = weniger als die Hälfte erreicht den Anfang: „sieht die Mehrheit nicht“ */
  mehrheit: boolean | null;
  /** Bilder im Seiteninhalt, die in diesem Abschnitt liegen: Nummer und Anteil der Sitzungen, die sie sahen */
  bilderGesehen: { bild: number; anteil: number | null }[];
  /** Klicks im Abschnitt (Heatmap, live): nur gesetzt, wenn die Klick-Ebene geladen ist, sonst null */
  klicks: number | null;
}

export interface EinzelneSitzung {
  /** `$session_id` */
  id: string;
  /** erreichte Tiefe des unteren Fensterrands in CSS-Pixeln der Besucher */
  tiefe: number;
  /** {host}/project/{projekt}/replay/{id}; null ohne Verbindung */
  aufnahme: string | null;
}

/** „Seite lesen“ je Gerät: Marken, Kurve und die Abschnitte der gespeicherten Seitenkarte mit ihrer Reichweite */
export interface SeiteLesen {
  /** Sitzungen mit gemessener Tiefe (Basis) und ob es mindestens BELASTBAR_AB_SITZUNGEN sind */
  mitTiefe: number;
  belastbar: boolean;
  /** Marken bei 90, 75, 50, 25 und 10 Prozent; leer unter MARKEN_AB_SITZUNGEN Sitzungen mit Tiefe */
  marken: ReichweitenMarke[];
  /** unter MARKEN_AB_SITZUNGEN: die erreichte Tiefe jeder Sitzung in CSS-Pixeln, aufsteigend; sonst leer */
  einzeln: number[];
  /**
   * Unter MARKEN_AB_SITZUNGEN und nur, wenn jede Sitzung mit Tiefe bekannt ist: die Sitzungen selbst mit ihrer Tiefe
   * (CSS-Pixel der Besucher) und dem Link zu ihrer Aufnahme in PostHog. Eine Aufnahme gibt es nur mit Zustimmung.
   * Ergänzt 29.09.2026 (Version 5)
   */
  einzelnSitzungen?: EinzelneSitzung[];
  /**
   * Reichweite als Treppe: Anteil der Sitzungen, die mindestens `tiefe` (CSS-Pixel der Besucher) erreichten,
   * aufsteigend nach Tiefe, höchstens 200 Stufen. Damit rechnet die Live-Ansicht die Reichweite jedes Abschnitts.
   */
  kurve: { tiefe: number; anteil: number }[];
  /** Maßstab gegen die gespeicherte Seitenkarte, null ohne Seitenkarte oder ohne Seitenhöhe der Besucher */
  massstab: Massstab | null;
  /** Abschnitte der gespeicherten Seitenkarte mit Reichweite; leer ohne Seitenkarte */
  abschnitte: SeiteLesenAbschnitt[];
  /** „Die Hälfte der Besucher liest bis ‚…‘ (3,8 Bildschirme). … sieht die Mehrheit nicht.“, null ohne Marken */
  satz: string | null;
}

/** Struktur einer Seite für den Vergleich zweier Versionen: aus dem HTML gelesen, ohne Lage */
export interface VersionsAbschnitt {
  /** stabiler Name: id des Abschnitts ohne Vorlagen-Nummer, sonst Art und laufende Nummer */
  schluessel: string;
  art: AbschnittArt;
  ueberschrift: string | null;
  /** alle Überschriften (h1 bis h3) des Abschnitts in ihrer Reihenfolge, je höchstens 120 Zeichen, höchstens 30 */
  ueberschriften: string[];
  /** Formular `/cart/add` oder Kauf-Link im Abschnitt */
  kauf: boolean;
  /** Hash über den Text des Abschnitts (ohne wechselnde Werte) */
  text: string;
  bilder: string[];
  preise: string[];
}

export interface SeitenVersion {
  /** Zeitpunkt, an dem diese Fassung zum ersten Mal gelesen wurde, ISO */
  zeit: string;
  /** Tag in der Zeitzone der Verbindung, JJJJ-MM-TT */
  tag: string;
  /** Hash über den bereinigten Hauptinhalt (Text und Reihenfolge der Abschnitte, Bild-Dateinamen, Preise) */
  fingerabdruck: string;
  etag: string | null;
  /** true = erste gelesene Fassung, dazu gibt es keinen Vergleich */
  erste: boolean;
  /** Was sich gegenüber der Fassung davor geändert hat, in kurzen Sätzen; leer bei der ersten Fassung */
  aenderungen: string[];
}

/**
 * GET /api/clients/[id]/seiten-analyse/live?seite=<Schlüssel>&geraet=handy|desktop
 * Liefert die Seite frisch vom Shop als bereinigtes HTML (text/html) ohne Skripte, zum Einbetten in ein
 * `<iframe sandbox="allow-same-origin">`. Mit `format=json` nur der Stand (`LiveStand`).
 */
export interface LiveStand {
  seite: string;
  geraet: HeatmapGeraet;
  /** Zeitpunkt des Abrufs, ISO */
  geladen: string;
  url: string;
  etag: string | null;
  fingerabdruck: string;
  /** Bytes des HTML vom Shop und was entfernt wurde */
  bytes: number;
  entfernt: { skripte: number; iframes: number; ereignisAttribute: number; formulare: number; tracking: number };
  /** true = die Fassung weicht von der zuletzt gespeicherten ab, eine neue Version wurde angelegt */
  neueVersion: boolean;
  version: SeitenVersion | null;
}

export const LiveAbfrageSchema = z.object({
  seite: z.string().trim().min(1).max(500),
  geraet: z.enum(["handy", "desktop"]).optional(),
  format: z.enum(["html", "json"]).optional(),
  /** Zähler der Oberfläche für einen neuen Abruf, ohne Bedeutung */
  r: z.string().max(12).optional(),
});
export type LiveAbfrage = z.infer<typeof LiveAbfrageSchema>;

/** Antwort von POST /api/clients/[id]/seiten-analyse/aufnahme: Screenshot und Seitenkarte einer Zielseite */
export interface AufnahmeAntwort {
  /** "fertig" = neu aufgenommen, "laeuft" = ein anderer Lauf nimmt die Seite gerade auf, "frisch" = nichts zu tun */
  zustand: "fertig" | "laeuft" | "frisch";
  screenshot: { url: string; stand: string } | null;
  abschnitte: number | null;
}

// ───────────────────────────────────────────────────────────── Ergebnis und Vergleich

/** Wie belastbar eine Gruppe ist: unter BEISPIELE_UNTER einzelne Beispiele, unter BELASTBAR_AB_SITZUNGEN nur Richtung */
export type GruppenStufe = "leer" | "beispiele" | "richtung" | "belastbar";
export type VergleichGruppeId = "gekauft" | "nicht_gekauft";
export const VERGLEICH_LABEL: Record<VergleichGruppeId, string> = { gekauft: "Käufer", nicht_gekauft: "Nichtkäufer" };

export interface VergleichBilder {
  /** Sitzungen mit Seitenaufruf, der die Bildanzahl meldet */
  sitzungen: number;
  /** Anzahl der Bilder n */
  gesamt: number | null;
  /** Median der gesehenen Bilder, null unter BEISPIELE_UNTER Sitzungen oder ohne Messung */
  median: number | null;
  /** unter BEISPIELE_UNTER Sitzungen: gesehene Bilder je Sitzung, aufsteigend; sonst leer */
  einzeln: number[];
  stufe: GruppenStufe;
}

export interface VergleichSeite {
  gruppe: VergleichGruppeId;
  /** Sitzungen der Gruppe auf diesem Gerät und davon mit gemessener Tiefe */
  sitzungen: number;
  mitTiefe: number;
  /** nach den Sitzungen mit gemessener Tiefe */
  stufe: GruppenStufe;
  /** so viele Sitzungen mit Tiefe fehlen bis BELASTBAR_AB_SITZUNGEN, 0 wenn erreicht */
  fehlen: number;
  /**
   * Tiefe, die mindestens die Hälfte der Gruppe erreicht (die 50-Prozent-Marke), in CSS-Pixeln und in Bildschirmen;
   * null unter BEISPIELE_UNTER oder ohne Messung
   */
  tiefeMedian: number | null;
  bildschirmeMedian: number | null;
  /** Marken, Kurve, einzelne Sitzungen und Abschnitte dieser Gruppe; null ohne gemessene Tiefe */
  seiteLesen: SeiteLesen | null;
  galerie: VergleichBilder | null;
  inhalt: VergleichBilder | null;
}

export interface VergleichAbschnitt {
  nr: number;
  name: string;
  art: AbschnittArt;
  /** Anteil der Gruppe, der den Anfang des Abschnitts erreicht; null unter BEISPIELE_UNTER Sitzungen oder ohne Messung */
  kaeufer: number | null;
  nichtkaeufer: number | null;
  /** kaeufer minus nichtkaeufer in Anteilspunkten (0,2 = 20 Punkte); null, wenn ein Wert fehlt */
  unterschied: number | null;
}

export interface VergleichGeraet {
  /** `$device_type` */
  geraet: string;
  fensterHoehe: number | null;
  seitenHoehe: number | null;
  kaeufer: VergleichSeite;
  nichtkaeufer: VergleichSeite;
  /** Abschnitte der gespeicherten Seitenkarte mit beiden Werten; leer ohne Seitenkarte (nur Handy) */
  abschnitte: VergleichAbschnitt[];
  /** „Käufer lesen im Median bis ‚…‘ (7,4 Bildschirme), Nichtkäufer bis ‚…‘ (3,8 Bildschirme).“ bzw. der Satz für wenige Sitzungen */
  satz: string;
  /** „Käufer sehen im Median 5 von 7 Bildern, Nichtkäufer 1 von 7.“, null ohne gemessene Bilder */
  bilderSatz: string | null;
  /** Vermerke zur Belastbarkeit, z. B. „Nur Richtung: 12 Käufer-Sitzungen mit gemessener Tiefe, es fehlen 18 bis 30.“ */
  vermerke: string[];
  /** true nur, wenn beide Gruppen mindestens BELASTBAR_AB_SITZUNGEN Sitzungen mit Tiefe haben */
  belastbar: boolean;
  /**
   * Hypothese aus dem Vergleich, nur bei `belastbar`. Darunter null: aus einem Vergleich mit einer Gruppe unter
   * BELASTBAR_AB_SITZUNGEN entsteht nie ein Befund und nie eine Hypothese.
   */
  hypothese: string | null;
}

/** Vergleich Käufer gegen Nichtkäufer an einer Seite, im Ausschnitt von Anzeige und Traffic (ohne den Filter Ergebnis) */
export interface ErgebnisVergleich {
  seite: SeitenIdentitaet;
  /** meiste Sitzungen zuerst */
  geraete: VergleichGeraet[];
}

export interface ErgebnisBlock {
  /** gewählter Filter */
  wahl: Ergebnis;
  /**
   * Sitzungen des Ausschnitts (Zielseite, Anzeige, Traffic) je Gruppe. `nichtGekauft` ist `alle` minus `gekauft`, die
   * Abbrecher sind darin enthalten.
   */
  sitzungen: { alle: number; gekauft: number; abbrecher: number; nichtGekauft: number };
  /** Sitzungen ohne Cookie-Zustimmung im Ausschnitt (ohne den Filter Ergebnis) */
  ohneZustimmung: { sitzungen: number; anteil: number | null };
  /** Importierte Tage des Zeitraums, deren Tagesfakten noch keine Gruppen tragen (vor Version 5 importiert) */
  tageOhneGruppen: string[];
  /** Der Satz, der am Filter steht, sobald das Ergebnis nicht „Alle“ ist */
  hinweis: string;
  /** Nur im Steckbrief einer Seite, sonst null */
  vergleich: ErgebnisVergleich | null;
  quelle: Quelle;
}

// ───────────────────────────────────────────────────────────── Seiten (Übersicht)

/** Höchstens so viele Anzeigen nennt eine Zeile der Übersicht, der Rest steht als Zahl in `anzeigenWeitere` */
export const MAX_ANZEIGEN_JE_SEITE = 3;

/** Eine Zielseite in der Übersicht: alles, was man vor dem Öffnen des Steckbriefs wissen will. Ergänzt 29.09.2026 */
export interface SeitenZeile extends SeitenKennzahlen {
  seite: string;
  seiteInfo: SeitenIdentitaet;
  /** Seite hat einen Kaufknopf (Regel wie bei den Quoten); ohne ihn sind die Quoten null */
  hatKaufknopf: boolean;
  /** unter BELASTBAR_AB_SITZUNGEN: nur Richtung */
  belastbar: boolean;
  /** Anteil der Sitzungen mit utm_content (Anzeigen-Traffic), 0 bis 1 */
  anteilAnzeigen: number | null;
  /** Anzeigen, die auf die Seite führen, meiste Sitzungen zuerst, höchstens MAX_ANZEIGEN_JE_SEITE */
  anzeigen: { kennung: string | null; name: string; sitzungen: number; status: "live" | "pausiert" | "archiviert" | null }[];
  /** weitere Anzeigen über die genannten hinaus */
  anzeigenWeitere: number;
  /**
   * Lesetiefe als Median in Bildschirmen (erreichte Tiefe geteilt durch die Fensterhöhe) für das Gerät mit den
   * meisten Sitzungen mit gemessener Tiefe; null ohne Messung
   */
  lesetiefe: { bildschirme: number; geraet: string; sitzungen: number } | null;
  /** Galerie: Median der gesehenen Bilder und Anzahl der Bilder, über alle Geräte; null = nicht gemessen */
  bilder: { median: number; gesamt: number; sitzungen: number } | null;
  /** Schwächstes Urteil der Web Vitals für das Gerät mit den meisten Messungen; null ohne Messung */
  tempo: { urteil: TempoUrteil; wert: TempoWert; geraet: string; messungen: number } | null;
  /** Zahl der Befunde dieser Seite */
  befunde: number;
  links: { heatmap: string | null; aufnahmen: string | null };
}

export interface SeitenBlock {
  /** alle Zielseiten des Zeitraums, meiste Sitzungen zuerst; die Filter Kennung und Traffic wirken, der Filter Zielseite nicht */
  zeilen: SeitenZeile[];
  quelle: Quelle;
}

// ───────────────────────────────────────────────────────────── Bilder

/** Höchstens so viele Bilder im Seiteninhalt meldet das Theme je Seite */
export const MAX_SEITENBILDER = 40;

export interface BildZeile {
  /** Nummer des Bilds, 1 bis n: Reihenfolge der Galerie bzw. Reihenfolge im Dokument */
  bild: number;
  /** Sitzungen, die das Bild gesehen haben (mindestens zur Hälfte und 0,5 s im Bild) */
  gesehen: number;
  /** Anteil an den Sitzungen mit Seitenaufruf, 0 bis 1 */
  anteil: number | null;
  /** Sitzungen, die nach dem ersten Blick auf das Bild den Kaufknopf klickten; null = Schritt nicht gemessen */
  danachKaufknopf: number | null;
  medium: "bild" | "video" | null;
  /** Dateiname ohne Pfad und Query, wenn das Theme ihn meldet */
  datei: string | null;
  /** Alt-Text, höchstens 80 Zeichen */
  alt: string | null;
  /** Oberkante in CSS-Pixeln ab Seitenanfang (Median), nur Bilder im Seiteninhalt */
  oben: number | null;
  /** dieselbe Höhe in Bildschirmen (geteilt durch die Fensterhöhe) */
  bildschirme: number | null;
  /** Adresse des Bilds, wenn sie sich aus dem Dateinamen ableiten lässt; die Oberfläche fällt bei Ladefehler auf die Nummer zurück */
  url: string | null;
}

export interface BilderAuswertung {
  /** `$device_type` (Mobile, Desktop, Tablet) oder "alle" */
  geraet: string;
  /** Sitzungen mit Seitenaufruf, der die Anzahl der Bilder meldet (Nenner, 0 gesehene Bilder zählen mit) */
  sitzungen: number;
  /** Anzahl der Bilder n: der häufigste gemeldete Wert */
  gesamt: number | null;
  /** „k von n Bildern gesehen“: je k von 0 bis n die Sitzungen und ihr Anteil */
  verteilung: { gesehen: number; sitzungen: number; anteil: number }[];
  /** Median der gesehenen Bilder je Sitzung */
  median: number | null;
  /** Anteil der Sitzungen, die alle Bilder gesehen haben, 0 bis 1 */
  alleGesehen: number | null;
  /** je Bildnummer: die Abfallkurve von Bild 1 bis n */
  bilder: BildZeile[];
  belastbar: boolean;
  /** „Die Hälfte der Besucher sieht 2 von 8 Bildern.“, null ohne Messung */
  satz: string | null;
}

export interface BilderSeite {
  /** Seite des Aufrufs (nicht der Einstieg), Zielseiten-Schlüssel */
  seite: string;
  seiteInfo: SeitenIdentitaet;
  /** Galerie der Produktseite: zuerst "alle", dann je Gerät (meiste Sitzungen zuerst); leer = nicht gemessen */
  galerie: BilderAuswertung[];
  /** große Bilder im Seiteninhalt außerhalb der Galerie, gleiche Ordnung; leer = nicht gemessen */
  inhalt: BilderAuswertung[];
}

export interface BilderBlock {
  seiten: BilderSeite[];
  /** false = im Zeitraum kam weder ein Bild-Ereignis noch ein Seitenaufruf mit Bildanzahl an (vor dem Theme-Stand) */
  gemessen: boolean;
  quelle: Quelle;
}

// ───────────────────────────────────────────────────────────── Heatmap (live)

export const HEATMAP_ARTEN = ["klick", "rage", "tot", "bewegung", "scroll"] as const;
export type HeatmapArt = (typeof HEATMAP_ARTEN)[number];
export const HEATMAP_ART_LABEL: Record<HeatmapArt, string> = { klick: "Klicks", rage: "Rage-Klicks", tot: "Tote Klicks", bewegung: "Bewegung", scroll: "Scrolltiefe" };
/** Typ in der PostHog-Tabelle `heatmaps` */
export const HEATMAP_TYP: Record<HeatmapArt, string> = { klick: "click", rage: "rageclick", tot: "deadclick", bewegung: "mousemove", scroll: "scrolldepth" };
export const HEATMAP_GERAETE = ["handy", "desktop"] as const;
export type HeatmapGeraet = (typeof HEATMAP_GERAETE)[number];
/** Handy bis einschließlich dieser Fensterbreite in CSS-Pixeln, Desktop darüber */
export const HEATMAP_HANDY_BIS = 767;
/** Unter so vielen Ereignissen zeigt die Heatmap einzelne Punkte und den Vermerk „nur Richtung“ */
export const HEATMAP_BELASTBAR_AB = 30;
/** Höchstens so viele Punkte liefert der Endpunkt (heißeste zuerst) */
export const HEATMAP_MAX_PUNKTE = 4000;

export interface HeatmapPunkt {
  /** waagerecht, Anteil der Fensterbreite, 0 bis 1 */
  x: number;
  /** senkrecht in CSS-Pixeln: ab Seitenanfang, bei fixierten Elementen ab dem oberen Fensterrand */
  y: number;
  /** Ereignisse an dieser Stelle */
  anzahl: number;
}

/**
 * GET /api/clients/[id]/seiten-analyse/heatmap?seite=&von=&bis=&geraet=handy|desktop&art=klick|rage|tot|bewegung|scroll
 * Live aus der PostHog-Tabelle `heatmaps` (nur lesend). `seite` ist der Zielseiten-Schlüssel; gezählt wird jede Adresse
 * dieser Seite, mit UTM und fbclid. Ohne Zeitraum die 7 Tage bis heute, höchstens 31 Tage.
 */
export interface HeatmapAnsicht {
  seite: SeitenIdentitaet;
  zeitraum: { von: string; bis: string; zeitzone: string };
  geraet: HeatmapGeraet;
  art: HeatmapArt;
  /** Ausschnitt über die Sitzungen (Anzeige, Traffic, Ergebnis); fehlt ohne Filter. Ergänzt 29.09.2026 (Version 5) */
  filter?: { kennung: string | null; traffic: AnalyseFilter["traffic"]; ergebnis: Ergebnis };
  /** Punkte in Seitenkoordinaten, heißeste zuerst; leer bei `art: "scroll"` */
  punkte: HeatmapPunkt[];
  /** Punkte auf fixierten Elementen (Sticky-Leiste, Kopf): y zählt ab dem oberen Fensterrand, nicht ab Seitenanfang */
  fixiert: HeatmapPunkt[];
  /** Summe der Ereignisse in `punkte` bzw. `fixiert` */
  anzahl: number;
  anzahlFixiert: number;
  /** größte Anzahl an einer Stelle (für die Deckkraft) */
  max: number;
  /** Sitzungen mit mindestens einem Ereignis dieser Art auf der Seite */
  sitzungen: number;
  /** mehr Stellen als geliefert */
  gekuerzt: boolean;
  /** ab HEATMAP_BELASTBAR_AB Ereignissen (bei Scrolltiefe: Sitzungen) */
  belastbar: boolean;
  /** Median der Fensterhöhe und Fensterbreite der gezählten Ereignisse in CSS-Pixeln, null ohne Ereignis */
  fensterHoehe: number | null;
  fensterBreite: number | null;
  /** Ereignisse je Bildschirm (Tiefe geteilt durch die Fensterhöhe): Bildschirm 1 ist der erste, ohne fixierte Elemente */
  jeBildschirm: { bildschirm: number; anzahl: number; anteil: number }[];
  /** nur bei `art: "scroll"`: Anteil der Sitzungen, deren unterer Fensterrand mindestens so tief kam (CSS-Pixel, Schritte von 100) */
  scroll: { tiefe: number; sitzungen: number; anteil: number }[];
  /** Heatmap derselben Seite in PostHog */
  posthog: string | null;
  quelle: Quelle;
}

export const HeatmapAbfrageSchema = z.object({
  seite: z.string().trim().min(1).max(500),
  von: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  bis: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  geraet: z.enum(HEATMAP_GERAETE).optional(),
  art: z.enum(HEATMAP_ARTEN).optional(),
  /** Ausschnitt über die Sitzungen: Anzeige, Traffic und Ergebnis. Ergänzt 29.09.2026 (Version 5) */
  kennung: z.string().trim().min(1).max(300).optional(),
  traffic: z.enum(["alle", "anzeigen", "ohne"]).optional(),
  ergebnis: z.enum(ERGEBNISSE).optional(),
  format: z.enum(["json", "md"]).optional(),
});
export type HeatmapAbfrage = z.infer<typeof HeatmapAbfrageSchema>;

// ───────────────────────────────────────────────────────────── Tempo

export interface TempoZeile {
  seite: string;
  name: string;
  /** Ergänzt 29.09.2026 */
  seiteInfo: SeitenIdentitaet;
  geraet: string;
  /** Seitenaufrufe mit Messwert */
  messungen: number;
  werte: Record<TempoWert, { p75: number | null; urteil: TempoUrteil | null; messungen: number }>;
  belastbar: boolean;
}

export interface TempoBlock {
  zeilen: TempoZeile[];
  /** false = das Projekt sendet keine $web_vitals */
  gemessen: boolean;
  quelle: Quelle;
}

// ───────────────────────────────────────────────────────────── Checkout

export const CHECKOUT_SCHRITTE = ["checkout_viewed", "checkout_contact_submitted", "checkout_address_submitted", "checkout_shipping_submitted", "checkout_payment_submitted", "order_completed"] as const;
export type CheckoutSchrittId = (typeof CHECKOUT_SCHRITTE)[number];
export const CHECKOUT_SCHRITT_LABEL: Record<CheckoutSchrittId, string> = {
  checkout_viewed: "Checkout geöffnet",
  checkout_contact_submitted: "Kontakt",
  checkout_address_submitted: "Adresse",
  checkout_shipping_submitted: "Versand",
  checkout_payment_submitted: "Zahlung abgeschickt",
  order_completed: "Kauf",
};

export interface CheckoutBlock {
  /** Checkouts (checkout_token), die den Schritt erreicht haben; null = Schritt im Zeitraum nie gemeldet */
  schritte: { id: CheckoutSchrittId; checkouts: number | null; anteil: number | null }[];
  /** Umsatz und Käufe aus `order_completed` (revenue, currency), nur zur Einordnung; harte Zahlen bleiben im Tagesreport */
  kaeufe: number | null;
  umsatz: { betrag: number; waehrung: string } | null;
  /** Anteil der Checkouts, die einer Sitzung zugeordnet werden konnten (über `_ph_sid` bzw. `_ph_id`) */
  zugeordnet: number | null;
  gemessen: boolean;
  quelle: Quelle;
}

// ───────────────────────────────────────────────────────────── Wege

export interface WegZeile {
  seite: string;
  name: string;
  /** Ergänzt 29.09.2026. null bei „(keine)“ und „(unbekannt)“: dort gibt es keine Seite */
  seiteInfo: SeitenIdentitaet | null;
  sitzungen: number;
  anteil: number | null;
}

export interface WegeBlock {
  /** zweite Seite der Sitzung nach dem Einstieg; "(keine)" = Sitzung endet auf der Einstiegsseite */
  folgeseiten: WegZeile[];
  /** letzte Seite der Sitzung */
  ausstieg: WegZeile[];
  quelle: Quelle;
}

// ───────────────────────────────────────────────────────────── Messung

export interface MessungBlock {
  verbindung: PosthogVerbindungAnsicht;
  /** importierte Tage im Zeitraum gegen Kalendertage */
  tageImportiert: number;
  tageGesamt: number;
  fehlendeTage: string[];
  /** Ergänzt: Tage mit Seiten-Funnel-Import, aber ohne Import der Tagesfakten (Segmente, Klicks, Tempo, Checkout fehlen dort) */
  fehlendeFaktenTage?: string[];
  ohneZustimmung: { sitzungen: number; anteil: number | null };
  /** je Schritt: an wie vielen importierten Tagen gemessen */
  gemessen: Record<Exclude<FunnelSchrittId, "besuch">, number>;
  /** Sitzungen mit utm_content, die zu keiner Meta-Anzeige passen */
  unzugeordnet: { sitzungen: number; kennungen: string[] };
  ausgeschlossen: number;
  /** Welche Blöcke Daten haben: Ereignis im Zeitraum mindestens einmal gesehen */
  ereignisse: { name: string; ereignisse: number; sitzungen: number }[];
  quelle: Quelle;
}

// ───────────────────────────────────────────────────────────── Ansicht

/**
 * GET /api/clients/[id]/seiten-analyse?von=&bis=&seite=&kennung=&traffic=&ergebnis=&format=json|md
 * Beide Tage eingeschlossen, Tage in der Zeitzone der Verbindung. Ohne Zeitraum: die 7 Tage bis heute (der laufende Tag zählt mit, sobald er importiert ist).
 * Anmeldung: Sitzung (Oberfläche) oder `Authorization: Bearer zv_…` (Agenten, Recht `creative-matrix`).
 * `format=md` liefert dieselbe Ansicht als Markdown (text/markdown) für Claude.
 * Fehler: `{ error: string }` mit 400, 401, 404, 429, 502, 500.
 */
export interface SeitenAnalyseAnsicht {
  /**
   * Version des Vertrags, steigt bei jeder Änderung der Felder. 2 seit 29.09.2026: Schritt kaufblock,
   * besucheMitKaufknopf, seitenverlauf. 3 seit 29.09.2026: seiten, bilder, SeitenIdentitaet (seiteInfo), Befund mit
   * seite und hypothese. 4 seit 29.09.2026: seiteLesen am Seitenverlauf je Gerät, seitenkarte, versionen und
   * aufnahmeFaellig an der Seite des Seitenverlaufs, zeitraum.seitAenderung, TagesPunkt.aenderungen. Alles additiv, kein
   * Feld fällt weg. 5 seit 29.09.2026: filter.ergebnis, Block ergebnis mit dem Vergleich Käufer gegen Nichtkäufer,
   * seiteLesen.einzelnSitzungen, Filter der Heatmap und der Sitzungsliste.
   */
  version: 5;
  kunde: { id: string; name: string };
  zeitraum: {
    von: string;
    bis: string;
    tage: number;
    zeitzone: string;
    /**
     * Nur mit `seit=aenderung` und Filter Zielseite: die Zahlen zählen ab dem Tag nach der letzten Änderung der Seite.
     * `aktiv` false heißt: es gibt keine Änderung im Zeitraum oder der erste Tag danach liegt noch nicht im Zeitraum.
     */
    seitAenderung?: { aktiv: boolean; tagDerAenderung: string | null; angefragtVon: string; grund: string | null };
  };
  filter: AnalyseFilter;
  auswahl: FilterAuswahl;
  /** Sitzungen je Ergebnis, Hinweis zur Zuordnung und der Vergleich Käufer gegen Nichtkäufer. Ergänzt 29.09.2026 (Version 5) */
  ergebnis: ErgebnisBlock;
  /** Übersicht aller Zielseiten. Ergänzt 29.09.2026 (Version 3) */
  seiten: SeitenBlock;
  lage: Lage;
  /** Ergänzt 29.09.2026 */
  seitenverlauf: SeitenverlaufBlock;
  /** Ergänzt 29.09.2026 (Version 3) */
  bilder: BilderBlock;
  befunde: Befund[];
  funnel: { zielseiten: FunnelZeile[]; baum: FunnelZeile[]; ohneAnzeige: FunnelZeile | null; unzugeordnet: FunnelZeile | null; signale: SeitenSignal[]; quelle: Quelle };
  segmente: SegmentBlock[];
  klicks: KlickBlock;
  lesetiefe: LesetiefeBlock;
  tempo: TempoBlock;
  checkout: CheckoutBlock;
  wege: WegeBlock;
  messung: MessungBlock;
  /** Wörterbuch für Agenten: jedes Feld mit Einheit und Bedeutung, damit die Ansicht ohne Doku lesbar ist */
  legende: { feld: string; bedeutung: string }[];
}

export const SeitenAnalyseAbfrageSchema = z.object({
  von: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  bis: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  seite: z.string().trim().min(1).max(500).optional(),
  kennung: z.string().trim().min(1).max(300).optional(),
  traffic: z.enum(["alle", "anzeigen", "ohne"]).optional(),
  ergebnis: z.enum(ERGEBNISSE).optional(),
  /** "aenderung" = mit `seite`: nur die Tage nach der letzten Änderung der Seite */
  seit: z.enum(["aenderung"]).optional(),
  format: z.enum(["json", "md"]).optional(),
});
export type SeitenAnalyseAbfrage = z.infer<typeof SeitenAnalyseAbfrageSchema>;

// ───────────────────────────────────────────────────────────── Sitzungen (live)

/**
 * GET /api/clients/[id]/seiten-analyse/sitzungen?von=&bis=&seite=&kennung=&traffic=&ergebnis=&geraet=&erreicht=&nicht=&limit=
 * Einzelne Sitzungen live aus PostHog, neueste zuerst, höchstens 200. `erreicht` und `nicht` sind Funnel-Schritte:
 * `erreicht=kaufbereich&nicht=kaufknopf` liefert die Sitzungen, die den Kaufknopf im Bild hatten und nicht klickten.
 * `kaufblock` = Kaufblock gesehen, `kaufbereich` = Kaufknopf im Bild, `kaufknopf` = Kaufknopf geklickt.
 * `ergebnis` und `traffic` grenzen wie in der Ansicht ein (ergänzt 29.09.2026, Version 5).
 */
export const SitzungenAbfrageSchema = z.object({
  von: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  bis: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  seite: z.string().trim().min(1).max(500).optional(),
  kennung: z.string().trim().min(1).max(300).optional(),
  traffic: z.enum(["alle", "anzeigen", "ohne"]).optional(),
  ergebnis: z.enum(ERGEBNISSE).optional(),
  geraet: z.string().trim().min(1).max(40).optional(),
  erreicht: z.enum(["kaufblock", "kaufbereich", "kaufknopf", "warenkorb", "checkout", "kauf"]).optional(),
  nicht: z.enum(["kaufblock", "kaufbereich", "kaufknopf", "warenkorb", "checkout", "kauf"]).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
});
export type SitzungenAbfrage = z.infer<typeof SitzungenAbfrageSchema>;

export interface SitzungZeile {
  id: string;
  /** Beginn, ISO */
  beginn: string;
  dauerSek: number | null;
  seitenaufrufe: number;
  einstieg: string | null;
  zielseite: string | null;
  /** Ergänzt 29.09.2026, null ohne Zielseite */
  seiteInfo: SeitenIdentitaet | null;
  kennung: string | null;
  kampagne: string | null;
  anzeige: string | null;
  geraet: string | null;
  browser: string | null;
  land: string | null;
  scroll: number | null;
  klicks: number;
  rageKlicks: number;
  /** letzter erreichter Schritt */
  bis: FunnelSchrittId;
  erreicht: Record<Exclude<FunnelSchrittId, "besuch">, boolean>;
  ohneZustimmung: boolean;
  /** Aufnahme vorhanden (session_replay_events) */
  aufnahme: boolean;
  /** {host}/project/{projekt}/replay/{id}, null ohne Aufnahme */
  aufnahmeLink: string | null;
}

export interface SitzungenAnsicht {
  zeitraum: { von: string; bis: string; zeitzone: string };
  sitzungen: SitzungZeile[];
  /** mehr Treffer als geliefert */
  gekuerzt: boolean;
  quelle: Quelle;
}

// ───────────────────────────────────────────────────────────── Import

/** Arten der Tagesfakten in `SeitenFaktTag.art` */
export const FAKT_ARTEN = ["geraet", "browser", "os", "land", "stunde", "besucher", "kanal", "breite", "element", "kaufknopf_weg", "zeit_bis", "tempo", "checkout", "folgeseite", "ausstieg", "ereignis", "position", "kaufknopf_seite", "bilder_galerie", "bilder_seite"] as const;
export type FaktArt = (typeof FAKT_ARTEN)[number];
/** Art einer Gruppen-Zeile: `<art>#gekauft`, `<art>#abbrecher`, dazu `funnel#gekauft` und `funnel#abbrecher` */
export type GruppenArt = `${FaktArt | typeof ART_FUNNEL_GRUPPE}${typeof GRUPPEN_TRENNER}${FaktGruppe}`;
/** Arten, die je Gruppe zusätzlich gespeichert werden. Checkout und Ereignisse bleiben ungefiltert. */
export const GRUPPEN_FAKT_ARTEN = ["geraet", "browser", "os", "land", "stunde", "besucher", "kanal", "breite", "element", "kaufknopf_weg", "zeit_bis", "tempo", "folgeseite", "ausstieg", "position", "bilder_galerie", "bilder_seite"] as const satisfies readonly FaktArt[];

/** Höchstens so viele Elemente je Tag und Seite, nach Sitzungen; der Rest fällt weg und `gekuerzt` wird gesetzt */
export const MAX_ELEMENTE_JE_TAG_UND_SEITE = 150;
