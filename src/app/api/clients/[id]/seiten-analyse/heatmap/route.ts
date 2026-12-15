import { NextResponse } from "next/server";
import { ladeHeatmap } from "@/services/seiten-analyse-heatmap";
import { heatmapMarkdown } from "@/services/seiten-analyse-markdown";
import { HeatmapAbfrageSchema } from "@/types/seiten-analyse";
import { fehlerAntwort } from "../../seiten-funnel/zugriff";
import { kundeFuerAnalyse, parameter } from "../zugriff";

export const maxDuration = 60;

/**
 * GET /api/clients/[id]/seiten-analyse/heatmap?seite=&von=&bis=&geraet=handy|desktop&art=klick|rage|tot|bewegung|scroll&kennung=&traffic=&ergebnis=&format=json|md
 * Heatmap einer Zielseite live aus PostHog (nur lesend): Stellen in Seitenkoordinaten (y in CSS-Pixeln ab Seitenanfang,
 * x als Anteil der Fensterbreite), fixierte Elemente getrennt, Ereignisse je Bildschirm, bei `art=scroll` die Scrolltiefe.
 * Ohne Zeitraum die 7 Tage bis heute, höchstens 31 Tage. Zugriff wie die Seiten-Analyse.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const k = await kundeFuerAnalyse(req, id);
  if (k.error) return k.error;
  const p = HeatmapAbfrageSchema.safeParse(parameter(req));
  if (!p.success) return NextResponse.json({ error: `Ungültige Angabe: ${p.error.issues.map((i) => i.path.join(".")).join(", ")}` }, { status: 400 });
  try {
    const { format, ...abfrage } = p.data;
    const ansicht = await ladeHeatmap(k.client.id, abfrage);
    if (format === "md") return new Response(heatmapMarkdown(ansicht), { headers: { "Content-Type": "text/markdown; charset=utf-8", "Cache-Control": "no-store" } });
    return NextResponse.json(ansicht, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return fehlerAntwort(err, "Heatmap");
  }
}
