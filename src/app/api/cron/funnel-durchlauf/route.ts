import { NextResponse } from "next/server";
import { durchlaufe, faelligeDurchlaeufe } from "@/services/funnel-durchlauf-service";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

const BUDGET_MS = 280_000;
/** Reserve je Zielseite: bis zu sechs Seiten laden und aufnehmen */
const RESERVE_MS = 110_000;

/**
 * GET /api/cron/funnel-durchlauf
 * Hält die Funnels im Kampagnen-Board aktuell: Zielseiten aktiver Anzeigen, deren Durchlauf älter als 20 Stunden ist,
 * werden neu durchlaufen (Zielseite bis Checkout), älteste zuerst. Läuft stündlich (`15 * * * *`), jeder Aufruf nimmt
 * so viele, wie ins Zeitbudget passen; neue Zielseiten sind so spätestens nach einer Stunde geprüft.
 */
export async function GET(req: Request) {
  const authHeader = req.headers.get("authorization");
  if (!process.env.CRON_SECRET || authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }
  const start = Date.now();
  const liste = await faelligeDurchlaeufe();
  const ergebnisse: { clientId: string; schluessel: string; ok: boolean; schritte?: number; abbruch?: string | null; fehler?: string }[] = [];
  for (const x of liste) {
    if (Date.now() - start > BUDGET_MS - RESERVE_MS) break;
    try {
      const d = await durchlaufe(x.clientId, x.url);
      ergebnisse.push({ clientId: x.clientId, schluessel: x.schluessel, ok: true, schritte: d.schritte.length, abbruch: d.abbruch });
    } catch (err) {
      ergebnisse.push({ clientId: x.clientId, schluessel: x.schluessel, ok: false, fehler: err instanceof Error ? err.message.slice(0, 200) : String(err) });
    }
  }
  return NextResponse.json({ faellig: liste.length, gelaufen: ergebnisse.length, ergebnisse, dauerMs: Date.now() - start });
}
