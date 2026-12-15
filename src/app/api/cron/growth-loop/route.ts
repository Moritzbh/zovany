import { NextResponse } from "next/server";
import { clientsFuerMorgenlauf, runMorgenlauf } from "@/services/growth-loop-service";
import type { MorgenlaufErgebnis } from "@/types/growth-loop";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

const BUDGET_MS = 280_000;
const PARALLEL = 2;

/**
 * GET /api/cron/growth-loop
 * Morgenlauf je Kunde: Auswertung des gestrigen Tagesreports, Learnings ins Brain, Vorschläge.
 * Läuft 45 Minuten nach dem Tagesreport-Cron (vercel.json). Zwei Kunden gleichzeitig, Rest im nächsten Lauf.
 */
export async function GET(req: Request) {
  const authHeader = req.headers.get("authorization");
  if (!process.env.CRON_SECRET || authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const start = Date.now();
  const faellig = await clientsFuerMorgenlauf();
  const ergebnisse: MorgenlaufErgebnis[] = [];
  const warteschlange = [...faellig];

  async function arbeiter() {
    while (warteschlange.length && Date.now() - start < BUDGET_MS - 90_000) {
      const c = warteschlange.shift();
      if (!c) return;
      try {
        ergebnisse.push(await runMorgenlauf(c.id, { tag: c.tag }));
      } catch (err) {
        ergebnisse.push({ clientId: c.id, tag: c.tag, status: "error", morgenbriefId: null, vorschlaege: 0, learnings: 0, warnungen: 0, costCents: 0, error: err instanceof Error ? err.message : String(err) });
      }
    }
  }
  await Promise.all(Array.from({ length: PARALLEL }, () => arbeiter()));

  return NextResponse.json({
    faellig: faellig.length,
    bearbeitet: ergebnisse.length,
    offen: warteschlange.length,
    dauerMs: Date.now() - start,
    ergebnisse: ergebnisse.map((e) => ({ clientId: e.clientId, tag: e.tag, status: e.status, vorschlaege: e.vorschlaege, learnings: e.learnings, warnungen: e.warnungen, costCents: e.costCents, error: e.error })),
  });
}
