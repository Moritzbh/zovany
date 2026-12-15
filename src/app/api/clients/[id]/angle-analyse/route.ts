import { NextResponse } from "next/server";
import { angleAnalyse } from "@/services/angle-analyse-service";
import { ANALYSE_ZEITRAEUME } from "@/types/angle-analyse";
import { kundeDerAgentur } from "../kampagnen-board/zugriff";
import { fehlerAntwort } from "./antwort";

export const maxDuration = 60;

/**
 * GET /api/clients/[id]/angle-analyse?tage=7|14|30|90[&neu=1]
 * Welcher Angle trägt im Zeitraum. Meta wird live gelesen (nur GET), eine Stunde zwischengespeichert, `neu=1` umgeht das.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const k = await kundeDerAgentur(id, "GET");
  if (k.error) return k.error;
  const sp = new URL(req.url).searchParams;
  const tage = Number(sp.get("tage") ?? 30);
  if (!(ANALYSE_ZEITRAEUME as readonly number[]).includes(tage)) {
    return NextResponse.json({ error: `Zeitraum muss ${ANALYSE_ZEITRAEUME.join(", ")} Tage sein.` }, { status: 400 });
  }
  try {
    return NextResponse.json(await angleAnalyse(k.client.id, tage, sp.get("neu") === "1"));
  } catch (err) {
    return fehlerAntwort(err, "Analyse");
  }
}
