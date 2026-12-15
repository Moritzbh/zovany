/**
 * VIDEOANALYSE · Was im Video eines Creatives passiert.
 *
 * Gemini 2.5 Flash (Vertex, Plattform-Zugang) sieht das Video selbst, nicht nur ein Standbild: Transkript mit Zeitmarken,
 * Hook der ersten drei Sekunden (gesprochen, eingeblendet, zu sehen), Szenen, Format und Merkmale. Ein Eintrag je
 * Creative (creativeKey), gelesen aus der Blob-Kopie des Meta-Imports. Nie ein Aufruf gegen Meta.
 *
 * Kosten und Tempo (gemessen am 30.09.2026, 2-Minuten-Video Alpenquell): niedrige Bildauflösung und keine Denkphase,
 * rund 11.000 Eingabe- und 1.100 Ausgabetokens, etwa 0,8 Cent und 45 Sekunden. Analysiert werden nur Videos mit
 * Ausgaben in den letzten 90 Tagen, die teuersten zuerst, jedes höchstens dreimal versucht (Kontingent und Zeitlimit
 * zählen nicht, zu große oder fremde Videos sind sofort gesperrt).
 */

import { MediaResolution, Type } from "@google/genai";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getGeminiClient } from "@/lib/gemini";

const MODELL = "gemini-2.5-flash";
/** Größer lädt Gemini per Inline-Daten nicht zuverlässig */
const MAX_BYTES = 60 * 1024 * 1024;
const MAX_VERSUCHE = 3;
/** Preise Gemini 2.5 Flash je 1 Mio. Tokens (USD): Text, Bild und Video 0,30, Audio 1,00, Ausgabe 2,50 */
const PREIS = { eingabe: 0.3, audio: 1.0, ausgabe: 2.5 };

export const HOOK_TYPEN = [
  "Frage",
  "Problem zuerst",
  "Ergebnis zuerst",
  "Behauptung oder Zahl",
  "Geschichte",
  "Demonstration",
  "Vergleich",
  "Angebot",
  "Neugier",
  "Person spricht direkt",
  "Sonstiges",
] as const;

export const FORMATE = [
  "UGC Talking Head",
  "Creator-Testimonial",
  "Founder spricht",
  "Produkt-Demo",
  "Vorher und nachher",
  "Skit oder Szene",
  "Voiceover mit B-Roll",
  "Text auf Bild",
  "Animation",
  "Podcast oder Interview",
  "Unboxing",
  "Vergleich",
  "Sonstiges",
] as const;

const SCHEMA = {
  type: Type.OBJECT,
  properties: {
    dauerSek: { type: Type.NUMBER, description: "Länge des Videos in Sekunden" },
    sprache: { type: Type.STRING, description: "Sprache des gesprochenen Worts als ISO-Code, z. B. de, en" },
    transkript: {
      type: Type.ARRAY,
      description: "Gesprochenes Wort wörtlich, in Sätzen, mit Start und Ende in Sekunden. Leer, wenn niemand spricht.",
      items: {
        type: Type.OBJECT,
        properties: { von: { type: Type.NUMBER }, bis: { type: Type.NUMBER }, text: { type: Type.STRING } },
        required: ["von", "bis", "text"],
      },
    },
    hook: {
      type: Type.OBJECT,
      description: "Die ersten drei Sekunden",
      properties: {
        gesprochen: { type: Type.STRING, description: "Wörtlich, was in 0 bis 3 s gesagt wird, sonst leer" },
        eingeblendet: { type: Type.STRING, description: "Wörtlich, welcher Text in 0 bis 3 s im Bild steht, sonst leer" },
        bild: { type: Type.STRING, description: "Ein Satz: wer oder was ist in 0 bis 3 s zu sehen und was passiert" },
        typ: { type: Type.STRING, enum: [...HOOK_TYPEN] },
      },
      required: ["gesprochen", "eingeblendet", "bild", "typ"],
    },
    format: { type: Type.STRING, enum: [...FORMATE] },
    szenen: {
      type: Type.ARRAY,
      description: "Abschnitte des Videos mit Start, Ende und einem Satz, was passiert. Höchstens zwölf.",
      items: {
        type: Type.OBJECT,
        properties: { von: { type: Type.NUMBER }, bis: { type: Type.NUMBER }, beschreibung: { type: Type.STRING } },
        required: ["von", "bis", "beschreibung"],
      },
    },
    merkmale: {
      type: Type.OBJECT,
      properties: {
        sprecher: { type: Type.STRING, description: "Wer spricht (z. B. Frau um 40, Creator, Sprecherstimme aus dem Off), leer wenn niemand" },
        untertitel: { type: Type.BOOLEAN, description: "Gesprochenes Wort als Untertitel eingeblendet" },
        texteImBild: { type: Type.ARRAY, items: { type: Type.STRING }, description: "Wichtige Texteinblendungen wörtlich, höchstens acht" },
        produktAbSek: { type: Type.NUMBER, description: "Sekunde, ab der das Produkt erstmals zu sehen ist, -1 wenn nie" },
        cta: { type: Type.STRING, description: "Handlungsaufforderung am Ende wörtlich, sonst leer" },
        emotion: { type: Type.STRING, description: "Grundstimmung in einem Wort, z. B. ruhig, dringlich, humorvoll" },
        musik: { type: Type.BOOLEAN },
      },
      required: ["sprecher", "untertitel", "texteImBild", "produktAbSek", "cta", "emotion", "musik"],
    },
  },
  required: ["dauerSek", "sprache", "transkript", "hook", "format", "szenen", "merkmale"],
};

