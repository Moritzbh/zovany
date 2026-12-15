/**
 * KREIS · Produktion: aus einem Vorschlag ein Creative mit Bild (NanoBanana) oder Video (KnightVision).
 *
 * Entscheidung des Gründers: Bilder bleiben bei NanoBanana, KnightVision macht nur die Bewegung (Video aus Startbild).
 *
 * Regeln, weil jeder Auftrag Geld kostet:
 * - Jeder Auftrag wird als `ProduktionsJob` gespeichert, bevor er abgeschickt wird (`wartet`). Abgeschickt wird nur,
 *   wer den Job atomar von `wartet` auf `laeuft` setzt; danach steht die `externeId` des Anbieters am Job.
 * - Video nur mit `bestaetigteCredits`, die mindestens der aktuellen Schätzung entsprechen. Die Oberfläche zeigt die
 *   Kosten vorher. Vor dem Absenden wird der Preis noch einmal kostenlos über `/credits` geprüft.
 * - Nie automatisch wiederholen. Fehlt nach dem Absenden die Antwort, steht der Job auf `fehler` mit dem Hinweis,
 *   beim Anbieter nachzusehen.
 * - Pro Creative läuft höchstens ein Bild und ein Video gleichzeitig.
 *
 * Ohne Startbild entsteht zuerst das Bild; der Videojob wartet darauf und startet, sobald das Bild da ist (Statusabfrage
 * oder Cron `/api/cron/produktion`).
 */
import { put } from "@vercel/blob";
import { prisma } from "@/lib/prisma";
import type { Prisma, ProduktionsJob } from "@prisma/client";
import { getApiKey, MissingCredentialError } from "@/lib/ai-credentials";
import { getNanoBananaClientForAgency, trackedSubmitImageTask } from "@/lib/nanobanana";
import { checkBalance, ESTIMATED_COSTS, FreePlanError, InsufficientBalanceError } from "@/lib/balance-guard";
import { AI_COST_CONFIG, knightVisionCentsPerCredit } from "@/config/ai-cost-config";
import { trackAiUsage } from "@/lib/ai-usage-tracker";
import {
  holeCredits,
  isKnightVisionConfigured,
  istFehler,
  istFertig,
  KnightVisionApiError,
  KnightVisionUnavailableError,
  schaetzeVideoCredits,
  starteVideo,
  videoStatus,
  type KvCredits,
} from "@/lib/knightvision";
import { uebernehmeVorschlag } from "@/services/growth-loop-service";
import type { BrandProfileData, VorschlagAnsicht } from "@/types/growth-loop";
import {
  PRODUKTIONS_ARTEN,
  VIDEO_FORMATE,
  VIDEO_QUALITAETEN,
  modellLabel,
  type JobStatus,
  type Kostenvoranschlag,
  type ProduktionsAnfrage,
  type ProduktionsErgebnis,
  type ProduktionsJobAnsicht,
  type VideoFormat,
  type VideoOption,
  type VideoQualitaet,
} from "@/types/produktion";

const MAX_OPTIONEN = 4;
/** Ein Job, der als `laeuft` ohne externe ID so lange steht, hat seine Antwort verloren */
const OHNE_ANTWORT_MS = 2 * 60_000;
/** NanoBanana meldet sich per Webhook; kommt nach dieser Zeit nichts, wird der Job als Fehler markiert */
const BILD_TIMEOUT_MS = 60 * 60_000;
/** Ein Videojob, der so lange auf sein Startbild wartet, wird nicht mehr gestartet */
const WARTEN_MAX_MS = 24 * 60 * 60_000;
const VIDEO_MAX_BYTES = 150 * 1024 * 1024;
/** Ein Video, das nach dieser Zeit nicht abgeschlossen ist, wird nicht weiter abgefragt */
const VIDEO_TIMEOUT_MS = 6 * 60 * 60_000;

export class ProduktionsFehler extends Error {
  constructor(
    message: string,
    public status: number,
    public code: string,
    public daten?: unknown,
  ) {
    super(message);
    this.name = "ProduktionsFehler";
  }
}

// ---------- Austauschbare Außenstellen (nur für Tests) ----------

type BildAuftrag = (a: { agencyId: string; clientId: string; prompt: string }) => Promise<{ taskId: string }>;
type BlobKopierer = (quelleUrl: string, pfad: string) => Promise<string>;

const bildAuftragEcht: BildAuftrag = async ({ agencyId, clientId, prompt }) => {
  const nb = await getNanoBananaClientForAgency(agencyId);
  return trackedSubmitImageTask(nb, prompt, { clientId, agencyId, operationType: "image_generate" });
};

const blobKopiererEcht: BlobKopierer = async (quelleUrl, pfad) => {
  if (!process.env.BLOB_READ_WRITE_TOKEN) throw new Error("BLOB_READ_WRITE_TOKEN fehlt, Video nicht kopiert");
  const res = await fetch(quelleUrl, { cache: "no-store" });
  if (!res.ok) throw new Error(`Video nicht abrufbar (HTTP ${res.status})`);
  const laenge = Number(res.headers.get("content-length") ?? 0);
  if (laenge > VIDEO_MAX_BYTES) throw new Error(`Video größer als ${Math.round(VIDEO_MAX_BYTES / 1024 / 1024)} MB`);
  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.byteLength > VIDEO_MAX_BYTES) throw new Error(`Video größer als ${Math.round(VIDEO_MAX_BYTES / 1024 / 1024)} MB`);
  const blob = await put(pfad, buffer, {
    access: "public",
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: res.headers.get("content-type")?.split(";")[0] || "video/mp4",
  });
  return blob.url;
};

let bildAuftrag: BildAuftrag = bildAuftragEcht;
let blobKopierer: BlobKopierer = blobKopiererEcht;

/** TEST ONLY: NanoBanana-Auftrag ersetzen. null stellt den echten wieder her. */
export function __setBildAuftrag(f: BildAuftrag | null): void {
  bildAuftrag = f ?? bildAuftragEcht;
}

