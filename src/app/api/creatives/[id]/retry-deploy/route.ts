/**
 * POST /api/creatives/[id]/retry-deploy
 *
 * Retry deployment for a failed creative.
 * Resets uploadStatus from "failed" and triggers the execution queue.
 */

import { NextResponse } from "next/server";
import { brandZugriff } from "@/lib/brand-zugriff";
import { prisma } from "@/lib/prisma";
import { processExecutionQueue } from "@/services/execution-queue";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  // Brand des Creatives (direkt oder über den Batch); erneut hochladen ins Werbekonto nur für die Agentur der Brand
  const brand = await prisma.generatedCreative.findUnique({ where: { id }, select: { clientId: true, batch: { select: { clientId: true } } } });
  const brandId = brand?.clientId || brand?.batch?.clientId;
  if (!brandId) {
    return NextResponse.json({ error: "Creative nicht gefunden" }, { status: 404 });
  }
  const z = await brandZugriff(brandId, { methode: "POST", nurAgentur: true });
  if (z.error) return z.error;

  const creative = await prisma.generatedCreative.findFirst({
    where: {
      id,
      OR: [
        { clientId: z.client.id },
        { batch: { clientId: z.client.id } },
      ],
    },
    select: {
      id: true,
      clientId: true,
      uploadStatus: true,
      approvalStatus: true,
      metaAdId: true,
      batch: { select: { clientId: true } },
    },
  });

  if (!creative) {
    return NextResponse.json({ error: "Creative nicht gefunden" }, { status: 404 });
  }

  // Only retry failed creatives
  if (creative.uploadStatus !== "failed") {
    return NextResponse.json(
      { error: `Retry nicht möglich — aktueller Status: ${creative.uploadStatus}` },
      { status: 400 }
    );
  }

  // Must be approved
  if (creative.approvalStatus !== "approved") {
    return NextResponse.json(
      { error: "Creative ist nicht freigegeben" },
      { status: 400 }
    );
  }

  // Already deployed
  if (creative.metaAdId) {
    return NextResponse.json(
      { error: "Creative wurde bereits deployed" },
      { status: 400 }
    );
  }

  const clientId = creative.clientId || creative.batch?.clientId;
  if (!clientId) {
    return NextResponse.json(
      { error: "Keine Client-Zuordnung" },
      { status: 400 }
    );
  }

  // Reset status to allow re-processing
  await prisma.generatedCreative.update({
    where: { id },
    data: { uploadStatus: "scheduled" },
  });

  // Trigger execution queue (fire-and-forget)
  processExecutionQueue(clientId).catch((err) => {
    console.error("[Retry-Deploy] Execution queue failed:", err);
  });

  return NextResponse.json({
    success: true,
    message: "Deployment wird erneut versucht",
  });
}
