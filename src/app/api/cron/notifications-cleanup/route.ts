import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const maxDuration = 60;

/**
 * Cron endpoint: Notifications auto-cleanup
 *
 * Deletes:
 * - Read notifications older than 30 days
 * - Unread notifications older than 90 days (safety net)
 *
 * Schedule: Daily 04:00 UTC (configured in vercel.json)
 */
export async function GET(req: Request) {
  const authHeader = req.headers.get("authorization");
  if (!process.env.CRON_SECRET || authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const now = Date.now();
  const thirtyDaysAgo = new Date(now - 30 * 24 * 60 * 60 * 1000);
  const ninetyDaysAgo = new Date(now - 90 * 24 * 60 * 60 * 1000);

  try {
    const deletedRead = await prisma.notification.deleteMany({
      where: {
        isRead: true,
        createdAt: { lt: thirtyDaysAgo },
      },
    });

    const deletedStale = await prisma.notification.deleteMany({
      where: {
        isRead: false,
        createdAt: { lt: ninetyDaysAgo },
      },
    });

    return NextResponse.json({
      success: true,
      deletedRead: deletedRead.count,
      deletedStale: deletedStale.count,
    });
  } catch (error) {
    console.error("[NotificationsCleanup] Fatal error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unknown" },
      { status: 500 }
    );
  }
}
