import { NextResponse } from "next/server";
import { nimmSeiteAuf } from "@/services/seiten-aufnahme-service";
import type { AufnahmeAntwort } from "@/types/seiten-analyse";
import { fehlerAntwort, kundeDerAgentur } from "../../kampagnen-board/zugriff";

/** Laden, Durchscrollen und Aufnehmen einer langen Seite dauern 20 bis 60 s, auf Vercel kommt der Start von Chromium dazu. */
export const maxDuration = 120;

/**
 * POST /api/clients/[id]/seiten-analyse/aufnahme, Body { seite, erzwingen? }.
 * Nimmt Screenshot und Seitenkarte der Zielseite auf, wenn sie fehlen, älter als 7 Tage sind oder vor der letzten
 * Änderung der Seite liegen; mit `erzwingen: true` immer. Je Seite läuft nur ein Lauf: läuft schon einer, kommt 202
 * mit `zustand: "laeuft"`. Antwort `AufnahmeAntwort`. Nur mit Sitzung (schreibt), nicht mit API-Schlüssel.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const k = await kundeDerAgentur(id, "POST");
  if (k.error) return k.error;
  const body = (await req.json().catch(() => null)) as { seite?: unknown; erzwingen?: unknown } | null;
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Body fehlt" }, { status: 400 });
  try {
    const r = await nimmSeiteAuf(k.client.id, body.seite, { erzwingen: body.erzwingen === true });
    const antwort: AufnahmeAntwort = { zustand: r.zustand, screenshot: r.screenshot, abschnitte: r.abschnitte };
    return NextResponse.json(antwort, { status: r.zustand === "fertig" ? 201 : r.zustand === "laeuft" ? 202 : 200 });
  } catch (err) {
    return fehlerAntwort(err, "Seiten-Aufnahme");
  }
}
