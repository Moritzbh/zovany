import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { connectKlaviyo } from "@/lib/klaviyo-credentials";
import { tryConsume } from "@/lib/rate-limiter";
import { logAgencyActivity } from "@/lib/agency-activity";

/**
 * Klaviyo je Kunde für den Tagesreport. Abgerufen werden die Kauf-Ereignisse (Metrik „Placed Order“); Klaviyo
 * liefert das ganze Ereignis, Zovany übernimmt daraus nur Bestellnummer und UTM-Werte und verwirft den Rest.
 * Nur Agentur.
 *
 * GET    /api/clients/[id]/klaviyo   Verbindungsstatus (nie der Schlüssel)
 * POST   /api/clients/[id]/klaviyo   { apiKey } Schlüssel live prüfen und verschlüsselt speichern
 * DELETE /api/clients/[id]/klaviyo   Verbindung trennen, der Schlüssel wird gelöscht
 */

async function ownedClient(clientId: string) {
  const session = await auth();
  if (!session?.user) return { error: NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 }) };
  const user = session.user as unknown as { agencyId: string; id?: string };
  const client = await prisma.client.findFirst({ where: { id: clientId, agencyId: user.agencyId }, select: { id: true } });
  if (!client) return { error: NextResponse.json({ error: "Kunde nicht gefunden" }, { status: 404 }) };
  return { agencyId: user.agencyId, userId: user.id ?? null, clientId, limitKey: `${user.agencyId}:${user.id ?? "agency"}` };
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const own = await ownedClient(id);
  if ("error" in own) return own.error;
  const conn = await prisma.klaviyoConnection.findUnique({
    where: { clientId: id },
    select: { status: true, lastSyncAt: true, lastError: true, connectedAt: true },
  });
  return NextResponse.json({ connected: !!conn && conn.status === "active", connection: conn });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const own = await ownedClient(id);
  if ("error" in own) return own.error;

  // Jeder Versuch prüft den Schlüssel live bei Klaviyo: gedrosselt, damit niemand Schlüssel durchprobiert
  const limit = tryConsume(own.limitKey, "integration_connect");
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Zu viele Versuche, bitte kurz warten" },
      { status: 429, headers: { "Retry-After": String(Math.max(1, Math.ceil(limit.retryAfterMs / 1000))) } }
    );
  }

  let body: { apiKey?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Ungültiger Inhalt" }, { status: 400 });
  }
  if (typeof body.apiKey !== "string" || !body.apiKey.trim()) {
    return NextResponse.json({ error: "Kein Schlüssel übergeben." }, { status: 400 });
  }
  const result = await connectKlaviyo({ clientId: id, agencyId: own.agencyId, apiKey: body.apiKey });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  void logAgencyActivity({ agencyId: own.agencyId, userId: own.userId, clientId: id, type: "KLAVIYO_CONNECT", surface: "tagesreport" });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const own = await ownedClient(id);
  if ("error" in own) return own.error;
  await prisma.klaviyoConnection.deleteMany({ where: { clientId: id } });
  void logAgencyActivity({ agencyId: own.agencyId, userId: own.userId, clientId: id, type: "KLAVIYO_DISCONNECT", surface: "tagesreport" });
  return NextResponse.json({ ok: true });
}
