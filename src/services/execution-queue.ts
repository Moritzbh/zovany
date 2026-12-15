/**
 * Execution Queue Service
 *
 * Closed-loop: Creative → Execution → Analysis
 *
 * Checks for PLANNED creatives whose scheduledDate has arrived,
 * then automatically creates Campaign → AdSet → Ad on Meta.
 *
 * Flow:
 * 1. Find creatives with status APPROVED + scheduledDate <= now
 * 2. Group by client
 * 3. For each client: check Meta connection + permissions
 * 4. Create or reuse campaign
 * 5. Create ad set + ad
 * 6. Update creative status to PUBLISHED
 * 7. Log execution in audit trail
 *
 * This runs as part of the brain cycle or via cron.
 */

import { prisma } from "@/lib/prisma";
import { launchCampaign } from "@/services/campaign-service";
import { getMetaCredentials } from "@/lib/meta-credentials";
import { isMetaWriteAllowed } from "@/lib/meta-safety";
import { getOrCreateSettings, evaluateCampaignReuse, type SmartCampaignSettings } from "@/services/campaign-intelligence";
import { notifyDeploymentComplete } from "@/services/notification-service";
import { checkDeploymentPolicies } from "@/services/deployment-policies";
import { herkunftFuerCreative, nachUpload } from "@/services/kreis-service";

export interface ExecutionResult {
  clientId: string;
  executed: number;
  skipped: number;
  failed: number;
  errors: string[];
}

/**
 * Process the execution queue for a specific client.
 * Finds all APPROVED creatives with scheduledDate <= now and publishes them.
 */
