import { NextResponse } from "next/server";
import { aendereAnzeige, loescheAnzeige } from "@/services/radar-service";
import { fehlerAntwort, jsonBody, kundeDerAgentur } from "../../_kunde";

/** PATCH /api/clients/[id]/radar/anzeigen/[aid]  Body { seit?: JJJJ-MM-TT | null, wettbewerberId?, angle?, hook?, format?, aktiv? } */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string; aid: string }> }) {
  const { id, aid } = await params;
  const k = await kundeDerAgentur(id, "PATCH");
  if ("error" in k) return k.error;
  const b = await jsonBody<{ seit: string | null; wettbewerberId: string; angle: string | null; hook: string | null; format: string | null; aktiv: boolean }>(req);
  const str = (x: unknown) => (typeof x === "string" || x === null ? (x as string | null) : undefined);
  try {
    const a = await aendereAnzeige(id, aid, {
      seit: str(b.seit),
      wettbewerberId: typeof b.wettbewerberId === "string" && b.wettbewerberId ? b.wettbewerberId : undefined,
      angle: str(b.angle),
      hook: str(b.hook),
      format: str(b.format),
      aktiv: typeof b.aktiv === "boolean" ? b.aktiv : undefined,
    });
    return NextResponse.json({ anzeige: a, message: "Gespeichert" });
  } catch (err) {
    return fehlerAntwort(err, "Anzeige ändern");
  }
}

/** DELETE /api/clients/[id]/radar/anzeigen/[aid] */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string; aid: string }> }) {
  const { id, aid } = await params;
  const k = await kundeDerAgentur(id, "DELETE");
  if ("error" in k) return k.error;
  try {
    await loescheAnzeige(id, aid);
    return NextResponse.json({ message: "Anzeige entfernt" });
  } catch (err) {
    return fehlerAntwort(err, "Anzeige löschen");
  }
}
