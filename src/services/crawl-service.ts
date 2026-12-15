import * as cheerio from "cheerio";
import type { CrawledData } from "@/types";

export async function crawlWebsite(url: string): Promise<CrawledData> {
  const response = await fetch(url, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (compatible; ZovanyBot/1.0; +https://zovany.app)",
    },
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch ${url}: ${response.status}`);
  }

  const html = await response.text();
  const $ = cheerio.load(html);

  // Extract title
  const title = $("title").text().trim() || "";

  // Extract meta description
  const description =
    $('meta[name="description"]').attr("content")?.trim() || "";

  // Extract headings
  const headings: string[] = [];
  $("h1, h2, h3").each((_, el) => {
    const text = $(el).text().trim();
    if (text) headings.push(text);
  });

  // Extract body text (paragraphs)
  const bodyText: string[] = [];
  $("p").each((_, el) => {
    const text = $(el).text().trim();
    if (text && text.length > 20) bodyText.push(text);
  });

  // Extract meta tags
  const metaTags: Record<string, string> = {};
  $("meta").each((_, el) => {
    const name =
      $(el).attr("name") || $(el).attr("property") || "";
    const content = $(el).attr("content") || "";
    if (name && content) metaTags[name] = content;
  });

  // Extract colors from inline styles and style tags
  const colors: string[] = [];
  const colorRegex = /#[0-9a-fA-F]{3,8}\b/g;
  const styleContent = $("style")
    .map((_, el) => $(el).text())
    .get()
    .join(" ");
  const foundColors = styleContent.match(colorRegex) || [];
  const uniqueColors = [...new Set(foundColors)].slice(0, 10);
  colors.push(...uniqueColors);

  // Extract images
  const images: string[] = [];
  $("img").each((_, el) => {
    const src = $(el).attr("src");
    if (src) {
      try {
        const absoluteUrl = new URL(src, url).href;
        images.push(absoluteUrl);
      } catch {
        // Skip invalid URLs
      }
    }
  });

  return {
    title,
    description,
    headings: headings.slice(0, 20),
    bodyText: bodyText.slice(0, 20),
    metaTags,
    colors,
    images: images.slice(0, 10),
  };
}

// ── Landing Page Catalog Crawler ───────────────────────

export type PageType =
  | "PRODUCT"    // E-Commerce product (with price, stock, etc.)
  | "SERVICE"    // Service offering (consulting, agency service, course)
  | "PORTFOLIO"  // Case study, project, reference, showreel
  | "PRICING"    // Pricing page, packages
  | "CONTACT"    // Contact form, booking, demo request
  | "ABOUT"      // About us, team, company
  | "FEATURE"    // Feature page (SaaS)
  | "LANDING"    // Generic landing page
  | "OTHER";

export interface ProductPage {
  url: string;
  title: string;
  description?: string;
  imageUrl?: string;
  category?: string;
  price?: string;
  currency?: string;
  sku?: string;
  inStock?: boolean;
  pageType: PageType;
}

// pageType → URL patterns (checked in order; first match wins)
const PAGE_TYPE_PATTERNS: Array<{ type: PageType; patterns: RegExp[] }> = [
  {
    type: "PRODUCT",
    patterns: [
      /\/collections\/.*\/products\//i, // Shopify (most specific first)
      /\/product\//i,
      /\/produkt\//i,
      /\/p\//i,
      /\/item\//i,
      /\/artikel\//i,
      /\/dp\//i, // Amazon-style
    ],
  },
  {
    type: "PORTFOLIO",
    patterns: [
      /\/portfolio\//i,
      /\/referenzen?\//i,
      /\/case-studies?\//i,
      /\/case-study\//i,
      /\/cases?\//i,
      /\/projekte?\//i,
      /\/projects?\//i,
      /\/showreel\//i,
      /\/work\//i,
      /\/arbeiten\//i,
    ],
  },
  {
    type: "PRICING",
    patterns: [
      /\/pricing\/?$/i,
      /\/preise\/?$/i,
      /\/preis\/?$/i,
      /\/pakete?\/?$/i,
      /\/packages?\/?$/i,
      /\/plans?\/?$/i,
      /\/tarife?\/?$/i,
    ],
  },
  {
    type: "CONTACT",
    patterns: [
      /\/kontakt\/?$/i,
      /\/contact\/?$/i,
      /\/booking\//i,
      /\/buchen\//i,
      /\/termin\//i,
      /\/demo\/?$/i,
      /\/anfrage\//i,
      /\/get-in-touch\/?$/i,
    ],
  },
  {
    type: "ABOUT",
    patterns: [
      /\/about\/?$/i,
      /\/ueber-uns\/?$/i,
      /\/ueber-mich\/?$/i,
      /\/about-us\/?$/i,
      /\/team\/?$/i,
      /\/unternehmen\/?$/i,
      /\/company\/?$/i,
    ],
  },
  {
    type: "FEATURE",
    patterns: [
      /\/features?\//i,
      /\/funktionen?\//i,
      /\/integrations?\//i,
      /\/integrationen\//i,
    ],
  },
  {
    type: "SERVICE",
    patterns: [
      /\/leistungen?\//i,
      /\/services?\//i,
      /\/angebote?\//i,
      /\/loesungen?\//i,
      /\/solutions?\//i,
      /\/produkte?\//i, // Service "products"
      /\/beratung\//i,
      /\/consulting\//i,
      /\/workshops?\//i,
      /\/kurse?\//i,
      /\/courses?\//i,
      /\/trainings?\//i,
      /\/coaching\//i,
      /\/shop\//i, // Fallback for e-commerce roots
    ],
  },
];

/**
 * Classify a URL into a pageType based on URL patterns.
 */
function classifyPageTypeFromUrl(url: string): PageType | null {
  for (const { type, patterns } of PAGE_TYPE_PATTERNS) {
    if (patterns.some((p) => p.test(url))) return type;
  }
  return null;
}

const _CATEGORY_URL_PATTERNS = [
  /\/category\//i,
  /\/kategorie\//i,
  /\/collections\//i,
  /\/shop\/[^/]+\/?$/i,
];

/**
 * Try to fetch products via Shopify's public /products.json API.
 * Returns empty array if the site is not Shopify.
 */
async function tryShopifyApi(baseUrl: string, maxProducts: number): Promise<ProductPage[]> {
  const origin = new URL(baseUrl).origin;
  const products: ProductPage[] = [];

  try {
    let page = 1;
    while (products.length < maxProducts) {
      const res = await fetch(`${origin}/products.json?limit=250&page=${page}`, {
        headers: { "User-Agent": "Mozilla/5.0 (compatible; ZovanyBot/1.0)" },
        signal: AbortSignal.timeout(10000),
      });

      if (!res.ok) return []; // Not Shopify or blocked

      const contentType = res.headers.get("content-type") || "";
      if (!contentType.includes("json")) return [];

      const data = await res.json();
      if (!data.products || !Array.isArray(data.products) || data.products.length === 0) break;

      for (const p of data.products) {
        if (products.length >= maxProducts) break;

        const firstVariant = p.variants?.[0];
        const price = firstVariant?.price || null;
        const imageUrl = p.images?.[0]?.src || p.image?.src || p.featured_image || p.variants?.[0]?.featured_image?.src || null;
        const inStock = p.variants?.some((v: { available?: boolean }) => v.available) ?? true;

        products.push({
          url: `${origin}/products/${p.handle}`,
          title: p.title || "Unbekanntes Produkt",
          description: (p.body_html || "").replace(/<[^>]*>/g, "").substring(0, 500) || undefined,
          price: price ? `${price}` : undefined,
          currency: "EUR",
          imageUrl: imageUrl || undefined,
          category: p.product_type || undefined,
          sku: firstVariant?.sku || undefined,
          inStock,
          pageType: "PRODUCT",
        });
      }

      page++;
      if (data.products.length < 250) break; // Last page
    }
  } catch {
    // Not Shopify or API unavailable — fall back to HTML crawling
    return [];
  }

  return products;
}

/**
 * Crawls an e-commerce website to extract product pages.
 * Auto-detects Shopify stores and uses their JSON API for reliable extraction.
 * Falls back to HTML crawling for non-Shopify stores.
 */
export async function crawlProductPages(
  baseUrl: string,
  maxPages = 200,
  maxProducts = 100
): Promise<ProductPage[]> {
  // Try Shopify JSON API first (much more reliable)
  const shopifyProducts = await tryShopifyApi(baseUrl, maxProducts);
  if (shopifyProducts.length > 0) {
    console.log(`[Crawl] Shopify API detected, found ${shopifyProducts.length} products`);
    return shopifyProducts;
  }

  const origin = new URL(baseUrl).origin;
  const visited = new Set<string>();
  const queue: string[] = [baseUrl];
  const products: ProductPage[] = [];

  const headers = {
    "User-Agent": "Mozilla/5.0 (compatible; ZovanyBot/1.0; +https://zovany.app)",
  };

  while (queue.length > 0 && visited.size < maxPages && products.length < maxProducts) {
    const url = queue.shift()!;
    const normalized = normalizeUrl(url);
    if (visited.has(normalized)) continue;
    visited.add(normalized);

    try {
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
      if (!res.ok) continue;

      const contentType = res.headers.get("content-type") || "";
      if (!contentType.includes("text/html")) continue;

      const html = await res.text();
      const $ = cheerio.load(html);

      // Try to extract product info from this page
      const product = extractProductFromPage($, url);
      if (product) {
        products.push(product);
      }

      // Extract internal links for further crawling
      $("a[href]").each((_, el) => {
        const href = $(el).attr("href");
        if (!href) return;
        try {
          const absoluteUrl = new URL(href, url).href;
          // Only follow same-origin links
          if (!absoluteUrl.startsWith(origin)) return;
          // Skip non-page links
          if (/\.(jpg|png|gif|svg|css|js|pdf|zip)$/i.test(absoluteUrl)) return;
          // Skip anchors and query-heavy URLs
          const clean = absoluteUrl.split("#")[0].split("?")[0];
          if (!visited.has(normalizeUrl(clean))) {
            queue.push(clean);
          }
        } catch {
          // Skip invalid URLs
        }
      });
    } catch {
      // Skip pages that fail to load
      continue;
    }
  }

  return products;
}

function normalizeUrl(url: string): string {
  try {
    const u = new URL(url);
    return u.origin + u.pathname.replace(/\/+$/, "");
  } catch {
    return url;
  }
}

function extractProductFromPage(
  $: cheerio.CheerioAPI,
  url: string
): ProductPage | null {
  // Classify the page type from URL pattern
  const urlPageType = classifyPageTypeFromUrl(url);

  // Check for JSON-LD Product or Service schema
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let jsonLdProduct: any = null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let jsonLdService: any = null;
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      const data = JSON.parse($(el).text());
      const items = Array.isArray(data) ? data : [data];
      for (const item of items) {
        if (item["@type"] === "Product") {
          jsonLdProduct = item;
        }
        if (item["@type"] === "Service" || item["@type"] === "ProfessionalService" || item["@type"] === "FinancialProduct") {
          jsonLdService = item;
        }
      }
    } catch {
      // Skip invalid JSON-LD
    }
  });

  // Check Open Graph type
  const ogType = $('meta[property="og:type"]').attr("content") || "";
  const isOgProduct = ogType === "product" || ogType === "og:product";

  // Skip if no URL pattern match AND no structured data
  if (!urlPageType && !jsonLdProduct && !jsonLdService && !isOgProduct) return null;

  // Determine final pageType: JSON-LD wins over URL pattern
  let pageType: PageType = urlPageType || "LANDING";
  if (jsonLdProduct || isOgProduct) {
    pageType = "PRODUCT";
  } else if (jsonLdService && pageType === "LANDING") {
    pageType = "SERVICE";
  }

  // Use service JSON-LD as fallback if no product JSON-LD found
  const jsonLdData = jsonLdProduct || jsonLdService;

  // Extract product/service details
  const title =
    jsonLdData?.name ||
    $('meta[property="og:title"]').attr("content")?.trim() ||
    $("h1").first().text().trim() ||
    $("title").text().trim() ||
    "";

  if (!title) return null;

  const price =
    jsonLdData?.offers?.price?.toString() ||
    $('meta[property="product:price:amount"]').attr("content") ||
    undefined;

  const category =
    jsonLdData?.category ||
    $('meta[property="product:category"]').attr("content") ||
    undefined;

  // Extract image
  const imageUrl =
    jsonLdData?.image?.[0] ||
    jsonLdData?.image ||
    $('meta[property="og:image"]').attr("content") ||
    $('meta[property="product:image"]').attr("content") ||
    $("[data-product-image] img, .product-image img, .product__image img, .product-media img").first().attr("src") ||
    $("img[itemprop='image']").first().attr("src") ||
    undefined;

  // Make image URL absolute
  const absoluteImageUrl = imageUrl ? (() => {
    try { return new URL(imageUrl, url).href; } catch { return imageUrl; }
  })() : undefined;

  // Extract description
  const description =
    jsonLdData?.description ||
    $('meta[property="og:description"]').attr("content")?.trim() ||
    $('meta[name="description"]').attr("content")?.trim() ||
    $("[itemprop='description']").first().text().trim().substring(0, 500) ||
    undefined;

  // Extract SKU
  const sku =
    jsonLdData?.sku ||
    jsonLdData?.offers?.sku ||
    $("[itemprop='sku']").first().text().trim() ||
    undefined;

  // Extract currency
  const currency =
    jsonLdData?.offers?.priceCurrency ||
    $('meta[property="product:price:currency"]').attr("content") ||
    undefined;

  // Extract availability
  const availability = jsonLdData?.offers?.availability || "";
  const inStock = availability
    ? !availability.toLowerCase().includes("outofstock")
    : true;

  return { url, title, description, imageUrl: absoluteImageUrl, category, price, currency, sku, inStock, pageType };
}
