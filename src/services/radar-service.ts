/**
 * WETTBEWERBS-RADAR (Stufe 3).
 *
 * Das Markenprofil kennt die Nische. Das Radar beobachtet die Meta-Anzeigen der Wettbewerber, findet Dauerläufer
 * (lange aktive Anzeigen: ein Hinweis auf Gewinner, keine Gewissheit), lässt sie auf Wunsch von KnightVision
 * analysieren und legt sie neben das eigene Profil: „Wettbewerber X fährt seit 70 Tagen Angle Y, du hast ihn nie
 * getestet.“ Daraus werden Vorschläge im Morgenbrief, aber nur, wenn der Mensch das will (`alsVorschlag`).
 *
 * Zwei Wege zu den Anzeigen:
 * 1. Automatisch über die Ad Library API (`src/lib/meta-ad-library.ts`), sobald ein Token lesen darf.
 * 2. Von Hand: Ad-Library-Links einfügen. Geht immer, auch ohne API-Zugang.
 *
 * Kosten: Ad Library und Einordnung durch Claude laufen ohne Rückfrage (Claude wird wie überall gebucht).
 * KnightVision-Analysen kosten Credits und starten nur mit bestätigtem Preis; die Automatik ist standardmäßig aus
 * (`RADAR_AUTO_ANALYSEN_PRO_WOCHE`, Standard 0). Nichts hier wird automatisch wiederholt.
 */
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { claudeJSON, isClaudeConfigured } from "@/lib/claude";
import { trackAiUsage } from "@/lib/ai-usage-tracker";
import { getGeminiClient } from "@/lib/gemini";
import { Type } from "@google/genai";
import {
  KV_AUFSCHLAG,
  KnightVisionApiError,
  KnightVisionUnavailableError,
  analyseStatus as kvAnalyseStatus,
  holeCredits,
  isKnightVisionConfigured,
  istFehler,
  istFertig,
  listeAnalysen,
  starteAnalyse,
} from "@/lib/knightvision";
import {
  AdLibraryGesperrtError,
  EU_LAENDER,
  adLibraryDatum,
  adLibraryStatus,
  bereinigeSnapshotUrl,
  holeAnzeigenNachId,
  libraryUrlFuer,
  mitAdLibrary,
  seitenLibraryUrl,
  sucheAnzeigen,
  type AdLibraryAnzeige,
} from "@/lib/meta-ad-library";
import { EINORDNUNG_FORMATE, EinordnungSchema, SYSTEM_EINORDNUNG, userEinordnung, type Einordnung } from "@/lib/prompts/radar";
import { heuteIn } from "@/services/tagesreport-service";
import type { BrandProfileData } from "@/types/growth-loop";
import type {
  FormatLuecke,
  AnalyseVoranschlag,
  AnalyseZustand,
  AnzeigenTexte,
  KandidatenErgebnis,
  KnightVisionAnalyse,
  Luecke,
  RadarAktualisierung,
  RadarKompakt,
  RadarUebersicht,
  SeitenKandidat,
  WettbewerberAnsicht,
  WettbewerbsAnzeigeAnsicht,
} from "@/types/radar";

/**
 * Heuristik: eine Anzeige, die seit mindestens so vielen Tagen läuft, gilt als Dauerläufer. Wer lange zahlt,
 * verdient vermutlich daran. Belegt ist das nicht: Marken lassen auch Verlierer laufen (Test-Budget, Markenpflege).
 */
export const DAUERLAEUFER_TAGE = 30;

/** Obergrenze je Ad-Library-Abfrage (bis zu 10 Seiten auf einmal). */
const MAX_ANZEIGEN_JE_ABFRAGE = 250;
const MAX_KANDIDATEN = 15;
const EINORDNUNG_STAPEL = 10;
const EINORDNUNG_MAX = 30;
const SAMMELSTELLE = "Ohne Zuordnung";
/** `gestartetVon` für Analysen aus der Wochen-Automatik */
export const AUTOMATIK_NUTZER = "radar-automatik";
/** Wie lange ein Auftrag ohne Antwort von KnightVision als „vielleicht angekommen“ gilt, bevor er als Fehler endet. */
const ABGLEICH_FRIST_MS = 30 * 60_000;

/** Aus dem Betrieb (KnightVision-LEARNINGS, 24.09.2026): bei 6 von 6 Einzel-Links `?id=` beschrieb die Analyse ein fremdes Creative. */
export const ANALYSE_WARNUNG =
  "Im Test am 24.09.2026 hat KnightVision bei 6 von 6 Ad-Library-Links ein fremdes Creative beschrieben. Das Ergebnis deshalb gegen die Anzeige prüfen, bevor du daraus etwas ableitest.";

export class RadarFehler extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
    this.name = "RadarFehler";
  }
}

const TAG_MS = 86_400_000;

// ---------- Reine Hilfen (ohne Datenbank, getestet in scripts/test-radar.ts) ----------

/** Volle Tage zwischen zwei Zeitpunkten, nie negativ. */
export function tageZwischen(von: Date, bis: Date): number {
  return Math.max(0, Math.floor((bis.getTime() - von.getTime()) / TAG_MS));
}

/** Gedankenstriche aus Claude-Texten entfernen („ – “ wird zu „, “). */
export function ohneStriche(s: string): string {
  return s
    .replace(/\s+[—–]\s+/g, ", ")
    .replace(/\s+-\s+/g, ", ")
    .replace(/[—–]/g, ", ")
    .replace(/,\s*,/g, ",")
    .trim();
}

const MONATE: Record<string, number> = {
  januar: 1, jan: 1, january: 1, februar: 2, feb: 2, february: 2, märz: 3, maerz: 3, mär: 3, mar: 3, march: 3, april: 4, apr: 4,
  mai: 5, may: 5, juni: 6, jun: 6, june: 6, juli: 7, jul: 7, july: 7, august: 8, aug: 8, september: 9, sep: 9, sept: 9,
  oktober: 10, okt: 10, oct: 10, october: 10, november: 11, nov: 11, dezember: 12, dez: 12, dec: 12, december: 12,
};

function tagString(j: number, m: number, t: number): string | null {
  if (m < 1 || m > 12 || t < 1 || t > 31 || j < 2004 || j > 2100) return null;
  const s = `${j}-${String(m).padStart(2, "0")}-${String(t).padStart(2, "0")}`;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.getUTCDate() === t ? s : null;
}

/** Erstes Datum in einem Text: 15.07.2026, 15. Juli 2026, Jul 15, 2026 oder 2026-07-15. Ergebnis JJJJ-MM-TT. */
export function parseDatum(text: string): string | null {
  let m = text.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (m) return tagString(+m[1], +m[2], +m[3]);
  m = text.match(/\b(\d{1,2})\.\s?(\d{1,2})\.\s?(\d{4})\b/);
  if (m) return tagString(+m[3], +m[2], +m[1]);
  m = text.match(/\b(\d{1,2})\.?\s+([A-Za-zäÄ]{3,9})\.?\s+(\d{4})\b/);
  if (m && MONATE[m[2].toLowerCase()]) return tagString(+m[3], MONATE[m[2].toLowerCase()], +m[1]);
  m = text.match(/\b([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})\b/);
  if (m && MONATE[m[1].toLowerCase()]) return tagString(+m[3], MONATE[m[1].toLowerCase()], +m[2]);
  return null;
}

export interface LinkParse {
  /** Ad-Library-IDs, je mit dem Datum aus derselben Zeile („Aktiv seit 15. Juli 2026“), wenn vorhanden */
  anzeigen: { libraryId: string; seit: string | null }[];
  /** Seiten-IDs aus Links mit `view_all_page_id` */
  seiten: string[];
  /** Links, die keine Ad-Library-Anzeige sind */
  ungueltig: string[];
}

function istFacebookHost(host: string): boolean {
  return /(^|\.)facebook\.com$/i.test(host) || /(^|\.)fb\.com$/i.test(host);
}

/**
 * Liest Ad-Library-IDs aus eingefügtem Text: Links `facebook.com/ads/library/?id=…` (auch mit weiteren Parametern,
 * auch `m.` und Länder-Subdomains), `ads/archive/render_ad/?id=…`, „Bibliotheks-ID: …“ oder nackte IDs.
 */
