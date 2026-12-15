import { NextResponse } from "next/server";
import { brandZugriff } from "@/lib/brand-zugriff";
import { prisma } from "@/lib/prisma";
import { syncProductCatalog } from "@/services/product-sync-service";

export const maxDuration = 60; // Product crawling can take time

/**
 * POST /api/clients/[id]/products/sync
 * Trigger a product catalog sync (crawl website for products).
 */
export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  // Katalog neu einlesen: nur die Agentur der Brand
  const z = await brandZugriff(id, { methode: "POST", nurAgentur: true });
  if (z.error) return z.error;
  const client = await prisma.client.findFirst({
    where: { id, agencyId: z.agencyId },
    select: { id: true, website: true },
  });

  if (!client) {
    return NextResponse.json({ error: "Kunde nicht gefunden" }, { status: 404 });
  }

  if (!client.website) {
    return NextResponse.json({ error: "Keine Website hinterlegt" }, { status: 400 });
  }

  try {
    const result = await syncProductCatalog(id);
    return NextResponse.json({
      success: true,
      ...result,
    });
  } catch (error) {
    console.error("[ProductSync] Error:", error);
    return NextResponse.json(
      { error: "Produktsync fehlgeschlagen" },
      { status: 500 }
    );
  }
}
