import { NextResponse } from "next/server";
import { brandZugriff } from "@/lib/brand-zugriff";
import { prisma } from "@/lib/prisma";
import { syncProductCatalog } from "@/services/product-sync-service";

export const maxDuration = 60; // Product crawling can take time

/**
 * GET /api/clients/[id]/products
 * List all products for a client.
 */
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
    select: { id: true, productCatalogLastCrawled: true },
  });

  if (!client) {
    return NextResponse.json({ error: "Kunde nicht gefunden" }, { status: 404 });
  }

  const products = await prisma.product.findMany({
    where: { clientId: id },
    orderBy: [
      { isBestseller: "desc" },
      { isActive: "desc" },
      { updatedAt: "desc" },
    ],
  });

  return NextResponse.json({
    products,
    total: products.length,
    active: products.filter((p) => p.isActive).length,
    lastCrawled: client.productCatalogLastCrawled,
  });
}

/**
 * POST /api/clients/[id]/products
 * Trigger product catalog sync (crawl website for products).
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

    if (result.added === 0 && result.updated === 0) {
      return NextResponse.json({
        ...result,
        warning: "Keine Landing Pages auf der Website gefunden. Unterstützt werden Shopify-Shops sowie Websites mit erkennbaren URL-Mustern (/product/, /leistungen/, /portfolio/, /pricing/, /kontakt/ etc.) oder JSON-LD Structured Data.",
      });
    }

    return NextResponse.json(result);
  } catch (error) {
    console.error("[ProductSync] Error:", error instanceof Error ? error.message : error);
    return NextResponse.json(
      { error: "Sync fehlgeschlagen" },
      { status: 500 }
    );
  }
}
