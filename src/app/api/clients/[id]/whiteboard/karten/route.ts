import { NextResponse } from "next/server";
import { speichereKarten } from "@/services/whiteboard-service";
import { fehlerAntwort, jsonBody, whiteboardZugriff } from "../zugriff";

/**
 * PUT /api/clients/[id]/whiteboard/karten
 * Body KartenSpeichern `{ karten: KartePosition[] }` (höchstens 500). Upsert je Schlüssel, nur Positionen und Zettel,
 * nie ein Status. 200 `{ ok, gespeichert }`, 400 bei ungültigen Karten oder wenn Schlüssel und Typ nicht zusammenpassen.
 */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const z = await whiteboardZugriff(id, "PUT");
  if (z.error) return z.error;
  const body = await jsonBody(req);
  if (!body) return NextResponse.json({ error: "Kein gültiges JSON" }, { status: 400 });
  try {
    return NextResponse.json(await speichereKarten(z.client.id, z.userId, body));
  } catch (err) {
    return fehlerAntwort(err, "Whiteboard-Karten");
  }
}
