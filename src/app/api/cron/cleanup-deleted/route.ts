import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { cleanupExpiredStates, cleanupExpiredCaches } from "@/lib/meta-oauth";

/**
 * Vercel Cron job: runs daily.
 * - Permanently deletes soft-deleted users and agencies after 30 days (DSGVO Art. 17)
 * - Cleans up expired Meta OAuth states and account caches
 */
export async function GET(req: Request) {
  // Verify cron secret
  const authHeader = req.headers.get("authorization");
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    // 1. Find agencies marked for deletion > 30 days ago
    const expiredAgencies = await prisma.agency.findMany({
      where: {
        deletedAt: { not: null, lte: thirtyDaysAgo },
      },
      select: { id: true, name: true },
    });

    let agenciesDeleted = 0;
    for (const agency of expiredAgencies) {
      // Cascade delete handles all related records (users, clients, etc.)
      await prisma.agency.delete({ where: { id: agency.id } });
      agenciesDeleted++;
    }

    // 2. Find orphaned users (soft-deleted, agency still active) > 30 days
    const expiredUsers = await prisma.user.findMany({
      where: {
        deletedAt: { not: null, lte: thirtyDaysAgo },
        agency: { deletedAt: null }, // Agency not deleted — only remove the user
      },
      select: { id: true, email: true },
    });

    let usersDeleted = 0;
    for (const user of expiredUsers) {
      await prisma.user.delete({ where: { id: user.id } });
      usersDeleted++;
    }

    // 3. Clean up expired Meta OAuth states and account caches
    await cleanupExpiredStates();
    await cleanupExpiredCaches();

    // 4. Update expired MetaConnection statuses
    const expiredConnections = await prisma.metaConnection.updateMany({
      where: {
        status: "active",
        tokenExpiresAt: { not: null, lte: new Date() },
      },
      data: { status: "expired" },
    });

    // 5. Purge old AdPerformance records (> 90 days) — META-DATA-003 TTL compliance
    const ninetyDaysAgo = new Date();
    ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90);
    const purgedPerformance = await prisma.adPerformance.deleteMany({
      where: {
        importedAt: { lte: ninetyDaysAgo },
      },
    });

    return NextResponse.json({
      success: true,
      agenciesDeleted,
      usersDeleted,
      metaConnectionsExpired: expiredConnections.count,
      adPerformancePurged: purgedPerformance.count,
      checkedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error(
      "Cleanup cron error:",
      error instanceof Error ? error.message : "Unknown error"
    );
    return NextResponse.json(
      { error: "Cleanup failed" },
      { status: 500 }
    );
  }
}
