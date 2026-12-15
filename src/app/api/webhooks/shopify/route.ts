import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { tagBerlin, verifyWebhookHmac } from "@/lib/shopify-oauth";
import { logAgencyActivity } from "@/lib/agency-activity";
import { abgleichen } from "@/lib/shopify-abrechnung";

export const maxDuration = 30;

/**
 * POST /api/webhooks/shopify — alle Webhooks der Zovany-Shopify-App.
 *
 * Pflicht (Partner Dashboard → Compliance webhooks): customers/data_request, customers/redact, shop/redact.
 * Per API registriert: orders/create, orders/updated, refunds/create, app/uninstalled, app_subscriptions/update (Abo der
 * Shopify-Abrechnung bestätigt, gekündigt, abgelaufen: Plan und Credits der Agentur abgleichen).
 *
 * Jede Zustellung wird geprüft (HMAC mit dem App-Secret), einmal gespeichert (Webhook-Id) und schnell mit 200
 * beantwortet. Die Bestell-Ereignisse verarbeitet der Tagesreport-Cron: Tage mit neuen Ereignissen werden neu gebaut.
 */
export async function POST(req: Request) {
  const raw = await req.text();
  const hmac = req.headers.get("x-shopify-hmac-sha256");
  // Shops mit eigener App (SHOPIFY_CUSTOM_APPS) signieren mit deren Secret, der Shop-Header wählt es aus
  if (!verifyWebhookHmac(raw, hmac, req.headers.get("x-shopify-shop-domain"))) {
    return NextResponse.json({ error: "HMAC ungültig" }, { status: 401 });
  }
  const topic = (req.headers.get("x-shopify-topic") || "").toLowerCase();
  const shopDomain = (req.headers.get("x-shopify-shop-domain") || "").toLowerCase();
  const webhookId = req.headers.get("x-shopify-webhook-id") || null;

  let payload: Record<string, unknown> = {};
  try {
    payload = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
  } catch {
    payload = {};
  }

  const conn = shopDomain ? await prisma.shopifyConnection.findFirst({ where: { shopDomain }, select: { clientId: true, agencyId: true } }) : null;
  const orderName = typeof payload.name === "string" ? payload.name : typeof payload.order_id === "number" ? `order:${payload.order_id}` : null;
  const zeit = (payload.created_at as string | undefined) || (payload.processed_at as string | undefined) || null;
  const tag = tagBerlin(zeit) || tagBerlin(new Date().toISOString());

  // Datenschutz: Payload nicht dauerhaft speichern, nur das Ereignis
  const sensibel = topic.startsWith("customers/") || topic === "shop/redact";
  try {
    await prisma.shopifyWebhookEvent.create({
      data: {
        shopDomain,
        clientId: conn?.clientId ?? null,
        topic,
        webhookId,
        orderName: sensibel ? null : orderName,
        tag: topic.startsWith("orders/") || topic.startsWith("refunds/") ? tag : null,
        payload: sensibel ? { shop_domain: shopDomain } : ({ name: orderName, created_at: zeit, financial_status: payload.financial_status ?? null, cancelled_at: payload.cancelled_at ?? null } as object),
      },
    });
  } catch (err) {
    // Doppelte Zustellung (gleiche Webhook-Id): schon verarbeitet, 200 zurück
    if (!(err instanceof Error && err.message.includes("Unique"))) console.error("[Shopify Webhook] speichern fehlgeschlagen", topic, err);
    return NextResponse.json({ ok: true, duplicate: true });
  }

  if (topic === "app_subscriptions/update" && shopDomain) {
    const agenturen = await prisma.agency.findMany({ where: { OR: [{ shopifyAboShop: shopDomain }, ...(conn ? [{ id: conn.agencyId }] : [])] }, select: { id: true } });
    for (const a of agenturen) await abgleichen(a.id).catch((e) => console.error("[Shopify Webhook] Abo abgleichen", a.id, e instanceof Error ? e.message : e));
  }
  if (topic === "app/uninstalled" && shopDomain) {
    // Shopify beendet das Abo mit der Deinstallation: Agenturen, die über diesen Shop abrechnen, fallen auf Free
    await prisma.agency.updateMany({ where: { shopifyAboShop: shopDomain, shopifyAboStatus: "ACTIVE" }, data: { subscriptionPlan: "FREE", monthlyCredits: 0, shopifyAboStatus: "CANCELLED", shopifyNutzungId: null } }).catch(() => {});
    // Deinstallation: alle Tokens des Shops sofort ungültig machen, auch offene (nie zugeordnete) Installationen.
    await prisma.shopifyPendingInstall.deleteMany({ where: { shopDomain } }).catch(() => {});
    if (conn) {
      await prisma.shopifyConnection.update({
        where: { clientId: conn.clientId },
        data: {
          status: "disconnected", uninstalledAt: new Date(), accessToken: "", refreshToken: null,
          accessTokenExpiresAt: null, refreshTokenExpiresAt: null, lastError: "App im Shop deinstalliert",
        },
      }).catch(() => {});
    }
    if (conn) void logAgencyActivity({ agencyId: conn.agencyId, clientId: conn.clientId, type: "SHOPIFY_DISCONNECT", surface: "webhook", metadata: { shop: shopDomain, via: "app/uninstalled" } });
  }
  if (topic === "shop/redact" && shopDomain) {
    // Händler hat den Shop gelöscht: alles zu diesem Shop entfernen (48 Stunden nach Deinstallation),
    // auch die aus Shopify gebauten Tagesreports des zugeordneten Kunden.
    if (conn) await prisma.dailyReport.deleteMany({ where: { clientId: conn.clientId, reportType: "META_SHOPIFY" } }).catch(() => {});
    await prisma.shopifyPendingInstall.deleteMany({ where: { shopDomain } }).catch(() => {});
    await prisma.shopifyConnection.deleteMany({ where: { shopDomain } }).catch(() => {});
    await prisma.shopifyWebhookEvent.deleteMany({ where: { shopDomain, topic: { not: "shop/redact" } } }).catch(() => {});
  }
  // customers/data_request und customers/redact: Zovany speichert keine Kundendaten aus Shopify
  // (Reports tragen Bestellnummern und Beträge, keine Namen oder Adressen). Ereignis ist protokolliert.

  return NextResponse.json({ ok: true });
}
