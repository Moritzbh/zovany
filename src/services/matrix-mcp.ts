/**
 * CLAUDE-CONNECTOR · Werkzeuge des MCP-Servers (/api/mcp).
 *
 * Claude füllt die Creative-Matrix selbst, im Chat und über das Abo des Nutzers, ohne Anthropic-Schlüssel in Zovany:
 * `creatives_zum_ausfuellen` liefert je Creative Text, Ziel-URL, Kampagne, leere Spalten und das Bild, Claude
 * entscheidet und schreibt mit `zellen_setzen` zurück. Dieselben Regeln wie in der App: nur leere Zellen (außer
 * ausdrücklich überschreiben), Herkunft „ki“, Performance setzt nur, wer es ausdrücklich will.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { alsQuelle, alsWerte, baueMatrix, findeSpalte, freieId, ladeKopf, loeseWerte, MatrixFehler, schreibeSpalten, SpaltenKonflikt, uebernehmeAusKonto } from "@/services/creative-matrix-service";
import { fuelleMitRegeln } from "@/services/creative-matrix-auto";
import { SpalteSchema, type MatrixSpalte } from "@/types/creative-matrix";
import type { BrandProfileData } from "@/types/growth-loop";
import { istSeitenAnalyseTool, rufeSeitenAnalyseTool, SEITEN_ANALYSE_ANLEITUNG, SEITEN_ANALYSE_TOOLS } from "@/services/seiten-analyse-mcp";
import { ANGLE_ANLEITUNG, ANGLE_TOOLS, istAngleTool, rufeAngleTool } from "@/services/angle-mcp";
import { EVENT_KALENDER_ANLEITUNG, EVENT_KALENDER_TOOLS, istEventKalenderTool, rufeEventKalenderTool } from "@/services/event-kalender-mcp";
import { CREATIVE_ANLEITUNG, CREATIVE_TOOLS, istCreativeTool, rufeCreativeTool } from "@/services/creative-mcp";

export type McpInhalt = { type: "text"; text: string } | { type: "image"; data: string; mimeType: string };
export interface McpErgebnis {
  content: McpInhalt[];
  isError?: boolean;
}

export const MCP_ANLEITUNG = `Zovany ist ein Werkzeug für Meta-Ads von E-Com-Brands. Über diesen Connector liest und füllst du die Creative-Matrix: je Creative eine Zeile, je strategischer Entscheidung eine Spalte (Angebot, Funnel-Stufe, Avatar, Bewusstseinsstufe, Kaufmotiv, Emotion, Content-Säule, Ad-Typ, Format, Creator-Merkmale, Performance).

So füllst du die Matrix eines Kunden:
1. kunden_auflisten, Kunden wählen.
2. Wenn die Matrix leer ist: aus_konto_uebernehmen.
3. creatives_zum_ausfuellen (liefert je Creative Text, Ziel-URL, Kampagne, leere Spalten und das Bild).
4. Entscheide je Creative und schreibe mit zellen_setzen zurück. Wiederholen, bis nichts mehr offen ist.

Regeln fürs Ausfüllen: Vorhandene Optionen exakt verwenden, neue nur, wenn keine passt (kurz, konkret, gleiche Sache immer gleich benannt). Avatar immer als konkreter Mensch mit Situation (z. B. „Sorgende Tochter 45+“), nie „Avatar 1“, insgesamt höchstens sechs. Angebot = konkretes Produkt bzw. Angebot. Bewusstseinsstufe nach Eugene Schwartz. Creator-Merkmale nur, wenn im Bild erkennbar. Performance nicht setzen, außer der Nutzer sagt es. Nichts erfinden, lieber leer lassen.

${SEITEN_ANALYSE_ANLEITUNG}

${ANGLE_ANLEITUNG}

${EVENT_KALENDER_ANLEITUNG}

${CREATIVE_ANLEITUNG}`;

const TOOLS = [
  {
    name: "kunden_auflisten",
    title: "Kunden auflisten",
    description: "Alle Kunden der Agentur mit Zahl der Creatives in der Matrix und wie viele noch nicht ausgefüllt sind.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: "matrix_lesen",
    title: "Creative-Matrix lesen",
    description:
      "Spalten (mit Optionen) und Zeilen eines Kunden mit lesbaren Werten, Herkunft je Zelle (auto, ki, sonst von Hand), Spend-Anteil 28 Tage und die Auswertung je Merkmal (Winner, Breakthroughs).",
    inputSchema: {
      type: "object",
      properties: {
        kunde_id: { type: "string" },
        max_zeilen: { type: "integer", minimum: 1, maximum: 300, description: "Standard 150, neueste zuerst" },
      },
      required: ["kunde_id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "creatives_zum_ausfuellen",
    title: "Creatives zum Ausfüllen holen",
    description:
      "Die nächsten Creatives, die noch nicht ausgefüllt wurden: je Creative zeile_id, leere Spalten, Anzeigentext, Headline, Ziel-URL, Kampagne, schon gesetzte Werte und das Bild. Dazu Markenprofil und die Spalten mit ihren Optionen. Setzt vorher kostenlos, was sich ohne Urteil ergibt (Angebot aus der URL, Funnel-Stufe aus Namen, Format).",
    inputSchema: {
      type: "object",
      properties: {
        kunde_id: { type: "string" },
        anzahl: { type: "integer", minimum: 1, maximum: 10, description: "Standard 6" },
        mit_bildern: { type: "boolean", description: "Standard true" },
        auch_erledigte: { type: "boolean", description: "Auch Creatives, die schon ausgefüllt wurden, sofern Zellen leer sind" },
      },
      required: ["kunde_id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false },
  },
  {
    name: "zellen_setzen",
    title: "Zellen setzen",
    description:
      "Schreibt Werte in die Matrix. werte: Spalten-ID oder Spaltenname → Optionsname (Auswahl), Text oder Zahl. Unbekannte Auswahlwerte werden als neue Option angelegt. Standard: nur leere Zellen, von Hand gesetzte Werte bleiben. Markiert die Zeilen als ausgefüllt.",
    inputSchema: {
      type: "object",
      properties: {
        kunde_id: { type: "string" },
        zeilen: {
          type: "array",
          minItems: 1,
          maxItems: 50,
          items: {
            type: "object",
            properties: {
              zeile_id: { type: "string" },
              werte: { type: "object", additionalProperties: { type: ["string", "number", "null"] } },
            },
            required: ["zeile_id", "werte"],
            additionalProperties: false,
          },
        },
        ueberschreiben: { type: "boolean", description: "Auch belegte Zellen ändern (nur, wenn der Nutzer es will)" },
      },
      required: ["kunde_id", "zeilen"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
  },
  {
    name: "aus_konto_uebernehmen",
    title: "Anzeigen aus dem Konto übernehmen",
    description: "Legt für jede importierte Meta-Anzeige mit Spend der letzten 90 Tage, die noch keine Zeile hat, eine Zeile an und setzt Angebot, Funnel-Stufe, Plattform und Format ohne KI.",
    inputSchema: { type: "object", properties: { kunde_id: { type: "string" } }, required: ["kunde_id"], additionalProperties: false },
    annotations: { readOnlyHint: false, idempotentHint: true },
  },
  {
    name: "spalte_hinzufuegen",
    title: "Spalte hinzufügen",
    description: "Neue Spalte in der Matrix eines Kunden, z. B. eine weitere Merkmalsspalte mit Optionen.",
    inputSchema: {
      type: "object",
      properties: {
        kunde_id: { type: "string" },
        name: { type: "string" },
        gruppe: { type: "string", description: "z. B. Produkt, Avatar, Creator, Anzeige, Ergebnis" },
        typ: { type: "string", enum: ["auswahl", "text", "zahl"] },
        optionen: { type: "array", items: { type: "string" }, maxItems: 50 },
        hinweis: { type: "string" },
      },
      required: ["kunde_id", "name", "gruppe", "typ"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false },
  },
] as const;

export function mcpTools() {
  return [...TOOLS, ...SEITEN_ANALYSE_TOOLS, ...ANGLE_TOOLS, ...EVENT_KALENDER_TOOLS, ...CREATIVE_TOOLS];
}

function text(daten: unknown): McpInhalt {
  return { type: "text", text: typeof daten === "string" ? daten : JSON.stringify(daten, null, 1) };
}

function fehler(meldung: string): McpErgebnis {
  return { content: [text(meldung)], isError: true };
}

async function kundeDerAgentur(agencyId: string, kundeId: unknown): Promise<{ id: string; name: string }> {
  if (typeof kundeId !== "string" || !kundeId) throw new MatrixFehler("kunde_id fehlt (siehe kunden_auflisten)");
  const k = await prisma.client.findFirst({ where: { id: kundeId, agencyId }, select: { id: true, name: true } });
  if (!k) throw new MatrixFehler("Kunde nicht gefunden oder gehört nicht zu dieser Agentur", 404);
  return k;
}

function spaltenKurz(spalten: MatrixSpalte[]) {
  return spalten.map((s) => ({
    id: s.id,
    name: s.name,
    gruppe: s.gruppe,
    typ: s.typ,
    ...(s.rolle ? { rolle: s.rolle } : {}),
    ...(s.typ === "auswahl" ? { optionen: (s.optionen ?? []).map((o) => o.wert) } : {}),
    ...(s.hinweis ? { hinweis: s.hinweis } : {}),
  }));
}

/** Bild laden (höchstens 1,5 MB, 6 s), als base64 für den Tool-Inhalt. */
async function bildLaden(url: string): Promise<{ data: string; mimeType: string } | null> {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(6000) });
    const typ = (r.headers.get("content-type") ?? "").split(";")[0].trim();
    if (!r.ok || !/^image\/(jpeg|png|webp|gif)$/.test(typ)) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.byteLength > 1_500_000) return null;
    return { data: buf.toString("base64"), mimeType: typ };
  } catch {
    return null;
  }
}

