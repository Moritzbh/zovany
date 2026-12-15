import { NextResponse } from "next/server";
import { requirePlatformAdmin } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  const { error: authError } = await requirePlatformAdmin();
  if (authError) return authError;

  const { searchParams } = new URL(request.url);
  const status = searchParams.get("status");
  const search = searchParams.get("search");

  const where: Record<string, unknown> = {};
  if (status && status !== "all") {
    where.status = status;
  }
  if (search) {
    where.OR = [
      { ticketNumber: { contains: search, mode: "insensitive" } },
      { subject: { contains: search, mode: "insensitive" } },
      { user: { name: { contains: search, mode: "insensitive" } } },
      { user: { email: { contains: search, mode: "insensitive" } } },
    ];
  }

  const tickets = await prisma.supportTicket.findMany({
    where,
    include: {
      user: { select: { name: true, email: true } },
      agency: { select: { name: true } },
      _count: { select: { messages: true } },
    },
    orderBy: [
      { status: "asc" },
      { priority: "desc" },
      { createdAt: "desc" },
    ],
  });

  const counts = await prisma.supportTicket.groupBy({
    by: ["status"],
    _count: true,
  });

  const statusCounts: Record<string, number> = { open: 0, in_progress: 0, resolved: 0, closed: 0 };
  for (const c of counts) {
    statusCounts[c.status] = c._count;
  }

  return NextResponse.json({ tickets, statusCounts });
}
