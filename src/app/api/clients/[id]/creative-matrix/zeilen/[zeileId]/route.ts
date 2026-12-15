import { NextResponse } from "next/server";
import { aendereZeile, loescheZeile } from "@/services/creative-matrix-service";
import { fehlerAntwort, jsonBody, matrixZugriff } from "../../zugriff";

type Ctx = { params: Promise<{ id: string; zeileId: string }> };

/**
 * PATCH /api/clients/[id]/creative-matrix/zeilen/[zeileId]
 * Body wie beim Anlegen, alles optional; werte werden zusammengeführt (null leert eine Zelle). 200 `{ zeile }`.
 */
export async function PATCH(req: Request, { params }: Ctx) {
  const { id, zeileId } = await params;
  const z = await matrixZugriff(req, id);
  if (z.error) return z.error;
  const body = await jsonBody(req);
  if (!body) return NextResponse.json({ error: "Kein gültiges JSON" }, { status: 400 });
  try {
    return NextResponse.json({ zeile: await aendereZeile(z.client.id, zeileId, z.von, body) });
  } catch (err) {
    return fehlerAntwort(err, "Zeile ändern");
  }
}

/** DELETE …/zeilen/[zeileId]: 200 `{ ok: true }`, 404 wenn es die Zeile nicht gibt. */
export async function DELETE(req: Request, { params }: Ctx) {
  const { id, zeileId } = await params;
  const z = await matrixZugriff(req, id);
  if (z.error) return z.error;
  try {
    await loescheZeile(z.client.id, zeileId);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return fehlerAntwort(err, "Zeile löschen");
  }
}
