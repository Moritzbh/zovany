import { NextResponse } from "next/server";
import { alsVorschlag } from "@/services/radar-service";
import { fehlerAntwort, kundeDerAgentur } from "../../../_kunde";

/** POST /api/clients/[id]/radar/anzeigen/[aid]/vorschlag: Anzeige als Angle-Vorschlag in den Morgenbrief übernehmen. */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string; aid: string }> }) {
  const { id, aid } = await params;
  const k = await kundeDerAgentur(id, "POST");
  if ("error" in k) return k.error;
  try {
    const v = await alsVorschlag(id, aid, k.userId);
    return NextResponse.json({ ...v, message: v.neu ? "Als Vorschlag im Morgenbrief" : "Steht schon als offener Vorschlag im Morgenbrief" }, { status: v.neu ? 201 : 200 });
  } catch (err) {
    return fehlerAntwort(err, "Als Vorschlag");
  }
}
