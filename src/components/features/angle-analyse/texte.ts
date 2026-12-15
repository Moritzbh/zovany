/**
 * Angle-Analyse: Bezeichnungen und Zahlenformat. Alle Texte der Seite stehen hier an einer Stelle,
 * damit Urteil, Signal und Empfehlung überall gleich heißen.
 */

import type { AngleSignal, AngleStatusHand, AngleUrteil, EmpfehlungArt, FunnelStufe, KontoPhase } from "@/types/angle-analyse";

export const URTEIL_TEXT: Record<AngleUrteil, string> = {
  gewinner: "Gewinner",
  knapp: "Knapp",
  verlierer: "Verlierer",
  zu_frueh: "Zu früh",
  ungetestet: "Ungetestet",
};

export const STATUS_TEXT: Record<AngleStatusHand, string> = {
  gewinner: "Gewinner",
  verlierer: "Verlierer",
  ausgereizt: "Ausgereizt",
  pausiert: "Pausiert",
};

export const STATUS_WERTE: AngleStatusHand[] = ["gewinner", "verlierer", "ausgereizt", "pausiert"];

export const SIGNAL_TEXT: Record<AngleSignal, { kurz: string; lang: string }> = {
  ausreisser: { kurz: "Ausreißer", lang: "Der Angle trägt nicht, aber genau eine Anzeige darin ist Gewinner." },
  warenkorb_bricht_ab: {
    kurz: "Warenkorb bricht ab",
    lang: "Von den gefüllten Warenkörben wird klar weniger gekauft als im Vergleich. Warenkorb, Checkout oder Angebot bremsen, und das trifft jede Anzeige dahinter.",
  },
  seite_loest_nicht_ein: {
    kurz: "Seite löst nicht ein",
    lang: "Die Anzeige holt so viele Klicks wie andere Angles derselben Funnel-Stufe, aber klar weniger davon legen in den Warenkorb. Prüf die Zielseite.",
  },
  anzeige_zieht_nicht: {
    kurz: "Anzeige holt zu wenige Klicks",
    lang: "Die Klickrate liegt klar unter den Angles derselben Funnel-Stufe, die Kaufrate je Klick hält. Wer klickt, kauft: teste neue Einstiege und Motive.",
  },
  messung_lueckenhaft: {
    kurz: "Warenkorb nicht sauber gemessen",
    lang: "Es gibt mehr Käufe als Warenkörbe. Die Warenkorb-Quoten dieses Angles kannst du deshalb nicht lesen.",
  },
  ermuedung: { kurz: "Ermüdung", lang: "Der CPA ist gegenüber der Vorperiode um mehr als 25 % gestiegen, bei mindestens gleichen Ausgaben." },
  klumpen: { kurz: "Klumpen", lang: "Der Angle trägt mehr als 60 % der Ausgaben des Kontos." },
  eine_anzeige: { kurz: "Nur eine Anzeige", lang: "Nur eine Anzeige hatte Ausgaben. Das Ergebnis sagt mehr über die Umsetzung als über den Angle." },
};

/** Signale, die einen eigenen Beleg-Satz mit Zahlen tragen (`signalBelege`) */
export const FUNNEL_SIGNALE: AngleSignal[] = ["warenkorb_bricht_ab", "seite_loest_nicht_ein", "anzeige_zieht_nicht", "messung_lueckenhaft"];

/** Reihenfolge der Anzeige: der Warenkorb-Abbruch zuerst, dann die übrigen Funnel-Signale, dann der Rest */
export function signaleGeordnet(signale: AngleSignal[]): AngleSignal[] {
  const rang = (s: AngleSignal) => {
    const i = FUNNEL_SIGNALE.indexOf(s);
    return i === -1 ? FUNNEL_SIGNALE.length : i;
  };
  return [...signale].sort((a, b) => rang(a) - rang(b));
}

export const STUFE_TEXT: Record<FunnelStufe | "gemischt", string> = {
  TOF: "Top of Funnel",
  MOF: "Mitte des Funnels",
  BOF: "Bottom of Funnel",
  gemischt: "gemischt",
};

export const ART_TEXT: Record<EmpfehlungArt, string> = {
  iterieren: "Iterieren",
  pruefen: "Prüfen",
  stoppen: "Stoppen",
  neu_testen: "Neu testen",
  zuordnen: "Zuordnen",
  entlasten: "Entlasten",
};

export const PHASE_TEXT: Record<KontoPhase, string> = {
  testen: "Testphase",
  bestaetigen: "Gewinner bestätigen",
  skalieren: "Skalierung",
};

/** Farbe nur am Urteil: Gewinner grün, Verlierer rot, alles andere neutral */
export function urteilFarbe(u: AngleUrteil | AngleStatusHand): string {
  if (u === "gewinner") return "text-emerald-700";
  if (u === "verlierer") return "text-red-600";
  return "text-slate-600";
}

/** Wert, der schon in Prozent vorliegt (2.4 = 2,4 %) */
export function prozent(x: number | null | undefined, stellen = 1): string {
  return x === null || x === undefined ? "·" : `${x.toFixed(stellen).replace(".", ",")} %`;
}

/** Veränderung des CPA gegenüber der Vorperiode. Farbe nur, wenn die Änderung größer als 25 % ist. */
export function cpaTrend(jetzt: number | null, vorher: number | null | undefined): "gut" | "schlecht" | "neutral" {
  if (jetzt === null || vorher === null || vorher === undefined || vorher <= 0) return "neutral";
  const aenderung = (jetzt - vorher) / vorher;
  if (aenderung > 0.25) return "schlecht";
  if (aenderung < -0.25) return "gut";
  return "neutral";
}

/** Auswahlfeld im Stil der Eingabefelder */
export const AUSWAHL =
  "h-9 w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 text-[13px] text-slate-900 outline-none transition-colors motion-reduce:transition-none focus-visible:border-slate-400 focus-visible:ring-2 focus-visible:ring-slate-200 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400";

export const TEXTLINK =
  "rounded-sm font-medium text-slate-900 underline underline-offset-4 hover:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300";
