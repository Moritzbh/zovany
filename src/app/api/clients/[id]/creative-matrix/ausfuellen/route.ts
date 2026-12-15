import { NextResponse } from "next/server";
import { fuelleAus } from "@/services/creative-matrix-auto";
import { fehlerAntwort, jsonBody, matrixZugriff } from "../zugriff";

export const maxDuration = 300;

/**
 * POST /api/clients/[id]/creative-matrix/ausfuellen
 * Body `{ zeilenIds?, erneut? }` (optional). Füllt leere Zellen: zuerst Regeln ohne KI, dann Claude für bis zu 24
 * Zeilen, die noch nicht automatisch ausgefüllt wurden. Überschreibt nie, was ein Mensch gesetzt hat.
 * Nur Agentur: Claude läuft auf Kosten der Agentur, der die Brand gehört.
 * 200 AusfuellenErgebnis `{ regelFelder, kiZeilen, kiFelder, offen, grund?, kostenCents? }`; bei `offen > 0` erneut aufrufen.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const z = await matrixZugriff(req, id, { nurAgentur: true });
  if (z.error) return z.error;
  const body = (await jsonBody(req)) ?? {};
  try {
    return NextResponse.json(await fuelleAus(z.client.id, z.von, body));
  } catch (err) {
    return fehlerAntwort(err, "Ausfüllen");
  }
}
