import { NextResponse } from "next/server";
import { aendereAngle, loescheAngle } from "@/services/angle-katalog-service";
import { kundeDerAgentur } from "../../../kampagnen-board/zugriff";
import { body, fehlerAntwort } from "../../antwort";
import { KatalogEingabeSchema } from "../../schema";

export const maxDuration = 60;

/** PUT /api/clients/[id]/angle-analyse/katalog/[eid]: ändern. Umbenennen zieht die Zuordnungen der Anzeigen mit. */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string; eid: string }> }) {
  const { id, eid } = await params;
  const k = await kundeDerAgentur(id, "PUT");
  if (k.error) return k.error;
  const b = await body(req, KatalogEingabeSchema);
  if (b.error) return b.error;
  try {
    return NextResponse.json(await aendereAngle(k.client.id, eid, b.daten));
  } catch (err) {
    return fehlerAntwort(err, "Katalog ändern");
  }
}

/** DELETE /api/clients/[id]/angle-analyse/katalog/[eid]: löschen, die Anzeigen stehen danach unter „Ohne Angle“. */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string; eid: string }> }) {
  const { id, eid } = await params;
  const k = await kundeDerAgentur(id, "DELETE");
  if (k.error) return k.error;
  try {
    await loescheAngle(k.client.id, eid);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return fehlerAntwort(err, "Katalog löschen");
  }
}
