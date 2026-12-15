import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { generateCreativeSuggestions } from "@/services/creative-suggestions";
import { MissingCredentialError } from "@/lib/ai-credentials";

/**
 * GET /api/creatives/suggestions?clientId=xxx
 *
 * Returns AI-powered creative suggestions based on portfolio analysis.
 */
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const clientId = searchParams.get("clientId");
  if (!clientId) {
    return NextResponse.json({ error: "clientId erforderlich" }, { status: 400 });
  }

  // Verify agency access
  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;
  const client = await prisma.client.findFirst({
    where: { id: clientId, agencyId },
    select: { id: true },
  });
  if (!client) {
    return NextResponse.json({ error: "Client nicht gefunden" }, { status: 404 });
  }

  try {
    const result = await generateCreativeSuggestions(clientId);
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof MissingCredentialError) {
      // Suggestions can degrade gracefully — rule-based output still works.
      // Return an empty AI-suggestions block plus a note for the UI.
      return NextResponse.json(
        {
          suggestions: [],
          portfolioHealth: 0,
          summary: `Bitte trage zuerst deinen ${error.provider}-Schlüssel in Settings → API-Keys ein, um KI-gestützte Vorschläge zu erhalten.`,
        },
        { status: 200 },
      );
    }
    throw error;
  }
}
