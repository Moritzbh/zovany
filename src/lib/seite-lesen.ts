/**
 * SEITE LESEN · Rechnen ohne Darstellung, ohne Datenbank und ohne Netz (rein, getestet).
 *
 * Absicht des Blocks: Der Seiten-Optimierer will die echte Seite vor sich sehen und an ihr ablesen, bis wohin wie viele
 * Besucher kommen und was an dieser Stelle steht, und soll daraus entscheiden, was nach oben muss.
 *
 *   abschnittArt        Art eines Abschnitts aus seinen Merkmalen (dieselbe Regel im Browser und im Screenshot-Lauf)
 *   seitenkarteAus      Merkmale aus dem Dokument werden zur Seitenkarte (Texte gekürzt)
 *   kurveAus            Reichweite als Treppe aus der Verteilung der erreichten Tiefe
 *   reichweitenMarken   Tiefe, die 90, 75, 50, 25 und 10 Prozent der Sitzungen mindestens erreichen
 *   massstab            Besucher gegen Ansicht: Pixel gleich Pixel oder Prozent der Seitenhöhe (15-Prozent-Regel)
 *   fasseZusammen       Beschriftungen enger Marken zusammenlegen
 *   abschnitteMitReichweite, seiteLesenSatz
 */

import type { AbschnittMerkmale, SeitenkarteRoh } from "@/lib/seitenkarte-dom";
import {
  ABSCHNITT_ART_LABEL,
  ABSCHNITT_KNOEPFE_MAX,
  ABSCHNITT_KNOPF_MAX,
  ABSCHNITT_SATZ_MAX,
  ABSCHNITT_UEBERSCHRIFT_MAX,
  BELASTBAR_AB_SITZUNGEN,
  MARKEN_AB_SITZUNGEN,
  MARKEN_MIN_ABSTAND,
  MASSSTAB_TOLERANZ,
  MAX_ABSCHNITTE,
  REICHWEITEN,
  type AbschnittArt,
  type HeatmapGeraet,
  type HeatmapPunkt,
  type Massstab,
  type ReichweitenMarke,
  type SeiteLesen,
  type SeiteLesenAbschnitt,
  type Seitenkarte,
  type SeitenkarteAbschnitt,
} from "@/types/seiten-analyse";

const komma = (x: number, stellen = 1): string => x.toFixed(stellen).replace(".", ",");
const kuerze = (t: string | null | undefined, max: number): string | null => {
  const s = (t ?? "").replace(/\s+/g, " ").trim();
  if (!s) return null;
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
};

// ─────────────────────────────── Art eines Abschnitts ───────────────────────────────

const FAQ_WORT = /faq|accordion|akkordeon|collapsible|häufige fragen|haeufige fragen|frequently asked|fragen und antworten|questions/i;
const GARANTIE_WORT = /garantie|guarantee|warranty|geld[- ]zurück|money[- ]back|risikofrei|risk[- ]free|ohne risiko/i;
const VERGLEICH_WORT = /vergleich|compar|versus|(^|[\s-])vs([\s.-]|$)|gegenüber/i;

/**
 * Art eines Abschnitts, die erste passende Regel gilt:
 *  1. Kopf (header, Ankündigungsleiste) und Fuß (footer)
 *  2. Kaufblock: Formular `/cart/add`; ein Kauf-Link allein nur, wenn der Abschnitt kurz ist und einen Preis nennt
 *  3. FAQ: mindestens zwei `details` oder ein FAQ-Wort in Klasse, ID oder Überschrift
 *  4. Bewertungen: Bewertungs-Widget oder mindestens drei Sterne-Elemente
 *  5. Vergleich, Garantie: Wort in Klasse, ID oder Überschrift (Vergleich auch: Tabelle)
 *  6. Galerie, Video, Formular (Felder außerhalb des Warenkorbs), Produkte (mindestens zwei Produktkarten)
 *  7. Bild (Bilder und kaum Text), Text, sonst Sonstige
 */