export function parseAdLibraryLinks(text: string): LinkParse {
  const anzeigen = new Map<string, string | null>();
  const seiten = new Set<string>();
  const ungueltig: string[] = [];
  for (const zeile of text.split(/\r?\n/)) {
    const urls = zeile.match(/https?:\/\/[^\s<>"')]+/gi) ?? [];
    const rest = urls.reduce((z, u) => z.replace(u, " "), zeile);
    const datum = parseDatum(rest);
    for (const roh of urls) {
      let u: URL;
      try {
        u = new URL(roh.replace(/[.,;]+$/, ""));
      } catch {
        ungueltig.push(roh);
        continue;
      }
      const id = u.searchParams.get("id");
      const seite = u.searchParams.get("view_all_page_id");
      const istLibrary = istFacebookHost(u.hostname) && /\/ads\/(library|archive)/i.test(u.pathname);
      if (istLibrary && id && /^\d{6,25}$/.test(id)) {
        if (!anzeigen.has(id) || (!anzeigen.get(id) && datum)) anzeigen.set(id, datum);
      } else if (istLibrary && seite && /^\d{5,25}$/.test(seite)) {
        seiten.add(seite);
      } else {
        ungueltig.push(roh);
      }
    }
    for (const m of rest.matchAll(/(?<![\d.])(\d{10,20})(?![\d.])/g)) {
      const id = m[1];
      if (!anzeigen.has(id) || (!anzeigen.get(id) && datum)) anzeigen.set(id, datum);
    }
  }
  return { anzeigen: [...anzeigen.entries()].map(([libraryId, seit]) => ({ libraryId, seit })), seiten: [...seiten], ungueltig };
}

export interface WettbewerberEingabe {
  pageId: string | null;
  pageUrl: string | null;
  /** Name oder Seiten-Kurzname (facebook.com/<name>) */
  name: string | null;
}

/**
 * Deutet die Eingabe „Wettbewerber hinzufügen“: Ad-Library-Link mit `view_all_page_id`, Facebook-Seiten-Link
 * (`/profile.php?id=`, `/pages/Name/123`, `/Name-123456789`, `/name`), nackte Seiten-ID oder ein Name.
 */
export function parseWettbewerberEingabe(eingabe: string): WettbewerberEingabe {
  const s = eingabe.trim();
  if (!s) return { pageId: null, pageUrl: null, name: null };
  if (/^\d{5,25}$/.test(s)) return { pageId: s, pageUrl: null, name: null };
  let u: URL | null = null;
  try {
    u = new URL(/^https?:\/\//i.test(s) ? s : /^(www\.|m\.)?facebook\.com\//i.test(s) ? `https://${s}` : "x:");
  } catch {
    u = null;
  }
  if (!u || !istFacebookHost(u.hostname)) return { pageId: null, pageUrl: null, name: s.slice(0, 120) };

  const seite = u.searchParams.get("view_all_page_id");
  if (seite && /^\d{5,25}$/.test(seite)) return { pageId: seite, pageUrl: null, name: null };
  const profilId = u.searchParams.get("id");
  const pfad = u.pathname.replace(/\/+$/, "");
  const sauber = `https://www.facebook.com${pfad}${profilId && /profile\.php$/i.test(pfad) ? `?id=${profilId}` : ""}`;
  if (/profile\.php$/i.test(pfad) && profilId && /^\d{5,25}$/.test(profilId)) return { pageId: profilId, pageUrl: sauber, name: null };
  const teile = pfad.split("/").filter(Boolean);
  if (teile[0]?.toLowerCase() === "pages" && teile.length >= 3 && /^\d{5,25}$/.test(teile[2])) {
    return { pageId: teile[2], pageUrl: sauber, name: decodeURIComponent(teile[1]).replace(/-/g, " ") };
  }
  if (teile[0]?.toLowerCase() === "ads") return { pageId: null, pageUrl: null, name: null };
  const kurz = teile[0] ? decodeURIComponent(teile[0]) : null;
  if (!kurz) return { pageId: null, pageUrl: null, name: null };
  const endId = kurz.match(/-(\d{8,25})$/);
  if (endId) return { pageId: endId[1], pageUrl: sauber, name: kurz.slice(0, -endId[0].length).replace(/-/g, " ") };
  return { pageId: null, pageUrl: sauber, name: kurz };
}

export function normAngle(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

type ProfilAngle = { name: string; status: string };

/** Angle aus dem Profil, der zum Namen passt: gleich nach Normalisierung, sonst einer enthält den anderen (ab 5 Zeichen). */
export function findeProfilAngle(angle: string, profil: ProfilAngle[]): ProfilAngle | null {
  const n = normAngle(angle);
  if (!n) return null;
  const gleich = profil.find((p) => normAngle(p.name) === n);
  if (gleich) return gleich;
  return profil.find((p) => {
    const q = normAngle(p.name);
    return q.length >= 5 && n.length >= 5 && (q.includes(n) || n.includes(q));
  }) ?? null;
}

/** Lücken: Angles der Dauerläufer, die im eigenen Profil fehlen oder dort als ungetestet stehen. */
const FORMAT_NAME: Record<string, string> = { bild: "Bild", video: "Video", karussell: "Karussell", ugc: "UGC (Person spricht in die Kamera)" };
/** Formate der Videoanalyse, die als UGC zählen (Person spricht in die Kamera) */
const UGC_FORMATE = new Set(["UGC Talking Head", "Creator-Testimonial", "Founder spricht"]);

/** Eigene Formate der letzten 90 Tage: aus den geschalteten Anzeigen, UGC aus der Videoanalyse. */
async function eigeneFormate(clientId: string): Promise<Set<string>> {
  const seit = new Date(Date.now() - 90 * 86_400_000);
  const ads = await prisma.metaAd.findMany({
    where: { clientId, insights: { some: { date: { gte: seit }, spend: { gt: 0 } } } },
    select: { mediaType: true, imageHash: true, videoId: true, creativeKey: true },
  });
  const out = new Set<string>();
  for (const a of ads) {
    if (a.mediaType === "image") out.add("bild");
    else if (a.mediaType === "video") out.add("video");
    else if (a.mediaType === "carousel") out.add("karussell");
    else if (a.mediaType === "dynamic") {
      // Asset Feed: mehrere Medien in einer Anzeige, zählt für jedes Medium, das darin steckt
      if (a.imageHash) out.add("bild");
      if (a.videoId) out.add("video");
    }
  }
  // UGC nur aus Videos, die in denselben 90 Tagen Ausgaben hatten
  const keys = [...new Set(ads.map((a) => a.creativeKey).filter((k): k is string => !!k && k.startsWith("v:")))];
  if (keys.length) {
    const videos = await prisma.creativeVideoAnalyse.findMany({ where: { clientId, status: "ok", creativeKey: { in: keys } }, select: { format: true } });
    if (videos.some((v) => v.format && UGC_FORMATE.has(v.format))) out.add("ugc");
  }
  return out;
}

/** Formate der Dauerläufer, die die eigene Brand nicht fährt (unklar und sonstiges zählen nicht). */
export function berechneFormatLuecken(dauerlaeufer: { id: string; wettbewerber: string; aktivTage: number; format: string | null }[], eigene: Set<string>): FormatLuecke[] {
  const map = new Map<string, FormatLuecke>();
  for (const a of dauerlaeufer) {
    if (!a.format || !FORMAT_NAME[a.format] || eigene.has(a.format)) continue;
    const l = map.get(a.format) ?? { format: FORMAT_NAME[a.format], wettbewerber: [], tage: 0, anzahl: 0, anzeigeId: a.id };
    l.anzahl++;
    if (!l.wettbewerber.includes(a.wettbewerber)) l.wettbewerber.push(a.wettbewerber);
    if (a.aktivTage > l.tage) {
      l.tage = a.aktivTage;
      l.anzeigeId = a.id;
    }
    map.set(a.format, l);
  }
  return [...map.values()].sort((x, y) => y.tage - x.tage);
}

export function berechneLuecken(
  dauerlaeufer: { id: string; wettbewerber: string; aktivTage: number; angle: string | null }[],
  profilAngles: ProfilAngle[],
): Luecke[] {
  const map = new Map<string, Luecke>();
  for (const a of dauerlaeufer) {
    if (!a.angle || normAngle(a.angle) === "unklar" || !normAngle(a.angle)) continue;
    const treffer = findeProfilAngle(a.angle, profilAngles);
    if (treffer && treffer.status !== "ungetestet") continue;
    const name = treffer?.name ?? a.angle;
    const key = normAngle(name);
    const l = map.get(key);
    if (!l) {
      map.set(key, { angle: name, grund: treffer ? "ungetestet" : "fehlt", wettbewerber: [a.wettbewerber], tage: a.aktivTage, anzeigeId: a.id });
    } else {
      if (!l.wettbewerber.includes(a.wettbewerber)) l.wettbewerber.push(a.wettbewerber);
      if (a.aktivTage > l.tage) {
        l.tage = a.aktivTage;
        l.anzeigeId = a.id;
      }
    }
  }
  return [...map.values()].sort((x, y) => y.tage - x.tage);
}

function chunks<T>(xs: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
}

const LAND_NAMEN: Record<string, string[]> = {
  deutschland: ["DE"], germany: ["DE"], oesterreich: ["AT"], osterreich: ["AT"], austria: ["AT"], schweiz: ["CH"], switzerland: ["CH"],
  dach: ["DE", "AT", "CH"], usa: ["US"], "vereinigte staaten": ["US"], "united states": ["US"], uk: ["GB"], "united kingdom": ["GB"],
  "vereinigtes konigreich": ["GB"], grossbritannien: ["GB"], frankreich: ["FR"], niederlande: ["NL"], italien: ["IT"], spanien: ["ES"],
};

/** Länder für `ad_reached_countries`: aus `Client.geoTargeting`, sonst Markenprofil-Land, sonst Shop-Land, sonst DE. */
export function laenderAus(geo: unknown, profilLand: string | null | undefined, shopLand: string | null | undefined): string[] {
  const iso = (s: string): string[] => {
    const t = s.trim();
    if (/^[A-Za-z]{2}$/.test(t)) return [t.toUpperCase() === "UK" ? "GB" : t.toUpperCase()];
    const n = t.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/ß/g, "ss");
    return LAND_NAMEN[n] ?? [];
  };
  const aus = (xs: string[]) => [...new Set(xs.flatMap(iso))];
  const countries = geo && typeof geo === "object" && Array.isArray((geo as { countries?: unknown }).countries) ? ((geo as { countries: unknown[] }).countries.filter((x) => typeof x === "string") as string[]) : [];
  let l = aus(countries);
  if (!l.length && profilLand) l = aus(profilLand.split(/[,/;]|\sund\s|\sand\s/));
  if (!l.length && shopLand) l = aus([shopLand]);
  return l.length ? l.slice(0, 10) : ["DE"];
}

export function hinweisLaender(laender: string[]): string | null {
  const ausserhalb = laender.filter((l) => !EU_LAENDER.has(l));
  if (!ausserhalb.length) return null;
  return `Für ${ausserhalb.join(", ")} liefert die Ad Library API nur Anzeigen zu Politik und gesellschaftlichen Themen, keine Shop-Anzeigen. Für diese Länder bleibt der Weg über eingefügte Links.`;
}

// ---------- Kontext ----------

interface Kontext {
  client: { id: string; name: string; agencyId: string; industry: string | null; metaPageId: string | null; pageIdVerbindung: string | null };
  profil: BrandProfileData | null;
  laender: string[];
  zeitzone: string;
}

async function kontext(clientId: string): Promise<Kontext> {
  const c = await prisma.client.findUnique({
    where: { id: clientId },
    select: {
      id: true, name: true, agencyId: true, industry: true, geoTargeting: true, metaPageId: true,
      metaConnection: { select: { pageId: true, timezone: true } },
      brandProfile: { select: { data: true } },
      shopProfile: { select: { countryCode: true, timezone: true } },
    },
  });
  if (!c) throw new RadarFehler("Kunde nicht gefunden", 404);
  const profil = (c.brandProfile?.data ?? null) as BrandProfileData | null;
  return {
    client: { id: c.id, name: c.name, agencyId: c.agencyId, industry: c.industry, metaPageId: c.metaPageId, pageIdVerbindung: c.metaConnection?.pageId ?? null },
    profil,
    laender: laenderAus(c.geoTargeting, profil?.marke?.land, c.shopProfile?.countryCode),
    zeitzone: c.metaConnection?.timezone ?? c.shopProfile?.timezone ?? "Europe/Berlin",
  };
}

/** Eigene Seiten des Kunden (nie als Wettbewerber vorschlagen): Verbindung, Client-Feld, Seiten aus den eigenen Anzeigen. */
async function eigeneSeiten(k: Kontext): Promise<{ ids: Set<string>; namen: Set<string> }> {
  const ids = new Set<string>([k.client.pageIdVerbindung, k.client.metaPageId].filter((x): x is string => !!x));
  const ads = await prisma.metaAd.findMany({ where: { clientId: k.client.id }, select: { objectStorySpec: true }, take: 500 });
  for (const a of ads) {
    const p = (a.objectStorySpec as { page_id?: unknown } | null)?.page_id;
    if (typeof p === "string" && p) ids.add(p);
  }
  const namen = new Set([k.client.name, k.profil?.marke?.name].filter((x): x is string => !!x).map((x) => normAngle(x)));
  return { ids, namen };
}

// ---------- Ansichten ----------

type AnzeigeRow = Prisma.WettbewerbsAnzeigeGetPayload<{ include: { wettbewerber: { select: { name: true } } } }>;

function liveTage(r: { seit: Date | null; bis: Date | null; aktiv: boolean; aktivTage: number }, jetzt = new Date()): number {
  if (!r.seit) return r.aktivTage;
  if (r.aktiv) return tageZwischen(r.seit, jetzt);
  return r.bis ? tageZwischen(r.seit, r.bis) : r.aktivTage;
}

function texteAus(j: unknown): AnzeigenTexte | null {
  if (!j || typeof j !== "object") return null;
  const t = j as Partial<AnzeigenTexte>;
  const liste = (x: unknown) => (Array.isArray(x) ? x.filter((y): y is string => typeof y === "string" && y.trim().length > 0) : []);
  const out = { bodies: liste(t.bodies), titles: liste(t.titles), descriptions: liste(t.descriptions), captions: liste(t.captions) };
  return out.bodies.length || out.titles.length || out.descriptions.length || out.captions.length ? out : null;
}

function analyseAus(j: unknown): KnightVisionAnalyse | null {
  if (!j || typeof j !== "object") return null;
  const a = j as Record<string, unknown>;
  const s = (x: unknown) => (typeof x === "string" && x.trim() ? x : null);
  const out = { summary: s(a.summary), analysis: s(a.analysis), transcription: s(a.transcription), ugc_script: s(a.ugc_script), note: s(a.note) };
  return out.summary || out.analysis || out.transcription || out.ugc_script ? out : null;
}

function anzeigeAnsicht(r: AnzeigeRow, profilAngles: ProfilAngle[], vorschlaege: Map<string, { id: string; status: string }>, jetzt = new Date()): WettbewerbsAnzeigeAnsicht {
  const tage = liveTage(r, jetzt);
  const texte = texteAus(r.texte);
  const auszug = texte?.bodies[0] ?? texte?.titles[0] ?? null;
  const treffer = r.angle ? findeProfilAngle(r.angle, profilAngles) : null;
  return {
    id: r.id,
    wettbewerberId: r.wettbewerberId,
    wettbewerber: r.wettbewerber.name,
    libraryId: r.libraryId,
    libraryUrl: r.libraryUrl,
    snapshotUrl: r.snapshotUrl,
    seit: r.seit ? r.seit.toISOString().slice(0, 10) : null,
    bis: r.bis ? r.bis.toISOString().slice(0, 10) : null,
    aktiv: r.aktiv,
    aktivTage: tage,
    dauerlaeufer: tage >= DAUERLAEUFER_TAGE,
    texte,
    auszug: auszug ? (auszug.length > 280 ? `${auszug.slice(0, 277)}…` : auszug) : null,
    plattformen: Array.isArray(r.plattformen) ? (r.plattformen as unknown[]).filter((x): x is string => typeof x === "string") : [],
    quelle: r.quelle === "link" ? "link" : "ad_library",
    erstGesehen: r.erstGesehen.toISOString(),
    zuletztGesehen: r.zuletztGesehen.toISOString(),
    analyseStatus: (["keine", "laeuft", "fertig", "fehler"].includes(r.analyseStatus) ? r.analyseStatus : "keine") as AnalyseZustand,
    analyse: analyseAus(r.analyse),
    angle: r.angle,
    hook: r.hook,
    format: r.format,
    angleImProfil: treffer ? ((["laeuft", "ungetestet", "ausgereizt"].includes(treffer.status) ? treffer.status : null) as WettbewerbsAnzeigeAnsicht["angleImProfil"]) : null,
    vorschlag: vorschlaege.get(r.id) ?? null,
  };
}

function wettbewerberAnsicht(
  w: { id: string; name: string; pageId: string | null; pageUrl: string | null; quelle: string; aktiv: boolean; notiz: string | null; letzteAbfrage: Date | null; letzterFehler: string | null },
  anzeigen: WettbewerbsAnzeigeAnsicht[],
  land: string,
): WettbewerberAnsicht {
  const eigene = anzeigen.filter((a) => a.wettbewerberId === w.id);
  return {
    id: w.id,
    name: w.name,
    pageId: w.pageId,
    pageUrl: w.pageUrl,
    libraryUrl: w.pageId ? seitenLibraryUrl(w.pageId, land) : null,
    quelle: w.quelle,
    aktiv: w.aktiv,
    notiz: w.notiz,
    letzteAbfrage: w.letzteAbfrage ? w.letzteAbfrage.toISOString() : null,
    letzterFehler: w.letzterFehler,
    anzeigen: eigene.length,
    aktiveAnzeigen: eigene.filter((a) => a.aktiv).length,
    dauerlaeufer: eigene.filter((a) => a.aktiv && a.dauerlaeufer).length,
  };
}

async function vorschlaegeJeAnzeige(clientId: string): Promise<Map<string, { id: string; status: string }>> {
  const rows = await prisma.vorschlag.findMany({ where: { clientId, typ: "angle" }, select: { id: true, status: true, beleg: true }, orderBy: { createdAt: "desc" }, take: 500 });
  const map = new Map<string, { id: string; status: string }>();
  for (const v of rows) {
    const aid = (v.beleg as { wettbewerbsAnzeigeId?: unknown } | null)?.wettbewerbsAnzeigeId;
    if (typeof aid === "string" && !map.has(aid)) map.set(aid, { id: v.id, status: v.status });
  }
  return map;
}

function profilAnglesAus(profil: BrandProfileData | null): ProfilAngle[] {
  return (profil?.angles ?? []).map((a) => ({ name: a.name, status: a.status }));
}

/** Suchbegriffe für die Kandidatensuche: Kategorie, kurze Nische, Branche, Heldenprodukte ohne Markennamen. */
export function suchbegriffeAusProfil(profil: BrandProfileData | null, industry: string | null): string[] {
  const out: string[] = [];
  const marke = new Set(normAngle(profil?.marke?.name ?? "").split(" ").filter((w) => w.length > 2));
  const ohneMarke = (s: string) =>
    s
      .split(/\s+/)
      .filter((w) => {
        const teile = normAngle(w).split(" ").filter(Boolean);
        return !(teile.length && teile.every((t) => marke.has(t)));
      })
      .join(" ")
      .trim();
  if (profil?.marke?.kategorie) out.push(profil.marke.kategorie);
  if (profil?.marke?.nische && profil.marke.nische.length <= 40) out.push(profil.marke.nische);
  for (const p of (profil?.produkte ?? []).filter((x) => x.rolle === "held").slice(0, 2)) {
    const n = ohneMarke(p.name);
    if (n.length >= 4) out.push(n);
  }
  if (industry && industry.length <= 40) out.push(industry);
  const gesehen = new Set<string>();
  return out
    .map((s) => s.trim())
    .filter((s) => {
      const k = normAngle(s);
      if (!k || gesehen.has(k)) return false;
      gesehen.add(k);
      return true;
    })
    .slice(0, 4);
}

// ---------- Übersicht ----------

export async function ladeRadar(clientId: string, opt: { pruefen?: boolean } = {}): Promise<RadarUebersicht> {
  const k = await kontext(clientId);
  const [wettbewerber, rows, vorschlaege, adLib, kv, claude, getestet, formate] = await Promise.all([
    prisma.wettbewerber.findMany({ where: { clientId }, orderBy: [{ aktiv: "desc" }, { name: "asc" }] }),
    prisma.wettbewerbsAnzeige.findMany({ where: { clientId }, include: { wettbewerber: { select: { name: true } } }, orderBy: [{ aktivTage: "desc" }, { erstGesehen: "desc" }], take: 500 }),
    vorschlaegeJeAnzeige(clientId),
    adLibraryStatus(k.client.agencyId, { pruefen: opt.pruefen }),
    isKnightVisionConfigured(k.client.agencyId).catch(() => false),
    isClaudeConfigured(k.client.agencyId).catch(() => false),
    // Angles, die tatsächlich in eigenen Anzeigen laufen: zählen als getestet, auch ohne Markenprofil
    prisma.anzeigenAngle.findMany({ where: { clientId }, select: { angle: true }, distinct: ["angle"] }),
    eigeneFormate(clientId),
  ]);
  const profil = profilAnglesAus(k.profil);
  const profilAngles: ProfilAngle[] = [
    ...profil.map((p) => (getestet.some((g) => findeProfilAngle(g.angle, [p])) ? { ...p, status: p.status === "ungetestet" ? "getestet" : p.status } : p)),
    ...getestet.filter((g) => g.angle && !findeProfilAngle(g.angle, profil)).map((g) => ({ name: g.angle, status: "getestet" })),
  ];
  const jetzt = new Date();
  const anzeigen = rows.map((r) => anzeigeAnsicht(r, profilAngles, vorschlaege, jetzt)).sort((a, b) => b.aktivTage - a.aktivTage || b.erstGesehen.localeCompare(a.erstGesehen));
  const dauerlaeufer = anzeigen.filter((a) => a.aktiv && a.dauerlaeufer);
  return {
    client: { id: k.client.id, name: k.client.name },
    laender: k.laender,
    dauerlaeuferTage: DAUERLAEUFER_TAGE,
    adLibrary: { ...adLib, hinweisLaender: hinweisLaender(k.laender) },
    knightvision: kv,
    claude,
    markenprofil: !!k.profil,
    eigeneAngles: profilAngles,
    suchbegriffe: suchbegriffeAusProfil(k.profil, k.client.industry),
    wettbewerber: wettbewerber.map((w) => wettbewerberAnsicht(w, anzeigen, k.laender[0] ?? "ALL")),
    anzeigen,
    luecken: berechneLuecken(dauerlaeufer, profilAngles),
    formatLuecken: berechneFormatLuecken(dauerlaeufer, formate),
    abgleich: !!k.profil || getestet.length > 0,
    automatik: { analysenProWoche: autoAnalysenProWoche() },
  };
}

function autoAnalysenProWoche(): number {
  const n = Number(process.env.RADAR_AUTO_ANALYSEN_PRO_WOCHE ?? "0");
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

// ---------- Wettbewerber ----------

async function findeOderLegeAn(
  clientId: string,
  d: { pageId?: string | null; pageUrl?: string | null; name: string; quelle: string; notiz?: string | null },
): Promise<{ id: string; aktiv: boolean; neu: boolean }> {
  if (d.pageId) {
    const w = await prisma.wettbewerber.findFirst({ where: { clientId, pageId: d.pageId }, select: { id: true, aktiv: true } });
    if (w) return { ...w, neu: false };
    const ohneId = await prisma.wettbewerber.findFirst({ where: { clientId, pageId: null, name: { equals: d.name, mode: "insensitive" } }, select: { id: true, aktiv: true } });
    if (ohneId) {
      await prisma.wettbewerber.update({ where: { id: ohneId.id }, data: { pageId: d.pageId, pageUrl: d.pageUrl ?? undefined } });
      return { ...ohneId, neu: false };
    }
  } else {
    const w = await prisma.wettbewerber.findFirst({ where: { clientId, name: { equals: d.name, mode: "insensitive" } }, select: { id: true, aktiv: true } });
    if (w) return { ...w, neu: false };
  }
  const w = await prisma.wettbewerber.create({
    data: { clientId, name: d.name.slice(0, 120), pageId: d.pageId ?? null, pageUrl: d.pageUrl ?? null, quelle: d.quelle, notiz: d.notiz ?? null },
    select: { id: true, aktiv: true },
  });
  return { ...w, neu: true };
}

async function einzelnerWettbewerber(clientId: string, id: string): Promise<WettbewerberAnsicht> {
  const k = await kontext(clientId);
  const w = await prisma.wettbewerber.findFirst({ where: { id, clientId } });
  if (!w) throw new RadarFehler("Wettbewerber nicht gefunden", 404);
  const rows = await prisma.wettbewerbsAnzeige.findMany({ where: { clientId, wettbewerberId: id }, include: { wettbewerber: { select: { name: true } } } });
  const anzeigen = rows.map((r) => anzeigeAnsicht(r, profilAnglesAus(k.profil), new Map()));
  return wettbewerberAnsicht(w, anzeigen, k.laender[0] ?? "ALL");
}

/** Gruppiert Ad-Library-Treffer nach Seite. */
function gruppiereSeiten(anzeigen: AdLibraryAnzeige[], begriff: string | null, land: string, map = new Map<string, SeitenKandidat>(), jetzt = new Date()): Map<string, SeitenKandidat> {
  for (const a of anzeigen) {
    if (!a.page_id) continue;
    const seit = adLibraryDatum(a.ad_delivery_start_time);
    const bis = adLibraryDatum(a.ad_delivery_stop_time);
    const tage = seit ? tageZwischen(seit, bis && bis < jetzt ? bis : jetzt) : 0;
    const k = map.get(a.page_id) ?? { pageId: a.page_id, pageName: a.page_name ?? `Seite ${a.page_id}`, anzeigen: 0, dauerlaeufer: 0, laengsteTage: 0, beispiel: null, libraryUrl: seitenLibraryUrl(a.page_id, land), begriffe: [] };
    k.anzeigen++;
    if (tage >= DAUERLAEUFER_TAGE) k.dauerlaeufer++;
    if (tage > k.laengsteTage) {
      k.laengsteTage = tage;
      const text = a.ad_creative_bodies?.[0] ?? a.ad_creative_link_titles?.[0] ?? null;
      k.beispiel = text ? text.slice(0, 160) : k.beispiel;
    }
    if (begriff && !k.begriffe.includes(begriff)) k.begriffe.push(begriff);
    map.set(a.page_id, k);
  }
  return map;
}

function sortiereKandidaten(xs: SeitenKandidat[]): SeitenKandidat[] {
  return xs.sort((a, b) => b.dauerlaeufer - a.dauerlaeufer || b.anzeigen - a.anzeigen || b.laengsteTage - a.laengsteTage);
}

export interface WettbewerberAnlegenErgebnis {
  wettbewerber: WettbewerberAnsicht | null;
  /** bei reinem Namen und freier Ad Library: Seiten zur Auswahl, noch nichts angelegt */
  kandidaten: SeitenKandidat[];
  neu: boolean;
  hinweis: string | null;
}

/**
 * Wettbewerber anlegen aus Facebook-Seiten-Link, Ad-Library-Link mit `view_all_page_id`, Seiten-ID oder Name.
 * Bei einem Namen und freier Ad Library kommen erst Kandidaten zurück (nichts angelegt); mit `ohneSuche` oder
 * gesperrter Ad Library wird der Name direkt angelegt (dann ohne Seiten-ID, nur für eingefügte Links).
 */
export async function legeWettbewerberAn(
  clientId: string,
  e: { eingabe: string; name?: string | null; notiz?: string | null; ohneSuche?: boolean; quelle?: "manuell" | "ad_library_suche" },
): Promise<WettbewerberAnlegenErgebnis> {
  const k = await kontext(clientId);
  const p = parseWettbewerberEingabe(e.eingabe ?? "");
  const name = e.name?.trim() || null;
  const quelle = e.quelle ?? "manuell";
  if (!p.pageId && !p.pageUrl && !p.name && !name) throw new RadarFehler("Bitte einen Seiten-Link, eine Seiten-ID oder einen Namen eingeben.");

  const eigene = await eigeneSeiten(k);
  if (p.pageId && eigene.ids.has(p.pageId)) throw new RadarFehler("Das ist die eigene Seite des Kunden.");

  if (p.pageId || p.pageUrl) {
    let seitenName = name;
    if (p.pageId && !seitenName) {
      try {
        const r = await mitAdLibrary(k.client.agencyId, (t) => sucheAnzeigen(t, { pageIds: [p.pageId as string], laender: k.laender, aktiv: "ALL", max: 1, seitenGroesse: 1 }));
        seitenName = r.anzeigen[0]?.page_name ?? null;
      } catch {
        // Name bleibt offen, gesperrt oder Fehler ändern daran nichts
      }
    }
    seitenName = seitenName ?? p.name ?? `Seite ${p.pageId}`;
    const w = await findeOderLegeAn(clientId, { pageId: p.pageId, pageUrl: p.pageUrl, name: seitenName, quelle, notiz: e.notiz });
    if (!w.neu && !w.aktiv) await prisma.wettbewerber.update({ where: { id: w.id }, data: { aktiv: true } });
    return {
      wettbewerber: await einzelnerWettbewerber(clientId, w.id),
      kandidaten: [],
      neu: w.neu,
      hinweis: p.pageId ? null : "Ohne Seiten-ID kann das Radar die Anzeigen nicht selbst abrufen. In der Ad Library auf der Seite „Alle Anzeigen“ öffnen und diesen Link (mit view_all_page_id) eintragen, oder Anzeigen-Links von Hand einfügen.",
    };
  }

  const suchName = (name ?? p.name) as string;
  let gesperrt = false;
  if (!e.ohneSuche) {
    try {
      const land = k.laender[0] ?? "ALL";
      const r = await mitAdLibrary(k.client.agencyId, (t) => sucheAnzeigen(t, { begriffe: suchName, laender: k.laender, aktiv: "ACTIVE", max: 100 }));
      const kandidaten = sortiereKandidaten([...gruppiereSeiten(r.anzeigen, suchName, land).values()].filter((c) => !eigene.ids.has(c.pageId) && !eigene.namen.has(normAngle(c.pageName)))).slice(0, 8);
      const passend = kandidaten.find((c) => normAngle(c.pageName) === normAngle(suchName));
      if (passend) {
        const w = await findeOderLegeAn(clientId, { pageId: passend.pageId, name: passend.pageName, quelle, notiz: e.notiz });
        if (!w.neu && !w.aktiv) await prisma.wettbewerber.update({ where: { id: w.id }, data: { aktiv: true } });
        return { wettbewerber: await einzelnerWettbewerber(clientId, w.id), kandidaten: [], neu: w.neu, hinweis: null };
      }
      if (kandidaten.length) return { wettbewerber: null, kandidaten, neu: false, hinweis: "Welche Seite ist gemeint? Auswählen, dann wird sie angelegt." };
    } catch (err) {
      if (err instanceof AdLibraryGesperrtError) gesperrt = true;
    }
  }
  const w = await findeOderLegeAn(clientId, { name: suchName, quelle, notiz: e.notiz });
  if (!w.neu && !w.aktiv) await prisma.wettbewerber.update({ where: { id: w.id }, data: { aktiv: true } });
  return {
    wettbewerber: await einzelnerWettbewerber(clientId, w.id),
    kandidaten: [],
    neu: w.neu,
    hinweis: gesperrt
      ? "Angelegt ohne Seiten-ID, weil die Ad Library gesperrt ist. Anzeigen über „Links einfügen“ zuordnen."
      : e.ohneSuche
        ? "Angelegt ohne Seiten-ID. Anzeigen über „Links einfügen“ zuordnen oder die Seiten-ID nachtragen."
        : "Keine passende Seite gefunden. Angelegt ohne Seiten-ID.",
  };
}

export async function aendereWettbewerber(
  clientId: string,
  id: string,
  d: { name?: string; pageId?: string | null; pageUrl?: string | null; notiz?: string | null; aktiv?: boolean },
): Promise<WettbewerberAnsicht> {
  const w = await prisma.wettbewerber.findFirst({ where: { id, clientId }, select: { id: true } });
  if (!w) throw new RadarFehler("Wettbewerber nicht gefunden", 404);
  const data: Prisma.WettbewerberUpdateInput = {};
  if (typeof d.name === "string") {
    if (!d.name.trim()) throw new RadarFehler("Name darf nicht leer sein.");
    data.name = d.name.trim().slice(0, 120);
  }
  if (d.pageId !== undefined) {
    const pid = d.pageId === null || d.pageId === "" ? null : parseWettbewerberEingabe(d.pageId).pageId;
    if (d.pageId && !pid) throw new RadarFehler("Seiten-ID nicht erkannt. Zahl oder Ad-Library-Link mit view_all_page_id eingeben.");
    if (pid) {
      const doppelt = await prisma.wettbewerber.findFirst({ where: { clientId, pageId: pid, id: { not: id } }, select: { name: true } });
      if (doppelt) throw new RadarFehler(`Diese Seite ist schon als „${doppelt.name}“ angelegt.`, 409);
    }
    data.pageId = pid;
  }
  if (d.pageUrl !== undefined) data.pageUrl = d.pageUrl?.trim() ? d.pageUrl.trim().slice(0, 300) : null;
  if (d.notiz !== undefined) data.notiz = d.notiz?.trim() ? d.notiz.trim().slice(0, 1000) : null;
  if (typeof d.aktiv === "boolean") data.aktiv = d.aktiv;
  await prisma.wettbewerber.update({ where: { id }, data });
  return einzelnerWettbewerber(clientId, id);
}

/** Löscht den Wettbewerber samt seinen Anzeigen. Vorschläge im Morgenbrief bleiben stehen. */
export async function loescheWettbewerber(clientId: string, id: string): Promise<void> {
  const r = await prisma.wettbewerber.deleteMany({ where: { id, clientId } });
  if (!r.count) throw new RadarFehler("Wettbewerber nicht gefunden", 404);
}

// ---------- Kandidaten ----------

/**
 * Sucht Seiten, die in der Nische werben: Suchbegriffe aus dem Markenprofil (oder eigene) → Ad Library im
 * Kundenland → Seiten mit den meisten lange laufenden Anzeigen. Legt nichts an; eigene Seite und schon
 * beobachtete Seiten fallen heraus.
 */
export async function findeKandidaten(clientId: string, opt: { begriffe?: string[] } = {}): Promise<KandidatenErgebnis> {
  const k = await kontext(clientId);
  const begriffe = (opt.begriffe?.length ? opt.begriffe : suchbegriffeAusProfil(k.profil, k.client.industry))
    .map((b) => b.trim().slice(0, 80))
    .filter(Boolean)
    .slice(0, 5);
  const hinweisL = hinweisLaender(k.laender);
  if (!begriffe.length) return { begriffe: [], laender: k.laender, kandidaten: [], gesperrt: false, hinweis: "Keine Suchbegriffe: Markenprofil anlegen oder Begriffe eingeben." };

  const land = k.laender[0] ?? "ALL";
  let map: Map<string, SeitenKandidat>;
  try {
    map = await mitAdLibrary(k.client.agencyId, async (t) => {
      const m = new Map<string, SeitenKandidat>();
      for (const b of begriffe) {
        const r = await sucheAnzeigen(t, { begriffe: b, laender: k.laender, aktiv: "ACTIVE", max: 200 });
        gruppiereSeiten(r.anzeigen, b, land, m);
      }
      return m;
    });
  } catch (err) {
    if (err instanceof AdLibraryGesperrtError) return { begriffe, laender: k.laender, kandidaten: [], gesperrt: true, hinweis: err.message };
    throw err;
  }
  const [eigene, beobachtet] = await Promise.all([
    eigeneSeiten(k),
    prisma.wettbewerber.findMany({ where: { clientId, pageId: { not: null } }, select: { pageId: true } }),
  ]);
  const schon = new Set(beobachtet.map((w) => w.pageId as string));
  const kandidaten = sortiereKandidaten([...map.values()].filter((c) => !eigene.ids.has(c.pageId) && !eigene.namen.has(normAngle(c.pageName)) && !schon.has(c.pageId))).slice(0, MAX_KANDIDATEN);
  return { begriffe, laender: k.laender, kandidaten, gesperrt: false, hinweis: hinweisL };
}

// ---------- Anzeigen speichern ----------

function datenAusLibrary(ad: AdLibraryAnzeige, jetzt: Date) {
  const seit = adLibraryDatum(ad.ad_delivery_start_time);
  const bis = adLibraryDatum(ad.ad_delivery_stop_time);
  const aktiv = !bis || bis.getTime() > jetzt.getTime();
  const texte: AnzeigenTexte = {
    bodies: (ad.ad_creative_bodies ?? []).filter(Boolean).slice(0, 10),
    titles: (ad.ad_creative_link_titles ?? []).filter(Boolean).slice(0, 10),
    descriptions: (ad.ad_creative_link_descriptions ?? []).filter(Boolean).slice(0, 10),
    captions: (ad.ad_creative_link_captions ?? []).filter(Boolean).slice(0, 10),
  };
  return {
    seit,
    bis: aktiv ? null : bis,
    aktiv,
    aktivTage: seit ? tageZwischen(seit, aktiv ? jetzt : (bis as Date)) : 0,
    texte: texte as unknown as Prisma.InputJsonValue,
    snapshotUrl: bereinigeSnapshotUrl(ad.ad_snapshot_url),
    plattformen: (ad.publisher_platforms ?? []) as unknown as Prisma.InputJsonValue,
  };
}

/** Speichert eine Anzeige aus der Ad Library. `quelle` gilt nur beim Anlegen; eine eingefügte Anzeige bleibt „link“. */
async function speichereLibraryAnzeige(clientId: string, wettbewerberId: string, ad: AdLibraryAnzeige, quelle: "ad_library" | "link", jetzt: Date): Promise<{ neu: boolean }> {
  const daten = datenAusLibrary(ad, jetzt);
  const vorhanden = await prisma.wettbewerbsAnzeige.findUnique({ where: { clientId_libraryId: { clientId, libraryId: ad.id } }, select: { id: true } });
  if (vorhanden) {
    await prisma.wettbewerbsAnzeige.update({ where: { id: vorhanden.id }, data: { ...daten, wettbewerberId, zuletztGesehen: jetzt } });
    return { neu: false };
  }
  await prisma.wettbewerbsAnzeige.create({
    data: { clientId, wettbewerberId, libraryId: ad.id, libraryUrl: libraryUrlFuer(ad.id), quelle, erstGesehen: jetzt, zuletztGesehen: jetzt, ...daten },
  });
  return { neu: true };
}

async function aktivTageNeu(clientId: string, jetzt = new Date()): Promise<void> {
  const rows = await prisma.wettbewerbsAnzeige.findMany({ where: { clientId, seit: { not: null } }, select: { id: true, seit: true, bis: true, aktiv: true, aktivTage: true } });
  for (const r of rows) {
    const t = liveTage(r, jetzt);
    if (t !== r.aktivTage) await prisma.wettbewerbsAnzeige.update({ where: { id: r.id }, data: { aktivTage: t } });
  }
}

// ---------- Links von Hand ----------

export interface LinksErgebnis {
  angelegt: number;
  vorhanden: number;
  ids: string[];
  ungueltig: string[];
  /** Seiten-IDs aus eingefügten „Alle Anzeigen“-Links: als Wettbewerber anlegen, nicht als Anzeige */
  seiten: string[];
  /** Details aus der Ad Library nachgeladen */
  details: number;
  gesperrt: boolean;
  hinweis: string | null;
}

async function sammelstelle(clientId: string): Promise<string> {
  const w = await findeOderLegeAn(clientId, { name: SAMMELSTELLE, quelle: "manuell", notiz: "Sammelstelle für eingefügte Links ohne Wettbewerber. Anzeigen später zuordnen." });
  return w.id;
}

/**
 * Ad-Library-Links einfügen (auch viele auf einmal). Ordnet sie dem gewählten oder einem neuen Wettbewerber zu,
 * sonst der Seite aus den nachgeladenen Details, sonst der Sammelstelle „Ohne Zuordnung“. Ist die Ad Library frei,
 * kommen Texte, Laufzeit und Seite aus der API; sonst zählt das Datum aus der Zeile oder `seit`.
 */
export async function fuegeLinksEin(clientId: string, e: { text: string; wettbewerberId?: string | null; neuerWettbewerber?: string | null; seit?: string | null }): Promise<LinksErgebnis> {
  const p = parseAdLibraryLinks(e.text ?? "");
  if (!p.anzeigen.length) {
    throw new RadarFehler(
      p.seiten.length
        ? "Das sind Links zu ganzen Seiten (view_all_page_id). Die bitte oben als Wettbewerber anlegen, hier nur Links zu einzelnen Anzeigen."
        : "Keine Ad-Library-ID gefunden. Erwartet: https://www.facebook.com/ads/library/?id=… oder die Bibliotheks-ID.",
    );
  }
  if (p.anzeigen.length > 50) throw new RadarFehler("Höchstens 50 Anzeigen auf einmal.");
  const seitStandard = e.seit && /^\d{4}-\d{2}-\d{2}$/.test(e.seit) ? e.seit : null;
  const k = await kontext(clientId);
  const jetzt = new Date();

  let zielId: string | null = null;
  if (e.wettbewerberId) {
    const w = await prisma.wettbewerber.findFirst({ where: { id: e.wettbewerberId, clientId }, select: { id: true } });
    if (!w) throw new RadarFehler("Wettbewerber nicht gefunden", 404);
    zielId = w.id;
  } else if (e.neuerWettbewerber?.trim()) {
    zielId = (await findeOderLegeAn(clientId, { name: e.neuerWettbewerber.trim(), quelle: "manuell" })).id;
  }

  const ids = p.anzeigen.map((a) => a.libraryId);
  const details = new Map<string, AdLibraryAnzeige>();
  let gesperrt = false;
  let hinweis: string | null = null;
  try {
    const liste = await mitAdLibrary(k.client.agencyId, (t) => holeAnzeigenNachId(t, ids));
    for (const a of liste) if (a?.id) details.set(a.id, a);
  } catch (err) {
    if (err instanceof AdLibraryGesperrtError) gesperrt = true;
    else hinweis = `Details aus der Ad Library nicht geladen: ${err instanceof Error ? err.message : String(err)}`;
  }

  let angelegt = 0;
  let vorhanden = 0;
  let fallback: string | null = null;
  const eigene = await eigeneSeiten(k);
  for (const { libraryId, seit: seitZeile } of p.anzeigen) {
    const d = details.get(libraryId);
    if (d?.page_id && eigene.ids.has(d.page_id)) continue;
    let wid = zielId;
    if (!wid && d?.page_id) wid = (await findeOderLegeAn(clientId, { pageId: d.page_id, name: d.page_name ?? `Seite ${d.page_id}`, quelle: "manuell" })).id;
    if (!wid) wid = fallback ?? (fallback = await sammelstelle(clientId));

    if (d) {
      const r = await speichereLibraryAnzeige(clientId, wid, d, "link", jetzt);
      if (r.neu) angelegt++;
      else vorhanden++;
      continue;
    }
    const seitTag = seitZeile ?? seitStandard;
    const seit = seitTag ? new Date(`${seitTag}T00:00:00Z`) : null;
    const alt = await prisma.wettbewerbsAnzeige.findUnique({ where: { clientId_libraryId: { clientId, libraryId } }, select: { id: true, seit: true, wettbewerberId: true } });
    if (alt) {
      vorhanden++;
      const data: Prisma.WettbewerbsAnzeigeUncheckedUpdateInput = { zuletztGesehen: jetzt };
      if (seit && !alt.seit) {
        data.seit = seit;
        data.aktivTage = tageZwischen(seit, jetzt);
      }
      if (zielId && alt.wettbewerberId !== zielId) data.wettbewerberId = zielId;
      await prisma.wettbewerbsAnzeige.update({ where: { id: alt.id }, data });
      continue;
    }
    await prisma.wettbewerbsAnzeige.create({
      data: { clientId, wettbewerberId: wid, libraryId, libraryUrl: libraryUrlFuer(libraryId), quelle: "link", seit, aktiv: true, aktivTage: seit ? tageZwischen(seit, jetzt) : 0, erstGesehen: jetzt, zuletztGesehen: jetzt },
    });
    angelegt++;
  }

  if (!hinweis && gesperrt && !p.anzeigen.some((a) => a.seit) && !seitStandard) {
    hinweis = "Ohne Ad-Library-Zugang fehlen Laufzeit und Text. „Aktiv seit“ aus der Ad Library dazuschreiben (in dieselbe Zeile oder ins Datumsfeld), dann zählt die Anzeige als Dauerläufer.";
  }
  return { angelegt, vorhanden, ids, ungueltig: p.ungueltig, seiten: p.seiten, details: details.size, gesperrt, hinweis };
}

export async function aendereAnzeige(
  clientId: string,
  id: string,
  d: { seit?: string | null; wettbewerberId?: string; angle?: string | null; hook?: string | null; format?: string | null; aktiv?: boolean },
): Promise<WettbewerbsAnzeigeAnsicht> {
  const a = await prisma.wettbewerbsAnzeige.findFirst({ where: { id, clientId }, select: { id: true, bis: true, aktiv: true } });
  if (!a) throw new RadarFehler("Anzeige nicht gefunden", 404);
  const data: Prisma.WettbewerbsAnzeigeUncheckedUpdateInput = {};
  const jetzt = new Date();
  if (d.seit !== undefined) {
    if (d.seit !== null && !/^\d{4}-\d{2}-\d{2}$/.test(d.seit)) throw new RadarFehler("Datum im Format JJJJ-MM-TT.");
    const seit = d.seit ? new Date(`${d.seit}T00:00:00Z`) : null;
    if (seit && seit > jetzt) throw new RadarFehler("Das Datum liegt in der Zukunft.");
    data.seit = seit;
    data.aktivTage = seit ? tageZwischen(seit, a.aktiv || !a.bis ? jetzt : a.bis) : 0;
  }
  if (d.wettbewerberId) {
    const w = await prisma.wettbewerber.findFirst({ where: { id: d.wettbewerberId, clientId }, select: { id: true } });
    if (!w) throw new RadarFehler("Wettbewerber nicht gefunden", 404);
    data.wettbewerberId = w.id;
  }
  if (d.angle !== undefined) data.angle = d.angle?.trim() ? ohneStriche(d.angle).slice(0, 80) : null;
  if (d.hook !== undefined) data.hook = d.hook?.trim() ? d.hook.trim().slice(0, 200) : null;
  if (d.format !== undefined) data.format = d.format?.trim() ? d.format.trim().slice(0, 30) : null;
  if (typeof d.aktiv === "boolean") {
    data.aktiv = d.aktiv;
    if (!d.aktiv && !a.bis) data.bis = jetzt;
    if (d.aktiv) data.bis = null;
  }
  await prisma.wettbewerbsAnzeige.update({ where: { id }, data });
  return einzelneAnzeige(clientId, id);
}

export async function loescheAnzeige(clientId: string, id: string): Promise<void> {
  const r = await prisma.wettbewerbsAnzeige.deleteMany({ where: { id, clientId } });
  if (!r.count) throw new RadarFehler("Anzeige nicht gefunden", 404);
}

async function einzelneAnzeige(clientId: string, id: string): Promise<WettbewerbsAnzeigeAnsicht> {
  const [k, r, v] = await Promise.all([
    kontext(clientId),
    prisma.wettbewerbsAnzeige.findFirst({ where: { id, clientId }, include: { wettbewerber: { select: { name: true } } } }),
    vorschlaegeJeAnzeige(clientId),
  ]);
  if (!r) throw new RadarFehler("Anzeige nicht gefunden", 404);
  return anzeigeAnsicht(r, profilAnglesAus(k.profil), v);
}

// ---------- Aktualisieren ----------

/**
 * Holt die aktiven Anzeigen aller aktiven Wettbewerber mit Seiten-ID aus der Ad Library (bis zu 10 Seiten je
 * Abfrage), speichert sie, rechnet `aktivTage`, markiert nicht mehr gesehene als inaktiv (nur wenn die Abfrage
 * vollständig war) und setzt `letzteAbfrage` und `letzterFehler`. Ist die Ad Library gesperrt, bleiben die
 * Anzeigen, wie sie sind; nur die Laufzeiten der aktiven Anzeigen werden fortgeschrieben.
 */
export async function aktualisiereRadar(clientId: string): Promise<RadarAktualisierung> {
  const k = await kontext(clientId);
  const jetzt = new Date();
  const alle = await prisma.wettbewerber.findMany({ where: { clientId, aktiv: true }, select: { id: true, pageId: true } });
  const mitSeite = alle.filter((w) => !!w.pageId);
  const ohneSeite = alle.filter((w) => !w.pageId);
  let neu = 0;
  let gesperrt = false;

  const gruppen = chunks(mitSeite, 10);
  for (let gi = 0; gi < gruppen.length; gi++) {
    const gruppe = gruppen[gi];
    let ergebnis;
    try {
      ergebnis = await mitAdLibrary(k.client.agencyId, (t) => sucheAnzeigen(t, { pageIds: gruppe.map((w) => w.pageId as string), laender: k.laender, aktiv: "ACTIVE", max: MAX_ANZEIGEN_JE_ABFRAGE }));
    } catch (err) {
      if (err instanceof AdLibraryGesperrtError) {
        gesperrt = true;
        const rest = gruppen.slice(gi).flat().map((w) => w.id);
        await prisma.wettbewerber.updateMany({ where: { id: { in: rest } }, data: { letzteAbfrage: jetzt, letzterFehler: `Ad Library gesperrt. ${err.message}`.slice(0, 500) } });
        break;
      }
      const meldung = err instanceof Error ? err.message : String(err);
      await prisma.wettbewerber.updateMany({ where: { id: { in: gruppe.map((w) => w.id) } }, data: { letzteAbfrage: jetzt, letzterFehler: `Abfrage fehlgeschlagen: ${meldung}`.slice(0, 500) } });
      continue;
    }

    const seiteZuW = new Map(gruppe.map((w) => [w.pageId as string, w.id]));
    const gesehen = new Map<string, string[]>(gruppe.map((w) => [w.id, []]));
    for (const ad of ergebnis.anzeigen) {
      const wid = ad.page_id ? seiteZuW.get(ad.page_id) : undefined;
      if (!wid || !ad.id) continue;
      const r = await speichereLibraryAnzeige(clientId, wid, ad, "ad_library", jetzt);
      if (r.neu) neu++;
      gesehen.get(wid)?.push(ad.id);
    }
    await prisma.wettbewerber.updateMany({
      where: { id: { in: gruppe.map((w) => w.id) } },
      data: { letzteAbfrage: jetzt, letzterFehler: ergebnis.vollstaendig ? null : `Mehr als ${MAX_ANZEIGEN_JE_ABFRAGE} aktive Anzeigen in dieser Gruppe, nur die ersten gelesen. Nicht gesehene bleiben unverändert.` },
    });
    if (ergebnis.vollstaendig) {
      for (const [wid, libIds] of gesehen) {
        const weg = await prisma.wettbewerbsAnzeige.findMany({ where: { clientId, wettbewerberId: wid, aktiv: true, libraryId: { notIn: libIds } }, select: { id: true, seit: true, zuletztGesehen: true } });
        for (const a of weg) {
          const bis = a.zuletztGesehen < jetzt ? a.zuletztGesehen : jetzt;
          await prisma.wettbewerbsAnzeige.update({ where: { id: a.id }, data: { aktiv: false, bis, aktivTage: a.seit ? tageZwischen(a.seit, bis) : 0 } });
        }
      }
    }
  }
  if (ohneSeite.length) {
    await prisma.wettbewerber.updateMany({
      where: { id: { in: ohneSeite.map((w) => w.id) } },
      data: { letzteAbfrage: jetzt, letzterFehler: "Keine Seiten-ID: das Radar kann hier nichts selbst abrufen. Seiten-ID nachtragen oder Links von Hand einfügen." },
    });
  }
  await aktivTageNeu(clientId, jetzt);
  const aktiv = await prisma.wettbewerbsAnzeige.count({ where: { clientId, aktiv: true } });
  return { wettbewerber: mitSeite.length, neu, aktiv, gesperrt };
}

// ---------- Einordnung (Claude) ----------

export interface EinordnungErgebnis {
  eingeordnet: number;
  /** ausgewählt, aber nicht eingeordnet (kein Claude, Fehler) */
  offen: number;
  costCents: number;
  grund: "kein_claude" | "kein_text" | "fehler" | null;
  fehler: string | null;
}

function textFuerClaude(r: { texte: unknown; analyse: unknown }) {
  const t = texteAus(r.texte);
  const a = analyseAus(r.analyse);
  const analyse = a ? [a.summary, a.analysis?.slice(0, 900), a.transcription ? `Transkript: ${a.transcription.slice(0, 400)}` : null].filter(Boolean).join("\n") : null;
  return { texte: (t?.bodies ?? []).slice(0, 2).map((b) => b.slice(0, 700)), titel: [...(t?.titles ?? []), ...(t?.descriptions ?? [])].slice(0, 3).map((x) => x.slice(0, 160)), analyse };
}

/**
 * Claude ordnet Anzeigen ein (Angle, Hook, Format), stapelweise. Angles möglichst mit den Namen aus dem
 * Markenprofil. Standard: noch nicht eingeordnete Anzeigen, längste zuerst. `anzeigeIds` plus `neu` ordnet
 * bestimmte Anzeigen neu ein (nach einer Analyse).
 */
/**
 * Einordnung ohne Claude: Gemini (Plattform-Zugang über Vertex) mit demselben Auftrag und festem Schema. Damit ordnet
 * das Radar auch für Agenturen ohne eigenen Claude-Schlüssel ein. Antwort wird mit demselben Zod-Schema geprüft.
 */
export async function einordnenMitGemini(user: string, ctx?: { clientId: string; agencyId: string }): Promise<Einordnung> {
  const { ai } = getGeminiClient();
  const start = Date.now();
  const antwort = await ai.models.generateContent({
    model: "gemini-2.5-flash",
    contents: [{ role: "user", parts: [{ text: user }] }],
    config: {
      systemInstruction: SYSTEM_EINORDNUNG.map((b) => b.text).join("\n\n"),
      maxOutputTokens: 4000,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          anzeigen: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: { id: { type: Type.STRING }, angle: { type: Type.STRING }, hook: { type: Type.STRING }, format: { type: Type.STRING, enum: [...EINORDNUNG_FORMATE] } },
              required: ["id", "angle", "hook", "format"],
            },
          },
        },
        required: ["anzeigen"],
      },
      temperature: 0.2,
      thinkingConfig: { thinkingBudget: 0 },
      abortSignal: AbortSignal.timeout(60_000),
    },
  });
  if (ctx) {
    const u = antwort.usageMetadata;
    const eingabe = u?.promptTokenCount ?? 0;
    const ausgabe = (u?.candidatesTokenCount ?? 0) + (u?.thoughtsTokenCount ?? 0);
    await trackAiUsage({ ...ctx, provider: "gemini", operationType: "competitor_analyze", inputTokens: eingabe, outputTokens: ausgabe, totalTokens: eingabe + ausgabe, durationMs: Date.now() - start });
  }
  return EinordnungSchema.parse(JSON.parse(antwort.text ?? "{}"));
}

