import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const agencyId = (session.user as { agencyId: string }).agencyId;
  const url = new URL(req.url);
  const months = parseInt(url.searchParams.get("months") || "6");

  const history = await prisma.aiUsageMonthlyAgency.findMany({
    where: { agencyId },
    orderBy: [{ year: "desc" }, { month: "desc" }],
    take: months,
  });

  return NextResponse.json({ history: history.reverse() });
}