export function abschnittArt(m: Pick<AbschnittMerkmale, "klassen" | "ueberschrift" | "textLaenge" | "bilder" | "videos" | "kaufFormular" | "kaufLink" | "preis" | "details" | "sterne" | "bewertungsWidget" | "galerie" | "tabellen" | "formularFelder" | "produktKarten" | "imKopf" | "imFuss">): AbschnittArt {
  const wort = `${m.klassen} ${m.ueberschrift ?? ""}`;
  if (m.imFuss) return "fuss";
  if (m.imKopf && !m.kaufFormular) return "kopf";
  if (m.kaufFormular) return "kaufblock";
  if (m.kaufLink && m.preis && m.textLaenge <= 500 && m.details < 2) return "kaufblock";
  if (m.details >= 2 || FAQ_WORT.test(wort)) return "faq";
  if (GARANTIE_WORT.test(m.ueberschrift ?? "") || /guarantee|garantie|warranty|money-back/.test(m.klassen)) return "garantie";
  if (VERGLEICH_WORT.test(m.ueberschrift ?? "") || /compar|vergleich|versus/.test(m.klassen) || (m.tabellen >= 1 && m.textLaenge < 3000)) return "vergleich";
  if (m.bewertungsWidget || m.sterne >= 3) return "bewertungen";
  if (m.galerie) return "galerie";
  if (m.videos >= 1 && m.textLaenge < 400) return "video";
  if (m.formularFelder >= 1) return "formular";
  if (m.produktKarten >= 2) return "produkte";
  if (m.bilder >= 1 && m.textLaenge < 120) return "bild";
  if (m.textLaenge >= 40) return "text";
  return m.bilder >= 1 ? "bild" : "sonstige";
}

/** Merkmale aus dem Dokument werden zur Seitenkarte: Art je Abschnitt, Texte gekürzt, höchstens MAX_ABSCHNITTE */
export function seitenkarteAus(roh: SeitenkarteRoh, e: { schluessel: string; quelle: Seitenkarte["quelle"]; geraet: HeatmapGeraet; stand: string }): Seitenkarte {
  const abschnitte: SeitenkarteAbschnitt[] = roh.abschnitte
    .filter((a) => Number.isFinite(a.oben) && Number.isFinite(a.unten) && a.unten > a.oben)
    .sort((a, b) => a.oben - b.oben || a.unten - b.unten)
    .slice(0, MAX_ABSCHNITTE)
    .map((a, i) => ({
      nr: i + 1,
      id: kuerze(a.id, 120),
      art: abschnittArt(a),
      oben: Math.round(a.oben),
      unten: Math.round(a.unten),
      ueberschrift: kuerze(a.ueberschrift, ABSCHNITT_UEBERSCHRIFT_MAX),
      ersterSatz: kuerze(a.ersterSatz, ABSCHNITT_SATZ_MAX),
      bilder: Math.max(0, Math.round(a.bilder)),
      bildDateien: (a.bildDateien ?? []).slice(0, 12).map((d) => d.slice(0, 120)),
      knoepfe: a.knoepfe.slice(0, ABSCHNITT_KNOEPFE_MAX).map((k) => kuerze(k, ABSCHNITT_KNOPF_MAX) ?? "").filter(Boolean),
      links: Math.max(0, Math.round(a.links)),
    }));
  return {
    version: 1,
    schluessel: e.schluessel,
    stand: e.stand,
    quelle: e.quelle,
    geraet: e.geraet,
    seitenHoehe: Math.round(roh.seitenHoehe),
    fensterHoehe: Math.round(roh.fensterHoehe),
    fensterBreite: Math.round(roh.fensterBreite),
    kaufblock: roh.kaufblock && roh.kaufblock.unten > roh.kaufblock.oben ? { oben: Math.round(roh.kaufblock.oben), unten: Math.round(roh.kaufblock.unten) } : null,
    kaufknopfOben: roh.kaufknopfOben === null ? null : Math.round(roh.kaufknopfOben),
    abschnitte,
  };
}

