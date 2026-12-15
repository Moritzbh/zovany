import { NextResponse } from "next/server";
import { brandZugriff } from "@/lib/brand-zugriff";
import { prisma } from "@/lib/prisma";
import { CLIENT_PORTAL_ENABLED } from "@/config/features";

/**
 * POST /api/creatives/[id]/request-changes
 *
 * Client requests changes to a creative.
 * Creates a comment with the change request.
 *
 * Body: { comment: string, portalToken?: string, authorName?: string }
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json();
  const { comment, portalToken, authorName } = body as {
    comment: string;
    portalToken?: string;
    authorName?: string;
  };

  if (!comment || comment.trim().length === 0) {
    return NextResponse.json({ error: "Kommentar erforderlich" }, { status: 400 });
  }

  // Auth
  let isAgency = false;
  let resolvedAuthorName = authorName || "Kunde";

  let ownershipWhere: Record<string, unknown>;

  if (portalToken) {
    if (!CLIENT_PORTAL_ENABLED) {
      return NextResponse.json({ error: "Nicht gefunden" }, { status: 404 });
    }
    const portal = await prisma.clientPortalAccess.findFirst({
      where: { token: portalToken, isActive: true },
      select: { clientId: true },
    });
    if (!portal) {
      return NextResponse.json({ error: "Ungültiger Portal-Token" }, { status: 401 });
    }
    ownershipWhere = {
      id,
      OR: [
        { clientId: portal.clientId },
        { batch: { clientId: portal.clientId } },
      ],
    };
  } else {
    // Brand des Creatives (direkt oder über den Batch), dann Zugriff auf diese Brand prüfen (lib/brand-zugriff)
    const brand = await prisma.generatedCreative.findUnique({ where: { id }, select: { clientId: true, batch: { select: { clientId: true } } } });
    const brandId = brand?.clientId || brand?.batch?.clientId;
    if (!brandId) {
      return NextResponse.json({ error: "Creative nicht gefunden" }, { status: 404 });
    }
    const z = await brandZugriff(brandId, { methode: "POST" });
    if (z.error) return z.error;
    isAgency = true;
    resolvedAuthorName = z.user.name || "Agentur";
    ownershipWhere = {
      id,
      OR: [
        { clientId: z.client.id },
        { batch: { clientId: z.client.id } },
      ],
    };
  }

  const creative = await prisma.generatedCreative.findFirst({ where: ownershipWhere });
  if (!creative) {
    return NextResponse.json({ error: "Creative nicht gefunden" }, { status: 404 });
  }

  // Update status
  await prisma.generatedCreative.update({
    where: { id },
    data: {
      approvalStatus: "changes_requested",
      lifecycleStatus: "awaiting_client_approval", // stays in approval phase
      approvalRespondedAt: new Date(),
    },
  });

  // Create comment
  const createdComment = await prisma.creativeComment.create({
    data: {
      creativeId: id,
      authorName: resolvedAuthorName,
      authorType: isAgency ? "agency" : "client",
      content: comment.trim(),
      portalToken: portalToken || null,
    },
  });

  // ── Feed rejection feedback into Client Brain ──
  const resolvedClientId = creative.clientId || await prisma.generatedCreative.findUnique({
    where: { id },
    select: { batch: { select: { clientId: true } } },
  }).then((c) => c?.batch?.clientId);

  if (resolvedClientId && !isAgency) {
    try {
      const { enrichClientBrain } = await import("@/services/intelligence-layer");
      await enrichClientBrain(resolvedClientId, {
        source: "client_feedback",
        losingPatterns: [`Aenderungswunsch: ${comment.trim().substring(0, 200)} (Creative: "${((creative as unknown as Record<string, string>).headline || "").substring(0, 50) || "ohne Headline"}")`],
      });
    } catch (err) {
      console.error("[RequestChanges] Brain enrichment failed:", err);
    }
  }

  // Notify agency that client requested changes
  try {
    if (resolvedClientId) {
      const clientRec = await prisma.client.findUnique({
        where: { id: resolvedClientId },
        select: { agencyId: true, name: true },
      });
      if (clientRec) {
        const { notifyCreativeUpdate } = await import("@/services/notification-service");
        await notifyCreativeUpdate({
          agencyId: clientRec.agencyId,
          clientId: resolvedClientId,
          clientName: clientRec.name,
          event: "changes_requested",
          count: 1,
        });
      }
    }
  } catch {
    // Non-blocking
  }

  return NextResponse.json({
    success: true,
    approvalStatus: "changes_requested",
    comment: createdComment,
  });
}
