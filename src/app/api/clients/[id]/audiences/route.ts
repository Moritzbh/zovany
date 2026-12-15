import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import type { ExtendedSession } from "@/types";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const agencyId = (session as ExtendedSession).user.agencyId;
  const { id } = await params;

  const client = await prisma.client.findFirst({
    where: { id, agencyId },
    select: { id: true },
  });

  if (!client) {
    return NextResponse.json(
      { error: "Client nicht gefunden" },
      { status: 404 }
    );
  }

  // --- Fetch all audiences for this client ---
  const audiences = await prisma.metaAudience.findMany({
    where: { clientId: id },
    orderBy: { createdAt: "desc" },
  });

  // --- Opportunities based on ad performance (last 30 days) ---
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  const recentPerformance = await prisma.adPerformance.findMany({
    where: {
      clientId: id,
      importedAt: { gte: thirtyDaysAgo },
    },
    select: {
      landingPageViews: true,
      videoThruplay: true,
      frequency: true,
    },
  });

  const totalLPV = recentPerformance.reduce(
    (sum, p) => sum + (p.landingPageViews ?? 0),
    0
  );
  const totalVideoThruplay = recentPerformance.reduce(
    (sum, p) => sum + (p.videoThruplay ?? 0),
    0
  );
  const frequencyEntries = recentPerformance.filter(
    (p) => p.frequency != null && p.frequency > 0
  );
  const avgFrequency =
    frequencyEntries.length > 0
      ? frequencyEntries.reduce((sum, p) => sum + (p.frequency ?? 0), 0) /
        frequencyEntries.length
      : 0;

  const existingTypes = new Set(audiences.map((a) => a.audienceType));

  const opportunities: {
    type: string;
    title: string;
    description: string;
    priority: "HIGH" | "MEDIUM" | "LOW";
    dataPoints: number;
  }[] = [];

  if (totalLPV >= 500 && !existingTypes.has("website_all")) {
    opportunities.push({
      type: "website_all",
      title: "Website-Besucher Audience erstellen",
      description: `${totalLPV.toLocaleString("de-DE")} Landing Page Views in den letzten 30 Tagen. Eine Website-Audience kann fuer Retargeting genutzt werden.`,
      priority: "HIGH",
      dataPoints: totalLPV,
    });
  }

  if (totalVideoThruplay >= 500 && !existingTypes.has("engagement_video")) {
    opportunities.push({
      type: "engagement_video",
      title: "Video-Engagement Audience erstellen",
      description: `${totalVideoThruplay.toLocaleString("de-DE")} Video ThruPlays in den letzten 30 Tagen. Eine Video-Engagement-Audience ist ideal fuer Retargeting.`,
      priority: "HIGH",
      dataPoints: totalVideoThruplay,
    });
  }

  if (avgFrequency > 3.0) {
    opportunities.push({
      type: "lookalike",
      title: "Lookalike Audience empfohlen",
      description: `Durchschnittliche Frequenz von ${avgFrequency.toFixed(1)} deutet auf Audience-Saettigung hin. Eine Lookalike Audience kann die Reichweite erweitern.`,
      priority: "MEDIUM",
      dataPoints: frequencyEntries.length,
    });
  }

  // --- Pixel status ---
  const metaConnection = await prisma.metaConnection.findUnique({
    where: { clientId: id },
    select: { pixelId: true },
  });

  const sevenDaysAgo = new Date();
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

  const recentPixelData = await prisma.adPerformance.findMany({
    where: {
      clientId: id,
      importedAt: { gte: sevenDaysAgo },
    },
    select: {
      landingPageViews: true,
      conversions: true,
    },
  });

  const recentLPV = recentPixelData.reduce(
    (sum, p) => sum + (p.landingPageViews ?? 0),
    0
  );
  const recentConversions = recentPixelData.reduce(
    (sum, p) => sum + p.conversions,
    0
  );

  const pixelStatus = {
    connected: !!(metaConnection?.pixelId),
    recentEvents: recentLPV,
    recentPurchases: recentConversions,
  };

  // --- Format audience response ---
  const formattedAudiences = audiences.map((a) => ({
    id: a.id,
    name: a.name,
    audienceType: a.audienceType,
    funnelStage: a.funnelStage ?? null,
    status: a.status,
    approximateSize: a.approximateSize ?? null,
    retentionDays: a.retentionDays,
    lookalikeRatio: a.lookalikeRatio ?? null,
    metaAudienceId: a.metaAudienceId ?? null,
    usedInCampaigns: a.usedInCampaigns,
    createdAt: a.createdAt.toISOString(),
    lastSyncedAt: a.lastSyncedAt?.toISOString() ?? null,
  }));

  return NextResponse.json({
    audiences: formattedAudiences,
    opportunities,
    pixelStatus,
  });
}
