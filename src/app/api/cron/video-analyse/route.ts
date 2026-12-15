import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { analysiereOffeneVideos } from "@/services/video-analyse-service";

export const maxDuration = 300;

/** Gesamtbudget je Lauf; Videos, die nicht mehr passen, kommen im nächsten Lauf dran */
const TOTAL_BUDGET_MS = 270_000;

/**
 * Cron: Videoanalyse (Gemini) für alle aktiven Meta-Verbindungen, alle drei Stunden (vercel.json).
 * Je Lauf passen rund vier Videos; neue Videos sind damit am selben Tag analysiert, der Rückstand baut sich ab.
 * Reihum je Brand höchstens zwei Videos pro Runde, damit eine Brand mit großem Rückstand die anderen nicht blockiert.
 */
export async function GET(req: Request) {
  const authHeader = req.headers.get("authorization");
  if (!process.env.CRON_SECRET || authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const start = Date.now();
  const verbindungen = await prisma.metaConnection.findMany({
    where: { status: "active", adAccountId: { not: null } },
    select: { clientId: true, client: { select: { name: true } } },
  });
  const ergebnisse: Record<string, { analysiert: number; fehler: number; kostenUsd: number; hinweis?: string }> = {};
  let aktive = verbindungen;
  while (aktive.length) {
    const nochArbeit: typeof aktive = [];
    for (const v of aktive) {
      const rest = TOTAL_BUDGET_MS - (Date.now() - start);
      if (rest < 170_000) return antwort();
      const e = (ergebnisse[v.client.name] ??= { analysiert: 0, fehler: 0, kostenUsd: 0 });
      try {
        const r = await analysiereOffeneVideos(v.clientId, { budgetMs: rest, max: 2 });
        e.analysiert += r.analysiert;
        e.fehler += r.fehler;
        e.kostenUsd += r.kostenUsd;
        if (r.abgebrochen) {
          // Kontingent oder Konfiguration: gilt für alle Brands, Lauf beenden
          e.hinweis = r.abgebrochen;
          return antwort();
        }
        if (r.offen > 0) nochArbeit.push(v);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error("[Videoanalyse Cron]", v.client.name, message);
        e.hinweis = message;
      }
    }
    aktive = nochArbeit;
  }
  return antwort();

  function antwort() {
    return NextResponse.json({ ok: true, dauerMs: Date.now() - start, ergebnisse });
  }
}
