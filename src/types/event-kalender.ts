/**
 * EVENT-KALENDER · Vertrag zwischen Katalog, Dienst, API und Oberfläche.
 *
 * Frage der Seite: Welche Anlässe kommen in unserem Markt, und was machen wir dazu?
 * Termine rechnet der Katalog (src/config/ecom-anlaesse.ts), der Markt kommt aus dem Meta-Spend je Land,
 * gespeichert wird nur, was kein System weiß: Entscheidung, Angebot, Fenster, Notiz, eigene Anlässe.
 */
import { z } from "zod";

/** Länder mit eigenem Katalog. Jedes andere Land bekommt die internationalen Anlässe. */
export const MARKT_LAENDER = ["DE", "AT", "CH", "US", "GB"] as const;
export type MarktLand = (typeof MARKT_LAENDER)[number];

export const LAND_NAME: Record<string, string> = {
  DE: "Deutschland",
  AT: "Österreich",
  CH: "Schweiz",
  US: "USA",
  GB: "Großbritannien",
};

export function landName(code: string): string {
  if (LAND_NAME[code]) return LAND_NAME[code];
  try {
    return new Intl.DisplayNames(["de"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

export const ENTSCHEIDUNGEN = ["offen", "dabei", "auslassen"] as const;
export type Entscheidung = (typeof ENTSCHEIDUNGEN)[number];
export const ENTSCHEIDUNG_LABEL: Record<Entscheidung, string> = { offen: "Offen", dabei: "Dabei", auslassen: "Auslassen" };

export type MarktQuelle = "hand" | "meta" | "shop" | "standard";

export interface MarktAnteil {
  land: string;
  /** Anteil am Meta-Spend im Fenster, 0 bis 1 */
  anteil: number;
  spend: number;
}

export interface Markt {
  /** Länder, nach denen sich der Kalender richtet, wichtigstes zuerst */
  laender: string[];
  quelle: MarktQuelle;
  /** Meta-Spend je Land im Fenster, absteigend. Leer ohne Meta-Zahlen. */
  anteile: MarktAnteil[];
  /** Fenster der Spend-Auswertung in Tagen */
  fensterTage: number;
  /** von Hand festgelegte Länder, leer = automatisch */
  vonHand: string[];
  /** was die Automatik ohne Festlegung wählen würde */
  automatisch: string[];
  automatischQuelle: Exclude<MarktQuelle, "hand">;
}

/** Abschnitt im Ablauf eines Anlasses, z. B. Warm-up oder Hauptphase */
export interface AnlassPhase {
  id: string;
  name: string;
  von: string;
  bis: string;
  botschaft: string | null;
  /** geplantes Tagesbudget in der Währung der Brand */
  budgetTag: number | null;
}

export interface AnlassAufgabe {
  id: string;
  text: string;
  faellig: string | null;
  erledigt: boolean;
}

/**
 * Regel für den Rabattvorschlag je Produkt, zwei Achsen wie bei Snocks: Reichweite des Bestands und Abverkauf.
 * Alle Werte sind Vorgaben der Brand, nichts davon ist fest. Ohne Regel gilt der Vorschlag aus RABATT_REGEL_VORSCHLAG.
 */
export interface RabattRegel {
  /** ab so vielen Tagen Reichweite gilt der Bestand als „viel“ */
  reichweiteGrenzeTage: number;
  /** ab so vielen Stück am Tag gilt ein Produkt als „schnell“; null = Median der verkaufenden Produkte */
  schnellAbProTag: number | null;
  /** Rabatt in Prozent je Feld der Matrix */
  knappSchnell: number;
  knappLangsam: number;
  vielLangsam: number;
  vielSchnell: number;
}

export const RABATT_REGEL_VORSCHLAG: RabattRegel = { reichweiteGrenzeTage: 90, schnellAbProTag: null, knappSchnell: 10, knappLangsam: 30, vielLangsam: 50, vielSchnell: 10 };

/** Von Hand gesetzter Rabatt je Produkt, überschreibt den Vorschlag */
export interface ProduktRabatt {
  produktId: string;
  /** Prozent, null = Produkt nicht im Sale */
  prozent: number | null;
  notiz: string | null;
}

/** Schwellen für die Creative-Lesung (Iron-Werte als Vorschlag, je Brand änderbar) */
export interface CreativeSchwellen {
  hookMin: number;
  hookMax: number;
  holdMin: number;
  holdMax: number;
  dropoffMax: number;
  /** Ziel-Anteil der Bilder am Spend im Fenster, Prozent */
  staticsAnteil: number;
}

export const CREATIVE_SCHWELLEN_VORSCHLAG: CreativeSchwellen = { hookMin: 40, hookMax: 60, holdMin: 10, holdMax: 25, dropoffMax: 50, staticsAnteil: 50 };

/** Was die Zielseite zeigen muss, damit Ad und Seite dasselbe sagen. Begriffe frei änderbar. */
export interface KongruenzBegriffe {
  saleGrund: string[];
  angebot: string[];
  frist: string[];
  knappheit: string[];
  garantie: string[];
}

export type KongruenzFeld = keyof KongruenzBegriffe;
export const KONGRUENZ_FELDER: KongruenzFeld[] = ["saleGrund", "angebot", "frist", "knappheit", "garantie"];
export const KONGRUENZ_LABEL: Record<KongruenzFeld, string> = {
  saleGrund: "Sale-Grund",
  angebot: "Angebot",
  frist: "Frist",
  knappheit: "Knappheit",
  garantie: "Garantie",
};

export interface KongruenzTreffer {
  gefunden: boolean;
  /** der Begriff, der getroffen hat, und der Textausschnitt drumherum */
  begriff: string | null;
  ausschnitt: string | null;
}

export interface KongruenzSeite {
  url: string;
  geprueftAm: string;
  /** Seite nicht lesbar (kein HTTPS, Fehler, kein HTML) */
  fehler: string | null;
  titel: string | null;
  treffer: Record<KongruenzFeld, KongruenzTreffer>;
}

export interface AnlassPlan {
  phasen: AnlassPhase[];
  aufgaben: AnlassAufgabe[];
  budgetGesamt: number | null;
  ziel: string | null;
  ergebnis: string | null;
  learning: string | null;
  rabattRegel: RabattRegel | null;
  rabatte: ProduktRabatt[];
  schwellen: CreativeSchwellen | null;
  kongruenz: { begriffe: KongruenzBegriffe | null; seiten: KongruenzSeite[] };
}

export const LEERER_ANLASS_PLAN: AnlassPlan = {
  phasen: [],
  aufgaben: [],
  budgetGesamt: null,
  ziel: null,
  ergebnis: null,
  learning: null,
  rabattRegel: null,
  rabatte: [],
  schwellen: null,
  kongruenz: { begriffe: null, seiten: [] },
};

/** Produkt der Brand mit Bestand und Abverkauf aus dem Shopify-Import, Grundlage der Rabattmatrix */
export interface BrandProdukt {
  id: string;
  titel: string;
  handle: string;
  bild: string | null;
  /** Summe der Variantenbestände, null wenn Shopify keinen Bestand liefert */
  bestand: number | null;
  einheiten60: number;
  proTag: number;
  /** Bestand geteilt durch Abverkauf am Tag, null ohne Abverkauf oder Bestand */
  reichweiteTage: number | null;
  umsatz60: number;
  preisMin: number | null;
  ekMin: number | null;
}

/** Anzeige mit Zahlen aus dem Fenster, für Winner und Creative-Mix */
export interface BrandCreative {
  adId: string;
  name: string;
  kennung: string | null;
  mediaType: string | null;
  bild: string | null;
  winkel: string | null;
  hook: string | null;
  spend: number;
  impressions: number;
  purchases: number;
  cpa: number | null;
  /** 3-Sekunden-Ansichten je Impression, Prozent, nur Video */
  hookRate: number | null;
  /** ThruPlays je 3-Sekunden-Ansicht, Prozent, nur Video */
  holdRate: number | null;
  /** größter Abfall zwischen 25, 50, 75 und 95 Prozent, Prozent, nur Video */
  dropoffMax: number | null;
  /** noch aktiv laut Meta */
  aktiv: boolean;
}

export interface BrandDaten {
  /** Fenster der Creative-Zahlen in Tagen */
  fensterTage: number;
  produkte: BrandProdukt[];
  /** Median des Abverkaufs am Tag über Produkte mit Verkäufen, Vorschlag für schnellAbProTag */
  medianProTag: number | null;
  creatives: BrandCreative[];
  /** Anteil der Bilder (image, carousel) am Spend im Fenster, Prozent, null ohne Spend */
  staticsAnteil: number | null;
  spendGesamt: number;
  shopVerbunden: boolean;
  metaVerbunden: boolean;
}

export interface AnlassAnzeige {
  id: string;
  kennung: string;
  name: string;
  winkel: string;
}

export interface AnlassAdSet {
  id: string;
  name: string;
  /** Awareness-Stufe oder Zielgruppe in Worten */
  stufe: string;
  anzeigen: AnlassAnzeige[];
}

/** Kampagne eines Anlasses. Liegt im Plan des Kampagnen-Boards, hier nur die Struktur. */
export interface AnlassKampagne {
  id: string;
  name: string;
  bucket: "testing" | "umsatz" | "sonstiges";
  status: "entwurf" | "geplant";
  budgetTag: number | null;
  zweck: string;
  phaseId: string | null;
  /** mit einer Kampagne im Meta-Konto verknüpft */
  inMeta: boolean;
  /** Zielseiten aus Ad Sets und Anzeigen im Board, für die Kongruenz-Prüfung */
  zielseiten: string[];
  adsets: AnlassAdSet[];
}

/** Was die Brand im Vorjahr zum selben Anlass festgehalten hat */
export interface AnlassVorjahr {
  jahr: number;
  entscheidung: Entscheidung;
  angebot: string | null;
  ergebnis: string | null;
  learning: string | null;
}

export interface Anlass {
  /** Schlüssel des Eintrags: Katalogschlüssel plus Jahr ("black-friday:2026") oder "eigen:<id>" */
  id: string;
  /** Katalogschlüssel, leer bei eigenen Anlässen */
  schluessel: string | null;
  jahr: number;
  name: string;
  /** warum Kunden an diesem Tag kaufen, eine Zeile */
  kaufanlass: string | null;
  /** Hinweis zum Termin, z. B. abweichendes Datum je Land */
  terminHinweis: string | null;
  /** Länder des aktiven Markts, in denen der Anlass an diesem Termin gilt. Leer = überall. */
  laender: string[];
  /** Termin des Anlasses selbst, JJJJ-MM-TT */
  von: string;
  bis: string;
  /** Fenster des Angebots, von Hand gesetzt, sonst gleich dem Termin */
  angebotVon: string;
  angebotBis: string;
  /** Tag, an dem die Vorbereitung beginnen muss (Angebotsstart minus Vorlauf) */
  vorbereitungAb: string;
  vorlaufTage: number;
  /** Tage von heute bis zum Angebotsstart, negativ wenn vorbei */
  inTagen: number;
  /** läuft heute */
  laeuft: boolean;
  vorbei: boolean;
  /** Vorbereitung müsste laufen: Vorbereitungstag erreicht, Anlass noch nicht gestartet, nicht ausgelassen */
  faellig: boolean;
  entscheidung: Entscheidung;
  angebot: string | null;
  notiz: string | null;
  eigen: boolean;
  plan: AnlassPlan;
  kampagnen: AnlassKampagne[];
  vorjahr: AnlassVorjahr | null;
}

/** Anlass ohne berechenbaren Termin: die Brand setzt das Datum selbst */
export interface AnlassVorlage {
  schluessel: string;
  name: string;
  kaufanlass: string;
  terminHinweis: string;
}

export interface EventKalender {
  heute: string;
  brand: BrandDaten;
  /** Währung der Brand (Shop), sonst EUR */
  waehrung: string;
  markt: Markt;
  /** kommende und laufende Anlässe der nächsten zwölf Monate, nach Angebotsstart sortiert */
  kommend: Anlass[];
  /** vergangene Anlässe der letzten zwölf Monate, jüngster zuerst */
  vergangen: Anlass[];
  vorlagen: AnlassVorlage[];
  zahlen: {
    /** nächster Anlass, der nicht ausgelassen wird */
    naechster: Anlass | null;
    /** unentschieden in den nächsten 90 Tagen */
    offen90: number;
    /** Vorbereitung fällig */
    faellig: number;
    /** zugesagt in den nächsten zwölf Monaten */
    dabei: number;
  };
}

const TAG = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((s) => (s ? s : null));

const kurzId = z.string().min(1).max(40);
const betrag = z.number().min(0).max(100_000_000).nullable();

export const AnlassPlanSchema = z.object({
  phasen: z
    .array(
      z
        .object({ id: kurzId, name: z.string().trim().min(1).max(80), von: TAG, bis: TAG, botschaft: text(500), budgetTag: betrag.default(null) })
        .refine((p) => p.bis >= p.von, { message: "Eine Phase endet vor ihrem Start" }),
    )
    .max(12)
    .default([]),
  aufgaben: z.array(z.object({ id: kurzId, text: z.string().trim().min(1).max(200), faellig: TAG.nullable().default(null), erledigt: z.boolean().default(false) })).max(40).default([]),
  budgetGesamt: betrag.default(null),
  ziel: text(300),
  ergebnis: text(2000),
  learning: text(2000),
  rabattRegel: z
    .object({
      reichweiteGrenzeTage: z.number().int().min(1).max(3650),
      schnellAbProTag: z.number().min(0).max(1_000_000).nullable().default(null),
      knappSchnell: z.number().int().min(0).max(100),
      knappLangsam: z.number().int().min(0).max(100),
      vielLangsam: z.number().int().min(0).max(100),
      vielSchnell: z.number().int().min(0).max(100),
    })
    .nullable()
    .default(null),
  rabatte: z.array(z.object({ produktId: z.string().min(1).max(60), prozent: z.number().int().min(0).max(100).nullable().default(null), notiz: text(200) })).max(500).default([]),
  schwellen: z
    .object({
      hookMin: z.number().min(0).max(100),
      hookMax: z.number().min(0).max(100),
      holdMin: z.number().min(0).max(100),
      holdMax: z.number().min(0).max(100),
      dropoffMax: z.number().min(0).max(100),
      staticsAnteil: z.number().min(0).max(100),
    })
    .nullable()
    .default(null),
  kongruenz: z
    .object({
      begriffe: z
        .object({
          saleGrund: z.array(z.string().trim().min(1).max(60)).max(20),
          angebot: z.array(z.string().trim().min(1).max(60)).max(20),
          frist: z.array(z.string().trim().min(1).max(60)).max(20),
          knappheit: z.array(z.string().trim().min(1).max(60)).max(20),
          garantie: z.array(z.string().trim().min(1).max(60)).max(20),
        })
        .nullable()
        .default(null),
      seiten: z
        .array(
          z.object({
            url: z.string().url().max(500),
            geprueftAm: z.string().max(40),
            fehler: z.string().max(200).nullable().default(null),
            titel: z.string().max(200).nullable().default(null),
            treffer: z.record(z.enum(["saleGrund", "angebot", "frist", "knappheit", "garantie"]), z.object({ gefunden: z.boolean(), begriff: z.string().max(60).nullable().default(null), ausschnitt: z.string().max(240).nullable().default(null) })),
          }),
        )
        .max(30)
        .default([]),
    })
    .default({ begriffe: null, seiten: [] }),
});

/** Anfrage der Kongruenz-Prüfung: Seiten und Begriffe, die dort stehen müssen */
export const KongruenzAnfrageSchema = z.object({
  urls: z.array(z.string().url().max(500)).min(1).max(10),
  begriffe: z.object({
    saleGrund: z.array(z.string().trim().min(1).max(60)).max(20),
    angebot: z.array(z.string().trim().min(1).max(60)).max(20),
    frist: z.array(z.string().trim().min(1).max(60)).max(20),
    knappheit: z.array(z.string().trim().min(1).max(60)).max(20),
    garantie: z.array(z.string().trim().min(1).max(60)).max(20),
  }),
});

export const AnlassKampagneSchema = z.object({
  id: kurzId,
  name: z.string().trim().min(1).max(160),
  bucket: z.enum(["testing", "umsatz", "sonstiges"]).default("umsatz"),
  budgetTag: betrag.default(null),
  zweck: z.string().trim().max(500).default(""),
  phaseId: kurzId.nullable().default(null),
  adsets: z
    .array(
      z.object({
        id: kurzId,
        name: z.string().trim().min(1).max(160),
        stufe: z.string().trim().max(200).default(""),
        anzeigen: z
          .array(z.object({ id: kurzId, kennung: z.string().trim().max(60).default(""), name: z.string().trim().min(1).max(160), winkel: z.string().trim().max(200).default("") }))
          .max(30)
          .default([]),
      }),
    )
    .max(12)
    .default([]),
});
export type AnlassKampagneEingabe = z.infer<typeof AnlassKampagneSchema>;

/** Speichern eines Anlasses: Katalogeintrag (schluessel + jahr) oder eigener Anlass (name + von) */
export const AnlassEingabeSchema = z
  .object({
    /** vorhandener eigener Anlass */
    eigenId: z.string().min(1).max(40).optional(),
    schluessel: z.string().min(1).max(60).optional(),
    jahr: z.number().int().min(2020).max(2100).optional(),
    name: z.string().trim().min(1).max(120).optional(),
    von: TAG.optional(),
    bis: TAG.nullish(),
    angebotVon: TAG.nullish(),
    angebotBis: TAG.nullish(),
    vorlaufTage: z.number().int().min(0).max(365).nullish(),
    entscheidung: z.enum(ENTSCHEIDUNGEN).optional(),
    angebot: text(500),
    notiz: text(2000),
    kaufanlass: text(300),
    /** ganzer Plan, ersetzt den gespeicherten */
    plan: AnlassPlanSchema.optional(),
    /** alle Kampagnen des Anlasses, ersetzt die bisherigen im Plan des Kampagnen-Boards */
    kampagnen: z.array(AnlassKampagneSchema).max(12).optional(),
  })
  .refine((e) => !(e.angebotVon && e.angebotBis) || e.angebotBis >= e.angebotVon, { message: "Das Angebot endet vor seinem Start", path: ["angebotBis"] })
  .refine((e) => !(e.von && e.bis) || e.bis >= e.von, { message: "Das Ende liegt vor dem Start", path: ["bis"] });

export type AnlassEingabe = z.infer<typeof AnlassEingabeSchema>;
/** was die Oberfläche schickt: Textfelder dürfen fehlen */
export type AnlassEingabeRoh = z.input<typeof AnlassEingabeSchema>;

export const MarktEingabeSchema = z.object({
  /** leer = automatisch */
  laender: z.array(z.string().regex(/^[A-Z]{2}$/)).max(5),
});
