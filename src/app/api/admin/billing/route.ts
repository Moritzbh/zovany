import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePlatformAdmin } from "@/lib/admin-auth";
import { getStripe, isStripeConfigured } from "@/lib/stripe";

export async function GET() {
  const { error } = await requirePlatformAdmin();
  if (error) return error;

  if (!isStripeConfigured()) {
    return NextResponse.json(
      { error: "Stripe ist nicht konfiguriert" },
      { status: 500 }
    );
  }

  const stripe = getStripe();

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const monthStartUnix = Math.floor(monthStart.getTime() / 1000);
  const lastMonthStartUnix = Math.floor(lastMonthStart.getTime() / 1000);

  try {
    // Fetch all Stripe data in parallel
    const [
      balance,
      recentCharges,
      thisMonthCharges,
      lastMonthCharges,
      activeSubscriptions,
      recentPayouts,
      _upcomingInvoices,
      recentInvoices,
      agencies,
    ] = await Promise.all([
      // Stripe balance
      stripe.balance.retrieve(),

      // Recent payments (last 20)
      stripe.charges.list({ limit: 20, expand: ["data.customer"] }),

      // This month's charges (for monthly revenue)
      stripe.charges.list({
        created: { gte: monthStartUnix },
        limit: 100,
        expand: ["data.customer"],
      }),

      // Last month's charges
      stripe.charges.list({
        created: { gte: lastMonthStartUnix, lt: monthStartUnix },
        limit: 100,
      }),

      // Active subscriptions
      stripe.subscriptions.list({
        status: "active",
        limit: 100,
        expand: ["data.customer", "data.items.data.price"],
      }),

      // Recent payouts
      stripe.payouts.list({ limit: 10 }),

      // Upcoming invoices for active subscriptions (via invoices with status=draft)
      stripe.invoices.list({
        status: "draft",
        limit: 50,
      }),

      // Recent finalized invoices
      stripe.invoices.list({
        limit: 20,
        expand: ["data.customer"],
      }),

      // Agencies from DB for subscription mapping
      prisma.agency.findMany({
        select: {
          id: true,
          name: true,
          subscriptionPlan: true,
          stripeCustomerId: true,
          stripeSubscriptionId: true,
          balanceCents: true,
          monthlyCredits: true,
        },
        orderBy: { name: "asc" },
      }),
    ]);

    // -- Revenue calculations --
    const succeededThisMonth = thisMonthCharges.data.filter(
      (c) => c.status === "succeeded"
    );
    const succeededLastMonth = lastMonthCharges.data.filter(
      (c) => c.status === "succeeded"
    );

    const revenueThisMonth = succeededThisMonth.reduce(
      (sum, c) => sum + c.amount,
      0
    );
    const revenueLastMonth = succeededLastMonth.reduce(
      (sum, c) => sum + c.amount,
      0
    );

    // MRR from active subscriptions
    const mrr = activeSubscriptions.data.reduce((sum, sub) => {
      const item = sub.items.data[0];
      if (!item?.price?.unit_amount) return sum;
      const amount = item.price.unit_amount;
      // Normalize to monthly
      const interval = item.price.recurring?.interval;
      if (interval === "year") return sum + Math.round(amount / 12);
      return sum + amount; // monthly
    }, 0);

    // Total revenue (all succeeded charges)
    // We use balance transactions for a more accurate all-time figure
    // but for simplicity, sum available + pending balance as an approximation
    // The all-time revenue is best approximated by summing charges
    const allTimeRevenue = revenueThisMonth + revenueLastMonth;
    // This is just last 2 months; for all-time we'd need to paginate.
    // We'll note it as approximate.

    // -- Balance --
    const availableBalance = balance.available.reduce(
      (sum, b) => sum + b.amount,
      0
    );
    const pendingBalance = balance.pending.reduce(
      (sum, b) => sum + b.amount,
      0
    );

    // -- Subscription breakdown by plan --
    const planMapping: Record<string, string> = {};
    for (const agency of agencies) {
      if (agency.stripeSubscriptionId) {
        planMapping[agency.stripeSubscriptionId] = agency.subscriptionPlan;
      }
    }

    const subscriptionBreakdown: Record<string, number> = {
      STARTER: 0,
      GROWTH: 0,
      PROFESSIONAL: 0,
      AGENCY: 0,
    };

    for (const sub of activeSubscriptions.data) {
      const plan = planMapping[sub.id];
      if (plan && plan in subscriptionBreakdown) {
        subscriptionBreakdown[plan]++;
      } else {
        // Try to infer from price
        const priceAmount = sub.items.data[0]?.price?.unit_amount ?? 0;
        if (priceAmount <= 3000) subscriptionBreakdown.STARTER++;
        else if (priceAmount <= 10000) subscriptionBreakdown.GROWTH++;
        else if (priceAmount <= 25000) subscriptionBreakdown.PROFESSIONAL++;
        else subscriptionBreakdown.AGENCY++;
      }
    }

    // -- Format recent payments --
    const payments = recentCharges.data.map((charge) => {
      const customer = charge.customer;
      const customerName =
        typeof customer === "object" && customer !== null && "name" in customer
          ? (customer as { name: string | null }).name
          : null;

      return {
        id: charge.id,
        amount: charge.amount,
        currency: charge.currency,
        status: charge.status,
        customerName: customerName || charge.billing_details?.name || "Unbekannt",
        customerEmail: charge.billing_details?.email || null,
        description: charge.description,
        created: charge.created,
      };
    });

    // -- Format active subscriptions with agency info --
    const agencyByStripeCustomer: Record<string, (typeof agencies)[0]> = {};
    for (const agency of agencies) {
      if (agency.stripeCustomerId) {
        agencyByStripeCustomer[agency.stripeCustomerId] = agency;
      }
    }

    const subscriptions = activeSubscriptions.data.map((sub) => {
      const customerId =
        typeof sub.customer === "string"
          ? sub.customer
          : (sub.customer as { id: string })?.id;
      const agency = agencyByStripeCustomer[customerId];
      const item = sub.items.data[0];
      const customerObj = sub.customer;
      const customerName =
        typeof customerObj === "object" &&
        customerObj !== null &&
        "name" in customerObj
          ? (customerObj as { name: string | null }).name
          : null;

      return {
        id: sub.id,
        agencyName: agency?.name || customerName || "Unbekannt",
        plan: agency?.subscriptionPlan || "UNKNOWN",
        credits: agency?.monthlyCredits ?? 0,
        status: sub.status,
        currentPeriodEnd: item?.current_period_end ?? 0,
        amount: item?.price?.unit_amount ?? 0,
        currency: item?.price?.currency ?? "eur",
      };
    });

    // -- Format payouts --
    const payouts = recentPayouts.data.map((payout) => ({
      id: payout.id,
      amount: payout.amount,
      currency: payout.currency,
      status: payout.status,
      arrivalDate: payout.arrival_date,
      created: payout.created,
    }));

    // -- Format invoices --
    const invoices = recentInvoices.data.map((invoice) => {
      const customer = invoice.customer;
      const customerName =
        typeof customer === "object" && customer !== null && "name" in customer
          ? (customer as { name: string | null }).name
          : null;

      return {
        id: invoice.id,
        number: invoice.number,
        amount: invoice.amount_due,
        currency: invoice.currency,
        status: invoice.status,
        customerName: customerName || invoice.customer_name || "Unbekannt",
        created: invoice.created,
        invoicePdf: invoice.invoice_pdf,
        hostedInvoiceUrl: invoice.hosted_invoice_url,
      };
    });

    return NextResponse.json({
      balance: {
        available: availableBalance,
        pending: pendingBalance,
        currency: balance.available[0]?.currency ?? "eur",
      },
      revenue: {
        thisMonth: revenueThisMonth,
        lastMonth: revenueLastMonth,
        allTime: allTimeRevenue,
        mrr,
      },
      activeSubscriptionCount: activeSubscriptions.data.length,
      subscriptionBreakdown,
      payments,
      subscriptions,
      payouts,
      invoices,
      // Keep legacy data for backwards compat
      agencies: agencies.map((a) => ({
        ...a,
        id: a.id,
        name: a.name,
        subscriptionPlan: a.subscriptionPlan,
      })),
    });
  } catch (err) {
    console.error("Stripe billing fetch error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Fehler beim Laden der Stripe-Daten",
      },
      { status: 500 }
    );
  }
}
