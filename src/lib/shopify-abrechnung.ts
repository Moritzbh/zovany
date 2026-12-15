/**
 * SHOPIFY-ABRECHNUNG (App-Store-Regel 1.2.1): Wer Zovany über die Shopify-App nutzt, zahlt ausschließlich über Shopify.
 *
 * Wer über Shopify abrechnet: Agenturen mit `abrechnung = "shopify"`. Gesetzt wird das, wenn jemand eine Installation
 * aus dem App Store oder Shop-Admin zuordnet (Zuordnungsseite und claim) und die Agentur noch kein Paket hat (Free, kein
 * Stripe-Abo). Agenturen, die schon zahlen oder im Demo-Zugang sind und Kundenshops über die App anbinden, bleiben bei
 * Stripe: sie sind keine Händler aus dem App Store, sondern verbinden Shops ihrer Kunden.
 *
 * Abo: Shopify Billing API `appSubscriptionCreate` mit zwei Positionen, dem Monatspreis des Pakets (wiederkehrend, alle
 * 30 Tage) und einer Nutzungsposition für Guthaben (Obergrenze je Abrechnungszeitraum). Der Händler bestätigt im
 * Shopify-Admin, danach landet er auf /api/shopify/abrechnung/rueckkehr, dort und im Webhook app_subscriptions/update
 * gleicht `abgleichen` den Stand ab (Plan, Credits).
 * Guthaben aufladen: `appUsageRecordCreate` auf die Nutzungsposition, danach wird das Guthaben gutgeschrieben.
 * Preise in USD (Shopify rechnet Apps in USD ab), Beträge wie die Euro-Preise der Pakete.
 * Testabrechnung (`test: true`) auf Entwicklungs-Shops (Prüfer, Partner) oder mit SHOPIFY_BILLING_TEST=1.
 */

import { randomUUID } from "node:crypto";
import type { SubscriptionPlan } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getShopifyCredentials } from "@/lib/shopify-credentials";
import { appBaseUrl } from "@/lib/shopify-oauth";
import { PLAN_CONFIGS, getTopUpPackage } from "@/lib/stripe";

const API_VERSION = "2026-04";

/** Pakete, die über Shopify buchbar sind */
export const SHOPIFY_PLAENE = ["STARTER", "GROWTH", "PROFESSIONAL", "AGENCY"] as const satisfies readonly SubscriptionPlan[];
export type ShopifyPlan = (typeof SHOPIFY_PLAENE)[number];

/** Obergrenze für Guthaben-Käufe je 30 Tage (Nutzungsposition), in USD */
export const NUTZUNG_OBERGRENZE_USD = 1000;

/** Name des Abos bei Shopify; daraus wird beim Abgleich der Plan gelesen */
export const aboName = (plan: ShopifyPlan): string => PLAN_CONFIGS[plan].name.replace(/^zovany/i, "Zovany");

export class AbrechnungsFehler extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

// ─────────────── Wer zahlt wie ───────────────

export interface Abrechnung {
  art: "stripe" | "shopify";
  /** Shop, über den abgerechnet wird (nur bei shopify), null wenn noch keiner verbunden ist */
  shop: { clientId: string; shopDomain: string } | null;
}

export async function abrechnungFuer(agencyId: string): Promise<Abrechnung> {
  const a = await prisma.agency.findUnique({ where: { id: agencyId }, select: { abrechnung: true, stripeSubscriptionId: true, shopifyAboShop: true } });
  if (!a || a.abrechnung !== "shopify" || a.stripeSubscriptionId) return { art: "stripe", shop: null };
  const verbindungen = await prisma.shopifyConnection.findMany({
    where: { agencyId, installVia: "oauth", status: "active" },
    select: { clientId: true, shopDomain: true },
    orderBy: { createdAt: "asc" },
  });
  const shop = verbindungen.find((v) => v.shopDomain === a.shopifyAboShop) ?? verbindungen[0] ?? null;
  return { art: "shopify", shop };
}

/** Agentur kommt über die Shopify-App: ab jetzt Abrechnung über Shopify, solange sie noch kein Paket hat (Free, kein Stripe-Abo) */
export async function alsShopifyMarkieren(agencyId: string): Promise<void> {
  await prisma.agency.updateMany({ where: { id: agencyId, stripeSubscriptionId: null, subscriptionPlan: "FREE" }, data: { abrechnung: "shopify" } });
}

// ─────────────── Shopify Admin API ───────────────

async function gql<T>(shopDomain: string, accessToken: string, query: string, variables: Record<string, unknown> = {}): Promise<T> {
  const res = await fetch(`https://${shopDomain}/admin/api/${API_VERSION}/graphql.json`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": accessToken },
    body: JSON.stringify({ query, variables }),
    cache: "no-store",
  });
  const text = await res.text();
  let body: { data?: T; errors?: Array<{ message: string }> | string } = {};
  try {
    body = JSON.parse(text);
  } catch {
    throw new AbrechnungsFehler(`Shopify antwortet nicht (${res.status}).`, 502);
  }
  const fehler = Array.isArray(body.errors) ? body.errors.map((e) => e.message).join("; ") : typeof body.errors === "string" ? body.errors : "";
  if (!res.ok || fehler || !body.data) throw new AbrechnungsFehler(`Shopify: ${fehler || res.status}`, 502);
  return body.data;
}

