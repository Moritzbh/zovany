/**
 * CLAUDE-CONNECTOR · Werkzeuge des Event-Kalenders.
 *
 * `events_lesen` liefert Markt und Anlässe einer Brand als Markdown, `event_entscheiden` schreibt Entscheidung, Angebot,
 * Fenster und Notiz zu einem Anlass oder legt einen eigenen Anlass an. Eingehängt in src/services/matrix-mcp.ts.
 */
import { prisma } from "@/lib/prisma";
import { EventKalenderFehler, eventKalenderMarkdown, ladeEventKalender, speichereAnlass, speichereAnlassKampagnen } from "@/services/event-kalender-service";
import { AnlassEingabeSchema } from "@/types/event-kalender";

type Inhalt = { type: "text"; text: string };
interface Ergebnis {
  content: Inhalt[];
  isError?: boolean;
}

const TAG = { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: "JJJJ-MM-TT" } as const;

export const EVENT_KALENDER_ANLEITUNG = `Event-Kalender: welche Anlässe (Black Friday, Muttertag, Thanksgiving, eigene Anlässe) im Markt der Brand anstehen und was die Brand dazu entschieden hat.
1. events_lesen liefert Markt, Quelle des Markts und die Anlässe mit Termin, Angebotsfenster, Vorbereitung ab, Entscheidung, Angebot und Notiz.
2. event_entscheiden schreibt zu einem Anlass die Entscheidung (offen, dabei, auslassen), das Angebot, das Fenster und eine Notiz. Für einen Anlass aus dem Katalog schluessel, jahr und termin aus events_lesen verwenden. Ohne schluessel entsteht ein eigener Anlass mit name und termin.
events_lesen (als_json) liefert außerdem brand: Produkte mit Bestand, Abverkauf und Reichweite (für Rabattstufen) und Creatives der letzten 90 Tage mit Käufen, CPA, Hook-, Hold-Rate und Abfall. Regeln und Schwellen gehören der Brand, es gibt keine festen Vorgaben; Vorschläge (Snocks-Matrix, Iron-Schwellen) nur als Startwert nennen.
Der Markt kommt aus dem Meta-Spend je Land der letzten 30 Tage, sofern er nicht von Hand festgelegt ist. Termine sind gerechnet, der Vorlauf ist ein Planungswert. 3. event_entscheiden nimmt auch den Plan: plan (phasen mit id, name, von, bis, botschaft, budgetTag; aufgaben mit id, text, faellig, erledigt; budgetGesamt, ziel, ergebnis, learning; rabattRegel und rabatte je Produkt; schwellen für Hook, Hold, Abfall und Bilderanteil; kongruenz mit begriffe und geprüften seiten) ersetzt den gespeicherten Plan als Ganzes, also vorher mit events_lesen (als_json) lesen und ergänzen. kampagnen (id, name, bucket, budgetTag, zweck, phaseId, adsets mit anzeigen) ersetzt die Kampagnen des Anlasses und legt sie als Entwürfe ins Kampagnen-Board. Vorhandene IDs beibehalten, neue IDs frei wählen (kurz, eindeutig).
Eine Entscheidung nur schreiben, wenn der Nutzer sie getroffen hat. Keine Rabatthöhe und kein Angebot erfinden.`;