const ANWEISUNG = `Du siehst eine Werbeanzeige (Video) aus Meta. Beschreibe nur, was wirklich zu sehen und zu hören ist, nichts erfinden.
Transkript wörtlich in der Originalsprache. Zeitmarken in Sekunden ab Videostart. Der Hook sind die ersten drei Sekunden:
was gesagt wird, was als Text im Bild steht, was zu sehen ist. Beschreibungen auf Deutsch, kurz und konkret.`;

export interface VideoAnalyseErgebnis {
  dauerSek: number;
  sprache: string;
  transkript: { von: number; bis: number; text: string }[];
  hook: { gesprochen: string; eingeblendet: string; bild: string; typ: string };
  format: string;
  szenen: { von: number; bis: number; beschreibung: string }[];
  merkmale: {
    sprecher: string;
    untertitel: boolean;
    texteImBild: string[];
    produktAbSek: number;
    cta: string;
    emotion: string;
    musik: boolean;
  };
}

/** Vorübergehende Fehler (Kontingent, Zeitlimit, Netz) zählen nicht als Versuch. */
export class VoruebergehenderFehler extends Error {}
/** Endgültige Fehler (zu groß, falsche Quelle) sperren das Video sofort. */
export class EndgueltigerFehler extends Error {}

const istKontingent = (e: unknown) => /\b429\b|RESOURCE_EXHAUSTED/.test(e instanceof Error ? e.message : String(e));
const istZeitlimit = (e: unknown) => e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError" || /timed? ?out|aborted/i.test(e.message));

/** Googles Kontingent (429) ist bei Video schnell erreicht: warten, aber nur solange die Frist es erlaubt. */
async function mitWiederholung<T>(f: () => Promise<T>, frist: number): Promise<T> {
  const warten = [20_000, 60_000];
  for (let versuch = 0; ; versuch++) {
    try {
      return await f();
    } catch (e) {
      if (!istKontingent(e)) throw istZeitlimit(e) ? new VoruebergehenderFehler("Zeitlimit bei Gemini") : e;
      // Nach dem Warten braucht die Analyse selbst noch bis zu 120 Sekunden
      if (versuch >= warten.length || Date.now() + warten[versuch] + 120_000 > frist) throw new VoruebergehenderFehler("Kontingent bei Google erschöpft");
      console.warn(`[Videoanalyse] Kontingent erschöpft, warte ${warten[versuch] / 1000} s`);
      await new Promise((r) => setTimeout(r, warten[versuch]));
    }
  }
}

const BLOB_HOST = /\.public\.blob\.vercel-storage\.com$/;

