import { NextResponse } from "next/server";
import { brandZugriff } from "@/lib/brand-zugriff";
import { prisma } from "@/lib/prisma";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  // Lesen auch für Gäste mit Brand-Freigabe (lib/brand-zugriff)
  const z = await brandZugriff(id, { methode: "GET" });
  if (z.error) return z.error;

  const client = await prisma.client.findFirst({
    where: { id, agencyId: z.agencyId },
    include: {
      styleguide: true,
      competitors: { orderBy: { createdAt: "desc" } },
      marketAnalysis: true,
      strategies: { orderBy: { createdAt: "desc" } },
      campaigns: { orderBy: { createdAt: "desc" } },
      portalAccess: {
        select: {
          id: true,
          token: true,
          subdomain: true,
          email: true,
          isActive: true,
          users: {
            select: {
              id: true,
              email: true,
              name: true,
              status: true,
              createdAt: true,
            },
            orderBy: { createdAt: "asc" },
          },
        },
      },
      _count: { select: { creativeBatches: true } },
    },
  });

  if (!client) {
    return NextResponse.json(
      { error: "Kunde nicht gefunden" },
      { status: 404 }
    );
  }

  // Check if a Manus task is actively being polled by the cron poller
  const pendingManusTask = await prisma.pendingManusTask.findFirst({
    where: { clientId: id, status: "POLLING" },
    select: { id: true, createdAt: true, attempts: true },
  });

  // Auto-detect stale analysis: only if ANALYZING AND no active PendingManusTask
  if (client.workflowStatus === "ANALYZING") {
    if (pendingManusTask) {
      // A task is actively being polled — NOT stale, analysis is running
      // But check if the PendingManusTask itself is stuck (>45 min since creation)
      const TASK_STALE_MS = 50 * 60 * 1000;
      const taskAge = Date.now() - new Date(pendingManusTask.createdAt).getTime();
      if (taskAge > TASK_STALE_MS) {
        // PendingManusTask exists but is very old — mark as failed
        await prisma.pendingManusTask.update({
          where: { id: pendingManusTask.id },
          data: { status: "FAILED", error: "Stale: task exceeded 50 min" },
        });
        const newStatus = client.styleguide?.status === "COMPLETED" ? "READY" : "IDLE";
        await prisma.client.update({
          where: { id: client.id },
          data: { workflowStatus: newStatus },
        });
        client.workflowStatus = newStatus;
      }
      // Otherwise, task is still active — keep ANALYZING
    } else {
      // No PendingManusTask — check by updatedAt timestamp
      const STALE_THRESHOLD_MS = 50 * 60 * 1000;
      const updatedAt = new Date(client.updatedAt).getTime();
      if (Date.now() - updatedAt > STALE_THRESHOLD_MS) {
        const newStatus = client.styleguide?.status === "COMPLETED" ? "READY" : "IDLE";
        await prisma.client.update({
          where: { id: client.id },
          data: { workflowStatus: newStatus },
        });
        client.workflowStatus = newStatus;
      }
    }
  }

  // If styleguide status is GENERATING but workflowStatus is not ANALYZING,
  // check if a PendingManusTask exists and fix the inconsistency
  // SAFETY: Only target GENERATING — COMPLETED must never be overwritten
  if (client.styleguide?.status === "GENERATING" && client.workflowStatus !== "ANALYZING") {
    if (pendingManusTask) {
      // A cron task is still polling — sync workflowStatus back to ANALYZING
      await prisma.client.update({
        where: { id: client.id },
        data: { workflowStatus: "ANALYZING" },
      });
      client.workflowStatus = "ANALYZING";
    } else {
      // No pending task and styleguide stuck at GENERATING — mark as failed
      await prisma.styleguide.update({
        where: { clientId: client.id },
        data: { status: "FAILED" },
      });
      client.styleguide.status = "FAILED";
    }
  }

  // Same inconsistency check for strategies stuck at GENERATING
  const stuckStrategy = client.strategies?.find(s => s.status === "GENERATING");
  if (stuckStrategy) {
    const strategyPendingTask = await prisma.pendingManusTask.findFirst({
      where: { clientId: id, operationType: "strategy", status: "POLLING" },
      select: { id: true, createdAt: true },
    });
    if (strategyPendingTask) {
      // Check if the strategy pending task is stale (>45 min)
      const taskAge = Date.now() - new Date(strategyPendingTask.createdAt).getTime();
      if (taskAge > 50 * 60 * 1000) {
        await prisma.pendingManusTask.update({
          where: { id: strategyPendingTask.id },
          data: { status: "FAILED", error: "Stale: strategy task exceeded 50 min" },
        });
        await prisma.strategy.update({
          where: { id: stuckStrategy.id },
          data: { status: "FAILED" },
        });
        stuckStrategy.status = "FAILED";
      }
    } else {
      // No pending task and strategy stuck at GENERATING — mark as failed
      await prisma.strategy.update({
        where: { id: stuckStrategy.id },
        data: { status: "FAILED" },
      });
      stuckStrategy.status = "FAILED";
    }
  }

  // Return enriched response with analysis status info
  const analysisInfo = pendingManusTask ? {
    hasPendingTask: true,
    pendingTaskAttempts: pendingManusTask.attempts,
    pendingTaskAge: Date.now() - new Date(pendingManusTask.createdAt).getTime(),
  } : { hasPendingTask: false };

  // Gäste sehen weder Meta-Token noch Portal-Zugänge (Verbindungen und Einladungen gehören der Agentur)
  if (z.rolle !== "agentur") {
    return NextResponse.json({ client: { ...client, metaAccessToken: null, portalAccess: null }, analysisInfo, rolle: z.rolle });
  }

  return NextResponse.json({ client, analysisInfo });
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  // Stammdaten der Brand ändern: nur die Agentur, der die Brand gehört
  const z = await brandZugriff(id, { methode: "PUT", nurAgentur: true });
  if (z.error) return z.error;

  const body = await req.json();

  const allowedFields = [
    "name",
    "website",
    "instagramUrl",
    "tiktokUrl",
    "industry",
    "targetAudience",
    "budgetRange",
    "goals",
    "businessType",
    "geoTargetingScope",
    "funnelUrlTofu",
    "funnelUrlMofu",
    "funnelUrlBofu",
    "logoUrl",
  ] as const;

  const data: Record<string, string | boolean | Date | null> = {};
  for (const field of allowedFields) {
    if (field in body) {
      data[field] = body[field] ?? null;
    }
  }

  // Handle geoTargeting separately (JSON field)
  if ("geoTargeting" in body) {
    data.geoTargeting = body.geoTargeting ?? null;
  }

  // Handle logo rights confirmation separately (boolean + timestamp)
  if ("logoRightsConfirmed" in body) {
    data.logoRightsConfirmed = body.logoRightsConfirmed === true;
    data.logoRightsConfirmedAt = body.logoRightsConfirmed === true ? new Date() : null;
  }

  const client = await prisma.client.update({
    where: { id },
    data,
  });

  return NextResponse.json({ client });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  // Brand löschen: nur die Agentur, der die Brand gehört
  const z = await brandZugriff(id, { methode: "DELETE", nurAgentur: true });
  if (z.error) return z.error;

  // onDelete: Cascade in schema handles all related records automatically
  await prisma.client.delete({ where: { id } });

  return NextResponse.json({ success: true });
}
