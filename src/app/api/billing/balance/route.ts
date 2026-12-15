import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isStripeConfigured, CREDIT_PACKAGES } from "@/lib/stripe";

export async function GET() {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const agencyId = (session.user as { agencyId: string }).agencyId;

  const [agency, transactions] = await Promise.all([
    prisma.agency.findUnique({
      where: { id: agencyId },
      select: { balanceCents: true, stripeCustomerId: true },
    }),
    prisma.balanceTransaction.findMany({
      where: { agencyId },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
  ]);

  return NextResponse.json({
    balanceCents: agency?.balanceCents ?? 0,
    stripeConfigured: isStripeConfigured(),
    creditPackages: CREDIT_PACKAGES,
    transactions: transactions.map((t) => ({
      id: t.id,
      type: t.type,
      amountCents: t.amountCents,
      balanceAfter: t.balanceAfter,
      description: t.description,
      createdAt: t.createdAt,
    })),
  });
}
