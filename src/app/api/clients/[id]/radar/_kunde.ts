/**
 * Gemeinsame Hilfen der Radar-Routen: Kunde der eigenen Agentur prüfen, Fehler in Antworten übersetzen.
 * Kein Routen-Modul (Next.js wertet nur route.ts aus).
 */
import { NextResponse } from "next/server";
import { brandZugriff } from "@/lib/brand-zugriff";
import { ClaudeUnavailableError } from "@/lib/claude";
import { KnightVisionApiError, KnightVisionUnavailableError } from "@/lib/knightvision";
import { AdLibraryApiError, AdLibraryGesperrtError } from "@/lib/meta-ad-library";
import { RadarFehler } from "@/services/radar-service";

export type KundeErgebnis = { error: NextResponse } | { client: { id: string; name: string; agencyId: string }; userId: string };

/** Zugriff auf die Brand über lib/brand-zugriff (eigene Agentur oder Freigabe); `methode` sperrt Schreiben für „ansehen“ */
export async function kundeDerAgentur(clientId: string, methode: string, opt: { nurAgentur?: boolean } = {}): Promise<KundeErgebnis> {
  const z = await brandZugriff(clientId, { methode, nurAgentur: opt.nurAgentur });
  if (z.error) return { error: z.error };
  return { client: z.client, userId: z.user.id };
}

export function fehlerAntwort(err: unknown, wo: string): NextResponse {
  if (err instanceof RadarFehler) return NextResponse.json({ error: err.message }, { status: err.status });
  if (err instanceof KnightVisionUnavailableError) return NextResponse.json({ error: err.message }, { status: 409 });
  if (err instanceof KnightVisionApiError) return NextResponse.json({ error: err.message }, { status: err.status === 402 ? 402 : 502 });
  if (err instanceof AdLibraryGesperrtError) return NextResponse.json({ error: err.message, gesperrt: true }, { status: 409 });
  if (err instanceof AdLibraryApiError) return NextResponse.json({ error: err.message }, { status: 502 });
  if (err instanceof ClaudeUnavailableError) return NextResponse.json({ error: err.message }, { status: 409 });
  const message = err instanceof Error ? err.message : "Unbekannter Fehler";
  console.error(`[Radar] ${wo} fehlgeschlagen`, message);
  return NextResponse.json({ error: message }, { status: 502 });
}

export async function jsonBody<T>(req: Request): Promise<Partial<T>> {
  const b = (await req.json().catch(() => null)) as unknown;
  return b && typeof b === "object" ? (b as Partial<T>) : {};
}