/** Einordnungen über Gemini je Brand und Tag (Stapel), damit der Plattform-Zugang nicht unbegrenzt läuft */
export const GEMINI_STAPEL_JE_TAG = 30;

export async function ordneWettbewerbsAnzeigenEin(clientId: string, opt: { max?: number; anzeigeIds?: string[]; neu?: boolean } = {}): Promise<EinordnungErgebnis> {
  const k = await kontext(clientId);
  const where: Prisma.WettbewerbsAnzeigeWhereInput = { clientId };
  if (opt.anzeigeIds?.length) where.id = { in: opt.anzeigeIds };
  if (!opt.neu) where.angle = null;
  const rows = await prisma.wettbewerbsAnzeige.findMany({ where, include: { wettbewerber: { select: { name: true } } }, orderBy: [{ aktivTage: "desc" }, { erstGesehen: "desc" }], take: 200 });
  const auswahl = rows
    .map((r) => ({ r, t: textFuerClaude(r) }))
    .filter(({ t }) => t.texte.length || t.titel.length || t.analyse)
    .slice(0, Math.max(1, opt.max ?? EINORDNUNG_MAX));
  if (!auswahl.length) return { eingeordnet: 0, offen: 0, costCents: 0, grund: rows.length ? "kein_text" : null, fehler: null };
  // Ohne Claude übernimmt Gemini (Plattform-Zugang); fehlt auch der, bleibt es bei „kein_claude“
  const mitClaude = await isClaudeConfigured(k.client.agencyId);
  let geminiRest = Infinity;
  if (!mitClaude) {
    try {
      getGeminiClient();
    } catch {
      return { eingeordnet: 0, offen: auswahl.length, costCents: 0, grund: "kein_claude", fehler: null };
    }
    const heute = await prisma.aiUsageLog.count({ where: { clientId, provider: "gemini", operationType: "competitor_analyze", createdAt: { gte: new Date(Date.now() - 86_400_000) } } });
    geminiRest = GEMINI_STAPEL_JE_TAG - heute;
    if (geminiRest <= 0) return { eingeordnet: 0, offen: auswahl.length, costCents: 0, grund: "fehler", fehler: "Tageslimit für die Einordnung erreicht. Morgen geht es weiter, mit eigenem Claude-Schlüssel ohne Limit." };
  }

  const eigeneAngles = (k.profil?.angles ?? []).map((a) => ({ name: a.name, beschreibung: a.beschreibung.slice(0, 160), status: a.status }));
  const nische = k.profil ? `${k.profil.marke.nische} (${k.profil.marke.kategorie})` : k.client.industry;
  let eingeordnet = 0;
  let costCents = 0;
  const jetzt = new Date();
  for (const stapel of chunks(auswahl, EINORDNUNG_STAPEL)) {
    try {
      const user = userEinordnung({
        nische,
        eigeneAngles,
        anzeigen: stapel.map(({ r, t }) => ({ id: r.id, wettbewerber: r.wettbewerber.name, tage: liveTage(r, jetzt), texte: t.texte, titel: t.titel, analyse: t.analyse })),
      });
      let data: Einordnung;
      if (mitClaude) {
        const res = await claudeJSON(
          { agencyId: k.client.agencyId, clientId, operationType: "competitor_analyze" },
          { system: SYSTEM_EINORDNUNG, user, schema: EinordnungSchema, effort: "low", maxTokens: 3000 },
        );
        costCents += res.usage.costCents;
        data = res.data;
      } else {
        if (geminiRest-- <= 0) break;
        data = await einordnenMitGemini(user, { clientId, agencyId: k.client.agencyId });
      }
      const ids = new Set(stapel.map(({ r }) => r.id));
      for (const e of data.anzeigen) {
        if (!ids.has(e.id)) continue;
        ids.delete(e.id);
        await prisma.wettbewerbsAnzeige.update({
          where: { id: e.id },
          data: { angle: ohneStriche(e.angle).slice(0, 80) || "unklar", hook: ohneStriche(e.hook).slice(0, 200) || null, format: e.format },
        });
        eingeordnet++;
      }
    } catch (err) {
      console.error("[Radar] Einordnung", clientId, err instanceof Error ? err.message : err);
      return { eingeordnet, offen: auswahl.length - eingeordnet, costCents, grund: "fehler", fehler: "Die Einordnung ist abgebrochen. Bitte gleich noch einmal versuchen." };
    }
  }
  return { eingeordnet, offen: auswahl.length - eingeordnet, costCents, grund: null, fehler: null };
}

