import { prisma } from "@/lib/prisma";
import type { ManusTaskResult } from "@/lib/manus";
import type { PendingManusTask } from "@prisma/client";
import { trackAiUsage } from "@/lib/ai-usage-tracker";
import type { OperationType } from "@/config/ai-cost-config";

/**
 * Downloads and cleans HTML content from a Manus file URL.
 * Exported so inline paths (ai-service.ts) can reuse the same retry logic.
 */
export async function downloadAndCleanHtml(fileUrls: string[], context?: string): Promise<string | null> {
  const htmlFileUrl = fileUrls.find(u => u.endsWith(".html") || u.includes(".html?"));
  if (!htmlFileUrl) {
    console.error(`[Manus Finalizer] No .html file found in fileUrls${context ? ` (${context})` : ""}:`, fileUrls);
    return null;
  }

  // Retry up to 3 times with exponential backoff — Manus CDN can be slow right after task completion
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      console.log(`[Manus Finalizer] Downloading HTML (attempt ${attempt}/3)${context ? ` for ${context}` : ""}: ${htmlFileUrl.substring(0, 120)}...`);
      const response = await fetch(htmlFileUrl, {
        headers: { "User-Agent": "Mozilla/5.0 (compatible; Zovany/1.0)", Accept: "text/html,*/*" },
      });
      if (!response.ok) {
        console.error(`[Manus Finalizer] HTML download failed (attempt ${attempt}/3): ${response.status} ${response.statusText}`);
        if (attempt < 3) {
          await new Promise(r => setTimeout(r, attempt * 3000)); // 3s, 6s backoff
          continue;
        }
        return null;
      }

      let html = await response.text();
      if (!html || html.trim().length < 50) {
        console.error(`[Manus Finalizer] HTML content too short (${html?.length ?? 0} chars), likely incomplete — retrying`);
        if (attempt < 3) {
          await new Promise(r => setTimeout(r, attempt * 3000));
          continue;
        }
        return null;
      }

      html = html.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "");
      html = html.replace(/\s+on\w+="[^"]*"/gi, "");
      html = html.replace(/\s+on\w+='[^']*'/gi, "");
      console.log(`[Manus Finalizer] HTML downloaded and cleaned: ${html.length} chars`);
      return html;
    } catch (error) {
      console.error(`[Manus Finalizer] HTML download error (attempt ${attempt}/3):`, error instanceof Error ? error.message : error);
      if (attempt < 3) {
        await new Promise(r => setTimeout(r, attempt * 3000));
        continue;
      }
      return null;
    }
  }
  return null;
}

/**
 * Finalize a deferred Manus task by updating the target record (styleguide, strategy, etc.).
 * Called by the cron poller when a task completes or fails.
 *
 * @param task - The PendingManusTask record
 * @param result - The Manus task result (null if task failed/timed out)
 * @param errorMessage - Error message if the task failed
 */
export async function finalizeManusTask(
  task: PendingManusTask,
  result: ManusTaskResult | null,
  errorMessage?: string
): Promise<void> {
  // Track AI usage & debit credits for deferred tasks
  // This was previously missing — deferred tasks got free service
  await trackDeferredTaskUsage(task, result, errorMessage);

  switch (task.operationType) {
    case "styleguide":
      await finalizeStyleguide(task, result, errorMessage);
      break;
    case "strategy":
      await finalizeStrategy(task, result, errorMessage);
      break;
    default:
      console.warn(`Unknown operation type for finalization: ${task.operationType}`);
  }
}

/**
 * Track AI usage for a deferred Manus task.
 * Called when the cron poller finalizes a task that outlived inline polling.
 * This ensures costs are logged, monthly aggregates updated, and credits debited.
 */
