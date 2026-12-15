import { NextRequest, NextResponse } from "next/server";
import { requirePlatformAdmin } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  const { error: authError } = await requirePlatformAdmin();
  if (authError) return authError;

  const url = req.nextUrl;
  const status = url.searchParams.get("status");
  const category = url.searchParams.get("category");
  const search = url.searchParams.get("search");

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const where: any = {};

  if (status && status !== "all") {
    where.status = status;
  }
  if (category && category !== "all") {
    where.category = category;
  }
  if (search) {
    where.OR = [
      { title: { contains: search, mode: "insensitive" } },
      { body: { contains: search, mode: "insensitive" } },
    ];
  }

  const [feedbacks, statusCounts, categoryCounts] = await Promise.all([
    prisma.userFeedback.findMany({
      where,
      include: {
        user: { select: { name: true, email: true } },
        agency: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
    prisma.userFeedback.groupBy({
      by: ["status"],
      _count: true,
    }),
    prisma.userFeedback.groupBy({
      by: ["category"],
      _count: true,
    }),
  ]);

  const statusMap: Record<string, number> = {};
  for (const s of statusCounts) {
    statusMap[s.status] = s._count;
  }

  const categoryMap: Record<string, number> = {};
  for (const c of categoryCounts) {
    categoryMap[c.category] = c._count;
  }

  return NextResponse.json({
    feedbacks,
    statusCounts: statusMap,
    categoryCounts: categoryMap,
    total: feedbacks.length,
  });
}
