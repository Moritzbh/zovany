/**
 * KAMPAGNEN-BOARD: alles, was im Meta-Konto läuft, und alles, was ansteht.
 *
 * Zwei Hälften:
 * - PLAN (dieses Dokument, Tabelle `KampagnenPlan`): Kopfzahlen, Phasen, Kampagnen mit Ad Sets und Anzeigen
 *   (Status Entwurf oder geplant), Einstellungen mit prüfbarem Soll, Checkliste, Vorbilder aus der Ad Library.
 * - LIVE (Meta-Import, nur gelesen): `MetaCampaign`, `MetaAdSet`, `MetaAd`, `MetaAdInsightDay`.
 *
 * Der Abgleich passiert beim Lesen (`BoardAnsicht`): eine geplante Anzeige wird live, sobald eine Meta-Anzeige
 * mit `utm_content` = Kennung oder Namensanfang „Kennung ·“ auftaucht (oder die Meta-ID von Hand eingetragen ist).
 * Nichts wird geschätzt: fehlende Werte sind null und werden als „keine Daten“ gezeigt.
 */

import { z } from "zod";

// ─────────────────────────────── Plan-Dokument ───────────────────────────────

/** Betrag mit Währung, so wie der Mensch ihn eingibt. `zusatz` z. B. „am Tag“. */
export const BetragSchema = z.object({
  wert: z.number().nullable(),
  waehrung: z.string().default("EUR"),
  zusatz: z.string().optional(),
});
export type Betrag = z.infer<typeof BetragSchema>;

export const ZielseiteSchema = z.object({
  label: z.string(),
  url: z.string(),
});
export type Zielseite = z.infer<typeof ZielseiteSchema>;

export const PLAN_STATUS = ["entwurf", "geplant"] as const;
export type PlanStatus = (typeof PLAN_STATUS)[number];

export const PlanAnzeigeSchema = z.object({
  id: z.string(),
  /** Kurzkennung, gleichzeitig utm_content, z. B. „HE-03“ */
  kennung: z.string(),
  name: z.string(),
  status: z.enum(PLAN_STATUS).default("geplant"),
  /** BoardBild-ID (eigene Bilder) oder externe URL */
  bildId: z.string().nullable().optional(),
  bildUrl: z.string().nullable().optional(),
  winkel: z.string().default(""),
  hook: z.string().optional(),
  headline: z.string().default(""),
  primaryText: z.string().optional(),
  beschreibung: z.string().optional(),
  cta: z.string().optional(),
  zielseite: ZielseiteSchema.nullable().default(null),
  /** abweichend von der Kennung, falls utm_content anders heißt */
  utmContent: z.string().optional(),
  /** Verweis auf ein Vorbild aus `vorbilder` */
  vorbildId: z.string().nullable().optional(),
  notiz: z.string().optional(),
  /** Von Hand verknüpfte Meta-Anzeige, falls der automatische Abgleich nicht greift */
  metaAdId: z.string().nullable().optional(),
  /** Fertiges Creative aus der Freigabe, aus dem die Anzeige geplant wurde (es verschwindet dann aus der Freigabe-Spalte) */
  creativeId: z.string().nullable().optional(),
});
export type PlanAnzeige = z.infer<typeof PlanAnzeigeSchema>;

export const PlanAdSetSchema = z.object({
  id: z.string(),
  name: z.string(),
  status: z.enum(PLAN_STATUS).default("geplant"),
  budget: z.string().default(""),
  budgetTag: BetragSchema.nullable().optional(),
  /** Awareness-Stufe in Worten, z. B. „solution aware, Vorschaltseite“ */
  stufe: z.string().default(""),
  zielseite: ZielseiteSchema.nullable().default(null),
  /** Text, wenn das Ad Set noch leer ist */
  leerText: z.string().optional(),
  metaAdsetId: z.string().nullable().optional(),
  anzeigen: z.array(PlanAnzeigeSchema).default([]),
});
export type PlanAdSet = z.infer<typeof PlanAdSetSchema>;

export const BUCKETS = ["testing", "umsatz", "sonstiges"] as const;
export type Bucket = (typeof BUCKETS)[number];

