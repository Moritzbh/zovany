/**
 * SLACK · Routinen einer Brand in einen Slack-Kanal (Motion/Runneth: Routines in Slack).
 *
 * Verbunden wird über einen Incoming Webhook (Slack-App „Incoming Webhooks“, ein Kanal je Adresse), ohne OAuth und ohne
 * Leserechte in Slack. Die Adresse liegt verschlüsselt. Zwei Routinen, einmal am Morgen (Cron /api/cron/slack-routinen):
 *   Morgenbrief   der neueste fertige Morgenbrief, einmal je Brief (gesendeterBriefId)
 *   Winner-Alarm  Creatives, die neu die Winner-Schwelle erreicht haben, jedes nur einmal (gemeldeteWinner)
 *   Ermüdung      aktive Creatives, deren CTR fällt und CPC steigt (Seite „Creatives“), einmal je Ermüdungsphase
 * Nachrichten sind kurz, mit Link in die App. Zahlen kommen aus denselben Services wie die Seiten.
 */

import { prisma } from "@/lib/prisma";
import { decryptToken, encryptToken } from "@/lib/token-encryption";
import { creativeAnalyse } from "@/services/creative-analyse-service";
import { geldFormat } from "@/components/features/werkzeuge/format";
import type { Learning, Warnung } from "@/types/growth-loop";

export class SlackFehler extends Error {
  constructor(message: string, public readonly status = 400) {
    super(message);
    this.name = "SlackFehler";
  }
}

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "http://127.0.0.1:3194";
/** Nur klassische Slack-Webhooks (services): sonst würde Zovany Inhalte an eine beliebige Adresse schicken, und
 * Workflow-Webhooks nehmen keine Blocks an */
const WEBHOOK = /^https:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9/_-]{10,200}$/;

/** Link in die App, der zuerst die Brand setzt (sonst öffnet die App die gerade gewählte Brand) */
const appLink = (clientId: string, pfad: string) => `${APP_URL}/api/aktive-brand?brand=${encodeURIComponent(clientId)}&weiter=${encodeURIComponent(pfad)}`;

export function istSlackWebhook(u: string): boolean {
  return WEBHOOK.test(u.trim());
}

type Block = Record<string, unknown>;

/** Eine Nachricht senden. Wirft SlackFehler mit Slacks Antwort (z. B. „no_service“ bei gelöschtem Webhook). */
async function senden(webhook: string, text: string, blocks: Block[]): Promise<void> {
  if (!istSlackWebhook(webhook)) throw new SlackFehler("Keine gültige Slack-Webhook-Adresse.");
  let res: Response;
  try {
    res = await fetch(webhook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, blocks }),
      signal: AbortSignal.timeout(10_000),
      redirect: "error",
    });
  } catch {
    throw new SlackFehler("Slack nicht erreichbar.", 502);
  }
  if (!res.ok) {
    const antwort = (await res.text().catch(() => "")).slice(0, 80);
    throw new SlackFehler(`Slack lehnt ab (${res.status}${antwort ? `: ${antwort}` : ""}).`, 502);
  }
}

/** Slacks mrkdwn: <, > und & müssen maskiert werden, sonst werden Texte aus Anzeigen zu Links oder Erwähnungen. */
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const abschnitt = (text: string): Block => ({ type: "section", text: { type: "mrkdwn", text: text.slice(0, 2900) } });
const kontext = (text: string): Block => ({ type: "context", elements: [{ type: "mrkdwn", text: text.slice(0, 2900) }] });

export interface SlackStatus {
  verbunden: boolean;
  webhookEnde: string | null;
  morgenbrief: boolean;
  winnerAlarm: boolean;
  ermuedungAlarm: boolean;
  letzteNachricht: string | null;
  letzterFehler: string | null;
}

export async function slackStatus(clientId: string): Promise<SlackStatus> {
  const v = await prisma.slackVerbindung.findUnique({ where: { clientId } });
  return {
    verbunden: !!v,
    webhookEnde: v?.webhookEnde ?? null,
    morgenbrief: v?.morgenbrief ?? true,
    winnerAlarm: v?.winnerAlarm ?? true,
    ermuedungAlarm: v?.ermuedungAlarm ?? true,
    letzteNachricht: v?.letzteNachricht?.toISOString() ?? null,
    letzterFehler: v?.letzterFehler ?? null,
  };
}

