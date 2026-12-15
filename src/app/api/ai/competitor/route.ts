import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { analyzeCompetitor } from "@/services/ai-service";
import { crawlWebsite } from "@/services/crawl-service";
import { handleAIError } from "@/lib/ai-error-handler";
import { assertPlanCanUseFeature, planGateResponse } from "@/lib/plan-gate";

export const maxDuration = 300; // 5 minutes — Vercel Pro plan limit

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  try {
    const { clientId, competitorName, competitorWebsite } = await req.json();

    if (!clientId || !competitorName || !competitorWebsite) {
      return NextResponse.json(
        {
          error:
            "clientId, competitorName und competitorWebsite sind erforderlich",
        },
        { status: 400 }
      );
    }

    const agencyId = (session.user as unknown as { agencyId: string }).agencyId;

    try {
      await assertPlanCanUseFeature(agencyId, "phase1_analysis");
    } catch (err) {
      const gate = planGateResponse(err);
      if (gate) return NextResponse.json(gate.body, { status: gate.status });
      throw err;
    }

    const client = await prisma.client.findFirst({
      where: { id: clientId, agencyId },
    });
    if (!client) {
      return NextResponse.json({ error: "Client nicht gefunden" }, { status: 404 });
    }

    // Crawl competitor website
    let crawledData = "";
    try {
      const data = await crawlWebsite(competitorWebsite);
      crawledData = JSON.stringify(data);
    } catch {
      crawledData = "Website konnte nicht gecrawlt werden";
    }

    const analysis = await analyzeCompetitor(
      clientId,
      competitorName,
      competitorWebsite,
      crawledData
    );

    return NextResponse.json({ analysis });
  } catch (error) {
    return handleAIError(error, "Konkurrenzanalyse");
  }
}
