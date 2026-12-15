import { NextResponse } from "next/server";
import { vorschlag } from "@/services/angle-katalog-service";
import { kundeDerAgentur } from "../../kampagnen-board/zugriff";
import { body, fehlerAntwort } from "../antwort";
import { VorschlagSchema } from "../schema";

export const maxDuration = 60;

/**
 * POST /api/clients/[id]/angle-analyse/vorschlag { tage? }
 * Vorschlag für Katalog und Zuordnung (Claude, sonst vorläufig aus Namen). Speichert nichts.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const k = await kundeDerAgentur(id, "POST", { nurAgentur: true });
  if (k.error) return k.error;
  const b = await body(req, VorschlagSchema);
  if (b.error) return b.error;
  try {
    return NextResponse.json(await vorschlag(k.client.id, b.daten.tage ?? 30));
  } catch (err) {
    return fehlerAntwort(err, "Vorschlag");
  }
}