function pruefeErgebnis(x: unknown): VideoAnalyseErgebnis {
  const e = (x ?? {}) as Partial<VideoAnalyseErgebnis>;
  const liste = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
  const hook = (e.hook ?? {}) as Partial<VideoAnalyseErgebnis["hook"]>;
  const m = (e.merkmale ?? {}) as Partial<VideoAnalyseErgebnis["merkmale"]>;
  const zahl = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? v : d);
  const txt = (v: unknown) => (typeof v === "string" ? v : "");
  return {
    dauerSek: zahl(e.dauerSek),
    sprache: txt(e.sprache),
    transkript: liste<{ von: number; bis: number; text: string }>(e.transkript).filter((t) => t && typeof t.text === "string").map((t) => ({ von: zahl(t.von), bis: zahl(t.bis), text: t.text })),
    hook: { gesprochen: txt(hook.gesprochen), eingeblendet: txt(hook.eingeblendet), bild: txt(hook.bild), typ: txt(hook.typ) },
    format: txt(e.format),
    szenen: liste<{ von: number; bis: number; beschreibung: string }>(e.szenen).filter((s) => s && typeof s.beschreibung === "string").map((s) => ({ von: zahl(s.von), bis: zahl(s.bis), beschreibung: s.beschreibung })),
    merkmale: {
      sprecher: txt(m.sprecher),
      untertitel: m.untertitel === true,
      texteImBild: liste<unknown>(m.texteImBild).filter((t): t is string => typeof t === "string"),
      produktAbSek: zahl(m.produktAbSek, -1),
      cta: txt(m.cta),
      emotion: txt(m.emotion),
      musik: m.musik === true,
    },
  };
}

export type AnalyseErgebnis = { ergebnis: VideoAnalyseErgebnis; eingabeTokens: number; ausgabeTokens: number; kostenUsd: number };

/**
 * Ein Video analysieren. Wirft EndgueltigerFehler (zu groß, falsche Quelle), VoruebergehenderFehler (Kontingent,
 * Zeitlimit) oder einen normalen Fehler (zählt als Versuch). `frist` ist der späteste Zeitpunkt, bis zu dem gewartet wird.
 */
export async function analysiereVideo(videoUrl: string, frist = Date.now() + 240_000, client = getGeminiClient()): Promise<AnalyseErgebnis> {
  let url: URL;
  try {
    url = new URL(videoUrl);
  } catch {
    throw new EndgueltigerFehler("Ungültige Video-Adresse");
  }
  // Nur die eigene Blob-Kopie aus dem Meta-Import laden, nie eine fremde Adresse
  if (url.protocol !== "https:" || !BLOB_HOST.test(url.hostname)) throw new EndgueltigerFehler("Video liegt nicht im eigenen Speicher");
  let res: Response;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(30_000), redirect: "error" });
  } catch (e) {
    throw istZeitlimit(e) ? new VoruebergehenderFehler("Download zu langsam") : e;
  }
  if (!res.ok) throw new Error(`Video nicht ladbar (HTTP ${res.status})`);
  const laenge = Number(res.headers.get("content-length") ?? 0);
  if (laenge > MAX_BYTES) throw new EndgueltigerFehler(`Video zu groß (${Math.round(laenge / 1e6)} MB)`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_BYTES) throw new EndgueltigerFehler(`Video zu groß (${Math.round(buf.length / 1e6)} MB)`);
  const mime = res.headers.get("content-type")?.startsWith("video/") ? res.headers.get("content-type")! : "video/mp4";

  const { ai } = client;
  const antwort = await mitWiederholung(
    () =>
      ai.models.generateContent({
        model: MODELL,
        contents: [{ role: "user", parts: [{ inlineData: { mimeType: mime, data: buf.toString("base64") } }, { text: ANWEISUNG }] }],
        config: {
          responseMimeType: "application/json",
          responseSchema: SCHEMA,
          temperature: 0.2,
          maxOutputTokens: 12_000,
          thinkingConfig: { thinkingBudget: 0 },
          mediaResolution: MediaResolution.MEDIA_RESOLUTION_LOW,
          abortSignal: AbortSignal.timeout(120_000),
        },
      }),
    frist,
  );

  const u = antwort.usageMetadata;
  const details = u?.promptTokensDetails ?? [];
  const audio = details.filter((d) => d.modality === "AUDIO").reduce((a, d) => a + (d.tokenCount ?? 0), 0);
  const eingabe = u?.promptTokenCount ?? 0;
  const ausgabe = (u?.candidatesTokenCount ?? 0) + (u?.thoughtsTokenCount ?? 0);
  const kostenUsd = ((eingabe - audio) * PREIS.eingabe + audio * PREIS.audio + ausgabe * PREIS.ausgabe) / 1e6;

  const text = antwort.text;
  let ergebnis: VideoAnalyseErgebnis;
  try {
    if (!text) throw new Error("leer");
    ergebnis = pruefeErgebnis(JSON.parse(text));
  } catch {
    // Kosten auch im Fehlerfall festhalten: die Tokens sind bezahlt
    throw Object.assign(new Error(`Antwort von Gemini unlesbar${antwort.candidates?.[0]?.finishReason ? ` (${antwort.candidates[0].finishReason})` : ""}`), { kostenUsd, eingabeTokens: eingabe, ausgabeTokens: ausgabe });
  }
  return { ergebnis, eingabeTokens: eingabe, ausgabeTokens: ausgabe, kostenUsd };
}

