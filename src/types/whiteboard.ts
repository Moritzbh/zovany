/**
 * WHITEBOARD zum Kampagnen-Board: freie Fläche wie in Miro.
 *
 * Bereiche (Pastellflächen mit schwarzem Rand): Zur Freigabe, Live im Konto, Geplant, Ideen, Inspiration.
 * Karten: Kampagnen (aus der BoardAnsicht, live und geplant), Vorbilder (Inspiration), fertige Creatives zur
 * Freigabe, freie Ideen- und Notiz-Zettel. Jede Karte hat einen Kommentar-Faden.
 *
 * Verschieben ändert nur die Position (`BoardKarte`), nie den Status. Status ändern ausdrücklich Knöpfe:
 * Freigeben / Änderung anfragen (bestehende Routen `/api/creatives/[id]/approve` und `/request-changes`),
 * Idee planen (legt einen Entwurf im Plan an), Vorbild übernehmen (bestehende Plan-Logik).
 */

import { z } from "zod";
import type { BoardAnsicht, KampagneAnsicht } from "@/types/kampagnen-board";

export const BEREICHE = ["freigabe", "live", "geplant", "funnel", "vergangenheit", "ideen", "inspiration"] as const;
export type Bereich = (typeof BEREICHE)[number];

/** Farben aus dem Miro-Stil (Memory feedback_miro_style): Pastell, Rand #1a1a1a. */
export const BEREICH_STIL: Record<Bereich, { titel: string; flaeche: string; karte: string }> = {
  freigabe: { titel: "Zur Freigabe", flaeche: "#fed7aa", karte: "#fff7ed" },
  live: { titel: "Live im Konto", flaeche: "#adf0c7", karte: "#ecfdf3" },
  geplant: { titel: "Geplant", flaeche: "#c6dcff", karte: "#eff6ff" },
  funnel: { titel: "Funnel", flaeche: "#ccfbf1", karte: "#f0fdfa" },
  vergangenheit: { titel: "Vergangenheit", flaeche: "#e5e7eb", karte: "#f3f4f6" },
  ideen: { titel: "Ideen", flaeche: "#fff6b6", karte: "#fffbe0" },
  inspiration: { titel: "Inspiration", flaeche: "#e9d8fd", karte: "#f7f0ff" },
};
export const RAND = "#1a1a1a";

export const KARTEN_TYPEN = ["bereich", "idee", "notiz", "kampagne", "vorbild", "creative"] as const;
export type KartenTyp = (typeof KARTEN_TYPEN)[number];

/** Inhalt freier Karten (idee, notiz) */
export const ZettelInhaltSchema = z.object({
  titel: z.string().max(200).default(""),
  text: z.string().max(4000).default(""),
  angle: z.string().max(200).optional(),
  hook: z.string().max(400).optional(),
  /**
   * Nur vom Server gesetzt (Idee planen): wohin die Idee im Plan gewandert ist. Beim Speichern der Karten zählt immer der
   * gespeicherte Wert, ein mitgeschickter wird ignoriert.
   */
  geplantAls: z
    .object({ anzeigeId: z.string(), adsetId: z.string(), kampagneId: z.string(), kennung: z.string(), am: z.string() })
    .optional(),
});
export type ZettelInhalt = z.infer<typeof ZettelInhaltSchema>;

/** Gespeicherte Position (und bei idee/notiz der Inhalt) */
export const KartePositionSchema = z.object({
  /** bereich:<name> | idee:<id> | notiz:<id> | plan-k:<id> | meta-k:<id> | vorbild:<id> | creative:<id> */
  schluessel: z.string().min(3).max(200),
  typ: z.enum(KARTEN_TYPEN),
  x: z.number().finite(),
  y: z.number().finite(),
  breite: z.number().positive().nullable().optional(),
  hoehe: z.number().positive().nullable().optional(),
  farbe: z.string().max(20).nullable().optional(),
  inhalt: ZettelInhaltSchema.nullable().optional(),
});
export type KartePosition = z.infer<typeof KartePositionSchema>;

/** PUT /api/clients/[id]/whiteboard/karten: Positionen und Zettel speichern (Upsert je schluessel) */
export const KartenSpeichernSchema = z.object({ karten: z.array(KartePositionSchema).max(500) });
export type KartenSpeichern = z.infer<typeof KartenSpeichernSchema>;

/** Fertiges Creative, das auf Freigabe wartet (oder zurückgestellt ist) */
export interface CreativeKarte {
  id: string;
  name: string;
  mediaType: "image" | "video";
  bildUrl: string | null;
  videoUrl: string | null;
  headline: string;
  primaryText: string;
  /** Link-Beschreibung unter der Headline, null wenn leer */
  beschreibung?: string | null;
  cta: string;
  zielUrl: string | null;
  lifecycleStatus: string;
  /** not_requested | pending_client | approved | changes_requested | … */
  approvalStatus: string;
  uploadStatus: string;
  /** Herkunft, wenn das Creative aus einem Morgenbrief-Vorschlag produziert wurde */
  vorschlag: { id: string; titel: string } | null;
  angle: string | null;
  /** Hook aus dem Vorschlag, sonst der erste Satz bzw. die erste Zeile des Primary Text */
  hook?: string | null;
  /** true, wenn `hook` aus dem Primary Text genommen ist */
  hookAusText?: boolean;
  createdAt: string;
}

