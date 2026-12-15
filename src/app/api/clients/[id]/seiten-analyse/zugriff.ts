import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { pruefeBearer } from "@/lib/api-schluessel";
import { kundeDerAgentur } from "../seiten-funnel/zugriff";

/**
 * Zugriff auf die Seiten-Analyse: Sitzung (Oberfläche) oder `Authorization: Bearer zv_…` (Agenten, Recht
 * `creative-matrix`). Steht ein Bearer in der Anfrage, zählt nur er: ein ungültiger Schlüssel fällt nie auf die
 * Sitzung zurück.
 */
export async function kundeFuerAnalyse(
  req: Request,
  clientId: string,
): Promise<{ error: NextResponse; client?: never } | { error?: never; client: { id: string; name: string; agencyId: string } }> {
  if (req.headers.get("authorization")) {
    const b = await pruefeBearer(req, "creative-matrix");
    if (b.art !== "ok") return { error: NextResponse.json({ error: "API-Schlüssel ungültig oder widerrufen" }, { status: 401 }) };
    const client = await prisma.client.findFirst({ where: { id: clientId, agencyId: b.agencyId }, select: { id: true, name: true, agencyId: true } });
    if (!client) return { error: NextResponse.json({ error: "Kunde nicht gefunden oder kein Zugriff" }, { status: 404 }) };
    return { client };
  }
  const k = await kundeDerAgentur(clientId, req.method);
  if (k.error) return { error: k.error };
  return { client: k.client };
}

/** Suchparameter als Objekt, leere Werte fallen weg */
export function parameter(req: Request): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of new URL(req.url).searchParams) if (v.trim()) out[k] = v;
  return out;
}
