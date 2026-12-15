import { NextResponse } from "next/server";
import { findeKandidaten } from "@/services/radar-service";
import { fehlerAntwort, kundeDerAgentur } from "../_kunde";

export const maxDuration = 120;

/**
 * GET /api/clients/[id]/radar/kandidaten[?begriffe=a,b]
 * Seiten, die im Kundenland in der Nische werben, sortiert nach lange laufenden Anzeigen. Legt nichts an.
 * Ohne `begriffe` kommen die Suchbegriffe aus dem Markenprofil.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const k = await kundeDerAgentur(id, "GET");
  if ("error" in k) return k.error;
  const roh = new URL(req.url).searchParams.get("begriffe");
  const begriffe = roh ? roh.split(",").map((b) => b.trim()).filter(Boolean).slice(0, 5) : undefined;
  try {
    return NextResponse.json(await findeKandidaten(id, { begriffe }));
  } catch (err) {
    return fehlerAntwort(err, "Kandidaten");
  }
}
