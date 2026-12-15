import { NextResponse } from "next/server";
import { ladeSeitenAnalyse } from "@/services/seiten-analyse-service";
import { ladeHeatmapTabelle, type HeatmapTabelle } from "@/services/seiten-analyse-heatmap";
import { seitenAnalyseMarkdown, seitenListeMarkdown } from "@/services/seiten-analyse-markdown";
import { SeitenAnalyseAbfrageSchema } from "@/types/seiten-analyse";
import { fehlerAntwort } from "../seiten-funnel/zugriff";
import { kundeFuerAnalyse, parameter } from "./zugriff";

export const maxDuration = 60;

/**
 * GET /api/clients/[id]/seiten-analyse?von=&bis=&seite=&kennung=&traffic=&ergebnis=&format=json|md&hogql=1&nur=seiten&heatmap=1
 * Seiten-Analyse aus PostHog (SeitenAnalyseAnsicht). Liest nur aus der Datenbank. Ohne Zeitraum: die 7 Tage bis
 * heute. Mit `seite` der Steckbrief dieser Seite. `format=md` liefert dieselbe Ansicht als Markdown für Agenten,
 * `hogql=1` hängt die Abfragen im Wortlaut an, `nur=seiten` liefert nur die Übersicht der Seiten, `heatmap=1` holt zum
 * Steckbrief die Tabelle „Tiefe gegen Klicks“ live aus PostHog (nur mit `seite` und `format=md`). `ergebnis` grenzt auf
 * das Ergebnis der Sitzung ein (alle, gekauft, abbrecher, nicht_gekauft); Checkout und Messung bleiben ungefiltert.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const k = await kundeFuerAnalyse(req, id);
  if (k.error) return k.error;
  const roh = parameter(req);
  const p = SeitenAnalyseAbfrageSchema.safeParse(roh);
  if (!p.success) return NextResponse.json({ error: `Ungültige Angabe: ${p.error.issues.map((i) => i.path.join(".")).join(", ")}` }, { status: 400 });
  try {
    const { format, ...abfrage } = p.data;
    const ansicht = await ladeSeitenAnalyse(k.client.id, abfrage);
    if (format === "md") {
      let heatmap: HeatmapTabelle | null = null;
      let heatmapFehler: string | null = null;
      if (roh.heatmap === "1" && abfrage.seite) {
        try {
          heatmap = await ladeHeatmapTabelle(k.client.id, { seite: abfrage.seite, von: ansicht.zeitraum.von, bis: ansicht.zeitraum.bis, geraet: roh.geraet === "desktop" ? "desktop" : "handy", kennung: abfrage.kennung, traffic: abfrage.traffic, ergebnis: abfrage.ergebnis });
        } catch (err) {
          heatmapFehler = err instanceof Error ? err.message.slice(0, 300) : "PostHog hat die Heatmap nicht geliefert.";
        }
      }
      const text = roh.nur === "seiten" ? seitenListeMarkdown(ansicht) : seitenAnalyseMarkdown(ansicht, { mitHogql: roh.hogql === "1", heatmap, heatmapFehler });
      return new Response(text, { headers: { "Content-Type": "text/markdown; charset=utf-8", "Cache-Control": "no-store" } });
    }
    return NextResponse.json(ansicht, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return fehlerAntwort(err, "Seiten-Analyse");
  }
}