// ---------- Analyse (KnightVision) ----------

function erwarteteCredits(basis: number, stufe: string | null): number {
  if (stufe === "standard") return basis;
  // api_plus10 und unbekannt: Standardsatz plus 10 Prozent, einmal aufgerundet (vorsichtig gerechnet)
  return Math.ceil(Math.round(basis * KV_AUFSCHLAG * 1000) / 1000);
}

/** Kostenvoranschlag aus dem Live-Preis (`GET /credits`, kostenlos). */
export async function analyseVoranschlag(clientId: string): Promise<AnalyseVoranschlag> {
  const k = await kontext(clientId);
  if (!(await isKnightVisionConfigured(k.client.agencyId))) {
    return { konfiguriert: false, basis: null, erwartet: null, guthaben: null, reicht: false, stufe: null, hinweis: "Kein KnightVision-Schlüssel. Unter Einstellungen, eigene Schlüssel, eintragen." };
  }
  const c = await holeCredits(k.client.agencyId);
  const basis = typeof c.costs?.analysis === "number" ? c.costs.analysis : typeof c.credit_cost_per_analysis === "number" ? c.credit_cost_per_analysis : null;
  const tier = (c as unknown as { pricing_tier?: unknown }).pricing_tier;
  const stufe = typeof tier === "string" ? tier : null;
  const erwartet = basis === null ? null : erwarteteCredits(basis, stufe);
  const guthaben = typeof c.credits_remaining === "number" ? c.credits_remaining : null;
  const reicht = erwartet !== null && guthaben !== null && guthaben >= erwartet;
  return {
    konfiguriert: true,
    basis,
    erwartet,
    guthaben,
    reicht,
    stufe,
    hinweis: erwartet === null ? "KnightVision nennt keinen Preis für Analysen." : !reicht ? `Guthaben ${guthaben ?? 0} Credits, nötig ${erwartet}. Im KnightVision-Partner-Dashboard aufladen.` : null,
  };
}

