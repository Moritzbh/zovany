import { NextResponse } from "next/server";
import { BOARD_ZEITRAEUME, type BoardZeitraum } from "@/services/kampagnen-board-service";
import { ladeWhiteboard } from "@/services/whiteboard-service";
import { fehlerAntwort, whiteboardZugriff } from "./zugriff";

export const maxDuration = 60;

/**
 * GET /api/clients/[id]/whiteboard?zeitraum=7|28|seit_start
 * WhiteboardAnsicht: Board (Plan und Konto), Vergangenheit mit voller Struktur, Creatives zur Freigabe, Karten,
 * Kommentar-Zähler, Bewertungen, freigabeLaedtHoch. Liest nur aus der Datenbank, nie von Meta.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const z = await whiteboardZugriff(id, "GET");
  if (z.error) return z.error;
  const roh = new URL(req.url).searchParams.get("zeitraum") ?? "7";
  if (!(BOARD_ZEITRAEUME as readonly string[]).includes(roh)) {
    return NextResponse.json({ error: "zeitraum muss 7, 28 oder seit_start sein" }, { status: 400 });
  }
  try {
    return NextResponse.json(await ladeWhiteboard(z.client.id, z.userId, { zeitraum: roh as BoardZeitraum }));
  } catch (err) {
    return fehlerAntwort(err, "Whiteboard");
  }
}
