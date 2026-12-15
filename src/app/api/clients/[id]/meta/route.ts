import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getMetaHealth } from "@/lib/meta-credentials";
import { getPermissions, evaluatePublishReadiness } from "@/lib/meta-permissions";
import { fetchAdAccountPixels } from "@/lib/meta-oauth";
import { decryptToken } from "@/lib/token-encryption";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const { id: clientId } = await params;
  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;

  // Verify client belongs to agency
  const client = await prisma.client.findFirst({
    where: { id: clientId, agencyId },
    select: { id: true },
  });

  if (!client) {
    return NextResponse.json({ error: "Kunde nicht gefunden" }, { status: 404 });
  }

  const [health, permissions, publishReadiness] = await Promise.all([
    getMetaHealth(clientId),
    getPermissions(clientId),
    evaluatePublishReadiness(clientId),
  ]);

  return NextResponse.json({
    connected: health.status === "connected" || health.status === "legacy" || health.status === "expiring_soon",
    status: health.status,
    message: health.message,
    source: health.source,
    adAccountId: health.adAccountId,
    pageId: health.pageId,
    tokenExpiresAt: health.tokenExpiresAt,
    connectedAt: health.connectedAt,
    scopes: health.scopes,
    daysUntilExpiry: health.daysUntilExpiry,
    permissions: {
      canReadAds: permissions.canReadAds,
      canManageAds: permissions.canManageAds,
      grantedScopes: permissions.grantedScopes,
    },
    publishReadiness: {
      canPublish: publishReadiness.canPublish,
      canPlan: publishReadiness.canPlan,
      blockers: publishReadiness.blockers,
    },
    tokenHealth: health.status === "connected" || health.status === "legacy" ? "healthy"
      : health.status === "expiring_soon" ? "expiring_soon"
      : health.status === "expired" ? "expired"
      : health.status === "reconnect_required" ? "deauthorized"
      : "missing",
    tokenHealthMessage: health.message,
  });
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const { id: clientId } = await params;
  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;

  // Verify client belongs to agency
  const client = await prisma.client.findFirst({
    where: { id: clientId, agencyId },
  });

  if (!client) {
    return NextResponse.json({ error: "Kunde nicht gefunden" }, { status: 404 });
  }

  try {
    const body = await req.json();
    const { metaPixelId, metaDatasetId } = body;

    // Only allow updating Pixel ID and Dataset ID through this endpoint.
    // Token and ad account are managed via the OAuth flow.
    const updateData: Record<string, string | null> = {};
    if (metaPixelId !== undefined) updateData.metaPixelId = metaPixelId;
    if (metaDatasetId !== undefined) updateData.metaDatasetId = metaDatasetId;

    if (Object.keys(updateData).length > 0) {
      // Update on MetaConnection if it exists
      const connection = await prisma.metaConnection.findUnique({
        where: { clientId },
      });

      if (connection) {
        await prisma.metaConnection.update({
          where: { clientId },
          data: updateData,
        });
      }

      // Also update legacy fields for backward compatibility
      await prisma.client.update({
        where: { id: clientId },
        data: updateData,
      });
    }

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json(
      { error: "Fehler beim Speichern der Meta-Konfiguration" },
      { status: 500 }
    );
  }
}

/**
 * POST /api/clients/[id]/meta — Auto-detect pixel for an already connected client
 */
export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const { id: clientId } = await params;
  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;

  const client = await prisma.client.findFirst({
    where: { id: clientId, agencyId },
    select: { id: true },
  });

  if (!client) {
    return NextResponse.json({ error: "Kunde nicht gefunden" }, { status: 404 });
  }

  // Get the MetaConnection
  const connection = await prisma.metaConnection.findUnique({
    where: { clientId },
  });

  if (!connection?.accessToken || !connection.adAccountId) {
    return NextResponse.json(
      { error: "Keine aktive Meta-Verbindung mit Ad Account" },
      { status: 400 }
    );
  }

  try {
    const decryptedToken = decryptToken(connection.accessToken);
    const pixels = await fetchAdAccountPixels(decryptedToken, connection.adAccountId);

    if (pixels.length === 0) {
      return NextResponse.json({
        success: true,
        pixelId: null,
        message: "Kein Pixel im Ad Account gefunden",
        pixels: [],
      });
    }

    // Auto-save the first pixel
    const selectedPixel = pixels[0];
    await prisma.metaConnection.update({
      where: { clientId },
      data: { pixelId: selectedPixel.id },
    });

    return NextResponse.json({
      success: true,
      pixelId: selectedPixel.id,
      pixelName: selectedPixel.name,
      allPixels: pixels,
      message: `Pixel "${selectedPixel.name}" automatisch erkannt und gespeichert`,
    });
  } catch (err) {
    return NextResponse.json(
      { error: `Pixel-Erkennung fehlgeschlagen: ${(err as Error).message}` },
      { status: 500 }
    );
  }
}
