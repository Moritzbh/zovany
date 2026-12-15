import { NextResponse } from "next/server";
import { sammelFreigabe } from "@/services/whiteboard-service";
import { fehlerAntwort, jsonBody, whiteboardZugriff } from "../zugriff";

/**
 * POST /api/clients/[id]/whiteboard/freigaben
 * Body `{ creativeIds }` (SammelFreigabeSchema, 1 bis 30). Gibt jedes Creative mit derselben Logik wie
 * `POST /api/creatives/[id]/approve` frei (Agentur); jedes muss zum Kunden gehören. Die Execution Queue wird höchstens
 * einmal am Ende angestoßen. 200 `{ ergebnisse: { id, ok, fehler? }[] }`.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const z = await whiteboardZugriff(id, "POST");
  if (z.error) return z.error;
  const body = await jsonBody(req);
  if (!body) return NextResponse.json({ error: "Kein gültiges JSON" }, { status: 400 });
  try {
    return NextResponse.json(await sammelFreigabe(z.client.id, z.userName, body));
  } catch (err) {
    return fehlerAntwort(err, "Sammelfreigabe");
  }
}
