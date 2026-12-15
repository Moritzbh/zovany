import { NextResponse } from "next/server";
import { brandZugriff } from "@/lib/brand-zugriff";
import { prisma } from "@/lib/prisma";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const z = await brandZugriff(id, { methode: "GET" });
  if (z.error) return z.error;

  const client = await prisma.client.findFirst({
    where: { id, agencyId: z.agencyId },
    select: {
      workflowStatus: true,
      styleguide: { select: { status: true } },
      marketAnalysis: { select: { status: true } },
    },
  });

  if (!client) {
    return NextResponse.json({ error: "Kunde nicht gefunden" }, { status: 404 });
  }

  return NextResponse.json({
    workflowStatus: client.workflowStatus,
    styleguideStatus: client.styleguide?.status || "PENDING",
    marketAnalysisStatus: client.marketAnalysis?.status || "PENDING",
  });
}
