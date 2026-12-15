/**
 * ANGLE-ANALYSE · welcher Angle trägt im gewählten Zeitraum (Angle-Bilanz, erste Ansicht).
 *
 * Ein Angle ist die Geschichte, die ein tiefes Verlangen des Avatars auslöst: er trifft ein Bedürfnis, einen
 * Schmerzpunkt oder eine emotionale Unsicherheit (Definition 29.09.2026, deckt sich mit Pain-Diving: erst das
 * Mass Desire als „Ich will …“, dann der Angle als Moment, in dem es dem Avatar klar wird). Ein sachliches Argument
 * („günstiger“, „im Labor gemessen“) ist nur der Beleg, nicht der Angle. Er ist NICHT Hook (erste Sekunden), Format
 * (Video, Bild) oder Angebot. Diese Seite beurteilt nur den Angle: alle Anzeigen eines Angles werden zusammengezählt.
 * Hook-Rate und Hold-Rate beurteilen Einstieg und Umsetzung und gehören deshalb NICHT ins Urteil über den Angle;
 * sie erscheinen hier nicht.
 *
 * Quellen: Meta Insights je Anzeige (live, nur GET, 7 Tage nach Klick), DB2 aus den gespeicherten Tagesreports
 * (nur für Tage, an denen ein Report existiert), Zuordnung aus `AnzeigenAngle`, Katalog aus `AngleKatalogEintrag`,
 * Grenzen aus dem Kostenmodell (`TagesreportSettings`: cpaSkalieren, cpaHalten, cpaBreakEven).
 * Nichts wird geschätzt oder hochgerechnet: fehlende Werte sind null.
 */

export const ANALYSE_ZEITRAEUME = [7, 14, 30, 90] as const;
export type AnalyseZeitraum = (typeof ANALYSE_ZEITRAEUME)[number];

/** Urteil gibt es erst, wenn der Angle mindestens so viel ausgegeben hat: Faktor × Break-even-CPA. */
export const URTEIL_FAKTOR = 3;
/** Verlierer ist ein Angle erst, wenn mindestens so viele Anzeigen mit Ausgaben gelaufen sind. */
export const VERLIERER_MIN_ANZEIGEN = 2;
/** Gewinner braucht mindestens so viele Käufe. */
export const GEWINNER_MIN_KAEUFE = 3;
/**
 * Abstand, ab dem eine Funnel-Stufe als auffällig gilt: mindestens so weit unter dem Vergleichswert (0.25 = 25 %).
 * Verglichen wird NIE über Funnel-Stufen hinweg (Vorgabe 18.09. und 29.09.2026): Bottom-of-Funnel-Anzeigen holen
 * wenige, teure, qualifizierte Klicks und kaufen öfter, das ist die Bauart und kein Befund.
 */
export const SIGNAL_ABSTAND = 0.25;
/** @deprecated alter Name, gleiche Zahl */
export const SIGNAL_VORSPRUNG = SIGNAL_ABSTAND;
/** Ein Vergleichswert braucht mindestens so viele Vergleichspartner (Median), sonst gibt es kein Signal. */
export const VERGLEICH_MIN = 3;
/** Warenkorb-Abbruch wird erst ab so vielen Warenkörben beurteilt. */
export const WARENKORB_MIN = 10;

/** TOF kalt, MOF warm, BOF kaufbereit oder Retargeting. `gemischt` nur auf Angle-Ebene, wenn keine Stufe 60 % der Ausgaben trägt. */
export type FunnelStufe = "TOF" | "MOF" | "BOF";
/** matrix = Creative-Matrix (von Hand oder Regel), namen = aus Kampagne, Gruppe, Anzeige, angebot = reine Angebots-Anzeige */
export type StufeQuelle = "matrix" | "namen" | "angebot";

/**
 * gewinner     Urteilsschwelle erreicht, CPA ≤ cpaHalten, genug Käufe
 * knapp        Urteilsschwelle erreicht, CPA ≤ cpaBreakEven
 * verlierer    Urteilsschwelle erreicht, CPA über Break-even (oder kein Kauf), mindestens 2 Anzeigen
 * zu_frueh     Urteilsschwelle nicht erreicht, oder erst eine Anzeige gescheitert (Umsetzung, nicht Angle)
 * ungetestet   steht im Katalog, hatte im Zeitraum keine Ausgaben
 */