export interface AnalyseStart {
  jobId: string;
  status: "laeuft" | "wartet";
  credits: number | null;
  meldung: string | null;
}

/**
 * Startet die KnightVision-Analyse einer Anzeige. Nur mit Bestätigung mindestens des aktuellen Preises.
 * Der `ProduktionsJob` wird vor dem Absenden gespeichert. Kommt keine Antwort (Netz), bleibt der Auftrag offen
 * und wird über `pruefeAnalyse` mit der KnightVision-Liste abgeglichen; nie automatisch neu gesendet.
 */
export async function analysiereWettbewerbsAnzeige(clientId: string, anzeigeId: string, userId: string, opt: { bestaetigteCredits: number; erneut?: boolean }): Promise<AnalyseStart> {
  const a = await prisma.wettbewerbsAnzeige.findFirst({ where: { id: anzeigeId, clientId }, select: { id: true, libraryId: true, libraryUrl: true, analyseStatus: true } });
  if (!a) throw new RadarFehler("Anzeige nicht gefunden", 404);
  if (a.analyseStatus === "laeuft") throw new RadarFehler("Die Analyse läuft schon.", 409);
  if (a.analyseStatus === "fertig" && !opt.erneut) throw new RadarFehler("Die Anzeige ist schon analysiert.", 409);

  const k = await kontext(clientId);
  const v = await analyseVoranschlag(clientId);
  if (!v.konfiguriert) throw new KnightVisionUnavailableError();
  if (v.erwartet === null) throw new RadarFehler("KnightVision nennt keinen Preis für Analysen, deshalb kein Start.", 502);
  if (!(typeof opt.bestaetigteCredits === "number" && opt.bestaetigteCredits >= v.erwartet)) {
    throw new RadarFehler(`Bitte die Kosten bestätigen: aktuell ${v.erwartet} Credits.`, 409);
  }
  if (!v.reicht) throw new RadarFehler(v.hinweis ?? "Nicht genug KnightVision-Credits.", 402);

  const job = await prisma.produktionsJob.create({
    data: {
      clientId,
      anbieter: "knightvision",
      art: "analyse",
      modell: "analyze",
      status: "wartet",
      kostenCredits: v.erwartet,
      gestartetVon: userId,
      eingabe: { url: a.libraryUrl, wettbewerbsAnzeigeId: a.id, libraryId: a.libraryId, bestaetigteCredits: opt.bestaetigteCredits, erwarteteCredits: v.erwartet, preisstufe: v.stufe, automatisch: userId === AUTOMATIK_NUTZER },
    },
    select: { id: true },
  });
  const sperre = await prisma.wettbewerbsAnzeige.updateMany({ where: { id: a.id, analyseStatus: { not: "laeuft" } }, data: { analyseStatus: "laeuft", analyseJobId: job.id } });
  if (!sperre.count) {
    await prisma.produktionsJob.update({ where: { id: job.id }, data: { status: "fehler", fehler: "Doppelt gestartet, nicht abgeschickt." } });
    throw new RadarFehler("Die Analyse läuft schon.", 409);
  }

  try {
    const antwort = await starteAnalyse(k.client.agencyId, a.libraryUrl, job.id);
    const credits = typeof antwort.credits_used === "number" ? antwort.credits_used : v.erwartet;
    await prisma.produktionsJob.update({ where: { id: job.id }, data: { externeId: antwort.job_id, status: "laeuft", kostenCredits: credits } });
    return { jobId: job.id, status: "laeuft", credits, meldung: null };
  } catch (err) {
    const abgelehnt = (err instanceof KnightVisionApiError && err.status < 500) || err instanceof KnightVisionUnavailableError;
    const meldung = err instanceof Error ? err.message : String(err);
    if (abgelehnt) {
      await prisma.produktionsJob.update({ where: { id: job.id }, data: { status: "fehler", fehler: meldung.slice(0, 1000), kostenCredits: 0 } });
      await prisma.wettbewerbsAnzeige.update({ where: { id: a.id }, data: { analyseStatus: "fehler" } });
      throw err;
    }
    // Unklar, ob KnightVision den Auftrag angenommen hat: nicht neu senden, später über die Liste abgleichen.
    await prisma.produktionsJob.update({ where: { id: job.id }, data: { fehler: `Keine eindeutige Antwort beim Absenden (${meldung}). Abgleich über die KnightVision-Liste, Referenz ${job.id}.`.slice(0, 1000) } });
    return { jobId: job.id, status: "wartet", credits: null, meldung: "Keine eindeutige Antwort von KnightVision. Nicht neu starten, der Stand wird abgeglichen." };
  }
}

