import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/**
 * POST /api/performance/import
 * Manual import of ad performance data (e.g. from CSV export or manual entry).
 *
 * Body: { clientId, performances: [{ creativeId, metaAdId?, impressions, clicks, spend, ctr, cpc, cpm, roas, conversions, thumbStopRate?, dateRange }] }
 */
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;

  try {
    const body = await req.json();
    const { clientId, performances } = body;

    if (!clientId || !Array.isArray(performances) || performances.length === 0) {
      return NextResponse.json(
        { error: "clientId und performances[] sind erforderlich" },
        { status: 400 }
      );
    }

    // Verify the client belongs to this agency
    const client = await prisma.client.findFirst({
      where: { id: clientId, agencyId },
    });

    if (!client) {
      return NextResponse.json(
        { error: "Client nicht gefunden oder keine Berechtigung" },
        { status: 404 }
      );
    }

    // Validate and insert each performance record
    const results = [];
    const errors = [];

    for (const perf of performances) {
      if (!perf.creativeId || !perf.dateRange) {
        errors.push({
          creativeId: perf.creativeId,
          error: "creativeId und dateRange sind Pflichtfelder",
        });
        continue;
      }

      // Verify the creative exists and belongs to this client
      const creative = await prisma.generatedCreative.findFirst({
        where: {
          id: perf.creativeId,
          batch: { clientId },
        },
      });

      if (!creative) {
        errors.push({
          creativeId: perf.creativeId,
          error: "Creative nicht gefunden oder gehört nicht zu diesem Client",
        });
        continue;
      }

      const record = await prisma.adPerformance.create({
        data: {
          creativeId: perf.creativeId,
          clientId,
          metaAdId: perf.metaAdId || null,
          impressions: perf.impressions || 0,
          clicks: perf.clicks || 0,
          spend: perf.spend || 0,
          ctr: perf.ctr || 0,
          cpc: perf.cpc || 0,
          cpm: perf.cpm || 0,
          roas: perf.roas || 0,
          conversions: perf.conversions || 0,
          thumbStopRate: perf.thumbStopRate || 0,
          dateRange: perf.dateRange,
        },
      });

      results.push(record);
    }

    return NextResponse.json({
      imported: results.length,
      errors: errors.length > 0 ? errors : undefined,
    });
  } catch (error) {
    console.error("Performance import error:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json(
      { error: "Fehler beim Importieren der Performance-Daten" },
      { status: 500 }
    );
  }
}
