import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getPlanConfig } from "@/lib/stripe";
import { abrechnungFuer } from "@/lib/shopify-abrechnung";

export async function GET() {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;

  const agency = await prisma.agency.findUnique({
    where: { id: agencyId },
    select: {
      subscriptionPlan: true,
      balanceCents: true,
      monthlyCredits: true,
      creditsResetAt: true,
      stripeCustomerId: true,
      stripeSubscriptionId: true,
      shopifyAboStatus: true,
      shopifyAboShop: true,
    },
  });

  if (!agency) {
    return NextResponse.json({ error: "Agentur nicht gefunden" }, { status: 404 });
  }

  const planConfig = getPlanConfig(agency.subscriptionPlan);
  const abrechnung = await abrechnungFuer(agencyId);

  // Calculate next reset date (30 days from last reset)
  let nextResetAt: Date | null = null;
  if (agency.creditsResetAt) {
    nextResetAt = new Date(agency.creditsResetAt);
    nextResetAt.setDate(nextResetAt.getDate() + 30);
  }

  return NextResponse.json({
    plan: agency.subscriptionPlan,
    planName: planConfig.name,
    priceEur: planConfig.priceEur,
    balanceCents: agency.balanceCents,
    monthlyCredits: agency.monthlyCredits,
    creditsUsed: Math.max(0, agency.monthlyCredits - agency.balanceCents),
    creditsResetAt: agency.creditsResetAt,
    nextResetAt,
    hasStripeCustomer: !!agency.stripeCustomerId,
    hasSubscription: !!agency.stripeSubscriptionId,
    features: planConfig.features,
    // stripe oder shopify (dann bucht die Seite über /api/shopify/abrechnung/*, Preise in USD)
    abrechnung: abrechnung.art,
    shopifyShop: abrechnung.shop?.shopDomain ?? agency.shopifyAboShop ?? null,
    shopifyAboAktiv: agency.shopifyAboStatus === "ACTIVE",
  });
}
