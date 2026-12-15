import { NextResponse } from "next/server";
import { brandZugriff } from "@/lib/brand-zugriff";
import { prisma } from "@/lib/prisma";
import { gibCreativeFrei } from "@/services/freigabe-service";
import { CLIENT_PORTAL_ENABLED } from "@/config/features";

/**
 * POST /api/creatives/[id]/approve
 *
 * Approve a creative. Can be called from:
 * - Agency dashboard (internal approval)
 * - Client portal (client approval via portal token)
 *
 * Ohne Kundenportal (CLIENT_PORTAL_ENABLED aus) ist die Agentur-Freigabe endgültig.
 *
 * Body: { portalToken?: string, authorName?: string }
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const { portalToken, authorName } = body as { portalToken?: string; authorName?: string };

  // Auth: entweder Sitzung oder Portal-Token. Das Creative muss zu einer Brand gehören, auf die der Nutzer Zugriff hat
  // (eigene Agentur oder Brand-Freigabe, lib/brand-zugriff), bzw. zum Kunden des Portals.
  let isAgency = false;
  let resolvedAuthorName = authorName || "Kunde";
  let zugriff: { clientId: string } | null = null;

  if (portalToken) {
    if (!CLIENT_PORTAL_ENABLED) {
      return NextResponse.json({ error: "Nicht gefunden" }, { status: 404 });
    }
    const portal = await prisma.clientPortalAccess.findFirst({
      where: { token: portalToken, isActive: true },
    });
    if (!portal) {
      return NextResponse.json({ error: "Ungültiger Portal-Token" }, { status: 401 });
    }
    zugriff = { clientId: portal.clientId };
  } else {
    // Brand des Creatives (direkt oder über den Batch), dann Zugriff auf diese Brand prüfen
    const brand = await prisma.generatedCreative.findUnique({ where: { id }, select: { clientId: true, batch: { select: { clientId: true } } } });
    const brandId = brand?.clientId || brand?.batch?.clientId;
    if (!brandId) {
      return NextResponse.json({ error: "Creative nicht gefunden" }, { status: 404 });
    }
    const z = await brandZugriff(brandId, { methode: "POST" });
    if (z.error) return z.error;
    isAgency = true;
    resolvedAuthorName = z.user.name || "Agentur";
    zugriff = { clientId: z.client.id };
  }

  const creative = await prisma.generatedCreative.findFirst({
    where: { id, OR: [{ clientId: zugriff.clientId }, { batch: { clientId: zugriff.clientId } }] },
  });
  if (!creative) {
    return NextResponse.json({ error: "Creative nicht gefunden" }, { status: 404 });
  }

  // Freigabe (Agentur intern bei Portal an, sonst endgültig) samt Kommentar, Benachrichtigung, Aktivität und
  // Anstoß der Execution Queue: gemeinsame Logik mit der Sammelfreigabe im Whiteboard
  const schritt = await gibCreativeFrei(
    creative,
    { isAgency, authorName: resolvedAuthorName, portalToken: portalToken || null },
    { uploadAnstossen: true },
  );
  return NextResponse.json({ success: true, approvalStatus: schritt.approvalStatus });
}
