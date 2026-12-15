import { NextResponse } from "next/server";
import { setzeBewertung } from "@/services/whiteboard-service";
import { fehlerAntwort, jsonBody, whiteboardZugriff } from "../zugriff";

/**
 * PUT /api/clients/[id]/whiteboard/bewertungen
 * Body `{ schluessel, aspekt, wert, notiz? }` (BewertungSetzenSchema): eigene Bewertung setzen, `wert: null` löscht sie.
 * Schlüssel: plan-a:<id> | meta-a:<id> | creative:<id> | vorbild:<id>. 200 `{ bewertung: BewertungSumme }`.
 */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const z = await whiteboardZugriff(id, "PUT");
  if (z.error) return z.error;
  const body = await jsonBody(req);
  if (!body) return NextResponse.json({ error: "Kein gültiges JSON" }, { status: 400 });
  try {
    return NextResponse.json({ bewertung: await setzeBewertung(z.client.id, z.userId, z.userName, body) });
  } catch (err) {
    return fehlerAntwort(err, "Bewertung");
  }
}
