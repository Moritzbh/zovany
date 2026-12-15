import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { connectPosthog } from "@/lib/posthog-credentials";
import { tryConsume } from "@/lib/rate-limiter";
import { logAgencyActivity } from "@/lib/agency-activity";
import { verbindungAnsicht } from "@/services/seiten-funnel-service";
import { PosthogVerbindenSchema } from "@/types/seiten-funnel";
import { kundeDerAgentur } from "../seiten-funnel/zugriff";

/**
 * PostHog je Kunde für den Seiten-Funnel. Zovany liest nur (HogQL), der Schlüssel braucht nur „Query Read“.
 *
 * GET    /api/clients/[id]/posthog   PosthogVerbindungAnsicht (nie der Schlüssel)
 * POST   /api/clients/[id]/posthog   { region, projektId, apiKey, zeitzone? } Schlüssel mit einer kleinen HogQL-Abfrage
 *                                    prüfen, dann verschlüsselt speichern. Ohne zeitzone gilt die des Tagesreports.
 * DELETE /api/clients/[id]/posthog   Verbindung trennen, der Schlüssel wird gelöscht. Importierte Summen bleiben.
 */

const VERBINDUNG_SELECT = { region: true, projectId: true, zeitzone: true, status: true, lastError: true, lastSyncAt: true } as const;

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const k = await kundeDerAgentur(id, "GET", { nurAgentur: true });
  if (k.error) return k.error;
  const conn = await prisma.posthogConnection.findUnique({ where: { clientId: k.client.id }, select: VERBINDUNG_SELECT });
  return NextResponse.json(verbindungAnsicht(conn));
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const k = await kundeDerAgentur(id, "POST", { nurAgentur: true });
  if (k.error) return k.error;

  // Jeder Versuch prüft den Schlüssel live bei PostHog: gedrosselt, damit niemand Schlüssel durchprobiert
  const limit = tryConsume(`${k.client.agencyId}:${k.userId ?? "agency"}`, "integration_connect");
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Zu viele Versuche, bitte kurz warten" },
      { status: 429, headers: { "Retry-After": String(Math.max(1, Math.ceil(limit.retryAfterMs / 1000))) } },
    );
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Ungültiger Inhalt" }, { status: 400 });
  }
  const parsed = PosthogVerbindenSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues.map((i) => i.message).join(", ") }, { status: 400 });
  }
  const r = await connectPosthog({
    clientId: k.client.id,
    agencyId: k.client.agencyId,
    region: parsed.data.region,
    projektId: parsed.data.projektId,
    apiKey: parsed.data.apiKey,
    zeitzone: parsed.data.zeitzone ?? null,
  });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
  void logAgencyActivity({
    agencyId: k.client.agencyId,
    userId: k.userId,
    clientId: k.client.id,
    type: "POSTHOG_CONNECT",
    surface: "seiten_funnel",
    metadata: { region: parsed.data.region, projekt: parsed.data.projektId },
  });
  const conn = await prisma.posthogConnection.findUnique({ where: { clientId: k.client.id }, select: VERBINDUNG_SELECT });
  return NextResponse.json({ ok: true, ereignisse24h: r.ereignisse24h, verbindung: verbindungAnsicht(conn) });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const k = await kundeDerAgentur(id, "DELETE", { nurAgentur: true });
  if (k.error) return k.error;
  await prisma.posthogConnection.deleteMany({ where: { clientId: k.client.id } });
  void logAgencyActivity({ agencyId: k.client.agencyId, userId: k.userId, clientId: k.client.id, type: "POSTHOG_DISCONNECT", surface: "seiten_funnel" });
  return NextResponse.json({ ok: true });
}