export const PlanKampagneSchema = z.object({
  id: z.string(),
  name: z.string(),
  bucket: z.enum(BUCKETS).default("testing"),
  /** Marke oder Geschäftsstrecke, nach der der Baum gruppiert (z. B. „Vorsorge“, „Wasser · Reise“). Leer: ohne Strecke. */
  strecke: z.string().optional(),
  status: z.enum(PLAN_STATUS).default("geplant"),
  budget: z.string().default(""),
  budgetTag: BetragSchema.nullable().optional(),
  zweck: z.string().default(""),
  metaCampaignId: z.string().nullable().optional(),
  /** Anlass aus dem Event-Kalender (Anlass.id), zu dem die Kampagne gehört, und die Phase seines Ablaufs */
  anlass: z.string().nullable().optional(),
  anlassPhase: z.string().nullable().optional(),
  adsets: z.array(PlanAdSetSchema).default([]),
});
export type PlanKampagne = z.infer<typeof PlanKampagneSchema>;

export const PHASEN_STATUS = ["geplant", "aktiv", "erledigt"] as const;
export const PhaseSchema = z.object({
  id: z.string(),
  name: z.string(), // „Phase 1“
  titel: z.string(), // „BoF-Test“
  wann: z.string().default(""),
  budget: z.string().default(""),
  regel: z.string().default(""),
  status: z.enum(PHASEN_STATUS).default("geplant"),
});
export type Phase = z.infer<typeof PhaseSchema>;

/**
 * Einstellungen, die für alle Kampagnen gelten. `text` ist die Ansage in Worten (wird immer gezeigt),
 * `soll` ist optional und macht den Punkt gegen das Konto prüfbar.
 */
export const EINSTELLUNG_SCHLUESSEL = [
  "ziel",
  "budgetEbene",
  "gebot",
  "attribution",
  "land",
  "alter",
  "targeting",
  "ausschluss",
  "platzierungen",
  "advantageCreative",
  "musik",
  "utm",
  "sonstiges",
] as const;
export type EinstellungSchluessel = (typeof EINSTELLUNG_SCHLUESSEL)[number];

export const EinstellungSollSchema = z
  .object({
    /** ziel: Conversion-Event, z. B. PURCHASE (promoted_object.custom_event_type) */
    event: z.string().optional(),
    /** budgetEbene je Bucket */
    testing: z.enum(["ABO", "CBO"]).optional(),
    umsatz: z.enum(["ABO", "CBO"]).optional(),
    /** gebot: Meta bid_strategy, z. B. LOWEST_COST_WITHOUT_CAP */
    bidStrategy: z.string().optional(),
    /** attribution: Fenster in Tagen, 0 heißt aus */
    klickTage: z.number().optional(),
    viewTage: z.number().optional(),
    engagedViewTage: z.number().optional(),
    /** land: ISO-Ländercodes */
    laender: z.array(z.string()).optional(),
    /** alter */
    alterMin: z.number().optional(),
    alterMax: z.number().optional(),
    /** targeting: true heißt keine Interessen und keine Lookalikes */
    broad: z.boolean().optional(),
    /** ausschluss: true heißt mindestens eine ausgeschlossene Custom Audience */
    ausschlussNoetig: z.boolean().optional(),
    /** platzierungen: Meta-Werte, z. B. facebook, instagram / feed, stream, reels, story */
    plattformen: z.array(z.string()).optional(),
    positionen: z.array(z.string()).optional(),
    /** advantageCreative: false heißt aus */
    aktiv: z.boolean().optional(),
    /** utm: Parameter, die in url_tags stehen müssen */
    pflicht: z.array(z.string()).optional(),
  })
  .partial();
export type EinstellungSoll = z.infer<typeof EinstellungSollSchema>;

export const EinstellungSchema = z.object({
  id: z.string(),
  schluessel: z.enum(EINSTELLUNG_SCHLUESSEL),
  label: z.string(),
  text: z.string(),
  soll: EinstellungSollSchema.nullable().optional(),
});
export type Einstellung = z.infer<typeof EinstellungSchema>;

export const CHECK_STATUS = ["offen", "erledigt", "abgelegt"] as const;
export const CheckpunktSchema = z.object({
  id: z.string(),
  text: z.string(),
  status: z.enum(CHECK_STATUS).default("offen"),
  notiz: z.string().optional(),
});
export type Checkpunkt = z.infer<typeof CheckpunktSchema>;

