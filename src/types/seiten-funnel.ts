/**
 * SEITEN-FUNNEL · was Besucher auf den Seiten tun, je Anzeige (PostHog).
 *
 * Quelle: PostHog je Kunde (eigenes Projekt, Region EU oder US). Die Shops melden je Sitzung die Schritte
 *   besuch        Sitzung mit Einstiegsseite (Seitenaufruf)
 *   kaufblock     `buy_block_viewed`: der Kaufblock (Behälter um Preis, Varianten, Angebot, Knopf) ist sichtbar im Bild.
 *                 Ergänzt 29.09.2026
 *   kaufbereich   `buy_zone_viewed`: der KaufKNOPF (Kaufformular oder Kauf-Link) ist zur Hälfte im Bild, Sticky zählt
 *                 nicht. Die ID bleibt `kaufbereich`, damit gespeicherte Daten gültig bleiben; angezeigt wird
 *                 „Kaufknopf im Bild“
 *   kaufknopf     `buy_button_clicked`: Kaufknopf geklickt
 *   warenkorb     `added_to_cart`
 *   checkout      `checkout_started`
 *   kauf          `order_completed` (Shopify Custom Pixel mit distinct_id aus dem Warenkorb-Attribut `_ph_id`)
 * Zugeordnet wird über die UTM der Einstiegsseite der Sitzung: `utm_content` ist die Kennung bzw. der Anzeigenname
 * (`{{ad.name}}`), daraus bestimmt Zovany über MetaAd die Anzeige, das Ad Set und die Kampagne. `utm_campaign` ist nur
 * Rückfall, wenn die Anzeige nicht auffindbar ist.
 *
 * Zählweise: Sitzungen, die den Schritt erreicht haben (nicht Ereignisse). Ein Schritt zählt nur, wenn er in derselben
 * Sitzung nach dem Einstieg passiert. Wer im Banner abgelehnt hat, zählt ohne Cookie (PostHog cookieless): Besuch und
 * Klicks ja, keine Kauf-Zuordnung; ausgewiesen in `ohneZustimmung`.
 *
 * Gemessen (seit 29.09.2026 für jeden Schritt): ein Schritt gilt erst ab dem Tag NACH seinem ersten Ereignis im Projekt
 * als gemessen. Am Tag des ersten Ereignisses und davor ist er null, weil der angebrochene Tag sonst im Nenner stünde.
 *
 * Quote (seit 29.09.2026): Die Quoten der Kaufschritte rechnen nur über Sitzungen, deren Einstiegsseite einen Kaufknopf
 * hat (`besucheMitKaufknopf`). Eine Zielseite hat einen Kaufknopf, wenn im Zeitraum ein `$pageview` dieser Seite
 * `kauf_knopf_oben` trägt, oder auf ihr ein Kaufschritt-Ereignis vorkam, oder ihr Pfad `/products/` enthält.
 *
 * Keine erfundenen Zahlen: fehlt PostHog oder ein Schritt, ist der Wert null und wird als leer gezeigt.
 * Gespeicherte Tagesreports von vor dem 29.09.2026 kennen `kaufblock` und `besucheMitKaufknopf` nicht: ein fehlender
 * Schlüssel gilt als null (`schrittWert`, `quoteWert`).
 */

import { z } from "zod";

export const FUNNEL_SCHRITTE = ["besuch", "kaufblock", "kaufbereich", "kaufknopf", "warenkorb", "checkout", "kauf"] as const;
export type FunnelSchrittId = (typeof FUNNEL_SCHRITTE)[number];
export const FUNNEL_SCHRITT_LABEL: Record<FunnelSchrittId, string> = {
  besuch: "Besuch",
  kaufblock: "Kaufblock gesehen",
  kaufbereich: "Kaufknopf im Bild",
  kaufknopf: "Kaufknopf geklickt",
  warenkorb: "Warenkorb",
  checkout: "Checkout",
  kauf: "Kauf",
};

/** Mindestmenge (28.09.2026): unter 500 aufgenommenen Sitzungen am Tag ist ein Funnel nicht belastbar */
export const SCHWELLE_SITZUNGEN_JE_TAG = 500;

/** Sitzungen, die den Schritt erreicht haben; null = Schritt wird (noch) nicht gemessen */
export type SchrittZahlen = Record<FunnelSchrittId, number | null>;

