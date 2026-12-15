import { NextResponse } from "next/server";
import { ladeKatalog, legeAngleAn } from "@/services/angle-katalog-service";
import { kundeDerAgentur } from "../../kampagnen-board/zugriff";
import { body, fehlerAntwort } from "../antwort";
import { KatalogEingabeSchema } from "../schema";

export const maxDuration = 60;

/** GET /api/clients/[id]/angle-analyse/katalog → { katalog } mit Anzahl zugeordneter Anzeigen je Angle. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const k = await kundeDerAgentur(id, "GET");
  if (k.error) return k.error;
  try {
    return NextResponse.json({ katalog: await ladeKatalog(k.client.id) });
  } catch (err) {
    return fehlerAntwort(err, "Katalog lesen");
  }
}

/** POST /api/clients/[id]/angle-analyse/katalog: neuen Angle anlegen. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const k = await kundeDerAgentur(id, "POST");
  if (k.error) return k.error;
  const b = await body(req, KatalogEingabeSchema);
  if (b.error) return b.error;
  try {
    return NextResponse.json(await legeAngleAn(k.client.id, b.daten), { status: 201 });
  } catch (err) {
    return fehlerAntwort(err, "Katalog anlegen");
  }
}
