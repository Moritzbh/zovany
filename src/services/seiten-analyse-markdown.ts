/**
 * SEITEN-ANALYSE als Markdown · dieselbe Ansicht wie die Oberfläche, für Claude und andere Agenten.
 *
 * Reine Funktion des Vertrags (src/types/seiten-analyse.ts), keine Datenbank, kein Netz. Aufbau in fester Reihenfolge,
 * damit ein Agent gezielt springen kann: Kopf, Seiten, Lage, Ergebnis (Gruppen und Vergleich Käufer gegen Nichtkäufer),
 * Seitenverlauf, Bilder, Befunde (je mit Seite und Hypothese),
 * Funnel, Segmente, Klicks, Lesetiefe, Tempo, Checkout, Wege, Messung, Quellen, Legende. Jede Seite steht mit Name,
 * Seitenart und Adresse da, nie nur mit dem Wert von view. Die Heatmap kommt live aus PostHog und steht deshalb in
 * eigenen Funktionen (`heatmapMarkdown`, `heatmapTabelleMarkdown`). Leere Zelle heißt nicht gemessen, nie 0. Zeilen unter der Mindestmenge tragen „(n<30)“.
 * Quoten stehen je Besuch einer Seite mit Kaufknopf; Seiten ohne Kaufknopf tragen statt der Quote „kein Kaufknopf“.
 */

import { FUNNEL_SCHRITTE, FUNNEL_SCHRITT_LABEL, type FunnelSchrittId, type FunnelZeile, type SeitenKennzahlen } from "@/types/seiten-funnel";
import { adresseText, seitenIdentitaet } from "@/lib/seiten-identitaet";
import {
  BEISPIELE_UNTER,
  BELASTBAR_AB_SITZUNGEN,
  CHECKOUT_SCHRITT_LABEL,
  ERGEBNIS_LABEL,
  type ErgebnisBlock,
  type VergleichSeite,
  HEATMAP_ART_LABEL,
  HEATMAP_BELASTBAR_AB,
  SEGMENT_LABEL,
  TEMPO_SCHWELLEN,
  type Befund,
  type BilderAuswertung,
  type HeatmapAnsicht,
  type KlickElement,
  type Quelle,
  type SeitenAnalyseAnsicht,
  type SeitenIdentitaet,
  type SeitenverlaufGeraet,
  type SitzungenAnsicht,
  type TempoWert,
} from "@/types/seiten-analyse";
import type { HeatmapTabelle } from "@/services/seiten-analyse-heatmap";

const MESS = FUNNEL_SCHRITTE.filter((s): s is Exclude<FunnelSchrittId, "besuch"> => s !== "besuch");

const komma = (x: number, stellen = 1): string => x.toFixed(stellen).replace(".", ",");
const pz = (x: number | null | undefined): string => (x === null || x === undefined ? "" : `${komma(x * 100)} %`);
const zahl = (x: number | null | undefined): string => (x === null || x === undefined ? "" : String(x));
const sek = (x: number | null | undefined): string => (x === null || x === undefined ? "" : `${komma(x, x < 10 ? 1 : 0)} s`);
const sauber = (t: string | null | undefined): string => (t ?? "").replace(/\|/g, "/").replace(/\s+/g, " ").trim();
const kurz = (t: string | null | undefined, max = 80): string => {
  const s = sauber(t);
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
};
const schwach = (n: number): string => (n < BELASTBAR_AB_SITZUNGEN ? ` (n<${BELASTBAR_AB_SITZUNGEN})` : "");

const HEBEL: Record<Befund["hebel"], string> = { copy: "Text", seite: "Seite", anzeige: "Anzeige", technik: "Technik", tracking: "Tracking" };

const OHNE_KNOPF = "kein Kaufknopf";

/** Seite in einer Zelle: „Name (Seitenart) · host/pfad?view=…“ */
export function seiteMd(s: SeitenIdentitaet | null | undefined, rueckfall = ""): string {
  if (!s) return sauber(rueckfall);
  return `${sauber(s.name)} (${s.artLabel}) · ${sauber(adresseText(s))}`;
}

/** Zellen der Schritte: „Sitzungen · Anteil je Besuch einer Seite mit Kaufknopf“, ohne Kaufknopf auf der Seite der Vermerk */
function schritte(k: SeitenKennzahlen): string {
  const ohne = k.sitzungen > 0 && k.besucheMitKaufknopf === 0;
  return MESS.map((s) => {
    const w = k.schritte[s] ?? null;
    if (w === null) return "";
    return ohne ? `${w} · ${OHNE_KNOPF}` : `${w} · ${pz(k.quoten[s] ?? null)}`;
  }).join(" | ");
}

const px = (x: number | null | undefined): string => (x === null || x === undefined ? "" : `${Math.round(x)} px`);
const GERAET: Record<string, string> = { Mobile: "Handy", Desktop: "Desktop", Tablet: "Tablet" };
const geraetName = (g: string): string => GERAET[g] ?? g;

/** Tiefe in Bildschirmen: 1,0 heißt am unteren Rand des ersten Bildschirms */
export function bildschirme(pixel: number | null | undefined, fensterHoehe: number | null | undefined): number | null {
  if (pixel === null || pixel === undefined || !fensterHoehe || fensterHoehe <= 0) return null;
  return pixel / fensterHoehe;
}

/**
 * Der Satz über dem Seitenverlauf, nur aus gemessenen Werten: wo der Kaufblock beginnt, wie tief der Kaufknopf liegt und
 * wie viele so weit kommen. null ohne Positionen.
 */
export function seitenverlaufSatz(g: SeitenverlaufGeraet, anteilText: (x: number) => string = (x) => pz(x)): string | null {
  const p = g.position;
  if (!p) return null;
  const f = g.fensterHoehe;
  const teile: string[] = [];
  const blockTiefe = bildschirme(p.blockOben, f);
  if (blockTiefe !== null) teile.push(blockTiefe < 1 ? "Der Kaufblock beginnt im ersten Bildschirm" : `Der Kaufblock beginnt ${komma(blockTiefe)} Bildschirme tief`);
  const knopfTiefe = bildschirme(p.knopfOben, f);
  if (knopfTiefe !== null) teile.push(knopfTiefe < 1 ? `${teile.length ? "der" : "Der"} Kaufknopf liegt im ersten Bildschirm` : `${teile.length ? "der" : "Der"} Kaufknopf liegt ${komma(knopfTiefe)} Bildschirme tief`);
  if (!teile.length) return null;
  const lage = `${teile.join(", ")}.`;
  return g.bisKaufknopf ? `${lage} ${anteilText(g.bisKaufknopf.anteil)} der Besucher kommen so weit.` : lage;
}

const SCHRITT_KOPF = MESS.map((s) => FUNNEL_SCHRITT_LABEL[s]).join(" | ");
const SCHRITT_STRICH = MESS.map(() => "---:").join("|");

function tabelle(kopf: string[], ausrichtung: string[], zeilen: string[][], leer: string): string[] {
  if (!zeilen.length) return [leer, ""];
  return [`| ${kopf.join(" | ")} |`, `|${ausrichtung.join("|")}|`, ...zeilen.map((z) => `| ${z.join(" | ")} |`), ""];
}

