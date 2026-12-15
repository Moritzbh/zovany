import { NextResponse } from "next/server";
import { aktualisiereRadar, ordneWettbewerbsAnzeigenEin } from "@/services/radar-service";
import { fehlerAntwort, jsonBody, kundeDerAgentur } from "../_kunde";

export const maxDuration = 300;

/**
 * POST /api/clients/[id]/radar/aktualisieren  Body { einordnen?: boolean } (Standard true)
 * Holt die aktiven Anzeigen der Wettbewerber aus der Ad Library und ordnet neue ein (Claude, wenn eingerichtet).
 * Startet nie eine KnightVision-Analyse.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const k = await kundeDerAgentur(id, "POST", { nurAgentur: true });
  if ("error" in k) return k.error;
  const b = await jsonBody<{ einordnen: boolean }>(req);
  try {
    const a = await aktualisiereRadar(id);
    const e = b.einordnen === false ? null : await ordneWettbewerbsAnzeigenEin(id);
    const message = a.gesperrt
      ? "Ad Library gesperrt: nichts abgerufen, Laufzeiten fortgeschrieben."
      : `${a.wettbewerber} Wettbewerber abgefragt, ${a.neu} neue Anzeigen, ${a.aktiv} aktiv${e?.eingeordnet ? `, ${e.eingeordnet} eingeordnet` : ""}.`;
    return NextResponse.json({ aktualisierung: a, einordnung: e, message });
  } catch (err) {
    return fehlerAntwort(err, "Aktualisieren");
  }
}
