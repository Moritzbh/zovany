/**
 * VORLAGEN FÜR DEN PLAN EINES ANLASSES · Abläufe und Aufgabenlisten, die man einfügt und dann frei ändert.
 *
 * Nichts davon ist eine Regel. Jede Vorlage nennt ihre Quelle; die Zahlen darin (Tage vor dem Start) sind
 * Aussagen der Quelle oder Planungswerte, keine Messwerte. Neue Vorlage: Eintrag ergänzen, Termine relativ
 * zum Fenster des Angebots rechnen, damit sie für jeden Anlass passt.
 */
import { plusTage } from "@/config/ecom-anlaesse";

export interface VorlagenFenster {
  /** Start und Ende des Angebots, JJJJ-MM-TT */
  start: string;
  ende: string;
  /** Vorlauf des Anlasses in Tagen */
  vorlaufTage: number;
}

export interface VorlagePhase {
  name: string;
  von: string;
  bis: string;
  botschaft: string;
}

export interface VorlageAufgabe {
  text: string;
  faellig: string | null;
}

export interface AblaufVorlage {
  schluessel: string;
  name: string;
  beschreibung: string;
  quelle: string;
  phasen: (f: VorlagenFenster) => VorlagePhase[];
}

export interface AufgabenVorlage {
  schluessel: string;
  name: string;
  beschreibung: string;
  quelle: string;
  aufgaben: (f: VorlagenFenster) => VorlageAufgabe[];
}

const vor = (f: VorlagenFenster, tage: number) => plusTage(f.start, -tage);
const nach = (f: VorlagenFenster, tage: number) => plusTage(f.ende, tage);

export const ABLAUF_VORLAGEN: readonly AblaufVorlage[] = [
  {
    schluessel: "einfach",
    name: "Einfacher Ablauf",
    beschreibung: "Vorbereitung, Warm-up, Hauptphase, letzter Tag.",
    quelle: "Planungswerte, keine Messung",
    phasen: (f) => {
      const warmAb = vor(f, 7);
      const vorbAb = vor(f, f.vorlaufTage);
      const liste: VorlagePhase[] = [];
      if (vorbAb < warmAb) liste.push({ name: "Vorbereitung", von: vorbAb, bis: plusTage(warmAb, -1), botschaft: "" });
      liste.push({ name: "Warm-up", von: warmAb, bis: plusTage(f.start, -1), botschaft: "Produkt und Nutzen, noch kein Preis" });
      if (f.ende > f.start) {
        liste.push({ name: "Hauptphase", von: f.start, bis: plusTage(f.ende, -1), botschaft: "Angebot und Preis" });
        liste.push({ name: "Letzte Chance", von: f.ende, bis: f.ende, botschaft: "Endet heute" });
      } else {
        liste.push({ name: "Hauptphase", von: f.start, bis: f.start, botschaft: "Angebot und Preis, nur heute" });
      }
      return liste;
    },
  },
  {
    schluessel: "presale",
    name: "Sale-Wochenende mit Presale",
    beschreibung: "Lead Ads und Presale-Anmeldung ab zwei Wochen vorher, Presale-Tag nur für Angemeldete, dann der offene Sale.",
    quelle: "Johannes Kliesch (Snocks), Q4-Vortrag Oktober 2024",
    phasen: (f) => {
      const presale = plusTage(f.start, -1);
      const liste: VorlagePhase[] = [];
      const vorbAb = vor(f, f.vorlaufTage);
      if (vorbAb < vor(f, 15)) liste.push({ name: "Vorbereitung", von: vorbAb, bis: vor(f, 16), botschaft: "Angebot, Rabattstufen, Versandstaffel, Creatives" });
      liste.push({ name: "Aufwärmen", von: vor(f, 15), bis: vor(f, 15), botschaft: "Normale Anzeigen laufen weiter, noch kein Rabatt" });
      liste.push({ name: "Lead Ads und Presale-Anmeldung", von: vor(f, 14), bis: vor(f, 2), botschaft: "Melde dich zum Presale an, Bestandskontakte ausgeschlossen" });
      liste.push({ name: "Presale-Tag", von: presale, bis: presale, botschaft: "Shop nur für Angemeldete, ohne Werbekosten" });
      liste.push({ name: "Sale für alle", von: f.start, bis: f.ende, botschaft: "Bis zu x Prozent, Streichpreise, zwei Mails am Tag" });
      liste.push({ name: "Nachlauf", von: nach(f, 1), bis: nach(f, 3), botschaft: "Angebot zurückbauen, Ergebnis festhalten" });
      return liste;
    },
  },
  {
    schluessel: "creative-sprint",
    name: "Creative-Sprint vor dem Anlass",
    beschreibung: "Erst Winner recyceln und Statics bauen, dann testen und iterieren, dann skalieren.",
    quelle: "Sebastian Szalinski (Iron Media), Q4 Creative Guide September 2026",
    phasen: (f) => [
      { name: "Produktion", von: vor(f, f.vorlaufTage), bis: vor(f, 15), botschaft: "Winner mit Label, Statics mit Angebot, Shortform Hook, Offer, CTA" },
      { name: "Testen", von: vor(f, 14), bis: vor(f, 8), botschaft: "ABO je Batch, Hook- und Hold-Rate lesen, nach 2 bis 3 Tagen entscheiden" },
      { name: "Iterieren", von: vor(f, 7), bis: plusTage(f.start, -1), botschaft: "Hook, Lead oder Schnitt nachziehen, Zielseiten angleichen" },
      { name: "Skalieren", von: f.start, bis: f.ende, botschaft: "CBO mit Ad Set oben und unten, Mindestbudget unten" },
    ],
  },
  {
    schluessel: "langer-zeitraum",
    name: "Langer Aktionszeitraum",
    beschreibung: "Für Anlässe über mehrere Wochen, zum Beispiel Advent: Auftakt, Mitte, Endspurt.",
    quelle: "Planungswerte, keine Messung",
    phasen: (f) => {
      const tage = Math.max(1, Math.round((Date.parse(`${f.ende}T12:00:00Z`) - Date.parse(`${f.start}T12:00:00Z`)) / 86_400_000) + 1);
      const drittel = Math.max(1, Math.floor(tage / 3));
      return [
        { name: "Vorbereitung", von: vor(f, f.vorlaufTage), bis: plusTage(f.start, -1), botschaft: "" },
        { name: "Auftakt", von: f.start, bis: plusTage(f.start, drittel - 1), botschaft: "Anlass ankündigen" },
        { name: "Mitte", von: plusTage(f.start, drittel), bis: plusTage(f.start, 2 * drittel - 1), botschaft: "Bestseller und Geschenkideen" },
        { name: "Endspurt", von: plusTage(f.start, 2 * drittel), bis: f.ende, botschaft: "Letzter Bestelltag, Frist" },
      ];
    },
  },
];

