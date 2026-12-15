import { NextResponse } from "next/server";
import { brandZugriff } from "@/lib/brand-zugriff";
import { setzeAngleManuell } from "@/services/angle-einordnung";

/**
 * PUT /api/clients/[id]/angles/[adId]  Body { angle, hook?, format? }
 * Der Mensch setzt den Angle einer Anzeige (Quelle manuell). Überschreibt Vorschlag und Claude, wird selbst nie
 * automatisch überschrieben. Angles, die wie ein Name aus dem Markenprofil lauten, werden auf diesen Namen gebracht.
 */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string; adId: string }> }) {
  const { id, adId } = await params;
  const z = await brandZugriff(id, { methode: "PUT" });
  if (z.error) return z.error;
  if (!/^\d{5,32}$/.test(adId)) return NextResponse.json({ error: "adId ist keine Meta-Anzeigen-ID" }, { status: 400 });
  const body = (await req.json().catch(() => ({}))) as { angle?: unknown; hook?: unknown; format?: unknown };
  if (typeof body.angle !== "string" || !body.angle.trim()) return NextResponse.json({ error: "angle fehlt" }, { status: 400 });
  if (body.angle.length > 120) return NextResponse.json({ error: "angle ist zu lang (höchstens 120 Zeichen)" }, { status: 400 });
  const zeile = await setzeAngleManuell(id, adId, {
    angle: body.angle,
    hook: body.hook === undefined ? undefined : typeof body.hook === "string" ? body.hook : null,
    format: body.format === undefined ? undefined : typeof body.format === "string" ? body.format : null,
  });
  return NextResponse.json({ angle: zeile, message: "Angle gespeichert" });
}
