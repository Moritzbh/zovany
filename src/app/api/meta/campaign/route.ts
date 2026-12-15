import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isMetaWriteAllowed } from "@/lib/meta-safety";
import { logMetaAction, logBlockedAction } from "@/lib/meta-audit-log";
import { launchCampaign } from "@/services/campaign-service";

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const userId = (session.user as unknown as { id: string }).id;
  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;

  try {
    const params = await req.json();

    // Verify client belongs to agency
    const client = await prisma.client.findFirst({
      where: { id: params.clientId, agencyId },
      select: { id: true },
    });

    if (!client) {
      return NextResponse.json({ error: "Kunde nicht gefunden" }, { status: 404 });
    }

    // Safety gate
    const ctx = {
      action: "CAMPAIGN_CREATE" as const,
      source: "USER_MANUAL" as const,
      userId,
      agencyId,
      clientId: params.clientId,
      details: { campaignName: params.campaignName },
    };

    const check = await isMetaWriteAllowed(ctx);

    // Permission missing → save as planned campaign
    if (!check.allowed && check.blockType === "MISSING_PERMISSION") {
      const result = await launchCampaign({ ...params, executionMode: "plan_only" });
      await logMetaAction({
        action: "CAMPAIGN_CREATE", source: "USER_MANUAL", clientId: params.clientId,
        agencyId, userId, targetId: result.campaignId, success: true,
        blocked: true, blockReason: check.reason,
        details: { campaignName: params.campaignName, status: "PLANNED" },
      });
      return NextResponse.json({ result });
    }

    // Hard block (kill switch / feature flag)
    if (!check.allowed) {
      await logBlockedAction(ctx, check.reason);
      return NextResponse.json(
        { error: `Meta-Schreibaktionen sind deaktiviert: ${check.reason}` },
        { status: 403 }
      );
    }

    const result = await launchCampaign(params);

    await logMetaAction({
      action: "CAMPAIGN_CREATE",
      source: "USER_MANUAL",
      clientId: params.clientId,
      agencyId,
      userId,
      targetId: result.metaCampaignId ?? undefined,
      success: true,
      details: { campaignName: params.campaignName, steps: result.steps },
    });

    return NextResponse.json({ result });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Fehler beim Kampagnen-Launch",
      },
      { status: 500 }
    );
  }
}
