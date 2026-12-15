/**
 * WETTBEWERBS-RADAR · Typen für Dienst, Routen und Oberfläche.
 */
import type { AdLibraryStatus } from "@/lib/meta-ad-library";

export type AnzeigenFormat = "bild" | "video" | "karussell" | "ugc" | "sonstiges" | "unklar";
export type AnalyseZustand = "keine" | "laeuft" | "fertig" | "fehler";

export interface AnzeigenTexte {
  bodies: string[];
  titles: string[];
  descriptions: string[];
  captions: string[];
}

export interface KnightVisionAnalyse {
  summary: string | null;
  analysis: string | null;
  transcription: string | null;
  ugc_script: string | null;
  note?: string | null;
}

export interface WettbewerberAnsicht {
  id: string;
  name: string;
  pageId: string | null;
  pageUrl: string | null;
  /** Alle Anzeigen der Seite in der Ad Library, nur mit Seiten-ID */
  libraryUrl: string | null;
  quelle: string;
  aktiv: boolean;
  notiz: string | null;
  letzteAbfrage: string | null;
  letzterFehler: string | null;
  anzeigen: number;
  aktiveAnzeigen: number;
  dauerlaeufer: number;
}

export interface WettbewerbsAnzeigeAnsicht {
  id: string;
  wettbewerberId: string;
  wettbewerber: string;
  libraryId: string;
  libraryUrl: string;
  snapshotUrl: string | null;
  seit: string | null;
  bis: string | null;
  aktiv: boolean;
  /** live gerechnet: von `seit` bis heute (aktiv) bzw. bis `bis` */
  aktivTage: number;
  dauerlaeufer: boolean;
  texte: AnzeigenTexte | null;
  /** erster Anzeigentext, gekürzt */
  auszug: string | null;
  plattformen: string[];
  quelle: "ad_library" | "link";
  erstGesehen: string;
  zuletztGesehen: string;
  analyseStatus: AnalyseZustand;
  analyse: KnightVisionAnalyse | null;
  angle: string | null;
  hook: string | null;
  format: string | null;
  /** Status des gleichnamigen Angles im Markenprofil, null wenn es ihn dort nicht gibt */
  angleImProfil: "laeuft" | "ungetestet" | "ausgereizt" | null;
  /** offener oder entschiedener Vorschlag aus dieser Anzeige */
  vorschlag: { id: string; status: string } | null;
}

export interface Luecke {
  angle: string;
  /** fehlt = nicht im Markenprofil, ungetestet = im Profil, aber nie getestet */
  grund: "fehlt" | "ungetestet";
  wettbewerber: string[];
  /** längste Laufzeit einer Anzeige mit diesem Angle */
  tage: number;
  anzeigeId: string;
}

/** Format, das Wettbewerber in Dauerläufern fahren und die eigene Brand in den letzten 90 Tagen nicht geschaltet hat */
export interface FormatLuecke {
  format: string;
  wettbewerber: string[];
  /** längste Laufzeit einer Anzeige mit diesem Format */
  tage: number;
  anzahl: number;
  anzeigeId: string;
}

export interface SeitenKandidat {
  pageId: string;
  pageName: string;
  anzeigen: number;
  dauerlaeufer: number;
  laengsteTage: number;
  beispiel: string | null;
  libraryUrl: string;
  /** über welchen Suchbegriff gefunden */
  begriffe: string[];
}

export interface KandidatenErgebnis {
  begriffe: string[];
  laender: string[];
  kandidaten: SeitenKandidat[];
  gesperrt: boolean;
  hinweis: string | null;
}

export interface RadarUebersicht {
  client: { id: string; name: string };
  laender: string[];
  dauerlaeuferTage: number;
  adLibrary: AdLibraryStatus & { hinweisLaender: string | null };
  knightvision: boolean;
  claude: boolean;
  markenprofil: boolean;
  eigeneAngles: { name: string; status: string }[];
  suchbegriffe: string[];
  wettbewerber: WettbewerberAnsicht[];
  anzeigen: WettbewerbsAnzeigeAnsicht[];
  luecken: Luecke[];
  formatLuecken: FormatLuecke[];
  /** Abgleich möglich: Markenprofil oder eigene Anzeigen mit Angle-Zuordnung vorhanden */
  abgleich: boolean;
  automatik: { analysenProWoche: number };
}

export interface RadarAktualisierung {
  wettbewerber: number;
  neu: number;
  aktiv: number;
  gesperrt: boolean;
}

export interface AnalyseVoranschlag {
  konfiguriert: boolean;
  /** Standardsatz laut /credits */
  basis: number | null;
  /** was voraussichtlich abgebucht wird (Standardsatz plus 10 Prozent bei api_plus10, aufgerundet) */
  erwartet: number | null;
  guthaben: number | null;
  reicht: boolean;
  stufe: string | null;
  hinweis: string | null;
}

/** Kleine Zusammenfassung für den Claude-Kontext des Morgenlaufs (höchstens rund 1.500 Zeichen JSON). */
export interface RadarKompakt {
  stand: string;
  /** Heuristik: aktiv seit mindestens so vielen Tagen */
  dauerlaeuferAb: number;
  dauerlaeufer: { wettbewerber: string; tage: number; angle: string | null; hook: string | null; format: string | null; kurz: string | null }[];
  eigeneAngles: { name: string; status: string }[];
  luecken: { angle: string; grund: "fehlt" | "ungetestet"; wettbewerber: string; tage: number }[];
}