/** Anlegen oder ändern. Eine neue Adresse wird vorher mit einer Testnachricht geprüft. */
export async function slackSpeichern(clientId: string, brandName: string, e: { webhook?: string; morgenbrief?: boolean; winnerAlarm?: boolean; ermuedungAlarm?: boolean }): Promise<SlackStatus> {
  const vorher = await prisma.slackVerbindung.findUnique({ where: { clientId } });
  const neu = e.webhook?.trim();
  if (!vorher && !neu) throw new SlackFehler("Bitte die Webhook-Adresse aus Slack einfügen.");
  if (neu) {
    if (!istSlackWebhook(neu)) throw new SlackFehler("Das ist keine Slack-Webhook-Adresse. Sie beginnt mit https://hooks.slack.com/.");
    await senden(neu, `Zovany ist mit diesem Kanal verbunden (${esc(brandName)}).`, [
      abschnitt(`*Zovany ist verbunden.* Hier kommen ab morgen die Routinen für *${esc(brandName)}* an: der Morgenbrief und neue Winner.`),
    ]);
  }
  const daten = {
    ...(neu ? { webhookEnc: encryptToken(neu), webhookEnde: neu.slice(-4), letzterFehler: null } : {}),
    ...(typeof e.morgenbrief === "boolean" ? { morgenbrief: e.morgenbrief } : {}),
    ...(typeof e.winnerAlarm === "boolean" ? { winnerAlarm: e.winnerAlarm } : {}),
    ...(typeof e.ermuedungAlarm === "boolean" ? { ermuedungAlarm: e.ermuedungAlarm } : {}),
  };
  if (vorher) await prisma.slackVerbindung.update({ where: { clientId }, data: daten });
  else {
    // Beim ersten Verbinden die heutigen Winner als bekannt markieren: gemeldet wird nur, was ab jetzt neu dazukommt.
    // Scheitert das, lieber abbrechen als morgen alle heutigen Winner als neu zu melden.
    const bekannt = await aktuellerStand(clientId).catch(() => {
      throw new SlackFehler("Die Winner konnten gerade nicht geprüft werden. Bitte gleich erneut versuchen.", 503);
    });
    await prisma.slackVerbindung.create({
      data: {
        clientId,
        webhookEnc: encryptToken(neu!),
        webhookEnde: neu!.slice(-4),
        morgenbrief: e.morgenbrief ?? true,
        winnerAlarm: e.winnerAlarm ?? true,
        ermuedungAlarm: e.ermuedungAlarm ?? true,
        gemeldeteWinner: bekannt.winner.map((w) => w.creativeKey),
        gemeldeteErmuedung: bekannt.ermuedet.map((w) => w.creativeKey),
      },
    });
  }
  return slackStatus(clientId);
}

export async function slackTrennen(clientId: string): Promise<void> {
  await prisma.slackVerbindung.deleteMany({ where: { clientId } });
}

export async function slackTest(clientId: string, brandName: string): Promise<void> {
  const v = await prisma.slackVerbindung.findUnique({ where: { clientId } });
  if (!v) throw new SlackFehler("Slack ist nicht verbunden.", 409);
  await senden(decryptToken(v.webhookEnc), `Testnachricht von Zovany (${esc(brandName)}).`, [abschnitt(`*Testnachricht von Zovany* für *${esc(brandName)}*. Die Verbindung steht.`)]);
  await prisma.slackVerbindung.update({ where: { clientId }, data: { letzteNachricht: new Date(), letzterFehler: null } });
}

// ── Routinen ─────────────────────────────────────────────────────────────────

/** Winner und ermüdende Creatives der letzten 30 Tage (Auswertung aus dem Zwischenspeicher, der Import ist morgens durch). */
async function aktuellerStand(clientId: string) {
  const a = await creativeAnalyse(clientId, 30);
  const mit = a.zeilen.map((z) => ({ ...z, waehrung: a.waehrung }));
  return { winner: mit.filter((z) => z.stufe === "winner"), ermuedet: mit.filter((z) => z.ermuedung) };
}
type StandZeile = Awaited<ReturnType<typeof aktuellerStand>>["winner"][number];

export function morgenbriefNachricht(clientId: string, brand: string, brief: { brief: string; date: Date; learnings: unknown; warnungen: unknown }) {
  const learnings = (Array.isArray(brief.learnings) ? (brief.learnings as Learning[]) : []).slice(0, 3);
  const warnungen = (Array.isArray(brief.warnungen) ? (brief.warnungen as Warnung[]) : []).slice(0, 3);
  const tag = brief.date.toISOString().slice(0, 10).split("-").reverse().join(".");
  const blocks: Block[] = [abschnitt(`*Morgenbrief ${esc(brand)}* für ${tag}\n${esc(brief.brief)}`)];
  if (warnungen.length) blocks.push(abschnitt(`*Achtung*\n${warnungen.map((w) => `• ${esc(w.text)}`).join("\n")}`));
  if (learnings.length) blocks.push(abschnitt(`*Gelernt*\n${learnings.map((l) => `• ${esc(l.text)}`).join("\n")}`));
  blocks.push(kontext(`<${appLink(clientId, "/morgenbrief")}|Morgenbrief in Zovany öffnen>`));
  return { text: `Morgenbrief ${esc(brand)} für ${tag}`, blocks };
}