async function zugang(agencyId: string): Promise<{ shopDomain: string; accessToken: string; clientId: string }> {
  const ab = await abrechnungFuer(agencyId);
  if (ab.art !== "shopify") throw new AbrechnungsFehler("Diese Agentur rechnet nicht über Shopify ab.", 409);
  if (!ab.shop) throw new AbrechnungsFehler("Erst einen Shop über die Zovany-App verbinden, dann lässt sich ein Paket über Shopify buchen.", 409);
  const cred = await getShopifyCredentials(ab.shop.clientId);
  if (!cred) throw new AbrechnungsFehler("Die Shop-Verbindung ist nicht aktiv. Bitte die App im Shopify-Admin erneut öffnen.", 409);
  return { shopDomain: cred.shopDomain, accessToken: cred.accessToken, clientId: ab.shop.clientId };
}

async function istTest(shopDomain: string, accessToken: string): Promise<boolean> {
  if (process.env.SHOPIFY_BILLING_TEST === "1") return true;
  try {
    const d = await gql<{ shop: { plan: { partnerDevelopment: boolean } } }>(shopDomain, accessToken, `{ shop { plan { partnerDevelopment } } }`);
    return !!d.shop.plan.partnerDevelopment;
  } catch {
    return false;
  }
}

// ─────────────── Abo ───────────────

/** Abo bei Shopify anlegen; Antwort ist die Seite, auf der der Händler im Shopify-Admin bestätigt */
export async function aboStarten(agencyId: string, plan: ShopifyPlan): Promise<{ bestaetigenUrl: string }> {
  const z = await zugang(agencyId);
  const preis = PLAN_CONFIGS[plan].priceEur;
  const test = await istTest(z.shopDomain, z.accessToken);
  const d = await gql<{
    appSubscriptionCreate: { confirmationUrl: string | null; appSubscription: { id: string } | null; userErrors: Array<{ message: string }> };
  }>(
    z.shopDomain,
    z.accessToken,
    `mutation Abo($name: String!, $returnUrl: URL!, $test: Boolean, $lineItems: [AppSubscriptionLineItemInput!]!) {
      appSubscriptionCreate(name: $name, returnUrl: $returnUrl, test: $test, lineItems: $lineItems) {
        confirmationUrl
        appSubscription { id }
        userErrors { message }
      }
    }`,
    {
      name: aboName(plan),
      returnUrl: `${appBaseUrl()}/api/shopify/abrechnung/rueckkehr`,
      test,
      lineItems: [
        { plan: { appRecurringPricingDetails: { price: { amount: preis, currencyCode: "USD" }, interval: "EVERY_30_DAYS" } } },
        {
          plan: {
            appUsagePricingDetails: {
              cappedAmount: { amount: NUTZUNG_OBERGRENZE_USD, currencyCode: "USD" },
              terms: "Zusätzliches KI-Guthaben, nur wenn du es in Zovany selbst aufstockst (Pakete ab 7 USD).",
            },
          },
        },
      ],
    },
  );
  const r = d.appSubscriptionCreate;
  if (r.userErrors.length || !r.confirmationUrl || !r.appSubscription) throw new AbrechnungsFehler(`Shopify: ${r.userErrors.map((e) => e.message).join("; ") || "kein Bestätigungslink"}`, 502);
  await prisma.agency.update({ where: { id: agencyId }, data: { shopifyAboShop: z.shopDomain } });
  return { bestaetigenUrl: r.confirmationUrl };
}

interface AktivesAbo {
  id: string;
  name: string;
  status: string;
  lineItems: Array<{ id: string; plan: { pricingDetails: { __typename: string } } }>;
}

/**
 * Stand bei Shopify abgleichen: aktives Abo → Plan und Credits (bei neuem Abo Credits neu, wie bei Stripe), kein aktives
 * Abo mehr → Free. Idempotent, läuft nach der Bestätigung, im Webhook und täglich im Cron.
 */
