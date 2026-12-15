/**
 * SNAPSHOTS · eingefrorener Stand der Seite „Creatives“ zum Teilen per Link (Motion: Snapshots).
 *
 * Beim Erstellen rechnet der Server die Auswertung selbst (nie Daten aus dem Browser übernehmen), wendet die Ansicht
 * an, entfernt auf Wunsch DB2 und Profit Score (für Freelancer und Agenturen ohne Einblick in Margen) und legt die
 * Videoanalysen der enthaltenen Creatives mit ab. Die öffentliche Seite liest nur diesen Stand und die Kommentare.
 * Der Link ist ein zufälliges Token (144 Bit); wer ihn löscht, macht ihn für alle ungültig.
 */

import { randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ansichtAnwenden, STANDARD_ANSICHT, type Ansicht } from "@/lib/creative-ansicht";
import { creativeAnalyse } from "@/services/creative-analyse-service";
import type { CreativeAnalyse, CreativeZeile, VideoAnalyseDetail } from "@/types/creatives";
import { quote } from "@/lib/creative-metriken";

export class SnapshotFehler extends Error {
  constructor(message: string, public readonly status = 400) {
    super(message);
    this.name = "SnapshotFehler";
  }
}

export interface SnapshotDaten {
  analyse: CreativeAnalyse;
  ansicht: Ansicht;
  videos: Record<string, VideoAnalyseDetail>;
}

export interface SnapshotOeffentlich {
  titel: string;
  notiz: string | null;
  brand: string;
  erstelltAm: string;
  ohneProfit: boolean;
  daten: SnapshotDaten;
  kommentare: { id: string; name: string; text: string; creativeKey: string | null; erstelltAm: string }[];
}

const MAX_KOMMENTARE = 200;
const MAX_SNAPSHOTS_JE_BRAND = 100;
/** Höchstens so viele Kommentare je Link und Minute, gemeinsam für alle Leser (serverlos gibt es keinen IP-Speicher) */
const KOMMENTARE_JE_MINUTE = 10;
const BLOB_HOST = /\.public\.blob\.vercel-storage\.com$/;

/** Nur eigene Blob-Kopien: Metas CDN-Adressen laufen nach Tagen ab, der Link soll aber dauerhaft Bilder zeigen */
function nurBlob(u: string | null): string | null {
  if (!u) return null;
  try {
    return BLOB_HOST.test(new URL(u).hostname) ? u : null;
  } catch {
    return null;
  }
}

/** Link ohne Query: UTM-Parameter und Tracking-IDs gehören nicht in einen öffentlichen Link */
function ohneQuery(u: string | null): string | null {
  if (!u) return null;
  try {
    const x = new URL(u);
    return `${x.origin}${x.pathname}`;
  } catch {
    return null;
  }
}

/** Öffentliche Fassung einer Zeile: keine Anzeigen-IDs, keine Query, nur dauerhafte Medien. */
function oeffentlicheZeile(z: CreativeZeile): CreativeZeile {
  return {
    ...z,
    vorschauBild: nurBlob(z.vorschauBild),
    videoUrl: nurBlob(z.videoUrl),
    linkUrl: ohneQuery(z.linkUrl),
    anzeigen: z.anzeigen.map((a, i) => ({ adId: `a${i + 1}`, name: a.name, kampagne: a.kampagne, spend: a.spend })),
  };
}

/** Summen aus den geteilten Zeilen neu rechnen, damit ein gefilterter Link nicht die Zahlen des ganzen Kontos zeigt. */
function summeAus(a: CreativeAnalyse, zeilen: CreativeZeile[]): CreativeAnalyse["summe"] {
  const spend = zeilen.reduce((x, z) => x + z.spend, 0);
  const kaeufe = zeilen.reduce((x, z) => x + z.kaeufe, 0);
  const umsatz = zeilen.reduce((x, z) => x + z.umsatz, 0);
  const cpa = quote(spend, kaeufe);
  const traeger = zeilen.filter((z) => z.stufe === "winner" || z.stufe === "skaliert");
  const teuer = zeilen.filter((z) => z.spend >= a.grenzen.mindestSpend && (z.kaeufe === 0 || (cpa !== null && z.cpa !== null && z.cpa > cpa)));
  return {
    ...a.summe,
    creatives: zeilen.length,
    spend,
    kaeufe,
    cpa,
    roas: quote(umsatz, spend),
    neu: zeilen.filter((z) => z.ersterTag !== null && z.ersterTag >= a.zeitraum.von).length,
    winner: zeilen.filter((z) => z.stufe === "winner").length,
    anteilTraeger: spend > 0 ? traeger.reduce((x, z) => x + z.spend, 0) / spend : null,
    traeger: traeger.length,
    teuerSpend: teuer.reduce((x, z) => x + z.spend, 0),
    teuerAnzahl: teuer.length,
    ermuedet: zeilen.filter((z) => z.ermuedung).length,
  };
}

