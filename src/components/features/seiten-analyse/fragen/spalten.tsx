"use client";

/**
 * SEITEN-ANALYSE · Spalten, die mehrere Tabellen teilen: Sitzungen, die sechs Schritte je Besuch einer Seite mit
 * Kaufknopf, Absprung, Scrolltiefe, Dauer. Quote oben, Sitzungen darunter, nicht gemessen bleibt leer. Hat die
 * Einstiegsseite keinen Kaufknopf, steht über den Schritten der Vermerk (`ohneKaufknopfErsatz`).
 */

import { FUNNEL_SCHRITT_LABEL, ohneKaufknopf, quoteWert, schrittWert, type SeitenKennzahlen } from "@/types/seiten-funnel";
import { adresseText, seitenIdentitaet } from "@/lib/seiten-identitaet";
import type { AnalyseFilter, SeitenAnalyseAnsicht, SeitenIdentitaet } from "@/types/seiten-analyse";
import { QUOTEN_SCHRITTE, anzahl, prozent, scrollTiefe, sekunden } from "../../kampagnen-board/seiten-funnel/daten";
import { OHNE_KAUFKNOPF_TEXT, SCHRITT_KURZ } from "../../kampagnen-board/seiten-funnel/teile";
import { quoteMitAnzahl, type Spalte } from "../teile";

export interface FragenKontext {
  d: SeitenAnalyseAnsicht;
  /** Teil des Filters setzen: eine Zielseite öffnet ihren Steckbrief, eine Anzeige grenzt auf ihre Sitzungen ein */
  onFilter: (teil: Partial<AnalyseFilter>) => void;
  /** Ebene der Überschriften, 3 im Steckbrief unter einem Abschnitt */
  ebene?: 2 | 3;
}

/** Beschriftung am Namen einer Seite: der Klick öffnet ihren Steckbrief */
export const SEITE_OEFFNEN = "Steckbrief dieser Seite öffnen";

/** Zweite Zeile unter dem Namen einer Seite: Seitenart und Adresse */
export function seiteUnter(s: Pick<SeitenIdentitaet, "artLabel" | "host" | "pfad" | "view">): string {
  return `${s.artLabel} · ${adresseText(s)}`;
}

/** Identität einer Zielseite aus der Übersicht, sonst aus dem Schlüssel gebaut */
export function seiteVon(d: SeitenAnalyseAnsicht, key: string): SeitenIdentitaet {
  return d.seiten?.zeilen.find((z) => z.seite === key)?.seiteInfo ?? d.auswahl.seiten.find((z) => z.key === key)?.seiteInfo ?? seitenIdentitaet(key);
}

export function sitzungenSpalte<T extends { sitzungen: number }>(): Spalte<T> {
  return { id: "sitzungen", kopf: "Sitzungen", sortWert: (z) => z.sitzungen, zelle: (z) => anzahl(z.sitzungen) };
}

export function schrittSpalten<T extends SeitenKennzahlen>(): Spalte<T>[] {
  return QUOTEN_SCHRITTE.map((s) => ({
    id: s,
    kopf: SCHRITT_KURZ[s],
    titel: `${FUNNEL_SCHRITT_LABEL[s]}: Quote je Besuch einer Seite mit Kaufknopf, darunter die Sitzungen`,
    sortWert: (z: T) => quoteWert(z, s),
    zelle: (z: T) => quoteMitAnzahl(quoteWert(z, s), schrittWert(z, s)),
  }));
}

/** Für `DatenTabelle.ersatz`: Vermerk statt der Quoten, wenn die Einstiegsseite keinen Kaufknopf hat */
export function ohneKaufknopfErsatz<T extends SeitenKennzahlen>(z: T): { von: string; bis: string; text: string } | null {
  return ohneKaufknopf(z) ? { von: QUOTEN_SCHRITTE[0], bis: QUOTEN_SCHRITTE[QUOTEN_SCHRITTE.length - 1], text: OHNE_KAUFKNOPF_TEXT } : null;
}

export function verhaltenSpalten<T extends SeitenKennzahlen>(mitDauer = true): Spalte<T>[] {
  const spalten: Spalte<T>[] = [
    { id: "absprung", kopf: "Absprung", titel: "Anteil der Sitzungen mit genau einem Seitenaufruf", sortWert: (z) => z.absprung, zelle: (z) => prozent(z.absprung) },
    { id: "scroll", kopf: "Scrolltiefe", titel: "Median der größten Scrolltiefe auf der Einstiegsseite", sortWert: (z) => z.scrollMedian, zelle: (z) => scrollTiefe(z.scrollMedian) },
  ];
  if (mitDauer) spalten.push({ id: "dauer", kopf: "Dauer", titel: "Median der Sitzungsdauer", sortWert: (z) => z.dauerMedian, zelle: (z) => sekunden(z.dauerMedian) });
  return spalten;
}

/** Sprechender Name einer Zielseite */
export function seitenName(d: SeitenAnalyseAnsicht, key: string): string {
  return seiteVon(d, key).name;
}
