import { NextResponse } from "next/server";
import { brandZugriff } from "@/lib/brand-zugriff";
import { BoardFehler, PlanKonflikt } from "@/services/kampagnen-board-service";

/**
 * Angemeldet und Zugriff auf die Brand (eigene Agentur oder Brand-Freigabe, siehe lib/brand-zugriff). `methode` ist die
 * HTTP-Methode: schreibende Anfragen sind für die Rolle „ansehen“ gesperrt. `nurAgentur` sperrt Gäste ganz aus.
 */
export async function kundeDerAgentur(
  clientId: string,
  methode: string,
  opt: { nurAgentur?: boolean } = {},
): Promise<{ error: NextResponse; client?: never; userId?: never } | { error?: never; client: { id: string; name: string }; userId: string | null }> {
  const z = await brandZugriff(clientId, { methode, nurAgentur: opt.nurAgentur });
  if (z.error) return { error: z.error };
  return { client: { id: z.client.id, name: z.client.name }, userId: z.user.id };
}

/** Fehler des Board-Service als Antwort; alles andere als 500 mit Meldung. */
export function fehlerAntwort(err: unknown, bereich: string): NextResponse {
  if (err instanceof PlanKonflikt) return NextResponse.json({ error: err.message, aktuelleVersion: err.aktuelleVersion }, { status: 409 });
  if (err instanceof BoardFehler) return NextResponse.json({ error: err.message }, { status: err.status });
  const message = err instanceof Error ? err.message : "Unbekannter Fehler";
  console.error(`[Kampagnen-Board] ${bereich}`, message);
  return NextResponse.json({ error: message }, { status: 500 });
}
