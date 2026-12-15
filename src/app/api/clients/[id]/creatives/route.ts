import { NextResponse } from "next/server";
import { brandZugriff } from "@/lib/brand-zugriff";
import { CreativeAnalyseFehler, creativeAnalyse } from "@/services/creative-analyse-service";

export const maxDuration = 60;

/**
 * GET /api/clients/[id]/creatives?tage=7|14|30|90
 * Creatives der Brand mit Scores, Lebenszyklus, Leaderboard und Hit Rate. Aus dem Meta-Import, kein Live-Aufruf.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: clientId } = await params;
  const z = await brandZugriff(clientId, { methode: "GET" });
  if (z.error) return z.error;

  const url = new URL(req.url);
  const tage = Number(url.searchParams.get("tage") ?? 30);
  try {
    return NextResponse.json(await creativeAnalyse(clientId, tage));
  } catch (err) {
    if (err instanceof CreativeAnalyseFehler) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("[Creatives] failed", clientId, tage, err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Creatives konnten nicht berechnet werden." }, { status: 500 });
  }
}