function funnelZeilen(zeilen: FunnelZeile[], tiefeMax: number): string[] {
  const out: string[] = [];
  const lauf = (z: FunnelZeile, t: number) => {
    const name = `${"  ".repeat(t)}${t ? "└ " : ""}${kurz(z.name, 70)}${z.kennung && z.kennung !== z.name ? ` (${sauber(z.kennung)})` : ""}${schwach(z.sitzungen)}`;
    out.push(`| ${name} | ${z.status ?? ""} | ${z.sitzungen} | ${zahl(z.besucheMitKaufknopf)} | ${schritte(z)} | ${pz(z.absprung)} | ${z.scrollMedian === null ? "" : `${komma(z.scrollMedian)} %`} | ${sek(z.dauerMedian)} |`);
    if (t < tiefeMax) for (const k of z.kinder) lauf(k, t + 1);
  };
  for (const z of zeilen) lauf(z, 0);
  if (!out.length) return ["(keine Sitzungen)", ""];
  return [`| Name | Status | Sitzungen | davon Seite mit Kaufknopf | ${SCHRITT_KOPF} | Absprung | Scroll (Median) | Dauer (Median) |`, `|---|---|---:|---:|${SCHRITT_STRICH}|---:|---:|---:|`, ...out, ""];
}

function quelleMd(name: string, q: Quelle): string[] {
  return [
    `- **${name}:** ${q.system}, ${q.ereignisse.join(", ") || "ohne Ereignis"}. ${sauber(q.regel)} Basis ${q.basis.sitzungen} Sitzungen${q.basis.ereignisse === null ? "" : `, ${q.basis.ereignisse} Ereignisse`}. Stand ${q.stand ?? "live bzw. ohne Import"}.${q.links.length ? ` Links: ${q.links.map((l) => `[${sauber(l.label)}](${l.url})`).join(", ")}.` : ""}`,
  ];
}

function element(e: KlickElement): string[] {
  return [kurz(e.text, 60) || `(${e.tag})`, e.rolle, kurz(e.abschnitt, 30), seiteMd(e.seiteInfo, e.seite), `${e.sitzungen}${schwach(e.sitzungen)}`, pz(e.anteil), zahl(e.klicks), zahl(e.danachKaufknopf), zahl(e.danachKauf), e.rageKlicks ? String(e.rageKlicks) : ""];
}

function bilderTabelle(b: BilderAuswertung, mitPosition: boolean, max: number): string[] {
  return tabelle(
    ["Bild", "gesehen (Sitzungen)", "Anteil", "danach Kaufknopf", ...(mitPosition ? ["oben", "Bildschirme tief", "Datei", "Alt-Text"] : ["Medium"])],
    ["---:", "---:", "---:", "---:", ...(mitPosition ? ["---:", "---:", "---", "---"] : ["---"])],
    b.bilder.slice(0, max).map((x) => [String(x.bild), String(x.gesehen), pz(x.anteil), zahl(x.danachKaufknopf), ...(mitPosition ? [px(x.oben), x.bildschirme === null ? "" : komma(x.bildschirme), sauber(x.datei), kurz(x.alt, 60)] : [x.medium === "video" ? "Video" : x.medium === "bild" ? "Bild" : ""])]),
    "Kein Bild gemeldet.",
  );
}

function bilderMd(a: SeitenAnalyseAnsicht, max: number): string[] {
  const b = a.bilder;
  if (!b || !b.gemessen || !b.seiten.length) {
    return ["Nicht gemessen: im Zeitraum kam weder gallery_image_viewed noch page_image_viewed an, und kein Seitenaufruf meldet galerie_bilder oder seiten_bilder. Die Ereignisse kommen mit dem Theme-Stand vom 29.09.2026.", ""];
  }
  const out: string[] = ["Welche Bilder die Besucher sehen: ein Bild zählt, wenn es mindestens zur Hälfte und 0,5 s im Bild war. „k von n“ zählt je Sitzung mit Seitenaufruf, 0 zählt mit. Bild 1 ist meist sofort sichtbar.", ""];
  for (const s of b.seiten.slice(0, max)) {
    out.push(`### ${seiteMd(s.seiteInfo, s.seite)}`, "");
    for (const [titel, liste, mitPosition] of [["Galerie", s.galerie, false], ["Bilder im Seiteninhalt", s.inhalt, true]] as const) {
      if (!liste.length) {
        out.push(`${titel}: nicht gemessen.`, "");
        continue;
      }
      out.push(
        ...tabelle(
          [titel, "Sitzungen", "Bilder (n)", "Median gesehen", "alle gesehen", ...Array.from({ length: Math.min(13, (liste[0].gesamt ?? 0) + 1) }, (_, k) => `${k} gesehen`)],
          ["---", "---:", "---:", "---:", "---:", ...Array.from({ length: Math.min(13, (liste[0].gesamt ?? 0) + 1) }, () => "---:")],
          liste.map((g) => [
            `${g.geraet === "alle" ? "alle Geräte" : geraetName(g.geraet)}${schwach(g.sitzungen)}`,
            String(g.sitzungen),
            zahl(g.gesamt),
            zahl(g.median),
            pz(g.alleGesehen),
            ...Array.from({ length: Math.min(13, (liste[0].gesamt ?? 0) + 1) }, (_, k) => {
              const v = g.verteilung.find((x) => x.gesehen === k);
              return v ? `${v.sitzungen} · ${pz(v.anteil)}` : "";
            }),
          ]),
          "Keine Daten.",
        ),
      );
      if (liste[0].satz) out.push(`${liste[0].satz} (alle Geräte, ${liste[0].sitzungen} ${liste[0].sitzungen === 1 ? "Sitzung" : "Sitzungen"})`, "");
      out.push(...bilderTabelle(liste[0], mitPosition, max));
    }
  }
  return out;
}

