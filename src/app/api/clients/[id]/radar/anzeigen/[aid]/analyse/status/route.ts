import { NextResponse } from "next/server";
import { pruefeAnalyse } from "@/services/radar-service";
import { fehlerAntwort, kundeDerAgentur } from "../../../../_kunde";

export const maxDuration = 120;

/** GET /api/clients/[id]/radar/anzeigen/[aid]/analyse/status: Stand abfragen, bei Abschluss Ergebnis speichern und einordnen. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; aid: string }> }) {
  const { id, aid } = await params;
  const k = await kundeDerAgentur(id, "GET", { nurAgentur: true });
  if ("error" in k) return k.error;
  try {
    return NextResponse.json(await pruefeAnalyse(id, aid));
  } catch (err) {
    return fehlerAntwort(err, "Analyse-Status");
  }
}
