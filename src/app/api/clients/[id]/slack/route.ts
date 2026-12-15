import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { SlackFehler, slackSpeichern, slackStatus, slackTest, slackTrennen } from "@/services/slack-service";

export const maxDuration = 60;

/** Schreibende Anfragen nur als JSON und nur von der eigenen Seite (zusätzlich zu SameSite-Cookies). */
function eigeneAnfrage(req: Request, json: boolean): NextResponse | null {
  const origin = req.headers.get("origin");
  if (origin) {
    try {
      if (new URL(origin).host !== req.headers.get("host")) return NextResponse.json({ error: "Fremde Herkunft" }, { status: 403 });
    } catch {
      return NextResponse.json({ error: "Fremde Herkunft" }, { status: 403 });
    }
  }
  if (json && !req.headers.get("content-type")?.includes("application/json")) return NextResponse.json({ error: "Nur JSON." }, { status: 415 });
  return null;
}

async function zugang(params: Promise<{ id: string }>) {
  const session = await auth();
  if (!session?.user) return { fehler: NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 }) } as const;
  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;
  const { id } = await params;
  const client = await prisma.client.findFirst({ where: { id, agencyId }, select: { id: true, name: true } });
  if (!client) return { fehler: NextResponse.json({ error: "Brand nicht gefunden" }, { status: 404 }) } as const;
  return { client } as const;
}

const TEXT = { speichern: "Slack konnte nicht gespeichert werden.", test: "Die Testnachricht konnte nicht gesendet werden.", trennen: "Slack konnte nicht getrennt werden." };

function antwortFehler(err: unknown, wo: keyof typeof TEXT) {
  if (err instanceof SlackFehler) return NextResponse.json({ error: err.message }, { status: err.status });
  console.error(`[Slack] ${wo}`, err instanceof Error ? err.message : err);
  return NextResponse.json({ error: TEXT[wo] }, { status: 500 });
}

/** GET: Status der Slack-Verbindung (nie die Adresse, nur ihre letzten vier Zeichen). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const z = await zugang(params);
  if ("fehler" in z) return z.fehler;
  return NextResponse.json(await slackStatus(z.client.id));
}

/** PUT { webhook?, morgenbrief?, winnerAlarm? }: verbinden oder ändern. Neue Adressen werden mit einer Nachricht geprüft. */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const halt = eigeneAnfrage(req, true);
  if (halt) return halt;
  const z = await zugang(params);
  if ("fehler" in z) return z.fehler;
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  try {
    const s = await slackSpeichern(z.client.id, z.client.name, {
      webhook: typeof b.webhook === "string" && b.webhook.trim() ? b.webhook : undefined,
      morgenbrief: typeof b.morgenbrief === "boolean" ? b.morgenbrief : undefined,
      winnerAlarm: typeof b.winnerAlarm === "boolean" ? b.winnerAlarm : undefined,
      ermuedungAlarm: typeof b.ermuedungAlarm === "boolean" ? b.ermuedungAlarm : undefined,
    });
    return NextResponse.json(s);
  } catch (err) {
    return antwortFehler(err, "speichern");
  }
}

/** POST: Testnachricht in den verbundenen Kanal. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const halt = eigeneAnfrage(req, false);
  if (halt) return halt;
  const z = await zugang(params);
  if ("fehler" in z) return z.fehler;
  try {
    await slackTest(z.client.id, z.client.name);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return antwortFehler(err, "test");
  }
}

/** DELETE: trennen, die Adresse wird gelöscht. */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const halt = eigeneAnfrage(req, false);
  if (halt) return halt;
  const z = await zugang(params);
  if ("fehler" in z) return z.fehler;
  try {
    await slackTrennen(z.client.id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return antwortFehler(err, "trennen");
  }
}