/** Heatmap einer Seite als Markdown: Summen, Ereignisse je Bildschirm, heißeste Stellen, fixierte Elemente, Scrolltiefe */
export function heatmapMarkdown(h: HeatmapAnsicht): string {
  const f = h.fensterHoehe;
  const tief = (y: number): string => (f && f > 0 ? komma(y / f + 1e-9, 1) : "");
  const geraet = h.geraet === "handy" ? "Handy" : "Desktop";
  const z: string[] = [
    `# Heatmap ${HEATMAP_ART_LABEL[h.art]}: ${seiteMd(h.seite)}`,
    "",
    `Schlüssel \`${sauber(h.seite.key)}\`, ${geraet}, ${h.zeitraum.von} bis ${h.zeitraum.bis} (${h.zeitraum.zeitzone}).${h.filter ? ` Ausschnitt über die Sitzungen: ${[h.filter.kennung ? `Anzeige ${sauber(h.filter.kennung)}` : null, h.filter.traffic !== "alle" ? `Traffic ${h.filter.traffic}` : null, h.filter.ergebnis !== "alle" ? `Ergebnis ${ERGEBNIS_LABEL[h.filter.ergebnis]}` : null].filter(Boolean).join(", ")}.` : ""}${h.seite.url ? ` [Seite öffnen](${h.seite.url}).` : ""}${h.posthog ? ` [Heatmap in PostHog](${h.posthog}).` : ""}`,
    h.art === "scroll"
      ? `${h.sitzungen} Sitzungen mit gemessener Scrolltiefe${h.belastbar ? "" : `, unter ${HEATMAP_BELASTBAR_AB}: nur Richtung`}.`
      : `${h.anzahl} Ereignisse auf der Seite und ${h.anzahlFixiert} auf fixierten Elementen in ${h.sitzungen} Sitzungen${h.belastbar ? "" : `, unter ${HEATMAP_BELASTBAR_AB} Ereignissen: nur Richtung`}.${f ? ` Fenster im Median ${h.fensterBreite ?? ""} × ${f} Pixel (ein Bildschirm).` : ""}${h.gekuerzt ? " Die Liste der Stellen ist gekürzt." : ""}`,
    "",
  ];
  if (h.art === "scroll") {
    z.push(...tabelle(["Tiefe (CSS-Pixel)", "Bildschirme", "Sitzungen, die so tief kamen", "Anteil"], ["---:", "---:", "---:", "---:"], h.scroll.map((s) => [String(s.tiefe), tief(s.tiefe), String(s.sitzungen), pz(s.anteil)]), "Keine Scrolltiefe gemessen."));
  } else {
    z.push("## Tiefe in Bildschirmen gegen Ereignisse", "", ...tabelle(["Bildschirm", HEATMAP_ART_LABEL[h.art], "Anteil"], ["---:", "---:", "---:"], h.jeBildschirm.map((b) => [String(b.bildschirm), String(b.anzahl), pz(b.anteil)]), "Keine Ereignisse auf der Seite."));
    z.push("## Heißeste Stellen", "", ...tabelle(["Höhe (CSS-Pixel)", "Bildschirme tief", "waagerecht", "Ereignisse"], ["---:", "---:", "---:", "---:"], h.punkte.slice(0, 25).map((p) => [String(p.y), tief(p.y), pz(p.x), String(p.anzahl)]), "Keine."));
    z.push("## Fixierte Elemente (Höhe ab dem oberen Fensterrand)", "", ...tabelle(["Höhe im Fenster", "waagerecht", "Ereignisse"], ["---:", "---:", "---:"], h.fixiert.slice(0, 15).map((p) => [String(p.y), pz(p.x), String(p.anzahl)]), "Keine."));
  }
  z.push("## Quelle", "", ...quelleMd("Heatmap", h.quelle), "");
  return z.join("\n");
}

/** Tabelle für Agenten: Tiefe in Bildschirmen gegen Klicks, Rage-Klicks und tote Klicks */
export function heatmapTabelleMarkdown(t: HeatmapTabelle): string[] {
  const bis = t.zeilen.reduce((n, z, i) => (z.klick + z.rage + z.tot > 0 ? i + 1 : n), 0);
  return [
    "## Heatmap",
    "",
    `Live aus PostHog, ${t.geraet === "handy" ? "Handy" : "Desktop"}, ${t.zeitraum.von} bis ${t.zeitraum.bis}. Tiefe in Bildschirmen gegen Ereignisse, ohne fixierte Elemente (Sticky-Leiste, Kopf). Summe: ${t.summe.klick} Klicks, ${t.summe.rage} Rage-Klicks, ${t.summe.tot} tote Klicks${t.summe.klick < HEATMAP_BELASTBAR_AB ? `, unter ${HEATMAP_BELASTBAR_AB} Klicks: nur Richtung` : ""}.${t.filter ? ` Ausschnitt über die Sitzungen: ${[t.filter.kennung ? `Anzeige ${sauber(t.filter.kennung)}` : null, (t.filter.traffic ?? "alle") !== "alle" ? `Traffic ${t.filter.traffic}` : null, (t.filter.ergebnis ?? "alle") !== "alle" ? `Ergebnis ${ERGEBNIS_LABEL[t.filter.ergebnis ?? "alle"]}` : null].filter(Boolean).join(", ")}.` : ""}${t.posthog ? ` [Heatmap in PostHog](${t.posthog}).` : ""}`,
    "",
    ...tabelle(["Bildschirm", "Klicks", "Rage-Klicks", "Tote Klicks"], ["---:", "---:", "---:", "---:"], t.zeilen.slice(0, bis).map((z) => [String(z.bildschirm), String(z.klick), String(z.rage), String(z.tot)]), "Keine Klicks auf der Seite."),
  ];
}

/**
 * Seite lesen: was auf der Seite steht und bis wohin die Besucher kommen. Abschnitte aus der gespeicherten Seitenkarte
 * (Handy), Marken aus der Scroll-Verteilung. Dazu die Versionen der Seite, damit Vorher und Nachher trennbar sind.
 */
function seiteLesenMd(geraete: SeitenverlaufGeraet[], versionen: { zeit: string; erste: boolean; aenderungen: string[] }[]): string[] {
  const out: string[] = [];
  for (const g of geraete) {
    const l = g.seiteLesen;
    if (!l || (!l.marken.length && !l.einzeln.length && !l.abschnitte.length)) continue;
    out.push(`Seite lesen ${geraetName(g.geraet)} (${l.mitTiefe} Sitzungen mit gemessener Tiefe${l.belastbar ? "" : ", nur Richtung"}):${l.satz ? ` ${sauber(l.satz)}` : ""}`, "");
    if (l.massstab?.art === "anteil") out.push(`Lage geschätzt: Aufnahme ${l.massstab.ansichtHoehe} px hoch, Besucher im Median ${l.massstab.besucherHoehe} px (Abweichung ${pz(l.massstab.abweichung)}).`, "");
    if (l.marken.length)
      out.push(
        ...tabelle(
          ["kommen mindestens bis", "Tiefe", "Bildschirme", "liegt im Abschnitt"],
          ["---:", "---:", "---:", "---"],
          l.marken.map((m) => [pz(m.anteil), `${m.tiefe} px`, m.bildschirme === null ? "" : komma(m.bildschirme), m.abschnitt ? `${m.abschnitt.nr} ${kurz(m.abschnitt.name, 60)} (${m.abschnitt.art})` : ""]),
          "Keine Marken.",
        ),
      );
    else if (l.einzelnSitzungen?.length) out.push(`Zu wenig Sitzungen für Anteile. Jede Sitzung einzeln: ${l.einzelnSitzungen.map((x) => `${x.tiefe} px${x.aufnahme ? ` ([Aufnahme](${x.aufnahme}))` : ""}`).join(", ")}.`, "");
    else if (l.einzeln.length) out.push(`Zu wenig Sitzungen für Anteile. Erreichte Tiefe je Sitzung in Pixeln: ${l.einzeln.join(", ")}.`, "");
    if (l.abschnitte.length)
      out.push(
        ...tabelle(
          ["Nr", "Abschnitt", "Art", "erster Satz", "von (Bildschirme)", "bis", "erreichen den Anfang", "Mehrheit sieht ihn", "Klicks"],
          ["---:", "---", "---", "---", "---:", "---:", "---:", "---", "---:"],
          l.abschnitte.map((x) => [
            String(x.nr),
            kurz(x.name, 60),
            x.art,
            kurz((x as { ersterSatz?: string | null }).ersterSatz ?? "", 80),
            x.vonBildschirme === null ? "" : komma(x.vonBildschirme),
            x.bisBildschirme === null ? "" : komma(x.bisBildschirme),
            pz(x.erreicht),
            x.mehrheit === null ? "" : x.mehrheit ? "ja" : "nein",
            zahl(x.klicks),
          ]),
          "Keine Seitenkarte gespeichert.",
        ),
      );
  }
  if (versionen.length) {
    out.push("Versionen der Seite (jüngste zuerst):", "");
    for (const v of versionen) out.push(`- ${v.zeit}: ${v.erste ? "erste gelesene Fassung" : v.aenderungen.length ? v.aenderungen.map(sauber).join("; ") : "geändert"}`);
    out.push("");
  }
  return out;
}

