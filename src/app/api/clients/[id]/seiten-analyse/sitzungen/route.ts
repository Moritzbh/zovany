import { NextResponse } from "next/server";
import { ladeSitzungen } from "@/services/seiten-analyse-service";
import { sitzungenMarkdown } from "@/services/seiten-analyse-markdown";
import { SitzungenAbfrageSchema } from "@/types/seiten-analyse";
import { fehlerAntwort } from "../../seiten-funnel/zugriff";
import { kundeFuerAnalyse, parameter } from "../zugriff";

export const maxDuration = 60;

/**
 * GET /api/clients/[id]/seiten-analyse/sitzungen?von=&bis=&seite=&kennung=&traffic=&ergebnis=&geraet=&erreicht=&nicht=&limit=&format=json|md
 * Einzelne Sitzungen live aus PostHog (nur lesend), neueste zuerst, mit Link zur Aufnahme.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const k = await kundeFuerAnalyse(req, id);
  if (k.error) return k.error;
  const roh = parameter(req);
  const format = roh.format === "md" ? "md" : "json";
  delete roh.format;
  const p = SitzungenAbfrageSchema.safeParse(roh);
  if (!p.success) return NextResponse.json({ error: `Ungültige Angabe: ${p.error.issues.map((i) => i.path.join(".")).join(", ")}` }, { status: 400 });
  try {
    const ansicht = await ladeSitzungen(k.client.id, p.data);
    if (format === "md") return new Response(sitzungenMarkdown(ansicht), { headers: { "Content-Type": "text/markdown; charset=utf-8", "Cache-Control": "no-store" } });
    return NextResponse.json(ansicht, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return fehlerAntwort(err, "Sitzungen");
  }
}
