/**
 * KREIS · Prompt für die Angle-Einordnung bestehender Anzeigen.
 *
 * Stabiler Teil (Regeln, Angles aus dem Markenprofil) als Cache-Blöcke, die Anzeigen als variabler Teil. Claude wählt
 * nur aus den Angles des Markenprofils oder „sonstiges“, erfindet keine neuen.
 */
import type { ClaudeSystemBlock } from "@/lib/claude";

export const SONSTIGES = "sonstiges";

export const SYSTEM_ANGLE_EINORDNUNG: ClaudeSystemBlock[] = [
  {
    text: `Du ordnest Meta-Anzeigen eines E-Commerce-Shops den Angles aus seinem Markenprofil zu. Ein Angle ist der Blickwinkel, unter dem die Anzeige das Produkt verkauft (das Problem, der Wunsch, der Anlass), nicht das Format. Regeln, ausnahmslos:
1. Angle: genau einer der Namen aus der Liste „Angles des Markenprofils“, exakt so geschrieben. Passt keiner, schreibst du „${SONSTIGES}“. Du erfindest keine neuen Angles und kombinierst keine.
2. Hook: das, was die Aufmerksamkeit holt (erste Zeile des Textes, Überschrift im Bild oder die ersten drei Sekunden), höchstens zwölf Wörter, wörtlich oder knapp in eigenen Worten.
3. Format: bild, video, karussell, ugc (eine Person spricht in die Kamera oder zeigt das Produkt wie eine Kundin) oder sonstiges.
4. Konfidenz als Zahl von 0 bis 1: 0.9 eindeutig, 0.6 wahrscheinlich, 0.3 geraten. Ohne Text und ohne Bild höchstens 0.3.
5. Begründung: ein Satz mit Bezug auf Text oder Bild der Anzeige.
6. Jede adId aus der Liste kommt genau einmal vor, keine andere.
7. Sprache: Deutsch, kurze Sätze. Keine Gedankenstriche als Satzzeichen (kein „—“, kein „–“, kein „ - “), stattdessen Komma, Punkt oder Doppelpunkt.`,
    cache: true,
  },
];

/** Die Angles des Kunden. Stabil, solange das Markenprofil gleich bleibt, deshalb als Cache-Block. */
export function angleKontext(angles: { name: string; beschreibung?: string | null; status?: string | null }[]): ClaudeSystemBlock {
  const zeilen = angles.map((a) => `- ${a.name}${a.beschreibung ? `: ${a.beschreibung}` : ""}${a.status ? ` (${a.status})` : ""}`);
  return { text: `Angles des Markenprofils:\n${zeilen.join("\n")}\n- ${SONSTIGES}: passt zu keinem der Angles oben`, cache: true };
}

export function userAngleEinordnung(anzeigen: unknown[], bilder: { nr: number; adId: string }[]): string {
  return [
    "Ordne diese Anzeigen ein. Antworte nur im vorgegebenen JSON-Schema.",
    `Anzeigen mit Texten (JSON): ${JSON.stringify(anzeigen)}`,
    bilder.length
      ? `Die angehängten Bilder in dieser Reihenfolge: ${bilder.map((b) => `Bild ${b.nr} gehört zu adId ${b.adId}`).join(", ")}. Anzeigen ohne Bild ordnest du nur nach dem Text ein.`
      : "Es hängen keine Bilder an, ordne nur nach dem Text ein.",
  ].join("\n\n");
}