const STUFE_TEXT: Record<VergleichSeite["stufe"], string> = { leer: "keine Messung", beispiele: `einzelne Beispiele (unter ${BEISPIELE_UNTER})`, richtung: `nur Richtung (unter ${BELASTBAR_AB_SITZUNGEN})`, belastbar: "belastbar" };

/** Abschnitt Ergebnis: Sitzungen je Gruppe, der Satz zur Zuordnung und im Steckbrief der Vergleich Käufer gegen Nichtkäufer */
export function ergebnisMd(e: ErgebnisBlock | undefined): string[] {
  if (!e) return [];
  const s = e.sitzungen;
  const out: string[] = [
    "## Ergebnis",
    "",
    `Filter Ergebnis: ${ERGEBNIS_LABEL[e.wahl]}. ${sauber(e.hinweis)}`,
    "",
    ...tabelle(
      ["Gruppe", "Sitzungen", "Anteil"],
      ["---", "---:", "---:"],
      [
        ["Alle", String(s.alle), s.alle > 0 ? pz(1) : ""],
        ["Gekauft", String(s.gekauft), s.alle > 0 ? pz(s.gekauft / s.alle) : ""],
        ["Nicht gekauft (Gesamt minus gekauft)", String(s.nichtGekauft), s.alle > 0 ? pz(s.nichtGekauft / s.alle) : ""],
        ["davon Kaufknopf geklickt ohne Kauf", String(s.abbrecher), s.alle > 0 ? pz(s.abbrecher / s.alle) : ""],
      ],
      "Keine Sitzungen.",
    ),
  ];
  if (e.tageOhneGruppen.length) out.push(`Ohne Gruppen importiert und deshalb mit Filter Ergebnis nicht gezählt: ${e.tageOhneGruppen.join(", ")}. Ein neuer Import der Tage holt die Gruppen nach.`, "");
  const v = e.vergleich;
  if (v) {
    out.push(`### Vergleich Käufer gegen Nichtkäufer: ${seiteMd(v.seite)}`, "");
    if (!v.geraete.length) out.push("Für diese Seite liegen keine Tagesfakten mit Gruppen vor.", "");
    for (const g of v.geraete) {
      out.push(`${geraetName(g.geraet)}: ${sauber(g.satz)}${g.bilderSatz ? ` ${sauber(g.bilderSatz)}` : ""}`, "");
      for (const x of g.vermerke) out.push(`- ${sauber(x)}`);
      if (g.vermerke.length) out.push("");
      const zeile = (wer: string, x: VergleichSeite): string[] => [
        wer,
        String(x.sitzungen),
        String(x.mitTiefe),
        STUFE_TEXT[x.stufe],
        x.bildschirmeMedian === null ? "" : komma(x.bildschirmeMedian),
        x.galerie && x.galerie.median !== null && x.galerie.gesamt !== null ? `${x.galerie.median} von ${x.galerie.gesamt} (n ${x.galerie.sitzungen})` : x.galerie?.einzeln.length ? `einzeln: ${x.galerie.einzeln.join(", ")} von ${x.galerie.gesamt}` : "",
        x.inhalt && x.inhalt.median !== null && x.inhalt.gesamt !== null ? `${x.inhalt.median} von ${x.inhalt.gesamt} (n ${x.inhalt.sitzungen})` : x.inhalt?.einzeln.length ? `einzeln: ${x.inhalt.einzeln.join(", ")} von ${x.inhalt.gesamt}` : "",
      ];
      out.push(...tabelle(["Gruppe", "Sitzungen", "mit Tiefe", "Stufe", "Lesetiefe (Bildschirme, Median)", "Galerie gesehen (Median)", "Bilder im Inhalt gesehen (Median)"], ["---", "---:", "---:", "---", "---:", "---:", "---:"], [zeile("Käufer", g.kaeufer), zeile("Nichtkäufer", g.nichtkaeufer)], "Keine Sitzungen."));
      for (const [wer, x] of [["Käufer", g.kaeufer], ["Nichtkäufer", g.nichtkaeufer]] as const) {
        const einzeln = x.seiteLesen?.einzelnSitzungen;
        if (x.stufe !== "beispiele") continue;
        if (einzeln?.length) out.push(`${wer}, jede Sitzung einzeln: ${einzeln.map((t) => `${g.fensterHoehe ? `${komma(t.tiefe / g.fensterHoehe)} Bildschirme` : `${t.tiefe} px`}${t.aufnahme ? ` ([Aufnahme](${t.aufnahme}))` : ""}`).join(", ")}.`, "");
        else if (x.seiteLesen?.einzeln.length) out.push(`${wer}, erreichte Tiefe je Sitzung in Pixeln: ${x.seiteLesen.einzeln.join(", ")}.`, "");
      }
      if (g.abschnitte.some((x) => x.kaeufer !== null || x.nichtkaeufer !== null))
        out.push(
          ...tabelle(
            ["Nr", "Abschnitt", "Art", "Käufer erreichen den Anfang", "Nichtkäufer erreichen den Anfang", "Unterschied (Punkte)"],
            ["---:", "---", "---", "---:", "---:", "---:"],
            g.abschnitte.map((x) => [String(x.nr), kurz(x.name, 60), x.art, pz(x.kaeufer), pz(x.nichtkaeufer), x.unterschied === null ? "" : `${x.unterschied >= 0 ? "+" : "\u2212"}${komma(Math.abs(x.unterschied) * 100, 0)}`]),
            "Keine Seitenkarte gespeichert.",
          ),
        );
      out.push(g.hypothese ? `Hypothese: ${sauber(g.hypothese)}` : "Hypothese: keine, der Vergleich ist nicht belastbar.", "");
    }
  }
  out.push(...quelleMd("Ergebnis", e.quelle), "");
  return out;
}

