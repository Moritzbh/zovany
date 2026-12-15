import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { pruefeBearer } from "@/lib/api-schluessel";
import { brandZugriff } from "@/lib/brand-zugriff";
import { MatrixFehler, SpaltenKonflikt } from "@/services/creative-matrix-service";

/**
 * Zugriff auf die Creative-Matrix: entweder angemeldet (Sitzung, über lib/brand-zugriff: eigene Agentur oder
 * Brand-Freigabe, schreibende Methoden für „ansehen“ gesperrt) oder mit API-Schlüssel (`Authorization: Bearer zv_…`,
 * Recht `creative-matrix`, der Kunde muss zur Agentur des Schlüssels gehören). `von` steht als Bearbeiter an jeder
 * Änderung (bei Schlüsseln „API · <Name>“). `nurAgentur` sperrt Gäste aus (z. B. Ausfüllen mit Claude auf Kosten der Agentur).
 */
export async function matrixZugriff(
  req: Request,
  clientId: string,
  opt: { nurAgentur?: boolean } = {},
): Promise<{ error: NextResponse; client?: never; von?: never } | { error?: never; client: { id: string; name: string }; von: string }> {
  const b = await pruefeBearer(req, "creative-matrix");
  if (b.art === "ungueltig") return { error: NextResponse.json({ error: "API-Schlüssel ungültig, widerrufen oder ohne Recht creative-matrix" }, { status: 401 }) };
  if (b.art === "ok") {
    const client = await prisma.client.findFirst({ where: { id: clientId, agencyId: b.agencyId }, select: { id: true, name: true } });
    if (!client) return { error: NextResponse.json({ error: "Kunde nicht gefunden oder kein Zugriff" }, { status: 404 }) };
    return { client, von: `API · ${b.name}` };
  }
  const z = await brandZugriff(clientId, { methode: req.method, nurAgentur: opt.nurAgentur });
  if (z.error) return { error: z.error };
  return { client: { id: z.client.id, name: z.client.name }, von: z.userName };
}

export async function jsonBody(req: Request): Promise<unknown> {
  return req.json().catch(() => null);
}

export function fehlerAntwort(err: unknown, bereich: string): NextResponse {
  if (err instanceof SpaltenKonflikt) return NextResponse.json({ error: err.message, aktuelleVersion: err.aktuelleVersion }, { status: 409 });
  if (err instanceof MatrixFehler) return NextResponse.json({ error: err.message }, { status: err.status });
  const message = err instanceof Error ? err.message : "Unbekannter Fehler";
  console.error(`[Creative-Matrix] ${bereich}`, message);
  return NextResponse.json({ error: "Interner Fehler" }, { status: 500 });
}