/** Vorbild: eine Anzeige (meist aus der Ad Library), die man irgendwann nachbauen will. */
export const VORBILD_STATUS = ["gemerkt", "in_plan", "nachgebaut", "verworfen"] as const;
export const VorbildSchema = z.object({
  id: z.string(),
  quelle: z.enum(["ad_library", "radar", "link"]).default("ad_library"),
  url: z.string(),
  libraryId: z.string().nullable().optional(),
  /** Werbetreibender bzw. Seite */
  seite: z.string().default(""),
  bildId: z.string().nullable().optional(),
  bildUrl: z.string().nullable().optional(),
  text: z.string().optional(),
  headline: z.string().optional(),
  angle: z.string().optional(),
  hook: z.string().optional(),
  /** Format laut Radar (bild | video | karussell | ugc | sonstiges), wenn bekannt */
  format: z.string().optional(),
  /** Wie lange die Anzeige schon läuft, wenn bekannt (Radar) */
  aktivTage: z.number().nullable().optional(),
  wettbewerbsAnzeigeId: z.string().nullable().optional(),
  notiz: z.string().default(""),
  status: z.enum(VORBILD_STATUS).default("gemerkt"),
  gemerktAm: z.string(), // ISO
});
export type Vorbild = z.infer<typeof VorbildSchema>;

/** Funnel je Zielseite: Folgeschritte nach der Landingpage (z. B. Produktseite, Checkout, Upsell), im Plan gepflegt */
export const FunnelSchrittSchema = z.object({
  id: z.string(),
  label: z.string(),
  url: z.string().nullable().optional(),
  /** eigener Screenshot oder Bild (BoardBild), sonst nimmt das Board den automatischen Screenshot der URL */
  bildId: z.string().nullable().optional(),
  notiz: z.string().optional(),
});
export type FunnelSchritt = z.infer<typeof FunnelSchrittSchema>;

export const FunnelPlanSchema = z.object({
  id: z.string(),
  /** normalisierte Zielseite (Host, Pfad, view-Parameter), siehe funnelSchluessel() im Service */
  schluessel: z.string(),
  name: z.string().optional(),
  schritte: z.array(FunnelSchrittSchema).default([]),
});
export type FunnelPlan = z.infer<typeof FunnelPlanSchema>;

export const PlanDokumentSchema = z.object({
  kopf: z
    .object({
      tagesbudget: BetragSchema.nullable().default(null),
      zielCpa: BetragSchema.nullable().default(null),
      zielCpaUpsell: BetragSchema.nullable().default(null),
      /** CPA des bisherigen Kontos laut Analyse; leer lassen, dann rechnet das Board ihn aus dem Archiv */
      altCpa: BetragSchema.nullable().default(null),
      notiz: z.string().optional(),
    })
    .default({ tagesbudget: null, zielCpa: null, zielCpaUpsell: null, altCpa: null }),
  phasen: z.array(PhaseSchema).default([]),
  kampagnen: z.array(PlanKampagneSchema).default([]),
  einstellungen: z.array(EinstellungSchema).default([]),
  checkliste: z.array(CheckpunktSchema).default([]),
  vorbilder: z.array(VorbildSchema).default([]),
  funnels: z.array(FunnelPlanSchema).default([]),
  namensschema: z.object({ adset: z.string().default(""), anzeige: z.string().default("") }).optional(),
});
export type PlanDokument = z.infer<typeof PlanDokumentSchema>;

export const LEERER_PLAN: PlanDokument = PlanDokumentSchema.parse({});

// ─────────────────────────────── Ansicht (Server → Seite) ───────────────────────────────

/** live = aktiv im Konto, pausiert = im Konto aber aus, archiviert = beendet oder gelöscht */
export type BoardStatus = "entwurf" | "geplant" | "live" | "pausiert" | "archiviert";
export type Abgleich = "utm" | "name" | "manuell" | null;

export interface Zahlen {
  von: string; // JJJJ-MM-TT
  bis: string;
  spend: number;
  impressions: number;
  linkClicks: number;
  kaeufeKlick: number; // 7d_click
  kaeufeView: number; // 1d_view
  umsatzKlick: number;
  /** spend / kaeufeKlick, null ohne Klick-Kauf */
  cpaKlick: number | null;
}

