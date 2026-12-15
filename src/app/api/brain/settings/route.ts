import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getAutonomySettings } from "@/services/approval-service";

/**
 * GET /api/brain/settings?clientId=xxx
 * Get autonomy settings for a client.
 */
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;
  const url = new URL(req.url);
  const clientId = url.searchParams.get("clientId");

  if (!clientId) {
    return NextResponse.json({ error: "clientId erforderlich" }, { status: 400 });
  }

  const client = await prisma.client.findFirst({
    where: { id: clientId, agencyId },
  });
  if (!client) {
    return NextResponse.json({ error: "Client nicht gefunden" }, { status: 404 });
  }

  const settings = await getAutonomySettings(clientId);
  return NextResponse.json(settings);
}

/**
 * PUT /api/brain/settings
 * Update autonomy settings for a client.
 *
 * Body: { clientId: string, ...settings }
 */
export async function PUT(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;

  try {
    const body = await req.json();
    const { clientId, ...updates } = body;

    if (!clientId) {
      return NextResponse.json({ error: "clientId erforderlich" }, { status: 400 });
    }

    const client = await prisma.client.findFirst({
      where: { id: clientId, agencyId },
    });
    if (!client) {
      return NextResponse.json({ error: "Client nicht gefunden" }, { status: 404 });
    }

    // Ensure settings exist
    await getAutonomySettings(clientId);

    // Whitelist allowed fields
    const allowedFields: Record<string, string> = {
      mode: "string",
      autoApprovePauseAd: "boolean",
      autoApproveActivateAd: "boolean",
      autoApproveScaleBudget: "boolean",
      autoApproveDuplicate: "boolean",
      autoApproveDeploy: "boolean",
      autoApproveCreative: "boolean",
      maxDailyActions: "number",
      maxDailyPauses: "number",
      maxDailyScales: "number",
      maxDailyDeploys: "number",
      maxBudgetIncreasePct: "number",
      maxDailyBudgetEur: "number",
      brainEnabled: "boolean",
      metaWritesEnabled: "boolean",
    };

    const updateData: Record<string, unknown> = {};
    for (const [key, type] of Object.entries(allowedFields)) {
      if (key in updates && typeof updates[key] === type) {
        // Validate mode values
        if (key === "mode" && !["MANUAL", "SEMI_AUTO", "CONTROLLED_AUTO"].includes(updates[key])) {
          continue;
        }
        updateData[key] = updates[key];
      }
    }

    const settings = await prisma.autonomySettings.update({
      where: { clientId },
      data: updateData,
    });

    return NextResponse.json(settings);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Fehler beim Speichern";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
