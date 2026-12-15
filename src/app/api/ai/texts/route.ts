import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { generateAdTexts } from "@/services/ai-service";
import { handleAIError } from "@/lib/ai-error-handler";

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  try {
    const { clientId, context } = await req.json();

    if (!clientId) {
      return NextResponse.json(
        { error: "clientId ist erforderlich" },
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

    const texts = await generateAdTexts(clientId, context || "Allgemeine Werbekampagne");
    return NextResponse.json({ texts });
  } catch (error) {
    return handleAIError(error, "Texterstellung");
  }
}
