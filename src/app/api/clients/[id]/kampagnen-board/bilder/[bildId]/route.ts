import { NextResponse } from "next/server";
import { ladeBild } from "@/services/kampagnen-board-service";
import { fehlerAntwort, kundeDerAgentur } from "../../zugriff";

/** GET /api/clients/[id]/kampagnen-board/bilder/[bildId]: Bilddaten mit passendem Content-Type. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; bildId: string }> }) {
  const { id, bildId } = await params;
  const k = await kundeDerAgentur(id, "GET");
  if (k.error) return k.error;
  try {
    const bild = await ladeBild(k.client.id, bildId);
    if (!bild) return NextResponse.json({ error: "Bild nicht gefunden" }, { status: 404 });
    return new NextResponse(Buffer.from(bild.daten), {
      status: 200,
      headers: {
        "Content-Type": bild.mime,
        "Content-Length": String(bild.daten.byteLength),
        "Cache-Control": "private, max-age=86400",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    return fehlerAntwort(err, "Bild lesen");
  }
}
