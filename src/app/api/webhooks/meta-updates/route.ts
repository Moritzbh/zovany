/**
 * META REAL-TIME WEBHOOKS — Performance & status updates
 *
 * Receives real-time updates from Meta for:
 * - Ad account spend alerts and budget warnings
 * - Ad status changes (approved, rejected, paused by Meta)
 * - Campaign delivery status changes
 *
 * Webhook verification uses Hub Challenge.
 */

import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logMetaAction } from "@/lib/meta-audit-log";

// Webhook verification (Meta sends GET for setup)
export async function GET(req: Request) {
  const url = new URL(req.url);
  const mode = url.searchParams.get("hub.mode");
  const challenge = url.searchParams.get("hub.challenge");
  const verifyToken = url.searchParams.get("hub.verify_token");

  if (
    mode === "subscribe" &&
    verifyToken === process.env.META_WEBHOOK_VERIFY_TOKEN
  ) {
    return new Response(challenge, { status: 200 });
  }

  return NextResponse.json({ error: "Verification failed" }, { status: 403 });
}

// Webhook payload handler — verify X-Hub-Signature-256
export async function POST(req: Request) {
  try {
    const rawBody = await req.text();

    // Verify Meta webhook signature
    const signature = req.headers.get("x-hub-signature-256");
    const appSecret = process.env.META_APP_SECRET;
    if (!appSecret) {
      console.error("Meta Webhook: META_APP_SECRET nicht konfiguriert — Webhook-Verifizierung nicht möglich");
      return NextResponse.json({ error: "Server misconfigured" }, { status: 500 });
    }
    if (!signature) {
      console.error("Meta Webhook: Signatur-Header fehlt");
      return NextResponse.json({ error: "Missing signature" }, { status: 403 });
    }
    const crypto = await import("crypto");
    const expectedSig = "sha256=" + crypto.createHmac("sha256", appSecret).update(rawBody).digest("hex");
    const sigBuffer = Buffer.from(signature);
    const expectedBuffer = Buffer.from(expectedSig);
    if (sigBuffer.length !== expectedBuffer.length || !crypto.timingSafeEqual(sigBuffer, expectedBuffer)) {
      console.error("Meta Webhook: Ungültige Signatur");
      return NextResponse.json({ error: "Invalid signature" }, { status: 403 });
    }

    const body = JSON.parse(rawBody);

    // Meta sends an array of entry objects
    const entries = body.entry || [];

    for (const entry of entries) {
      const changes = entry.changes || [];

      for (const change of changes) {
        await handleWebhookChange(entry.id, change);
      }
    }

    // Always respond 200 to Meta (even if processing fails)
    return NextResponse.json({ received: true });
  } catch (error) {
    console.error("Meta Webhook Fehler:", error);
    return NextResponse.json({ received: true });
  }
}

async function handleWebhookChange(
  adAccountId: string,
  change: { field: string; value: Record<string, unknown> }
) {
  switch (change.field) {
    case "ads": {
      await handleAdStatusChange(adAccountId, change.value);
      break;
    }
    case "campaigns": {
      await handleCampaignStatusChange(adAccountId, change.value);
      break;
    }
    case "ad_account": {
      await handleAdAccountUpdate(adAccountId, change.value);
      break;
    }
    default:
      console.log(`Unbekannter Webhook-Typ: ${change.field}`);
  }
}

/**
 * Handle ad status changes (approved, rejected, paused by Meta).
 */
async function handleAdStatusChange(
  adAccountId: string,
  value: Record<string, unknown>
) {
  const adId = value.id as string;
  const effectiveStatus = value.effective_status as string;

  // Find the client by ad account
  const client = await prisma.client.findFirst({
    where: { metaAdAccountId: adAccountId },
    select: { id: true },
  });

  if (!client) return;

  // Handle Meta rejections
  if (effectiveStatus === "DISAPPROVED") {
    // Find and update the creative
    const creative = await prisma.creative.findFirst({
      where: { metaAdId: adId },
    });

    if (creative) {
      await prisma.creative.update({
        where: { id: creative.id },
        data: { status: "REJECTED" },
      });
    }

    await logMetaAction({
      action: "AD_REJECTED_BY_META",
      source: "SYSTEM",
      clientId: client.id,
      targetId: adId,
      success: true,
      details: {
        effectiveStatus,
        reason: value.review_feedback as string,
      },
    });
  }

  // Handle Meta-initiated pauses
  if (
    effectiveStatus === "CAMPAIGN_PAUSED" ||
    effectiveStatus === "ADSET_PAUSED"
  ) {
    await logMetaAction({
      action: "AD_PAUSED_BY_META",
      source: "SYSTEM",
      clientId: client.id,
      targetId: adId,
      success: true,
      details: { effectiveStatus },
    });
  }
}

/**
 * Handle campaign delivery status changes.
 */
async function handleCampaignStatusChange(
  adAccountId: string,
  value: Record<string, unknown>
) {
  const campaignId = value.id as string;
  const effectiveStatus = value.effective_status as string;

  const client = await prisma.client.findFirst({
    where: { metaAdAccountId: adAccountId },
    select: { id: true },
  });

  if (!client) return;

  // Update campaign status in our DB
  const campaign = await prisma.campaign.findFirst({
    where: { metaCampaignId: campaignId, clientId: client.id },
  });

  if (campaign) {
    const statusMap: Record<string, string> = {
      ACTIVE: "PUBLISHED",
      PAUSED: "PAUSED",
      DELETED: "DRAFT",
    };

    const newStatus = statusMap[effectiveStatus];
    if (newStatus) {
      await prisma.campaign.update({
        where: { id: campaign.id },
        data: { status: newStatus },
      });
    }
  }

  await logMetaAction({
    action: "CAMPAIGN_STATUS_CHANGE",
    source: "SYSTEM",
    clientId: client.id,
    targetId: campaignId,
    success: true,
    details: { effectiveStatus },
  });
}

/**
 * Handle ad account updates (spend alerts, budget warnings).
 */
async function handleAdAccountUpdate(
  adAccountId: string,
  value: Record<string, unknown>
) {
  const client = await prisma.client.findFirst({
    where: { metaAdAccountId: adAccountId },
    select: { id: true },
  });

  if (!client) return;

  await logMetaAction({
    action: "AD_ACCOUNT_UPDATE",
    source: "SYSTEM",
    clientId: client.id,
    targetId: adAccountId,
    success: true,
    details: value,
  });
}
