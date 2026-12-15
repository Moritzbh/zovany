/**
 * META API CALL TRACKING — HTTP-level tracking for every Meta API request
 *
 * Tracks every real HTTP request to the Meta Marketing API.
 * Fire-and-forget: never blocks or breaks the main request flow.
 *
 * NOT tracked:
 * - Mock mode requests (never hit Meta)
 * - Planned campaign saves (local only, no Meta call)
 *
 * Used by: metaFetchWithRetry() in meta-api.ts (central instrumentation point)
 */

import { prisma } from "@/lib/prisma";

export interface MetaApiCallEntry {
  adAccountId?: string;
  endpoint: string;
  method: string;
  callType: "read" | "write";
  source: string;
  clientId?: string;
  agencyId?: string;
  permissionState?: string;
  success: boolean;
  httpStatus?: number;
  errorCode?: string;
  errorMessage?: string;
  durationMs?: number;
  requestId?: string;
  environment?: string;
}

/**
 * Log a Meta API HTTP call. Fire-and-forget — errors are silently caught.
 */
export async function logMetaApiCall(entry: MetaApiCallEntry): Promise<void> {
  try {
    await prisma.metaApiCall.create({
      data: {
        adAccountId: entry.adAccountId || null,
        endpoint: entry.endpoint,
        method: entry.method,
        callType: entry.callType,
        source: entry.source,
        clientId: entry.clientId || null,
        agencyId: entry.agencyId || null,
        permissionState: entry.permissionState || null,
        success: entry.success,
        httpStatus: entry.httpStatus || null,
        errorCode: entry.errorCode || null,
        errorMessage: entry.errorMessage?.slice(0, 500) || null,
        durationMs: entry.durationMs || null,
        requestId: entry.requestId || null,
        environment: entry.environment || (process.env.NODE_ENV === "development" ? "development" : "production"),
      },
    });
  } catch {
    // Never break the main request flow
    if (process.env.NODE_ENV === "development") {
      console.error("[MetaApiTracking] Failed to log call");
    }
  }
}
