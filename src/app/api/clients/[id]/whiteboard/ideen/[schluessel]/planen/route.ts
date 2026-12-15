import { NextResponse } from "next/server";
import { ideePlanen } from "@/services/whiteboard-service";
import { entschluessele, fehlerAntwort, jsonBody, whiteboardZugriff } from "../../../zugriff";

/**
 * POST /api/clients/[id]/whiteboard/ideen/[schluessel]/planen  (Schlüssel URL-kodiert, z. B. idee%3Aabc)
 * Body `{ adsetId?, kennung, version }` (IdeePlanenSchema). Legt aus dem Zettel eine Entwurfs-Anzeige im Plan an.
 * 200 `{ version, anzeigeId, adsetId, kampagneId }`; 409 `{ error, aktuelleVersion }` bei falscher Version;
 * 400 bei doppelter Kennung, unbekanntem Ad Set oder schon geplanter Idee; 404 ohne Zettel.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string; schluessel: string }> }) {
  const { id, schluessel } = await params;
  const z = await whiteboardZugriff(id, "POST");
  if (z.error) return z.error;
  const body = await jsonBody(req);
  if (!body) return NextResponse.json({ error: "Kein gültiges JSON" }, { status: 400 });
  try {
    return NextResponse.json(await ideePlanen(z.client.id, z.userId, entschluessele(schluessel), body));
  } catch (err) {
    return fehlerAntwort(err, "Idee planen");
  }
}
