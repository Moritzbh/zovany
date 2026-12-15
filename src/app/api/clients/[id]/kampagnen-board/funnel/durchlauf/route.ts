import { NextResponse } from "next/server";
import { durchlaufe } from "@/services/funnel-durchlauf-service";
import { fehlerAntwort, kundeDerAgentur } from "../../zugriff";

/** Vier bis sechs Seiten laden, durchscrollen und aufnehmen dauert ein bis drei Minuten */
export const maxDuration = 300;

/**
 * POST /api/clients/[id]/kampagnen-board/funnel/durchlauf, Body { url }.
 * Klickt sich von der Zielseite bis in den Checkout durch und nimmt jede Seite auf (siehe funnel-durchlauf-service).
 * Antwort 201 { stand, schritte, abbruch }; 400 bei unzulässiger Seite, 502 wenn die Zielseite nicht lädt.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const k = await kundeDerAgentur(id, "POST");
  if (k.error) return k.error;
  const body = (await req.json().catch(() => null)) as { url?: unknown } | null;
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Body fehlt" }, { status: 400 });
  try {
    const d = await durchlaufe(k.client.id, body.url);
    return NextResponse.json({ stand: d.stand, schritte: d.schritte.length, abbruch: d.abbruch }, { status: 201 });
  } catch (err) {
    return fehlerAntwort(err, "Funnel-Durchlauf");
  }
}
