/**
 * E-COM-MOTOR · Typen und Schemata für Markenprofil, Morgenbrief und Vorschläge.
 *
 * Die Zod-Schemata sind die Quelle: Claude antwortet genau in dieser Form (strukturierte Ausgabe), die Typen
 * werden daraus abgeleitet. Alle Felder sind Pflicht, „nicht vorhanden“ ist `null`, damit die Ausgabe strikt
 * geprüft werden kann. Zahlen im Prompt sind immer die gegebenen; Claude erfindet keine.
 */
import { z } from "zod";

// ---------- Markenprofil ----------

export const BrandProduktSchema = z.object({
  shopifyId: z.string().nullable(),
  name: z.string(),
  /** held = trägt den Umsatz, einstieg = günstiger erster Kauf, upsell = wird dazugekauft */
  rolle: z.enum(["held", "einstieg", "upsell", "nebenprodukt"]),
  preis: z.number().nullable(),
  einkaufspreis: z.number().nullable(),
  /** Rohmarge in Prozent des Preises, nur wenn Einkaufspreis bekannt */
  margeProzent: z.number().nullable(),
  umsatz60d: z.number().nullable(),
  einheiten60d: z.number().nullable(),
  /** Nutzen aus Kundensicht, ein Satz */
  nutzen: z.string(),
});

export const BrandProfileDataSchema = z.object({
  marke: z.object({
    name: z.string(),
    nische: z.string(),
    kategorie: z.string(),
    land: z.string(),
    sprache: z.string(),
    waehrung: z.string(),
    ansprache: z.enum(["du", "Sie", "unklar"]),
    tonalitaet: z.string(),
    positionierung: z.string(),
    markenversprechen: z.string(),
  }),
  avatar: z.object({
    beschreibung: z.string(),
    alter: z.string(),
    geschlecht: z.string(),
    situation: z.string(),
    schmerzpunkte: z.array(z.string()),
    wuensche: z.array(z.string()),
    einwaende: z.array(z.string()),
    kaufausloeser: z.array(z.string()),
  }),
  produkte: z.array(BrandProduktSchema),
  angebote: z.array(
    z.object({
      name: z.string(),
      beschreibung: z.string(),
      preis: z.string(),
      art: z.enum(["einzel", "bundle", "abo", "stufen", "aktion", "unklar"]),
    }),
  ),
  preisanker: z.object({
    einstieg: z.number().nullable(),
    kern: z.number().nullable(),
    oben: z.number().nullable(),
    aov: z.number().nullable(),
    waehrung: z.string(),
  }),
  /** Was heute läuft: die stärksten Anzeigen und warum sie tragen, nur mit Beleg aus den Daten */
  wasLaeuft: z.array(
    z.object({
      anzeige: z.string(),
      adId: z.string().nullable(),
      warumEsLaeuft: z.string(),
      angle: z.string(),
      hook: z.string(),
      format: z.string(),
    }),
  ),
  angles: z.array(
    z.object({
      name: z.string(),
      beschreibung: z.string(),
      beleg: z.string(),
      status: z.enum(["laeuft", "ungetestet", "ausgereizt"]),
    }),
  ),
  hooks: z.array(z.string()),
  bildsprache: z.string(),
  /** Nur, was aus den eigenen Daten hervorgeht. Keine Marktrecherche, keine erfundenen Wettbewerber */
  wettbewerbsRahmen: z.string(),
  offeneFragen: z.array(z.string()),
});
export type BrandProfileData = z.infer<typeof BrandProfileDataSchema>;
export type BrandProdukt = z.infer<typeof BrandProduktSchema>;

/** Worauf das Profil beruht, vom Code gezählt, nicht von Claude */
export interface BrandProfileInputStats {
  produkte: number;
  varianten: number;
  bestellungen60d: number;
  anzeigen: number;
  anzeigenMitBild: number;
  tageMitReport: number;
  zeitraum: { von: string | null; bis: string | null };
}

// ---------- Morgenbrief: Auswertung ----------

export const BelegSchema = z.object({
  adIds: z.array(z.string()),
  zeitraum: z.object({ von: z.string(), bis: z.string() }),
  /** Die Zahlen, auf die sich die Aussage stützt, mit Alltagsnamen als Schlüssel (werbung, kaeufe, gewinn, marge …) */
  zahlen: z.record(z.string(), z.number().nullable()),
});
export type Beleg = z.infer<typeof BelegSchema>;

export const LEARNING_ARTEN = ["gewinner_muster", "verlierer_muster", "angle", "hook", "zielgruppe", "funnel", "hypothese"] as const;
export const LearningSchema = z.object({
  text: z.string(),
  art: z.enum(LEARNING_ARTEN),
  beleg: BelegSchema,
  konfidenz: z.enum(["hoch", "mittel", "niedrig"]),
});
export type Learning = z.infer<typeof LearningSchema>;

export const WARNUNG_ARTEN = ["verlust", "stop_loss", "frequenz", "erstattung", "daten"] as const;
export const WarnungSchema = z.object({
  text: z.string(),
  art: z.enum(WARNUNG_ARTEN),
  adId: z.string().nullable(),
  kampagne: z.string().nullable(),
});
export type Warnung = z.infer<typeof WarnungSchema>;

