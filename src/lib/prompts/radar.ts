/**
 * WETTBEWERBS-RADAR · Prompt und Schema für die Einordnung fremder Anzeigen (Angle, Hook, Format).
 *
 * Ein Aufruf je Stapel. Stabil (gecached): Haltung und Aufgabe. Variabel: die eigenen Angles aus dem Markenprofil
 * und die Anzeigen mit Text und, wenn vorhanden, der KnightVision-Analyse.
 */
import { z } from "zod";
import type { ClaudeSystemBlock } from "@/lib/claude";

export const EINORDNUNG_FORMATE = ["bild", "video", "karussell", "ugc", "sonstiges", "unklar"] as const;

export const EinordnungSchema = z.object({
  anzeigen: z.array(
    z.object({
      /** die id aus der Eingabe, unverändert */
      id: z.string(),
      /** Name aus der eigenen Angle-Liste, wenn der Kern passt; sonst neuer kurzer Name; „unklar“, wenn der Text nichts hergibt */
      angle: z.string(),
      /** erster Satz oder Aufhänger, höchstens 15 Wörter */
      hook: z.string(),
      format: z.enum(EINORDNUNG_FORMATE),
    }),
  ),
});
export type Einordnung = z.infer<typeof EinordnungSchema>;

export const SYSTEM_EINORDNUNG: ClaudeSystemBlock[] = [
  {
    text: `Du ordnest Meta-Anzeigen von Wettbewerbern eines E-Commerce-Shops ein. Du bekommst die Anzeigentexte (und manchmal eine Analyse mit Transkript) und die Angles, mit denen der Shop selbst arbeitet. Für jede Anzeige bestimmst du:
1. angle: der Grund, warum jemand kaufen soll, in zwei bis fünf Wörtern (zum Beispiel ein Problem, ein Versprechen, eine Situation, eine Zielgruppe). Wenn der Kern zu einem Angle aus der eigenen Liste passt, nimm genau dessen Namen, Schreibweise unverändert. Sonst einen neuen kurzen Namen im selben Stil. Wenn der Text zu dünn ist, schreib „unklar“.
2. hook: der Aufhänger, also der erste Satz oder die erste Zeile, wörtlich oder knapp umschrieben, höchstens 15 Wörter. In der Sprache der Anzeige.
3. format: bild, video, karussell, ugc (Person spricht in die Kamera), sonstiges oder unklar. Aus dem Text lässt sich das Format oft nicht sicher sagen; ohne Hinweis (Transkript, „Video“, „Swipe“) schreib „unklar“.
Regeln: Nur einordnen, was im Text steht. Nichts erfinden, keine Zahlen hinzufügen. Deutsch für angle, keine Gedankenstriche als Satzzeichen (kein „—“, kein „–“, kein „ - “), stattdessen Komma oder Doppelpunkt. Jede id aus der Eingabe genau einmal zurückgeben.`,
    cache: true,
  },
];

export function userEinordnung(input: {
  nische: string | null;
  eigeneAngles: { name: string; beschreibung: string; status: string }[];
  anzeigen: { id: string; wettbewerber: string; tage: number; texte: string[]; titel: string[]; analyse: string | null }[];
}): string {
  return [
    input.nische ? `Nische des Shops: ${input.nische}` : "Nische des Shops: unbekannt (kein Markenprofil).",
    input.eigeneAngles.length
      ? `Eigene Angles (JSON): ${JSON.stringify(input.eigeneAngles)}`
      : "Eigene Angles: keine (kein Markenprofil). Vergib neue kurze Namen.",
    `Anzeigen (JSON): ${JSON.stringify(input.anzeigen)}`,
  ].join("\n\n");
}
