import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  constructWebhookEvent,
  getPlanByPriceId,
  getPlanCredits,
} from "@/lib/stripe";
import { SubscriptionPlan } from "@prisma/client";
import Stripe from "stripe";

export async function POST(req: Request) {
  const body = await req.text();
  const signature = req.headers.get("stripe-signature");

  if (!signature) {
    return NextResponse.json(
      { error: "Missing stripe-signature header" },
      { status: 400 },
    );
  }

  let event: Stripe.Event;
  try {
    event = constructWebhookEvent(body, signature);
  } catch (error) {
    console.error("[Stripe Webhook] Signature verification failed:", error);
    return NextResponse.json(
      { error: "Webhook signature verification failed" },
      { status: 400 },
    );
  }

  console.log(`[Stripe Webhook] Event: ${event.type}`);

  try {
    switch (event.type) {
      case "checkout.session.completed":
        await handleCheckoutCompleted(event.data.object as Stripe.Checkout.Session);
        break;

      case "invoice.paid":
        await handleInvoicePaid(event.data.object as Stripe.Invoice);
        break;

      case "customer.subscription.deleted":
        await handleSubscriptionDeleted(event.data.object as Stripe.Subscription);
        break;

      case "customer.subscription.updated":
        await handleSubscriptionUpdated(event.data.object as Stripe.Subscription);
        break;

      default:
        console.log(`[Stripe Webhook] Unhandled event type: ${event.type}`);
    }
  } catch (error) {
    // Log error but return 200 to prevent Stripe infinite retries
    // Stripe retries on 5xx which can cause duplicate processing if error is permanent
    console.error(`[Stripe Webhook] Error handling ${event.type}:`, error);
  }

  return NextResponse.json({ received: true });
}

// ── Event Handlers ──

async function handleCheckoutCompleted(session: Stripe.Checkout.Session) {
  const agencyId = session.metadata?.agencyId;
  if (!agencyId) {
    console.error("[Stripe Webhook] No agencyId in checkout session metadata");
    return;
  }

  // Handle one-time top-up payments
  if (session.metadata?.type === "topup" && session.mode === "payment") {
    await handleTopUpPayment(session);
    return;
  }

  const subscriptionId =
    typeof session.subscription === "string"
      ? session.subscription
      : session.subscription?.id;

  if (!subscriptionId) {
    console.error("[Stripe Webhook] No subscription ID in checkout session");
    return;
  }

  // Retrieve the subscription to get plan details
  const { getStripe } = await import("@/lib/stripe");
  const stripe = getStripe();
  const subResponse = await stripe.subscriptions.retrieve(subscriptionId);
  // Stripe SDK v20+ returns Response<Subscription> — extract the data
  const subscription = subResponse as unknown as Stripe.Subscription;

  const priceId = subscription.items.data[0]?.price?.id;
  if (!priceId) return;

  const planConfig = getPlanByPriceId(priceId);
  if (!planConfig) {
    console.error(`[Stripe Webhook] Unknown price ID: ${priceId}`);
    return;
  }

  const now = new Date();
  const periodStart = (subscription as unknown as Record<string, unknown>).current_period_start;
  const periodEnd = (subscription as unknown as Record<string, unknown>).current_period_end;

  // Update agency with subscription info and reset credits
  await prisma.$transaction([
    prisma.agency.update({
      where: { id: agencyId },
      data: {
        stripeSubscriptionId: subscriptionId,
        subscriptionPlan: planConfig.plan,
        monthlyCredits: planConfig.credits,
        balanceCents: planConfig.credits,
        creditsResetAt: now,
      },
    }),
    prisma.subscription.create({
      data: {
        agencyId,
        stripeSubscriptionId: subscriptionId,
        stripePriceId: priceId,
        plan: planConfig.plan,
        status: "active",
        currentPeriodStart: typeof periodStart === "number" ? new Date(periodStart * 1000) : now,
        currentPeriodEnd: typeof periodEnd === "number" ? new Date(periodEnd * 1000) : now,
      },
    }),
    prisma.balanceTransaction.create({
      data: {
        agencyId,
        type: "TOPUP",
        amountCents: planConfig.credits,
        balanceAfter: planConfig.credits,
        description: `Abo aktiviert: ${planConfig.name} — ${planConfig.credits.toLocaleString("de-DE")} Credits`,
      },
    }),
  ]);

  console.log(
    `[Stripe Webhook] Agency ${agencyId} activated plan ${planConfig.plan} with ${planConfig.credits} credits`,
  );
}

