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
    select: {
      id: true,
      metaAccessToken: true,
      metaAdAccountId: true,
      metaPageId: true,
      metaPixelId: true,
      metaTokenExpiresAt: true,
    },
  });

  if (!client) {
    return NextResponse.json(
      { error: "Client nicht gefunden" },
      { status: 404 }
    );
  }

  // --- Check MetaConnection (OAuth) first, fall back to legacy client fields ---
  const metaConnection = await prisma.metaConnection.findUnique({
    where: { clientId: id },
  });

  let connected = false;
  let source: "oauth" | "legacy" | null = null;
  let adAccountId: string | null = null;
  let pageId: string | null = null;
  let pixelId: string | null = null;
  let tokenExpiresAt: Date | null = null;
  let permissions: string[] = [];

  if (metaConnection && metaConnection.status !== "disconnected" && metaConnection.status !== "deauthorized") {
    connected = true;
    source = "oauth";
    adAccountId = metaConnection.adAccountId;
    pageId = metaConnection.pageId;
    pixelId = metaConnection.pixelId;
    tokenExpiresAt = metaConnection.tokenExpiresAt;

    // Parse permissions (comma-separated or JSON array)
    if (metaConnection.scopes) {
      try {
        const parsed = JSON.parse(metaConnection.scopes);
        permissions = Array.isArray(parsed) ? parsed : [];
      } catch {
        permissions = metaConnection.scopes
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
      }
    }
  } else if (client.metaAccessToken) {
    connected = true;
    source = "legacy";
    adAccountId = client.metaAdAccountId;
    pageId = client.metaPageId;
    pixelId = client.metaPixelId;
    tokenExpiresAt = client.metaTokenExpiresAt;
  }

  // --- Token status ---
  let tokenStatus: "valid" | "expiring_soon" | "expired" | "unknown" =
    "unknown";
  if (tokenExpiresAt) {
    const now = new Date();
    if (tokenExpiresAt < now) {
      tokenStatus = "expired";
    } else {
      const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
      tokenStatus =
        tokenExpiresAt.getTime() - now.getTime() < sevenDaysMs
          ? "expiring_soon"
          : "valid";
    }
  }

  // --- Audit log: last 30 entries ---
  const recentAuditLog = await prisma.metaAuditLog.findMany({
    where: { clientId: id },
    orderBy: { createdAt: "desc" },
    take: 30,
    select: {
      id: true,
      action: true,
      source: true,
      success: true,
      errorMessage: true,
      createdAt: true,
    },
  });

  // --- Last API call ---
  const lastApiCall =
    recentAuditLog.length > 0
      ? {
          action: recentAuditLog[0].action,
          success: recentAuditLog[0].success,
          timestamp: recentAuditLog[0].createdAt.toISOString(),
        }
      : null;

  // --- Today's API calls and errors ---
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);

  const todayLogs = await prisma.metaAuditLog.findMany({
    where: {
      clientId: id,
      createdAt: { gte: todayStart },
    },
    select: { success: true },
  });

  const apiCallsToday = todayLogs.length;
  const apiErrorsToday = todayLogs.filter((l) => !l.success).length;

  return NextResponse.json({
    connected,
    source,
    adAccountId,
    pageId,
    pixelId,
    tokenStatus,
    tokenExpiresAt: tokenExpiresAt?.toISOString() ?? null,
    permissions,
    lastApiCall,
    recentAuditLog: recentAuditLog.map((log) => ({
      id: log.id,
      action: log.action,
      source: log.source,
      success: log.success,
      errorMessage: log.errorMessage,
      createdAt: log.createdAt.toISOString(),
    })),
    apiCallsToday,
    apiErrorsToday,
  });
}
