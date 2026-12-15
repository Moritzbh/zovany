import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getManusClient, pollManusTask, MAX_CRON_POLL_ATTEMPTS } from "@/lib/manus";
import { finalizeManusTask } from "@/services/manus-finalizer";

export const maxDuration = 60; // 1 minute — lightweight polling job

/** Network / transient errors that should NOT immediately fail a task */
const TRANSIENT_ERROR_PATTERNS = [
  "fetch failed",
  "ECONNREFUSED",
  "ECONNRESET",
  "ETIMEDOUT",
  "socket hang up",
  "network",
  "503",
  "502",
  "429",
  "rate limit",
];

function isTransientError(msg: string): boolean {
  const lower = msg.toLowerCase();
  return TRANSIENT_ERROR_PATTERNS.some(p => lower.includes(p.toLowerCase()));
}

/**
 * Cron endpoint that polls pending Manus tasks that outlived inline polling.
 * Runs every minute via Vercel Cron.
 */
export async function GET(req: Request) {
  // Verify cron secret (Vercel sets this header)
  const authHeader = req.headers.get("authorization");
  if (!process.env.CRON_SECRET || authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Kill-Switch: Skip polling entirely when Manus is disabled
  if (process.env.MANUS_DISABLED === "true") {
    return NextResponse.json({ skipped: true, reason: "MANUS_DISABLED=true" });
  }

  const pendingTasks = await prisma.pendingManusTask.findMany({
    where: { status: "POLLING" },
    orderBy: { createdAt: "asc" },
    take: 5, // Process max 5 at a time
  });

  if (pendingTasks.length === 0) {
    return NextResponse.json({ message: "No pending tasks", polled: 0 });
  }

  const client = getManusClient();
  const results: Array<{ taskId: string; status: string; error?: string }> = [];

  for (const task of pendingTasks) {
    // Atomic claim: only proceed if we can transition POLLING → PROCESSING
    // This prevents double-processing when multiple cron instances overlap
    const claimed = await prisma.pendingManusTask.updateMany({
      where: { id: task.id, status: "POLLING" },
      data: { status: "PROCESSING" },
    });
    if (claimed.count === 0) {
      // Another instance already claimed this task — skip
      results.push({ taskId: task.manusTaskId, status: "skipped" });
      continue;
    }

    try {
      const result = await pollManusTask(client, task.manusTaskId);

      if (result) {
        // Task completed — finalize it (update styleguide/strategy/etc.)
        await finalizeManusTask(task, result);

        await prisma.pendingManusTask.update({
          where: { id: task.id },
          data: { status: "COMPLETED", completedAt: new Date(), lastPolledAt: new Date() },
        });

        results.push({ taskId: task.manusTaskId, status: "completed" });
      } else {
        // Still running — increment attempts
        const newAttempts = task.attempts + 1;
        const maxAttempts = MAX_CRON_POLL_ATTEMPTS;

        if (newAttempts >= maxAttempts) {
          await prisma.pendingManusTask.update({
            where: { id: task.id },
            data: { status: "FAILED", error: "Max polling attempts exceeded", lastPolledAt: new Date(), attempts: newAttempts },
          });

          // Also mark the target record as failed
          await finalizeManusTask(task, null, "Timeout: Manus-Aufgabe hat nach 30 Minuten nicht geantwortet.");

          results.push({ taskId: task.manusTaskId, status: "timeout" });
        } else {
          // Release back to POLLING so next cron run picks it up
          await prisma.pendingManusTask.update({
            where: { id: task.id },
            data: { status: "POLLING", lastPolledAt: new Date(), attempts: newAttempts },
          });
          results.push({ taskId: task.manusTaskId, status: "still_running" });
        }
      }
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : "Unknown error";
      const newAttempts = task.attempts + 1;

      if (isTransientError(errMsg) && newAttempts < MAX_CRON_POLL_ATTEMPTS) {
        // Transient error — release back to POLLING, don't mark as failed
        console.warn(`[Manus Cron] Transient error for task ${task.manusTaskId} (attempt ${newAttempts}): ${errMsg}`);
        await prisma.pendingManusTask.update({
          where: { id: task.id },
          data: { status: "POLLING", lastPolledAt: new Date(), attempts: newAttempts },
        });
        results.push({ taskId: task.manusTaskId, status: "transient_error", error: errMsg });
      } else {
        // Confirmed failure or max attempts exhausted
        await prisma.pendingManusTask.update({
          where: { id: task.id },
          data: { status: "FAILED", error: errMsg, lastPolledAt: new Date(), attempts: newAttempts },
        });

        // Mark target record as failed
        await finalizeManusTask(task, null, errMsg);

        results.push({ taskId: task.manusTaskId, status: "failed", error: errMsg });
      }
    }
  }

  // ── Stuck-Task Detector ──
  // Find styleguides/strategies stuck in GENERATING for >45 min with no PendingManusTask
  const stuckCutoff = new Date(Date.now() - 45 * 60 * 1000);
  let stuckFixed = 0;

  try {
    // SAFETY: Only target GENERATING styleguides — COMPLETED must never be overwritten
    const stuckStyleguides = await prisma.styleguide.findMany({
      where: { status: "GENERATING", updatedAt: { lt: stuckCutoff } },
      select: { clientId: true, manusTaskId: true },
    });

    for (const sg of stuckStyleguides) {
      if (sg.manusTaskId) {
        const hasPending = await prisma.pendingManusTask.findUnique({
          where: { manusTaskId: sg.manusTaskId },
          select: { id: true },
        });
        if (hasPending) continue; // Cron is still handling it
      }
      // No safety net — mark as FAILED
      await prisma.styleguide.update({
        where: { clientId: sg.clientId },
        data: { status: "FAILED" },
      });
      await prisma.client.update({
        where: { id: sg.clientId },
        data: { workflowStatus: "IDLE" },
      });
      console.log(`[Stuck Detector] Styleguide for client ${sg.clientId} was stuck in GENERATING — marked FAILED`);
      stuckFixed++;
    }

    const stuckStrategies = await prisma.strategy.findMany({
      where: { status: "GENERATING", createdAt: { lt: stuckCutoff } },
      select: { id: true, clientId: true, manusTaskId: true },
    });

    for (const st of stuckStrategies) {
      if (st.manusTaskId) {
        const hasPending = await prisma.pendingManusTask.findUnique({
          where: { manusTaskId: st.manusTaskId },
          select: { id: true },
        });
        if (hasPending) continue;
      }
      await prisma.strategy.update({
        where: { id: st.id },
        data: { status: "FAILED" },
      });
      console.log(`[Stuck Detector] Strategy ${st.id} for client ${st.clientId} was stuck in GENERATING — marked FAILED`);
      stuckFixed++;
    }
  } catch (err) {
    console.error("[Stuck Detector] Error:", err instanceof Error ? err.message : err);
  }

  return NextResponse.json({ polled: results.length, results, stuckFixed });
}
