/**
 * Offer Validation Service
 *
 * NON-NEGOTIABLE RULE:
 * The system must NEVER invent offers, discounts, or promotions.
 * Only explicitly provided, valid, active offers may be used in creatives.
 *
 * If no valid offer exists → use non-offer layouts (product_focus, lifestyle_hook, problem_solution).
 * If the AI is asked about offers and none exist → respond: "Keine Angebotsdaten vorhanden."
 */

import { prisma } from "@/lib/prisma";

export interface ValidatedOffer {
  id: string;
  type: string;
  value: string;
  description: string;
  productIds: string[];
  validUntil: Date | null;
}

export interface OfferContext {
  hasValidOffers: boolean;
  offers: ValidatedOffer[];
  /** Layouts that are ALLOWED given the offer context */
  allowedLayouts: string[];
  /** Layouts that are FORBIDDEN (require offers that don't exist) */
  forbiddenLayouts: string[];
}

/**
 * Get validated offers for a client.
 * Only returns offers that are:
 * - explicitly created (not AI-generated)
 * - currently active
 * - within valid date range
 */
export async function getValidatedOffers(clientId: string): Promise<OfferContext> {
  const now = new Date();

  const offers = await prisma.activeOffer.findMany({
    where: {
      clientId,
      isActive: true,
      validFrom: { lte: now },
      OR: [
        { validUntil: null },
        { validUntil: { gte: now } },
      ],
    },
    orderBy: { createdAt: "desc" },
  });

  const validatedOffers: ValidatedOffer[] = offers.map((o) => ({
    id: o.id,
    type: o.type,
    value: o.value,
    description: o.description,
    productIds: safeParseArray(o.productIds),
    validUntil: o.validUntil,
  }));

  const hasValidOffers = validatedOffers.length > 0;
  const hasDiscountOffer = validatedOffers.some((o) =>
    o.type === "percentage_discount" || o.type === "fixed_discount"
  );
  const hasBundleOffer = validatedOffers.some((o) => o.type === "bundle");

  // Determine allowed/forbidden layouts based on offer availability
  const allowedLayouts: string[] = [
    "product_focus",      // Always allowed
    "lifestyle_hook",     // Always allowed
    "problem_solution",   // Always allowed
  ];

  const forbiddenLayouts: string[] = [];

  if (hasDiscountOffer) {
    allowedLayouts.push("discount_offer");
  } else {
    forbiddenLayouts.push("discount_offer");
  }

  if (hasBundleOffer) {
    allowedLayouts.push("bundle_offer");
  } else {
    forbiddenLayouts.push("bundle_offer");
  }

  return {
    hasValidOffers,
    offers: validatedOffers,
    allowedLayouts,
    forbiddenLayouts,
  };
}

/**
 * Build offer context string for AI prompts.
 * If no offers exist, explicitly instructs the AI to NOT invent any.
 */
export function buildOfferPromptBlock(ctx: OfferContext): string {
  if (!ctx.hasValidOffers) {
    return `
=== ANGEBOTS-KONTEXT ===
KEINE AKTIVEN ANGEBOTE VORHANDEN.

STRENGE REGELN:
- ERFINDE KEINE Rabatte, Prozente oder Preisreduzierungen
- ERFINDE KEINE künstliche Dringlichkeit ("Nur heute", "Letzte Chance", "Limited")
- ERFINDE KEINE Fake-Promotions oder Bundle-Angebote
- Verwende NUR diese Layouts: product_focus, lifestyle_hook, problem_solution
- VERBOTEN: discount_offer, bundle_offer
- Offer-Feld MUSS leer sein ("")
- Overlay-Text darf KEINE Preise, Prozente oder Rabatte enthalten`;
  }

  const offerLines = ctx.offers.map((o) =>
    `- ${o.type}: ${o.value} — ${o.description}${o.validUntil ? ` (bis ${o.validUntil.toISOString().split("T")[0]})` : ""}`
  ).join("\n");

  return `
=== AKTIVE ANGEBOTE (VERIFIZIERT) ===
${offerLines}

REGELN:
- NUR diese Angebote in Creatives verwenden — KEINE anderen erfinden
- Erlaubte Layouts: ${ctx.allowedLayouts.join(", ")}
- Verbotene Layouts: ${ctx.forbiddenLayouts.length > 0 ? ctx.forbiddenLayouts.join(", ") : "keine"}
- Offer-Feld muss EXAKT einem der obigen Angebote entsprechen`;
}

function safeParseArray(json: string): string[] {
  try {
    const arr = JSON.parse(json);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}
