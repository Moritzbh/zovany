import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkTokenHealth } from "@/lib/meta-token-lifecycle";
import { createNotification } from "@/services/notification-service";
import { brandLink } from "@/lib/brand-link";

export const maxDuration = 60;

/**
 * Cron endpoint: Meta Token Health Check
 *
 * Walks all clients and fires notifications when a Meta token is
 * expiring soon (≤7 days), has expired, or the connection was
 * deauthorized without the user knowing.
 *
 * De-dupes per client per day using a metadata.dateKey check.
 *
 * Schedule: Daily 08:00 UTC (configured in vercel.json)
 */
export async function GET(req: Request) {
  const authHeader = req.headers.get("authorization");
  if (!process.env.CRON_SECRET || authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const todayKey = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
  let warnings = 0;
  let errors = 0;
  let skipped = 0;

  try {
    const clients = await prisma.client.findMany({
      select: { id: true, name: true, agencyId: true },
    });

    for (const client of clients) {
      try {
        const health = await checkTokenHealth(client.id);

        if (health.status === "healthy" || health.status === "missing") {
          skipped++;
          continue;
        }

        // De-dupe: skip if we already sent this status today for this client
        const existing = await prisma.notification.findFirst({
          where: {
            clientId: client.id,
            type: "TOKEN_HEALTH",
            createdAt: { gte: new Date(`${todayKey}T00:00:00.000Z`) },
          },
          select: { id: true },
        });
        if (existing) {
          skipped++;
          continue;
        }

        const categoryMap: Record<string, "warning" | "error" | "info"> = {
          expiring_soon: "warning",
          expired: "error",
          deauthorized: "error",
        };
        const titleMap: Record<string, string> = {
          expiring_soon: "Meta-Token läuft bald ab",
          expired: "Meta-Token abgelaufen",
          deauthorized: "Meta-Zugang widerrufen",
        };

        await createNotification({
          agencyId: client.agencyId,
          clientId: client.id,
          type: "TOKEN_HEALTH",
          category: categoryMap[health.status] ?? "warning",
          title: titleMap[health.status] ?? "Meta-Token Warnung",
          message: `${client.name}: ${health.message}`,
          metadata: {
            clientName: client.name,
            status: health.status,
            expiresAt: health.expiresAt?.toISOString() || null,
            dateKey: todayKey,
          },
          link: brandLink(client.id, "/brand"),
        });

        if (health.status === "expiring_soon") warnings++;
        else errors++;
      } catch (err) {
        console.error(`[TokenHealth] Failed for client ${client.id}:`, err);
        skipped++;
      }
    }

    return NextResponse.json({
      success: true,
      warnings,
      errors,
      skipped,
      clientsTotal: clients.length,
    });
  } catch (error) {
    console.error("[TokenHealth] Fatal error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unknown" },
      { status: 500 }
    );
  }
}