export async function processExecutionQueue(clientId: string): Promise<ExecutionResult> {
  const result: ExecutionResult = {
    clientId,
    executed: 0,
    skipped: 0,
    failed: 0,
    errors: [],
  };

  try {
    // Find ready-to-publish creatives
    // SCHEDULING GATE: Only publish if approvalStatus === "approved"
    // Accept uploadStatus "scheduled", "ready_for_publish", OR null (legacy creatives without uploadStatus)
    const readyCreatives = await prisma.generatedCreative.findMany({
      where: {
        AND: [
          { OR: [{ clientId, source: "manual" }, { batch: { clientId } }] },
          { approvalStatus: "approved" },
          { uploadStatus: { notIn: ["published", "failed", "waiting_for_approval"] } },
          // Deploy if: no scheduledDate (= deploy immediately) OR scheduledDate has passed
          { OR: [{ scheduledDate: null }, { scheduledDate: { lte: new Date() } }] },
          { metaAdId: null },
        ],
      },
      include: {
        product: { select: { title: true } },
      },
    });

    // Also find creatives that are scheduled but NOT approved — mark as waiting
    const blockedCreatives = await prisma.generatedCreative.findMany({
      where: {
        OR: [
          { clientId, source: "manual" },
          { batch: { clientId } },
        ],
        approvalStatus: { not: "approved" },
        scheduledDate: { lte: new Date() },
        uploadStatus: { not: "published" },
      },
      select: { id: true },
    });

    if (blockedCreatives.length > 0) {
      await prisma.generatedCreative.updateMany({
        where: { id: { in: blockedCreatives.map((c) => c.id) } },
        data: { uploadStatus: "waiting_for_approval" },
      });
      result.skipped += blockedCreatives.length;
      result.errors.push(`${blockedCreatives.length} Creatives blockiert — Kundenfreigabe fehlt`);
    }

    if (readyCreatives.length === 0) {
      return result;
    }

    // Check deployment policies (budget cap, max campaigns, cooldown, etc.)
    const policyCheck = await checkDeploymentPolicies(clientId);
    if (!policyCheck.allowed) {
      result.skipped = readyCreatives.length;
      result.errors.push(`Policy blockiert: ${policyCheck.reason}`);
      console.warn(`[ExecutionQueue] Policy blocked for client ${clientId}: ${policyCheck.reason} (${policyCheck.policy})`);
      return result;
    }

    // Check Meta connection
    const credentials = await getMetaCredentials(clientId);
    if (!credentials) {
      result.skipped = readyCreatives.length;
      result.errors.push("Keine Meta-Verbindung — Creatives bleiben als APPROVED");
      return result;
    }

    // Check write permission
    const writeAllowed = await isMetaWriteAllowed({
      clientId,
      action: "AD_CREATE",
      source: "BRAIN_AUTONOMOUS",
      targetId: "execution-queue",
    });

    if (!writeAllowed.allowed) {
      // Plan-only mode: mark as PLANNED but don't publish
      await prisma.generatedCreative.updateMany({
        where: { id: { in: readyCreatives.map((c) => c.id) } },
        data: { status: "APPROVED" }, // Keep approved, don't change
      });
      result.skipped = readyCreatives.length;
      result.errors.push(`ads_management fehlt: ${writeAllowed.reason}`);
      return result;
    }

    // Load client for campaign naming
    const client = await prisma.client.findUnique({
      where: { id: clientId },
      select: { name: true, website: true },
    });

    // ── Multi-Variant Ad Sets ──
    // Group creatives by funnel stage so multiple creatives share the same Ad Set.
    // Meta best practice: 3-6 ads per ad set for A/B testing.
    const grouped = new Map<string, typeof readyCreatives>();
    for (const creative of readyCreatives) {
      const key = creative.funnelStage || "BOFU";
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key)!.push(creative);
    }

    // Process each funnel stage group
    for (const [funnelStage, groupCreatives] of grouped) {
      // Get campaign settings once per group (same funnel stage = same settings)
      const firstCreative = groupCreatives[0];
      let settings: Awaited<ReturnType<typeof getOrCreateSettings>> | null = null;
      try {
        settings = await getOrCreateSettings(clientId, {
          id: firstCreative.id,
          headline: firstCreative.headline || "",
          primaryText: firstCreative.primaryText || "",
          format: firstCreative.format || "SINGLE_IMAGE",
          platform: firstCreative.platform || "META",
          funnelStage: firstCreative.funnelStage || null,
          campaignType: firstCreative.campaignType || null,
          callToAction: firstCreative.callToAction || "LEARN_MORE",
        });
      } catch (e) {
        console.warn(`[ExecutionQueue] Campaign intelligence failed for group ${funnelStage}:`, e instanceof Error ? e.message : e);
      }

      const dateStr = new Date().toISOString().split("T")[0];
      const objective = settings?.objective
        || (funnelStage === "BOFU" ? "OUTCOME_SALES"
          : funnelStage === "MOFU" ? "OUTCOME_TRAFFIC"
          : "OUTCOME_AWARENESS");
      const budget = settings?.dailyBudget || 20;
      const targeting = settings?.targeting || {
        geoLocations: { countries: ["DE"] },
        ageMin: 18,
        ageMax: 65,
      };
      const linkUrl = settings?.linkUrl || client?.website || undefined;
      const campaignName = settings?.campaignName
        || `${client?.name || "Client"} — ${funnelStage} — ${dateStr}`;

      // Evaluate campaign reuse once for the group
      let reuseDecision: Awaited<ReturnType<typeof evaluateCampaignReuse>> | undefined;
      try {
        reuseDecision = await evaluateCampaignReuse(clientId, {
          campaignName,
          campaignType: settings?.campaignType || "ABO",
          objective,
          dailyBudget: budget as number,
          bidStrategy: settings?.bidStrategy || "LOWEST_COST",
          targeting: targeting as SmartCampaignSettings["targeting"],
          placements: settings?.placements || "AUTOMATIC",
          linkUrl: (linkUrl || "") as string,
          reasoning: settings?.reasoning || "",
        }, funnelStage);
        console.log(`[ExecutionQueue] Reuse decision for group ${funnelStage}: ${reuseDecision.action} — ${reuseDecision.reasoning}`);
      } catch (e) {
        console.warn(`[ExecutionQueue] Reuse evaluation failed for group ${funnelStage}:`, e instanceof Error ? e.message : e);
      }

      // Launch first creative — this creates the campaign + ad set (or reuses)
      // Then add remaining creatives as additional ads to the same ad set
      let lastLaunchResult: Awaited<ReturnType<typeof launchCampaign>> | null = null;

      for (let i = 0; i < groupCreatives.length && i < 6; i++) { // Max 6 ads per ad set
        const creative = groupCreatives[i];
        try {
          const mediaUrl = creative.imageUrl || creative.videoUrl;
          if (!mediaUrl) {
            result.skipped++;
            continue;
          }

          // First creative uses the original reuse decision
          // Subsequent creatives reuse the campaign+adset from the first launch
          let creativeReuseDecision = i === 0
            ? (reuseDecision?.action !== "CREATE_NEW" ? reuseDecision : undefined)
            : undefined;

          // After first creative, add to the same ad set
          if (i > 0 && lastLaunchResult?.metaCampaignId && lastLaunchResult?.metaAdSetId) {
            creativeReuseDecision = {
              action: "REUSE_ADD_AD" as const,
              existingCampaignId: lastLaunchResult.campaignId,
              metaCampaignId: lastLaunchResult.metaCampaignId,
              existingAdSetId: undefined,
              metaAdSetId: lastLaunchResult.metaAdSetId,
              reasoning: `Multi-Variant: Creative ${i + 1}/${Math.min(groupCreatives.length, 6)} zum selben Ad Set hinzufügen.`,
            };
          }

          // Creatives aus einem Vorschlag tragen Kennung und Angle im Anzeigennamen (ZV-…)
          const herkunft = await herkunftFuerCreative(creative.id).catch(() => null);

          const launchResult = await launchCampaign({
            clientId,
            // Anzeigen aus der Warteschlange immer pausiert, auch in laufenden Kampagnen
            adStatus: "PAUSED",
            adName: herkunft?.adName,
            campaignName: i === 0 ? campaignName : `${campaignName} - Ad ${i + 1}`,
            objective,
            budget: (budget as number) * 30,
            startDate: dateStr,
            targeting: targeting as Record<string, unknown>,
            imageUrl: creative.mediaType === "video" && creative.videoUrl ? (creative.thumbnailUrl || creative.imageUrl || "") : mediaUrl,
            ...(creative.mediaType === "video" && creative.videoUrl ? { format: "video" as const, videoUrl: creative.videoUrl } : {}),
            headline: creative.headline || "",
            primaryText: creative.primaryText || "",
            callToAction: creative.callToAction || "LEARN_MORE",
            linkUrl: linkUrl as string | undefined,
            reuseDecision: creativeReuseDecision,
            funnelStage,
            campaignType: settings?.campaignType,
            bidStrategy: settings?.bidStrategy,
            conversionEvent: settings?.conversionEvent,
          });

          // Save first result for reuse by subsequent creatives
          if (i === 0) lastLaunchResult = launchResult;

          // Mark as published + link Meta Ad ID for performance tracking
          await prisma.generatedCreative.update({
            where: { id: creative.id },
            data: {
              status: "APPROVED",
              lifecycleStatus: "live",
              uploadStatus: "published",
              metaAdId: launchResult.metaAdId || undefined,
            },
          });

          // Kreis: Angle und Testrunde für Creatives aus einem Vorschlag. Darf den Upload nie scheitern lassen.
          if (herkunft && launchResult.metaAdId) {
            await nachUpload(clientId, creative.id, { metaAdId: launchResult.metaAdId, metaCampaignId: launchResult.metaCampaignId, kampagnenName: campaignName })
              .catch((err) => console.error(`[ExecutionQueue] Nachlauf Kreis fehlgeschlagen für ${creative.id}:`, err instanceof Error ? err.message : err));
          }

          result.executed++;
        } catch (error) {
          result.failed++;

          // Mark as failed
          await prisma.generatedCreative.update({
            where: { id: creative.id },
            data: { uploadStatus: "failed" },
          }).catch(() => {});

          result.errors.push(`Creative ${creative.id}: ${error instanceof Error ? error.message : "Unknown"}`);
          console.error(`[ExecutionQueue] Failed for creative ${creative.id}:`, error);
        }
      }

      if (groupCreatives.length > 1) {
        console.log(`[ExecutionQueue] Group ${funnelStage}: ${Math.min(groupCreatives.length, 6)} creatives → 1 Ad Set (Multi-Variant)`);
      }
    }

    console.log(
      `[ExecutionQueue] Client ${clientId}: ${result.executed} executed, ${result.skipped} skipped, ${result.failed} failed`
    );

    // Send deployment notification (fire-and-forget)
    if (result.executed > 0 || result.failed > 0) {
      const clientWithAgency = await prisma.client.findUnique({
        where: { id: clientId },
        select: { name: true, agencyId: true },
      });
      if (clientWithAgency?.agencyId) {
        notifyDeploymentComplete({
          agencyId: clientWithAgency.agencyId,
          clientId,
          clientName: clientWithAgency.name || "Unbekannter Kunde",
          executed: result.executed,
          failed: result.failed,
          skipped: result.skipped,
          errors: result.errors,
        }).catch((err) => {
          console.error("[ExecutionQueue] Notification failed:", err);
        });
      }
    }

    return result;
  } catch (error) {
    result.errors.push(error instanceof Error ? error.message : "Unknown error");
    console.error(`[ExecutionQueue] Error for client ${clientId}:`, error);
    return result;
  }
}

/**
 * Process execution queue for ALL clients.
 * Called by brain cycle cron or manually.
 */
export async function processAllExecutionQueues(): Promise<ExecutionResult[]> {
  // Find all clients that have approved creatives ready for deploy
  const clientIds = await prisma.generatedCreative.findMany({
    where: {
      status: "APPROVED",
      approvalStatus: "approved",
      metaAdId: null,
      OR: [{ scheduledDate: null }, { scheduledDate: { lte: new Date() } }],
    },
    select: { clientId: true, batch: { select: { clientId: true } } },
    distinct: ["clientId"],
  });

  // Deduplicate client IDs (manual creatives have clientId, batch ones have batch.clientId)
  const uniqueClientIds = new Set<string>();
  for (const c of clientIds) {
    if (c.clientId) uniqueClientIds.add(c.clientId);
    if (c.batch?.clientId) uniqueClientIds.add(c.batch.clientId);
  }

  const results: ExecutionResult[] = [];
  for (const clientId of uniqueClientIds) {
    const result = await processExecutionQueue(clientId);
    results.push(result);
  }

  return results;
}