/** Gespeicherte Seitenkarte prüfen: nur was dem Vertrag entspricht, kommt zurück, sonst null */
export function leseSeitenkarte(x: unknown): Seitenkarte | null {
  if (!x || typeof x !== "object") return null;
  const k = x as Partial<Seitenkarte>;
  if (k.version !== 1 || typeof k.schluessel !== "string" || typeof k.stand !== "string" || !Array.isArray(k.abschnitte)) return null;
  if (!(typeof k.seitenHoehe === "number" && k.seitenHoehe > 0) || !(typeof k.fensterHoehe === "number" && k.fensterHoehe > 0)) return null;
  const abschnitte = k.abschnitte.filter((a): a is SeitenkarteAbschnitt => !!a && typeof a === "object" && typeof a.oben === "number" && typeof a.unten === "number" && typeof a.art === "string" && a.art in ABSCHNITT_ART_LABEL);
  return { ...(k as Seitenkarte), abschnitte: abschnitte.map((a, i) => ({ ...a, nr: i + 1, knoepfe: Array.isArray(a.knoepfe) ? a.knoepfe : [], links: typeof a.links === "number" ? a.links : 0, bilder: typeof a.bilder === "number" ? a.bilder : 0 })) };
}

const ART_SAGT_ETWAS: readonly AbschnittArt[] = ["kopf", "galerie", "kaufblock", "bewertungen", "faq", "vergleich", "garantie", "formular", "produkte", "fuss"];

/** Name zum Nennen: Überschrift; ohne Überschrift die Art, wenn sie etwas sagt, sonst der erste Satz */
export function abschnittName(a: Pick<SeitenkarteAbschnitt, "ueberschrift" | "ersterSatz" | "art">): string {
  return kuerze(a.ueberschrift, 60) ?? (ART_SAGT_ETWAS.includes(a.art) ? ABSCHNITT_ART_LABEL[a.art] : (kuerze(a.ersterSatz, 60) ?? ABSCHNITT_ART_LABEL[a.art]));
}

// ─────────────────────────────── Reichweite ───────────────────────────────

export type Kurve = SeiteLesen["kurve"];

/**
 * Reichweite als Treppe aus der Verteilung der erreichten Tiefe (Tiefe des unteren Fensterrands in CSS-Pixeln →
 * Sitzungen). Wer nicht scrollt, hat den ersten Bildschirm erreicht: Tiefen unter der Fensterhöhe zählen als
 * Fensterhöhe. Tiefen über der Seitenhöhe zählen als Seitenhöhe. Bei mehr als 200 Stufen werden Tiefen auf ein
 * gröberes Raster gerundet (nach unten, damit keine Stufe tiefer liegt als gemessen).
 */
export function kurveAus(verteilung: Iterable<[number, number]>, e: { fensterHoehe: number | null; seitenHoehe: number | null }): Kurve {
  const m = new Map<number, number>();
  let gesamt = 0;
  for (const [wert, anzahl] of verteilung) {
    if (!Number.isFinite(wert) || !(anzahl > 0)) continue;
    let t = Math.max(0, wert);
    if (e.fensterHoehe && t < e.fensterHoehe) t = e.fensterHoehe;
    if (e.seitenHoehe && t > e.seitenHoehe) t = e.seitenHoehe;
    t = Math.round(t);
    m.set(t, (m.get(t) ?? 0) + anzahl);
    gesamt += anzahl;
  }
  if (!gesamt) return [];
  let stufen = [...m.entries()].sort((a, b) => a[0] - b[0]);
  for (let raster = 20; stufen.length > 200; raster *= 2) {
    const grob = new Map<number, number>();
    for (const [t, n] of stufen) {
      const g = Math.floor(t / raster) * raster;
      grob.set(g, (grob.get(g) ?? 0) + n);
    }
    stufen = [...grob.entries()].sort((a, b) => a[0] - b[0]);
  }
  let darunter = 0;
  return stufen.map(([tiefe, n]) => {
    const anteil = (gesamt - darunter) / gesamt;
    darunter += n;
    return { tiefe, anteil };
  });
}

