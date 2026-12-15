import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { connectSellerboard, disconnectSellerboard } from "@/lib/sellerboard-credentials";
import { syncAmazonTage } from "@/services/amazon-halo-service";

async function ownedClient(clientId: string) {
  const session = await auth();
  if (!session?.user) return { error: NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 }) };
  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;
  const client = await prisma.client.findFirst({ where: { id: clientId, agencyId }, select: { id: true } });
  if (!client) return { error: NextResponse.json({ error: "Kunde nicht gefunden" }, { status: 404 }) };
  return { agencyId, clientId };
}

/** GET /api/clients/[id]/sellerboard — Verbindungsstatus (nie der Link) und die letzten Amazon-Tage. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const own = await ownedClient(id);
  if ("error" in own) return own.error;
  const conn = await prisma.sellerboardConnection.findUnique({
    where: { clientId: id },
    select: { status: true, lastSyncAt: true, lastError: true, connectedAt: true },
  });
  const tage = await prisma.amazonTag.count({ where: { clientId: id } });
  return NextResponse.json({ connected: !!conn && conn.status === "active", connection: conn, tage });
}

/** POST /api/clients/[id]/sellerboard — Body: { feedUrl: string }. Prüft den Link live, speichert ihn verschlüsselt, zieht die Tage. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const own = await ownedClient(id);
  if ("error" in own) return own.error;
  let body: { feedUrl?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Ungültiger Body" }, { status: 400 });
  }
  if (!body.feedUrl) return NextResponse.json({ error: "feedUrl fehlt" }, { status: 400 });
  const result = await connectSellerboard({ clientId: id, agencyId: own.agencyId, feedUrl: body.feedUrl });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  const sync = await syncAmazonTage(id);
  return NextResponse.json({ ok: true, tage: result.tage, von: result.von, bis: result.bis, sync });
}

/** DELETE /api/clients/[id]/sellerboard — Link löschen. Gespeicherte Amazon-Tage bleiben. */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const own = await ownedClient(id);
  if ("error" in own) return own.error;
  await disconnectSellerboard(id);
  return NextResponse.json({ ok: true });
}