// ─────────────── Werkzeuge ───────────────

async function kundenAuflisten(agencyId: string): Promise<McpErgebnis> {
  const kunden = await prisma.client.findMany({ where: { agencyId }, select: { id: true, name: true, metaConnection: { select: { status: true } } }, orderBy: { name: "asc" } });
  const zahlen = await prisma.creativeMatrixZeile.groupBy({ by: ["clientId"], where: { clientId: { in: kunden.map((k) => k.id) } }, _count: { _all: true } });
  const offen = await prisma.creativeMatrixZeile.groupBy({ by: ["clientId"], where: { clientId: { in: kunden.map((k) => k.id) }, automatischAm: null }, _count: { _all: true } });
  const z = new Map(zahlen.map((x) => [x.clientId, x._count._all]));
  const o = new Map(offen.map((x) => [x.clientId, x._count._all]));
  return {
    content: [text({ kunden: kunden.map((k) => ({ kunde_id: k.id, name: k.name, meta_verbunden: !!k.metaConnection, creatives: z.get(k.id) ?? 0, nicht_ausgefuellt: o.get(k.id) ?? 0 })) })],
  };
}

async function matrixLesen(agencyId: string, a: Record<string, unknown>): Promise<McpErgebnis> {
  const k = await kundeDerAgentur(agencyId, a.kunde_id);
  const max = Math.min(300, Math.max(1, Number(a.max_zeilen) || 150));
  const m = await baueMatrix(k.id);
  return {
    content: [
      text({
        kunde: k.name,
        spalten: spaltenKurz(m.matrix.spalten),
        zeilen: m.zeilen.slice(0, max).map((z) => ({
          zeile_id: z.id,
          nr: z.nummer,
          titel: z.titel,
          kennung: z.kennung,
          monat: z.monat,
          meta_anzeige: z.adId,
          werte: z.lesbar,
          herkunft: z.quelle,
          ausgefuellt: !!z.automatischAm,
          spend_28_tage: z.spend28,
          anteil_spend_28_tage: z.anteil28,
        })),
        zeilen_gesamt: m.zeilen.length,
        auswertung: m.auswertung.map((s) => ({
          spalte: s.name,
          optionen: s.optionen.filter((o) => o.anzahl).map(({ wert, anzahl, winner, breakthrough, loser, offen }) => ({ wert, anzahl, winner, breakthrough, loser, offen })),
        })),
      }),
    ],
  };
}