export interface MarkdownOptionen {
  /** HogQL der Quellen ausgeben (lang). Standard: nein */
  mitHogql?: boolean;
  /** höchstens so viele Zeilen je Tabelle. Standard 40 */
  maxZeilen?: number;
  /** Tabelle „Tiefe gegen Klicks“ der Seite (live aus PostHog geladen), steht dann als Abschnitt Heatmap nach den Bildern */
  heatmap?: HeatmapTabelle | null;
  /** Satz statt der Tabelle, wenn die Heatmap nicht geladen werden konnte */
  heatmapFehler?: string | null;
}

export function seitenAnalyseMarkdown(a: SeitenAnalyseAnsicht, opt: MarkdownOptionen = {}): string {
  const max = opt.maxZeilen ?? 40;
  const l = a.lage;
  const f = a.filter;
  const steckbrief = f.seite ? (a.seiten?.zeilen.find((x) => x.seite === f.seite)?.seiteInfo ?? a.auswahl.seiten.find((x) => x.key === f.seite)?.seiteInfo ?? seitenIdentitaet(f.seite)) : null;
  const ergebnis = f.ergebnis ?? "alle";
  const filter = [f.seite ? `Zielseite ${f.seite}` : null, f.kennung ? `Anzeige ${f.kennung}` : null, f.traffic !== "alle" ? `Traffic ${f.traffic}` : null, ergebnis !== "alle" ? `Ergebnis ${ERGEBNIS_LABEL[ergebnis]} (${ergebnis})` : null].filter(Boolean).join(", ");
  const z: string[] = [
    `# ${steckbrief ? `Seiten-Steckbrief ${seiteMd(steckbrief)}` : `Seiten-Analyse ${a.kunde.name}`}, ${a.zeitraum.von} bis ${a.zeitraum.bis} (${a.zeitraum.tage} Tage, ${a.zeitraum.zeitzone})`,
    "",
    `Ausschnitt: ${filter || "alles"}. Kunde ${a.kunde.name} (${a.kunde.id}). Vertrag Version ${a.version}.${steckbrief?.url ? ` [Seite öffnen](${steckbrief.url}).` : ""}`,
    ...(ergebnis !== "alle" && a.ergebnis ? [`Filter Ergebnis ${ERGEBNIS_LABEL[ergebnis]}: ${sauber(a.ergebnis.hinweis)} Checkout und Messung bleiben ungefiltert.${a.ergebnis.tageOhneGruppen.length ? ` Nicht gezählt, weil ohne Gruppen importiert: ${a.ergebnis.tageOhneGruppen.join(", ")}.` : ""}`] : []),
    `Lesart: Zellen der Schritte sind „Sitzungen · Anteil je Besuch einer Seite mit Kaufknopf“. Die Sitzungen zählen alle Einstiegsseiten, der Anteil nur Sitzungen, deren Einstiegsseite einen Kaufknopf hat. „${OHNE_KNOPF}“ heißt: die Einstiegsseite hat keinen, deshalb keine Quote. Kaufblock gesehen = buy_block_viewed, Kaufknopf im Bild = buy_zone_viewed, Kaufknopf geklickt = buy_button_clicked. Ein Schritt gilt erst ab dem Tag nach seinem ersten Ereignis als gemessen. Leer heißt nicht gemessen, nie 0. „(n<${BELASTBAR_AB_SITZUNGEN})“ heißt unter ${BELASTBAR_AB_SITZUNGEN} Sitzungen, nur Richtung. Harte Zahlen (Spend, Käufe, CPA, DB2) stehen im Tagesreport, nicht hier.`,
    "",
    "## Seiten",
    "",
    f.seite ? "Die Zeile dieser Seite aus der Übersicht. Alle Seiten: dieselbe Ansicht ohne `seite` (MCP: seiten_auflisten)." : "Alle Zielseiten des Zeitraums, meiste Sitzungen zuerst. Steckbrief einer Seite: dieselbe Ansicht mit `seite=<Schlüssel>` (MCP: seite_lesen).",
    "",
    ...tabelle(
      ["Seite", "Seitenart", "Schlüssel", "Adresse", "Sitzungen", "Anzeigen-Traffic", "Anzeigen", ...(["kaufblock", "kaufbereich", "kaufknopf", "kauf"] as const).map((x) => FUNNEL_SCHRITT_LABEL[x]), "Lesetiefe (Bildschirme, Median)", "Bilder gesehen (Median)", "Tempo", "Befunde", "Screenshot"],
      ["---", "---", "---", "---", "---:", "---:", "---", "---:", "---:", "---:", "---:", "---:", "---:", "---", "---:", "---"],
      (a.seiten?.zeilen ?? []).filter((x) => !f.seite || x.seite === f.seite).slice(0, max).map((x) => [
        `${sauber(x.seiteInfo.name)}${schwach(x.sitzungen)}`,
        x.seiteInfo.artLabel,
        `\`${sauber(x.seite)}\``,
        x.seiteInfo.url ? `[öffnen](${x.seiteInfo.url})` : "",
        String(x.sitzungen),
        pz(x.anteilAnzeigen),
        `${x.anzeigen.map((k) => kurz(k.name, 40)).join(", ")}${x.anzeigenWeitere ? ` + ${x.anzeigenWeitere}` : ""}`,
        ...(["kaufblock", "kaufbereich", "kaufknopf", "kauf"] as const).map((s) => {
          const w = x.schritte[s] ?? null;
          return w === null ? "" : x.hatKaufknopf ? `${w} · ${pz(x.quoten[s] ?? null)}` : `${w} · ${OHNE_KNOPF}`;
        }),
        x.lesetiefe ? `${komma(x.lesetiefe.bildschirme)} (${geraetName(x.lesetiefe.geraet)}, n ${x.lesetiefe.sitzungen})` : "",
        x.bilder ? `${x.bilder.median} von ${x.bilder.gesamt} (n ${x.bilder.sitzungen})` : "",
        x.tempo ? `${x.tempo.urteil} (${x.tempo.wert.toUpperCase()}, ${geraetName(x.tempo.geraet)})` : "",
        String(x.befunde),
        x.seiteInfo.bild ? "ja" : "",
      ]),
      "Keine Zielseite mit Sitzungen.",
    ),
    "## Lage",
    "",
    `Sitzungen ${l.kennzahlen.sitzungen}${l.kennzahlen.besucheMitKaufknopf === null || l.kennzahlen.besucheMitKaufknopf === undefined ? "" : `, davon ${l.kennzahlen.besucheMitKaufknopf} mit Einstieg auf einer Seite mit Kaufknopf (Basis der Quoten)`}${l.jeTag === null ? "" : `, im Mittel ${komma(l.jeTag, 0)} am Tag`}. Schwelle 500 am Tag: ${l.genug ? "erreicht" : "nicht erreicht, die Zahlen sind Tendenz"}.`,
    "",
    `| | Sitzungen | ${SCHRITT_KOPF} | Absprung | Scroll (Median) | Dauer (Median) | ohne Zustimmung |`,
    `|---|---:|${SCHRITT_STRICH}|---:|---:|---:|---:|`,
    `| Zeitraum | ${l.kennzahlen.sitzungen} | ${schritte(l.kennzahlen)} | ${pz(l.kennzahlen.absprung)} | ${l.kennzahlen.scrollMedian === null ? "" : `${komma(l.kennzahlen.scrollMedian)} %`} | ${sek(l.kennzahlen.dauerMedian)} | ${l.kennzahlen.ohneZustimmung} |`,
    ...(l.vorher ? [`| Zeitraum davor | ${l.vorher.sitzungen} | ${schritte(l.vorher)} | ${pz(l.vorher.absprung)} | ${l.vorher.scrollMedian === null ? "" : `${komma(l.vorher.scrollMedian)} %`} | ${sek(l.vorher.dauerMedian)} | ${l.vorher.ohneZustimmung} |`] : []),
    "",
    `Ankunft: ${l.ankunft.linkKlicks === null ? "keine Meta-Tageszahlen" : `${l.ankunft.linkKlicks} Link-Klicks bei Meta, ${l.ankunft.sitzungen} Sitzungen mit Kennung, Quote ${pz(l.ankunft.quote)}`}.`,
    "",
    ...tabelle(
      ["Anzeige", "Link-Klicks", "Sitzungen", "Ankunft"],
      ["---", "---:", "---:", "---:"],
      l.ankunft.jeAnzeige.slice(0, max).map((x) => [`${kurz(x.name, 60)} (${sauber(x.kennung)})`, String(x.linkKlicks), String(x.sitzungen), pz(x.quote)]),
      "Ankunft je Anzeige: keine Daten.",
    ),
    "### Verlauf je Tag",
    "",
    ...tabelle(
      ["Tag", "Sitzungen", ...MESS.map((s) => FUNNEL_SCHRITT_LABEL[s])],
      ["---", "---:", ...MESS.map(() => "---:")],
      l.verlauf.map((t) => [t.tag, t.importiert ? String(t.sitzungen) : "nicht importiert", ...MESS.map((s) => (t.importiert ? zahl(t.schritte[s] ?? null) : ""))]),
      "Kein Tag im Zeitraum.",
    ),
    ...ergebnisMd(a.ergebnis),
    "## Seitenverlauf",
    "",
    ...(a.seitenverlauf?.seiten.length
      ? [
          "Wo Kaufblock und Kaufknopf auf der Seite stehen (CSS-Pixel ab Seitenanfang, Median) und wie tief die Sitzungen kommen. „Bildschirme“ ist die Tiefe geteilt durch die Fensterhöhe: unter 1 heißt ohne Scrollen sichtbar. Leer heißt: das Theme meldet die Position noch nicht.",
          "",
          ...a.seitenverlauf.seiten.flatMap((s) => [
            `### ${seiteMd(s.seiteInfo, s.seite)}, ${s.sitzungen} Sitzungen${s.hatKaufknopf ? "" : `, ${OHNE_KNOPF} auf der Seite`}`,
            "",
            ...s.geraete.flatMap((g) => {
              const satz = seitenverlaufSatz(g);
              return satz ? [`${geraetName(g.geraet)}: ${satz}`] : g.position ? [] : [`${geraetName(g.geraet)}: Position von Kaufblock und Kaufknopf wird ab dem nächsten Theme-Stand gemessen.`];
            }),
            "",
            ...tabelle(
              ["Gerät", "Sitzungen", "mit Tiefe", "Seitenhöhe", "Fensterhöhe", "Kaufblock oben", "Kaufblock unten", "Kaufknopf oben", "Kaufknopf in Bildschirmen", "Block im ersten Bildschirm", "Knopf im ersten Bildschirm", "kommen bis zum Kaufknopf", "Kaufblock gesehen", "Kaufknopf im Bild", "Kaufknopf geklickt"],
              ["---", "---:", "---:", "---:", "---:", "---:", "---:", "---:", "---:", "---:", "---:", "---:", "---:", "---:", "---:"],
              s.geraete.map((g) => {
                const t = bildschirme(g.position?.knopfOben, g.fensterHoehe);
                return [
                  `${geraetName(g.geraet)}${schwach(g.sitzungen)}`,
                  String(g.sitzungen),
                  String(g.mitTiefe),
                  `${px(g.seitenHoehe)}${g.hoeheQuelle === "posthog" ? " (gerechnet)" : ""}`,
                  px(g.fensterHoehe),
                  px(g.position?.blockOben),
                  px(g.position?.blockUnten),
                  px(g.position?.knopfOben),
                  t === null ? "" : komma(t),
                  pz(g.position?.blockImErstenBildschirm),
                  pz(g.position?.knopfImErstenBildschirm),
                  pz(g.bisKaufknopf?.anteil),
                  ...(["kaufblock", "kaufbereich", "kaufknopf"] as const).map((x) => (g.schritte[x].sitzungen === null ? "" : `${g.schritte[x].sitzungen} · ${pz(g.schritte[x].quote)}`)),
                ];
              }),
              "Keine Sitzungen.",
            ),
            ...s.geraete
              .filter((g) => g.erreicht.length)
              .flatMap((g) => [`Erreichte Tiefe ${geraetName(g.geraet)} (Anteil der ${g.mitTiefe} Sitzungen mit gemessener Tiefe, Tiefe in Prozent der Seitenhöhe): ${g.erreicht.filter((e) => e.tiefe % 10 === 0 || e.tiefe === 5).map((e) => `${e.tiefe} %: ${pz(e.anteil)}`).join(", ")}.`, ""]),
            ...seiteLesenMd(s.geraete, s.versionen ?? []),
          ]),
        ]
      : ["Keine Sitzungen mit Tagesfakten im Ausschnitt.", ""]),
    "## Bilder",
    "",
    ...bilderMd(a, max),
    ...(opt.heatmap ? heatmapTabelleMarkdown(opt.heatmap) : opt.heatmapFehler ? ["## Heatmap", "", `Nicht geladen: ${sauber(opt.heatmapFehler)}`, ""] : []),
    "## Befunde",
    "",
    ...(a.befunde.length
      ? a.befunde.flatMap((b, i) => [
          `${i + 1}. **${sauber(b.titel)}** [${HEBEL[b.hebel]}, ${b.bereich}${b.belastbar ? "" : ", nur Richtung"}${b.verloren === null ? "" : `, rund ${Math.round(b.verloren)} Sitzungen`}]`,
          `   Seite: ${b.seite ? `${seiteMd(b.seite)}${b.seite.url ? ` ([öffnen](${b.seite.url}))` : ""}, Schlüssel \`${sauber(b.seite.key)}\`` : "ganzer Shop"}`,
          `   ${sauber(b.text)}`,
          `   Hypothese${b.belastbar ? "" : " (nur Richtung)"}: ${sauber(b.hypothese)}`,
          `   Prüfen: ${sauber(b.pruefen)}${b.links.length ? ` ${b.links.map((x) => `[${sauber(x.label)}](${x.url})`).join(", ")}` : ""}`,
        ])
      : ["Keine auffällige Stelle."]),
    "",
    "Ein Befund entscheidet über hinsehen und reparieren, nie über abschalten. Eine Hypothese nennt die erwartete Richtung, keine Zahl.",
    "",
    "## Funnel",
    "",
    "### Zielseiten (Kinder: Anzeigen, die dorthin führen)",
    "",
    ...funnelZeilen(a.funnel.zielseiten, 1),
    "### Kampagne, Ad Set, Anzeige",
    "",
    ...funnelZeilen(a.funnel.baum, 2),
    "### Ohne Anzeige und UTM ohne Meta-Anzeige",
    "",
    ...funnelZeilen([...(a.funnel.ohneAnzeige ? [a.funnel.ohneAnzeige] : []), ...(a.funnel.unzugeordnet ? [a.funnel.unzugeordnet] : [])], 1),
    "## Segmente",
    "",
    ...a.segmente.flatMap((s) => [
      `### ${SEGMENT_LABEL[s.art]}`,
      "",
      ...tabelle(
        ["Wert", "Sitzungen", "Anteil", ...MESS.map((m) => FUNNEL_SCHRITT_LABEL[m]), "Absprung", "Scroll", "Dauer", "gegen Rest"],
        ["---", "---:", "---:", ...MESS.map(() => "---:"), "---:", "---:", "---:", "---"],
        s.zeilen.slice(0, max).map((x) => [
          `${kurz(x.name, 40)}${schwach(x.sitzungen)}`,
          String(x.sitzungen),
          pz(x.anteil),
          ...schritte(x).split(" | "),
          pz(x.absprung),
          x.scrollMedian === null ? "" : `${komma(x.scrollMedian)} %`,
          sek(x.dauerMedian),
          x.gegenRest ? `${FUNNEL_SCHRITT_LABEL[x.gegenRest.schritt]} ${pz(x.gegenRest.quote)} gegen ${pz(x.gegenRest.rest)}, p ${komma(x.gegenRest.p, 3)}` : "",
        ]),
        "Keine Daten.",
      ),
    ]),
    "## Klicks",
    "",
    `Sitzungen mit mindestens einem Klick: ${a.klicks.mitKlick.sitzungen} (${pz(a.klicks.mitKlick.anteil)}).${a.klicks.gekuerzt ? " Liste gekürzt." : ""}`,
    "",
    ...tabelle(
      ["Element", "Rolle", "Abschnitt", "Seite", "Sitzungen", "Anteil", "Klicks", "danach Kaufknopf", "danach Kauf", "Rage-Klicks"],
      ["---", "---", "---", "---", "---:", "---:", "---:", "---:", "---:", "---:"],
      a.klicks.elemente.slice(0, max).map(element),
      "Keine Klicks im Ausschnitt.",
    ),
    "### Rage-Klicks",
    "",
    ...tabelle(
      ["Element", "Rolle", "Abschnitt", "Seite", "Sitzungen", "Anteil", "Klicks", "danach Kaufknopf", "danach Kauf", "Rage-Klicks"],
      ["---", "---", "---", "---", "---:", "---:", "---:", "---:", "---:", "---:"],
      a.klicks.rage.slice(0, max).map(element),
      "Keine Rage-Klicks.",
    ),
    "### Wege zum Kaufknopf",
    "",
    ...tabelle(
      ["Weg", "Sitzungen", "Anteil"],
      ["---", "---:", "---:"],
      a.klicks.kaufknopfWege.map((w) => [sauber(w.name), String(w.sitzungen), pz(w.anteil)]),
      "Keine Kaufknopf-Klicks.",
    ),
    "## Lesetiefe",
    "",
    ...tabelle(
      ["Seite", "Sitzungen", "Median", ...[10, 25, 50, 75, 90, 100].map((t) => `erreicht ${t} %`)],
      ["---", "---:", "---:", "---:", "---:", "---:", "---:", "---:", "---:"],
      a.lesetiefe.seiten.slice(0, max).map((s) => [
        `${seiteMd(s.seiteInfo, s.name)}${schwach(s.sitzungen)}`,
        String(s.sitzungen),
        s.median === null ? "" : `${komma(s.median)} %`,
        ...[10, 25, 50, 75, 90, 100].map((t) => pz(s.erreicht.find((e) => e.tiefe === t)?.anteil ?? null)),
      ]),
      "Keine gemessene Scrolltiefe.",
    ),
    "### Zeit bis zum Schritt (Sekunden ab dem ersten Seitenaufruf)",
    "",
    ...tabelle(
      ["Schritt", "Sitzungen", "25 %", "Median", "75 %"],
      ["---", "---:", "---:", "---:", "---:"],
      a.lesetiefe.zeitBis.map((t) => [FUNNEL_SCHRITT_LABEL[t.schritt], `${t.sitzungen}${schwach(t.sitzungen)}`, sek(t.p25), sek(t.median), sek(t.p75)]),
      "Keine Daten.",
    ),
    "## Tempo (Web Vitals, 75. Perzentil)",
    "",
    a.tempo.gemessen
      ? `Schwellen: ${(Object.keys(TEMPO_SCHWELLEN) as TempoWert[]).map((w) => `${w.toUpperCase()} gut bis ${TEMPO_SCHWELLEN[w].gut}${TEMPO_SCHWELLEN[w].einheit ? ` ${TEMPO_SCHWELLEN[w].einheit}` : ""}, schlecht über ${TEMPO_SCHWELLEN[w].schlecht}`).join("; ")}.`
      : "Das Projekt sendet keine $web_vitals.",
    "",
    ...tabelle(
      ["Seite", "Gerät", "Messungen", "LCP", "INP", "CLS", "FCP"],
      ["---", "---", "---:", "---", "---", "---", "---"],
      a.tempo.zeilen.slice(0, max).map((t) => [
        seiteMd(t.seiteInfo, t.name),
        sauber(t.geraet),
        `${t.messungen}${t.belastbar ? "" : " (wenig)"}`,
        ...(["lcp", "inp", "cls", "fcp"] as TempoWert[]).map((w) => {
          const v = t.werte[w];
          if (v.p75 === null) return "";
          return `${w === "cls" ? komma(v.p75, 3) : `${Math.round(v.p75)} ms`}${v.urteil ? ` ${v.urteil}` : ""}`;
        }),
      ]),
      "Keine Messungen.",
    ),
    "## Checkout",
    "",
    a.checkout.gemessen
      ? `Käufe ${zahl(a.checkout.kaeufe)}${a.checkout.umsatz ? `, Umsatz ${komma(a.checkout.umsatz.betrag, 2)} ${a.checkout.umsatz.waehrung}` : ""}, einer Sitzung zugeordnet ${pz(a.checkout.zugeordnet)}.`
      : "Das Shopify-Pixel hat im Zeitraum keinen Checkout-Schritt gemeldet.",
    "",
    ...tabelle(
      ["Schritt", "Checkouts", "Anteil am ersten Schritt"],
      ["---", "---:", "---:"],
      a.checkout.schritte.map((s) => [CHECKOUT_SCHRITT_LABEL[s.id], zahl(s.checkouts), pz(s.anteil)]),
      "Keine Daten.",
    ),
    "## Wege",
    "",
    "### Folgeseite nach dem Einstieg",
    "",
    ...tabelle(["Seite", "Sitzungen", "Anteil"], ["---", "---:", "---:"], a.wege.folgeseiten.slice(0, max).map((w) => [seiteMd(w.seiteInfo, w.name), String(w.sitzungen), pz(w.anteil)]), "Keine Daten."),
    "### Ausstiegsseite",
    "",
    ...tabelle(["Seite", "Sitzungen", "Anteil"], ["---", "---:", "---:"], a.wege.ausstieg.slice(0, max).map((w) => [seiteMd(w.seiteInfo, w.name), String(w.sitzungen), pz(w.anteil)]), "Keine Daten."),
    "## Messung",
    "",
    a.messung.verbindung.verbunden
      ? `PostHog Projekt ${a.messung.verbindung.projektId} (${a.messung.verbindung.region}), Import ${a.messung.verbindung.importStatus ?? ""}, letzter ${a.messung.verbindung.letzterImport ?? "nie"}${a.messung.verbindung.importFehler ? `, Fehler: ${sauber(a.messung.verbindung.importFehler)}` : ""}.`
      : "PostHog ist nicht verbunden.",
    `Importierte Tage ${a.messung.tageImportiert} von ${a.messung.tageGesamt}${a.messung.fehlendeTage.length ? `, es fehlen ${a.messung.fehlendeTage.join(", ")}` : ""}.`,
    `Ohne Zustimmung gezählt: ${a.messung.ohneZustimmung.sitzungen} Sitzungen (${pz(a.messung.ohneZustimmung.anteil)}), für sie gibt es keine Aufnahme und keine Kauf-Zuordnung.`,
    `Gemessene Tage je Schritt: ${MESS.map((s) => `${FUNNEL_SCHRITT_LABEL[s]} ${a.messung.gemessen[s]}`).join(", ")}.`,
    `UTM ohne passende Meta-Anzeige: ${a.messung.unzugeordnet.sitzungen} Sitzungen${a.messung.unzugeordnet.kennungen.length ? ` (${a.messung.unzugeordnet.kennungen.slice(0, 15).map(sauber).join(", ")})` : ""}. Ausgeschlossen (Tests): ${a.messung.ausgeschlossen}.`,
    "",
    ...tabelle(["Ereignis", "Ereignisse", "Sitzungen"], ["---", "---:", "---:"], a.messung.ereignisse.map((e) => [sauber(e.name), String(e.ereignisse), String(e.sitzungen)]), "Keine Ereignisse."),
    "## Quellen",
    "",
    ...(a.seiten ? quelleMd("Seiten", a.seiten.quelle) : []),
    ...quelleMd("Lage", l.quelle),
    ...quelleMd("Ankunft", l.ankunft.quelle),
    ...(a.seitenverlauf ? quelleMd("Seitenverlauf", a.seitenverlauf.quelle) : []),
    ...(a.bilder ? quelleMd("Bilder", a.bilder.quelle) : []),
    ...quelleMd("Funnel", a.funnel.quelle),
    ...a.segmente.flatMap((s) => quelleMd(`Segment ${SEGMENT_LABEL[s.art]}`, s.quelle)),
    ...quelleMd("Klicks", a.klicks.quelle),
    ...quelleMd("Lesetiefe", a.lesetiefe.quelle),
    ...quelleMd("Tempo", a.tempo.quelle),
    ...quelleMd("Checkout", a.checkout.quelle),
    ...quelleMd("Wege", a.wege.quelle),
    ...quelleMd("Messung", a.messung.quelle),
    "",
  ];
  if (opt.mitHogql) {
    const alle: [string, Quelle][] = [
      ["Lage", l.quelle],
      ["Klicks", a.klicks.quelle],
      ["Lesetiefe", a.lesetiefe.quelle],
      ["Tempo", a.tempo.quelle],
      ["Checkout", a.checkout.quelle],
      ["Wege", a.wege.quelle],
      ...a.segmente.map((s): [string, Quelle] => [`Segment ${SEGMENT_LABEL[s.art]}`, s.quelle]),
    ];
    z.push("## HogQL im Wortlaut", "");
    for (const [name, q] of alle) if (q.hogql) z.push(`### ${name}`, "", "```sql", q.hogql.trim(), "```", "");
  }
  if (a.legende.length) z.push("## Legende", "", ...a.legende.map((x) => `- \`${x.feld}\`: ${sauber(x.bedeutung)}`), "");
  return z.join("\n");
}