/** TEST ONLY: Kopie nach Vercel Blob ersetzen. null stellt die echte wieder her. */
export function __setBlobKopierer(f: BlobKopierer | null): void {
  blobKopierer = f ?? blobKopiererEcht;
}

// ---------- Eingaben und Ergebnisse am Job ----------

interface BildEingabe {
  prompt: string;
  /** Bild des Creatives vor dem Auftrag, um das neue Bild zu erkennen */
  vorherigesBild: string | null;
}

interface VideoEingabe {
  prompt: string;
  modell: string;
  sekunden: number;
  dauer: number;
  qualitaet: VideoQualitaet;
  format: VideoFormat;
  startbild: string | null;
  bestaetigteCredits: number;
  geschaetzteCredits: number;
  wartetAufBildJobId?: string | null;
}

interface JobErgebnis {
  fortschritt?: number | null;
  meldung?: string | null;
  bildUrl?: string | null;
  videoUrl?: string | null;
  quelleUrl?: string | null;
  dauer?: number | null;
  creditsRemaining?: number | null;
  hinweis?: string | null;
}

const alsJson = (x: unknown) => x as Prisma.InputJsonValue;
const eingabeVon = <T>(j: ProduktionsJob) => (j.eingabe ?? {}) as unknown as T;
const ergebnisVon = (j: ProduktionsJob) => (j.ergebnis ?? {}) as unknown as JobErgebnis;