export interface KommentarAnsicht {
  id: string;
  schluessel: string;
  text: string;
  autorName: string | null;
  eigener: boolean;
  erledigt: boolean;
  createdAt: string;
}

export interface WhiteboardAnsicht {
  /** Die bekannte Board-Ansicht (Kampagnen live und geplant, Vorbilder, Kopfzahlen …) */
  board: BoardAnsicht;
  /** Beendete Kampagnen im Konto mit voller Struktur (Ad Sets, Anzeigen mit Creative, Hook, Headline, Text), neueste zuerst */
  vergangenheit: KampagneAnsicht[];
  /** Bewertungen je Anzeigen-Schlüssel und Aspekt */
  bewertungen: Record<string, Partial<Record<BewertungAspekt, BewertungSumme>>>;
  /** Creatives zur Freigabe: Entwürfe mit Bild oder Video, noch nicht freigegeben, nicht hochgeladen */
  freigaben: CreativeKarte[];
  /** Gespeicherte Positionen und Zettel; Elemente ohne Eintrag platziert die Oberfläche automatisch */
  karten: KartePosition[];
  /** Kommentar-Zähler je schluessel */
  kommentare: Record<string, { offen: number; gesamt: number }>;
  /** Freigeben lädt das Creative als pausierte Anzeige zu Meta hoch (Execution Queue), wenn eine Meta-Verbindung aktiv ist */
  freigabeLaedtHoch: boolean;
}

/** POST /api/clients/[id]/whiteboard/kommentare */
export const KommentarNeuSchema = z.object({ schluessel: z.string().min(3).max(200), text: z.string().trim().min(1).max(4000) });
/** PATCH /api/clients/[id]/whiteboard/kommentare/[kid] */
export const KommentarAendernSchema = z.object({ erledigt: z.boolean().optional(), text: z.string().trim().min(1).max(4000).optional() });

/** POST /api/clients/[id]/whiteboard/ideen/[schluessel]/planen: legt aus einem Ideen-Zettel einen Entwurf im Plan an */
export const IdeePlanenSchema = z.object({
  /** In welches Ad Set (Plan-ID) die Anzeige als Entwurf soll; ohne Angabe eine neue Entwurfs-Kampagne mit einem Ad Set */
  adsetId: z.string().nullable().optional(),
  kennung: z.string().trim().min(1).max(40),
  version: z.number().int(),
});

// ─────────────── Bewertungen (Board ist zum Bewerten da, nicht für Zahlen) ───────────────

export const BEWERTUNG_ASPEKTE = ["creative", "hook"] as const;
export type BewertungAspekt = (typeof BEWERTUNG_ASPEKTE)[number];
/** 1 schwach, 2 okay, 3 stark */
export const BEWERTUNG_STUFEN = { 1: "schwach", 2: "okay", 3: "stark" } as const;

export interface BewertungSumme {
  /** Durchschnitt 1 bis 3, null ohne Bewertung */
  schnitt: number | null;
  anzahl: number;
  verteilung: { stark: number; okay: number; schwach: number };
  /** eigene Bewertung des angemeldeten Nutzers */
  eigene: 1 | 2 | 3 | null;
  eigeneNotiz: string | null;
  /** Notizen aller Bewertenden, neueste zuerst */
  notizen: { autorName: string | null; wert: 1 | 2 | 3; notiz: string }[];
}

/** PUT /api/clients/[id]/whiteboard/bewertungen: eigene Bewertung setzen; wert null löscht sie. Antwort { bewertung: BewertungSumme } */
export const BewertungSetzenSchema = z.object({
  /** Anzeigen-Schlüssel: plan-a:<id> | meta-a:<id> | creative:<id> | vorbild:<id> | ck:<creativeKey> (Creative über alle Anzeigen) */
  schluessel: z.string().min(3).max(200),
  aspekt: z.enum(BEWERTUNG_ASPEKTE),
  wert: z.union([z.literal(1), z.literal(2), z.literal(3)]).nullable(),
  notiz: z.string().trim().max(1000).optional(),
});
export type BewertungSetzen = z.infer<typeof BewertungSetzenSchema>;

/** POST /api/clients/[id]/whiteboard/freigaben: mehrere Creatives auf einmal freigeben. Antwort { ergebnisse: { id, ok, fehler? }[] } */
export const SammelFreigabeSchema = z.object({ creativeIds: z.array(z.string()).min(1).max(30) });

