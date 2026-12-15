import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/**
 * GET /api/brain/inspect?clientId=xxx
 *
 * Debug endpoint: returns the full client brain state including enrichment log.
 * Useful for debugging brain quality and understanding what data has been learned.
 */
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const clientId = searchParams.get("clientId");

  if (!clientId) {
    return NextResponse.json({ error: "clientId required" }, { status: 400 });
  }

  // Verify agency access
  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;
  const client = await prisma.client.findFirst({
    where: { id: clientId, agencyId },
    select: { id: true, name: true, industry: true },
  });

  if (!client) {
    return NextResponse.json({ error: "Client nicht gefunden" }, { status: 404 });
  }

  const brain = await prisma.clientBrain.findUnique({
    where: { clientId },
    include: { industryBrain: { select: { industryKey: true, label: true } } },
  });

  if (!brain) {
    return NextResponse.json({
      client: { id: client.id, name: client.name, industry: client.industry },
      brain: null,
      message: "Kein Client Brain vorhanden. Wird beim Onboarding oder bei der ersten Analyse erstellt.",
    });
  }

  // Parse JSON fields for readable output
  const safeParseArray = (json: string) => { try { return JSON.parse(json); } catch { return []; } };

  return NextResponse.json({
    client: { id: client.id, name: client.name, industry: client.industry },
    brain: {
      id: brain.id,
      industryBrain: brain.industryBrain,
      // Core identity
      coreOffer: brain.coreOffer || null,
      positioning: brain.positioning || null,
      tone: brain.tone || null,
      visualDirection: brain.visualDirection || null,
      targetAudience: brain.targetAudience || null,
      // Structured learnings
      contentPillars: safeParseArray(brain.contentPillars),
      creativeAngles: safeParseArray(brain.creativeAngles),
      topHooks: safeParseArray(brain.topHooks),
      winningPatterns: safeParseArray(brain.winningPatterns),
      losingPatterns: safeParseArray(brain.losingPatterns),
      strategicInsights: safeParseArray(brain.strategicInsights),
      // Free-text intelligence
      audienceInsights: brain.audienceInsights || null,
      productInsights: brain.productInsights || null,
      // Metadata
      enrichmentCount: brain.enrichmentCount,
      lastEnrichedAt: brain.lastEnrichedAt,
      createdAt: brain.createdAt,
      updatedAt: brain.updatedAt,
      // Enrichment audit trail (last 10 entries)
      enrichmentLog: safeParseArray(brain.enrichmentLog).slice(0, 10),
    },
  });
}
