import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePlatformAdmin } from "@/lib/admin-auth";

export async function GET(req: Request) {
  const { error } = await requirePlatformAdmin();
  if (error) return error;

  const url = new URL(req.url);
  const status = url.searchParams.get("status");
  const search = url.searchParams.get("search") || "";

  const where: Record<string, unknown> = {};

  if (status && status !== "all") {
    where.status = status;
  }

  if (search) {
    where.OR = [
      { requesterEmail: { contains: search, mode: "insensitive" } },
      { requesterName: { contains: search, mode: "insensitive" } },
      { description: { contains: search, mode: "insensitive" } },
    ];
  }

  const requests = await prisma.gdprRequest.findMany({
    where,
    include: {
      agency: { select: { id: true, name: true } },
      user: { select: { id: true, email: true, name: true } },
      completedBy: { select: { id: true, name: true, email: true } },
    },
    orderBy: [{ status: "asc" }, { dueDate: "asc" }],
  });

  // Stats
  const stats = await prisma.gdprRequest.groupBy({
    by: ["status"],
    _count: true,
  });

  const overdue = await prisma.gdprRequest.count({
    where: {
      status: { in: ["OFFEN", "IN_BEARBEITUNG"] },
      dueDate: { lt: new Date() },
    },
  });

  return NextResponse.json({
    requests,
    stats: {
      total: requests.length,
      offen: stats.find((s) => s.status === "OFFEN")?._count ?? 0,
      inBearbeitung: stats.find((s) => s.status === "IN_BEARBEITUNG")?._count ?? 0,
      erledigt: stats.find((s) => s.status === "ERLEDIGT")?._count ?? 0,
      abgelehnt: stats.find((s) => s.status === "ABGELEHNT")?._count ?? 0,
      overdue,
    },
  });
}