/** Anteil der Sitzungen, die mindestens `tiefe` erreichten. Alles im ersten Bildschirm sieht jede Sitzung. */
export function anteilBei(kurve: Kurve, tiefe: number, fensterHoehe: number | null): number | null {
  if (!kurve.length) return null;
  if (fensterHoehe && tiefe <= fensterHoehe) return 1;
  for (const p of kurve) if (p.tiefe >= tiefe - 5) return p.anteil;
  return 0;
}

/** Tiefste Stelle, die mindestens der Anteil `anteil` der Sitzungen erreicht; null ohne Kurve */
export function tiefeFuerAnteil(kurve: Kurve, anteil: number): number | null {
  let tiefe: number | null = null;
  for (const p of kurve) if (p.anteil >= anteil - 1e-9) tiefe = p.tiefe;
  return tiefe;
}

/** Einzelne Sitzungen aus der Verteilung: die erreichte Tiefe jeder Sitzung, aufsteigend */
export function einzelneTiefen(verteilung: Iterable<[number, number]>, e: { fensterHoehe: number | null; seitenHoehe: number | null }): number[] {
  const out: number[] = [];
  for (const [wert, anzahl] of verteilung) {
    if (!Number.isFinite(wert) || !(anzahl > 0)) continue;
    let t = Math.max(0, wert);
    if (e.fensterHoehe && t < e.fensterHoehe) t = e.fensterHoehe;
    if (e.seitenHoehe && t > e.seitenHoehe) t = e.seitenHoehe;
    for (let i = 0; i < Math.round(anzahl) && out.length < 50; i++) out.push(Math.round(t));
  }
  return out.sort((a, b) => a - b);
}

/** Marken bei 90, 75, 50, 25 und 10 Prozent. Leer unter MARKEN_AB_SITZUNGEN Sitzungen mit Tiefe. */
export function reichweitenMarken(kurve: Kurve, mitTiefe: number, fensterHoehe: number | null): ReichweitenMarke[] {
  if (mitTiefe < MARKEN_AB_SITZUNGEN || !kurve.length) return [];
  const out: ReichweitenMarke[] = [];
  for (const anteil of REICHWEITEN) {
    const tiefe = tiefeFuerAnteil(kurve, anteil);
    if (tiefe === null) continue;
    out.push({ anteil, tiefe, bildschirme: fensterHoehe && fensterHoehe > 0 ? tiefe / fensterHoehe : null, abschnitt: null });
  }
  return out;
}

// ─────────────────────────────── Maßstab ───────────────────────────────

/**
 * Die Ansicht (Live-Dokument oder Aufnahme) kann eine andere Seitenhöhe haben als die Besucher melden (Banner, Lazy
 * Loading, andere Breite). Weichen die Höhen um weniger als 15 Prozent ab, gilt Pixel gleich Pixel; weichen sie
 * stärker ab, wird in Prozent der Seitenhöhe abgebildet und die Lage gilt als geschätzt.
 */
export function massstab(ansichtHoehe: number | null | undefined, besucherHoehe: number | null | undefined): Massstab | null {
  if (!ansichtHoehe || !besucherHoehe || !(ansichtHoehe > 0) || !(besucherHoehe > 0)) return null;
  const abweichung = Math.abs(ansichtHoehe - besucherHoehe) / besucherHoehe;
  const pixel = abweichung < MASSSTAB_TOLERANZ;
  return { art: pixel ? "pixel" : "anteil", ansichtHoehe: Math.round(ansichtHoehe), besucherHoehe: Math.round(besucherHoehe), abweichung, faktor: pixel ? 1 : ansichtHoehe / besucherHoehe };
}

