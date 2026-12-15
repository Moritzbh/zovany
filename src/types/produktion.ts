/**
 * KREIS · Produktion: Typen, die Server und Oberfläche teilen.
 *
 * Ein Vorschlag aus dem Morgenbrief wird zu einem Creative: Bild über NanoBanana, Bewegung (Video aus Startbild)
 * über KnightVision. Jeder Auftrag ist ein `ProduktionsJob`, gespeichert, bevor er abgeschickt wird.
 */

export const PRODUKTIONS_ARTEN = ["bild", "video"] as const;
export type ProduktionsArt = (typeof PRODUKTIONS_ARTEN)[number];

export const VIDEO_QUALITAETEN = ["720p", "1080p", "4K"] as const;
export type VideoQualitaet = (typeof VIDEO_QUALITAETEN)[number];

export const VIDEO_FORMATE = ["9:16", "16:9", "1:1"] as const;
export type VideoFormat = (typeof VIDEO_FORMATE)[number];

export type JobStatus = "wartet" | "laeuft" | "fertig" | "fehler";

/** Lesbare Namen der KnightVision-Videomodelle für die Oberfläche. */
export const VIDEO_MODELL_LABEL: Record<string, string> = {
  "veo-3.1-fast": "Veo 3.1 fast",
  "veo-3.1-quality": "Veo 3.1 Quality",
  "kling-v3-image-to-video": "Kling V3",
  "kling-v3-text-to-video": "Kling V3 (Text)",
  "seedance-2-direct": "Seedance 2.0",
  "seedance-2-5": "Seedance 2.5",
};

export function modellLabel(modell: string | null | undefined): string {
  if (!modell) return "";
  return VIDEO_MODELL_LABEL[modell] ?? modell;
}

export interface VideoOption {
  modell: string;
  label: string;
  /** Dauer, die geliefert und abgerechnet wird (Veo immer 8 s, Kling 5 oder 10 s) */
  dauer: number;
  credits: number;
  hinweis?: string;
}

export interface Kostenvoranschlag {
  art: ProduktionsArt;
  vorschlagId: string;
  creativeId: string | null;
  /** Hat das Creative schon ein Bild, das als Startbild dienen kann? */
  startbildDa: boolean;
  startbildUrl: string | null;
  bild: {
    /** NanoBanana-Schlüssel da (eigener oder Plattform) */
    verfuegbar: boolean;
    /** Schätzung je Bild in Cent vom Zovany-Guthaben (Plattformpreis), bei eigenem Schlüssel 0 */
    kostenCents: number;
    hinweis?: string;
  };
  video: {
    verfuegbar: boolean;
    hinweis?: string;
    anfrage: { sekunden: number; qualitaet: VideoQualitaet; format: VideoFormat } | null;
    /** Günstigste passende Modelle zuerst, nur Modelle mit Startbild */
    optionen: VideoOption[];
    guthaben: number | null;
  };
}

export interface ProduktionsAnfrage {
  art: ProduktionsArt;
  modell?: string;
  sekunden?: number;
  qualitaet?: VideoQualitaet;
  format?: VideoFormat;
  /** Credits, die der Mensch in der Oberfläche gesehen und bestätigt hat. Pflicht für Video. */
  bestaetigteCredits?: number;
}

export interface ProduktionsJobAnsicht {
  id: string;
  vorschlagId: string | null;
  creativeId: string | null;
  anbieter: string;
  art: ProduktionsArt | "analyse";
  modell: string | null;
  modellLabel: string;
  status: JobStatus;
  externeId: string | null;
  kostenCredits: number | null;
  kostenCents: number | null;
  fehler: string | null;
  /** 0 bis 100, nur solange der Anbieter rechnet */
  fortschritt: number | null;
  /** Kurzer Stand in Worten, zum Beispiel „wartet auf das Startbild“ */
  stand: string;
  sekunden: number | null;
  qualitaet: string | null;
  format: string | null;
  bildUrl: string | null;
  videoUrl: string | null;
  createdAt: string;
  fertigAt: string | null;
}

export interface ProduktionsErgebnis {
  creativeId: string;
  jobs: ProduktionsJobAnsicht[];
  message: string;
}
