import { prisma } from "@/lib/prisma";

/** Portal base domain — all portal subdomains are under this (e.g. kunde-agentur.app.example.invalid) */
export const PORTAL_BASE_DOMAIN = process.env.PORTAL_BASE_DOMAIN || "app.example.invalid";

/**
 * Convert a name to a URL-safe slug.
 * "Müller & Partner GmbH" → "mueller-partner-gmbh"
 */
export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    // German umlauts
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    // Remove accents from other characters
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    // Replace non-alphanumeric with hyphens
    .replace(/[^a-z0-9]+/g, "-")
    // Remove leading/trailing hyphens
    .replace(/^-+|-+$/g, "")
    // Collapse multiple hyphens
    .replace(/-{2,}/g, "-");
}

/**
 * Generate a unique subdomain for a client portal.
 * Pattern: "kundenname-agenturname"
 * If taken, appends a counter: "kundenname-agenturname-2"
 */
export async function generateSubdomain(
  clientName: string,
  agencyName: string
): Promise<string> {
  const clientSlug = slugify(clientName);
  const agencySlug = slugify(agencyName);
  const base = `${clientSlug}-${agencySlug}`;

  // Check if base is available
  const existing = await prisma.clientPortalAccess.findUnique({
    where: { subdomain: base },
    select: { id: true },
  });

  if (!existing) return base;

  // Append counter until unique
  let counter = 2;
  while (counter < 100) {
    const candidate = `${base}-${counter}`;
    const taken = await prisma.clientPortalAccess.findUnique({
      where: { subdomain: candidate },
      select: { id: true },
    });
    if (!taken) return candidate;
    counter++;
  }

  // Fallback: append random suffix
  const suffix = Math.random().toString(36).slice(2, 6);
  return `${base}-${suffix}`;
}

/**
 * Build the full portal URL for a subdomain.
 */
export function getPortalSubdomainUrl(subdomain: string): string {
  const protocol = process.env.NODE_ENV === "production" ? "https" : "http";
  if (process.env.NODE_ENV !== "production") {
    // In dev, subdomains don't resolve — use /portal/{subdomain} directly
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
    return `${appUrl}/portal/${subdomain}`;
  }
  return `${protocol}://${subdomain}.${PORTAL_BASE_DOMAIN}`;
}

/**
 * Resolve a subdomain to a portal token.
 * Returns the token if found and active, null otherwise.
 */
export async function resolveSubdomain(
  subdomain: string
): Promise<string | null> {
  const portalAccess = await prisma.clientPortalAccess.findUnique({
    where: { subdomain },
    select: { token: true, isActive: true },
  });

  if (!portalAccess || !portalAccess.isActive) return null;
  return portalAccess.token;
}