/** Tiefe der Besucher auf die Ansicht abbilden (CSS-Pixel der Ansicht), begrenzt auf die Höhe der Ansicht */
export function aufAnsicht(m: Massstab | null, tiefe: number): number {
  if (!m) return tiefe;
  return Math.max(0, Math.min(m.ansichtHoehe, tiefe * m.faktor));
}

/** Lage in der Ansicht zurück in die Pixel der Besucher */
export function vonAnsicht(m: Massstab | null, y: number): number {
  if (!m || m.faktor <= 0) return y;
  return y / m.faktor;
}

/** „Aufnahme 16.400 px, Besucher im Median 17.210 px, Lage geschätzt“ bzw. null, wenn Pixel gleich Pixel gilt */
export function massstabSatz(m: Massstab | null, was: "Live-Ansicht" | "Aufnahme"): string | null {
  if (!m || m.art === "pixel") return null;
  const px = (x: number) => `${Math.round(x).toLocaleString("de-DE")} px`;
  return `${was} ${px(m.ansichtHoehe)}, Besucher im Median ${px(m.besucherHoehe)}: Die Seitenhöhen weichen um ${komma(m.abweichung * 100, 0)} Prozent ab, die Lage der Marken ist geschätzt (in Prozent der Seitenhöhe).`;
}

// ─────────────────────────────── Beschriftungen ───────────────────────────────

const prozentGanz = (x: number): string => `${Math.round(x * 100)} %`;

/** „90 % kommen bis hier“, mehrere Anteile: „75 % und 50 % kommen bis hier“ */
export function markenText(anteile: number[]): string {
  const sortiert = [...anteile].sort((a, b) => b - a).map(prozentGanz);
  const liste = sortiert.length > 1 ? `${sortiert.slice(0, -1).join(", ")} und ${sortiert[sortiert.length - 1]}` : sortiert[0];
  return `${liste} kommen bis hier`;
}

export interface MarkenGruppe {
  /** Lage der Beschriftung in Pixeln der Zeichnung: die Lage der obersten Marke der Gruppe */
  y: number;
  /** Lage jeder Linie der Gruppe */
  linien: { anteil: number; y: number }[];
  text: string;
  /** die betonte Gruppe enthält die 50-Prozent-Marke */
  betont: boolean;
}

/** Marken, die enger als `minAbstand` beieinander liegen, teilen sich eine Beschriftung */
export function fasseZusammen(marken: { anteil: number; y: number }[], minAbstand = MARKEN_MIN_ABSTAND): MarkenGruppe[] {
  const sortiert = [...marken].sort((a, b) => a.y - b.y || b.anteil - a.anteil);
  const gruppen: { anteil: number; y: number }[][] = [];
  for (const m of sortiert) {
    const letzte = gruppen[gruppen.length - 1];
    if (letzte && m.y - letzte[0].y < minAbstand) letzte.push(m);
    else gruppen.push([m]);
  }
  return gruppen.map((g) => ({ y: g[0].y, linien: g, text: markenText(g.map((x) => x.anteil)), betont: g.some((x) => Math.abs(x.anteil - 0.5) < 1e-9) }));
}

// ─────────────────────────────── Abschnitte mit Reichweite ───────────────────────────────

export interface AbschnittEingabe {
  abschnitte: SeitenkarteAbschnitt[];
  kurve: Kurve;
  massstab: Massstab | null;
  /** Fensterhöhe der Besucher (ein Bildschirm) */
  fensterHoehe: number | null;
  /** Bilder im Seiteninhalt: Oberkante in CSS-Pixeln der Besucher und Anteil der Sitzungen, die sie sahen */
  bilder?: { bild: number; oben: number | null; anteil: number | null }[];
  /** Klicks der Heatmap (Seitenkoordinaten der Besucher), nur wenn geladen */
  klicks?: HeatmapPunkt[] | null;
}

