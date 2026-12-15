import { NextResponse } from "next/server";
import { baueMatrix } from "@/services/creative-matrix-service";
import { fehlerAntwort, matrixZugriff } from "./zugriff";

/**
 * GET /api/clients/[id]/creative-matrix
 * Spalten, alle Zeilen (neueste zuerst, mit lesbaren Werten, verknüpfter Anzeige und Spend-Anteil 28 Tage) und die
 * Auswertung je Auswahlspalte. Sitzung oder API-Schlüssel.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const z = await matrixZugriff(req, id);
  if (z.error) return z.error;
  try {
    return NextResponse.json(await baueMatrix(z.client.id));
  } catch (err) {
    return fehlerAntwort(err, "Matrix");
  }
}
