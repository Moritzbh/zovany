import { NextResponse } from "next/server";
import { ANALYSE_WARNUNG, analyseVoranschlag, analysiereWettbewerbsAnzeige } from "@/services/radar-service";
import { fehlerAntwort, jsonBody, kundeDerAgentur } from "../../../_kunde";

export const maxDuration = 60;

/** GET /api/clients/[id]/radar/anzeigen/[aid]/analyse: Kostenvoranschlag aus dem Live-Preis von KnightVision (kostenlos). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; aid: string }> }) {
  const { id } = await params;
  const k = await kundeDerAgentur(id, "GET", { nurAgentur: true });
  if ("error" in k) return k.error;
  try {
    return NextResponse.json({ ...(await analyseVoranschlag(id)), warnung: ANALYSE_WARNUNG });
  } catch (err) {
    return fehlerAntwort(err, "Kostenvoranschlag");
  }
}

/**
 * POST /api/clients/[id]/radar/anzeigen/[aid]/analyse  Body { bestaetigteCredits: number, erneut?: boolean }
 * Startet die KnightVision-Analyse. Kostet Credits. Nur, wenn die bestätigten Credits mindestens den aktuellen Preis decken.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string; aid: string }> }) {
  const { id, aid } = await params;
  const k = await kundeDerAgentur(id, "POST", { nurAgentur: true });
  if ("error" in k) return k.error;
  const b = await jsonBody<{ bestaetigteCredits: number; erneut: boolean }>(req);
  if (typeof b.bestaetigteCredits !== "number" || !Number.isFinite(b.bestaetigteCredits)) {
    return NextResponse.json({ error: "Bitte die Kosten bestätigen (bestaetigteCredits fehlt)." }, { status: 400 });
  }
  try {
    const s = await analysiereWettbewerbsAnzeige(id, aid, k.userId || "unbekannt", { bestaetigteCredits: b.bestaetigteCredits, erneut: b.erneut === true });
    return NextResponse.json({ ...s, message: s.meldung ?? `Analyse gestartet (${s.credits ?? "?"} Credits)` }, { status: 202 });
  } catch (err) {
    return fehlerAntwort(err, "Analyse starten");
  }
}
