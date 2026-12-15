import { NextResponse } from "next/server";
import { ordneWettbewerbsAnzeigenEin } from "@/services/radar-service";
import { fehlerAntwort, jsonBody, kundeDerAgentur } from "../_kunde";

export const maxDuration = 300;

/** POST /api/clients/[id]/radar/einordnen  Body { anzeigeIds?: string[], neu?: boolean, max?: number }: Angle, Hook, Format durch Claude. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const k = await kundeDerAgentur(id, "POST", { nurAgentur: true });
  if ("error" in k) return k.error;
  const b = await jsonBody<{ anzeigeIds: string[]; neu: boolean; max: number }>(req);
  try {
    const e = await ordneWettbewerbsAnzeigenEin(id, {
      anzeigeIds: Array.isArray(b.anzeigeIds) ? b.anzeigeIds.filter((x): x is string => typeof x === "string").slice(0, 50) : undefined,
      neu: b.neu === true,
      max: typeof b.max === "number" ? Math.min(Math.max(1, b.max), 60) : undefined,
    });
    if (e.grund === "kein_claude") return NextResponse.json({ ...e, error: "Claude ist nicht eingerichtet. Schlüssel unter Einstellungen, eigene Schlüssel, hinterlegen." }, { status: 409 });
    if (e.grund === "fehler") return NextResponse.json({ ...e, error: e.fehler }, { status: 502 });
    return NextResponse.json({ ...e, message: e.eingeordnet ? `${e.eingeordnet} Anzeigen eingeordnet` : "Nichts einzuordnen" });
  } catch (err) {
    return fehlerAntwort(err, "Einordnen");
  }
}
