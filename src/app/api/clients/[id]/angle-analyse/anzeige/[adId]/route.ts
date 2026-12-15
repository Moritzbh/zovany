import { NextResponse } from "next/server";
import { setzeAngle } from "@/services/angle-katalog-service";
import { kundeDerAgentur } from "../../../kampagnen-board/zugriff";
import { body, fehlerAntwort } from "../../antwort";
import { AnzeigeSchema } from "../../schema";

export const maxDuration = 60;

/** PUT /api/clients/[id]/angle-analyse/anzeige/[adId] { angle }: Zuordnung von Hand, `null` entfernt sie. */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string; adId: string }> }) {
  const { id, adId } = await params;
  const k = await kundeDerAgentur(id, "PUT");
  if (k.error) return k.error;
  const b = await body(req, AnzeigeSchema);
  if (b.error) return b.error;
  try {
    await setzeAngle(k.client.id, adId, b.daten.angle);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return fehlerAntwort(err, "Zuordnung");
  }
}
