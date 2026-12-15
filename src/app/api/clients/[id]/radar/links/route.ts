import { NextResponse } from "next/server";
import { fuegeLinksEin } from "@/services/radar-service";
import { fehlerAntwort, jsonBody, kundeDerAgentur } from "../_kunde";

export const maxDuration = 120;

/**
 * POST /api/clients/[id]/radar/links
 * Body { text: eingefügte Links oder IDs (auch viele), wettbewerberId?, neuerWettbewerber?, seit?: JJJJ-MM-TT }
 * Geht immer, auch ohne Ad-Library-Zugang.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const k = await kundeDerAgentur(id, "POST");
  if ("error" in k) return k.error;
  const b = await jsonBody<{ text: string; wettbewerberId: string; neuerWettbewerber: string; seit: string }>(req);
  if (typeof b.text !== "string" || !b.text.trim()) return NextResponse.json({ error: "Bitte Links einfügen." }, { status: 400 });
  try {
    const e = await fuegeLinksEin(id, {
      text: b.text.slice(0, 20_000),
      wettbewerberId: typeof b.wettbewerberId === "string" && b.wettbewerberId ? b.wettbewerberId : null,
      neuerWettbewerber: typeof b.neuerWettbewerber === "string" ? b.neuerWettbewerber : null,
      seit: typeof b.seit === "string" && b.seit ? b.seit : null,
    });
    const message = `${e.angelegt} neu, ${e.vorhanden} schon bekannt${e.details ? `, ${e.details} mit Details aus der Ad Library` : ""}`;
    return NextResponse.json({ ...e, message });
  } catch (err) {
    return fehlerAntwort(err, "Links einfügen");
  }
}