export const EVENT_KALENDER_TOOLS = [
  {
    name: "events_lesen",
    title: "Event-Kalender lesen",
    description:
      "Markt der Brand (Länder, Quelle, Spend-Anteile) und die kommenden Anlässe als Markdown: Termin, Angebotsfenster, Vorbereitung ab, Entscheidung, Angebot, Notiz. Standard sind die nächsten 120 Tage.",
    inputSchema: {
      type: "object",
      properties: {
        kunde_id: { type: "string" },
        tage: { type: "integer", minimum: 14, maximum: 365, description: "Wie weit voraus, Standard 120" },
        als_json: { type: "boolean", description: "Rohdaten als JSON statt Markdown, mit Schlüssel, Jahr und Termin je Anlass" },
      },
      required: ["kunde_id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "event_entscheiden",
    title: "Entscheidung zu einem Anlass schreiben",
    description:
      "Schreibt Entscheidung, Angebot, Angebotsfenster, Vorlauf und Notiz zu einem Anlass. Mit schluessel, jahr und termin für einen Katalogtermin, mit eigen_id für einen vorhandenen eigenen Anlass, sonst entsteht ein eigener Anlass aus name und termin. Nicht genannte Felder bleiben unverändert.",
    inputSchema: {
      type: "object",
      properties: {
        kunde_id: { type: "string" },
        schluessel: { type: "string", description: "Katalogschlüssel aus events_lesen (als_json), z. B. black-friday" },
        jahr: { type: "integer" },
        termin: TAG,
        eigen_id: { type: "string" },
        name: { type: "string" },
        termin_bis: TAG,
        kaufanlass: { type: "string" },
        entscheidung: { type: "string", enum: ["offen", "dabei", "auslassen"] },
        angebot: { type: "string" },
        angebot_von: TAG,
        angebot_bis: TAG,
        vorlauf_tage: { type: "integer", minimum: 0, maximum: 365 },
        notiz: { type: "string" },
        plan: { type: "object", description: "Ganzer Plan des Anlasses, ersetzt den gespeicherten: { phasen: [{id,name,von,bis,botschaft,budgetTag}], aufgaben: [{id,text,faellig,erledigt}], budgetGesamt, ziel, ergebnis, learning }" },
        kampagnen: { type: "array", items: { type: "object" }, description: "Alle Kampagnen des Anlasses, ersetzt die bisherigen: [{id,name,bucket: testing|umsatz|sonstiges,budgetTag,zweck,phaseId,adsets:[{id,name,stufe,anzeigen:[{id,kennung,name,winkel}]}]}]" },
      },
      required: ["kunde_id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
  },
] as const;

export function istEventKalenderTool(name: string): boolean {
  return EVENT_KALENDER_TOOLS.some((t) => t.name === name);
}

const text = (t: string): Inhalt => ({ type: "text", text: t });
const fehler = (m: string): Ergebnis => ({ content: [text(m)], isError: true });

export async function rufeEventKalenderTool(agencyId: string, name: string, a: Record<string, unknown>): Promise<Ergebnis> {
  try {
    if (typeof a.kunde_id !== "string" || !a.kunde_id) return fehler("kunde_id fehlt (siehe kunden_auflisten)");
    const k = await prisma.client.findFirst({ where: { id: a.kunde_id, agencyId }, select: { id: true, name: true } });
    if (!k) return fehler("Brand nicht gefunden oder gehört nicht zu dieser Agentur (siehe kunden_auflisten)");

    if (name === "events_lesen") {
      const kalender = await ladeEventKalender(k.id);
      const tage = typeof a.tage === "number" && a.tage >= 14 && a.tage <= 365 ? Math.round(a.tage) : 120;
      if (a.als_json === true) return { content: [text(JSON.stringify({ heute: kalender.heute, waehrung: kalender.waehrung, markt: kalender.markt, zahlen: kalender.zahlen, kommend: kalender.kommend, vorlagen: kalender.vorlagen, brand: kalender.brand }))] };
      return { content: [text(eventKalenderMarkdown(kalender, k.name, tage))] };
    }

    if (name === "event_entscheiden") {
      const roh: Record<string, unknown> = {
        eigenId: a.eigen_id,
        schluessel: a.schluessel,
        jahr: a.jahr,
        name: a.name,
        von: a.termin,
        bis: a.termin_bis,
        kaufanlass: a.kaufanlass,
        entscheidung: a.entscheidung,
        angebot: a.angebot,
        angebotVon: a.angebot_von,
        angebotBis: a.angebot_bis,
        vorlaufTage: a.vorlauf_tage,
        notiz: a.notiz,
        plan: a.plan,
        kampagnen: a.kampagnen,
      };
      // nur genannte Felder weitergeben, damit nichts still geleert wird
      for (const f of Object.keys(roh)) if (roh[f] === undefined || roh[f] === null) delete roh[f];
      const p = AnlassEingabeSchema.safeParse(roh);
      if (!p.success) return fehler(`Ungültige Angabe: ${p.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`);
      const { kampagnen, ...eingabe } = p.data;
      const id = await speichereAnlass(k.id, eingabe);
      if (kampagnen) await speichereAnlassKampagnen(k.id, eingabe.schluessel ? `${eingabe.schluessel}:${eingabe.jahr}:${eingabe.von}` : `eigen:${id}`, kampagnen, null);
      const kalender = await ladeEventKalender(k.id);
      const anlass = [...kalender.kommend, ...kalender.vergangen].find((x) => (x.eigen ? x.id === `eigen:${id}` : x.schluessel === p.data.schluessel && x.jahr === p.data.jahr && x.von === p.data.von));
      return { content: [text(JSON.stringify({ gespeichert: true, anlass: anlass ?? null }))] };
    }
    return fehler(`Unbekanntes Werkzeug ${name}`);
  } catch (err) {
    if (err instanceof EventKalenderFehler) return fehler(err.message);
    console.error("[Event-Kalender MCP]", name, err instanceof Error ? err.message : err);
    return fehler("Der Event-Kalender konnte nicht geladen werden");
  }
}