export interface OffenesVideo {
  creativeKey: string;
  videoUrl: string;
  spend: number;
}

/**
 * Videos mit Ausgaben in den letzten 90 Tagen ohne gültige Analyse, teuerste zuerst. Ein Eintrag „laeuft“ gilt nach
 * 15 Minuten als abgebrochen (Funktion beendet) und kommt wieder dran, solange Versuche übrig sind.
 */
export async function offeneVideos(clientId: string, max = 50): Promise<OffenesVideo[]> {
  const rows = await prisma.$queryRaw<{ k: string; url: string; spend: number }[]>(Prisma.sql`
    SELECT a."creativeKey" AS k, MIN(a."videoUrl") AS url, SUM(d."spend")::float8 AS spend
    FROM "MetaAd" a
    JOIN "MetaAdInsightDay" d ON d."metaAdId" = a."id" AND d."date" >= (CURRENT_DATE - INTERVAL '90 days')
    LEFT JOIN "CreativeVideoAnalyse" v ON v."clientId" = a."clientId" AND v."creativeKey" = a."creativeKey"
    WHERE a."clientId" = ${clientId} AND a."creativeKey" LIKE 'v:%' AND a."videoUrl" IS NOT NULL
      AND (
        v."id" IS NULL
        OR (v."status" = 'fehler' AND v."versuche" < ${MAX_VERSUCHE})
        OR (v."status" = 'laeuft' AND v."versuche" < ${MAX_VERSUCHE} AND v."updatedAt" < NOW() - INTERVAL '15 minutes')
      )
    GROUP BY a."creativeKey"
    HAVING SUM(d."spend") > 0
    ORDER BY SUM(d."spend") DESC
    LIMIT ${max}
  `);
  return rows.map((r) => ({ creativeKey: r.k, videoUrl: r.url, spend: Number(r.spend) || 0 }));
}

const wo = (clientId: string, creativeKey: string) => ({ clientId_creativeKey: { clientId, creativeKey } });

/** Vor dem Aufruf: „laeuft“ und Versuch zählen, damit ein abgebrochener Lauf nicht endlos Geld kostet und kein zweiter Lauf dasselbe Video nimmt. */
async function markiereLaufend(clientId: string, v: OffenesVideo) {
  await prisma.creativeVideoAnalyse.upsert({
    where: wo(clientId, v.creativeKey),
    create: { clientId, creativeKey: v.creativeKey, videoUrl: v.videoUrl, modell: MODELL, status: "laeuft", versuche: 1 },
    update: { videoUrl: v.videoUrl, modell: MODELL, status: "laeuft", versuche: { increment: 1 } },
  });
}