async function creativesZumAusfuellen(agencyId: string, a: Record<string, unknown>): Promise<McpErgebnis> {
  const k = await kundeDerAgentur(agencyId, a.kunde_id);
  const anzahl = Math.min(10, Math.max(1, Number(a.anzahl) || 6));
  const mitBildern = a.mit_bildern !== false;
  const where: Prisma.CreativeMatrixZeileWhereInput = { clientId: k.id, ...(a.auch_erledigte ? {} : { automatischAm: null }) };
  const offenGesamt = await prisma.creativeMatrixZeile.count({ where });
  if (!offenGesamt) {
    const alle = await prisma.creativeMatrixZeile.count({ where: { clientId: k.id } });
    return {
      content: [
        text(
          alle
            ? "Nichts mehr offen: alle Creatives sind ausgefüllt. Mit auch_erledigte: true bekommst du Creatives mit noch leeren Zellen."
            : "Die Matrix ist leer. Erst aus_konto_uebernehmen aufrufen.",
        ),
      ],
    };
  }
  let ziel = await prisma.creativeMatrixZeile.findMany({ where, select: { id: true }, orderBy: { nummer: "asc" }, take: anzahl });
  await fuelleMitRegeln(
    k.id,
    "Claude-Connector",
    ziel.map((z) => z.id),
  );
  const zeilen = await prisma.creativeMatrixZeile.findMany({
    where: { id: { in: ziel.map((z) => z.id) } },
    select: { id: true, nummer: true, titel: true, notiz: true, adId: true, werte: true },
    orderBy: { nummer: "asc" },
  });
  ziel = zeilen;
  const { spalten } = await ladeKopf(k.id);
  const ads = new Map(
    (
      await prisma.metaAd.findMany({
        where: { clientId: k.id, adId: { in: zeilen.map((z) => z.adId).filter((x): x is string => !!x) } },
        select: {
          adId: true,
          name: true,
          campaignName: true,
          adsetName: true,
          headline: true,
          primaryText: true,
          description: true,
          callToAction: true,
          linkUrl: true,
          mediaType: true,
          imageUrl: true,
          thumbnailUrl: true,
        },
      })
    ).map((x) => [x.adId, x]),
  );
  const profil = ((await prisma.brandProfile.findUnique({ where: { clientId: k.id }, select: { data: true } }))?.data as BrandProfileData | undefined) ?? null;

  const bilder: McpInhalt[] = [];
  const liste = [];
  for (const z of zeilen) {
    const w = alsWerte(z.werte);
    const ad = z.adId ? ads.get(z.adId) : undefined;
    let bild: string | null = null;
    if (mitBildern && ad) {
      const url = ad.imageUrl || ad.thumbnailUrl;
      const b = url ? await bildLaden(url) : null;
      if (b) {
        bild = `Bild ${bilder.length / 2 + 1}`;
        bilder.push(text(`${bild}: Creative Nr. ${z.nummer} (zeile_id ${z.id})`), { type: "image", ...b });
      }
    }
    liste.push({
      zeile_id: z.id,
      nr: z.nummer,
      titel: z.titel,
      notiz: z.notiz,
      leere_spalten: spalten.filter((s) => w[s.id] === undefined && s.rolle !== "performance").map((s) => s.name),
      schon_gesetzt: Object.fromEntries(spalten.filter((s) => w[s.id] !== undefined).map((s) => [s.name, s.typ === "auswahl" ? (s.optionen?.find((o) => o.id === w[s.id])?.wert ?? null) : w[s.id]])),
      anzeige: ad
        ? {
            name: ad.name,
            kampagne: ad.campaignName,
            ad_set: ad.adsetName,
            format: ad.mediaType,
            headline: ad.headline,
            text: ad.primaryText?.slice(0, 1500) ?? null,
            beschreibung: ad.description,
            cta: ad.callToAction,
            ziel_url: ad.linkUrl,
          }
        : null,
      bild,
    });
  }
  const kopf = {
    kunde: k.name,
    offen_gesamt: offenGesamt,
    in_dieser_antwort: liste.length,
    markenprofil: profil
      ? {
          marke: `${profil.marke.name}: ${profil.marke.positionierung}`,
          zielkunde: `${profil.avatar.beschreibung} (${profil.avatar.alter}); ${profil.avatar.situation}`,
          schmerzpunkte: profil.avatar.schmerzpunkte.slice(0, 6),
          angebote: profil.angebote.map((x) => `${x.name} (${x.art})`).slice(0, 10),
          angles: profil.angles.map((x) => x.name).slice(0, 15),
        }
      : null,
    spalten: spaltenKurz(spalten).filter((s) => s.rolle !== "performance"),
    creatives: liste,
    naechster_schritt: "Je Creative entscheiden und mit zellen_setzen schreiben (werte: Spaltenname → Wert). Danach erneut creatives_zum_ausfuellen, solange offen_gesamt > 0.",
  };
  return { content: [text(kopf), ...bilder] };
}

