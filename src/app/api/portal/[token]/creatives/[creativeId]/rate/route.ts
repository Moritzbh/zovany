import { NextResponse } from "next/server";
import { getPortalSession, verifyPortalToken } from "@/lib/portal-auth";
import { prisma } from "@/lib/prisma";

/**
 * POST /api/portal/[token]/creatives/[creativeId]/rate
 *
 * Client rates a creative with thumbs up/down.
 * Feeds qualitative feedback into the Client Brain.
 *
 * Body: { rating: "up" | "down", reason?: string }
 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ token: string; creativeId: string }> }
) {
  const { token, creativeId } = await params;

  const session = await getPortalSession(req);
  if (!session || session.token !== token) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const portalAccess = await verifyPortalToken(token);
  if (!portalAccess) {
    return NextResponse.json({ error: "Ungueltiger Portal-Zugang" }, { status: 404 });
  }

  try {
    const { rating, reason } = await req.json() as { rating: string; reason?: string };

    if (!["up", "down"].includes(rating)) {
      return NextResponse.json({ error: "Rating muss 'up' oder 'down' sein" }, { status: 400 });
    }

    // Verify creative belongs to this client
    const creative = await prisma.generatedCreative.findFirst({
      where: {
        id: creativeId,
        OR: [
          { clientId: portalAccess.clientId },
          { batch: { clientId: portalAccess.clientId } },
        ],
      },
      select: { id: true, headline: true, clientId: true, batch: { select: { clientId: true } } },
    });

    if (!creative) {
      return NextResponse.json({ error: "Creative nicht gefunden" }, { status: 404 });
    }

    // Save rating on the creative
    await prisma.generatedCreative.update({
      where: { id: creativeId },
      data: {
        clientRating: rating,
        clientRatingNote: reason?.trim() || null,
        clientRatedAt: new Date(),
      },
    });

    // Feed into Client Brain
    const resolvedClientId = creative.clientId || creative.batch?.clientId;
    if (resolvedClientId) {
      try {
        const { enrichClientBrain } = await import("@/services/intelligence-layer");
        const headline = creative.headline?.substring(0, 50) || "ohne Headline";

        if (rating === "up") {
          await enrichClientBrain(resolvedClientId, {
            source: "portal_rating",
            winningPatterns: [
              reason?.trim()
                ? `Kunde mag: "${headline}" — Grund: ${reason.trim().substring(0, 150)}`
                : `Kunde mag: "${headline}"`,
            ],
          });
        } else {
          await enrichClientBrain(resolvedClientId, {
            source: "portal_rating",
            losingPatterns: [
              reason?.trim()
                ? `Kunde mag nicht: "${headline}" — Grund: ${reason.trim().substring(0, 150)}`
                : `Kunde mag nicht: "${headline}"`,
            ],
          });
        }
      } catch (err) {
        console.error("[PortalRating] Brain enrichment failed:", err);
      }
    }

    return NextResponse.json({ success: true, rating });
  } catch (error) {
    console.error("Creative rating error:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json({ error: "Fehler beim Bewerten" }, { status: 500 });
  }
}
