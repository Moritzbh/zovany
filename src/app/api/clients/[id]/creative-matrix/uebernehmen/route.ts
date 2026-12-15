import { NextResponse } from "next/server";
import { uebernehmeAusKonto } from "@/services/creative-matrix-service";
import { fuelleMitRegeln } from "@/services/creative-matrix-auto";
import { fehlerAntwort, jsonBody, matrixZugriff } from "../zugriff";

/**
 * POST /api/clients/[id]/creative-matrix/uebernehmen
 * Body `{ seit?: "JJJJ-MM-TT", nurMitSpend?: boolean }` (optional). Legt für importierte Meta-Anzeigen ohne Zeile eine an
 * (höchstens 300) und setzt ohne KI Plattform, Format, Angle, Hook, Angebot und Funnel-Stufe. 200
 * `{ angelegt, uebersprungen, regelFelder }`. Liest nur die Datenbank, nie Meta.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const z = await matrixZugriff(req, id);
  if (z.error) return z.error;
  const body = (await jsonBody(req)) ?? {};
  try {
    const r = await uebernehmeAusKonto(z.client.id, z.von, body);
    const regelFelder = r.zeilen.length ? await fuelleMitRegeln(z.client.id, z.von, r.zeilen.map((x) => x.id)) : 0;
    return NextResponse.json({ angelegt: r.angelegt, uebersprungen: r.uebersprungen, regelFelder, zeilenIds: r.zeilen.map((x) => x.id) });
  } catch (err) {
    return fehlerAntwort(err, "Übernehmen");
  }
}