async function trackDeferredTaskUsage(
  task: PendingManusTask,
  result: ManusTaskResult | null,
  errorMessage?: string
): Promise<void> {
  try {
    // Calculate approximate duration from when the task was created until now
    const durationMs = Date.now() - task.createdAt.getTime();

    await trackAiUsage({
      clientId: task.clientId,
      provider: "manus",
      operationType: task.operationType as OperationType,
      taskCount: 1,
      creditUsage: result?.creditUsage ?? null,
      durationMs,
      success: !!result && !errorMessage,
      errorMessage: errorMessage || undefined,
    });

    if (result && !errorMessage) {
      console.log(
        `[AI Cost] Deferred Manus task tracked: ${task.operationType} for client ${task.clientId} ` +
        `(credits: ${result.creditUsage ?? "fallback"})`
      );
    }
  } catch (error) {
    // Don't let tracking failure prevent task finalization
    console.error(
      "[AI Cost] Failed to track deferred Manus task:",
      error instanceof Error ? error.message : "Unknown error"
    );
  }
}

async function finalizeStyleguide(
  task: PendingManusTask,
  result: ManusTaskResult | null,
  errorMessage?: string
): Promise<void> {
  if (!result || errorMessage) {
    await prisma.styleguide.upsert({
      where: { clientId: task.clientId },
      create: { clientId: task.clientId, colors: [], typography: "{}", toneOfVoice: "", brandValues: [], status: "FAILED" },
      update: { status: "FAILED" },
    });
    // Also reset client workflowStatus so the UI isn't stuck at "ANALYZING"
    await prisma.client.update({
      where: { id: task.clientId },
      data: { workflowStatus: "IDLE" },
    });
    console.log(`[Manus Finalizer] Client ${task.clientId} workflowStatus → IDLE (styleguide error: ${errorMessage})`);
    return;
  }

  const htmlContent = await downloadAndCleanHtml(result.fileUrls, `styleguide client ${task.clientId}`);

  if (!htmlContent) {
    console.error(`[Manus Finalizer] WARNING: Styleguide for client ${task.clientId} completed but HTML download failed. fileUrls:`, result.fileUrls);
  }

  // SAFETY: Never overwrite a COMPLETED styleguide with FAILED
  const targetStatus = htmlContent ? "COMPLETED" : "FAILED";
  if (targetStatus === "FAILED") {
    const existing = await prisma.styleguide.findUnique({ where: { clientId: task.clientId }, select: { status: true } });
    if (existing?.status === "COMPLETED") {
      console.log(`[Manus Finalizer] HTML download failed but styleguide already COMPLETED — keeping COMPLETED for client ${task.clientId}`);
      return;
    }
  }

  await prisma.styleguide.upsert({
    where: { clientId: task.clientId },
    create: {
      clientId: task.clientId,
      colors: [],
      typography: "{}",
      toneOfVoice: "",
      brandValues: [],
      manusOutputUrl: result.taskUrl,
      manusTaskId: result.taskId,
      manusHtmlContent: htmlContent,
      status: targetStatus,
    },
    update: {
      manusOutputUrl: result.taskUrl,
      manusTaskId: result.taskId,
      manusHtmlContent: htmlContent,
      status: targetStatus,
    },
  });

  console.log(`Styleguide finalized for client ${task.clientId} via cron poller (html: ${htmlContent ? `${htmlContent.length} chars` : "MISSING"})`);

  // Update client workflowStatus — this was missing, causing "ANALYZING" to get stuck
  const finalStatus = htmlContent ? "COMPLETED" : "FAILED";
  if (finalStatus === "COMPLETED") {
    // Run remaining workflow steps (shared with runFullAnalysisWorkflow)
    try {
      const { runPostStyleguideSteps } = await import("@/services/ai-service");
      await runPostStyleguideSteps(task.clientId);
    } catch (err) {
      console.error("[Manus Finalizer] Post-styleguide steps failed (non-fatal):", err instanceof Error ? err.message : "Unknown");
    }

    await prisma.client.update({
      where: { id: task.clientId },
      data: { workflowStatus: "READY" },
    });
    console.log(`[Manus Finalizer] Client ${task.clientId} workflowStatus → READY`);
  } else {
    await prisma.client.update({
      where: { id: task.clientId },
      data: { workflowStatus: "IDLE" },
    });
    console.log(`[Manus Finalizer] Client ${task.clientId} workflowStatus → IDLE (styleguide failed)`);
  }
}

