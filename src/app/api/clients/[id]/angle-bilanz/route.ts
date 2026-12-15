import { NextResponse } from "next/server";
import { brandZugriff } from "@/lib/brand-zugriff";
import { angleBilanz } from "@/services/angle-bilanz-service";

export const maxDuration = 120;

/**
 * GET /api/clients/[id]/angle-bilanz?tage=180
 * Gewinn je Neukunde nach 30, 60 und 90 Tagen je erster Anzeige und je Angle. Liest nur (Tagesreports, Shopify-Import,
 * bei Venon den Kostenaufriss der Folgekäufe).
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const z = await brandZugriff(id, { methode: "GET" });
  if (z.error) return z.error;
  const client = { id: z.client.id, name: z.client.name };
  const tageParam = new URL(req.url).searchParams.get("tage");
  const tage = tageParam && /^\d{1,3}$/.test(tageParam) ? Number(tageParam) : undefined;
  try {
    const bilanz = await angleBilanz(id, { tage });
    return NextResponse.json({ client, ...bilanz });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unbekannter Fehler";
    console.error("[Angle-Bilanz] failed", id, message);
    return NextResponse.json({ error: "Angle-Bilanz konnte nicht gerechnet werden." }, { status: 502 });
  }
}
