import { NextResponse } from "next/server";
import { aendereWettbewerber, loescheWettbewerber } from "@/services/radar-service";
import { fehlerAntwort, jsonBody, kundeDerAgentur } from "../../_kunde";

/** PATCH /api/clients/[id]/radar/wettbewerber/[wid]  Body { name?, pageId?, pageUrl?, notiz?, aktiv? } */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string; wid: string }> }) {
  const { id, wid } = await params;
  const k = await kundeDerAgentur(id, "PATCH");
  if ("error" in k) return k.error;
  const b = await jsonBody<{ name: string; pageId: string | null; pageUrl: string | null; notiz: string | null; aktiv: boolean }>(req);
  const str = (x: unknown) => (typeof x === "string" || x === null ? (x as string | null) : undefined);
  try {
    const w = await aendereWettbewerber(id, wid, {
      name: typeof b.name === "string" ? b.name : undefined,
      pageId: str(b.pageId),
      pageUrl: str(b.pageUrl),
      notiz: str(b.notiz),
      aktiv: typeof b.aktiv === "boolean" ? b.aktiv : undefined,
    });
    return NextResponse.json({ wettbewerber: w, message: "Gespeichert" });
  } catch (err) {
    return fehlerAntwort(err, "Wettbewerber ändern");
  }
}

/** DELETE /api/clients/[id]/radar/wettbewerber/[wid]: Wettbewerber samt seinen Anzeigen löschen. */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string; wid: string }> }) {
  const { id, wid } = await params;
  const k = await kundeDerAgentur(id, "DELETE");
  if ("error" in k) return k.error;
  try {
    await loescheWettbewerber(id, wid);
    return NextResponse.json({ message: "Wettbewerber gelöscht" });
  } catch (err) {
    return fehlerAntwort(err, "Wettbewerber löschen");
  }
}