export interface AnalysePruefung {
  status: AnalyseZustand;
  meldung: string | null;
  anzeige: WettbewerbsAnzeigeAnsicht;
}

/** Fragt den Stand einer laufenden Analyse ab und schließt sie ab (Ergebnis speichern, Einordnung für diese Anzeige). */
export async function pruefeAnalyse(clientId: string, anzeigeId: string): Promise<AnalysePruefung> {
  const a = await prisma.wettbewerbsAnzeige.findFirst({ where: { id: anzeigeId, clientId }, select: { id: true, analyseStatus: true, analyseJobId: true } });
  if (!a) throw new RadarFehler("Anzeige nicht gefunden", 404);
  const fertigAnsicht = async (meldung: string | null): Promise<AnalysePruefung> => {
    const anzeige = await einzelneAnzeige(clientId, anzeigeId);
    return { status: anzeige.analyseStatus, meldung, anzeige };
  };
  if (a.analyseStatus !== "laeuft" || !a.analyseJobId) return fertigAnsicht(null);

  const k = await kontext(clientId);
  const job = await prisma.produktionsJob.findFirst({ where: { id: a.analyseJobId, clientId } });
  const fehlerSetzen = async (text: string) => {
    if (job) await prisma.produktionsJob.update({ where: { id: job.id }, data: { status: "fehler", fehler: text.slice(0, 1000), fertigAt: new Date() } });
    await prisma.wettbewerbsAnzeige.updateMany({ where: { id: a.id, analyseStatus: "laeuft" }, data: { analyseStatus: "fehler" } });
  };
  if (!job) {
    await fehlerSetzen("Auftrag nicht gefunden.");
    return fertigAnsicht("Auftrag nicht gefunden.");
  }

  let externeId = job.externeId;
  if (!externeId) {
    const liste = (await listeAnalysen(k.client.agencyId, 20)) as { analyses?: { job_id?: string; partner_job_id?: string }[] } | null;
    const treffer = liste?.analyses?.find((x) => x.partner_job_id === job.id && x.job_id);
    if (treffer?.job_id) {
      externeId = treffer.job_id;
      await prisma.produktionsJob.update({ where: { id: job.id }, data: { externeId, status: "laeuft", fehler: null } });
    } else if (Date.now() - job.createdAt.getTime() > ABGLEICH_FRIST_MS) {
      await fehlerSetzen("Der Auftrag ist bei KnightVision nicht angekommen. Neu starten ist möglich.");
      return fertigAnsicht("Der Auftrag ist bei KnightVision nicht angekommen. Neu starten ist möglich.");
    } else {
      return fertigAnsicht("Antwort von KnightVision fehlte, der Auftrag wird abgeglichen.");
    }
  }

  const s = await kvAnalyseStatus(k.client.agencyId, externeId);
  if (istFertig(s.status)) {
    const r = s.result ?? {};
    const analyse: KnightVisionAnalyse = { summary: r.summary ?? null, analysis: r.analysis ?? null, transcription: r.transcription ?? null, ugc_script: r.ugc_script ?? null };
    const abgeschlossen = await prisma.wettbewerbsAnzeige.updateMany({ where: { id: a.id, analyseStatus: "laeuft" }, data: { analyseStatus: "fertig", analyse: analyse as unknown as Prisma.InputJsonValue } });
    await prisma.produktionsJob.update({ where: { id: job.id }, data: { status: "fertig", ergebnis: analyse as unknown as Prisma.InputJsonValue, fertigAt: new Date(), fehler: null } });
    if (abgeschlossen.count) {
      try {
        await ordneWettbewerbsAnzeigenEin(clientId, { anzeigeIds: [a.id], neu: true, max: 1 });
      } catch (err) {
        console.error("[Radar] Einordnung nach Analyse fehlgeschlagen", a.id, err instanceof Error ? err.message : err);
      }
    }
    return fertigAnsicht(null);
  }
  if (istFehler(s.status)) {
    await fehlerSetzen(`KnightVision: ${s.error ?? s.message ?? "Fehler"} (Credits werden von KnightVision erstattet).`);
    return fertigAnsicht(s.error ?? s.message ?? "Analyse fehlgeschlagen.");
  }
  return fertigAnsicht(s.message ?? `Stand: ${s.status}`);
}

