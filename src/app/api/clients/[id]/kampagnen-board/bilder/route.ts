import { NextResponse } from "next/server";
import { BILD_MAX_BYTES, speichereBild } from "@/services/kampagnen-board-service";
import { fehlerAntwort, kundeDerAgentur } from "../zugriff";

/**
 * POST /api/clients/[id]/kampagnen-board/bilder (multipart/form-data, Feld `datei`)
 * JPEG, PNG, WebP oder GIF bis 2 MB. Antwort { bildId, url }.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const k = await kundeDerAgentur(id, "POST");
  if (k.error) return k.error;
  const laenge = Number(req.headers.get("content-length") ?? "0");
  if (laenge > BILD_MAX_BYTES + 64 * 1024) return NextResponse.json({ error: "Das Bild ist größer als 2 MB." }, { status: 413 });
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "Erwartet multipart/form-data mit dem Feld datei" }, { status: 400 });
  }
  const datei = form.get("datei");
  if (!datei || typeof datei === "string") return NextResponse.json({ error: "Feld datei fehlt" }, { status: 400 });
  try {
    const daten = Buffer.from(await datei.arrayBuffer());
    return NextResponse.json(await speichereBild(k.client.id, { daten, mime: datei.type, name: datei.name }), { status: 201 });
  } catch (err) {
    return fehlerAntwort(err, "Bild speichern");
  }
}
