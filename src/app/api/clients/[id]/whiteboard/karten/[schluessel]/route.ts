import { NextResponse } from "next/server";
import { loescheKarte } from "@/services/whiteboard-service";
import { entschluessele, fehlerAntwort, whiteboardZugriff } from "../../zugriff";

/**
 * DELETE /api/clients/[id]/whiteboard/karten/[schluessel]  (Schlüssel URL-kodiert, z. B. idee%3Aabc)
 * Ideen- und Notiz-Zettel werden samt Kommentaren gelöscht (404, wenn es ihn nicht gibt); bei allen anderen Karten wird
 * nur die gespeicherte Position entfernt. 200 `{ ok, art: "zettel" | "position", entfernt }`, 400 bei ungültigem Schlüssel.
 */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string; schluessel: string }> }) {
  const { id, schluessel } = await params;
  const z = await whiteboardZugriff(id, "DELETE");
  if (z.error) return z.error;
  try {
    return NextResponse.json(await loescheKarte(z.client.id, entschluessele(schluessel)));
  } catch (err) {
    return fehlerAntwort(err, "Whiteboard-Karte löschen");
  }
}
