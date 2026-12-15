import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { KostenCheckFehler, kostenCheck } from "@/services/kosten-check-service";

export const maxDuration = 120;

/**
 * GET /api/clients/[id]/kosten-check
 * Venons Kosten (Einkauf, Zahlungsarten, Versand) gegen Shopify und die Tagesreports, ohne Venon das eigene
 * Kostenmodell. Liest nur.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;
  const client = await prisma.client.findFirst({ where: { id, agencyId }, select: { id: true, name: true } });
  if (!client) return NextResponse.json({ error: "Kunde nicht gefunden" }, { status: 404 });
  try {
    return NextResponse.json({ client, ...(await kostenCheck(id)) });
  } catch (err) {
    if (err instanceof KostenCheckFehler) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("[Kosten-Check] failed", id, err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Kosten-Check konnte nicht gerechnet werden." }, { status: 502 });
  }
}