/** Für den Cron: alle offenen Analysen abfragen (optional nur eines Kunden). Liest nur, startet nichts. */
export async function pruefeOffeneAnalysen(clientId?: string): Promise<{ geprueft: number; fertig: number; fehler: number }> {
  const offen = await prisma.wettbewerbsAnzeige.findMany({ where: { analyseStatus: "laeuft", ...(clientId ? { clientId } : {}) }, select: { id: true, clientId: true }, take: 30 });
  let fertig = 0;
  let fehler = 0;
  for (const a of offen) {
    try {
      const r = await pruefeAnalyse(a.clientId, a.id);
      if (r.status === "fertig") fertig++;
      if (r.status === "fehler") fehler++;
    } catch {
      fehler++;
    }
  }
  return { geprueft: offen.length, fertig, fehler };
}

// ---------- Automatik (Cron) ----------

export interface RadarWocheErgebnis extends RadarAktualisierung {
  clientId: string;
  eingeordnet: number;
  analysenGestartet: number;
  fehler: string[];
}

/**
 * Wöchentlicher Lauf je Kunde: Radar aktualisieren, neue Anzeigen einordnen. Automatische Analysen nur, wenn
 * `RADAR_AUTO_ANALYSEN_PRO_WOCHE` > 0 und ein KnightVision-Schlüssel da ist: dann höchstens so viele Dauerläufer
 * ohne Analyse je Kunde und Woche (gezählt über die Aufträge der Automatik der letzten sieben Tage).
 */