const aenderung = (x: number | null) => (x === null ? "?" : `${x > 0 ? "+" : "−"}${Math.abs(Math.round(x * 100))} %`);

export function ermuedungNachricht(clientId: string, brand: string, neu: StandZeile[]) {
  const geld = geldFormat(neu[0]?.waehrung);
  const zeilen = neu.slice(0, 8).map((z) => `• *${esc(z.titel)}*: CTR ${aenderung(z.ermuedung!.ctrVeraenderung)}, CPC ${aenderung(z.ermuedung!.cpcVeraenderung)}, ${geld(z.ermuedung!.spend7)} in 7 Tagen`);
  const titel = neu.length === 1 ? "Ein Creative ermüdet" : `${neu.length} Creatives ermüden`;
  return {
    text: `${titel} bei ${esc(brand)}`,
    blocks: [
      abschnitt(`*${titel} bei ${esc(brand)}*\n${zeilen.join("\n")}`),
      kontext(`Letzte sieben Tage gegen die sieben davor. Zeit für eine neue Hook-Variante. <${appLink(clientId, "/creatives?status=ermuedet")}|In Zovany ansehen>`),
    ],
  };
}

export function winnerNachricht(clientId: string, brand: string, neu: StandZeile[]) {
  const geld = geldFormat(neu[0]?.waehrung);
  const zeilen = neu.slice(0, 8).map((z) => `• *${esc(z.titel)}*: ${geld(z.spendGesamt)} seit Start, CPA ${geld(z.cpa)} in 30 Tagen`);
  const titel = neu.length === 1 ? "Neuer Winner" : `${neu.length} neue Winner`;
  return {
    text: `${titel} bei ${esc(brand)}`,
    blocks: [
      abschnitt(`*${titel} bei ${esc(brand)}*\n${zeilen.join("\n")}`),
      kontext(`Winner heißt: Ausgaben seit Start über der Schwelle des Kontos. <${appLink(clientId, "/creatives?stufe=winner")}|Winner in Zovany ansehen>`),
    ],
  };
}

export interface RoutinenErgebnis {
  kunde: string;
  morgenbrief: "gesendet" | "nichts_neu" | "aus" | "fehler";
  winner: number;
  ermuedung: number;
  fehler: string | null;
}

const MAX_GEMELDET = 500;
const tagVor = (n: number) => new Date(Date.now() - n * 86_400_000);

/**
 * Beide Routinen für eine Brand, jede für sich (ein Fehler beim Morgenbrief stoppt den Winner-Alarm nicht).
 * Vor dem Senden wird reserviert (bedingtes Update): läuft der Cron zweimal gleichzeitig, sendet nur einer.
 * Scheitert das Senden, wird die Reservierung zurückgenommen, damit die Nachricht beim nächsten Lauf kommt.
 */