/** Nur die Übersicht der Seiten mit den Befunden je Seite, für `seiten_auflisten` */
export function seitenListeMarkdown(a: SeitenAnalyseAnsicht, opt: MarkdownOptionen = {}): string {
  const ganz = seitenAnalyseMarkdown(a, opt);
  const von = ganz.indexOf("## Seiten");
  const bis = ganz.indexOf("## Lage");
  const kopf = ganz.slice(0, von);
  const befunde = a.befunde.filter((b) => b.seite !== null);
  return [
    kopf.trimEnd(),
    "",
    ganz.slice(von, bis).trimEnd(),
    "",
    "## Befunde je Seite",
    "",
    ...(befunde.length ? befunde.map((b, i) => `${i + 1}. ${seiteMd(b.seite)}: **${sauber(b.titel)}**${b.belastbar ? "" : " (nur Richtung)"}. Hypothese: ${sauber(b.hypothese)}`) : ["Keine auffällige Stelle auf einer Seite."]),
    "",
  ].join("\n");
}

export function sitzungenMarkdown(a: SitzungenAnsicht): string {
  return [
    `# Sitzungen ${a.zeitraum.von} bis ${a.zeitraum.bis} (${a.zeitraum.zeitzone})`,
    "",
    `${a.sitzungen.length} Sitzungen, neueste zuerst.${a.gekuerzt ? " Es gibt mehr Treffer als geliefert." : ""}`,
    "",
    ...tabelle(
      ["Beginn", "Anzeige", "Zielseite", "Gerät", "Browser", "Land", "Dauer", "Seiten", "Scroll", "Klicks", "Rage", "bis Schritt", "Aufnahme"],
      ["---", "---", "---", "---", "---", "---", "---:", "---:", "---:", "---:", "---:", "---", "---"],
      a.sitzungen.map((s) => [
        s.beginn,
        kurz(s.anzeige ?? s.kennung ?? "", 40),
        seiteMd(s.seiteInfo, s.zielseite ?? ""),
        sauber(s.geraet),
        sauber(s.browser),
        sauber(s.land),
        sek(s.dauerSek),
        String(s.seitenaufrufe),
        s.scroll === null ? "" : `${komma(s.scroll, 0)} %`,
        String(s.klicks),
        s.rageKlicks ? String(s.rageKlicks) : "",
        FUNNEL_SCHRITT_LABEL[s.bis],
        s.aufnahmeLink ? `[ansehen](${s.aufnahmeLink})` : s.ohneZustimmung ? "ohne Zustimmung" : "keine",
      ]),
      "Keine Sitzung passt.",
    ),
    ...quelleMd("Sitzungen", a.quelle),
    "",
  ].join("\n");
}
