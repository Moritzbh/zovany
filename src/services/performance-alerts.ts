import { prisma } from "@/lib/prisma";
import { notifyPerformanceAlert } from "@/services/notification-service";

/**
 * Generate performance alerts by comparing current vs previous performance data.
 * Called after meta-sync for each client.
 */
export async function generatePerformanceAlerts(
  clientId: string,
  agencyId: string,
  clientName: string
) {
  try {
    // Fetch last 14 days of AdPerformance data for the client
    const fourteenDaysAgo = new Date();
    fourteenDaysAgo.setDate(fourteenDaysAgo.getDate() - 14);

    const performances = await prisma.adPerformance.findMany({
      where: {
        clientId,
        importedAt: { gte: fourteenDaysAgo },
      },
      orderBy: { importedAt: "desc" },
    });

    if (performances.length === 0) return;

    // Group by date (YYYY-MM-DD)
    const byDate: Record<
      string,
      { spend: number; impressions: number; clicks: number; conversions: number; roas: number; count: number }
    > = {};

    for (const p of performances) {
      const dateKey = p.importedAt.toISOString().split("T")[0];
      if (!byDate[dateKey]) {
        byDate[dateKey] = { spend: 0, impressions: 0, clicks: 0, conversions: 0, roas: 0, count: 0 };
      }
      byDate[dateKey].spend += p.spend;
      byDate[dateKey].impressions += p.impressions;
      byDate[dateKey].clicks += p.clicks;
      byDate[dateKey].conversions += p.conversions;
      byDate[dateKey].roas += p.roas;
      byDate[dateKey].count += 1;
    }

    // Sort dates descending
    const dates = Object.keys(byDate).sort((a, b) => b.localeCompare(a));

    if (dates.length < 2) return;

    // --- Day-over-day comparison ---
    const today = byDate[dates[0]];
    const yesterday = byDate[dates[1]];

    // Average ROAS per day (sum of roas / count of entries)
    const todayROAS = today.count > 0 ? today.roas / today.count : 0;
    const yesterdayROAS = yesterday.count > 0 ? yesterday.roas / yesterday.count : 0;

    // CTR = clicks / impressions
    const todayCTR = today.impressions > 0 ? (today.clicks / today.impressions) * 100 : 0;
    const yesterdayCTR = yesterday.impressions > 0 ? (yesterday.clicks / yesterday.impressions) * 100 : 0;

    // CPA = spend / conversions
    const todayCPA = today.conversions > 0 ? today.spend / today.conversions : 0;
    const yesterdayCPA = yesterday.conversions > 0 ? yesterday.spend / yesterday.conversions : 0;

    const alerts: Promise<unknown>[] = [];

    // ROAS change > 10%
    if (yesterdayROAS > 0) {
      const roasChange = ((todayROAS - yesterdayROAS) / yesterdayROAS) * 100;
      if (Math.abs(roasChange) > 10) {
        alerts.push(
          notifyPerformanceAlert({
            agencyId,
            clientId,
            clientName,
            metric: "ROAS",
            currentValue: todayROAS,
            previousValue: yesterdayROAS,
            changePercent: Math.round(roasChange * 10) / 10,
            period: "vs. gestern",
          })
        );
      }
    }

    // CTR change > 15%
    if (yesterdayCTR > 0) {
      const ctrChange = ((todayCTR - yesterdayCTR) / yesterdayCTR) * 100;
      if (Math.abs(ctrChange) > 15) {
        alerts.push(
          notifyPerformanceAlert({
            agencyId,
            clientId,
            clientName,
            metric: "CTR",
            currentValue: todayCTR,
            previousValue: yesterdayCTR,
            changePercent: Math.round(ctrChange * 10) / 10,
            period: "vs. gestern",
          })
        );
      }
    }

    // CPA change > 20%
    if (yesterdayCPA > 0 && todayCPA > 0) {
      const cpaChange = ((todayCPA - yesterdayCPA) / yesterdayCPA) * 100;
      if (Math.abs(cpaChange) > 20) {
        alerts.push(
          notifyPerformanceAlert({
            agencyId,
            clientId,
            clientName,
            metric: "CPA",
            currentValue: todayCPA,
            previousValue: yesterdayCPA,
            changePercent: Math.round(cpaChange * 10) / 10,
            period: "vs. gestern",
          })
        );
      }
    }

    // Spend change > 25%
    if (yesterday.spend > 0) {
      const spendChange = ((today.spend - yesterday.spend) / yesterday.spend) * 100;
      if (Math.abs(spendChange) > 25) {
        alerts.push(
          notifyPerformanceAlert({
            agencyId,
            clientId,
            clientName,
            metric: "Spend",
            currentValue: today.spend,
            previousValue: yesterday.spend,
            changePercent: Math.round(spendChange * 10) / 10,
            period: "vs. gestern",
          })
        );
      }
    }

    // --- Weekly comparison (if we have 7+ days) ---
    if (dates.length >= 7) {
      const thisWeekDates = dates.slice(0, 7);
      const lastWeekDates = dates.slice(7, 14);

      if (lastWeekDates.length >= 3) {
        // Only compare if we have enough data for last week
        const sumWeek = (datesToSum: string[]) => {
          const result = { spend: 0, impressions: 0, clicks: 0, conversions: 0, roas: 0, count: 0 };
          for (const d of datesToSum) {
            if (byDate[d]) {
              result.spend += byDate[d].spend;
              result.impressions += byDate[d].impressions;
              result.clicks += byDate[d].clicks;
              result.conversions += byDate[d].conversions;
              result.roas += byDate[d].roas;
              result.count += byDate[d].count;
            }
          }
          return result;
        };

        const thisWeek = sumWeek(thisWeekDates);
        const lastWeek = sumWeek(lastWeekDates);

        const weeklyROAS = thisWeek.count > 0 ? thisWeek.roas / thisWeek.count : 0;
        const lastWeekROAS = lastWeek.count > 0 ? lastWeek.roas / lastWeek.count : 0;

        if (lastWeekROAS > 0) {
          const roasChange = ((weeklyROAS - lastWeekROAS) / lastWeekROAS) * 100;
          if (Math.abs(roasChange) > 10) {
            alerts.push(
              notifyPerformanceAlert({
                agencyId,
                clientId,
                clientName,
                metric: "ROAS",
                currentValue: weeklyROAS,
                previousValue: lastWeekROAS,
                changePercent: Math.round(roasChange * 10) / 10,
                period: "vs. letzte Woche",
              })
            );
          }
        }

        if (lastWeek.spend > 0) {
          const spendChange = ((thisWeek.spend - lastWeek.spend) / lastWeek.spend) * 100;
          if (Math.abs(spendChange) > 25) {
            alerts.push(
              notifyPerformanceAlert({
                agencyId,
                clientId,
                clientName,
                metric: "Spend",
                currentValue: thisWeek.spend,
                previousValue: lastWeek.spend,
                changePercent: Math.round(spendChange * 10) / 10,
                period: "vs. letzte Woche",
              })
            );
          }
        }
      }
    }

    await Promise.all(alerts);
  } catch (error) {
    console.error(`[PerformanceAlerts] Failed for client ${clientName}:`, error);
  }
}
