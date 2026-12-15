import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { notifyWeeklyReport } from "@/services/notification-service";

export const maxDuration = 60;

/**
 * Cron endpoint: Weekly Report Notifications
 *
 * Generates a short performance summary per client and pushes it as
 * a WEEKLY_REPORT notification so agencies see Monday-morning recaps.
 *
 * Schedule: Mondays 09:00 (configured in vercel.json)
 */
export async function GET(req: Request) {
  const authHeader = req.headers.get("authorization");
  if (!process.env.CRON_SECRET || authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const now = new Date();
  const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  let notified = 0;
  let skipped = 0;

  try {
    const clients = await prisma.client.findMany({
      select: { id: true, name: true, agencyId: true },
    });

    for (const client of clients) {
      try {
        // Aggregate last 7 days of performance
        const perfs = await prisma.adPerformance.findMany({
          where: { clientId: client.id, importedAt: { gte: weekAgo } },
          select: { spend: true, roas: true, ctr: true, impressions: true, clicks: true, conversions: true },
        });

        if (perfs.length === 0) {
          // No performance data → skip rather than spam with empty reports
          skipped++;
          continue;
        }

        const totalSpend = perfs.reduce((s, p) => s + (p.spend || 0), 0);
        const totalConversions = perfs.reduce((s, p) => s + (p.conversions || 0), 0);
        const avgRoas = perfs.reduce((s, p) => s + (p.roas || 0), 0) / perfs.length;
        const avgCtr = perfs.reduce((s, p) => s + (p.ctr || 0), 0) / perfs.length;

        // Count approved creatives this week
        const newCreatives = await prisma.generatedCreative.count({
          where: {
            OR: [{ clientId: client.id }, { batch: { clientId: client.id } }],
            createdAt: { gte: weekAgo },
          },
        });

        // Count executed brain actions this week
        const executedActions = await prisma.brainAction.count({
          where: {
            clientId: client.id,
            status: "EXECUTED",
            executedAt: { gte: weekAgo },
          },
        });

        const parts: string[] = [];
        parts.push(`${totalSpend.toFixed(2)}€ Spend`);
        if (avgRoas > 0) parts.push(`ROAS ${avgRoas.toFixed(2)}`);
        if (avgCtr > 0) parts.push(`CTR ${(avgCtr * 100).toFixed(2)}%`);
        if (totalConversions > 0) parts.push(`${totalConversions} Conv.`);
        if (newCreatives > 0) parts.push(`${newCreatives} neue Creatives`);
        if (executedActions > 0) parts.push(`${executedActions} Brain-Aktionen`);

        const highlights = parts.join(" · ");

        await notifyWeeklyReport({
          agencyId: client.agencyId,
          clientId: client.id,
          clientName: client.name,
          highlights,
        });
        notified++;
      } catch (err) {
        console.error(`[WeeklyReport] Failed for client ${client.id}:`, err);
        skipped++;
      }
    }

    return NextResponse.json({ success: true, notified, skipped, clientsTotal: clients.length });
  } catch (error) {
    console.error("[WeeklyReport] Fatal error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unknown" },
      { status: 500 }
    );
  }
}
