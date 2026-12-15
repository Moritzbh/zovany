import { NextResponse } from "next/server";
import { brandZugriff } from "@/lib/brand-zugriff";
import { prisma } from "@/lib/prisma";
import { isClaudeConfigured } from "@/lib/claude";
import { ladeMorgenbriefe, ladeVorschlaege, runMorgenlauf } from "@/services/growth-loop-service";
import { istGueltigerTag } from "@/services/tagesreport-service";
import type { MorgenbriefAnsicht, MorgenbriefAnzeige, MorgenbriefVerlaufTag, VorschlagAnsicht } from "@/types/growth-loop";

export const maxDuration = 300;

/** Zugriff auf die Brand über lib/brand-zugriff (eigene Agentur oder Freigabe); `methode` sperrt Schreiben für „ansehen“ */
async function kundeDerAgentur(clientId: string, methode: string, opt: { nurAgentur?: boolean } = {}) {
  const z = await brandZugriff(clientId, { methode, nurAgentur: opt.nurAgentur });
  if (z.error) return { error: z.error };
  return { client: z.client, userId: z.user.id };
}

/**
 * GET /api/clients/[id]/morgenbrief?status=offen|alle
 * Die letzten Morgenbriefe und die Vorschläge des Kunden.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const k = await kundeDerAgentur(id, "GET");
  if ("error" in k) return k.error;
  const url = new URL(req.url);
  const status = url.searchParams.get("status") === "alle" ? "alle" : "offen";
  const [briefe, vorschlaege, claude, profil] = await Promise.all([
    ladeMorgenbriefe(id, 7),
    ladeVorschlaege(id, status),
    isClaudeConfigured(k.client.agencyId),
    prisma.brandProfile.findUnique({ where: { clientId: id }, select: { version: true, summary: true, updatedAt: true } }),
  ]);
  const { anzeigen, verlauf } = await anzeigenZumBrief(id, briefe, vorschlaege);
  return NextResponse.json({ client: { id: k.client.id, name: k.client.name }, claude, markenprofil: profil ? { version: profil.version, summary: profil.summary, stand: profil.updatedAt.toISOString() } : null, briefe, vorschlaege, anzeigen, verlauf });
}

/**
 * Nur lesend, für die Darstellung: Bild und Einordnung der Anzeigen, auf die sich Vorschläge und der heutige Brief
 * beziehen, und für die offenen Vorschläge der Verlauf der letzten 14 Tage mit Daten aus dem Meta-Import.
 */
async function anzeigenZumBrief(clientId: string, briefe: MorgenbriefAnsicht[], vorschlaege: VorschlagAnsicht[]) {
  const offeneIds = [...new Set(vorschlaege.filter((v) => v.status === "offen").flatMap((v) => v.beleg?.adIds ?? []))].slice(0, 30);
  const briefIds = (briefe[0]?.auswertung?.anzeigen ?? []).map((a) => a.adId).filter((x): x is string => !!x);
  const alle = [...new Set([...offeneIds, ...briefIds])].slice(0, 60);
  if (!alle.length) return { anzeigen: {}, verlauf: {} };
  const seit = new Date(Date.now() - 21 * 86_400_000);
  const [ads, tage] = await Promise.all([
    prisma.metaAd.findMany({
      where: { clientId, adId: { in: alle } },
      select: { adId: true, name: true, campaignName: true, adsetName: true, status: true, mediaType: true, imageUrl: true, thumbnailUrl: true },
    }),
    offeneIds.length
      ? prisma.metaAdInsightDay.findMany({ where: { clientId, adId: { in: offeneIds }, date: { gte: seit } }, select: { adId: true, date: true, spend: true, purchases: true }, orderBy: { date: "asc" } })
      : Promise.resolve([]),
  ]);
  const anzeigen: Record<string, MorgenbriefAnzeige> = {};
  for (const a of ads) {
    anzeigen[a.adId] = { adId: a.adId, name: a.name, kampagne: a.campaignName, adset: a.adsetName, status: a.status, bildUrl: a.imageUrl ?? a.thumbnailUrl ?? null, video: a.mediaType === "video" };
  }
  const verlauf: Record<string, MorgenbriefVerlaufTag[]> = {};
  for (const t of tage) (verlauf[t.adId] ??= []).push({ tag: t.date.toISOString().slice(0, 10), werbung: t.spend, kaeufe: t.purchases });
  for (const k of Object.keys(verlauf)) verlauf[k] = verlauf[k].slice(-14);
  return { anzeigen, verlauf };
}

/**
 * POST /api/clients/[id]/morgenbrief  Body { tag?: JJJJ-MM-TT, force?: boolean }
 * Morgenlauf jetzt ausführen (standardmäßig für gestern).
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const k = await kundeDerAgentur(id, "POST", { nurAgentur: true });
  if ("error" in k) return k.error;
  const body = (await req.json().catch(() => ({}))) as { tag?: string; force?: boolean };
  if (body.tag !== undefined && !istGueltigerTag(body.tag)) return NextResponse.json({ error: "Ungültiger Tag, erwartet JJJJ-MM-TT" }, { status: 400 });
  try {
    const ergebnis = await runMorgenlauf(id, { tag: body.tag, force: !!body.force });
    const message =
      ergebnis.status === "done"
        ? `Morgenbrief für ${ergebnis.tag} erstellt: ${ergebnis.vorschlaege} Vorschläge, ${ergebnis.learnings} Learnings, ${ergebnis.warnungen} Warnungen.`
        : ergebnis.status === "kein_report"
          ? `Für ${ergebnis.tag} gibt es keinen Tagesreport. Erst den Tagesreport ziehen.`
          : ergebnis.status === "kein_claude"
            ? "Claude ist nicht eingerichtet. Schlüssel unter Einstellungen, eigene Schlüssel, oder als Plattformschlüssel hinterlegen."
            : ergebnis.status === "schon_da"
              ? `Für ${ergebnis.tag} liegt schon ein Morgenbrief vor. Mit „neu rechnen“ überschreiben.`
              : `Morgenlauf fehlgeschlagen: ${ergebnis.error}`;
    return NextResponse.json({ ...ergebnis, message }, { status: ergebnis.status === "error" ? 502 : 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unbekannter Fehler";
    console.error("[Morgenlauf] failed", id, message);
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