function meldungAus(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Kam die Anfrage vielleicht an, ohne dass eine Antwort zurückkam? Dann nicht neu senden, sondern nachsehen. */
function antwortUnklar(err: unknown): boolean {
  if (err instanceof KnightVisionApiError) return err.status >= 500;
  if (err instanceof KnightVisionUnavailableError || err instanceof MissingCredentialError) return false;
  if (err instanceof InsufficientBalanceError || err instanceof FreePlanError) return false;
  const m = meldungAus(err);
  if (/Nano Banana API Fehler: [45]\d\d/.test(m)) return /Nano Banana API Fehler: 5/.test(m);
  if (/Task-Erstellung fehlgeschlagen/.test(m)) return false;
  return true;
}

function jobAnsicht(j: ProduktionsJob): ProduktionsJobAnsicht {
  const erg = ergebnisVon(j);
  const e = eingabeVon<Partial<VideoEingabe>>(j);
  let stand: string;
  if (j.status === "fertig") stand = j.art === "video" ? "Video fertig" : "Bild fertig";
  else if (j.status === "fehler") stand = "Fehler";
  else if (j.status === "wartet") stand = e.wartetAufBildJobId ? "wartet auf das Startbild" : "wird gleich abgeschickt";
  else if (!j.externeId) stand = "wird abgeschickt";
  else if (j.art === "video") stand = `${modellLabel(j.modell)} rechnet${erg.fortschritt ? ` (${Math.round(erg.fortschritt)} %)` : ""}`;
  else stand = "NanoBanana rechnet";
  if (erg.hinweis && (j.status === "laeuft" || j.status === "wartet")) stand = `${stand}. ${erg.hinweis}`;
  return {
    id: j.id,
    vorschlagId: j.vorschlagId,
    creativeId: j.creativeId,
    anbieter: j.anbieter,
    art: j.art as ProduktionsJobAnsicht["art"],
    modell: j.modell,
    modellLabel: j.anbieter === "nanobanana" ? "NanoBanana" : modellLabel(j.modell),
    status: j.status as JobStatus,
    externeId: j.externeId,
    kostenCredits: j.kostenCredits,
    kostenCents: j.kostenCents,
    fehler: j.fehler,
    fortschritt: j.status === "laeuft" ? (erg.fortschritt ?? null) : null,
    stand,
    sekunden: typeof e.dauer === "number" ? e.dauer : null,
    qualitaet: e.qualitaet ?? null,
    format: e.format ?? null,
    bildUrl: erg.bildUrl ?? (j.art === "video" ? (e.startbild ?? null) : null),
    videoUrl: erg.videoUrl ?? null,
    createdAt: j.createdAt.toISOString(),
    fertigAt: j.fertigAt ? j.fertigAt.toISOString() : null,
  };
}

// ---------- Vorschlag, Creative, Prompts ----------

type VorschlagRow = NonNullable<Awaited<ReturnType<typeof prisma.vorschlag.findFirst>>>;
type Brief = NonNullable<VorschlagAnsicht["brief"]>;

async function ladeVorschlag(clientId: string, vorschlagId: string): Promise<VorschlagRow> {
  const v = await prisma.vorschlag.findFirst({ where: { id: vorschlagId, clientId } });
  if (!v) throw new ProduktionsFehler("Vorschlag nicht gefunden", 404, "nicht_gefunden");
  return v;
}

function briefVon(v: VorschlagRow): Brief | null {
  return ((v.beleg ?? null) as { brief?: Brief | null } | null)?.brief ?? null;
}

function creativeIdVon(v: VorschlagRow): string | null {
  return ((v.uebernommenAls ?? null) as { creativeId?: string } | null)?.creativeId ?? null;
}

async function creativeZumVorschlag(clientId: string, v: VorschlagRow) {
  const id = creativeIdVon(v);
  if (!id) return null;
  return prisma.generatedCreative.findFirst({ where: { id, clientId }, select: { id: true, imageUrl: true, videoUrl: true, mediaType: true } });
}

/**
 * Das Creative zum Vorschlag, bei Bedarf als Entwurf angelegt (über `uebernehmeVorschlag` mit `als: creative`).
 * Gibt es schon eins, wird nichts dupliziert.
 */
async function sichereCreative(clientId: string, v: VorschlagRow, userId: string) {
  const vorhanden = await creativeZumVorschlag(clientId, v);
  if (vorhanden) return vorhanden;
  if (creativeIdVon(v)) throw new ProduktionsFehler("Das Creative zu diesem Vorschlag gibt es nicht mehr.", 409, "creative_fehlt");
  if (v.status !== "offen") throw new ProduktionsFehler("Der Vorschlag ist schon anders entschieden und hat kein Creative. Produzieren geht nur mit einem Creative-Brief.", 409, "kein_creative");
  if (!briefVon(v)) throw new ProduktionsFehler("Dieser Vorschlag hat keinen Creative-Brief. Produzieren geht nur mit Brief.", 400, "kein_brief");
  try {
    await uebernehmeVorschlag(clientId, v.id, userId, { als: "creative" });
  } catch (err) {
    // Zwei Klicks gleichzeitig: der andere hat das Creative schon angelegt
    const neu = await ladeVorschlag(clientId, v.id);
    const c = await creativeZumVorschlag(clientId, neu);
    if (c) return c;
    throw new ProduktionsFehler(meldungAus(err), 400, "uebernahme");
  }
  const c = await creativeZumVorschlag(clientId, await ladeVorschlag(clientId, v.id));
  if (!c) throw new ProduktionsFehler("Creative-Entwurf konnte nicht angelegt werden.", 500, "creative_fehlt");
  return c;
}

async function markenprofil(clientId: string): Promise<BrandProfileData | null> {
  const row = await prisma.brandProfile.findUnique({ where: { clientId }, select: { data: true } });
  return row ? (row.data as unknown as BrandProfileData) : null;
}

/** Bildprompt aus Vorschlag (Titel, Text, Aufbau, Hook) und Markenprofil (Bildsprache). */
export function bildPrompt(v: Pick<VorschlagRow, "titel" | "text" | "aufbau">, brief: Brief | null, profil: BrandProfileData | null, format: VideoFormat | null = null): string {
  const seitenverhaeltnis = format ?? (brief?.format === "video" ? "9:16" : "4:5");
  const zeilen = [
    `Photorealistic advertising image for a Meta ad, aspect ratio ${seitenverhaeltnis}. It will also be the first frame of a short video, so the product must be fully visible and the scene must allow natural motion.`,
    profil ? `Brand: ${profil.marke.name} (${profil.marke.nische}).` : null,
    brief?.produkt ? `Product: ${brief.produkt}.` : null,
    brief?.bildidee ? `Scene (German brief): ${brief.bildidee}` : `Scene (German brief): ${v.titel}. ${v.text}`,
    brief?.hook ? `The image must carry this hook at first glance: ${brief.hook}` : null,
    brief?.angle ? `Angle: ${brief.angle}` : null,
    `Context: ${v.titel}. ${v.text}${v.aufbau ? ` Setup: ${v.aufbau}` : ""}`,
    profil?.bildsprache ? `Visual language of the brand: ${profil.bildsprache}` : null,
    profil?.avatar?.beschreibung ? `Audience: ${profil.avatar.beschreibung}` : null,
    "No text overlays, no watermarks, no logos other than the one on the product itself.",
  ];
  return zeilen.filter(Boolean).join("\n").slice(0, 3500);
}

/** Bewegungsprompt für KnightVision. Das Startbild legt Motiv und Produkt fest, der Prompt nur die Bewegung. */
export function videoPrompt(v: Pick<VorschlagRow, "titel" | "text">, brief: Brief | null, e: { dauer: number; format: VideoFormat }): string {
  const zeilen = [
    `Animate this start frame into a ${e.dauer} second ad clip, aspect ratio ${e.format}. Keep the product exactly as shown: same shape, colors and label.`,
    "Motion: slow, realistic camera push in with natural movement in the scene. No cuts, no added text, no new logos.",
    brief?.hook ? `The first second must make this hook visible: ${brief.hook}` : null,
    brief?.bildidee ? `Scene (German brief): ${brief.bildidee}` : `Scene (German brief): ${v.titel}. ${v.text}`,
  ];
  return zeilen.filter(Boolean).join("\n").slice(0, 2000);
}

// ---------- Kosten ----------

function videoOptionen(credits: KvCredits, a: { sekunden: number; qualitaet: VideoQualitaet }): VideoOption[] {
  const alle = schaetzeVideoCredits(credits, { sekunden: a.sekunden, qualitaet: a.qualitaet, mitStartbild: true });
  const namen = new Set(alle.map((o) => o.modell));
  return alle
    // Kling Text-zu-Video schaltet mit Startbild ohnehin auf Bild-zu-Video um, gleicher Preis: nur einmal zeigen
    .filter((o) => !(o.modell === "kling-v3-text-to-video" && namen.has("kling-v3-image-to-video")))
    .slice(0, MAX_OPTIONEN)
    .map((o) => ({ modell: o.modell, label: modellLabel(o.modell), dauer: o.dauer, credits: o.credits, hinweis: o.hinweis }));
}

async function nanoBananaVerfuegbar(agencyId: string): Promise<boolean> {
  try {
    await getApiKey(agencyId, "NANOBANANA");
    return true;
  } catch (err) {
    if (err instanceof MissingCredentialError) return false;
    throw err;
  }
}

function pruefeVideoParameter(a: { sekunden?: number; qualitaet?: string; format?: string }): { sekunden: number; qualitaet: VideoQualitaet; format: VideoFormat } {
  const sekunden = Math.round(Number(a.sekunden ?? 8));
  if (!Number.isFinite(sekunden) || sekunden < 3 || sekunden > 15) throw new ProduktionsFehler("Länge zwischen 3 und 15 Sekunden", 400, "parameter");
  const qualitaet = (a.qualitaet ?? "1080p") as VideoQualitaet;
  if (!(VIDEO_QUALITAETEN as readonly string[]).includes(qualitaet)) throw new ProduktionsFehler("Qualität 720p, 1080p oder 4K", 400, "parameter");
  const format = (a.format ?? "9:16") as VideoFormat;
  if (!(VIDEO_FORMATE as readonly string[]).includes(format)) throw new ProduktionsFehler("Format 9:16, 16:9 oder 1:1", 400, "parameter");
  return { sekunden, qualitaet, format };
}

const KV_HINWEIS = "KnightVision-Schlüssel unter Einstellungen, API-Schlüssel, eintragen.";

/**
 * Kostenvoranschlag, kostet nichts: günstigste passende Videomodelle mit Startbild, Guthaben bei KnightVision und ob
 * das Creative schon ein Startbild hat. Für Bilder die Schätzung vom Zovany-Guthaben.
 */
export async function kostenvoranschlag(clientId: string, vorschlagId: string, a: { art?: string; sekunden?: number; qualitaet?: string; format?: string }): Promise<Kostenvoranschlag> {
  const art = a.art === "video" ? "video" : "bild";
  const client = await prisma.client.findUniqueOrThrow({ where: { id: clientId }, select: { agencyId: true } });
  const v = await ladeVorschlag(clientId, vorschlagId);
  const creative = await creativeZumVorschlag(clientId, v);
  const startbildUrl = creative?.imageUrl && creative.imageUrl.startsWith("https://") ? creative.imageUrl : null;
  const bildDa = await nanoBananaVerfuegbar(client.agencyId);

  const ergebnis: Kostenvoranschlag = {
    art,
    vorschlagId,
    creativeId: creative?.id ?? null,
    startbildDa: !!startbildUrl,
    startbildUrl,
    bild: {
      verfuegbar: bildDa,
      kostenCents: AI_COST_CONFIG.nanobanana.costPerImage,
      hinweis: bildDa ? undefined : "NanoBanana-Schlüssel unter Einstellungen, API-Schlüssel, eintragen.",
    },
    video: { verfuegbar: false, anfrage: null, optionen: [], guthaben: null },
  };
  if (art !== "video") return ergebnis;

  const anfrage = pruefeVideoParameter(a);
  ergebnis.video.anfrage = anfrage;
  if (!(await isKnightVisionConfigured(client.agencyId))) {
    ergebnis.video.hinweis = KV_HINWEIS;
    return ergebnis;
  }
  ergebnis.video.verfuegbar = true;
  try {
    const credits = await holeCredits(client.agencyId);
    ergebnis.video.guthaben = credits.credits_remaining;
    ergebnis.video.optionen = videoOptionen(credits, anfrage);
    if (!ergebnis.video.optionen.length) ergebnis.video.hinweis = "Für diese Länge und Qualität gibt es kein Modell mit Startbild.";
  } catch (err) {
    ergebnis.video.hinweis = `Preise nicht abrufbar: ${meldungAus(err)}`;
  }
  return ergebnis;
}

// ---------- Aufträge ----------

async function aktiveJobs(creativeId: string, art: "bild" | "video") {
  return prisma.produktionsJob.findMany({ where: { creativeId, art, status: { in: ["wartet", "laeuft"] } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
}

/**
 * Legt einen Job an (`wartet`) und prüft danach, ob für dasselbe Creative schon ein älterer aktiver Job derselben Art
 * existiert. Wenn ja, wird der neue nicht abgeschickt. So startet auch bei zwei gleichzeitigen Klicks nur einer.
 */
async function legeJobAn(daten: Prisma.ProduktionsJobUncheckedCreateInput & { creativeId: string; art: "bild" | "video" }): Promise<ProduktionsJob> {
  const job = await prisma.produktionsJob.create({ data: { ...daten, status: "wartet" } });
  const aktiv = await aktiveJobs(daten.creativeId, daten.art);
  const erster = aktiv[0];
  if (erster && erster.id !== job.id) {
    await prisma.produktionsJob.update({ where: { id: job.id }, data: { status: "fehler", fehler: "Für dieses Creative läuft schon ein Auftrag dieser Art. Nicht abgeschickt, keine Kosten." } });
    throw new ProduktionsFehler(`Für dieses Creative läuft schon ein ${daten.art === "video" ? "Video" : "Bild"}.`, 409, "laeuft_schon", { jobId: erster.id });
  }
  return job;
}

async function setzeFehler(jobId: string, fehler: string, ergebnis?: JobErgebnis): Promise<void> {
  await prisma.produktionsJob.update({ where: { id: jobId }, data: { status: "fehler", fehler, fertigAt: new Date(), ...(ergebnis ? { ergebnis: alsJson(ergebnis) } : {}) } });
}

async function folgeJobs(bildJobId: string) {
  return prisma.produktionsJob.findMany({ where: { art: "video", status: "wartet", eingabe: { path: ["wartetAufBildJobId"], equals: bildJobId } } });
}

/** Schickt einen Bildjob ab (nur aus `wartet`, atomar). */
async function starteBildJob(jobId: string, agencyId: string): Promise<void> {
  const claim = await prisma.produktionsJob.updateMany({ where: { id: jobId, status: "wartet" }, data: { status: "laeuft" } });
  if (claim.count !== 1) return;
  const job = await prisma.produktionsJob.findUniqueOrThrow({ where: { id: jobId } });
  const e = eingabeVon<BildEingabe>(job);
  try {
    const { taskId } = await bildAuftrag({ agencyId, clientId: job.clientId, prompt: e.prompt });
    await prisma.$transaction([
      prisma.produktionsJob.update({ where: { id: jobId }, data: { externeId: taskId } }),
      prisma.generatedCreative.update({ where: { id: job.creativeId as string }, data: { nanoBananaTaskId: taskId, status: "GENERATING", imagePrompt: e.prompt, imageSource: "nanobanana" } }),
    ]);
  } catch (err) {
    const unklar = antwortUnklar(err);
    await setzeFehler(
      jobId,
      unklar
        ? `${meldungAus(err)}. Die Antwort von NanoBanana fehlt, der Auftrag kann trotzdem angekommen sein. Erst bei NanoBanana nachsehen, dann neu starten.`
        : meldungAus(err),
    );
    for (const f of await folgeJobs(jobId)) await setzeFehler(f.id, "Startbild fehlgeschlagen, Video nicht gestartet. Keine KnightVision-Credits verbraucht.");
  }
}

/**
 * Schickt einen Videojob ab (nur aus `wartet`, atomar). Prüft vorher kostenlos den Preis: ist er über den bestätigten
 * Credits oder reicht das Guthaben nicht, wird nicht gestartet.
 */
async function starteVideoJob(jobId: string, agencyId: string): Promise<void> {
  const job = await prisma.produktionsJob.findUniqueOrThrow({ where: { id: jobId } });
  if (job.status !== "wartet") return;
  const e = eingabeVon<VideoEingabe>(job);
  if (!e.startbild || !e.startbild.startsWith("https://")) {
    await setzeFehler(jobId, "Kein öffentliches Startbild (https). Video nicht gestartet, keine Credits verbraucht.");
    return;
  }
  let credits: KvCredits;
  try {
    credits = await holeCredits(agencyId);
  } catch (err) {
    // Preisabfrage ist kostenlos; der Job bleibt stehen und wird beim nächsten Abruf erneut geprüft
    await prisma.produktionsJob.update({ where: { id: jobId }, data: { ergebnis: alsJson({ ...ergebnisVon(job), hinweis: `Preis nicht prüfbar: ${meldungAus(err)}` }) } });
    return;
  }
  const option = videoOptionen(credits, { sekunden: e.sekunden, qualitaet: e.qualitaet }).find((o) => o.modell === e.modell)
    ?? schaetzeVideoCredits(credits, { sekunden: e.sekunden, qualitaet: e.qualitaet, mitStartbild: true }).find((o) => o.modell === e.modell);
  if (!option) {
    await setzeFehler(jobId, `Modell ${modellLabel(e.modell)} ist für ${e.sekunden} s in ${e.qualitaet} nicht mehr verfügbar. Nicht gestartet.`);
    return;
  }
  if (option.credits > e.bestaetigteCredits) {
    await setzeFehler(jobId, `Preis gestiegen: jetzt ${option.credits} Credits, bestätigt waren ${e.bestaetigteCredits}. Nicht gestartet, bitte neu bestätigen.`);
    return;
  }
  if (credits.credits_remaining < option.credits) {
    await setzeFehler(jobId, `Nicht genug KnightVision-Credits: ${option.credits} nötig, ${credits.credits_remaining} da. Nicht gestartet.`);
    return;
  }

  const claim = await prisma.produktionsJob.updateMany({ where: { id: jobId, status: "wartet" }, data: { status: "laeuft", kostenCredits: option.credits } });
  if (claim.count !== 1) return;
  try {
    const r = await starteVideo(agencyId, {
      prompt: e.prompt,
      model: e.modell,
      duration: option.dauer,
      aspect_ratio: e.format,
      quality: e.qualitaet,
      image_url: e.startbild,
      partner_job_id: jobId,
    });
    await prisma.produktionsJob.update({
      where: { id: jobId },
      data: {
        externeId: r.job_id,
        kostenCredits: typeof r.credits_used === "number" ? r.credits_used : option.credits,
        ergebnis: alsJson({ fortschritt: 0, meldung: r.status, creditsRemaining: r.credits_remaining ?? null }),
      },
    });
  } catch (err) {
    const unklar = antwortUnklar(err);
    if (!unklar) await prisma.produktionsJob.update({ where: { id: jobId }, data: { kostenCredits: null } });
    await setzeFehler(
      jobId,
      unklar
        ? `${meldungAus(err)}. Die Antwort von KnightVision fehlt, der Auftrag kann trotzdem angekommen sein und Credits gekostet haben. In KnightVision unter Videos nachsehen (Referenz ${jobId}), erst dann neu starten.`
        : `${meldungAus(err)}. Nicht gestartet.`,
    );
  }
}

/**
 * Startet eine Produktion. Legt bei Bedarf zuerst den Creative-Entwurf an. `bild`: NanoBanana. `video`: braucht ein
 * Startbild; fehlt es, entsteht zuerst das Bild und das Video startet, sobald es da ist.
 */
export async function produziere(clientId: string, vorschlagId: string, userId: string, anfrage: ProduktionsAnfrage): Promise<ProduktionsErgebnis> {
  if (!(PRODUKTIONS_ARTEN as readonly string[]).includes(anfrage.art)) throw new ProduktionsFehler("art muss bild oder video sein", 400, "parameter");
  const client = await prisma.client.findUniqueOrThrow({ where: { id: clientId }, select: { agencyId: true } });
  const agencyId = client.agencyId;
  const v = await ladeVorschlag(clientId, vorschlagId);
  const brief = briefVon(v);
  const profil = await markenprofil(clientId);

  // Alles, was scheitern kann, ohne dass etwas passiert ist, zuerst
  let video: { parameter: ReturnType<typeof pruefeVideoParameter>; option: VideoOption } | null = null;
  if (anfrage.art === "video") {
    const parameter = pruefeVideoParameter(anfrage);
    if (!(await isKnightVisionConfigured(agencyId))) throw new ProduktionsFehler(KV_HINWEIS, 400, "kein_schluessel");
    let credits: KvCredits;
    try {
      credits = await holeCredits(agencyId);
    } catch (err) {
      throw new ProduktionsFehler(`KnightVision-Preise nicht abrufbar: ${meldungAus(err)}`, 502, "preise");
    }
    const optionen = videoOptionen(credits, parameter);
    const option = anfrage.modell ? optionen.find((o) => o.modell === anfrage.modell) : optionen[0];
    const voranschlag = { optionen, guthaben: credits.credits_remaining, anfrage: parameter };
    if (!option) throw new ProduktionsFehler(anfrage.modell ? `Modell ${modellLabel(anfrage.modell)} passt nicht zu ${parameter.sekunden} s in ${parameter.qualitaet}.` : "Für diese Länge und Qualität gibt es kein Modell mit Startbild.", 400, "kein_modell", voranschlag);
    if (anfrage.bestaetigteCredits === undefined || anfrage.bestaetigteCredits === null) {
      throw new ProduktionsFehler(`Bitte die Kosten bestätigen: ${option.label}, ${option.dauer} s, ${option.credits} Credits.`, 409, "bestaetigung_fehlt", voranschlag);
    }
    if (!Number.isFinite(Number(anfrage.bestaetigteCredits)) || Number(anfrage.bestaetigteCredits) < option.credits) {
      throw new ProduktionsFehler(`Der Preis hat sich geändert: jetzt ${option.credits} Credits, bestätigt waren ${anfrage.bestaetigteCredits}. Bitte neu bestätigen.`, 409, "preis_geaendert", voranschlag);
    }
    if (credits.credits_remaining < option.credits) {
      throw new ProduktionsFehler(`Nicht genug KnightVision-Credits: ${option.credits} nötig, ${credits.credits_remaining} da. Im Partner-Dashboard aufladen.`, 402, "guthaben", voranschlag);
    }
    video = { parameter, option };
  }

  // Bild nötig (Bildauftrag oder Video ohne Startbild)? Dann Schlüssel und Guthaben prüfen, bevor ein Entwurf entsteht
  const vorab = await creativeZumVorschlag(clientId, v);
  const laufendesBild = vorab && anfrage.art === "video" ? (await aktiveJobs(vorab.id, "bild"))[0] : undefined;
  const vorabStartbild = vorab?.imageUrl && vorab.imageUrl.startsWith("https://") ? vorab.imageUrl : null;
  if ((anfrage.art === "bild" || !vorabStartbild) && !laufendesBild) {
    if (!(await nanoBananaVerfuegbar(agencyId))) throw new ProduktionsFehler("NanoBanana-Schlüssel unter Einstellungen, API-Schlüssel, eintragen.", 400, "kein_schluessel");
    try {
      await checkBalance(agencyId, ESTIMATED_COSTS.nanobanana);
    } catch (err) {
      if (err instanceof InsufficientBalanceError) throw new ProduktionsFehler("Zovany-Guthaben reicht nicht für ein Bild. Unter Abrechnung aufladen.", 402, "guthaben");
      if (err instanceof FreePlanError) throw new ProduktionsFehler("Im Free-Plan gibt es keine Bildgenerierung.", 402, "plan");
      throw err;
    }
  }

  const creative = await sichereCreative(clientId, v, userId);
  const startbild = creative.imageUrl && creative.imageUrl.startsWith("https://") ? creative.imageUrl : null;
  const brauchtBild = anfrage.art === "bild" || !startbild;

  let bildJob: ProduktionsJob | null = null;
  if (brauchtBild) {
    // Läuft für dieses Creative schon ein Bild, wartet ein Video darauf, statt ein zweites Bild zu bestellen
    const laufend = anfrage.art === "video" ? (await aktiveJobs(creative.id, "bild"))[0] : undefined;
    if (laufend) {
      bildJob = laufend;
    } else {
      const eingabe: BildEingabe = { prompt: bildPrompt(v, brief, profil, video?.parameter.format ?? null), vorherigesBild: creative.imageUrl ?? null };
      bildJob = await legeJobAn({ clientId, vorschlagId, creativeId: creative.id, anbieter: "nanobanana", art: "bild", modell: "nanobanana", eingabe: alsJson(eingabe), gestartetVon: userId || null });
    }
  }

  let videoJob: ProduktionsJob | null = null;
  if (video) {
    const eingabe: VideoEingabe = {
      prompt: videoPrompt(v, brief, { dauer: video.option.dauer, format: video.parameter.format }),
      modell: video.option.modell,
      sekunden: video.parameter.sekunden,
      dauer: video.option.dauer,
      qualitaet: video.parameter.qualitaet,
      format: video.parameter.format,
      startbild,
      bestaetigteCredits: Number(anfrage.bestaetigteCredits),
      geschaetzteCredits: video.option.credits,
      wartetAufBildJobId: startbild ? null : (bildJob?.id ?? null),
    };
    try {
      videoJob = await legeJobAn({ clientId, vorschlagId, creativeId: creative.id, anbieter: "knightvision", art: "video", modell: video.option.modell, eingabe: alsJson(eingabe), gestartetVon: userId || null });
    } catch (err) {
      // Ein eben erst angelegtes Bild für dieses Video wird nicht mehr gebraucht
      if (bildJob && bildJob.status === "wartet") await setzeFehler(bildJob.id, "Nicht abgeschickt, das Video dazu lief schon. Keine Kosten.");
      throw err;
    }
  }

  if (bildJob && bildJob.status === "wartet") await starteBildJob(bildJob.id, agencyId);
  if (videoJob && startbild) await starteVideoJob(videoJob.id, agencyId);

  const ids = [bildJob?.id, videoJob?.id].filter((x): x is string => !!x);
  const jobs = (await prisma.produktionsJob.findMany({ where: { id: { in: ids } }, orderBy: { createdAt: "asc" } })).map(jobAnsicht);
  const fehler = jobs.find((j) => j.status === "fehler" && (j.id === videoJob?.id || (!videoJob && j.id === bildJob?.id)));
  const message = fehler
    ? `Nicht gestartet: ${fehler.fehler}`
    : anfrage.art === "bild"
      ? "Bild bei NanoBanana bestellt."
      : startbild
        ? `Video gestartet: ${video?.option.label}, ${video?.option.dauer} s, ${video?.option.credits} Credits.`
        : `Erst das Startbild, dann das Video (${video?.option.label}, ${video?.option.credits} Credits). Das Video startet, sobald das Bild da ist.`;
  return { creativeId: creative.id, jobs, message };
}

// ---------- Status und Abschluss ----------

async function schliesseVideoAb(job: ProduktionsJob, agencyId: string, s: { video_url?: string; duration?: number }): Promise<void> {
  const e = eingabeVon<VideoEingabe>(job);
  if (!s.video_url) {
    await setzeFehler(job.id, "KnightVision meldet fertig, aber ohne Video-Link. In KnightVision nachsehen.");
    return;
  }
  let url: string;
  try {
    url = await blobKopierer(s.video_url, `produktion/${job.clientId}/${job.creativeId ?? "ohne-creative"}/${job.id}.mp4`);
  } catch (err) {
    if (Date.now() - job.createdAt.getTime() > VIDEO_TIMEOUT_MS) {
      await setzeFehler(job.id, `Video fertig, aber die Kopie nach Blob scheitert seit Stunden: ${meldungAus(err)}. Das Video liegt bei KnightVision: ${s.video_url}`, { ...ergebnisVon(job), quelleUrl: s.video_url });
      return;
    }
    // Kopieren kostet nichts, der nächste Abruf versucht es erneut
    await prisma.produktionsJob.update({ where: { id: job.id }, data: { ergebnis: alsJson({ ...ergebnisVon(job), fortschritt: 100, quelleUrl: s.video_url, hinweis: `Video fertig, Kopie hängt: ${meldungAus(err)}` }) } });
    return;
  }
  const centsJeCredit = knightVisionCentsPerCredit();
  const kostenCents = centsJeCredit && job.kostenCredits ? Math.ceil(job.kostenCredits * centsJeCredit) : null;
  const dauer = typeof s.duration === "number" && s.duration > 0 ? s.duration : e.dauer;
  const abgeschlossen = await prisma.$transaction(async (tx) => {
    const c = await tx.produktionsJob.updateMany({
      where: { id: job.id, status: "laeuft" },
      data: { status: "fertig", fertigAt: new Date(), kostenCents, fehler: null, ergebnis: alsJson({ ...ergebnisVon(job), fortschritt: 100, hinweis: null, videoUrl: url, quelleUrl: s.video_url, dauer, bildUrl: e.startbild }) },
    });
    if (c.count !== 1) return false;
    if (job.creativeId) {
      await tx.generatedCreative.update({
        where: { id: job.creativeId },
        data: { mediaType: "video", format: "Video Ad", videoUrl: url, thumbnailUrl: e.startbild, videoDuration: Math.round(dauer), videoSource: "knightvision" },
      });
    }
    return true;
  });
  if (abgeschlossen && kostenCents !== null) {
    await trackAiUsage({ clientId: job.clientId, agencyId, provider: "knightvision", operationType: "video_generate", creditUsage: job.kostenCredits, success: true });
  }
}

/** Ein Schritt für einen Job: Status beim Anbieter abfragen, abschließen, wartende Videos starten. */
async function schritt(job: ProduktionsJob, agencyId: string): Promise<void> {
  if (job.status === "fertig" || job.status === "fehler") return;
  const alter = Date.now() - job.createdAt.getTime();
  const seitUpdate = Date.now() - job.updatedAt.getTime();

  if (job.status === "laeuft" && !job.externeId) {
    if (seitUpdate > OHNE_ANTWORT_MS) {
      await setzeFehler(
        job.id,
        job.anbieter === "knightvision"
          ? `Abgeschickt, aber keine Antwort gespeichert. In KnightVision unter Videos nachsehen (Referenz ${job.id}), erst dann neu starten.`
          : "Abgeschickt, aber keine Antwort gespeichert. Bei NanoBanana nachsehen, erst dann neu starten.",
      );
    }
    return;
  }

  if (job.art === "bild") {
    if (job.status === "wartet") {
      await starteBildJob(job.id, agencyId);
      return;
    }
    const e = eingabeVon<BildEingabe>(job);
    const c = job.creativeId ? await prisma.generatedCreative.findUnique({ where: { id: job.creativeId }, select: { imageUrl: true, nanoBananaTaskId: true, status: true } }) : null;
    if (!c) {
      await setzeFehler(job.id, "Das Creative gibt es nicht mehr.");
    } else if (c.nanoBananaTaskId !== job.externeId) {
      await setzeFehler(job.id, "Das Creative hat inzwischen einen anderen Bildauftrag, dieser Job wird nicht weiter verfolgt.");
    } else if (c.imageUrl && c.imageUrl !== e.vorherigesBild) {
      const c2 = await prisma.produktionsJob.updateMany({ where: { id: job.id, status: "laeuft" }, data: { status: "fertig", fertigAt: new Date(), fehler: null, ergebnis: alsJson({ bildUrl: c.imageUrl }) } });
      if (c2.count !== 1) return;
    } else if (c.status === "GENERATED") {
      await setzeFehler(job.id, "NanoBanana hat kein Bild geliefert (Fehler beim Anbieter, laut NanoBanana ohne Kosten).");
    } else if (alter > BILD_TIMEOUT_MS) {
      await setzeFehler(job.id, "Nach einer Stunde kein Bild von NanoBanana. Rückruf verloren oder Auftrag hängt; bei NanoBanana nachsehen.");
    } else {
      return;
    }
    // Bild fertig oder gescheitert: wartende Videos weiterführen
    const jetzt = await prisma.produktionsJob.findUniqueOrThrow({ where: { id: job.id } });
    for (const f of await folgeJobs(job.id)) {
      if (jetzt.status === "fertig") {
        const bildUrl = ergebnisVon(jetzt).bildUrl ?? null;
        await prisma.produktionsJob.update({ where: { id: f.id }, data: { eingabe: alsJson({ ...eingabeVon<VideoEingabe>(f), startbild: bildUrl }) } });
        await starteVideoJob(f.id, agencyId);
      } else {
        await setzeFehler(f.id, "Startbild fehlgeschlagen, Video nicht gestartet. Keine KnightVision-Credits verbraucht.");
      }
    }
    return;
  }

  if (job.art === "video") {
    if (job.status === "wartet") {
      const e = eingabeVon<VideoEingabe>(job);
      if (alter > WARTEN_MAX_MS) {
        await setzeFehler(job.id, "Wartet seit über einem Tag, nicht mehr gestartet. Keine Credits verbraucht.");
        return;
      }
      if (e.wartetAufBildJobId && !e.startbild) {
        const bild = await prisma.produktionsJob.findUnique({ where: { id: e.wartetAufBildJobId } });
        if (!bild) {
          await setzeFehler(job.id, "Der Bildjob fehlt, Video nicht gestartet. Keine Credits verbraucht.");
        } else if (bild.status === "fehler") {
          await setzeFehler(job.id, "Startbild fehlgeschlagen, Video nicht gestartet. Keine KnightVision-Credits verbraucht.");
        } else if (bild.status === "fertig") {
          await prisma.produktionsJob.update({ where: { id: job.id }, data: { eingabe: alsJson({ ...e, startbild: ergebnisVon(bild).bildUrl ?? null }) } });
          await starteVideoJob(job.id, agencyId);
        } else {
          // Der Bildjob führt seine wartenden Videos selbst weiter, sobald er fertig ist
          await schritt(bild, agencyId);
        }
        return;
      }
      await starteVideoJob(job.id, agencyId);
      return;
    }
    const zuAlt = alter > VIDEO_TIMEOUT_MS;
    let s;
    try {
      s = await videoStatus(agencyId, job.externeId as string);
    } catch (err) {
      if (zuAlt) {
        await setzeFehler(job.id, `Seit über sechs Stunden kein Abschluss, Status nicht abrufbar (${meldungAus(err)}). In KnightVision unter Videos nachsehen (Referenz ${job.id}).`);
        return;
      }
      await prisma.produktionsJob.update({ where: { id: job.id }, data: { ergebnis: alsJson({ ...ergebnisVon(job), hinweis: `Status nicht abrufbar: ${meldungAus(err)}` }) } });
      return;
    }
    if (istFertig(s.status)) {
      await schliesseVideoAb(job, agencyId, s);
    } else if (istFehler(s.status)) {
      await setzeFehler(job.id, `${s.error || s.message || "KnightVision meldet einen Fehler"}. Die Credits hat KnightVision erstattet.`, { ...ergebnisVon(job), fortschritt: null, hinweis: null });
    } else if (zuAlt) {
      await setzeFehler(job.id, `Seit über sechs Stunden nicht fertig (Stand ${s.status}). In KnightVision unter Videos nachsehen (Referenz ${job.id}).`);
    } else {
      await prisma.produktionsJob.update({ where: { id: job.id }, data: { ergebnis: alsJson({ ...ergebnisVon(job), fortschritt: typeof s.progress === "number" ? s.progress : (ergebnisVon(job).fortschritt ?? null), meldung: s.message ?? s.status, hinweis: null }) } });
    }
  }
}

/** Status eines Jobs, bei laufenden Jobs mit Abfrage beim Anbieter. */
export async function aktualisiereJob(clientId: string, jobId: string): Promise<ProduktionsJobAnsicht> {
  const job = await prisma.produktionsJob.findFirst({ where: { id: jobId, clientId } });
  if (!job) throw new ProduktionsFehler("Auftrag nicht gefunden", 404, "nicht_gefunden");
  if (job.art === "bild" || job.art === "video") {
    const client = await prisma.client.findUniqueOrThrow({ where: { id: clientId }, select: { agencyId: true } });
    await schritt(job, client.agencyId);
  }
  return jobAnsicht(await prisma.produktionsJob.findUniqueOrThrow({ where: { id: jobId } }));
}

export async function ladeJobs(clientId: string, opt?: { vorschlagIds?: string[]; limit?: number }): Promise<ProduktionsJobAnsicht[]> {
  const rows = await prisma.produktionsJob.findMany({
    where: { clientId, art: { in: ["bild", "video"] }, ...(opt?.vorschlagIds ? { vorschlagId: { in: opt.vorschlagIds } } : {}) },
    orderBy: { createdAt: "desc" },
    take: Math.min(opt?.limit ?? 60, 200),
  });
  return rows.map(jobAnsicht);
}

export interface CronErgebnis {
  geprueft: number;
  fertig: number;
  fehler: number;
  offen: number;
  dauerMs: number;
}

/** Cron: offene Bild- und Videojobs weiterführen (Status abfragen, abschließen, wartende Videos starten). */
export async function schliesseHaengendeJobs(opt?: { budgetMs?: number; limit?: number }): Promise<CronErgebnis> {
  const start = Date.now();
  const budget = opt?.budgetMs ?? 240_000;
  const jobs = await prisma.produktionsJob.findMany({
    where: { status: { in: ["wartet", "laeuft"] }, art: { in: ["bild", "video"] }, anbieter: { in: ["nanobanana", "knightvision"] } },
    orderBy: { createdAt: "asc" },
    take: opt?.limit ?? 60,
    include: { client: { select: { agencyId: true } } },
  });
  let geprueft = 0;
  for (const j of jobs) {
    if (Date.now() - start > budget) break;
    const aktuell = await prisma.produktionsJob.findUnique({ where: { id: j.id } });
    if (!aktuell) continue;
    try {
      await schritt(aktuell, j.client.agencyId);
    } catch (err) {
      console.error("[Produktion] Schritt fehlgeschlagen", j.id, meldungAus(err));
    }
    geprueft++;
  }
  const ids = jobs.map((j) => j.id);
  const danach = await prisma.produktionsJob.groupBy({ by: ["status"], where: { id: { in: ids } }, _count: { _all: true } });
  const zahl = (s: string) => danach.find((d) => d.status === s)?._count._all ?? 0;
  return { geprueft, fertig: zahl("fertig"), fehler: zahl("fehler"), offen: zahl("wartet") + zahl("laeuft"), dauerMs: Date.now() - start };
}
