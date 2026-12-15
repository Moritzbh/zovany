import { NextResponse } from "next/server";
import type { z } from "zod";
import { AngleAnalyseFehler } from "@/services/angle-analyse-service";

/** Fehler des Service als Antwort; alles andere als 500 mit Meldung. */
export function fehlerAntwort(err: unknown, bereich: string): NextResponse {
  if (err instanceof AngleAnalyseFehler) return NextResponse.json({ error: err.message }, { status: err.status });
  const message = err instanceof Error ? err.message : "Unbekannter Fehler";
  console.error(`[Angle-Analyse] ${bereich}`, message);
  return NextResponse.json({ error: message }, { status: 500 });
}

/** Liest und prüft den Body. Bei Fehler eine Antwort mit 400 und der ersten Meldung. */
export async function body<T>(req: Request, schema: z.ZodType<T>): Promise<{ daten: T; error?: never } | { daten?: never; error: NextResponse }> {
  const roh = await req.json().catch(() => null);
  const p = schema.safeParse(roh ?? {});
  if (p.success) return { daten: p.data };
  const erste = p.error.issues[0];
  const feld = erste?.path.join(".");
  return { error: NextResponse.json({ error: `Eingabe ungültig${feld ? ` (${feld})` : ""}: ${erste?.message ?? "bitte prüfen"}` }, { status: 400 }) };
}
