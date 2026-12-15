import { NextResponse } from "next/server";
import { brandZugriff } from "@/lib/brand-zugriff";
import { SeitenFunnelFehler } from "@/services/seiten-funnel-service";
import { PosthogApiError } from "@/lib/posthog-api";

/** Angemeldet und Zugriff auf die Brand (lib/brand-zugriff); `methode` sperrt Schreiben für „ansehen“, `nurAgentur` Gäste ganz. */
export async function kundeDerAgentur(
  clientId: string,
  methode: string,
  opt: { nurAgentur?: boolean } = {},
): Promise<
  | { error: NextResponse; client?: never; userId?: never }
  | { error?: never; client: { id: string; name: string; agencyId: string }; userId: string | null }
> {
  const z = await brandZugriff(clientId, { methode, nurAgentur: opt.nurAgentur });
  if (z.error) return { error: z.error };
  return { client: z.client, userId: z.user.id };
}

/** Fehler des Seiten-Funnels als Antwort; PostHog-Fehler ohne Schlüssel; alles andere als 500. */
export function fehlerAntwort(err: unknown, bereich: string): NextResponse {
  if (err instanceof SeitenFunnelFehler) return NextResponse.json({ error: err.message }, { status: err.status });
  if (err instanceof PosthogApiError) {
    const status = err.status === 401 || err.status === 403 || err.status === 404 ? 400 : err.status === 429 ? 429 : 502;
    return NextResponse.json({ error: err.message }, { status });
  }
  const message = err instanceof Error ? err.message : "Unbekannter Fehler";
  console.error(`[Seiten-Funnel] ${bereich}`, message);
  return NextResponse.json({ error: message }, { status: 500 });
}