export interface AnzeigeAnsicht {
  key: string;
  planId: string | null;
  kennung: string | null;
  name: string;
  status: BoardStatus;
  abgleich: Abgleich;
  bildUrl: string | null;
  /** Video der Anzeige, wenn es eine Video-Anzeige ist (Blob-Kopie oder Meta-Quelle) */
  videoUrl?: string | null;
  winkel: string | null;
  hook: string | null;
  /** Nur im Whiteboard: true, wenn `hook` der erste Satz bzw. die erste Zeile des Primary Text ist (kein Hook im Plan oder in der Angle-Zuordnung) */
  hookAusText?: boolean;
  headline: string | null;
  primaryText: string | null;
  /** Link-Beschreibung unter der Headline */
  beschreibung?: string | null;
  /**
   * Gleiches Creative erkennen (Bild-Hash, Video-ID oder Beitrags-ID): gleiche Werte heißen gleiches Creative, z. B. im
   * ABO-Test über viele Ad Sets. Nur Buchstaben, Ziffern und `_ . ~ : -`, damit `ck:<creativeKey>` ein gültiger
   * Whiteboard-Schlüssel ist.
   */
  creativeKey?: string | null;
  cta: string | null;
  zielseite: Zielseite | null;
  utm: string | null;
  vorbild: { id: string; url: string; seite: string } | null;
  meta: { adId: string; effectiveStatus: string | null; linkUrl: string | null; urlTags: string | null; createdTime: string | null } | null;
  zahlen: Zahlen | null;
  /** Ganze Laufzeit der Anzeige (alle Tage mit Spend), unabhängig vom Zeitraum der Seite; für A/B-Tests */
  leben?: AnzeigeLeben | null;
  /** Facebook-Seite (Absender), unter der die Anzeige läuft; name null, wenn Meta ihn nicht liefert */
  seite?: { id: string; name: string | null } | null;
}

export interface AnzeigeLeben {
  von: string | null;
  bis: string | null;
  spend: number;
  impressions: number;
  linkClicks: number;
  kaeufe: number;
  umsatz: number;
}

export interface Abweichung {
  schluessel: EinstellungSchluessel;
  label: string;
  soll: string;
  ist: string;
}

export interface AdSetAnsicht {
  key: string;
  planId: string | null;
  name: string;
  status: BoardStatus;
  abgleich: Abgleich;
  budget: { plan: string | null; istTag: number | null; istLaufzeit: number | null };
  stufe: string | null;
  zielseite: Zielseite | null;
  leerText: string | null;
  meta: {
    adsetId: string;
    effectiveStatus: string | null;
    optimizationGoal: string | null;
    event: string | null;
    bidStrategy: string | null;
    attribution: string | null; // „7 Tage Klick, 1 Tag View“
    targetingKurz: string | null; // „US, 60+, broad, 2 Ausschlüsse“
    platzierungen: string | null;
    start: string | null;
    ende: string | null;
  } | null;
  abweichungen: Abweichung[];
  zahlen: Zahlen | null;
  anzeigen: AnzeigeAnsicht[];
}

export interface KampagneAnsicht {
  key: string;
  planId: string | null;
  /** plan = steht im Plan (evtl. schon live), konto = läuft oder lief im Konto, steht aber nicht im Plan */
  quelle: "plan" | "konto";
  name: string;
  bucket: Bucket | null;
  /** aus dem Plan; Kampagnen nur im Konto haben keine */
  strecke: string | null;
  status: BoardStatus;
  abgleich: Abgleich;
  budget: { plan: string | null; istTag: number | null; istLaufzeit: number | null; ebene: "CBO" | "ABO" | null };
  zweck: string | null;
  meta: { campaignId: string; objective: string | null; effectiveStatus: string | null; bidStrategy: string | null; start: string | null; stop: string | null } | null;
  zahlen: Zahlen | null;
  adsets: AdSetAnsicht[];
}

export interface EinstellungAnsicht {
  id: string;
  schluessel: EinstellungSchluessel;
  label: string;
  text: string;
  /** passt: alle live Ad Sets erfüllen das Soll; abweichung: mindestens eins nicht; nicht_pruefbar: kein Soll oder Meta liefert es nicht; keine_live_daten: nichts live */
  status: "passt" | "abweichung" | "nicht_pruefbar" | "keine_live_daten";
  ist: { objekt: string; wert: string; passt: boolean | null }[];
}

export interface ArchivZeile {
  campaignId: string;
  name: string;
  status: string;
  von: string | null;
  bis: string | null;
  spend: number | null;
  impressions: number | null;
  linkClicks: number | null;
  kaeufeKlick: number | null;
  kaeufeView: number | null;
  cpaKlick: number | null;
  anzeigen: number;
  /** wann die Laufzeitwerte gelesen wurden; null = noch nie */
  stand: string | null;
}

