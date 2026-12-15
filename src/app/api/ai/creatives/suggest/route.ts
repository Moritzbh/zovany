import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { suggestCreativeFrequency } from "@/services/ai-service";
import { handleAIError } from "@/lib/ai-error-handler";

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { clientId, strategyId } = body as {
      clientId: string;
      strategyId: string;
    };

    if (!clientId || !strategyId) {
      return NextResponse.json(
        { error: "clientId und strategyId sind erforderlich" },
        { status: 400 }
      );
    }

    const agencyId = (session.user as unknown as { agencyId: string }).agencyId;
    const client = await prisma.client.findFirst({
      where: { id: clientId, agencyId },
    });
    if (!client) {
      return NextResponse.json({ error: "Client nicht gefunden" }, { status: 404 });
    }

    const suggestion = await suggestCreativeFrequency(clientId, strategyId);
    return NextResponse.json({ suggestion });
  } catch (error) {
    return handleAIError(error, "Creative-Frequenz-Vorschlag");
  }
}