async function handleInvoicePaid(invoice: Stripe.Invoice) {
  // Stripe SDK v20+ changed Invoice types — use safe access
  const invoiceData = invoice as unknown as Record<string, unknown>;
  const rawSub = invoiceData.subscription;
  const subscriptionId =
    typeof rawSub === "string"
      ? rawSub
      : (rawSub as { id?: string } | null)?.id;

  if (!subscriptionId) return;

  // Skip the first invoice (handled by checkout.session.completed)
  const billingReason = invoiceData.billing_reason as string | undefined;
  if (billingReason === "subscription_create") return;

  // Find agency by subscription ID
  const agency = await prisma.agency.findFirst({
    where: { stripeSubscriptionId: subscriptionId },
    select: {
      id: true,
      subscriptionPlan: true,
      monthlyCredits: true,
    },
  });

  if (!agency) {
    console.error(`[Stripe Webhook] No agency found for subscription ${subscriptionId}`);
    return;
  }

  const credits = getPlanCredits(agency.subscriptionPlan);
  const now = new Date();

  // Monthly renewal: reset credits to plan amount
  await prisma.$transaction([
    prisma.agency.update({
      where: { id: agency.id },
      data: {
        balanceCents: credits,
        creditsResetAt: now,
      },
    }),
    prisma.balanceTransaction.create({
      data: {
        agencyId: agency.id,
        type: "TOPUP",
        amountCents: credits,
        balanceAfter: credits,
        description: `Monatliches Credit-Reset: ${credits.toLocaleString("de-DE")} Credits`,
      },
    }),
  ]);

  // Update subscription record
  await prisma.subscription.updateMany({
    where: { stripeSubscriptionId: subscriptionId, status: "active" },
    data: { updatedAt: now },
  });

  console.log(
    `[Stripe Webhook] Agency ${agency.id} credits reset to ${credits} (monthly renewal)`,
  );
}

async function handleSubscriptionDeleted(subscription: Stripe.Subscription) {
  const agencyId = subscription.metadata?.agencyId;

  // Try metadata first, then DB lookup
  let agency;
  if (agencyId) {
    agency = await prisma.agency.findUnique({
      where: { id: agencyId },
      select: { id: true },
    });
  }
  if (!agency) {
    agency = await prisma.agency.findFirst({
      where: { stripeSubscriptionId: subscription.id },
      select: { id: true },
    });
  }

  if (!agency) {
    console.error(`[Stripe Webhook] No agency found for deleted subscription ${subscription.id}`);
    return;
  }

  // Downgrade to FREE
  await prisma.$transaction([
    prisma.agency.update({
      where: { id: agency.id },
      data: {
        subscriptionPlan: "FREE" as SubscriptionPlan,
        stripeSubscriptionId: null,
        monthlyCredits: 0,
        balanceCents: 0,
        creditsResetAt: null,
      },
    }),
    prisma.subscription.updateMany({
      where: { stripeSubscriptionId: subscription.id },
      data: { status: "canceled", canceledAt: new Date() },
    }),
    prisma.balanceTransaction.create({
      data: {
        agencyId: agency.id,
        type: "DEBIT",
        amountCents: 0,
        balanceAfter: 0,
        description: "Abo gekündigt — Downgrade auf Free",
      },
    }),
  ]);

  console.log(`[Stripe Webhook] Agency ${agency.id} downgraded to FREE`);
}