export const AuswertungAnzeigeSchema = z.object({
  hervorhebung: z.enum(["gewinner", "kandidat", "verlierer", "beobachten"]),
  adId: z.string().nullable(),
  anzeige: z.string(),
  kampagne: z.string(),
  grund: z.string(),
});

export const MorgenAuswertungSchema = z.object({
  /** Drei bis sechs Sätze, Alltagswörter, keine Fachbegriffe ohne Not */
  zusammenfassung: z.string(),
  /** Ein Satz je Kampagne mit Spend gestern, was sie trägt oder kostet */
  kampagnen: z.array(
    z.object({
      name: z.string(),
      einordnung: z.string(),
    }),
  ),
  anzeigen: z.array(AuswertungAnzeigeSchema),
  learnings: z.array(LearningSchema),
  warnungen: z.array(WarnungSchema),
});
export type MorgenAuswertung = z.infer<typeof MorgenAuswertungSchema>;

// ---------- Morgenbrief: Vorschläge ----------

export const VORSCHLAG_TYPEN = ["angle", "hook", "brief", "testrunde", "stop", "skalieren", "warnung"] as const;
export type VorschlagTyp = (typeof VORSCHLAG_TYPEN)[number];

export const VorschlagBriefSchema = z.object({
  headline: z.string(),
  primaryText: z.string(),
  bildidee: z.string(),
  format: z.enum(["bild", "video", "karussell"]),
  produkt: z.string().nullable(),
  angle: z.string(),
  hook: z.string(),
  /** kalt = kennt das Problem nicht, warm = kennt Lösungen, heiss = kennt die Marke */
  funnel: z.enum(["kalt", "warm", "heiss"]),
});

export const VorschlagSchema = z.object({
  typ: z.enum(VORSCHLAG_TYPEN),
  titel: z.string(),
  text: z.string(),
  begruendung: z.string(),
  beleg: BelegSchema.nullable(),
  /** Angle, auf den sich der Vorschlag bezieht, möglichst mit dem Namen aus dem Markenprofil; null ohne Angle-Bezug */
  angle: z.string().nullable(),
  /** Nur bei typ testrunde: Hypothese in einem Satz und Aufbau (welche Anzeigen, welches Budget, wie lange) */
  hypothese: z.string().nullable(),
  aufbau: z.string().nullable(),
  prioritaet: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  /** Nur bei typ brief */
  brief: VorschlagBriefSchema.nullable(),
});
export type VorschlagEntwurf = z.infer<typeof VorschlagSchema>;

export const MorgenVorschlaegeSchema = z.object({
  vorschlaege: z.array(VorschlagSchema),
});
export type MorgenVorschlaege = z.infer<typeof MorgenVorschlaegeSchema>;

// ---------- Was die Oberfläche bekommt ----------

export interface MorgenbriefAnsicht {
  id: string;
  tag: string;
  brief: string;
  auswertung: MorgenAuswertung;
  learnings: Learning[];
  warnungen: Warnung[];
  model: string | null;
  costCents: number;
  status: string;
  error: string | null;
  createdAt: string;
}

export interface VorschlagAnsicht {
  id: string;
  tag: string;
  typ: VorschlagTyp;
  titel: string;
  text: string;
  begruendung: string | null;
  beleg: Beleg | null;
  hypothese: string | null;
  aufbau: string | null;
  brief: z.infer<typeof VorschlagBriefSchema> | null;
  /** Angle des Vorschlags (aus beleg.angle, bei typ angle sonst der Titel) */
  angle?: string | null;
  /** Nur bei Vorschlägen aus dem Wettbewerbs-Radar: woher der Angle kommt */
  radar?: { wettbewerber: string | null; aktivTage: number | null; libraryUrl: string } | null;
  prioritaet: number;
  status: "offen" | "uebernommen" | "verworfen";
  uebernommenAls: { testrundeId?: string; brainActionId?: string; creativeId?: string } | null;
  entschiedenAt: string | null;
}

export interface MorgenlaufErgebnis {
  clientId: string;
  tag: string;
  status: "done" | "kein_report" | "kein_claude" | "schon_da" | "error";
  morgenbriefId: string | null;
  vorschlaege: number;
  learnings: number;
  warnungen: number;
  costCents: number;
  error: string | null;
}

/** Anzeige aus dem Meta-Import, nur zum Zeigen im Morgenbrief (Bild zuerst, Einordnung) */
export interface MorgenbriefAnzeige {
  adId: string;
  name: string;
  kampagne: string;
  adset: string;
  status: string;
  /** Blob-Kopie des Bilds oder Video-Vorschaubild, null ohne Bild */
  bildUrl: string | null;
  video: boolean;
}

/** Ein Tag aus den Meta-Insights je Anzeige (Käufe im 7-Tage-Klick-Fenster) */
export interface MorgenbriefVerlaufTag {
  tag: string;
  werbung: number;
  kaeufe: number;
}
