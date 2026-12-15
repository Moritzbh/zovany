import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePlatformAdmin } from "@/lib/admin-auth";

export async function GET() {
  const { error } = await requirePlatformAdmin();
  if (error) return error;

  const [allAgencies, lowBalance, zeroBalance, recentTransactions] =
    await Promise.all([
      prisma.agency.findMany({
        select: {
          id: true,
          name: true,
          balanceCents: true,
          subscriptionPlan: true,
        },
        orderBy: { balanceCents: "asc" },
      }),
      prisma.agency.findMany({
        where: { balanceCents: { lt: 500 }, subscriptionPlan: { not: "FREE" } },
        select: {
          id: true,
          name: true,
          balanceCents: true,
          subscriptionPlan: true,
        },
        orderBy: { balanceCents: "asc" },
      }),
      prisma.agency.findMany({
        where: { balanceCents: { lte: 0 }, subscriptionPlan: { not: "FREE" } },
        select: {
          id: true,
          name: true,
          balanceCents: true,
          subscriptionPlan: true,
        },
        orderBy: { balanceCents: "asc" },
      }),
      prisma.balanceTransaction.findMany({
        take: 30,
        orderBy: { createdAt: "desc" },
        include: {
          agency: { select: { id: true, name: true } },
        },
      }),
    ]);

  return NextResponse.json({
    allAgencies,
    lowBalance,
    zeroBalance,
    recentTransactions: recentTransactions.map((t) => ({
      id: t.id,
      type: t.type,
      amountCents: t.amountCents,
      balanceAfter: t.balanceAfter,
      description: t.description,
      agencyId: t.agency.id,
      agencyName: t.agency.name,
      createdAt: t.createdAt,
    })),
  });
}
