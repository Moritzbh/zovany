/**
 * Jede Seite bekommt die Fläche, die zu ihrer Aufgabe passt.
 * daten:   überwachen und vergleichen (dicht, Monospace-Zahlen, Farbe nur für Ausnahmen)
 * galerie: wiedererkennen und mit Creatives arbeiten (neutrales Grau, Bilder groß)
 * papier:  entscheiden, lesen, einrichten (warm, Lesetext, eine Sache zur Zeit)
 * Hell und Dunkel wählt der Nutzer oben, die Fläche bleibt je Seite gleich.
 */
export type Flaeche = "daten" | "galerie" | "papier";

const ROUTEN: [string, Flaeche][] = [
  ["/tagesreport", "daten"],
  ["/profitabilitaet", "daten"],
  ["/angles", "daten"],
  ["/seiten-analyse", "daten"],
  ["/creatives", "galerie"],
  ["/historie", "galerie"],
  ["/radar", "galerie"],
  ["/kampagnen-board", "galerie"],
  ["/morgenbrief", "papier"],
  ["/testrunden", "papier"],
  ["/event-kalender", "papier"],
  ["/brand", "papier"],
];

export function flaecheFuer(pfad: string): Flaeche {
  const t = ROUTEN.find(([p]) => pfad === p || pfad.startsWith(p + "/"));
  return t ? t[1] : "papier";
}

/** Seiten, die auf ihrer Fläche einen rein weißen Grund bekommen (Kampagnen-Board: Creatives und Seiten-Screenshots tragen die Farbe) */
const WEISS = ["/kampagnen-board"];

export function weissFuer(pfad: string): boolean {
  return WEISS.some((p) => pfad === p || pfad.startsWith(p + "/"));
}