export async function abgleichen(agencyId: string): Promise<{ plan: SubscriptionPlan; status: string | null }> {
  const z = await zugang(agencyId);
  const d = await gql<{ currentAppInstallation: { activeSubscriptions: AktivesAbo[] } }>(
    z.shopDomain,
    z.accessToken,
    `{ currentAppInstallation { activeSubscriptions { id name status lineItems { id plan { pricingDetails { __typename } } } } } }`,
  );
  const abo = d.currentAppInstallation.activeSubscriptions.find((s) => s.status === "ACTIVE") ?? null;
  const agentur = await prisma.agency.findUnique({ where: { id: agencyId }, select: { shopifyAboId: true, subscriptionPlan: true, balanceCents: true } });
  if (!agentur) throw new AbrechnungsFehler("Agentur nicht gefunden.", 404);

  if (!abo) {
    if (agentur.shopifyAboId) {
      await prisma.agency.update({ where: { id: agencyId }, data: { subscriptionPlan: "FREE", monthlyCredits: 0, shopifyAboStatus: "CANCELLED", shopifyNutzungId: null } });
    }
    return { plan: agentur.shopifyAboId ? "FREE" : agentur.subscriptionPlan, status: agentur.shopifyAboId ? "CANCELLED" : null };
  }

  const plan = SHOPIFY_PLAENE.find((p) => aboName(p) === abo.name) ?? null;
  if (!plan) throw new AbrechnungsFehler(`Unbekanntes Shopify-Abo „${abo.name}“.`, 500);
  const nutzung = abo.lineItems.find((l) => l.plan.pricingDetails.__typename === "AppUsagePricing")?.id ?? null;
  const cfg = PLAN_CONFIGS[plan];
  if (agentur.shopifyAboId !== abo.id) {
    // Neues oder gewechseltes Abo: Credits des Pakets wie bei Stripe neu setzen
    await prisma.$transaction([
      prisma.agency.update({
        where: { id: agencyId },
        data: { subscriptionPlan: plan, monthlyCredits: cfg.credits, balanceCents: cfg.credits, creditsResetAt: new Date(), shopifyAboId: abo.id, shopifyAboStatus: abo.status, shopifyNutzungId: nutzung, shopifyAboShop: z.shopDomain, abrechnung: "shopify" },
      }),
      prisma.balanceTransaction.create({
        data: { agencyId, type: "TOPUP", amountCents: cfg.credits, balanceAfter: cfg.credits, description: `Shopify-Abo aktiviert: ${cfg.name}, ${cfg.credits.toLocaleString("de-DE")} Credits` },
      }),
    ]);
  } else {
    await prisma.agency.update({ where: { id: agencyId }, data: { subscriptionPlan: plan, monthlyCredits: cfg.credits, shopifyAboStatus: abo.status, shopifyNutzungId: nutzung } });
  }
  return { plan, status: abo.status };
}

// ─────────────── Guthaben ───────────────

/** Guthaben über die Nutzungsposition des Shopify-Abos kaufen und gutschreiben */
export async function guthabenKaufen(agencyId: string, eingabe: { packageId?: string; customAmount?: number }): Promise<{ credits: number; balanceCents: number }> {
  let credits: number;
  let usd: number;
  let text: string;
  if (eingabe.customAmount !== undefined) {
    const betrag = Math.floor(Number(eingabe.customAmount));
    if (!Number.isFinite(betrag) || betrag < 5 || betrag > 1000) throw new AbrechnungsFehler("Betrag muss zwischen 5 und 1.000 USD liegen.");
    credits = Math.floor(betrag * 71.4);
    usd = betrag;
    text = `Zovany Credits, ${betrag} USD individuell`;
  } else {
    const p = getTopUpPackage(eingabe.packageId ?? "");
    if (!p) throw new AbrechnungsFehler("Ungültiges Paket.");
    credits = p.credits;
    usd = p.priceEur;
    text = `Zovany Credits, ${p.label} (${p.description})`;
  }
  const agentur = await prisma.agency.findUnique({ where: { id: agencyId }, select: { shopifyNutzungId: true, shopifyAboStatus: true } });
  if (!agentur?.shopifyNutzungId || agentur.shopifyAboStatus !== "ACTIVE") throw new AbrechnungsFehler("Für zusätzliches Guthaben braucht es ein aktives Paket über Shopify. Wähle zuerst einen Plan.", 409);
  const z = await zugang(agencyId);
  const d = await gql<{ appUsageRecordCreate: { appUsageRecord: { id: string } | null; userErrors: Array<{ message: string }> } }>(
    z.shopDomain,
    z.accessToken,
    `mutation Nutzung($id: ID!, $preis: MoneyInput!, $text: String!, $schluessel: String) {
      appUsageRecordCreate(subscriptionLineItemId: $id, price: $preis, description: $text, idempotencyKey: $schluessel) {
        appUsageRecord { id }
        userErrors { message }
      }
    }`,
    { id: agentur.shopifyNutzungId, preis: { amount: usd, currencyCode: "USD" }, text, schluessel: randomUUID() },
  );
  const r = d.appUsageRecordCreate;
  if (r.userErrors.length || !r.appUsageRecord) throw new AbrechnungsFehler(`Shopify: ${r.userErrors.map((e) => e.message).join("; ") || "nicht gebucht"}`, 502);
  const neu = await prisma.agency.update({ where: { id: agencyId }, data: { balanceCents: { increment: credits } }, select: { balanceCents: true } });
  await prisma.balanceTransaction.create({ data: { agencyId, type: "TOPUP", amountCents: credits, balanceAfter: neu.balanceCents, description: `Credits aufgestockt über Shopify: ${credits.toLocaleString("de-DE")} Credits (${usd} USD)` } });
  return { credits, balanceCents: neu.balanceCents };
}
