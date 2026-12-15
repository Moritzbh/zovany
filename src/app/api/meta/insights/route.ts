import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { createMetaClient } from "@/lib/meta-api";
import { getMetaCredentials } from "@/lib/meta-credentials";
import { prisma } from "@/lib/prisma";

export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const adId = searchParams.get("adId");
  const clientId = searchParams.get("clientId");

  if (!adId || !clientId) {
    return NextResponse.json(
      { error: "adId und clientId sind erforderlich" },
      { status: 400 }
    );
  }

  // Verify client belongs to user's agency
  const agencyId = (session.user as { agencyId?: string }).agencyId;
  if (!agencyId) {
    return NextResponse.json(
      { error: "Keine Agency-Zuordnung" },
      { status: 403 }
    );
  }
  const client = await prisma.client.findFirst({
    where: { id: clientId, agencyId },
    select: { id: true },
  });
  if (!client) {
    return NextResponse.json(
      { error: "Client nicht gefunden oder kein Zugriff" },
      { status: 403 }
    );
  }

  // Get real credentials for this client
  const credentials = await getMetaCredentials(clientId);
  if (!credentials) {
    return NextResponse.json(
      { error: "Keine Meta-Verbindung für diesen Client" },
      { status: 400 }
    );
  }

  try {
    const metaApi = createMetaClient(credentials.accessToken, {
      source: "insights_api",
      clientId,
      agencyId,
    });
    const insights = await metaApi.getInsights(adId);
    return NextResponse.json({ insights });
  } catch (error) {
    console.error("Insights error:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json(
      { error: "Fehler beim Abrufen der Insights" },
      { status: 500 }
    );
  }
}
