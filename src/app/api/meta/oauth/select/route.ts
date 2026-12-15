/**
 * POST /api/meta/oauth/select — Save ad account selection after OAuth
 *
 * After OAuth callback, the user selects which ad account (and optionally page)
 * to connect. This route saves the selection and activates the MetaConnection.
 *
 * Body:
 *   - clientId: string
 *   - adAccountId: string (e.g. "act_123456789")
 *   - pageId?: string (optional Facebook Page ID)
 */

import { NextResponse, after } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { clearAccountCache, getCachedAccounts, fetchAdAccountPixels } from "@/lib/meta-oauth";
import { decryptToken } from "@/lib/token-encryption";
import { logMetaAction } from "@/lib/meta-audit-log";
import { logAgencyActivity } from "@/lib/agency-activity";
import { refreshMetaAccountInfo, runMetaImport } from "@/services/meta-import-service";

// Der erste Import-Lauf hängt per after() an dieser Antwort (bis 200 s), der Rest läuft über den Cron
export const maxDuration = 300;

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const user = session.user as unknown as { id: string; agencyId: string };

  let body: { clientId?: string; adAccountId?: string; pageId?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Ungültiger Request-Body" }, { status: 400 });
  }

  const { clientId, adAccountId, pageId } = body;

  if (!clientId || !adAccountId) {
    return NextResponse.json(
      { error: "clientId und adAccountId sind erforderlich" },
      { status: 400 }
    );
  }

  // Validate ad account ID format
  if (!adAccountId.startsWith("act_") || !/^act_\d+$/.test(adAccountId)) {
    return NextResponse.json(
      { error: "Ungültiges Ad Account ID Format" },
      { status: 400 }
    );
  }

  // Validate against cached accounts (prevent arbitrary account injection)
  const cached = await getCachedAccounts(clientId, user.id);
  if (cached) {
    const accountExists = cached.accounts.some(
      (a: { id: string }) => a.id === adAccountId
    );
    if (!accountExists) {
      return NextResponse.json(
        { error: "Ad Account nicht in der Liste der verfügbaren Accounts" },
        { status: 400 }
      );
    }
  }

  // Verify client belongs to agency
  const client = await prisma.client.findFirst({
    where: { id: clientId, agencyId: user.agencyId },
    select: { id: true },
  });

  if (!client) {
    return NextResponse.json(
      { error: "Kunde nicht gefunden oder kein Zugriff" },
      { status: 404 }
    );
  }

  // Verify MetaConnection exists and is in pending state
  const connection = await prisma.metaConnection.findUnique({
    where: { clientId },
  });

  if (!connection || !connection.accessToken) {
    return NextResponse.json(
      { error: "Keine aktive Meta-Verbindung. Bitte zuerst mit Meta verbinden." },
      { status: 400 }
    );
  }

  // Save selection and activate connection
  await prisma.metaConnection.update({
    where: { clientId },
    data: {
      adAccountId,
      pageId: pageId || null,
      status: "active",
    },
  });

  // ── Auto-detect Pixel for this Ad Account ──
  let detectedPixelId: string | null = null;
  let detectedPixelName: string | null = null;
  try {
    const decryptedToken = decryptToken(connection.accessToken);
    const pixels = await fetchAdAccountPixels(decryptedToken, adAccountId);
    if (pixels.length > 0) {
      // Use the first active pixel (most accounts have one)
      detectedPixelId = pixels[0].id;
      detectedPixelName = pixels[0].name;
      await prisma.metaConnection.update({
        where: { clientId },
        data: { pixelId: detectedPixelId },
      });
      console.log(`[MetaOAuth] Auto-detected pixel for ${clientId}: ${detectedPixelName} (${detectedPixelId})`);
    }
  } catch (err) {
    // Non-fatal — pixel detection is a bonus
    console.warn(`[MetaOAuth] Pixel auto-detection failed for ${clientId}:`, (err as Error).message);
  }

  // Clear the account cache — no longer needed
  await clearAccountCache(clientId, user.id);

  // ── E-Com-Motor: Kontodaten lesen, dann Erstimport im Hintergrund anstoßen ──
  const accountInfo = await refreshMetaAccountInfo(clientId);
  if (!accountInfo.ok) {
    console.warn(`[MetaOAuth] Account info not read for ${clientId}:`, accountInfo.error);
  }
  after(async () => {
    try {
      await runMetaImport(clientId, { scope: "initial", budgetMs: 200_000 });
    } catch (err) {
      console.error(`[MetaOAuth] Initial import failed for ${clientId}:`, (err as Error).message);
    }
  });

  // Audit log (no sensitive data)
  logMetaAction({
    action: "OAUTH_ACCOUNT_SELECTED",
    source: "USER_MANUAL",
    clientId,
    agencyId: user.agencyId,
    userId: user.id,
    details: {
      adAccountId,
      pageId: pageId || null,
      pixelId: detectedPixelId,
      pixelName: detectedPixelName,
    },
    success: true,
  });

  void logAgencyActivity({
    agencyId: user.agencyId,
    userId: user.id,
    clientId,
    type: "META_CONNECT",
    surface: "settings",
    metadata: { adAccountId, pageId: pageId || null, pixelId: detectedPixelId },
  });

  return NextResponse.json({
    success: true,
    adAccountId,
    pageId: pageId || null,
    pixelId: detectedPixelId,
    pixelName: detectedPixelName,
    status: "active",
  });
}
