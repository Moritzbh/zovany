import { NextResponse } from "next/server";
import { uebernehmen } from "@/services/angle-katalog-service";
import { kundeDerAgentur } from "../../kampagnen-board/zugriff";
import { body, fehlerAntwort } from "../antwort";
import { UebernahmeSchema } from "../schema";

export const maxDuration = 60;

/**
 * POST /api/clients/[id]/angle-analyse/uebernehmen
 * Speichert den bestätigten Vorschlag. Von Hand gesetzte Zuordnungen bleiben stehen, außer die neue ist selbst von Hand.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const k = await kundeDerAgentur(id, "POST");
  if (k.error) return k.error;
  const b = await body(req, UebernahmeSchema);
  if (b.error) return b.error;
  try {
    return NextResponse.json(await uebernehmen(k.client.id, b.daten));
  } catch (err) {
    return fehlerAntwort(err, "Übernehmen");
  }
}