/** Jeder Abschnitt mit Tiefe in Bildschirmen, Reichweite seines Anfangs, Bildern und Klicks */
export function abschnitteMitReichweite(e: AbschnittEingabe): SeiteLesenAbschnitt[] {
  const f = e.fensterHoehe && e.fensterHoehe > 0 ? e.fensterHoehe : null;
  return e.abschnitte.map((a) => {
    const oben = vonAnsicht(e.massstab, a.oben);
    const unten = vonAnsicht(e.massstab, a.unten);
    const erreicht = anteilBei(e.kurve, oben, f);
    const drin = (y: number | null): boolean => y !== null && y >= oben && y < unten;
    return {
      ...a,
      name: abschnittName(a),
      vonBildschirme: f ? oben / f : null,
      bisBildschirme: f ? unten / f : null,
      erreicht,
      mehrheit: erreicht === null ? null : erreicht >= 0.5,
      bilderGesehen: (e.bilder ?? []).filter((b) => drin(b.oben)).map((b) => ({ bild: b.bild, anteil: b.anteil })),
      klicks: e.klicks ? e.klicks.reduce((n, p) => n + (drin(p.y) ? p.anzahl : 0), 0) : null,
    };
  });
}

/** Marken bekommen den Abschnitt, in dem sie liegen (Lage der Marke auf der Ansicht) */
export function markenMitAbschnitt(marken: ReichweitenMarke[], abschnitte: SeitenkarteAbschnitt[], m: Massstab | null): ReichweitenMarke[] {
  return marken.map((marke) => {
    const y = aufAnsicht(m, marke.tiefe);
    // Die Marke ist der untere Fensterrand: gelesen ist der Abschnitt, der dort gerade im Bild steht
    let treffer: SeitenkarteAbschnitt | null = null;
    for (const a of abschnitte) if (a.oben <= y - 1) treffer = !treffer || a.oben >= treffer.oben ? a : treffer;
    return { ...marke, abschnitt: treffer ? { nr: treffer.nr, name: abschnittName(treffer), art: treffer.art } : null };
  });
}

const bildschirmText = (b: number): string => `${komma(b)} ${Math.abs(b - 1) < 0.05 ? "Bildschirm" : "Bildschirme"}`;

/** Aufzählung in Worten: „A, B und C“ */
const aufzaehlung = (teile: string[]): string => (teile.length > 1 ? `${teile.slice(0, -1).join(", ")} und ${teile[teile.length - 1]}` : teile[0] ?? "");

/**
 * Der Satz über dem Block, nur aus den Daten: „Die Hälfte der Besucher liest bis ‚So funktioniert der Filter‘
 * (3,8 Bildschirme). Garantie, Bewertungen und FAQ darunter sieht die Mehrheit nicht.“
 */