function ohneProfitZahlen(a: CreativeAnalyse): CreativeAnalyse {
  return {
    ...a,
    mitProfit: false,
    tageMitReport: 0,
    schnitt: { ...a.schnitt, db2JeEuro: null },
    zeilen: a.zeilen.map((z) => ({ ...z, db2: null, scores: { ...z.scores, profit: null } })),
  };
}

export async function snapshotErstellen(p: {
  clientId: string;
  agencyId: string;
  userId: string | null;
  ansicht: Ansicht;
  titel: string;
  notiz: string | null;
  ohneProfit: boolean;
}): Promise<{ token: string }> {
  const anzahl = await prisma.creativeSnapshot.count({ where: { clientId: p.clientId } });
  if (anzahl >= MAX_SNAPSHOTS_JE_BRAND) throw new SnapshotFehler(`Höchstens ${MAX_SNAPSHOTS_JE_BRAND} geteilte Links je Brand. Lösche alte Links.`, 409);

  // Frisch gerechnet, nicht aus dem Zwischenspeicher: der Link hält den Stand von jetzt fest
  const roh = await creativeAnalyse(p.clientId, p.ansicht.tage, true);
  // Ohne Profit darf auch die Reihenfolge den DB2 nicht verraten
  const ansicht: Ansicht = p.ohneProfit && (p.ansicht.sort === "db2" || p.ansicht.sort === "profit") ? { ...p.ansicht, sort: "spend", ab: true } : p.ansicht;
  const zeilen = ansichtAnwenden(roh.zeilen, ansicht).map(oeffentlicheZeile);
  const keys = new Set(zeilen.map((z) => z.creativeKey));
  const leaderboard = roh.leaderboard.filter((l) => keys.has(l.creativeKey)).map((l) => ({ ...l, vorschauBild: nurBlob(l.vorschauBild) }));
  let analyse: CreativeAnalyse = { ...roh, zeilen, leaderboard, summe: summeAus(roh, zeilen) };
  if (p.ohneProfit) analyse = ohneProfitZahlen(analyse);

  const videoZeilen = await prisma.creativeVideoAnalyse.findMany({ where: { clientId: p.clientId, status: "ok", creativeKey: { in: [...keys] } } });
  const videos: Record<string, VideoAnalyseDetail> = {};
  for (const v of videoZeilen) {
    videos[v.creativeKey] = {
      status: "ok",
      dauerSek: v.dauerSek,
      sprache: v.sprache,
      hookText: v.hookText,
      hookBild: v.hookBild,
      hookTyp: v.hookTyp,
      format: v.format,
      transkript: Array.isArray(v.transkript) ? (v.transkript as VideoAnalyseDetail["transkript"]) : [],
      szenen: Array.isArray(v.szenen) ? (v.szenen as VideoAnalyseDetail["szenen"]) : [],
      merkmale: (v.merkmale as VideoAnalyseDetail["merkmale"]) ?? null,
      analysiertAm: v.updatedAt.toISOString(),
    };
  }

  const token = randomBytes(18).toString("base64url");
  const daten: SnapshotDaten = { analyse, ansicht: { ...ansicht, stufe: "alle", status: "alle", format: "alle" }, videos };
  await prisma.creativeSnapshot.create({
    data: {
      token,
      clientId: p.clientId,
      agencyId: p.agencyId,
      titel: p.titel,
      notiz: p.notiz,
      ohneProfit: p.ohneProfit,
      daten: daten as unknown as Prisma.InputJsonValue,
      erstelltVon: p.userId,
    },
  });
  return { token };
}

export async function snapshotsListe(clientId: string) {
  const liste = await prisma.creativeSnapshot.findMany({
    where: { clientId },
    orderBy: { createdAt: "desc" },
    select: { token: true, titel: true, ohneProfit: true, createdAt: true, _count: { select: { kommentare: true } } },
  });
  return liste.map((s) => ({ token: s.token, titel: s.titel, ohneProfit: s.ohneProfit, erstelltAm: s.createdAt.toISOString(), kommentare: s._count.kommentare }));
}

export async function snapshotLoeschen(clientId: string, token: string): Promise<boolean> {
  const r = await prisma.creativeSnapshot.deleteMany({ where: { clientId, token } });
  return r.count > 0;
}

