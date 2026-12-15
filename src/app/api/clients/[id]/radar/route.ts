import { NextResponse } from "next/server";
import { ladeRadar } from "@/services/radar-service";
import { fehlerAntwort, kundeDerAgentur } from "./_kunde";

export const maxDuration = 60;

/**
 * GET /api/clients/[id]/radar[?pruefen=1]
 * Übersicht: Wettbewerber, Anzeigen (Dauerläufer zuerst), Lücken zum Markenprofil, Stand der Ad Library
 * (frei oder gesperrt mit Schritten), ob KnightVision und Claude eingerichtet sind. `pruefen=1` fragt die
 * Ad Library neu an, statt den gemerkten Stand zu nehmen.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const k = await kundeDerAgentur(id, "GET");
  if ("error" in k) return k.error;
  try {
    const pruefen = new URL(req.url).searchParams.get("pruefen") === "1";
    return NextResponse.json(await ladeRadar(id, { pruefen }));
  } catch (err) {
    return fehlerAntwort(err, "Übersicht");
  }
}