export function seiteLesenSatz(e: { marken: ReichweitenMarke[]; einzeln: number[]; abschnitte: SeiteLesenAbschnitt[]; mitTiefe: number; fensterHoehe: number | null }): string | null {
  const f = e.fensterHoehe && e.fensterHoehe > 0 ? e.fensterHoehe : null;
  if (!e.marken.length) {
    if (!e.einzeln.length) return null;
    const tiefen = e.einzeln.map((t) => (f ? komma(t / f) : `${t} px`)).join(" · ");
    return `${e.einzeln.length === 1 ? "1 Sitzung" : `${e.einzeln.length} Sitzungen`} mit gemessener Tiefe: ${tiefen}${f ? " Bildschirme" : ""}. Das sind zu wenige für Prozent-Marken.`;
  }
  const halb = e.marken.find((m) => Math.abs(m.anteil - 0.5) < 1e-9);
  if (!halb) return null;
  const tiefe = halb.bildschirme !== null ? ` (${bildschirmText(halb.bildschirme)})` : "";
  const ganzUnten = e.abschnitte.length > 0 && e.abschnitte.every((a) => a.mehrheit !== false);
  const WICHTIG: readonly AbschnittArt[] = ["kaufblock", "garantie", "bewertungen", "faq", "vergleich"];
  const art = halb.abschnitt && WICHTIG.includes(halb.abschnitt.art) && halb.abschnitt.name !== ABSCHNITT_ART_LABEL[halb.abschnitt.art] ? ABSCHNITT_ART_LABEL[halb.abschnitt.art] : null;
  const klammer = art ? ` (${art}${halb.bildschirme !== null ? `, ${bildschirmText(halb.bildschirme)}` : ""})` : tiefe;
  const erster = halb.abschnitt ? `Die Hälfte der Besucher liest bis „${halb.abschnitt.name}“${klammer}.` : halb.bildschirme !== null ? `Die Hälfte der Besucher kommt ${bildschirmText(halb.bildschirme)} tief.` : null;
  if (!erster) return null;
  if (!e.abschnitte.length) return erster;
  if (ganzUnten) return `${erster} Jeden Abschnitt der Seite erreicht mindestens die Hälfte.`;
  const darunter = e.abschnitte.filter((a) => a.mehrheit === false && a.art !== "fuss");
  if (!darunter.length) return erster;
  // Genannt werden die Abschnitte, an denen eine Kaufentscheidung hängt, bei ihrer Art; die übrigen zählen nur mit
  const namen: string[] = [];
  let genannt = 0;
  for (const a of darunter) {
    if (!WICHTIG.includes(a.art)) continue;
    genannt++;
    const n = ABSCHNITT_ART_LABEL[a.art];
    if (!namen.includes(n)) namen.push(n);
  }
  const rest = darunter.length - genannt;
  if (!namen.length) return `${erster} ${darunter.length === 1 ? "Den Abschnitt" : `Die ${darunter.length} Abschnitte`} darunter sieht die Mehrheit nicht.`;
  return `${erster} ${aufzaehlung(rest > 0 ? [...namen, `${rest} ${rest === 1 ? "weiteren Abschnitt" : "weitere Abschnitte"}`] : namen)} darunter sieht die Mehrheit nicht.`;
}

/** „Seite lesen“ eines Geräts aus Verteilung, Seitenkarte und Bildern */
export function baueSeiteLesen(e: {
  verteilung: Iterable<[number, number]>;
  mitTiefe: number;
  fensterHoehe: number | null;
  seitenHoehe: number | null;
  karte: Seitenkarte | null;
  bilder?: AbschnittEingabe["bilder"];
}): SeiteLesen | null {
  const werte = [...e.verteilung];
  const kurve = kurveAus(werte, { fensterHoehe: e.fensterHoehe, seitenHoehe: e.seitenHoehe });
  if (!kurve.length) return null;
  const m = e.karte ? massstab(e.karte.seitenHoehe, e.seitenHoehe) : null;
  const abschnitte = e.karte ? abschnitteMitReichweite({ abschnitte: e.karte.abschnitte, kurve, massstab: m, fensterHoehe: e.fensterHoehe, bilder: e.bilder }) : [];
  const marken = markenMitAbschnitt(reichweitenMarken(kurve, e.mitTiefe, e.fensterHoehe), e.karte?.abschnitte ?? [], m);
  const einzeln = e.mitTiefe < MARKEN_AB_SITZUNGEN ? einzelneTiefen(werte, { fensterHoehe: e.fensterHoehe, seitenHoehe: e.seitenHoehe }) : [];
  return {
    mitTiefe: e.mitTiefe,
    belastbar: e.mitTiefe >= BELASTBAR_AB_SITZUNGEN,
    marken,
    einzeln,
    kurve,
    massstab: m,
    abschnitte,
    satz: seiteLesenSatz({ marken, einzeln, abschnitte, mitTiefe: e.mitTiefe, fensterHoehe: e.fensterHoehe }),
  };
}

// ─────────────────────────────── Beschriftungen aller Linien ───────────────────────────────

