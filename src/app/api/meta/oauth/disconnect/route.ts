/**
 * Meta OAuth Disconnect
 *
 * POST: Disconnect Meta connection (requires confirmDataDeletion: true)
 * GET: Preview data impact before disconnecting
 */

import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { decryptToken } from "@/lib/token-encryption";
import { logMetaAction } from "@/lib/meta-audit-log";
import { cleanupMetaDataForClient, getDataImpactSummary } from "@/lib/meta-token-lifecycle";

const META_GRAPH_BASE = "https://graph.facebook.com/v25.0";

export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const user = session.user as unknown as { id: string; agencyId: string };
  const { searchParams } = new URL(req.url);
  const clientId = searchParams.get("clientId");

  if (!clientId) {
    return NextResponse.json({ error: "clientId ist erforderlich" }, { status: 400 });
  }

  const client = await prisma.client.findFirst({
    where: { id: clientId, agencyId: user.agencyId },
    select: { id: true },
  });
  if (!client) {
    return NextResponse.json({ error: "Kunde nicht gefunden" }, { status: 404 });
  }

  const impact = await getDataImpactSummary(clientId);
  return NextResponse.json({ impact });
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const user = session.user as unknown as { id: string; agencyId: string };

  let body: { clientId?: string; revokeGlobal?: boolean; confirmDataDeletion?: boolean };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Ungültiger Request-Body" }, { status: 400 });
  }

  const { clientId, revokeGlobal = false, confirmDataDeletion = false } = body;

  if (!clientId) {
    return NextResponse.json({ error: "clientId ist erforderlich" }, { status: 400 });
  }

  if (!confirmDataDeletion) {
    return NextResponse.json({ error: "Datenlöschung muss bestätigt werden (confirmDataDeletion: true)" }, { status: 400 });
  }

  const client = await prisma.client.findFirst({
    where: { id: clientId, agencyId: user.agencyId },
    select: { id: true },
  });
  if (!client) {
    return NextResponse.json({ error: "Kunde nicht gefunden oder kein Zugriff" }, { status: 404 });
  }

  const connection = await prisma.metaConnection.findUnique({ where: { clientId } });
  if (!connection) {
    return NextResponse.json({ error: "Keine Meta-Verbindung vorhanden" }, { status: 404 });
  }

  let globalRevoked = false;
  if (revokeGlobal && connection.accessToken) {
    try {
      const token = decryptToken(connection.accessToken);
      const res = await fetch(`${META_GRAPH_BASE}/me/permissions`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      globalRevoked = data.success === true;
    } catch {
      // proceed with local disconnect
    }
  }

  await prisma.metaConnection.update({
    where: { clientId },
    data: { accessToken: null, status: "disconnected", disconnectedAt: new Date() },
  });

  const dataCleanedUp = await cleanupMetaDataForClient(clientId);

  logMetaAction({
    action: revokeGlobal ? "OAUTH_DISCONNECT_GLOBAL" : "OAUTH_DISCONNECT_LOCAL",
    source: "USER_MANUAL",
    clientId,
    agencyId: user.agencyId,
    userId: user.id,
    details: { revokeGlobal, globalRevoked, dataCleanedUp, previousAdAccountId: connection.adAccountId },
    success: true,
  });

  return NextResponse.json({ success: true, disconnected: true, globalRevoked, dataCleanedUp });
}