export const AUFGABEN_VORLAGEN: readonly AufgabenVorlage[] = [
  {
    schluessel: "grund",
    name: "Grundausstattung",
    beschreibung: "Das Nötigste für jeden Anlass.",
    quelle: "Planungswerte, keine Messung",
    aufgaben: (f) => [
      { text: "Angebot festlegen", faellig: vor(f, f.vorlaufTage) },
      { text: "Zielseite bauen oder anpassen", faellig: vor(f, 14) },
      { text: "Creatives fertig", faellig: vor(f, 10) },
      { text: "E-Mails und Popup vorbereiten", faellig: vor(f, 7) },
      { text: "Kampagnen pausiert in Meta anlegen", faellig: vor(f, 3) },
      { text: "Gutschein, Preise und Tracking testen", faellig: vor(f, 1) },
      { text: "Angebot zurückbauen", faellig: nach(f, 1) },
    ],
  },
  {
    schluessel: "sale-wochenende",
    name: "Sale-Wochenende",
    beschreibung: "Presale, Rabattstufen, Versandstaffel, Mails, Livechat, Lieferzeit.",
    quelle: "Johannes Kliesch (Snocks), Q4-Vortrag Oktober 2024",
    aufgaben: (f) => [
      { text: "Rabattstufen je Produkt nach Bestand und Abverkauf festlegen, Bestseller nie auf die höchste Stufe", faellig: vor(f, f.vorlaufTage) },
      { text: "Versandstaffel für den Sale festlegen (kleiner Warenkorb zahlt Versand)", faellig: vor(f, 21) },
      { text: "Streichpreise statt Rabattcodes einrichten, Codefeld am Sale deaktivieren", faellig: vor(f, 14) },
      { text: "Presale-Anmeldung per Mail starten (Tag in Klaviyo, Passwortseite oder Locksmith)", faellig: vor(f, 14) },
      { text: "Lead Ads starten, Bestandskontakte ausschließen, Kosten je Lead beobachten", faellig: vor(f, 14) },
      { text: "Mails planen: zwei am Tag, Käufer ausschließen, bestes Angebot nennen", faellig: vor(f, 7) },
      { text: "Livechat-Schichten fürs Wochenende einteilen, Tech in den ersten Stunden dabei", faellig: vor(f, 5) },
      { text: "Angezeigte Lieferzeit kurz halten oder ausblenden", faellig: vor(f, 2) },
      { text: "Presale-Passwort verschicken", faellig: plusTage(f.start, -1) },
      { text: "Rabattcode-Seiten und Partnerrabatte prüfen, damit nichts unter dem Angebot liegt", faellig: plusTage(f.start, -1) },
      { text: "Wert je gesammelter E-Mail ausrechnen (Umsatz der Leads geteilt durch Leads)", faellig: nach(f, 3) },
    ],
  },
  {
    schluessel: "creatives",
    name: "Creatives und Kampagnen",
    beschreibung: "Winner recyceln, Statics, Kongruenz, Iteration, Setup.",
    quelle: "Sebastian Szalinski (Iron Media), Q4 Creative Guide September 2026",
    aufgaben: (f) => [
      { text: "Winner der letzten 90 Tage mit Anlass-Label neu einreichen (Sticker, Timer, neuer CTA)", faellig: vor(f, 14) },
      { text: "Statics mit Angebot in der Headline bauen, Anteil am Mix hochfahren", faellig: vor(f, 12) },
      { text: "Shortform 10 bis 30 Sekunden: Hook, Offer, CTA", faellig: vor(f, 12) },
      { text: "Zielseiten angleichen: Sale-Grund, Frist, Knappheit, Garantie sichtbar", faellig: vor(f, 10) },
      { text: "Testkampagne ABO mit Batch starten", faellig: vor(f, 10) },
      { text: "Hook- und Hold-Rate lesen, schwache Hooks und Leads nachziehen", faellig: vor(f, 7) },
      { text: "Scaling-CBO mit Ad Set oben (Video) und unten (Statics), Mindestbudget unten setzen", faellig: vor(f, 2) },
      { text: "Am ersten Tag stündlich Spend-Verteilung und Kongruenz prüfen", faellig: f.start },
    ],
  },
];

export const ablaufVorlage = (schluessel: string) => ABLAUF_VORLAGEN.find((v) => v.schluessel === schluessel) ?? null;
export const aufgabenVorlage = (schluessel: string) => AUFGABEN_VORLAGEN.find((v) => v.schluessel === schluessel) ?? null;
