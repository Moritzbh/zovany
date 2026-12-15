import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { tryConsume } from "@/lib/rate-limiter";
import { KostenCheckFehler, uebernehmeEinkaufspreise } from "@/services/kosten-check-service";

export const maxDuration = 120;

/**
 * POST /api/clients/[id]/kosten-check/uebernehmen
 * Body: { befunde: string[] } (Befund-IDs aus dem Kosten-Check)
 *
 * Schreibt NUR Einkaufspreise nach Venon (POST /v1/cost/cogs/bulk) mit dem Schlüssel mit cost:write. Der Klick in der
 * Oberfläche ist die Freigabe. Werte kommen aus dem frisch gerechneten Check, nie aus der Anfrage. Ohne Schlüssel 400.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  const user = session.user as unknown as { id?: string; agencyId: string };
  const client = await prisma.client.findFirst({ where: { id, agencyId: user.agencyId }, select: { id: true } });
  if (!client) return NextResponse.json({ error: "Kunde nicht gefunden" }, { status: 404 });

  const body = (await req.json().catch(() => null)) as { befunde?: unknown } | null;
  const befunde = Array.isArray(body?.befunde)
    ? [...new Set(body.befunde.filter((x): x is string => typeof x === "string" && x.length > 0 && x.length <= 200))].slice(0, 500)
    : [];
  if (befunde.length === 0) return NextResponse.json({ error: "Keine Befunde gewählt." }, { status: 400 });

  const limit = tryConsume(`${user.id ?? user.agencyId}:${id}`, "integration_connect");
  if (!limit.allowed) {
    return NextResponse.json({ error: "Zu viele Versuche, bitte kurz warten." }, { status: 429, headers: { "Retry-After": String(Math.ceil(limit.retryAfterMs / 1000)) } });
  }
  try {
    const ergebnis = await uebernehmeEinkaufspreise(id, befunde, { userId: user.id ?? null, agencyId: user.agencyId });
    return NextResponse.json(ergebnis);
  } catch (err) {
    if (err instanceof KostenCheckFehler) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("[Kosten-Check übernehmen] failed", id, err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Übernehmen fehlgeschlagen." }, { status: 502 });
  }
}