export type AngleUrteil = "gewinner" | "knapp" | "verlierer" | "zu_frueh" | "ungetestet";

/** Von Hand gesetzter Status, überschreibt die Anzeige des Urteils (Urteil bleibt sichtbar). */
export type AngleStatusHand = "gewinner" | "verlierer" | "ausgereizt" | "pausiert";

/**
 * Signale neben dem Urteil, mehrere möglich. Die drei Funnel-Signale sagen, AN WELCHER STUFE es hakt, und vergleichen
 * nur Gleiches mit Gleichem; sie gelten erst ab erreichter Urteilsschwelle und CPA über Break-even:
 * anzeige_zieht_nicht   Klickrate klar unter dem Median der Angles DERSELBEN Funnel-Stufe, Kauf je Klick nicht darunter:
 *                       die Seite verkauft, die Anzeige holt zu wenige Klicks
 * seite_loest_nicht_ein Klickrate nicht unter dem Median derselben Stufe, Warenkorb je Klick klar unter dem Median der
 *                       Anzeigen mit DERSELBEN Zielseite (sonst derselben Stufe): die Seite löst das Versprechen nicht ein
 * warenkorb_bricht_ab   Kauf je Warenkorb klar unter dem Median des Kontos, bei genug Warenkörben: Warenkorb, Checkout
 *                       oder Angebot bremsen. Wichtigstes Funnel-Signal, weil es jede Anzeige dahinter betrifft
 * messung_lueckenhaft   mehr Käufe als Warenkörbe: der Warenkorb wird auf dieser Strecke nicht sauber gemessen, die
 *                       Warenkorb-Quoten sind dort nicht lesbar
 * ausreisser       Angle trägt nicht, aber genau eine Anzeige darin ist Gewinner (CPA ≤ cpaHalten, genug Käufe)
 * ermuedung        CPA gegenüber der Vorperiode um mehr als 25 % gestiegen bei mindestens gleichen Ausgaben
 * klumpen          Angle trägt mehr als 60 % der Ausgaben des Kontos
 * eine_anzeige     nur eine Anzeige mit Ausgaben: das Ergebnis sagt mehr über die Umsetzung als über den Angle
 */
export type AngleSignal =
  | "anzeige_zieht_nicht"
  | "seite_loest_nicht_ein"
  | "warenkorb_bricht_ab"
  | "messung_lueckenhaft"
  | "ausreisser"
  | "ermuedung"
  | "klumpen"
  | "eine_anzeige";

export interface AngleWerte {
  ausgaben: number;
  impressionen: number;
  linkKlicks: number;
  warenkorb: number;
  kaeufe: number;
  umsatz: number;
  /** Link-Klicks ÷ Impressionen in Prozent */
  ctr: number | null;
  /** Warenkorb ÷ Link-Klicks in Prozent */
  warenkorbJeKlick: number | null;
  /** Käufe ÷ Link-Klicks in Prozent */
  kaufrateJeKlick: number | null;
  /** Käufe ÷ Warenkörbe in Prozent. null ohne Warenkorb oder wenn es mehr Käufe als Warenkörbe gibt (Messung lückenhaft) */
  kaufJeWarenkorb: number | null;
  cpa: number | null;
  roas: number | null;
  /** DB1 der zugeordneten Bestellungen minus Ausgaben, nur aus Tagen mit Tagesreport. null ohne Report-Tage */
  db2: number | null;
  /** Tage im Zeitraum, für die ein Tagesreport vorliegt */
  db2Tage: number;
}

