/**
 * GET /api/meta/read — Read-only Meta Marketing API data
 *
 * Fetches campaigns, ad sets, and ads. Requires ads_read scope.
 *
 * Uses requireMetaCredentials() — blocks requests with invalid/expired tokens
 * and returns actionable error messages.
 *
 * Query params:
 *   - clientId: string (required)
 *   - type: "campaigns" | "adsets" | "ads" (required)
 *   - campaignId?: string (filter ad sets)
 *   - adSetId?: string (filter ads)
 *   - status?: string (e.g. "ACTIVE")
 *   - limit?: number (default 50, max 100)
 *   - after?: string (cursor for pagination)
 */

import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  requireMetaCredentials,
  MetaCredentialError,
  META_ERROR_MESSAGES,
} from "@/lib/meta-credentials";
import { createMetaClient } from "@/lib/meta-api";
import { logMetaAction } from "@/lib/meta-audit-log";

const VALID_TYPES = ["campaigns", "adsets", "ads"] as const;
type ReadType = (typeof VALID_TYPES)[number];

export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const user = session.user as unknown as { id: string; agencyId: string };
  const { searchParams } = new URL(req.url);
  const clientId = searchParams.get("clientId");
  const type = searchParams.get("type") as ReadType | null;
  const campaignId = searchParams.get("campaignId");
  const adSetId = searchParams.get("adSetId");
  const status = searchParams.get("status");
  const limit = Math.min(Number(searchParams.get("limit")) || 50, 100);
  const after = searchParams.get("after");

  if (!clientId) {
    return NextResponse.json({ error: "clientId ist erforderlich" }, { status: 400 });
  }

  if (!type || !VALID_TYPES.includes(type)) {
    return NextResponse.json(
      { error: `type muss einer von ${VALID_TYPES.join(", ")} sein` },
      { status: 400 }
    );
  }

  // Verify client belongs to agency
  const client = await prisma.client.findFirst({
    where: { id: clientId, agencyId: user.agencyId },
    select: { id: true },
  });

  if (!client) {
    return NextResponse.json({ error: "Kunde nicht gefunden" }, { status: 404 });
  }

  // Token-Guard: validates expiry, auto-updates status on failure
  let credentials;
  try {
    credentials = await requireMetaCredentials(clientId);
  } catch (err) {
    if (err instanceof MetaCredentialError) {
      const statusCode =
        err.code === "TOKEN_EXPIRED" || err.code === "DEAUTHORIZED" ? 401
        : err.code === "NO_CONNECTION" || err.code === "DISCONNECTED" ? 400
        : err.code === "PENDING_ACCOUNT" ? 400
        : 500;

      return NextResponse.json(
        {
          error: err.message,
          code: err.code,
          recovery: err.recoveryAction,
        },
        { status: statusCode }
      );
    }
    return NextResponse.json({ error: META_ERROR_MESSAGES.META_API_ERROR }, { status: 500 });
  }

  const metaApi = createMetaClient(credentials.accessToken, {
    source: "dashboard",
    clientId: clientId || undefined,
  });

  try {
    let result: { data: unknown[]; paging?: { after?: string; before?: string; hasNext: boolean } };

    switch (type) {
      case "campaigns":
        result = await metaApi.listCampaigns(credentials.adAccountId, {
          status: status || undefined,
          limit,
          after: after || undefined,
        });
        break;
      case "adsets":
        result = await metaApi.listAdSets(credentials.adAccountId, {
          campaignId: campaignId || undefined,
          limit,
          after: after || undefined,
        });
        break;
      case "ads":
        result = await metaApi.listAds(credentials.adAccountId, {
          adSetId: adSetId || undefined,
          limit,
          after: after || undefined,
        });
        break;
    }

    // Audit log (no sensitive data)
    logMetaAction({
      action: `READ_${type.toUpperCase()}`,
      source: "USER_MANUAL",
      clientId,
      agencyId: user.agencyId,
      userId: user.id,
      details: { type, count: result.data.length, adAccountId: credentials.adAccountId },
      success: true,
    });

    return NextResponse.json({
      data: result.data,
      count: result.data.length,
      paging: result.paging || null,
    });
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : "Unbekannter Fehler";

    logMetaAction({
      action: `READ_${type.toUpperCase()}`,
      source: "USER_MANUAL",
      clientId,
      agencyId: user.agencyId,
      userId: user.id,
      success: false,
      errorMessage,
    });

    // Map Meta API errors to user-friendly responses
    if (errorMessage.includes("Code: 190") || errorMessage.includes("OAuthException")) {
      // Token invalid — auto-mark as expired
      await prisma.metaConnection.update({
        where: { clientId },
        data: { status: "expired" },
      }).catch(() => {});

      return NextResponse.json(
        { error: META_ERROR_MESSAGES.TOKEN_EXPIRED, code: "TOKEN_EXPIRED", recovery: "reconnect" },
        { status: 401 }
      );
    }

    if (errorMessage.includes("Code: 4") || errorMessage.includes("Code: 17") || errorMessage.includes("RateLimit")) {
      return NextResponse.json(
        { error: META_ERROR_MESSAGES.RATE_LIMITED, code: "RATE_LIMITED", recovery: "wait" },
        { status: 429 }
      );
    }

    if (errorMessage.includes("Code: 10") || errorMessage.includes("permission")) {
      return NextResponse.json(
        { error: META_ERROR_MESSAGES.PERMISSION_DENIED, code: "PERMISSION_DENIED", recovery: "reconnect" },
        { status: 403 }
      );
    }

    return NextResponse.json(
      { error: `Fehler beim Laden: ${errorMessage}`, code: "META_API_ERROR", recovery: "retry" },
      { status: 500 }
    );
  }
}
