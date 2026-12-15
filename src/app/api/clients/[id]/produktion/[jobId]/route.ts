import { NextResponse } from "next/server";
import { brandZugriff } from "@/lib/brand-zugriff";
import { aktualisiereJob, ProduktionsFehler } from "@/services/produktion-service";

export const maxDuration = 60;

/**
 * GET /api/clients/[id]/produktion/[jobId]
 * Stand eines Auftrags. Läuft er noch, wird der Anbieter gefragt (KnightVision `video-status`, bei Bildern das
 * Creative, das der NanoBanana-Webhook befüllt). Fertige Videos werden nach Vercel Blob kopiert und ans Creative
 * gehängt; ein wartendes Video startet, sobald sein Startbild da ist. Nichts wird wiederholt.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; jobId: string }> }) {
  const { id, jobId } = await params;
  const z = await brandZugriff(id, { methode: "GET", nurAgentur: true });
  if (z.error) return z.error;
  try {
    return NextResponse.json({ job: await aktualisiereJob(id, jobId) });
  } catch (err) {
    if (err instanceof ProduktionsFehler) return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    const message = err instanceof Error ? err.message : "Unbekannter Fehler";
    console.error("[Produktion] Status", jobId, message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
