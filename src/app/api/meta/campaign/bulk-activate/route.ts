/**
 * POST /api/meta/campaign/bulk-activate
 *
 * Activates multiple DEPLOYED campaigns on Meta in one request.
 * Each campaign is activated individually — partial success is possible.
 *
 * Body: { campaignIds: string[] }
 */

import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getMetaCredentials } from "@/lib/meta-credentials";
import { createMetaClient } from "@/lib/meta-api";
import { isMetaWriteAllowed } from "@/lib/meta-safety";
import { logMetaAction } from "@/lib/meta-audit-log";
import { checkTokenHealth } from "@/lib/meta-token-lifecycle";
import { notifyCampaignUpdate } from "@/services/notification-service";

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;
  const userId = (session.user as unknown as { id: string }).id;

  try {
    const { campaignIds } = await req.json();

    if (!Array.isArray(campaignIds) || campaignIds.length === 0) {
      return NextResponse.json({ error: "campaignIds fehlt oder leer" }, { status: 400 });
    }

    if (campaignIds.length > 20) {
      return NextResponse.json({ error: "Maximal 20 Kampagnen gleichzeitig" }, { status: 400 });
    }

    // Load all campaigns + verify ownership
    const campaigns = await prisma.campaign.findMany({
      where: {
        id: { in: campaignIds },
        client: { agencyId },
        status: { in: ["DEPLOYED", "PAUSED"] },
        metaCampaignId: { not: null },
      },
      include: {
        client: { select: { id: true, name: true } },
      },
    });

    if (campaigns.length === 0) {
      return NextResponse.json(
        { error: "Keine aktivierbaren Kampagnen gefunden" },
        { status: 404 },
      );
    }

    // Group campaigns by clientId for credential reuse
    const byClient = new Map<string, typeof campaigns>();
    for (const c of campaigns) {
      const key = c.clientId;
      if (!byClient.has(key)) byClient.set(key, []);
      byClient.get(key)!.push(c);
    }

    const results: {
      campaignId: string;
      name: string;
      success: boolean;
      error?: string;
    }[] = [];

    for (const [clientId, clientCampaigns] of byClient) {
      // Token health check once per client
      const tokenHealth = await checkTokenHealth(clientId);
      if (tokenHealth.status !== "healthy") {
        for (const c of clientCampaigns) {
          results.push({
            campaignId: c.id,
            name: c.name,
            success: false,
            error: `Token-Problem: ${tokenHealth.message}`,
          });
        }
        continue;
      }

      // Get credentials once per client
      const credentials = await getMetaCredentials(clientId);
      if (!credentials?.accessToken) {
        for (const c of clientCampaigns) {
          results.push({
            campaignId: c.id,
            name: c.name,
            success: false,
            error: "Meta-Verbindung fehlt",
          });
        }
        continue;
      }

      const metaApi = createMetaClient(credentials.accessToken, {
        source: "campaign_bulk_activate",
        clientId,
        agencyId,
      });

      // Activate each campaign
      for (const campaign of clientCampaigns) {
        try {
          // Safety check per campaign
          const safetyCheck = await isMetaWriteAllowed({
            action: "CAMPAIGN_UPDATE",
            source: "USER_MANUAL",
            clientId,
            userId,
            agencyId,
            details: { campaignName: campaign.name, action: "bulk_activate" },
          });

          if (!safetyCheck.allowed) {
            results.push({
              campaignId: campaign.id,
              name: campaign.name,
              success: false,
              error: `Blockiert: ${safetyCheck.reason}`,
            });
            continue;
          }

          const result = await metaApi.updateCampaignStatus(
            campaign.metaCampaignId!,
            "ACTIVE",
          );

          if (result.success) {
            await prisma.campaign.update({
              where: { id: campaign.id },
              data: { status: "PUBLISHED" },
            });

            await logMetaAction({
              action: "CAMPAIGN_UPDATE",
              source: "USER_MANUAL",
              clientId,
              agencyId,
              userId,
              targetId: campaign.metaCampaignId!,
              success: true,
              details: { action: "bulk_activate", previousStatus: campaign.status },
            });

            // Notification (fire-and-forget)
            notifyCampaignUpdate({
              agencyId,
              clientId,
              clientName: campaign.client.name || "Kunde",
              campaignName: campaign.name,
              newStatus: "ACTIVE",
            }).catch(() => {});

            results.push({
              campaignId: campaign.id,
              name: campaign.name,
              success: true,
            });
          } else {
            await logMetaAction({
              action: "CAMPAIGN_UPDATE",
              source: "USER_MANUAL",
              clientId,
              agencyId,
              userId,
              targetId: campaign.metaCampaignId!,
              success: false,
              errorMessage: "Meta API returned unsuccessful",
              details: { action: "bulk_activate" },
            });

            results.push({
              campaignId: campaign.id,
              name: campaign.name,
              success: false,
              error: "Meta API-Fehler",
            });
          }
        } catch (error) {
          console.error(`[Bulk Activate] Error activating campaign ${campaign.id}:`, error);
          results.push({
            campaignId: campaign.id,
            name: campaign.name,
            success: false,
            error: "Aktivierung fehlgeschlagen",
          });
        }
      }
    }

    const successCount = results.filter((r) => r.success).length;
    const failCount = results.filter((r) => !r.success).length;

    return NextResponse.json({
      success: failCount === 0,
      activated: successCount,
      failed: failCount,
      total: results.length,
      results,
    });
  } catch (error) {
    console.error("[Bulk Activate] Error:", error);
    return NextResponse.json(
      { error: "Kampagnen konnten nicht aktiviert werden" },
      { status: 500 },
    );
  }
}
