import { NextResponse } from "next/server";
import { abrechnungFuer } from "@/lib/shopify-abrechnung";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  isStripeConfigured,
  PLAN_CONFIGS,
  getOrCreateStripeCustomer,
  createCheckoutSession,
} from "@/lib/stripe";
import { SubscriptionPlan } from "@prisma/client";

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  // App-Store-Regel 1.2.1: Agenturen aus der Shopify-App zahlen nur über Shopify
  if ((await abrechnungFuer((session.user as unknown as { agencyId: string }).agencyId)).art === "shopify") {
    return NextResponse.json({ error: "Deine Abrechnung läuft über Shopify. Pakete und Guthaben buchst du hier über Shopify." }, { status: 409 });
  }

  if (!isStripeConfigured()) {
    return NextResponse.json(
      { error: "Zahlungssystem wird eingerichtet. Bitte kontaktiere den Support." },
      { status: 503 },
    );
  }

  const { planId } = await req.json();

  // Validate plan
  const validPlans: SubscriptionPlan[] = ["STARTER", "GROWTH", "PROFESSIONAL", "AGENCY"];
  if (!validPlans.includes(planId)) {
    return NextResponse.json({ error: "Ungültiger Plan" }, { status: 400 });
  }

  const planConfig = PLAN_CONFIGS[planId as SubscriptionPlan];

  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;

  // Get agency
  const agency = await prisma.agency.findUnique({
    where: { id: agencyId },
    select: {
      id: true,
      name: true,
      stripeCustomerId: true,
      subscriptionPlan: true,
    },
  });

  if (!agency) {
    return NextResponse.json({ error: "Agentur nicht gefunden" }, { status: 404 });
  }

  // Don't allow subscribing to the same plan
  if (agency.subscriptionPlan === planId) {
    return NextResponse.json(
      { error: "Du bist bereits in diesem Plan" },
      { status: 400 },
    );
  }

  try {
    // Create or get Stripe customer
    const customerId = await getOrCreateStripeCustomer(
      agency.id,
      agency.name,
      session.user.email || "",
      agency.stripeCustomerId,
    );

    // Save customer ID if new
    if (customerId !== agency.stripeCustomerId) {
      await prisma.agency.update({
        where: { id: agencyId },
        data: { stripeCustomerId: customerId },
      });
    }

    const origin = new URL(req.url).origin;

    // Validate price ID is set
    if (!planConfig.stripePriceId) {
      console.error("[Stripe Checkout] Missing price ID for plan:", planId);
      return NextResponse.json(
        { error: "Stripe-Preiskonfiguration fehlt. Bitte kontaktiere den Support." },
        { status: 500 },
      );
    }

    // Create checkout session
    const checkoutUrl = await createCheckoutSession({
      customerId,
      priceId: planConfig.stripePriceId,
      agencyId,
      successUrl: `${origin}/pricing?success=true`,
      cancelUrl: `${origin}/pricing?canceled=true`,
    });

    return NextResponse.json({ url: checkoutUrl });
  } catch (error) {
    console.error("[Stripe Checkout] Error:", error);
    return NextResponse.json(
      { error: "Fehler beim Erstellen der Checkout-Session" },
      { status: 500 },
    );
  }
}
