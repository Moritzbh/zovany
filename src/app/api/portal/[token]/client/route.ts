import { NextResponse } from "next/server";
import { getPortalSession, verifyPortalToken } from "@/lib/portal-auth";
import { prisma } from "@/lib/prisma";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;

  // Verify portal session
  const session = await getPortalSession(req);
  if (!session || session.token !== token) {
    return NextResponse.json(
      { error: "Nicht autorisiert" },
      { status: 401 }
    );
  }

  // Verify token is valid and active
  const portalAccess = await verifyPortalToken(token);
  if (!portalAccess) {
    return NextResponse.json(
      { error: "Ungültiger Portal-Zugang" },
      { status: 404 }
    );
  }

  // Load full client data
  const client = await prisma.client.findUnique({
    where: { id: portalAccess.clientId },
    include: {
      styleguide: true,
      strategies: {
        where: { status: "COMPLETED" },
        orderBy: { createdAt: "desc" },
      },
      campaigns: {
        orderBy: { createdAt: "desc" },
      },
      creativeBatches: {
        include: {
          creatives: {
            orderBy: { scheduledDate: "asc" },
          },
          strategy: {
            select: { title: true },
          },
        },
        orderBy: { createdAt: "desc" },
      },
      // Manual uploads (direct clientId, no batch)
      manualCreatives: {
        orderBy: { scheduledDate: "asc" },
      },
      competitors: true,
      marketAnalysis: true,
      adPerformances: {
        include: {
          creative: {
            select: {
              headline: true,
              imageUrl: true,
              platform: true,
            },
          },
        },
        orderBy: { importedAt: "desc" },
        take: 50,
      },
    },
  });

  if (!client) {
    return NextResponse.json(
      { error: "Kunde nicht gefunden" },
      { status: 404 }
    );
  }

  // Agency branding data (no sensitive keys)
  const agency = portalAccess.client.agency;
  const branding = {
    name: agency.name,
    logo: agency.logo,
    logoDark: agency.logoDark,
    website: agency.website,
    primaryColor: agency.primaryColor || "#6366F1",
    secondaryColor: agency.secondaryColor || "#0F172A",
    accentColor: agency.accentColor || "#06B6D4",
    brandFont: agency.brandFont || "Inter",
  };

  return NextResponse.json({
    client: {
      id: client.id,
      name: client.name,
      website: client.website,
      logoUrl: client.logoUrl,
      industry: client.industry,
      targetAudience: client.targetAudience,
      budgetRange: client.budgetRange,
      goals: client.goals,
      workflowStatus: client.workflowStatus,
      styleguide: client.styleguide,
      strategies: client.strategies,
      campaigns: client.campaigns,
      creativeBatches: client.creativeBatches,
      manualCreatives: client.manualCreatives,
      competitors: client.competitors,
      marketAnalysis: client.marketAnalysis,
      adPerformances: client.adPerformances,
    },
    branding,
  });
}
