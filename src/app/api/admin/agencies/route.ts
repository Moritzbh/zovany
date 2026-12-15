import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePlatformAdmin } from "@/lib/admin-auth";

export async function GET(req: Request) {
  const { error } = await requirePlatformAdmin();
  if (error) return error;

  const url = new URL(req.url);
  const search = url.searchParams.get("search") || "";
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

  const where = search
    ? {
        OR: [
          { name: { contains: search, mode: "insensitive" as const } },
          {
            users: {
              some: {
                email: { contains: search, mode: "insensitive" as const },
              },
            },
          },
        ],
      }
    : {};

  const agencies = await prisma.agency.findMany({
    where,
    include: {
      users: {
        where: { role: "ADMIN" },
        take: 1,
        select: { email: true },
      },
      subscriptions: {
        orderBy: { createdAt: "asc" },
        select: { status: true, plan: true, createdAt: true, canceledAt: true },
      },
      _count: { select: { clients: true, users: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  // Fetch monthly usage for all agencies in one query
  const monthlyUsages = await prisma.aiUsageLog.groupBy({
    by: ["agencyId"],
    where: { createdAt: { gte: monthStart } },
    _sum: { costCents: true },
  });

  const usageMap = new Map(
    monthlyUsages.map((u) => [u.agencyId, u._sum.costCents ?? 0])
  );

  // Fetch lifetime spend (all DEBIT transactions) per agency
  const lifetimeSpends = await prisma.balanceTransaction.groupBy({
    by: ["agencyId"],
    where: { type: "DEBIT" },
    _sum: { amountCents: true },
  });

  const spendMap = new Map(
    lifetimeSpends.map((s) => [s.agencyId, Math.abs(s._sum.amountCents ?? 0)])
  );

  return NextResponse.json({
    agencies: agencies.map((a) => {
      // Build customer periods from subscriptions
      const periods: { from: string; to: string | null }[] = [];
      for (const sub of a.subscriptions) {
        const from = new Date(sub.createdAt).toLocaleDateString("de-DE", {
          month: "2-digit",
          year: "numeric",
        });
        const to = sub.canceledAt
          ? new Date(sub.canceledAt).toLocaleDateString("de-DE", {
              month: "2-digit",
              year: "numeric",
            })
          : null;
        periods.push({ from, to });
      }

      // Active subscription plan (latest active, or latest overall)
      const activeSub = a.subscriptions.findLast((s) => s.status === "active");
      const subStatus = activeSub
        ? "active"
        : a.subscriptions.length > 0
          ? a.subscriptions[a.subscriptions.length - 1].status
          : "none";

      return {
        id: a.id,
        name: a.name,
        email: a.users[0]?.email ?? null,
        subscriptionPlan: a.subscriptionPlan,
        subscriptionStatus: subStatus,
        balanceCents: a.balanceCents,
        lifetimeSpendCents: spendMap.get(a.id) ?? 0,
        clientCount: a._count.clients,
        userCount: a._count.users,
        monthlyUsage: usageMap.get(a.id) ?? 0,
        customerPeriods: periods,
        createdAt: a.createdAt,
      };
    }),
  });
}
