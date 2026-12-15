import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getPlanCredits } from "@/lib/stripe";

/**
 * Vercel Cron job: runs daily at midnight.
 * Checks all agencies where creditsResetAt + 30 days < now.
 * Resets balanceCents to the plan's monthly credits.
 *
 * Note: The primary credit reset mechanism is via Stripe's `invoice.paid` webhook.
 * This cron serves as a safety net for edge cases where the webhook might be missed.
 */
export async function GET(req: Request) {
  // Verify cron secret (Vercel sends this header for cron jobs)
  const authHeader = req.headers.get("authorization");
  if (!process.env.CRON_SECRET || authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const now = new Date();
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

  try {
    // Find agencies with active subscriptions that need credit reset
    const agencies = await prisma.agency.findMany({
      where: {
        subscriptionPlan: { not: "FREE" },
        creditsResetAt: { lt: thirtyDaysAgo },
        OR: [{ stripeSubscriptionId: { not: null } }, { shopifyAboStatus: "ACTIVE" }],
      },
      select: {
        id: true,
        subscriptionPlan: true,
        monthlyCredits: true,
        creditsResetAt: true,
      },
    });

    let resetCount = 0;

    for (const agency of agencies) {
      const credits = getPlanCredits(agency.subscriptionPlan);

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
            description: `Monatliches Credit-Reset (Cron): ${credits.toLocaleString("de-DE")} Credits`,
          },
        }),
      ]);

      resetCount++;
      console.log(
        `[Credit Reset Cron] Agency ${agency.id} reset to ${credits} credits`,
      );
    }

    return NextResponse.json({
      success: true,
      agenciesChecked: agencies.length,
      agenciesReset: resetCount,
    });
  } catch (error) {
    console.error("[Credit Reset Cron] Error:", error);
    return NextResponse.json(
      { error: "Cron job failed" },
      { status: 500 },
    );
  }
}
