import { prisma } from "@/lib/prisma";
import { crawlProductPages } from "./crawl-service";
import { put } from "@vercel/blob";

/**
 * Sync products from a client's website into the Product model.
 * Downloads product images to Vercel Blob for reliable serving.
 */
export async function syncProductCatalog(
  clientId: string,
  options?: { maxProducts?: number }
): Promise<{ added: number; updated: number; deactivated: number }> {
  const client = await prisma.client.findUnique({
    where: { id: clientId },
    select: { id: true, website: true, industry: true },
  });

  if (!client?.website) {
    throw new Error("Client hat keine Website hinterlegt");
  }

  const maxProducts = options?.maxProducts ?? 50;

  // Crawl products from website
  console.log(`[ProductSync] Crawling products for client ${clientId} from ${client.website}`);
  const crawledProducts = await crawlProductPages(client.website, 200, maxProducts);
  console.log(`[ProductSync] Found ${crawledProducts.length} products`);

  const seenUrls = new Set<string>();
  let added = 0;
  let updated = 0;

  for (const product of crawledProducts) {
    if (!product.title || !product.url) continue;
    seenUrls.add(product.url);

    // Try to download product image to Vercel Blob (optional, fails gracefully)
    let storedImageUrl: string | null = null;
    if (product.imageUrl && process.env.BLOB_READ_WRITE_TOKEN) {
      try {
        storedImageUrl = await downloadImageToBlob(product.imageUrl, clientId, product.title);
      } catch (imgErr) {
        console.warn(`[ProductSync] Failed to download image for "${product.title}":`, imgErr instanceof Error ? imgErr.message : "Unknown");
      }
    }

    const price = product.price ? parseFloat(product.price.replace(/[^0-9.,]/g, "").replace(",", ".")) : null;

    // Upsert product
    const existing = await prisma.product.findUnique({
      where: { clientId_productUrl: { clientId, productUrl: product.url } },
    });

    if (existing) {
      await prisma.product.update({
        where: { id: existing.id },
        data: {
          title: product.title,
          description: product.description || existing.description,
          price: price ?? existing.price,
          currency: product.currency || existing.currency,
          imageUrl: product.imageUrl || existing.imageUrl,
          storedImageUrl: storedImageUrl || existing.storedImageUrl,
          category: product.category || existing.category,
          sku: product.sku || existing.sku,
          pageType: product.pageType || existing.pageType,
          inStock: product.inStock ?? existing.inStock,
          isActive: true,
          lastSeen: new Date(),
        },
      });
      updated++;
    } else {
      await prisma.product.create({
        data: {
          clientId,
          title: product.title,
          description: product.description,
          price: price ?? undefined,
          currency: product.currency || "EUR",
          imageUrl: product.imageUrl,
          storedImageUrl,
          productUrl: product.url,
          category: product.category,
          sku: product.sku,
          pageType: product.pageType || "LANDING",
          inStock: product.inStock ?? true,
        },
      });
      added++;
    }
  }

  // Deactivate products not seen in this crawl
  const deactivated = await prisma.product.updateMany({
    where: {
      clientId,
      productUrl: { notIn: [...seenUrls] },
      isActive: true,
    },
    data: { isActive: false },
  });

  // Update client crawl timestamp
  await prisma.client.update({
    where: { id: clientId },
    data: { productCatalogLastCrawled: new Date() },
  });

  console.log(`[ProductSync] Done: ${added} added, ${updated} updated, ${deactivated.count} deactivated`);

  return { added, updated, deactivated: deactivated.count };
}

/**
 * Download an image and store it in Vercel Blob.
 */
async function downloadImageToBlob(
  imageUrl: string,
  clientId: string,
  productTitle: string
): Promise<string> {
  const res = await fetch(imageUrl, {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; ZovanyBot/1.0)" },
    signal: AbortSignal.timeout(10000),
  });

  if (!res.ok) throw new Error(`HTTP ${res.status}`);

  const contentType = res.headers.get("content-type") || "image/jpeg";
  const buffer = Buffer.from(await res.arrayBuffer());

  // Max 5MB
  if (buffer.length > 5 * 1024 * 1024) {
    throw new Error("Image too large (>5MB)");
  }

  const slug = productTitle
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .substring(0, 50);
  const ext = contentType.includes("png") ? "png" : contentType.includes("webp") ? "webp" : "jpg";
  const filename = `products/${clientId}/${slug}-${Date.now()}.${ext}`;

  const blob = await put(filename, buffer, {
    access: "public",
    contentType,
  });

  return blob.url;
}

/**
 * @deprecated Use the landing page catalog for ALL clients.
 * The catalog now contains products, services, portfolio, pricing, contact pages etc.
 * This function is kept for backward compatibility with legacy UI phase checks.
 */
export function isEcommerceClient(industry: string | null): boolean {
  if (!industry) return false;
  const ecommerceIndustries = ["E-Commerce", "Mode & Beauty", "Einzelhandel"];
  return ecommerceIndustries.includes(industry);
}

/**
 * Check if a client has a landing page catalog available.
 * Returns true for ALL clients (universal catalog since v2).
 */
export function hasLandingPageCatalog(industry: string | null): boolean {
  // Universal: alle Clients haben einen Katalog (Products oder Services oder Portfolio)
  return industry !== null && industry !== undefined;
}