async function speichereFehler(clientId: string, v: OffenesVideo, e: unknown) {
  const text = (e instanceof Error ? e.message : String(e)).slice(0, 500);
  const kosten = (e as { kostenUsd?: number }).kostenUsd;
  await prisma.creativeVideoAnalyse.update({
    where: wo(clientId, v.creativeKey),
    data: {
      status: "fehler",
      fehler: text,
      // Vorübergehend: Versuch zurückgeben. Endgültig: gesperrt.
      ...(e instanceof VoruebergehenderFehler ? { versuche: { decrement: 1 } } : e instanceof EndgueltigerFehler ? { versuche: MAX_VERSUCHE } : {}),
      ...(typeof kosten === "number" ? { kostenUsd: kosten } : {}),
    },
  });
}

async function speichereErgebnis(clientId: string, v: OffenesVideo, r: AnalyseErgebnis) {
  const e = r.ergebnis;
  const hookText = [e.hook.gesprochen, e.hook.eingeblendet].map((s) => s.trim()).filter(Boolean).join(" · ") || null;
  await prisma.creativeVideoAnalyse.update({
    where: wo(clientId, v.creativeKey),
    data: {
      status: "ok",
      fehler: null,
      dauerSek: e.dauerSek,
      sprache: e.sprache || null,
      hookText,
      hookBild: e.hook.bild || null,
      hookTyp: e.hook.typ || null,
      format: e.format || null,
      transkript: e.transkript as unknown as Prisma.InputJsonValue,
      szenen: e.szenen as unknown as Prisma.InputJsonValue,
      merkmale: { ...e.merkmale, hookGesprochen: e.hook.gesprochen, hookEingeblendet: e.hook.eingeblendet } as unknown as Prisma.InputJsonValue,
      eingabeTokens: r.eingabeTokens,
      ausgabeTokens: r.ausgabeTokens,
      kostenUsd: r.kostenUsd,
    },
  });
}

export interface VideoLaufErgebnis {
  analysiert: number;
  fehler: number;
  offen: number;
  kostenUsd: number;
  /** Lauf wegen Kontingent oder Konfiguration abgebrochen */
  abgebrochen: string | null;
}

/**
 * Offene Videos eines Kunden nacheinander analysieren, bis `max` erreicht ist oder das Budget nicht mehr reicht.
 * Nacheinander, weil Vertex bei parallelen Videos mit 429 abbricht (gemessen am 30.09.2026). Der Gemini-Zugang wird
 * vorab geholt: fehlt die Konfiguration, bricht der Lauf ab, ohne Versuche zu verbrauchen.
 */
export async function analysiereOffeneVideos(clientId: string, opt: { budgetMs?: number; max?: number } = {}): Promise<VideoLaufErgebnis> {
  const ende = Date.now() + (opt.budgetMs ?? 240_000);
  const out: VideoLaufErgebnis = { analysiert: 0, fehler: 0, offen: 0, kostenUsd: 0, abgebrochen: null };
  let client: ReturnType<typeof getGeminiClient>;
  try {
    client = getGeminiClient();
  } catch (e) {
    out.abgebrochen = `Gemini nicht eingerichtet: ${e instanceof Error ? e.message : e}`;
    return out;
  }
  const liste = await offeneVideos(clientId, opt.max ?? 50);
  out.offen = liste.length;
  for (const v of liste) {
    // Download 30 s plus Analyse bis 120 s: nur anfangen, wenn das sicher ins Budget passt
    if (Date.now() + 160_000 > ende) break;
    await markiereLaufend(clientId, v);
    try {
      const r = await analysiereVideo(v.videoUrl, ende, client);
      await speichereErgebnis(clientId, v, r);
      out.analysiert++;
      out.kostenUsd += r.kostenUsd;
    } catch (e) {
      await speichereFehler(clientId, v, e);
      out.fehler++;
      const k = (e as { kostenUsd?: number }).kostenUsd;
      if (typeof k === "number") out.kostenUsd += k;
      // Kontingent erschöpft: für diesen Lauf aufhören statt jedes weitere Video anzustoßen
      if (e instanceof VoruebergehenderFehler && /Kontingent/.test(e.message)) {
        out.abgebrochen = e.message;
        out.offen--;
        break;
      }
    }
    out.offen--;
  }
  return out;
}
