import { NextResponse } from "next/server";
import { BOARD_ZEITRAEUME, baueBoard, type BoardZeitraum } from "@/services/kampagnen-board-service";
import { fehlerAntwort, kundeDerAgentur } from "./zugriff";

export const maxDuration = 60;

/**
 * GET /api/clients/[id]/kampagnen-board?zeitraum=7|28|seit_start
 * Plan und Werbekonto abgeglichen (BoardAnsicht). Liest nur aus der Datenbank, nie von Meta.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const k = await kundeDerAgentur(id, "GET");
  if (k.error) return k.error;
  const roh = new URL(req.url).searchParams.get("zeitraum") ?? "7";
  if (!(BOARD_ZEITRAEUME as readonly string[]).includes(roh)) {
    return NextResponse.json({ error: "zeitraum muss 7, 28 oder seit_start sein" }, { status: 400 });
  }
  try {
    return NextResponse.json(await baueBoard(k.client.id, { zeitraum: roh as BoardZeitraum }));
  } catch (err) {
    return fehlerAntwort(err, "Board");
  }
}
