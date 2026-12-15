import { NextResponse, after } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { generateCreativeBatch } from "@/services/ai-service";
import { handleAIError } from "@/lib/ai-error-handler";
import { checkBalance, ESTIMATED_COSTS } from "@/lib/balance-guard";

export const maxDuration = 300; // 5 minutes — Vercel Pro limit, Manus uses async polling

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { clientId, strategyId, weeklyCount, startDate } = body as {
      clientId: string;
      strategyId: string;
      weeklyCount: number;
      startDate: string;
    };

    if (!clientId || !strategyId || !weeklyCount || !startDate) {
      return NextResponse.json(
        { error: "clientId, strategyId, weeklyCount und startDate sind erforderlich" },
        { status: 400 }
      );
    }

    // Verify client belongs to this agency + pre-check balance
    const agencyId = (session.user as { agencyId: string }).agencyId;
    const client = await prisma.client.findFirst({
      where: { id: clientId, agencyId },
      select: { agencyId: true },
    });
    if (!client) {
      return NextResponse.json({ error: "Client nicht gefunden" }, { status: 404 });
    }
    await checkBalance(client.agencyId, ESTIMATED_COSTS.manus);

    const batch = await prisma.creativeBatch.create({
      data: {
        clientId,
        strategyId,
        weeklyCount,
        startDate: new Date(startDate),
        status: "PENDING",
      },
    });

    // Creative generation runs in the background (survives after response)
    after(async () => {
      try {
        await generateCreativeBatch(clientId, strategyId, batch.id, weeklyCount, new Date(startDate));
      } catch (err) {
        console.error("Creative batch generation failed:", err instanceof Error ? err.message : "Unknown error");
        await prisma.creativeBatch.update({
          where: { id: batch.id },
          data: { status: "FAILED" },
        }).catch(() => {});
      }
    });

    return NextResponse.json({ batchId: batch.id });
  } catch (error) {
    return handleAIError(error, "Creative-Batch-Erstellung");
  }
}
