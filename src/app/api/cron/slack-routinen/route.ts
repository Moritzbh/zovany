import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { routinenFuer, type RoutinenErgebnis } from "@/services/slack-service";

export const maxDuration = 300;

/**
 * Cron: Slack-Routinen je verbundener Brand (07:00 UTC, nach Meta-Import 03:30 und Morgenlauf 06:15).
 * Morgenbrief einmal je Brief, Winner-Alarm einmal je Creative.
 */
export async function GET(req: Request) {
  const authHeader = req.headers.get("authorization");
  if (!process.env.CRON_SECRET || authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const start = Date.now();
  // Wer am längsten nichts bekommen hat, zuerst: bei knappem Budget fallen nicht immer dieselben Brands hinten runter
  const verbindungen = await prisma.slackVerbindung.findMany({ select: { clientId: true }, orderBy: { letzteNachricht: { sort: "asc", nulls: "first" } } });
  const ergebnisse: (RoutinenErgebnis | { kunde: string; fehler: string })[] = [];
  const warteschlange = [...verbindungen];
  const arbeiter = async () => {
    while (warteschlange.length && Date.now() - start < 240_000) {
      const v = warteschlange.shift()!;
      try {
        ergebnisse.push(await routinenFuer(v.clientId));
      } catch (err) {
        // Eine kaputte Brand stoppt nie die anderen
        ergebnisse.push({ kunde: v.clientId, fehler: err instanceof Error ? err.message : String(err) });
      }
    }
  };
  await Promise.all([arbeiter(), arbeiter(), arbeiter()]);
  return NextResponse.json({ ok: true, dauerMs: Date.now() - start, ergebnisse });
}
