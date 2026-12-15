import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getMetaCredentials } from "@/lib/meta-credentials";
import { createMetaClient } from "@/lib/meta-api";
import { isMetaWriteAllowed } from "@/lib/meta-safety";
import { logMetaAction } from "@/lib/meta-audit-log";
import { checkTokenHealth } from "@/lib/meta-token-lifecycle";
import { notifyCampaignUpdate } from "@/services/notification-service";

/**
 * POST /api/meta/campaign/activate
 *
 * Activates a DEPLOYED (paused) campaign on Meta.
 * Campaign was created paused with Ad Sets + Ads ACTIVE —
 * this endpoint flips the campaign to ACTIVE so ads start delivering.
 *
 * Body: { campaignId: string }
 */
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;
  const userId = (session.user as unknown as { id: string }).id;

  try {
    const { campaignId } = await req.json();

    if (!campaignId) {
      return NextResponse.json({ error: "campaignId fehlt" }, { status: 400 });
    }

    // Load campaign and verify ownership
    const campaign = await prisma.campaign.findFirst({
      where: {
        id: campaignId,
        client: { agencyId },
      },
      include: {
        client: { select: { id: true, name: true } },
      },
    });

    if (!campaign) {
      return NextResponse.json({ error: "Kampagne nicht gefunden" }, { status: 404 });
    }

    if (!campaign.metaCampaignId) {
      return NextResponse.json(
        { error: "Kampagne hat keine Meta-ID — wurde noch nicht deployed" },
        { status: 400 },
      );
    }

    if (campaign.status === "PUBLISHED") {
      return NextResponse.json(
        { error: "Kampagne ist bereits aktiv" },
        { status: 400 },
      );
    }

    if (campaign.status !== "DEPLOYED" && campaign.status !== "PAUSED") {
      return NextResponse.json(
        { error: `Kampagne kann nicht aktiviert werden (Status: ${campaign.status})` },
        { status: 400 },
      );
    }

    // Safety check
    const safetyCheck = await isMetaWriteAllowed({
      action: "CAMPAIGN_UPDATE",
      source: "USER_MANUAL",
      clientId: campaign.clientId,
      userId,
      agencyId,
      details: { campaignName: campaign.name, action: "activate" },
    });

    if (!safetyCheck.allowed) {
      return NextResponse.json(
        { error: `Meta-Schreibaktion blockiert: ${safetyCheck.reason}` },
        { status: 403 },
      );
    }

    // Check token health
    const tokenHealth = await checkTokenHealth(campaign.clientId);
    if (tokenHealth.status !== "healthy") {
      return NextResponse.json(
        { error: `Meta-Token Problem: ${tokenHealth.message}` },
        { status: 400 },
      );
    }

    // Get credentials and activate on Meta
    const credentials = await getMetaCredentials(campaign.clientId);
    if (!credentials?.accessToken) {
      return NextResponse.json(
        { error: "Meta-Verbindung fehlt" },
        { status: 400 },
      );
    }

    const metaApi = createMetaClient(credentials.accessToken, {
      source: "campaign_activate",
      clientId: campaign.clientId,
      agencyId,
    });

    const result = await metaApi.updateCampaignStatus(
      campaign.metaCampaignId,
      "ACTIVE",
    );

    if (!result.success) {
      await logMetaAction({
        action: "CAMPAIGN_UPDATE",
        source: "USER_MANUAL",
        clientId: campaign.clientId,
        agencyId,
        userId,
        targetId: campaign.metaCampaignId,
        success: false,
        errorMessage: "Meta API returned unsuccessful",
        details: { action: "activate" },
      });
      return NextResponse.json(
        { error: "Kampagne konnte auf Meta nicht aktiviert werden" },
        { status: 500 },
      );
    }

    // Update local DB status
    await prisma.campaign.update({
      where: { id: campaignId },
      data: { status: "PUBLISHED" },
    });

    await logMetaAction({
      action: "CAMPAIGN_UPDATE",
      source: "USER_MANUAL",
      clientId: campaign.clientId,
      agencyId,
      userId,
      targetId: campaign.metaCampaignId,
      success: true,
      details: { action: "activate", previousStatus: campaign.status },
    });

    // Send activation notification (fire-and-forget)
    notifyCampaignUpdate({
      agencyId,
      clientId: campaign.clientId,
      clientName: campaign.client.name || "Kunde",
      campaignName: campaign.name,
      newStatus: "ACTIVE",
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      message: `Kampagne "${campaign.name}" wurde aktiviert`,
      campaign: {
        id: campaign.id,
        name: campaign.name,
        status: "PUBLISHED",
        metaCampaignId: campaign.metaCampaignId,
      },
    });
  } catch (error) {
    console.error("[Campaign Activate] Error:", error);
    return NextResponse.json(
      { error: "Kampagne konnte nicht aktiviert werden" },
      { status: 500 },
    );
  }
}