/** Kennzahlen eines Ausschnitts (Tag, Anzeige, Ad Set, Kampagne, Zielseite) */
export interface SeitenKennzahlen {
  sitzungen: number;
  /** Sitzungen, die den Schritt erreicht haben, über alle Einstiegsseiten */
  schritte: SchrittZahlen;
  /**
   * Anteil 0 bis 1 je Besuch einer Seite mit Kaufknopf: Sitzungen mit dem Schritt unter den Sitzungen, deren
   * Einstiegsseite einen Kaufknopf hat, geteilt durch diese Sitzungen, nur Tage mit Messung. null ohne solche Besuche
   * oder ohne Messung
   */
  quoten: Record<Exclude<FunnelSchrittId, "besuch">, number | null>;
  /**
   * Sitzungen, deren Einstiegsseite einen Kaufknopf hat (Basis der Quoten). 0 bei Sitzungen heißt: kein Kaufknopf auf
   * der Seite. null nur in gespeicherten Daten von vor dem 29.09.2026. Ergänzt 29.09.2026
   */
  besucheMitKaufknopf: number | null;
  /** Anteil der Sitzungen mit genau einem Seitenaufruf (`$pageview_count` = 1, wie scripts/posthog_funnel.py), 0 bis 1 */
  absprung: number | null;
  /** Median der größten Scrolltiefe auf der Einstiegsseite in Prozent 0 bis 100, eine Nachkommastelle (PostHog $pageleave) */
  scrollMedian: number | null;
  /** Median der Sitzungsdauer in Sekunden */
  dauerMedian: number | null;
  /** davon ohne Zustimmung (cookieless) gezählt */
  ohneZustimmung: number;
}

/** In TagesreportAd.seite: die Seitenkennzahlen der Anzeige an diesem Tag */
export type TagesreportSeite = SeitenKennzahlen;

export type FunnelEbene = "summe" | "kampagne" | "adset" | "anzeige" | "zielseite" | "ohne_anzeige";

export interface FunnelZeile extends SeitenKennzahlen {
  ebene: FunnelEbene;
  /**
   * Meta-ID (Kampagne, Ad Set, Anzeige), Zielseiten-Schlüssel (funnelSchluessel) oder "ohne_anzeige". Unter ohneAnzeige
   * `quelle:<utm_source>`, unter unzugeordnet `utm:<Kennung>`, als Kind einer Zielseite auch "unzugeordnet"
   */
  key: string;
  name: string;
  /** utm_content, wie er ankam */
  kennung: string | null;
  /** Zielseiten-Schlüssel der Einstiegsseite (bei Anzeigen die häufigste) */
  zielseite: string | null;
  status: "live" | "pausiert" | "archiviert" | null;
  /** Mittel Sitzungen je Tag im Zeitraum >= SCHWELLE_SITZUNGEN_JE_TAG (nur auf Ebene summe und zielseite sinnvoll) */
  genug: boolean;
  /** Direkt in PostHog: Heatmap der Zielseite, Aufnahmen gefiltert auf diese Kennung bzw. Seite */
  links: { heatmap: string | null; aufnahmen: string | null };
  kinder: FunnelZeile[];
}

/** Sitzungen eines Schritts; ein fehlender Schlüssel (gespeicherte Daten vor dem 29.09.2026) gilt als nicht gemessen */
export function schrittWert(k: Pick<SeitenKennzahlen, "schritte"> | null | undefined, s: FunnelSchrittId): number | null {
  return k?.schritte?.[s] ?? null;
}

/** Quote eines Schritts; ein fehlender Schlüssel gilt als nicht gemessen */
export function quoteWert(k: Pick<SeitenKennzahlen, "quoten"> | null | undefined, s: Exclude<FunnelSchrittId, "besuch">): number | null {
  return k?.quoten?.[s] ?? null;
}

/** Wahr, wenn der Ausschnitt Besuche hat, aber keiner auf einer Seite mit Kaufknopf begann */
export function ohneKaufknopf(k: Pick<SeitenKennzahlen, "sitzungen" | "besucheMitKaufknopf">): boolean {
  return k.sitzungen > 0 && k.besucheMitKaufknopf === 0;
}

export type SeitenSignalArt =
  | "verliert_vor_kaufblock"
  | "verliert_vor_kaufbereich"
  | "kaufknopf_schwach"
  | "warenkorb_abbruch"
  | "checkout_abbruch"
  | "kauf_abbruch";

/**
 * Hinweis für die weiche Lesung der Entscheidungsmatrix: ein Schritt einer Anzeige liegt signifikant unter dem Rest
 * derselben Zielseite (Zwei-Anteile-Test, p < 0,05, je Seite mindestens 30 Sitzungen). Entscheidet über reparieren,
 * nicht über abschalten; liegt die ganze Seite tief, heißt der Hinweis „Seite“, sonst „Anzeige bringt anderen Traffic“.
 * Umsetzung wie scripts/posthog_funnel.py: nur Anzeigen-Traffic (Sitzungen mit utm_content), zweiseitig, Quoten je
 * Besuch einer Seite mit Kaufknopf, je Seite bzw. Anzeige nur der erste auffällige Schritt. „seite“: Zielseite gegen den Anzeigen-Traffic aller
 * anderen Zielseiten, key = Zielseiten-Schlüssel. „anzeige“: gegen den übrigen Anzeigen-Traffic derselben Zielseite,
 * key = Meta-ID bzw. `kennung:<utm_content>` ohne passende Anzeige.
 */
