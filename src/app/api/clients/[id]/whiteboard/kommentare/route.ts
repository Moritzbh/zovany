import { NextResponse } from "next/server";
import { kommentiere, ladeKommentare } from "@/services/whiteboard-service";
import { fehlerAntwort, jsonBody, whiteboardZugriff } from "../zugriff";

/**
 * GET /api/clients/[id]/whiteboard/kommentare?schluessel=…
 * 200 `{ kommentare: KommentarAnsicht[] }` (älteste zuerst), 400 ohne oder mit ungültigem Schlüssel.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const z = await whiteboardZugriff(id, "GET");
  if (z.error) return z.error;
  const schluessel = new URL(req.url).searchParams.get("schluessel");
  if (!schluessel) return NextResponse.json({ error: "schluessel fehlt" }, { status: 400 });
  try {
    return NextResponse.json({ kommentare: await ladeKommentare(z.client.id, schluessel, z.userId) });
  } catch (err) {
    return fehlerAntwort(err, "Whiteboard-Kommentare");
  }
}

/**
 * POST /api/clients/[id]/whiteboard/kommentare
 * Body `{ schluessel, text }` (KommentarNeuSchema). 201 `{ kommentar }`.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const z = await whiteboardZugriff(id, "POST");
  if (z.error) return z.error;
  const body = await jsonBody(req);
  if (!body) return NextResponse.json({ error: "Kein gültiges JSON" }, { status: 400 });
  try {
    return NextResponse.json({ kommentar: await kommentiere(z.client.id, z.userId, z.userName, body) }, { status: 201 });
  } catch (err) {
    return fehlerAntwort(err, "Whiteboard-Kommentar");
  }
}