const TOKEN = /^[A-Za-z0-9_-]{20,40}$/;

export async function snapshotLesen(token: string): Promise<SnapshotOeffentlich | null> {
  if (!TOKEN.test(token)) return null;
  const s = await prisma.creativeSnapshot.findUnique({
    where: { token },
    include: { client: { select: { name: true } }, kommentare: { orderBy: { createdAt: "asc" }, take: MAX_KOMMENTARE } },
  });
  if (!s) return null;
  return {
    titel: s.titel,
    notiz: s.notiz,
    brand: s.client.name,
    erstelltAm: s.createdAt.toISOString(),
    ohneProfit: s.ohneProfit,
    daten: { ...(s.daten as unknown as SnapshotDaten), ansicht: { ...STANDARD_ANSICHT, ...(s.daten as unknown as SnapshotDaten).ansicht } },
    kommentare: s.kommentare.map((k) => ({ id: k.id, name: k.name, text: k.text, creativeKey: k.creativeKey, erstelltAm: k.createdAt.toISOString() })),
  };
}

/** Kommentar ohne Konto. Grenzen gegen Missbrauch: Längen, Anzahl je Snapshot, Creative muss im Snapshot stehen. */
/** Sichtbare Zeichen: unsichtbare Zeichen (Zero Width, Steuerzeichen) zählen nicht als Name oder Text */
const sichtbar = (s: string) => s.replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u2028-\u202F\u2060-\u206F\uFEFF]/g, "").trim();

export async function kommentarAnlegen(token: string, eingabe: { name?: unknown; text?: unknown; creativeKey?: unknown }) {
  if (!TOKEN.test(token)) throw new SnapshotFehler("Link ungültig.", 404);
  const name = typeof eingabe.name === "string" ? sichtbar(eingabe.name).slice(0, 60) : "";
  const text = typeof eingabe.text === "string" ? eingabe.text.trim() : "";
  if (!name) throw new SnapshotFehler("Bitte einen Namen angeben.");
  if (!sichtbar(text)) throw new SnapshotFehler("Bitte einen Kommentar schreiben.");
  if (text.length > 1000) throw new SnapshotFehler("Höchstens 1.000 Zeichen.");
  // Schlank laden: nicht das ganze JSON mit Transkripten, nur ID und Zähler
  const s = await prisma.creativeSnapshot.findUnique({ where: { token }, select: { id: true, _count: { select: { kommentare: true } } } });
  if (!s) throw new SnapshotFehler("Link ungültig oder gelöscht.", 404);
  if (s._count.kommentare >= MAX_KOMMENTARE) throw new SnapshotFehler("Dieser Link nimmt keine weiteren Kommentare an.", 409);
  const letzteMinute = await prisma.snapshotKommentar.count({ where: { snapshotId: s.id, createdAt: { gte: new Date(Date.now() - 60_000) } } });
  if (letzteMinute >= KOMMENTARE_JE_MINUTE) throw new SnapshotFehler("Gerade kommen sehr viele Kommentare. Bitte in einer Minute erneut versuchen.", 429);
  let creativeKey: string | null = null;
  if (typeof eingabe.creativeKey === "string" && eingabe.creativeKey) {
    const key = eingabe.creativeKey.slice(0, 200);
    // Im JSON nachsehen, ohne es zu laden
    const treffer = await prisma.$queryRaw<{ ok: number }[]>(Prisma.sql`
      SELECT 1 AS ok FROM "CreativeSnapshot" s, jsonb_array_elements(s."daten"->'analyse'->'zeilen') z
      WHERE s."id" = ${s.id} AND z->>'creativeKey' = ${key} LIMIT 1
    `);
    if (!treffer.length) throw new SnapshotFehler("Creative steht nicht in diesem Link.");
    creativeKey = key;
  }
  const k = await prisma.snapshotKommentar.create({ data: { snapshotId: s.id, name, text, creativeKey } });
  // Obergrenze auch bei gleichzeitigen Anfragen: nachzählen und den überzähligen wieder entfernen
  const danach = await prisma.snapshotKommentar.count({ where: { snapshotId: s.id } });
  if (danach > MAX_KOMMENTARE) {
    await prisma.snapshotKommentar.delete({ where: { id: k.id } });
    throw new SnapshotFehler("Dieser Link nimmt keine weiteren Kommentare an.", 409);
  }
  return { id: k.id, name: k.name, text: k.text, creativeKey: k.creativeKey, erstelltAm: k.createdAt.toISOString() };
}