async function zellenSetzen(agencyId: string, a: Record<string, unknown>): Promise<McpErgebnis> {
  const k = await kundeDerAgentur(agencyId, a.kunde_id);
  const eintraege = Array.isArray(a.zeilen) ? (a.zeilen as { zeile_id?: unknown; werte?: unknown }[]) : [];
  if (!eintraege.length) throw new MatrixFehler("zeilen fehlt");
  const ueberschreiben = a.ueberschreiben === true;
  const ids = eintraege.map((e) => String(e.zeile_id ?? ""));
  const bericht = { gesetzt: 0, uebersprungen_belegt: [] as string[], unbekannt: [] as string[], neue_optionen: 0, fehler: [] as string[] };

  for (let versuch = 0; ; versuch++) {
    const kopf = await ladeKopf(k.id);
    let spalten = kopf.spalten;
    let neu = 0;
    const rows = new Map(
      (await prisma.creativeMatrixZeile.findMany({ where: { clientId: k.id, id: { in: ids } }, select: { id: true, nummer: true, werte: true, werteQuelle: true } })).map((r) => [r.id, r]),
    );
    const schreiben: { id: string; werte: Record<string, string | number>; quelle: Record<string, "auto" | "ki"> }[] = [];
    bericht.gesetzt = 0;
    bericht.uebersprungen_belegt = [];
    bericht.unbekannt = [];
    bericht.fehler = [];
    for (const e of eintraege) {
      const r = rows.get(String(e.zeile_id ?? ""));
      if (!r) {
        bericht.unbekannt.push(String(e.zeile_id));
        continue;
      }
      const alt = alsWerte(r.werte);
      const quelle = alsQuelle(r.werteQuelle);
      const eingabe: Record<string, string | number | null> = {};
      for (const [key, wert] of Object.entries((e.werte ?? {}) as Record<string, unknown>)) {
        const sp = findeSpalte(spalten, key);
        if (!sp) {
          bericht.fehler.push(`Nr. ${r.nummer}: unbekannte Spalte „${key}“`);
          continue;
        }
        if (alt[sp.id] !== undefined && !ueberschreiben) {
          bericht.uebersprungen_belegt.push(`Nr. ${r.nummer}: ${sp.name}`);
          continue;
        }
        if (typeof wert === "string" && sp.rolle === "avatar" && /^avatar \d+$/i.test(wert.trim())) {
          bericht.fehler.push(`Nr. ${r.nummer}: Platzhalter „${wert}“ als Avatar nicht erlaubt, konkreten Namen nehmen`);
          continue;
        }
        if (wert === null || typeof wert === "string" || typeof wert === "number") eingabe[sp.id] = typeof wert === "string" ? wert.slice(0, sp.typ === "auswahl" ? 60 : 300) : wert;
      }
      if (!Object.keys(eingabe).length) continue;
      try {
        const res = loeseWerte(spalten, alt, eingabe, true);
        spalten = res.spalten;
        neu += res.optionenNeu;
        for (const [key, wert] of Object.entries(eingabe)) {
          if (wert === null) delete quelle[key];
          else quelle[key] = "ki";
        }
        bericht.gesetzt += Object.keys(eingabe).length;
        schreiben.push({ id: r.id, werte: res.werte, quelle });
      } catch (err) {
        bericht.fehler.push(`Nr. ${r.nummer}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    if (neu > 0) {
      try {
        await schreibeSpalten(k.id, "Claude-Connector", kopf.version, spalten);
      } catch (err) {
        if (err instanceof SpaltenKonflikt && versuch < 2) continue;
        throw err;
      }
    }
    bericht.neue_optionen = neu;
    const jetzt = new Date();
    await prisma.$transaction([
      ...schreiben.map((s) =>
        prisma.creativeMatrixZeile.update({ where: { id: s.id }, data: { werte: s.werte as Prisma.InputJsonValue, werteQuelle: s.quelle as Prisma.InputJsonValue, geaendertVon: "Claude-Connector" } }),
      ),
      prisma.creativeMatrixZeile.updateMany({ where: { clientId: k.id, id: { in: [...rows.keys()] } }, data: { automatischAm: jetzt } }),
    ]);
    const offen = await prisma.creativeMatrixZeile.count({ where: { clientId: k.id, automatischAm: null } });
    return { content: [text({ ...bericht, noch_nicht_ausgefuellt: offen })], isError: bericht.gesetzt === 0 && bericht.fehler.length > 0 };
  }
}

async function ausKontoUebernehmen(agencyId: string, a: Record<string, unknown>): Promise<McpErgebnis> {
  const k = await kundeDerAgentur(agencyId, a.kunde_id);
  const r = await uebernehmeAusKonto(k.id, "Claude-Connector", {});
  const regel = r.zeilen.length
    ? await fuelleMitRegeln(
        k.id,
        "Claude-Connector",
        r.zeilen.map((z) => z.id),
      )
    : 0;
  return {
    content: [
      text({
        angelegt: r.angelegt,
        schon_vorhanden: r.uebersprungen,
        ohne_ki_gesetzte_zellen: regel,
        naechster_schritt: r.angelegt ? "creatives_zum_ausfuellen" : "Keine neuen Anzeigen mit Spend in den letzten 90 Tagen.",
      }),
    ],
  };
}

async function spalteHinzufuegen(agencyId: string, a: Record<string, unknown>): Promise<McpErgebnis> {
  const k = await kundeDerAgentur(agencyId, a.kunde_id);
  for (let versuch = 0; ; versuch++) {
    const kopf = await ladeKopf(k.id);
    const name = String(a.name ?? "").trim();
    if (findeSpalte(kopf.spalten, name)) throw new MatrixFehler(`Spalte „${name}“ gibt es schon`);
    const ids: string[] = [];
    const neu = SpalteSchema.safeParse({
      id: freieId(
        name,
        kopf.spalten.map((s) => s.id),
      ),
      name,
      gruppe: String(a.gruppe ?? "Sonstiges"),
      typ: a.typ,
      ...(a.typ === "auswahl"
        ? {
            optionen: (Array.isArray(a.optionen) ? a.optionen : []).map((w) => {
              const id = freieId(String(w), ids);
              ids.push(id);
              return { id, wert: String(w).slice(0, 80) };
            }),
          }
        : {}),
      ...(typeof a.hinweis === "string" && a.hinweis ? { hinweis: a.hinweis.slice(0, 300) } : {}),
    });
    if (!neu.success) throw new MatrixFehler(neu.error.issues[0]?.message ?? "Spalte ungültig");
    // vor Ergebnis (Performance) einsortieren, sonst ans Ende
    const i = kopf.spalten.findIndex((s) => s.rolle === "performance");
    const spalten = i >= 0 ? [...kopf.spalten.slice(0, i), neu.data, ...kopf.spalten.slice(i)] : [...kopf.spalten, neu.data];
    try {
      await schreibeSpalten(k.id, "Claude-Connector", kopf.version, spalten);
      return { content: [text({ angelegt: spaltenKurz([neu.data])[0] })] };
    } catch (err) {
      if (err instanceof SpaltenKonflikt && versuch < 2) continue;
      throw err;
    }
  }
}

export async function rufeTool(agencyId: string, name: string, args: Record<string, unknown>): Promise<McpErgebnis> {
  if (istSeitenAnalyseTool(name)) return rufeSeitenAnalyseTool(agencyId, name, args);
  if (istAngleTool(name)) return rufeAngleTool(agencyId, name, args);
  if (istEventKalenderTool(name)) return rufeEventKalenderTool(agencyId, name, args);
  if (istCreativeTool(name)) return rufeCreativeTool(agencyId, name, args);
  try {
    switch (name) {
      case "kunden_auflisten":
        return await kundenAuflisten(agencyId);
      case "matrix_lesen":
        return await matrixLesen(agencyId, args);
      case "creatives_zum_ausfuellen":
        return await creativesZumAusfuellen(agencyId, args);
      case "zellen_setzen":
        return await zellenSetzen(agencyId, args);
      case "aus_konto_uebernehmen":
        return await ausKontoUebernehmen(agencyId, args);
      case "spalte_hinzufuegen":
        return await spalteHinzufuegen(agencyId, args);
      default:
        return fehler(`Unbekanntes Werkzeug ${name}`);
    }
  } catch (err) {
    if (err instanceof MatrixFehler) return fehler(err.message);
    console.error("[MCP]", name, err instanceof Error ? err.message : err);
    return fehler("Interner Fehler in Zovany. Bitte später erneut versuchen.");
  }
}