async function finalizeStrategy(
  task: PendingManusTask,
  result: ManusTaskResult | null,
  errorMessage?: string
): Promise<void> {
  const strategyId = task.targetRecordId;
  if (!strategyId) {
    console.error(`[Manus Finalizer] No targetRecordId for strategy task ${task.id}`);
    // Mark pending task as failed so it doesn't get polled forever
    await prisma.pendingManusTask.update({
      where: { id: task.id },
      data: { status: "FAILED", error: "Missing targetRecordId" },
    }).catch(() => {});
    return;
  }

  if (!result || errorMessage) {
    await prisma.strategy.update({
      where: { id: strategyId },
      data: { status: "FAILED" },
    });
    // Reset workflowStatus so the UI isn't stuck
    await prisma.client.update({
      where: { id: task.clientId },
      data: { workflowStatus: "READY" },
    });
    console.log(`[Manus Finalizer] Strategy ${strategyId} failed: ${errorMessage} → workflowStatus=READY`);
    return;
  }

  const htmlContent = await downloadAndCleanHtml(result.fileUrls, `strategy ${strategyId}`);

  const strategyStatus = htmlContent ? "COMPLETED" : "FAILED";
  await prisma.strategy.update({
    where: { id: strategyId },
    data: {
      manusOutputUrl: result.taskUrl,
      manusTaskId: result.taskId,
      manusHtmlContent: htmlContent,
      status: strategyStatus,
    },
  });

  if (htmlContent) {
    // Post-process: Extract structured strategy data via Gemini
    try {
      const client = await prisma.client.findUnique({
        where: { id: task.clientId },
        select: { agencyId: true },
      });
      if (client) {
        const { extractStructuredStrategy } = await import("@/services/ai-service");
        const structuredStrategy = await extractStructuredStrategy(task.clientId, strategyId, client.agencyId, htmlContent);
        if (structuredStrategy?.targetPersonas?.length) {
          await prisma.strategy.update({
            where: { id: strategyId },
            data: {
              structuredData: JSON.stringify(structuredStrategy),
              targetAudienceDetails: JSON.stringify({
                primaryPersona: structuredStrategy.targetPersonas[0] || null,
                secondaryPersona: structuredStrategy.targetPersonas[1] || null,
                allPersonas: structuredStrategy.targetPersonas,
              }),
            },
          });
        }
        console.log(`[Manus Finalizer] Strategy ${strategyId} structured data extracted`);
      }
    } catch (err) {
      console.error("[Manus Finalizer] Strategy post-processing failed (non-fatal):", err instanceof Error ? err.message : "Unknown");
    }

    // Enrich client brain (shared with inline strategy path)
    try {
      const { runPostStrategySteps } = await import("@/services/ai-service");
      await runPostStrategySteps(task.clientId, strategyId);
    } catch (err) {
      console.error("[Manus Finalizer] Strategy brain enrichment failed (non-fatal):", err instanceof Error ? err.message : "Unknown");
    }

    await prisma.client.update({
      where: { id: task.clientId },
      data: { workflowStatus: "READY" },
    });
    console.log(`[Manus Finalizer] Strategy ${strategyId} finalized → client workflowStatus=READY (html: ${htmlContent.length} chars)`);
  } else {
    // HTML download failed — reset workflowStatus so UI isn't stuck
    await prisma.client.update({
      where: { id: task.clientId },
      data: { workflowStatus: "READY" },
    });
    console.log(`[Manus Finalizer] Strategy ${strategyId} finalized → FAILED (no HTML content) → workflowStatus=READY`);
  }
}
