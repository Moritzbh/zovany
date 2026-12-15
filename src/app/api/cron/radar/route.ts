import { NextResponse } from "next/server";
import { clientsFuerRadar, pruefeOffeneAnalysen, radarWoche, type RadarWocheErgebnis } from "@/services/radar-service";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

const BUDGET_MS = 280_000;
/** Reserve je Kunde: Ad Library (bis zu 10 Seiten je Abfrage) plus Einordnung durch Claude */
const RESERVE_MS = 90_000;
const PARALLEL = 2;

/**
 * GET /api/cron/radar
 * Wettbewerbs-Radar, einmal die Woche (Vorschlag: montags 04:30 UTC, `30 4 * * 1`, vor dem Tagesreport).
 * Erst offene KnightVision-Analysen abfragen (nur lesend), dann je Kunde mit aktivem Wettbewerber: Anzeigen aus der
 * Ad Library holen, Laufzeiten fortschreiben, neue Anzeigen einordnen. Automatische Analysen nur mit
 * RADAR_AUTO_ANALYSEN_PRO_WOCHE > 0 (Standard 0). Was im Zeitbudget nicht passt, bleibt für den nächsten Lauf.
 */
export async function GET(req: Request) {
  const authHeader = req.headers.get("authorization");
  if (!process.env.CRON_SECRET || authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const start = Date.now();
  let analysen: { geprueft: number; fertig: number; fehler: number } | { error: string };
  try {
    analysen = await pruefeOffeneAnalysen();
  } catch (err) {
    analysen = { error: err instanceof Error ? err.message : String(err) };
  }

  const faellig = await clientsFuerRadar();
  const warteschlange = [...faellig];
  const ergebnisse: (RadarWocheErgebnis | { clientId: string; error: string })[] = [];

  async function arbeiter() {
    while (warteschlange.length && Date.now() - start < BUDGET_MS - RESERVE_MS) {
      const c = warteschlange.shift();
      if (!c) return;
      try {
        ergebnisse.push(await radarWoche(c.id));
      } catch (err) {
        ergebnisse.push({ clientId: c.id, error: err instanceof Error ? err.message : String(err) });
      }
    }
  }
  await Promise.all(Array.from({ length: PARALLEL }, () => arbeiter()));

  return NextResponse.json({
    analysen,
    faellig: faellig.length,
    bearbeitet: ergebnisse.length,
    offen: warteschlange.length,
    dauerMs: Date.now() - start,
    ergebnisse,
  });
}
