import { NextResponse } from "next/server";
import { merkeVorbild, type VorbildEingabe } from "@/services/kampagnen-board-service";
import { fehlerAntwort, kundeDerAgentur } from "../zugriff";

/**
 * POST /api/clients/[id]/kampagnen-board/vorbilder
 * Body: { url?, wettbewerbsAnzeigeId?, notiz?, bildId? }. Merkt eine Anzeige als Vorbild im Plan (Version +1).
 * Antwort { vorbild, version }; 201 wenn neu, 200 wenn dieselbe Anzeige schon gemerkt war.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const k = await kundeDerAgentur(id, "POST");
  if (k.error) return k.error;
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Body fehlt" }, { status: 400 });
  const s = (x: unknown) => (typeof x === "string" && x.trim() ? x.trim() : null);
  const eingabe: VorbildEingabe = { url: s(body.url), wettbewerbsAnzeigeId: s(body.wettbewerbsAnzeigeId), notiz: s(body.notiz), bildId: s(body.bildId) };
  try {
    const { vorbild, version, neu } = await merkeVorbild(k.client.id, k.userId, eingabe);
    return NextResponse.json({ vorbild, version }, { status: neu ? 201 : 200 });
  } catch (err) {
    return fehlerAntwort(err, "Vorbild");
  }
}