export interface AngleAnzeige {
  adId: string;
  name: string;
  kampagne: string;
  anzeigengruppe: string;
  vorschauBild: string | null;
  /** läuft die Anzeige gerade (effective_status ACTIVE) */
  aktiv: boolean;
  stufe: FunnelStufe | null;
  stufeQuelle: StufeQuelle | null;
  /** Zielseite ohne Tracking-Parameter (Host und Pfad, bestimmende Parameter wie view bleiben), null wenn unbekannt */
  zielseite: string | null;
  werte: AngleWerte;
  /** Urteil auf Anzeigenebene nach denselben Grenzen, ohne die Mindestzahl Anzeigen */
  urteil: Exclude<AngleUrteil, "ungetestet">;
  /** Quelle der Zuordnung, null = nicht zugeordnet */
  zuordnung: { quelle: "vorschlag" | "claude" | "manuell" | "namen"; konfidenz: number | null } | null;
}

export interface AngleZeile {
  /** Name im Katalog; `OHNE_ANGLE` für nicht zugeordnete Anzeigen */
  angle: string;
  katalogId: string | null;
  kernaussage: string | null;
  avatar: string | null;
  produkt: string | null;
  tiefe: AngleTiefe;
  statusHand: AngleStatusHand | null;
  urteil: AngleUrteil;
  /** Stufe, die mindestens 60 % der Ausgaben des Angles trägt, sonst gemischt; null, wenn keine Anzeige eine Stufe hat */
  stufe: FunnelStufe | "gemischt" | null;
  signale: AngleSignal[];
  /**
   * Je Funnel-Signal der Beleg als Satz mit beiden Zahlen und dem Vergleich, z. B. „Kauf je Warenkorb 22 % gegen
   * 40 % im Konto, bei 31 Warenkörben“. Schlüssel = Signal.
   */
  signalBelege: Partial<Record<AngleSignal, string>>;
  /** Ein Satz, warum das Urteil so ausfällt, mit den Zahlen (z. B. „331 € von 117 € Schwelle, 9 Käufe zu 37 €“) */
  begruendung: string;
  /** Anteil an den Ausgaben des Kontos im Zeitraum, 0 bis 1 */
  anteilAusgaben: number;
  anzeigenMitAusgaben: number;
  /** Anzeigen mit Urteil gewinner oder knapp ÷ Anzeigen mit erreichter Schwelle; null ohne beurteilbare Anzeige */
  trefferquote: number | null;
  werte: AngleWerte;
  /** Gleich langer Zeitraum direkt davor; null, wenn der Angle dort keine Ausgaben hatte */
  vorperiode: AngleWerte | null;
  anzeigen: AngleAnzeige[];
}

/** Was unter dem Angle liegt. Alles optional: ältere Einträge und Gruppen aus Namen haben es nicht. */
export interface AngleTiefe {
  /** Das tiefe Verlangen als „Ich will …“-Satz */
  desire: string | null;
  /** Der Schmerzpunkt, der heute wehtut */
  schmerz: string | null;
  /** Das Gefühl oder die Unsicherheit darunter */
  emotion: string | null;
  /** Der Auslöser: die Situation, in der es dem Avatar klar wird */
  moment: string | null;
  /** Woran man es in Anzeige und Zielseite sieht */
  beleg: string | null;
}
export const LEERE_TIEFE: AngleTiefe = { desire: null, schmerz: null, emotion: null, moment: null, beleg: null };

export const OHNE_ANGLE = "Ohne Angle";

/**
 * testen       kein Angle ist Gewinner
 * bestaetigen  es gibt Gewinner, sie tragen aber weniger als die Hälfte der Ausgaben
 * skalieren    Gewinner tragen mindestens die Hälfte der Ausgaben
 */
export type KontoPhase = "testen" | "bestaetigen" | "skalieren";

export type EmpfehlungArt = "iterieren" | "pruefen" | "stoppen" | "neu_testen" | "zuordnen" | "entlasten";

/** Nächster Schritt auf Angle-Ebene. Skript, Creative und Budget im Detail gehören auf andere Seiten. */
export interface AngleEmpfehlung {
  art: EmpfehlungArt;
  angle: string | null;
  /** Was zu tun ist, ein Satz */
  text: string;
  /** Beleg mit Zahlen, ein Satz */
  beleg: string;
  /** 1 = zuerst */
  rang: number;
}