async function handleSubscriptionUpdated(subscription: Stripe.Subscription) {
  const agency = await prisma.agency.findFirst({
    where: { stripeSubscriptionId: subscription.id },
    select: { id: true, subscriptionPlan: true },
  });

  if (!agency) return;

  const priceId = subscription.items.data[0]?.price?.id;
  if (!priceId) return;

  const planConfig = getPlanByPriceId(priceId);
  if (!planConfig) return;

  // Only process if plan actually changed
  if (agency.subscriptionPlan === planConfig.plan) return;

  const now = new Date();
  const subData = subscription as unknown as Record<string, unknown>;
  const periodStart = subData.current_period_start;
  const periodEnd = subData.current_period_end;

  await prisma.$transaction([
    prisma.agency.update({
      where: { id: agency.id },
      data: {
        subscriptionPlan: planConfig.plan,
        monthlyCredits: planConfig.credits,
        // On plan change: set credits to new plan amount
        balanceCents: planConfig.credits,
        creditsResetAt: now,
      },
    }),
    prisma.subscription.create({
      data: {
        agencyId: agency.id,
        stripeSubscriptionId: subscription.id,
        stripePriceId: priceId,
        plan: planConfig.plan,
        status: subscription.status as string,
        currentPeriodStart: typeof periodStart === "number" ? new Date(periodStart * 1000) : now,
        currentPeriodEnd: typeof periodEnd === "number" ? new Date(periodEnd * 1000) : now,
      },
    }),
    prisma.balanceTransaction.create({
      data: {
        agencyId: agency.id,
        type: "TOPUP",
        amountCents: planConfig.credits,
        balanceAfter: planConfig.credits,
        description: `Planwechsel zu ${planConfig.name} — ${planConfig.credits.toLocaleString("de-DE")} Credits`,
      },
    }),
  ]);

  console.log(
    `[Stripe Webhook] Agency ${agency.id} plan changed to ${planConfig.plan}`,
  );
}

async function handleTopUpPayment(session: Stripe.Checkout.Session) {
  const agencyId = session.metadata?.agencyId;
  const credits = parseInt(session.metadata?.credits || "0", 10);
  const packageId = session.metadata?.packageId || "unknown";
  const paymentIntentId =
    typeof session.payment_intent === "string"
      ? session.payment_intent
      : (session.payment_intent as { id?: string } | null)?.id;

  if (!agencyId || credits <= 0) {
    console.error("[Stripe Webhook] Invalid top-up metadata:", session.metadata);
    return;
  }

  // ADD credits to existing balance (don't reset)
  const [agency] = await prisma.$transaction([
    prisma.agency.update({
      where: { id: agencyId },
      data: { balanceCents: { increment: credits } },
      select: { balanceCents: true },
    }),
    prisma.balanceTransaction.create({
      data: {
        agencyId,
        type: "TOPUP",
        amountCents: credits,
        balanceAfter: 0, // Updated below
        description: `Credits aufgestockt: ${credits.toLocaleString("de-DE")} Credits (${packageId})`,
        stripePaymentId: paymentIntentId || undefined,
      },
    }),
  ]);

  // Update balanceAfter on the transaction
  const lastTx = await prisma.balanceTransaction.findFirst({
    where: { agencyId, type: "TOPUP", stripePaymentId: paymentIntentId || undefined },
    orderBy: { createdAt: "desc" },
  });
  if (lastTx) {
    await prisma.balanceTransaction.update({
      where: { id: lastTx.id },
      data: { balanceAfter: agency.balanceCents },
    });
  }

  console.log(
    `[Stripe Webhook] Agency ${agencyId} topped up ${credits} credits (package: ${packageId}). New balance: ${agency.balanceCents}`,
  );
}
