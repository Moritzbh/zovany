import { NextResponse } from "next/server";
import { brandZugriff } from "@/lib/brand-zugriff";
import { pruefeZielseiten } from "@/services/event-kalender-service";
import { KongruenzAnfrageSchema } from "@/types/event-kalender";

export const maxDuration = 60;

/**
 * POST /api/clients/[id]/event-kalender/kongruenz
 * Body: { urls, begriffe }. Liest die Seiten live und meldet je Seite, welche Begriffe dort stehen.
 * Speichert nichts, das Ergebnis landet erst mit „Plan speichern“ im Plan des Anlasses.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const z = await brandZugriff(id, { methode: "POST" });
  if (z.error) return z.error;
  const p = KongruenzAnfrageSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Bis zu zehn Adressen (https) und die Begriffe je Feld angeben" }, { status: 400 });
  try {
    return NextResponse.json({ seiten: await pruefeZielseiten(p.data.urls, p.data.begriffe) });
  } catch (err) {
    console.error("[Event-Kalender] Kongruenz", id, err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Die Seiten konnten nicht geprüft werden" }, { status: 502 });
  }
}
