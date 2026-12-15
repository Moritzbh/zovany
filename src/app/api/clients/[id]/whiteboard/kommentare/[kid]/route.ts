import { NextResponse } from "next/server";
import { aendereKommentar, loescheKommentar } from "@/services/whiteboard-service";
import { fehlerAntwort, jsonBody, whiteboardZugriff } from "../../zugriff";

/**
 * PATCH /api/clients/[id]/whiteboard/kommentare/[kid]
 * Body `{ erledigt?, text? }` (KommentarAendernSchema). erledigt darf jeder setzen, den Text nur der eigene Autor (403).
 * 200 `{ kommentar }`, 404 wenn es den Kommentar beim Kunden nicht gibt.
 */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string; kid: string }> }) {
  const { id, kid } = await params;
  const z = await whiteboardZugriff(id, "PATCH");
  if (z.error) return z.error;
  const body = await jsonBody(req);
  if (!body) return NextResponse.json({ error: "Kein gültiges JSON" }, { status: 400 });
  try {
    return NextResponse.json({ kommentar: await aendereKommentar(z.client.id, kid, z.userId, body) });
  } catch (err) {
    return fehlerAntwort(err, "Whiteboard-Kommentar ändern");
  }
}

/** DELETE /api/clients/[id]/whiteboard/kommentare/[kid]: nur der eigene Autor (403). 200 `{ ok }`. */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string; kid: string }> }) {
  const { id, kid } = await params;
  const z = await whiteboardZugriff(id, "DELETE");
  if (z.error) return z.error;
  try {
    return NextResponse.json(await loescheKommentar(z.client.id, kid, z.userId));
  } catch (err) {
    return fehlerAntwort(err, "Whiteboard-Kommentar löschen");
  }
}
