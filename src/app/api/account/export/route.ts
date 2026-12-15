import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/**
 * GET /api/account/export
 * DSGVO Art. 20 — Right to data portability
 *
 * Returns all personal data stored for the user and their agency as JSON.
 * Sensitive fields (hashed passwords, Meta tokens, internal IDs) are excluded.
 */
export async function GET() {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const userId = (session.user as unknown as { id: string }).id;
  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;

  try {
    // 1. User profile
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        email: true,
        name: true,
        role: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    // 2. Agency data
    const agency = await prisma.agency.findUnique({
      where: { id: agencyId },
      select: {
        name: true,
        website: true,
        primaryColor: true,
        secondaryColor: true,
        accentColor: true,
        brandFont: true,
        subscriptionPlan: true,
        balanceCents: true,
        createdAt: true,
      },
    });

    // 3. All clients with full sub-data
    const clients = await prisma.client.findMany({
      where: { agencyId },
      select: {
        name: true,
        website: true,
        industry: true,
        businessType: true,
        targetAudience: true,
        budgetRange: true,
        goals: true,
        funnelUrlTofu: true,
        funnelUrlMofu: true,
        funnelUrlBofu: true,
        workflowStatus: true,
        createdAt: true,
        styleguide: {
          select: {
            brandStory: true,
            brandPersonality: true,
            brandArchetype: true,
            brandMission: true,
            brandVision: true,
            brandValues: true,
            colors: true,
            typography: true,
            toneOfVoice: true,
            addressForm: true,
            status: true,
            createdAt: true,
          },
        },
        competitors: {
          select: {
            name: true,
            website: true,
            analysis: true,
            createdAt: true,
          },
        },
        marketAnalysis: {
          select: {
            marketOverview: true,
            trends: true,
            opportunities: true,
            threats: true,
            targetSegments: true,
            recommendations: true,
            createdAt: true,
          },
        },
        strategies: {
          select: {
            title: true,
            description: true,
            targetAudience: true,
            budget: true,
            goal: true,
            status: true,
            createdAt: true,
          },
        },
        campaigns: {
          select: {
            name: true,
            objective: true,
            status: true,
            budget: true,
            startDate: true,
            endDate: true,
            createdAt: true,
          },
        },
        creativeBatches: {
          select: {
            weeklyCount: true,
            startDate: true,
            status: true,
            createdAt: true,
            creatives: {
              select: {
                pillar: true,
                platform: true,
                format: true,
                headline: true,
                primaryText: true,
                callToAction: true,
                imageUrl: true,
                scheduledDate: true,
                status: true,
                createdAt: true,
              },
            },
          },
        },
        agencyNotes: {
          select: {
            context: true,
            content: true,
            aiGenerated: true,
            createdAt: true,
          },
        },
        portalAccess: {
          select: {
            isActive: true,
            createdAt: true,
            users: {
              select: {
                email: true,
                name: true,
                status: true,
                createdAt: true,
              },
            },
          },
        },
      },
    });

    // 4. AI usage summary
    const aiUsage = await prisma.aiUsageMonthlyAgency.findMany({
      where: { agencyId },
      select: {
        year: true,
        month: true,
        geminiTokens: true,
        geminiCostCents: true,
        manusTaskCount: true,
        manusCostCents: true,
        nanoBananaImages: true,
        nanobanaCostCents: true,
        totalCostCents: true,
        clientCount: true,
      },
      orderBy: [{ year: "desc" }, { month: "desc" }],
    });

    // 5. Balance transactions
    const transactions = await prisma.balanceTransaction.findMany({
      where: { agencyId },
      select: {
        type: true,
        amountCents: true,
        balanceAfter: true,
        description: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
    });

    const exportData = {
      exportedAt: new Date().toISOString(),
      exportVersion: "1.0",
      description:
        "Datenexport gemäß Art. 20 DSGVO — Alle bei Zovany gespeicherten personenbezogenen Daten.",
      user,
      agency,
      clients,
      aiUsage,
      transactions,
    };

    const dateStr = new Date().toISOString().split("T")[0];
    const filename = `zovany-datenexport-${dateStr}.json`;

    return new NextResponse(JSON.stringify(exportData, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (error) {
    console.error(
      "Data export error:",
      error instanceof Error ? error.message : "Unknown error"
    );
    return NextResponse.json(
      { error: "Fehler beim Datenexport. Bitte versuche es erneut." },
      { status: 500 }
    );
  }
}