/** Eine Zielseite mit Screenshot, den Anzeigen, die dorthin führen, und den Folgeschritten aus dem Plan */
export interface FunnelAnsicht {
  /** normalisierte Zielseite */
  schluessel: string;
  /** Plan-ID des Funnels, wenn im Plan gepflegt */
  planId: string | null;
  label: string;
  url: string;
  screenshotUrl: string | null;
  /** wann der automatische Screenshot aufgenommen wurde (ISO), null = noch keiner */
  screenshotStand: string | null;
  /** creativeKey wie an der Anzeige, damit sich Creatives statt Anzeigen zählen lassen */
  anzeigen: { key: string; name: string; status: BoardStatus; bildUrl: string | null; creativeKey?: string | null }[];
  kampagnen: { key: string; name: string; status: BoardStatus }[];
  /** Folgeschritte: aus dem automatischen Durchlauf (`art` gesetzt, `auto`), danach Plan-Schritte, die der Lauf nicht erreicht (z. B. Upsell nach dem Kauf) */
  schritte: { id: string; label: string; url: string | null; bildUrl: string | null; notiz: string | null; art?: FunnelSeitenArt | null; auto?: boolean }[];
  /** Letzter automatischer Durchlauf Zielseite bis Checkout, null = noch keiner */
  durchlauf: { stand: string; abbruch: string | null; ziel: string } | null;
  /** Ergebnis über die ganze Laufzeit aller Anzeigen, die hierher führen (Meta, Käufe 7 Tage Klick); null ohne Zahlen */
  leistung: FunnelLeistung | null;
}

export interface FunnelLeistung {
  /** erster und letzter Tag mit Spend */
  von: string | null;
  bis: string | null;
  spend: number;
  linkClicks: number;
  landingPageViews: number;
  addToCart: number;
  initiateCheckout: number;
  kaeufe: number;
  umsatz: number;
  /** spend / kaeufe, null ohne Kauf */
  cpa: number | null;
}

export type FunnelSeitenArt = "presale" | "pdp" | "kollektion" | "startseite" | "warenkorb" | "checkout" | "sonstige";

/** Gespeichertes Ergebnis eines Durchlaufs (BoardBild `durchlauf-json:<schluessel>`) */
export interface FunnelDurchlauf {
  schluessel: string;
  stand: string;
  schritte: { art: FunnelSeitenArt; label: string; url: string | null; bildId: string }[];
  abbruch: string | null;
}

export interface BoardAnsicht {
  client: { id: string; name: string; waehrung: string | null; kontoName: string | null; kontoId: string | null };
  meta: { verbunden: boolean; letzterImport: string | null; importStatus: string | null; importFehler: string | null };
  plan: { version: number; geaendertAm: string | null; geaendertVon: string | null; dokument: PlanDokument };
  /** Zeitraum der Zahlen je Kampagne, Ad Set, Anzeige */
  zeitraum: { von: string; bis: string; art: "7" | "28" | "seit_start" };
  kopf: {
    tagesbudgetPlan: Betrag | null;
    /** Summe der Tagesbudgets aller aktiven Kampagnen (CBO) und Ad Sets (ABO), Kontowährung */
    tagesbudgetLive: number | null;
    zielCpa: Betrag | null;
    zielCpaUpsell: Betrag | null;
    altCpaPlan: Betrag | null;
    /** aus dem Archiv gerechnet: Summe Spend / Summe Käufe (Klick) über alle beendeten Kampagnen */
    altCpaArchiv: number | null;
  };
  phasen: Phase[];
  kampagnen: KampagneAnsicht[];
  einstellungen: EinstellungAnsicht[];
  checkliste: Checkpunkt[];
  archiv: ArchivZeile[];
  vorbilder: Vorbild[];
  /** Zielseiten aller Anzeigen (live, pausiert, geplant, Vergangenheit), meiste Anzeigen zuerst */
  funnels: FunnelAnsicht[];
  zaehler: { live: number; pausiert: number; geplant: number; entwurf: number; archiviert: number; vorbilder: number };
}

/** PUT /api/clients/[id]/kampagnen-board/plan */
export interface PlanSpeichernAnfrage {
  version: number;
  dokument: PlanDokument;
}
/** Antwort 200 { version } oder 409 { error, aktuelleVersion } */

/** POST /api/clients/[id]/kampagnen-board/funnel/screenshot { url } → { bildId, url, stand }: Handy-Screenshot der Seite (390 px breit) */
export interface ScreenshotAntwort {
  bildId: string;
  url: string;
  stand: string;
}

