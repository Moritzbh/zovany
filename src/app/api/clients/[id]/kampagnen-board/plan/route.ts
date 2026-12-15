import { NextResponse } from "next/server";
import { speicherePlan } from "@/services/kampagnen-board-service";
import type { PlanSpeichernAnfrage } from "@/types/kampagnen-board";
import { fehlerAntwort, kundeDerAgentur } from "../zugriff";

/** Obergrenze für ein Plan-Dokument (JSON); Bilder liegen getrennt in BoardBild. */
const MAX_ZEICHEN = 2_000_000;

/**
 * PUT /api/clients/[id]/kampagnen-board/plan
 * Body: { version, dokument } (PlanSpeichernAnfrage). version ist die zuletzt gelesene, 0 wenn es noch keinen Plan gibt.
 * 200 { version } oder 409 { error, aktuelleVersion }, 400 bei ungültigem Dokument.
 */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const k = await kundeDerAgentur(id, "PUT");
  if (k.error) return k.error;
  const text = await req.text();
  if (text.length > MAX_ZEICHEN) return NextResponse.json({ error: "Der Plan ist zu groß." }, { status: 413 });
  let body: Partial<PlanSpeichernAnfrage> | null = null;
  try {
    body = JSON.parse(text) as Partial<PlanSpeichernAnfrage>;
  } catch {
    return NextResponse.json({ error: "Kein gültiges JSON" }, { status: 400 });
  }
  if (!body || typeof body.version !== "number" || !Number.isInteger(body.version) || body.version < 0) {
    return NextResponse.json({ error: "version fehlt oder ist ungültig" }, { status: 400 });
  }
  if (!body.dokument || typeof body.dokument !== "object") return NextResponse.json({ error: "dokument fehlt" }, { status: 400 });
  try {
    return NextResponse.json(await speicherePlan(k.client.id, body.version, body.dokument, k.userId));
  } catch (err) {
    return fehlerAntwort(err, "Plan speichern");
  }
}
