import { NextResponse } from "next/server";
import { requirePlatformAdmin } from "@/lib/admin-auth";
import {
  getCallSummary,
  getCallTimeseries,
  getBreakdownBySource,
  getBreakdownByEndpoint,
  getBreakdownByClient,
  getRecentLogs,
  getMetaReviewReadiness,
} from "@/services/meta-api-tracking-service";

export async function GET(req: Request) {
  const { error } = await requirePlatformAdmin();
  if (error) return error;

  const url = new URL(req.url);
  const tab = url.searchParams.get("tab") || "summary";

  // Parse date range (defaults to last 30 days)
  const now = new Date();
  const defaultFrom = new Date();
  defaultFrom.setDate(defaultFrom.getDate() - 30);
  const from = url.searchParams.get("from") ? new Date(url.searchParams.get("from")!) : defaultFrom;
  const to = url.searchParams.get("to") ? new Date(url.searchParams.get("to")!) : now;
  const dateRange = { from, to };

  // Parse filters
  const filters: Record<string, string | boolean | undefined> = {};
  const agencyId = url.searchParams.get("agencyId");
  const clientId = url.searchParams.get("clientId");
  const source = url.searchParams.get("source");
  const successParam = url.searchParams.get("success");
  const callType = url.searchParams.get("callType");

  if (agencyId) filters.agencyId = agencyId;
  if (clientId) filters.clientId = clientId;
  if (source) filters.source = source;
  if (successParam === "true") filters.success = true;
  if (successParam === "false") filters.success = false;
  if (callType) filters.callType = callType;

  try {
    switch (tab) {
      case "summary": {
        const [summary, review] = await Promise.all([
          getCallSummary(filters),
          getMetaReviewReadiness(),
        ]);
        return NextResponse.json({ summary, review });
      }

      case "timeseries": {
        const timeseries = await getCallTimeseries(dateRange, filters);
        return NextResponse.json({ timeseries });
      }

      case "breakdowns": {
        const [bySource, byEndpoint, byClient] = await Promise.all([
          getBreakdownBySource(dateRange, filters),
          getBreakdownByEndpoint(dateRange, filters),
          getBreakdownByClient(dateRange),
        ]);
        return NextResponse.json({ bySource, byEndpoint, byClient });
      }

      case "logs": {
        const limit = Math.min(parseInt(url.searchParams.get("limit") || "50"), 200);
        const offset = parseInt(url.searchParams.get("offset") || "0");
        const result = await getRecentLogs({ ...filters, limit, offset }, dateRange);
        return NextResponse.json(result);
      }

      default:
        return NextResponse.json({ error: "Unknown tab" }, { status: 400 });
    }
  } catch (err) {
    console.error("Meta API tracking error:", err);
    return NextResponse.json({ error: "Fehler beim Laden der Meta API Daten" }, { status: 500 });
  }
}
