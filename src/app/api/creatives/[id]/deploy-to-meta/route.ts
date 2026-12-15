/**
 * POST /api/creatives/[id]/deploy-to-meta
 *
 * Manually deploy a single approved creative to Meta as a campaign.
 * Uses Campaign Intelligence for smart settings (budget, targeting, objective).
 * Falls back to sensible defaults if intelligence is unavailable.
 *
 * Preconditions:
 * - Creative must be approved (approvalStatus === "approved")
 * - Creative must not already be deployed (metaAdId === null)
 * - Client must have an active Meta connection with ads_management
 * - META_ALLOW_WRITES must be enabled
 */

import { NextResponse } from "next/server";
import { brandZugriff } from "@/lib/brand-zugriff";
import { prisma } from "@/lib/prisma";
import { launchCampaign } from "@/services/campaign-service";
import { getOrCreateSettings, evaluateCampaignReuse, type SmartCampaignSettings } from "@/services/campaign-intelligence";
import { logMetaAction } from "@/lib/meta-audit-log";
import { logAgencyActivity } from "@/lib/agency-activity";
import { herkunftFuerCreative, nachUpload } from "@/services/kreis-service";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  // Brand des Creatives (direkt oder über den Batch); Hochladen ins Werbekonto nur für die Agentur der Brand
  const brand = await prisma.generatedCreative.findUnique({ where: { id }, select: { clientId: true, batch: { select: { clientId: true } } } });
  const brandId = brand?.clientId || brand?.batch?.clientId;
  if (!brandId) {
    return NextResponse.json({ error: "Creative nicht gefunden" }, { status: 404 });
  }
  const z = await brandZugriff(brandId, { methode: "POST", nurAgentur: true });
  if (z.error) return z.error;
  const agencyId = z.agencyId;
  const userId = z.user.id;

  try {
    // 1. Creative laden, gehört zur geprüften Brand
    const creative = await prisma.generatedCreative.findFirst({
      where: {
        id,
        OR: [
          { clientId: z.client.id },
          { batch: { clientId: z.client.id } },
        ],
      },
      include: {
        client: { select: { id: true, name: true, website: true, agencyId: true } },
        batch: { select: { clientId: true, client: { select: { id: true, name: true, website: true, agencyId: true } } } },
      },
    });

    if (!creative) {
      return NextResponse.json({ error: "Creative nicht gefunden" }, { status: 404 });
    }

    // Resolve client (direct or via batch)
    const client = creative.client || creative.batch?.client;
    const clientId = creative.clientId || creative.batch?.clientId;

    if (!client || !clientId) {
      return NextResponse.json({ error: "Keine Client-Zuordnung" }, { status: 400 });
    }

    // 2. Validate creative state
    if (creative.approvalStatus !== "approved") {
      return NextResponse.json(
        { error: "Creative ist nicht freigegeben — Kundenfreigabe erforderlich" },
        { status: 400 },
      );
    }

    if (creative.metaAdId) {
      return NextResponse.json(
        { error: "Creative wurde bereits als Ad auf Meta deployed" },
        { status: 400 },
      );
    }

    if (creative.uploadStatus === "published") {
      return NextResponse.json(
        { error: "Creative wurde bereits veröffentlicht" },
        { status: 400 },
      );
    }

    const mediaUrl = creative.imageUrl || creative.videoUrl;
    if (!mediaUrl) {
      return NextResponse.json(
        { error: "Creative hat kein Bild oder Video — Upload erforderlich" },
        { status: 400 },
      );
    }

    // 3. Get smart campaign settings via Campaign Intelligence (Gemini + Client Brain)
    let settings: SmartCampaignSettings | null = null;
    try {
      settings = await getOrCreateSettings(clientId, {
        id: creative.id,
        headline: creative.headline || "",
        primaryText: creative.primaryText || "",
        format: creative.format || "SINGLE_IMAGE",
        platform: creative.platform || "META",
        funnelStage: creative.funnelStage || null,
        campaignType: creative.campaignType || null,
        callToAction: creative.callToAction || "LEARN_MORE",
        websiteUrl: creative.websiteUrl,
      });
    } catch (e) {
      console.warn("[Deploy-to-Meta] Campaign intelligence fallback:", e instanceof Error ? e.message : e);
    }

    // 4. Build launch params with intelligence or defaults
    const funnelStage = creative.funnelStage || "BOFU";
    const dateStr = new Date().toISOString().split("T")[0];

    const objective = settings?.objective
      || (funnelStage === "BOFU" ? "OUTCOME_SALES"
        : funnelStage === "MOFU" ? "OUTCOME_TRAFFIC"
        : "OUTCOME_AWARENESS");

    const dailyBudget = settings?.dailyBudget || 20;
    const targeting = settings?.targeting || {
      geoLocations: { countries: ["DE"] },
      ageMin: 18,
      ageMax: 65,
    };
    const linkUrl = settings?.linkUrl || creative.websiteUrl || client.website || undefined;
    const campaignName = settings?.campaignName
      || `${client.name || "Client"} — ${funnelStage} — ${dateStr}`;

    // 5. Campaign Reuse Decision — Client Brain decides:
    //    REUSE_ADD_AD    → Add to existing ad set (preserves all learnings)
    //    REUSE_ADD_ADSET → New ad set in existing campaign (preserves campaign learnings)
    //    CREATE_NEW      → Only when all existing campaigns are full
    let reuseDecision: Awaited<ReturnType<typeof evaluateCampaignReuse>> | undefined;
    try {
      reuseDecision = await evaluateCampaignReuse(clientId, {
        campaignName,
        campaignType: settings?.campaignType || "ABO",
        objective,
        dailyBudget: dailyBudget,
        bidStrategy: settings?.bidStrategy || "LOWEST_COST",
        targeting: (targeting as SmartCampaignSettings["targeting"]),
        placements: settings?.placements || "AUTOMATIC",
        linkUrl: (linkUrl || "") as string,
        reasoning: settings?.reasoning || "",
      }, funnelStage);
      console.log(`[Deploy-to-Meta] Reuse decision: ${reuseDecision.action} — ${reuseDecision.reasoning}`);
    } catch (e) {
      console.warn("[Deploy-to-Meta] Reuse evaluation failed, creating new:", e instanceof Error ? e.message : e);
    }

    // Creatives aus einem Vorschlag tragen Kennung und Angle im Anzeigennamen (ZV-…)
    const herkunft = await herkunftFuerCreative(creative.id).catch(() => null);

    // 6. Launch campaign on Meta — with reuse decision
    const launchResult = await launchCampaign({
      clientId,
      // Manueller Upload: Anzeige immer pausiert, auch wenn sie in eine laufende Kampagne kommt
      adStatus: "PAUSED",
      adName: herkunft?.adName,
      campaignName,
      objective,
      budget: dailyBudget * 30, // Monthly
      startDate: dateStr,
      targeting: targeting as Record<string, unknown>,
      imageUrl: creative.mediaType === "video" && creative.videoUrl ? (creative.thumbnailUrl || creative.imageUrl || "") : mediaUrl,
      ...(creative.mediaType === "video" && creative.videoUrl ? { format: "video" as const, videoUrl: creative.videoUrl } : {}),
      headline: creative.headline || "",
      primaryText: creative.primaryText || "",
      callToAction: creative.callToAction || "LEARN_MORE",
      linkUrl: linkUrl as string | undefined,
      reuseDecision: reuseDecision?.action !== "CREATE_NEW" ? reuseDecision : undefined,
      funnelStage,
      campaignType: settings?.campaignType,
      bidStrategy: settings?.bidStrategy,
      conversionEvent: settings?.conversionEvent,
      isAiGenerated: creative.source === "batch",
    });

    // 6. Update creative status (metaAdId verbindet das Creative mit der Anzeige, Tagesreport und Testrunde lesen darüber)
    await prisma.generatedCreative.update({
      where: { id: creative.id },
      data: {
        uploadStatus: "published",
        lifecycleStatus: "live",
        ...(launchResult.metaAdId ? { metaAdId: launchResult.metaAdId } : {}),
      },
    });

    // Kreis: Angle und Testrunde für Creatives aus einem Vorschlag. Darf den Upload nie scheitern lassen.
    if (herkunft && launchResult.metaAdId) {
      await nachUpload(clientId, creative.id, { metaAdId: launchResult.metaAdId, metaCampaignId: launchResult.metaCampaignId, kampagnenName: campaignName })
        .catch((err) => console.error("[Deploy-to-Meta] Nachlauf Kreis fehlgeschlagen:", err instanceof Error ? err.message : err));
    }

    // 7. Audit log
    await logMetaAction({
      action: "CAMPAIGN_CREATE",
      source: "USER_MANUAL",
      clientId,
      agencyId,
      userId,
      targetId: launchResult.metaCampaignId || creative.id,
      success: true,
      details: {
        creativeId: creative.id,
        campaignName,
        objective,
        dailyBudget,
        funnelStage,
        metaCampaignId: launchResult.metaCampaignId,
        metaAdSetId: launchResult.metaAdSetId,
        reuseAction: reuseDecision?.action || "CREATE_NEW",
        reuseReasoning: reuseDecision?.reasoning,
        bidStrategy: settings?.bidStrategy,
        campaignType: settings?.campaignType,
      },
    });

    // Build user-friendly message based on what happened
    const reuseAction = reuseDecision?.action || "CREATE_NEW";
    let message: string;
    if (reuseAction === "REUSE_ADD_AD") {
      message = `Ad wurde in bestehende Kampagne integriert — Learnings bleiben erhalten`;
    } else if (reuseAction === "REUSE_ADD_ADSET") {
      message = `Neues Ad Set in bestehender Kampagne erstellt — Kampagnen-Learnings bleiben erhalten`;
    } else {
      message = `Neue Kampagne "${campaignName}" auf Meta erstellt (als Paused)`;
    }

    void logAgencyActivity({
      agencyId,
      userId,
      clientId,
      type: "CREATIVE_DEPLOY",
      surface: "creatives",
      metadata: {
        creativeId: creative.id,
        campaignName,
        metaCampaignId: launchResult.metaCampaignId,
        reuseAction,
      },
    });

    return NextResponse.json({
      success: true,
      message,
      campaign: {
        name: campaignName,
        metaCampaignId: launchResult.metaCampaignId,
        metaAdSetId: launchResult.metaAdSetId,
        status: "DEPLOYED",
        steps: launchResult.steps,
      },
      intelligence: {
        reuseAction,
        reuseReasoning: reuseDecision?.reasoning || "Neue Kampagne erstellt",
        objective,
        dailyBudget,
        bidStrategy: settings?.bidStrategy || "LOWEST_COST",
        campaignType: settings?.campaignType || "ABO",
        settingsReasoning: settings?.reasoning || "Fallback-Settings verwendet",
      },
    });
  } catch (error) {
    console.error("[Deploy-to-Meta] Error:", error);

    // Log failure
    try {
      const clientId = (await prisma.generatedCreative.findUnique({
        where: { id },
        select: { clientId: true, batch: { select: { clientId: true } } },
      }));
      const resolvedClientId = clientId?.clientId || clientId?.batch?.clientId;
      if (resolvedClientId) {
        await logMetaAction({
          action: "CAMPAIGN_CREATE",
          source: "USER_MANUAL",
          clientId: resolvedClientId,
          agencyId,
          userId,
          targetId: id,
          success: false,
          errorMessage: error instanceof Error ? error.message : "Unknown error",
        });
      }
    } catch { /* audit log failure is non-critical */ }

    // Surface known user-actionable errors (page missing, token, blocked) with their original message
    const message = error instanceof Error ? error.message : "Deployment fehlgeschlagen";
    const isUserActionable = /Facebook Page|Meta-Token|Meta-Verbindung|Meta-Schreibaktion blockiert/.test(message);
    return NextResponse.json(
      { error: isUserActionable ? message : "Deployment fehlgeschlagen" },
      { status: isUserActionable ? 400 : 500 },
    );
  }
}
