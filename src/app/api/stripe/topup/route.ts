import { NextResponse } from "next/server";
import { abrechnungFuer } from "@/lib/shopify-abrechnung";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  isStripeConfigured,
  getStripe,
  getOrCreateStripeCustomer,
  getTopUpPackage,
} from "@/lib/stripe";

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

  const { packageId, customAmount } = await req.json();

  // Determine if this is a custom amount or package-based top-up
  let creditAmount: number;
  let priceInCents: number;
  let productName: string;
  let productDescription: string;
  let isCustom = false;

  if (customAmount !== undefined) {
    // Custom amount: validate range (€5 – €1000)
    const amount = Number(customAmount);
    if (!Number.isFinite(amount) || amount < 5 || amount > 1000) {
      return NextResponse.json(
        { error: "Betrag muss zwischen 5 € und 1.000 € liegen." },
        { status: 400 },
      );
    }
    // Round to whole euros to avoid fractional cent issues
    const roundedAmount = Math.floor(amount);
    // Same rate as top-up packages: ~71.4 credits per EUR (500 credits = €7)
    creditAmount = Math.floor(roundedAmount * 71.4);
    priceInCents = roundedAmount * 100;
    productName = `Zovany Credits — ${roundedAmount} € individuell`;
    productDescription = `${creditAmount.toLocaleString("de-DE")} Credits (einmaliger Kauf)`;
    isCustom = true;
  } else {
    // Package-based top-up
    const pkg = getTopUpPackage(packageId);
    if (!pkg) {
      return NextResponse.json({ error: "Ungültiges Paket" }, { status: 400 });
    }
    creditAmount = pkg.credits;
    priceInCents = pkg.priceEur * 100;
    productName = `Zovany Credits — ${pkg.label}`;
    productDescription = `${pkg.description} (einmaliger Kauf)`;
  }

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

  // Require an active subscription to buy top-ups
  if (agency.subscriptionPlan === "FREE") {
    return NextResponse.json(
      { error: "Ein aktives Abo ist erforderlich, um Credits aufzustocken." },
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
    const stripe = getStripe();

    // Create one-time payment checkout session (NOT subscription)
    const checkoutSession = await stripe.checkout.sessions.create({
      customer: customerId,
      mode: "payment",
      line_items: [
        {
          price_data: {
            currency: "eur",
            product_data: {
              name: productName,
              description: productDescription,
            },
            unit_amount: priceInCents,
          },
          quantity: 1,
        },
      ],
      metadata: {
        agencyId,
        type: "topup",
        ...(isCustom
          ? { custom: "true", credits: String(creditAmount) }
          : { packageId, credits: String(creditAmount) }),
      },
      success_url: `${origin}/pricing?topup_success=true`,
      cancel_url: `${origin}/pricing?canceled=true`,
      consent_collection: {
        terms_of_service: "required",
      },
      custom_text: {
        terms_of_service_acceptance: {
          message:
            "Ich verlange ausdrücklich, dass die Dienstleistung sofort nach Kaufabschluss beginnt. Mir ist bekannt, dass mein Widerrufsrecht mit Beginn der Leistungserbringung erlischt. Ich akzeptiere die [AGB](http://127.0.0.1:3194/agb) und [Widerrufsbelehrung](http://127.0.0.1:3194/widerruf).",
        },
      },
    });

    if (!checkoutSession.url) {
      throw new Error("Failed to create checkout session");
    }

    return NextResponse.json({ url: checkoutSession.url });
  } catch (error) {
    console.error("[Stripe Top-Up] Error:", error);
    return NextResponse.json(
      { error: "Fehler beim Erstellen der Checkout-Session" },
      { status: 500 },
    );
  }
}
