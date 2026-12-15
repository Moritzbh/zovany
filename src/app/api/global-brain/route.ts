import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { aggregateGlobalInsights } from "@/services/global-brain-service";

export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const industry = searchParams.get("industry");

  const insights = await prisma.globalInsight.findMany({
    where: industry ? { OR: [{ industry }, { industry: "GLOBAL" }] } : undefined,
    orderBy: { updatedAt: "desc" },
  });

  return NextResponse.json({ insights });
}

export async function POST() {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  // Only platform admins can trigger global brain aggregation
  const userId = (session.user as { id: string }).id;
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { isPlatformAdmin: true },
  });
  if (!user?.isPlatformAdmin) {
    return NextResponse.json({ error: "Nur Platform-Admins" }, { status: 403 });
  }

  try {
    const result = await aggregateGlobalInsights();
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    console.error("Global Brain aggregation error:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json(
      { error: "Fehler bei der Aggregation" },
      { status: 500 }
    );
  }
}
