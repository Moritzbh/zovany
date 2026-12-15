import { NextResponse } from "next/server";
import { speichereSpalten } from "@/services/creative-matrix-service";
import { fehlerAntwort, jsonBody, matrixZugriff } from "../zugriff";

/**
 * PUT /api/clients/[id]/creative-matrix/spalten
 * Body `{ version, spalten }` (SpaltenSpeichernSchema). version ist die zuletzt gelesene (0 = Standardspalten, noch nie
 * gespeichert). 200 MatrixKopf, 409 `{ error, aktuelleVersion }`, 400 bei ungültigen Spalten.
 */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const z = await matrixZugriff(req, id);
  if (z.error) return z.error;
  const body = await jsonBody(req);
  if (!body) return NextResponse.json({ error: "Kein gültiges JSON" }, { status: 400 });
  try {
    return NextResponse.json(await speichereSpalten(z.client.id, z.von, body));
  } catch (err) {
    return fehlerAntwort(err, "Spalten");
  }
}
