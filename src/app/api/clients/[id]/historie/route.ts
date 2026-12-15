import { NextResponse } from "next/server";
import { HistorieFehler, historieQuartal, seitenBilder } from "@/services/historie-service";
import { standardQuartal } from "@/types/historie";
import { kundeDerAgentur } from "../kampagnen-board/zugriff";

export const maxDuration = 60;

/**
 * GET /api/clients/[id]/historie?quartal=2025-Q4[&neu=1]
 * Auswertung eines abgeschlossenen Quartals, live aus Meta gelesen (nur GET, ändert nichts am Konto).
 * Dazu die gespeicherten Screenshots der Zielseiten (`seitenBilder`), frisch aus der Datenbank, nicht zwischengespeichert.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const k = await kundeDerAgentur(id, "GET");
  if (k.error) return k.error;
  const sp = new URL(req.url).searchParams;
  const quartal = sp.get("quartal") ?? standardQuartal();
  try {
    const auswertung = await historieQuartal(k.client.id, quartal, sp.get("neu") === "1");
    const bilder = await seitenBilder(k.client.id, auswertung.topAnzeigen).catch(() => ({}));
    return NextResponse.json({ ...auswertung, seitenBilder: bilder });
  } catch (err) {
    if (err instanceof HistorieFehler) return NextResponse.json({ error: err.message }, { status: err.status });
    const message = err instanceof Error ? err.message : "Unbekannter Fehler";
    console.error("[Historie]", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
