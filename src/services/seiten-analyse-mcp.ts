/**
 * CLAUDE-CONNECTOR · Werkzeuge der Seiten-Analyse (PostHog), nur lesend.
 *
 * Claude liest dieselbe Ansicht wie die Oberfläche (ladeSeitenAnalyse) als Markdown: Seiten, Lage, Seitenverlauf, Bilder,
 * Befunde mit Seite und Hypothese, Funnel je Zielseite und Anzeige, Segmente, Klicks, Lesetiefe, Tempo, Checkout, Wege,
 * Messung, jeweils mit Quelle. `seiten_auflisten` liefert nur die Übersicht der Seiten, `seite_lesen` den Steckbrief
 * einer Seite mit der Heatmap als Tabelle. Einzelne Sitzungen mit Link zur Aufnahme und die Heatmap kommen live aus
 * PostHog. Eingehängt in src/services/matrix-mcp.ts.
 */
import { prisma } from "@/lib/prisma";
import { PosthogApiError } from "@/lib/posthog-api";
import { SeitenFunnelFehler } from "@/services/seiten-funnel-service";
import { ladeSeitenAnalyse, ladeSitzungen } from "@/services/seiten-analyse-service";
import { ladeHeatmapTabelle, type HeatmapTabelle } from "@/services/seiten-analyse-heatmap";
import { seitenAnalyseMarkdown, seitenListeMarkdown, sitzungenMarkdown } from "@/services/seiten-analyse-markdown";
import { SeitenAnalyseAbfrageSchema, SitzungenAbfrageSchema } from "@/types/seiten-analyse";

type Inhalt = { type: "text"; text: string };
interface Ergebnis {
  content: Inhalt[];
  isError?: boolean;
}

const TAG = { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: "JJJJ-MM-TT, Tag in der Zeitzone der PostHog-Verbindung" } as const;
const ERGEBNIS = {
  type: "string",
  enum: ["alle", "gekauft", "abbrecher", "nicht_gekauft"],
  description:
    "Ergebnis der Sitzung: gekauft = Sitzung mit zugeordnetem Kauf, abbrecher = Kaufknopf geklickt oder Warenkorb oder Checkout gestartet, aber kein Kauf, nicht_gekauft = alle ohne zugeordneten Kauf (enthält die Abbrecher). Käufe lassen sich nur Besuchern mit Cookie-Zustimmung zuordnen. Üblich zusammen mit traffic=anzeigen.",
} as const;
const TRAFFIC = { type: "string", enum: ["alle", "anzeigen", "ohne"], description: "anzeigen = nur Sitzungen mit utm_content, ohne = nur Sitzungen ohne" } as const;
const SCHRITT = {
  type: "string",
  enum: ["kaufblock", "kaufbereich", "kaufknopf", "warenkorb", "checkout", "kauf"],
  description: "kaufblock = Kaufblock gesehen, kaufbereich = Kaufknopf im Bild, kaufknopf = Kaufknopf geklickt",
} as const;