export async function radarWoche(clientId: string): Promise<RadarWocheErgebnis> {
  const k = await kontext(clientId);
  const fehler: string[] = [];
  const aktualisierung = await aktualisiereRadar(clientId);

  let analysenGestartet = 0;
  const proWoche = autoAnalysenProWoche();
  if (proWoche > 0 && (await isKnightVisionConfigured(k.client.agencyId))) {
    const schon = await prisma.produktionsJob.count({ where: { clientId, anbieter: "knightvision", art: "analyse", gestartetVon: AUTOMATIK_NUTZER, createdAt: { gte: new Date(Date.now() - 7 * TAG_MS) } } });
    const rest = proWoche - schon;
    if (rest > 0) {
      const jetzt = new Date();
      const kandidaten = (await prisma.wettbewerbsAnzeige.findMany({ where: { clientId, aktiv: true, analyseStatus: "keine" }, select: { id: true, seit: true, bis: true, aktiv: true, aktivTage: true }, orderBy: { aktivTage: "desc" }, take: 50 }))
        .map((r) => ({ id: r.id, tage: liveTage(r, jetzt) }))
        .filter((r) => r.tage >= DAUERLAEUFER_TAGE)
        .sort((x, y) => y.tage - x.tage)
        .slice(0, rest);
      if (kandidaten.length) {
        try {
          const v = await analyseVoranschlag(clientId);
          for (const c of kandidaten) {
            if (v.erwartet === null) break;
            try {
              const s = await analysiereWettbewerbsAnzeige(clientId, c.id, AUTOMATIK_NUTZER, { bestaetigteCredits: v.erwartet });
              analysenGestartet++;
              if (s.status === "wartet") break; // unklare Antwort: keine weiteren Aufträge in diesem Lauf
            } catch (err) {
              fehler.push(`Analyse ${c.id}: ${err instanceof Error ? err.message : String(err)}`);
              break;
            }
          }
        } catch (err) {
          fehler.push(`KnightVision: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
    }
  }

  let eingeordnet = 0;
  try {
    const e = await ordneWettbewerbsAnzeigenEin(clientId);
    eingeordnet = e.eingeordnet;
    if (e.fehler) fehler.push(`Einordnung: ${e.fehler}`);
  } catch (err) {
    fehler.push(`Einordnung: ${err instanceof Error ? err.message : String(err)}`);
  }
  return { clientId, ...aktualisierung, eingeordnet, analysenGestartet, fehler };
}

/** Kunden mit mindestens einem aktiven Wettbewerber. */
export async function clientsFuerRadar(): Promise<{ id: string; name: string }[]> {
  return prisma.client.findMany({ where: { wettbewerber: { some: { aktiv: true } } }, select: { id: true, name: true }, orderBy: { name: "asc" } });
}

// ---------- Morgenlauf ----------

const KOMPAKT_MAX_ZEICHEN = 1500;

/**
 * Kleine Zusammenfassung für den Claude-Kontext des Morgenlaufs: Dauerläufer (Wettbewerber, Tage, Angle, Hook,
 * Format, Kurzanalyse), die eigenen Angles aus dem Markenprofil und die Lücken. Als JSON höchstens rund 1.500
 * Zeichen. `null`, wenn der Kunde keine Wettbewerber beobachtet.
 */
export async function radarKompakt(clientId: string): Promise<RadarKompakt | null> {
  const k = await kontext(clientId);
  const anzahlW = await prisma.wettbewerber.count({ where: { clientId, aktiv: true } });
  if (!anzahlW) return null;
  const jetzt = new Date();
  const rows = await prisma.wettbewerbsAnzeige.findMany({ where: { clientId, aktiv: true }, include: { wettbewerber: { select: { name: true } } }, orderBy: { aktivTage: "desc" }, take: 200 });
  const dauer = rows
    .map((r) => ({ r, tage: liveTage(r, jetzt) }))
    .filter((x) => x.tage >= DAUERLAEUFER_TAGE)
    .sort((x, y) => y.tage - x.tage);
  const profilAngles = profilAnglesAus(k.profil);
  const luecken = berechneLuecken(dauer.map(({ r, tage }) => ({ id: r.id, wettbewerber: r.wettbewerber.name, aktivTage: tage, angle: r.angle })), profilAngles);

  let kurzLen = 140;
  let hookLen = 90;
  let nDauer = 6;
  let nLuecken = 5;
  let nAngles = 8;
  const bauen = (): RadarKompakt => ({
    stand: heuteIn(k.zeitzone),
    dauerlaeuferAb: DAUERLAEUFER_TAGE,
    dauerlaeufer: dauer.slice(0, nDauer).map(({ r, tage }) => {
      const a = analyseAus(r.analyse);
      const kurz = a?.summary ?? null;
      return {
        wettbewerber: r.wettbewerber.name.slice(0, 40),
        tage,
        angle: r.angle,
        hook: r.hook ? r.hook.slice(0, hookLen) : null,
        format: r.format,
        kurz: kurz && kurzLen > 0 ? kurz.slice(0, kurzLen) : null,
      };
    }),
    eigeneAngles: profilAngles.slice(0, nAngles).map((p) => ({ name: p.name.slice(0, 40), status: p.status })),
    luecken: luecken.slice(0, nLuecken).map((l) => ({ angle: l.angle.slice(0, 50), grund: l.grund, wettbewerber: l.wettbewerber[0]?.slice(0, 40) ?? "", tage: l.tage })),
  });
  let out = bauen();
  for (let i = 0; i < 40 && JSON.stringify(out).length > KOMPAKT_MAX_ZEICHEN; i++) {
    if (kurzLen > 60) kurzLen -= 40;
    else if (nDauer > 4) nDauer--;
    else if (hookLen > 50) hookLen -= 20;
    else if (nAngles > 5) nAngles--;
    else if (nLuecken > 3) nLuecken--;
    else if (kurzLen > 0) kurzLen = 0;
    else if (nDauer > 2) nDauer--;
    else if (nAngles > 2) nAngles--;
    else if (nLuecken > 1) nLuecken--;
    else break;
    out = bauen();
  }
  return out;
}

/**
 * Legt aus einer Wettbewerbsanzeige einen Vorschlag an (`typ angle`, Status offen, heutiges Datum), damit er im
 * Morgenbrief erscheint. Gibt es schon einen offenen Vorschlag zu dieser Anzeige, bleibt es bei dem.
 */
export async function alsVorschlag(clientId: string, anzeigeId: string, userId: string): Promise<{ vorschlagId: string; neu: boolean }> {
  const k = await kontext(clientId);
  const r = await prisma.wettbewerbsAnzeige.findFirst({ where: { id: anzeigeId, clientId }, include: { wettbewerber: { select: { name: true } } } });
  if (!r) throw new RadarFehler("Anzeige nicht gefunden", 404);
  const offen = (await vorschlaegeJeAnzeige(clientId)).get(r.id);
  if (offen && offen.status === "offen") return { vorschlagId: offen.id, neu: false };

  const tage = liveTage(r, new Date());
  const w = r.wettbewerber.name;
  const angle = r.angle && normAngle(r.angle) !== "unklar" ? r.angle : null;
  const treffer = angle ? findeProfilAngle(angle, profilAnglesAus(k.profil)) : null;
  const profilSatz = !angle
    ? "Der Angle ist noch nicht eingeordnet."
    : !k.profil
      ? "Ein Markenprofil zum Abgleich fehlt noch."
      : !treffer
        ? "Im Markenprofil gibt es diesen Angle nicht."
        : treffer.status === "ungetestet"
          ? "Im Markenprofil steht er als ungetestet."
          : treffer.status === "laeuft"
            ? "Du fährst ihn selbst schon."
            : "Im Markenprofil steht er als ausgereizt.";
  const laufzeit = r.seit ? `seit ${tage} Tagen` : "(Laufzeit unbekannt)";
  const titel = angle ? `Angle vom Wettbewerb: ${angle}` : `Anzeige von ${w} ansehen`;
  const text = `${w} fährt ${laufzeit} eine Anzeige${angle ? ` mit dem Angle „${angle}“` : ""}. ${profilSatz}${r.hook ? ` Hook: „${r.hook}“.` : ""}`;
  const analyse = analyseAus(r.analyse);
  const begruendung = `Lange Laufzeit ist ein Hinweis, dass sich die Anzeige für ${w} trägt, kein Beweis. Quelle: Meta Ad Library, ${r.libraryUrl}.${analyse?.summary ? ` Analyse: ${analyse.summary.slice(0, 300)}` : ""}`;
  const tag = heuteIn(k.zeitzone);

  const v = await prisma.vorschlag.create({
    data: {
      clientId,
      date: new Date(`${tag}T00:00:00.000Z`),
      typ: "angle",
      titel: titel.slice(0, 200),
      text,
      begruendung,
      beleg: { wettbewerbsAnzeigeId: r.id, libraryUrl: r.libraryUrl, aktivTage: tage, wettbewerber: w, angle } as Prisma.InputJsonValue,
      hypothese: angle ? `Der Angle „${angle}“ bringt auch bei uns Käufe mit Gewinn nach Werbung.` : null,
      prioritaet: 2,
      status: "offen",
    },
    select: { id: true },
  });
  console.info("[Radar] Vorschlag aus Wettbewerbsanzeige", { clientId, anzeigeId, vorschlagId: v.id, userId });
  return { vorschlagId: v.id, neu: true };
}