export type LinienArt = "falz" | "marke" | "sitzung" | "kaufblock" | "kaufknopf" | "schleier" | "kaeufer" | "nichtkaeufer";

export interface Linie {
  art: LinienArt;
  /** Lage in Pixeln der Zeichnung */
  y: number;
  /** bei Marken der Anteil */
  anteil?: number;
  /** Beschriftung der Linie, bei Marken und Sitzungen wird sie aus der Gruppe gebaut */
  text?: string;
  /** Linien der Gruppen im Vergleich: eine einzelne Sitzung steht als kurzer Strich, nicht als Linie über die Breite */
  strich?: boolean;
}

export interface Beschriftung {
  /** Lage der obersten Linie der Gruppe */
  y: number;
  text: string;
  betont: boolean;
  linien: Linie[];
}

const RANG: Record<LinienArt, number> = { falz: 0, marke: 1, sitzung: 2, kaeufer: 3, nichtkaeufer: 4, kaufblock: 5, kaufknopf: 6, schleier: 7 };

/** Wort an der Linie einer Gruppe: „Käufer: die Hälfte kommt bis hier“, „Nichtkäufer: 75 % kommen bis hier“ */
export function gruppenMarkenText(wer: string, anteil: number): string {
  return Math.abs(anteil - 0.5) < 1e-9 ? `${wer}: die Hälfte kommt bis hier` : `${wer}: ${prozentGanz(anteil)} kommen bis hier`;
}

/**
 * Alle Linien der Zeichnung bekommen ihre Beschriftung direkt an der Linie. Liegen Linien enger als `minAbstand`
 * beieinander, teilen sie sich eine Beschriftung: „Ende des ersten Bildschirms, 90 % kommen bis hier“, zwei Marken
 * werden „75 % und 50 % kommen bis hier“, zwei Sitzungen „2 Sitzungen kamen bis hier“.
 */
export function beschrifte(linien: Linie[], minAbstand = MARKEN_MIN_ABSTAND): Beschriftung[] {
  const sortiert = [...linien].filter((l) => Number.isFinite(l.y)).sort((a, b) => a.y - b.y || RANG[a.art] - RANG[b.art]);
  const gruppen: Linie[][] = [];
  for (const l of sortiert) {
    const letzte = gruppen[gruppen.length - 1];
    if (letzte && l.y - letzte[0].y < minAbstand) letzte.push(l);
    else gruppen.push([l]);
  }
  return gruppen.map((g) => {
    const teile: string[] = [];
    const nach = [...g].sort((a, b) => RANG[a.art] - RANG[b.art]);
    const marken = nach.filter((l) => l.art === "marke" && l.anteil !== undefined).map((l) => l.anteil as number);
    const sitzungen = nach.filter((l) => l.art === "sitzung").length;
    let markenDrin = false;
    let sitzungenDrin = false;
    for (const l of nach) {
      if (l.art === "marke") {
        if (!markenDrin && marken.length) teile.push(markenText(marken));
        markenDrin = true;
      } else if (l.art === "sitzung") {
        if (!sitzungenDrin) teile.push(sitzungen === 1 ? (l.text ?? "1 Sitzung kam bis hier") : `${sitzungen} Sitzungen kamen bis hier`);
        sitzungenDrin = true;
      } else if (l.text) teile.push(l.text);
    }
    return { y: g[0].y, text: teile.join(", "), betont: marken.some((a) => Math.abs(a - 0.5) < 1e-9), linien: g };
  });
}

/** Beschriftungen untereinander: jede beginnt an ihrer Linie, rutscht aber unter die davor, wenn sie sonst überdeckt würde */
export function stapleBeschriftungen(ziele: { y: number; hoehe: number }[], luft = 4): number[] {
  const out: number[] = [];
  let frei = -Infinity;
  for (const z of ziele) {
    const oben = Math.max(z.y, frei);
    out.push(oben);
    frei = oben + z.hoehe + luft;
  }
  return out;
}