export const SEITEN_ANALYSE_ANLEITUNG = `Seiten-Analyse (PostHog): was Besucher auf den Seiten tun, je Zielseite und je Anzeige. Ziel: erkennen, was an Produktseiten, Landingpages und Pre-Sale-Seiten zu verbessern ist, und daraus Hypothesen bilden.
1. seiten_auflisten liefert alle Zielseiten eines Kunden mit Name, Seitenart, Adresse, Schlüssel, Kennzahlen und den Befunden je Seite. Damit beginnen.
2. seite_lesen liefert den Steckbrief einer Seite (Schlüssel aus seiten_auflisten): Seitenverlauf, Bilder (wie viele Bilder gesehen werden), Heatmap als Tabelle (Tiefe in Bildschirmen gegen Klicks), Befunde mit Hypothese, Klicks, Anzeigen, Segmente, Tempo, Wege.
3. seiten_analyse_lesen liefert die ganze Ansicht eines Kunden als Markdown, mit seite, kennung oder traffic eingegrenzt.
4. sitzungen_auflisten liefert einzelne Sitzungen mit Link zur Aufnahme, z. B. erreicht=kaufbereich und nicht=kaufknopf (Kaufknopf im Bild, nicht geklickt), oder ergebnis=gekauft mit traffic=anzeigen (Käufer aus Anzeigen).
5. Filter ergebnis (alle, gekauft, abbrecher, nicht_gekauft) gibt es in seiten_analyse_lesen, seite_lesen und sitzungen_auflisten. seite_lesen zeigt im Abschnitt Ergebnis immer den Vergleich Käufer gegen Nichtkäufer an der Seite: was Käufer gelesen und gesehen haben, das Nichtkäufer nicht gesehen haben. Unter 5 Sitzungen einer Gruppe sind das einzelne Beispiele, unter 30 nur eine Richtung: daraus nie einen Befund oder eine Hypothese ableiten, sondern sagen, wie viele Sitzungen fehlen. Ein Unterschied ist ein Zusammenhang, kein Beweis.
Eine Seite ist immer mit Name, Seitenart und Adresse genannt (z. B. „Alpenquell Classic · Ansicht Vorsorge (Produktseite) · alpenquell-shop.example/products/alpenquell-classic?view=vorsorge“). Jeder Befund trägt eine Hypothese „Wenn wir X ändern, dann Y, weil Z“: sie nennt die erwartete Richtung, nie eine Zahl, und ist bei „nur Richtung“ nicht belastbar.
Schritte: Kaufblock gesehen (kaufblock, der Block um Preis, Varianten, Angebot und Knopf ist sichtbar), Kaufknopf im Bild (kaufbereich, der Knopf ist zur Hälfte im Bild), Kaufknopf geklickt (kaufknopf), Warenkorb, Checkout, Kauf.
Lesart: Zellen sind „Sitzungen · Anteil je Besuch einer Seite mit Kaufknopf“: die Quote zählt nur Sitzungen, deren Einstiegsseite einen Kaufknopf hat, Startseite und Blog stehen nicht im Nenner. Ein Schritt gilt erst ab dem Tag nach seinem ersten Ereignis als gemessen, leer heißt nicht gemessen. Der Abschnitt Seitenverlauf zeigt, wo Kaufblock und Kaufknopf auf der Seite stehen und wie viele Sitzungen so tief kommen. Zeilen unter 30 Sitzungen sind nur Richtung. Ein Befund entscheidet über hinsehen und reparieren, nie über abschalten. Harte Zahlen (Spend, Käufe, CPA, Gewinn) stehen im Tagesreport, nicht hier. Zahlen immer mit Basis (n) und Quelle nennen, nichts hochrechnen.`;

