import { NextResponse } from "next/server";
import { nimmScreenshotAuf } from "@/services/funnel-screenshot-service";
import type { ScreenshotAntwort } from "@/types/kampagnen-board";
import { fehlerAntwort, kundeDerAgentur } from "../../zugriff";

/** Laden, Durchscrollen und Aufnehmen einer langen Seite dauern 20 bis 60 s, auf Vercel kommt der Start von Chromium dazu. */
export const maxDuration = 120;

/**
 * POST /api/clients/[id]/kampagnen-board/funnel/screenshot, Body { url }.
 * Handy-Screenshot (390 px, Pixeldichte 2) einer Zielseite, die bei diesem Kunden als Zielseite einer Anzeige oder als
 * Funnel-Schritt vorkommt; nur https, kein Warenkorb oder Checkout. Ältere Screenshots derselben Zielseite werden ersetzt.
 * Antwort 201 `ScreenshotAntwort` { bildId, url, stand }; 400 bei unzulässiger Seite, 502 wenn die Seite nicht lädt.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const k = await kundeDerAgentur(id, "POST");
  if (k.error) return k.error;
  const body = (await req.json().catch(() => null)) as { url?: unknown } | null;
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Body fehlt" }, { status: 400 });
  try {
    const r = await nimmScreenshotAuf(k.client.id, body.url);
    const antwort: ScreenshotAntwort = { bildId: r.bildId, url: r.url, stand: r.stand };
    return NextResponse.json(antwort, { status: 201 });
  } catch (err) {
    return fehlerAntwort(err, "Funnel-Screenshot");
  }
}
