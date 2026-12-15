import { NextResponse } from "next/server";
import { legeZeilenAn } from "@/services/creative-matrix-service";
import { fehlerAntwort, jsonBody, matrixZugriff } from "../zugriff";

/**
 * POST /api/clients/[id]/creative-matrix/zeilen
 * Body `{ zeilen: [{ titel?, monat?, adId?, kennung?, notiz?, werte? }], optionenErgaenzen? }`. werte: Spalten-ID oder
 * -Name → Options-ID oder -Name | Text | Zahl. 201 `{ zeilen }`; 400 mit erlaubten Werten; 404 unbekannte Anzeige;
 * 409 Anzeige hat schon eine Zeile.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const z = await matrixZugriff(req, id);
  if (z.error) return z.error;
  const body = await jsonBody(req);
  if (!body) return NextResponse.json({ error: "Kein gültiges JSON" }, { status: 400 });
  try {
    return NextResponse.json({ zeilen: await legeZeilenAn(z.client.id, z.von, body) }, { status: 201 });
  } catch (err) {
    return fehlerAntwort(err, "Zeilen anlegen");
  }
}