export const SEITEN_ANALYSE_TOOLS = [
  {
    name: "seiten_analyse_lesen",
    title: "Seiten-Analyse lesen",
    description:
      "Verhalten auf den Seiten eines Kunden aus PostHog als Markdown: Funnel Besuch bis Kauf, Ankunft der Meta-Klicks, Seitenverlauf (Position von Kaufblock und Kaufknopf, erreichte Tiefe), Befunde mit Beleg, Funnel je Zielseite und je Kampagne, Ad Set, Anzeige, Segmente (Gerät, In-App-Browser, Land, Uhrzeit), geklickte Elemente, Rage-Klicks, Lesetiefe, Web Vitals, Checkout-Schritte, Folgeseiten, Stand der Messung, Quellen. Ohne Zeitraum die 7 Tage bis heute.",
    inputSchema: {
      type: "object",
      properties: {
        kunde_id: { type: "string" },
        von: TAG,
        bis: TAG,
        seite: { type: "string", description: "Zielseiten-Schlüssel aus der Ansicht, z. B. alpenquell-shop.example/products/alpenquell-classic?view=vorsorge" },
        kennung: { type: "string", description: "utm_content der Anzeige, z. B. WB-02-A-pension-parkplatz" },
        traffic: TRAFFIC,
        ergebnis: ERGEBNIS,
        mit_hogql: { type: "boolean", description: "Abfragen im Wortlaut anhängen (lang)" },
        als_json: { type: "boolean", description: "Rohdaten als JSON statt Markdown (groß)" },
      },
      required: ["kunde_id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "seiten_auflisten",
    title: "Seiten auflisten",
    description:
      "Alle Zielseiten eines Kunden im Zeitraum als Markdown, meiste Sitzungen zuerst: Name, Seitenart (Produktseite, Landingpage, Pre-Sale-Seite, Advertorial, Listicle, Startseite, Kollektion, Blog, Warenkorb, Sonstige), Schlüssel, Adresse, Sitzungen, Anteil Anzeigen-Traffic, Anzeigen, Kaufblock gesehen, Kaufknopf im Bild, Kaufknopf geklickt, Kauf, Lesetiefe in Bildschirmen, gesehene Bilder, Tempo, Zahl der Befunde, dazu die Befunde je Seite mit Hypothese. Ohne Zeitraum die 7 Tage bis heute.",
    inputSchema: {
      type: "object",
      properties: { kunde_id: { type: "string" }, von: TAG, bis: TAG },
      required: ["kunde_id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "seite_lesen",
    title: "Seite lesen",
    description:
      "Steckbrief einer Zielseite als Markdown: Identität (Name, Seitenart, Adresse), Ergebnis (Sitzungen je Gruppe und der Vergleich Käufer gegen Nichtkäufer: Lesetiefe, Abschnitte, Bilder), Seitenverlauf (Position von Kaufblock und Kaufknopf, erreichte Tiefe), Bilder (k von n Bildern gesehen, je Bild der Anteil), Heatmap als Tabelle (Tiefe in Bildschirmen gegen Klicks, Rage-Klicks, tote Klicks, live aus PostHog), Befunde mit Hypothese, Anzeigen mit Funnel, Klicks, Segmente, Tempo, Wege, Messung. Der Schlüssel der Seite kommt aus seiten_auflisten.",
    inputSchema: {
      type: "object",
      properties: {
        kunde_id: { type: "string" },
        seite: { type: "string", description: "Zielseiten-Schlüssel, z. B. alpenquell-shop.example/products/alpenquell-classic?view=vorsorge" },
        von: TAG,
        bis: TAG,
        kennung: { type: "string", description: "utm_content der Anzeige: nur Besucher dieser Anzeige" },
        traffic: TRAFFIC,
        ergebnis: ERGEBNIS,
        geraet: { type: "string", enum: ["handy", "desktop"], description: "Gerät der Heatmap, Standard handy" },
      },
      required: ["kunde_id", "seite"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "sitzungen_auflisten",
    title: "Sitzungen auflisten",
    description:
      "Einzelne Sitzungen live aus PostHog, neueste zuerst, mit Anzeige, Zielseite, Gerät, Dauer, Scrolltiefe, Klicks, letztem erreichten Schritt und Link zur Aufnahme. Filter erreicht und nicht grenzen auf Aussteiger ein (erreicht=kaufbereich, nicht=kaufknopf: Kaufknopf im Bild, nicht geklickt).",
    inputSchema: {
      type: "object",
      properties: {
        kunde_id: { type: "string" },
        von: TAG,
        bis: TAG,
        seite: { type: "string" },
        kennung: { type: "string" },
        traffic: TRAFFIC,
        ergebnis: ERGEBNIS,
        geraet: { type: "string", description: "Mobile, Desktop oder Tablet" },
        erreicht: SCHRITT,
        nicht: SCHRITT,
        limit: { type: "integer", minimum: 1, maximum: 200, description: "Standard 50" },
      },
      required: ["kunde_id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
] as const;

const text = (t: string): Inhalt => ({ type: "text", text: t });
const fehler = (m: string): Ergebnis => ({ content: [text(m)], isError: true });

async function kunde(agencyId: string, id: unknown): Promise<{ id: string; name: string } | null> {
  if (typeof id !== "string" || !id) return null;
  return prisma.client.findFirst({ where: { id, agencyId }, select: { id: true, name: true } });
}

/** Werte, die das Schema kennt, aus den Argumenten holen (leere Texte fallen weg) */
function felder(a: Record<string, unknown>, namen: string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const n of namen) {
    const v = a[n];
    if (v === undefined || v === null || (typeof v === "string" && !v.trim())) continue;
    out[n] = v;
  }
  return out;
}

export function istSeitenAnalyseTool(name: string): boolean {
  return SEITEN_ANALYSE_TOOLS.some((t) => t.name === name);
}

export async function rufeSeitenAnalyseTool(agencyId: string, name: string, a: Record<string, unknown>): Promise<Ergebnis> {
  try {
    const k = await kunde(agencyId, a.kunde_id);
    if (!k) return fehler("Kunde nicht gefunden oder gehört nicht zu dieser Agentur (siehe kunden_auflisten)");
    if (name === "seiten_analyse_lesen") {
      const p = SeitenAnalyseAbfrageSchema.safeParse(felder(a, ["von", "bis", "seite", "kennung", "traffic", "ergebnis"]));
      if (!p.success) return fehler(`Ungültige Angabe: ${p.error.issues.map((i) => i.path.join(".")).join(", ")}`);
      const { format: _format, ...abfrage } = p.data;
      void _format;
      const ansicht = await ladeSeitenAnalyse(k.id, abfrage);
      return { content: [text(a.als_json === true ? JSON.stringify(ansicht) : seitenAnalyseMarkdown(ansicht, { mitHogql: a.mit_hogql === true }))] };
    }
    if (name === "seiten_auflisten") {
      const p = SeitenAnalyseAbfrageSchema.safeParse(felder(a, ["von", "bis"]));
      if (!p.success) return fehler(`Ungültige Angabe: ${p.error.issues.map((i) => i.path.join(".")).join(", ")}`);
      return { content: [text(seitenListeMarkdown(await ladeSeitenAnalyse(k.id, { von: p.data.von, bis: p.data.bis })))] };
    }
    if (name === "seite_lesen") {
      const p = SeitenAnalyseAbfrageSchema.safeParse(felder(a, ["von", "bis", "seite", "kennung", "traffic", "ergebnis"]));
      if (!p.success || !p.data.seite) return fehler("Ungültige Angabe: seite (Schlüssel aus seiten_auflisten), von und bis im Format JJJJ-MM-TT, ergebnis alle, gekauft, abbrecher oder nicht_gekauft");
      const geraet = a.geraet === "desktop" ? "desktop" : "handy";
      const ausschnitt = { kennung: p.data.kennung, traffic: p.data.traffic, ergebnis: p.data.ergebnis };
      const ansicht = await ladeSeitenAnalyse(k.id, { von: p.data.von, bis: p.data.bis, seite: p.data.seite, ...ausschnitt });
      // Die Heatmap kommt live aus PostHog: scheitert sie, bleibt der Steckbrief aus der Datenbank lesbar
      let heatmap: HeatmapTabelle | null = null;
      let heatmapFehler: string | null = null;
      try {
        const tage = ansicht.zeitraum.tage;
        heatmap = tage <= 31 ? await ladeHeatmapTabelle(k.id, { seite: p.data.seite, von: ansicht.zeitraum.von, bis: ansicht.zeitraum.bis, geraet, ...ausschnitt }) : null;
        if (tage > 31) heatmapFehler = "Zeitraum über 31 Tage, die Heatmap gibt es für höchstens 31 Tage.";
      } catch (err) {
        heatmapFehler = err instanceof SeitenFunnelFehler || err instanceof PosthogApiError ? err.message : "PostHog hat die Heatmap nicht geliefert.";
      }
      return { content: [text(seitenAnalyseMarkdown(ansicht, { heatmap, heatmapFehler }))] };
    }
    if (name === "sitzungen_auflisten") {
      const p = SitzungenAbfrageSchema.safeParse({ limit: 50, ...felder(a, ["von", "bis", "seite", "kennung", "traffic", "ergebnis", "geraet", "erreicht", "nicht", "limit"]) });
      if (!p.success) return fehler(`Ungültige Angabe: ${p.error.issues.map((i) => i.path.join(".")).join(", ")}`);
      return { content: [text(sitzungenMarkdown(await ladeSitzungen(k.id, p.data)))] };
    }
    return fehler(`Unbekanntes Werkzeug ${name}`);
  } catch (err) {
    if (err instanceof SeitenFunnelFehler || err instanceof PosthogApiError) return fehler(err.message);
    console.error("[MCP Seiten-Analyse]", name, err instanceof Error ? err.message : err);
    return fehler("Interner Fehler in Zovany. Bitte später erneut versuchen.");
  }
}