export interface SeitenSignal {
  art: SeitenSignalArt;
  ursache: "seite" | "anzeige";
  ebene: FunnelEbene;
  key: string;
  name: string;
  /** Zielseite, auf der das Signal liegt (bei „anzeige“ die Seite, auf die die Anzeige führt). Ergänzt 29.09.2026 */
  zielseite?: string | null;
  /** Schritt, an dem die Quote tief liegt. Ergänzt 29.09.2026 */
  schritt?: Exclude<FunnelSchrittId, "besuch">;
  /** Satz für Mensch und Claude, ohne Wertung über Abschalten */
  text: string;
  /** Zahlen des Belegs: Quote je Besuch einer Seite mit Kaufknopf der Anzeige bzw. Seite und der Vergleichsgruppe (0 bis 1), Sitzungen beider, p-Wert */
  beleg: { quote: number; vergleich: number; sitzungen: number; sitzungenVergleich: number; p: number };
}

export interface PosthogVerbindungAnsicht {
  verbunden: boolean;
  region: "eu" | "us" | null;
  projektId: string | null;
  /** https://eu.posthog.com bzw. https://us.posthog.com */
  uiHost: string | null;
  /** Tagesgrenzen des Imports (IANA), gleich der Zeitzone des Tagesreports. Ergänzt 28.09.2026 */
  zeitzone?: string | null;
  letzterImport: string | null;
  /** "ok" letzter Import fehlerfrei · "fehler" letzter Versuch gescheitert (Text in importFehler) · "nie" noch kein Import · null ohne Verbindung */
  importStatus: "ok" | "fehler" | "nie" | null;
  importFehler: string | null;
}

/**
 * GET /api/clients/[id]/seiten-funnel?von=JJJJ-MM-TT&bis=JJJJ-MM-TT
 * Beide Tage eingeschlossen, Tage in der Zeitzone der Verbindung. Ohne Parameter: die 7 Tage bis gestern
 * (`bis` = gestern, `von` = bis minus 6). Fehler aller Routen des Seiten-Funnels: `{ error: string }` mit HTTP-Status
 * 400 (Eingabe, PostHog lehnt Schlüssel oder Projekt ab), 401, 404 (Kunde fremd oder unbekannt), 429, 502, 500.
 */
export interface SeitenFunnelAnsicht {
  verbindung: PosthogVerbindungAnsicht;
  /** tage = Kalendertage von bis bis */
  zeitraum: { von: string; bis: string; tage: number };
  schwelleSitzungenJeTag: number;
  /** alle Sitzungen: Meta-Anzeigen, ohneAnzeige und unzugeordnet zusammen */
  summe: FunnelZeile;
  /** Kampagne → Ad Set → Anzeige, wie in Meta; Anzeigen ohne Sitzungen fehlen */
  baum: FunnelZeile[];
  /** je Zielseite, Kinder = Anzeigen, die dorthin führen */
  zielseiten: FunnelZeile[];
  /** Sitzungen ohne utm_content (organisch, direkt, Mail), Kinder je utm_source */
  ohneAnzeige: FunnelZeile | null;
  /**
   * Sitzungen mit utm_content, die zu keiner Meta-Anzeige passen (andere Kanäle, gelöschte Anzeigen, Tippfehler),
   * Kinder je Kennung. Ergänzt 28.09.2026, damit die Summe aufgeht
   */
  unzugeordnet?: FunnelZeile | null;
  signale: SeitenSignal[];
  /**
   * Importierte Tage ab dem ersten Tag mit Sitzungen (Tage vor dem Einbau zählen nicht), je Tag die Sitzungen. Ihre
   * Anzahl ist der Nenner von `genug` (Mittel je Tag)
   */
  tage: { tag: string; sitzungen: number }[];
}

/** POST /api/clients/[id]/posthog: Verbindung anlegen oder ersetzen (Personal API Key mit query:read) */
export const PosthogVerbindenSchema = z.object({
  region: z.enum(["eu", "us"]),
  projektId: z.string().regex(/^\d+$/),
  apiKey: z.string().trim().regex(/^phx_[A-Za-z0-9]{20,}$/, "Personal API Key beginnt mit phx_"),
  /** optional, IANA; ohne Angabe die Zeitzone des Tagesreports. Ergänzt 28.09.2026 */
  zeitzone: z.string().trim().min(1).max(64).optional(),
});
export type PosthogVerbinden = z.infer<typeof PosthogVerbindenSchema>;

/**
 * POST /api/clients/[id]/seiten-funnel/import: ein Tag oder ein Zeitraum (höchstens 31 Tage). Läuft synchron und
 * antwortet erst, wenn alle Tage importiert sind: `{ ok: true, tage: SeitenFunnelImportErgebnis[] }`. Ergänzt 28.09.2026
 */
export const SeitenFunnelImportSchema = z.union([
  z.object({ tag: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
  z.object({ von: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), bis: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
]);
export type SeitenFunnelImport = z.infer<typeof SeitenFunnelImportSchema>;

/** Antwort des Imports je Tag. Ergänzt 28.09.2026 */
export interface SeitenFunnelImportErgebnis {
  tag: string;
  sitzungen: number;
  zeilen: number;
  kaeufe: number;
  gemessen: Record<Exclude<FunnelSchrittId, "besuch">, boolean>;
  /** Sitzungen mit Test-Einstieg (localhost, 127.0.0.1, Shopify-Vorschau) oder ohne gültige Einstiegsseite, nicht gezählt */
  ausgeschlossen?: number;
}
