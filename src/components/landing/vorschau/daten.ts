/**
 * Beispieldaten der Vorschau. Die Brand ist erfunden (Domain auf .example), die Zahlen rechnen in sich:
 * DB1 je Bestellung 32,50 €, daraus Break-even-CPA 32,50 € und DB2 = Käufe × 32,50 € minus Spend.
 */
import type { Sprache } from "./sprache";

export const BRAND = { name: "Nordhain", kuerzel: "N", domain: "nordhain.example" };

export type Ton = "moos" | "nacht" | "sand" | "beere" | "hell" | "rost";

type Zweisprachig = Record<Sprache, string>;

export type Anzeige = {
  kennung: string;
  /** Echtes Bild unter public/vorschau/<kennung>.jpg (Hochformat 4:5). Ohne Datei zeigt die Kachel Hook und Farbe. */
  bild?: boolean;
  hook: Zweisprachig;
  zeile: Zweisprachig;
  ton: Ton;
  video?: boolean;
  angle: keyof typeof ANGLE_NAMEN;
};

export const PRODUKT: Zweisprachig = { de: "Abendruhe", en: "Evening Calm" };

export const ANGLE_NAMEN = {
  schlafen: { de: "Endlich durchschlafen", en: "Finally sleep through" },
  ritual: { de: "Abendritual statt Handy", en: "Evening ritual, not phone" },
  melatonin: { de: "Ohne Melatonin", en: "No melatonin" },
  geschenk: { de: "Geschenk für Mama", en: "Gift for mom" },
  stress: { de: "Stress im Job", en: "Stress at work" },
} satisfies Record<string, Zweisprachig>;

export const ANZEIGEN: Anzeige[] = [
  { kennung: "NH-01", hook: { de: "3 Uhr nachts. Wieder wach.", en: "3 a.m. Awake again." }, zeile: { de: "Abendruhe, Bio-Kräutertee", en: "Evening Calm, organic herbal tea" }, ton: "nacht", angle: "schlafen" },
  { kennung: "NH-02", hook: { de: "Mein Abend hat jetzt ein Ende.", en: "My evening has an end now." }, zeile: { de: "Eine Tasse, Handy weg", en: "One cup, phone away" }, ton: "moos", video: true, angle: "ritual" },
  { kennung: "NH-03", hook: { de: "Schlafen ohne Melatonin.", en: "Sleep without melatonin." }, zeile: { de: "Nur Kräuter, sonst nichts", en: "Just herbs, nothing else" }, ton: "hell", angle: "melatonin" },
  { kennung: "NH-04", hook: { de: "Seit 6 Wochen schlafe ich durch.", en: "6 weeks of sleeping through." }, zeile: { de: "Was Anna geändert hat", en: "What Anna changed" }, ton: "sand", video: true, angle: "schlafen" },
  { kennung: "NH-05", hook: { de: "Für Mama, die nie abschaltet.", en: "For mom, who never switches off." }, zeile: { de: "Geschenkbox Abendruhe", en: "Evening Calm gift box" }, ton: "beere", angle: "geschenk" },
  { kennung: "NH-06", hook: { de: "Der Kopf läuft noch. Der Tee zieht schon.", en: "Mind still racing. Tea already steeping." }, zeile: { de: "Abendruhe, 40 Tassen", en: "Evening Calm, 40 cups" }, ton: "rost", angle: "ritual" },
  { kennung: "NH-07", hook: { de: "Wach um 3? Lies das.", en: "Awake at 3? Read this." }, zeile: { de: "Warum du nachts aufwachst", en: "Why you wake up at night" }, ton: "nacht", video: true, angle: "schlafen" },
  { kennung: "NH-08", hook: { de: "Kein Pulver. Keine Kapsel.", en: "No powder. No capsule." }, zeile: { de: "Tee, wie früher", en: "Tea, like it used to be" }, ton: "moos", angle: "melatonin" },
];

/** Kennungen, für die ein Bild in public/vorschau liegt. Nach dem Ablegen hier eintragen. */
export const MIT_BILD = new Set<string>(["NH-01", "NH-02", "NH-03", "NH-04", "NH-05", "NH-06", "NH-07", "NH-08"]);
for (const a of ANZEIGEN) a.bild = MIT_BILD.has(a.kennung);

export const anzeige = (kennung: string) => ANZEIGEN.find((a) => a.kennung === kennung)!;