export interface AngleAnalyse {
  zeitraum: { tage: AnalyseZeitraum; von: string; bis: string; vorVon: string; vorBis: string };
  waehrung: string;
  grenzen: { cpaSkalieren: number; cpaHalten: number; cpaBreakEven: number; urteilAb: number };
  phase: KontoPhase;
  /** Ein Satz, warum diese Phase, mit Zahlen */
  phaseBegruendung: string;
  /** Ausgaben des Kontos in den letzten 30 Tagen, unabhängig vom gewählten Zeitraum */
  ausgaben30: number;
  konto: AngleWerte;
  /** Vergleichswerte (Median) je Funnel-Stufe, damit die Oberfläche sie nennen kann; null = zu wenige Vergleichspartner */
  vergleich: {
    jeStufe: Partial<Record<FunnelStufe, { ctr: number | null; warenkorbJeKlick: number | null; kaufrateJeKlick: number | null; angles: number }>>;
    kaufJeWarenkorb: number | null;
  };
  zeilen: AngleZeile[];
  /** Katalog-Angles ohne Ausgaben im Zeitraum stehen auch in `zeilen` (urteil ungetestet) */
  ungetestet: number;
  gewinner: number;
  /** Anteil der Ausgaben auf Gewinner-Angles, 0 bis 1 */
  anteilAufGewinnern: number;
  /** Anteil der Ausgaben auf Anzeigen ohne Angle, 0 bis 1 */
  anteilOhneAngle: number;
  empfehlungen: AngleEmpfehlung[];
  /** Automatische Zuordnung per Claude möglich (Schlüssel hinterlegt) */
  claudeBereit: boolean;
  gelesenAm: string;
}

// ── Katalog und Zuordnung ───────────────────────────────────────────────────────────────────────────────────

export interface KatalogEintrag {
  id: string;
  name: string;
  kernaussage: string | null;
  avatar: string | null;
  produkt: string | null;
  tiefe: AngleTiefe;
  statusHand: AngleStatusHand | null;
  notiz: string | null;
  quelle: "manuell" | "claude" | "namen";
  /** Anzahl zugeordneter Anzeigen insgesamt */
  anzeigen: number;
}

export interface KatalogEingabe {
  name: string;
  kernaussage?: string | null;
  avatar?: string | null;
  produkt?: string | null;
  /** Nur gesetzte Felder werden geschrieben, fehlende bleiben, wie sie sind */
  tiefe?: Partial<AngleTiefe>;
  statusHand?: AngleStatusHand | null;
  notiz?: string | null;
}

/** Vorschlag für Katalog und Zuordnung, noch nicht gespeichert. Der Mensch bestätigt oder ändert. */
export interface ZuordnungVorschlag {
  quelle: "claude" | "namen";
  angles: { name: string; kernaussage: string | null; avatar: string | null; tiefe?: Partial<AngleTiefe>; neu: boolean }[];
  anzeigen: { adId: string; name: string; kampagne: string; angle: string; konfidenz: number | null; begruendung: string | null }[];
}

export interface ZuordnungUebernahme {
  angles: KatalogEingabe[];
  anzeigen: { adId: string; angle: string; quelle: "claude" | "namen" | "manuell"; konfidenz?: number | null }[];
}

/**
 * API (alle unter /api/clients/[id]/angle-analyse, Zugriff wie `kundeDerAgentur`):
 *   GET  ?tage=7|14|30|90[&neu=1]            → AngleAnalyse (1 h zwischengespeichert, neu=1 umgeht)
 *   GET  /katalog                            → { katalog: KatalogEintrag[] }
 *   POST /katalog           KatalogEingabe   → KatalogEintrag
 *   PUT  /katalog/[eid]     KatalogEingabe   → KatalogEintrag   (Umbenennen zieht AnzeigenAngle.angle mit)
 *   DELETE /katalog/[eid]                    → { ok: true }     (Anzeigen werden „Ohne Angle“)
 *   POST /vorschlag         { tage?: number } → ZuordnungVorschlag (Claude, sonst aus Namen; speichert nichts)
 *   POST /uebernehmen       ZuordnungUebernahme → { angles: number; anzeigen: number }
 *   PUT  /anzeige/[adId]    { angle: string | null } → { ok: true } (von Hand, null = Zuordnung entfernen)
 */