export async function routinenFuer(clientId: string): Promise<RoutinenErgebnis> {
  const v = await prisma.slackVerbindung.findUnique({ where: { clientId }, include: { client: { select: { name: true } } } });
  if (!v) return { kunde: clientId, morgenbrief: "aus", winner: 0, ermuedung: 0, fehler: null };
  const out: RoutinenErgebnis = { kunde: v.client.name, morgenbrief: v.morgenbrief ? "nichts_neu" : "aus", winner: 0, ermuedung: 0, fehler: null };
  const fehler: string[] = [];
  let webhook: string;
  try {
    webhook = decryptToken(v.webhookEnc);
  } catch {
    out.fehler = "Webhook-Adresse nicht lesbar, bitte neu einfügen.";
    await prisma.slackVerbindung.update({ where: { clientId }, data: { letzterFehler: out.fehler } });
    return out;
  }

  if (v.morgenbrief) {
    try {
      // Nur frische Briefe (gestern oder vorgestern), nie einen Wochen alten beim ersten Lauf
      const brief = await prisma.morgenbrief.findFirst({ where: { clientId, status: "done", date: { gte: tagVor(2) } }, orderBy: { date: "desc" } });
      if (brief && brief.id !== v.gesendeterBriefId) {
        const reserviert = await prisma.slackVerbindung.updateMany({ where: { clientId, gesendeterBriefId: v.gesendeterBriefId }, data: { gesendeterBriefId: brief.id } });
        if (reserviert.count === 1) {
          try {
            const n = morgenbriefNachricht(clientId, v.client.name, brief);
            await senden(webhook, n.text, n.blocks);
            out.morgenbrief = "gesendet";
          } catch (e) {
            await prisma.slackVerbindung.update({ where: { clientId }, data: { gesendeterBriefId: v.gesendeterBriefId } });
            throw e;
          }
        }
      }
    } catch (e) {
      out.morgenbrief = "fehler";
      fehler.push(`Morgenbrief: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  const stand = v.winnerAlarm || v.ermuedungAlarm ? await aktuellerStand(clientId).catch((e: unknown) => {
    fehler.push(`Auswertung: ${e instanceof Error ? e.message : String(e)}`);
    return null;
  }) : null;

  if (v.winnerAlarm && stand) {
    try {
      const gemeldet = Array.isArray(v.gemeldeteWinner) ? (v.gemeldeteWinner as string[]) : [];
      const winner = stand.winner;
      const neu = winner.filter((w) => !gemeldet.includes(w.creativeKey));
      if (neu.length) {
        // Aktuelle Winner zuerst, dann ältere Meldungen, gekappt: die Liste wächst nicht ohne Grenze
        const liste = [...new Set([...winner.map((w) => w.creativeKey), ...gemeldet])].slice(0, MAX_GEMELDET);
        // Sperre über den Inhalt der Liste, nicht über updatedAt: die Morgenbrief-Reservierung davor ändert updatedAt
        const reserviert = await prisma.slackVerbindung.updateMany({ where: { clientId, gemeldeteWinner: { equals: gemeldet } }, data: { gemeldeteWinner: liste } });
        if (reserviert.count === 1) {
          try {
            const n = winnerNachricht(clientId, v.client.name, neu);
            await senden(webhook, n.text, n.blocks);
            out.winner = neu.length;
          } catch (e) {
            await prisma.slackVerbindung.updateMany({ where: { clientId, gemeldeteWinner: { equals: liste } }, data: { gemeldeteWinner: gemeldet } });
            throw e;
          }
        }
      }
    } catch (e) {
      fehler.push(`Winner-Alarm: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  if (v.ermuedungAlarm && stand) {
    try {
      const gemeldet = Array.isArray(v.gemeldeteErmuedung) ? (v.gemeldeteErmuedung as string[]) : [];
      // Gemeldet wird nur „deutlich“ (CTR fällt und CPC steigt). Gemerkt bleibt ein Creative, solange es überhaupt
      // ermüdet, auch nur beginnend: pendelt der CPC um die Schwelle, kommt keine zweite Meldung. Erst wenn es sich
      // erholt, fällt es aus der Liste und darf später wieder gemeldet werden.
      const meldbar = stand.ermuedet.filter((z) => z.ermuedung?.stufe === "deutlich");
      const halten = stand.ermuedet.map((z) => z.creativeKey).filter((k) => gemeldet.includes(k));
      const liste = [...new Set([...halten, ...meldbar.map((z) => z.creativeKey)])].slice(0, MAX_GEMELDET);
      const neu = meldbar.filter((z) => !gemeldet.includes(z.creativeKey) && liste.includes(z.creativeKey));
      const geaendert = liste.length !== gemeldet.length || liste.some((k) => !gemeldet.includes(k));
      if (geaendert) {
        const reserviert = await prisma.slackVerbindung.updateMany({ where: { clientId, gemeldeteErmuedung: { equals: gemeldet } }, data: { gemeldeteErmuedung: liste } });
        if (reserviert.count === 1 && neu.length) {
          try {
            const n = ermuedungNachricht(clientId, v.client.name, neu);
            await senden(webhook, n.text, n.blocks);
            out.ermuedung = neu.length;
          } catch (e) {
            // Nur zurücksetzen, wenn niemand inzwischen weitergeschrieben hat
            await prisma.slackVerbindung.updateMany({ where: { clientId, gemeldeteErmuedung: { equals: liste } }, data: { gemeldeteErmuedung: gemeldet } });
            throw e;
          }
        }
      }
    } catch (e) {
      fehler.push(`Ermüdung: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  out.fehler = fehler.length ? fehler.join(" ") : null;
  const gesendet = out.morgenbrief === "gesendet" || out.winner > 0 || out.ermuedung > 0;
  await prisma.slackVerbindung.update({
    where: { clientId },
    data: { ...(gesendet ? { letzteNachricht: new Date() } : {}), letzterFehler: out.fehler ? out.fehler.slice(0, 300) : gesendet ? null : v.letzterFehler },
  });
  return out;
}
