import Stripe from "stripe";
import { SubscriptionPlan } from "@prisma/client";
import { CLIENT_PORTAL_ENABLED } from "@/config/features";

// ── Stripe Server Client ──

let _stripe: Stripe | null = null;

export function getStripe(): Stripe {
  if (_stripe) return _stripe;
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("STRIPE_SECRET_KEY is not set");
  _stripe = new Stripe(key);
  return _stripe;
}

export function isStripeConfigured(): boolean {
  return !!process.env.STRIPE_SECRET_KEY;
}

// ── Plan Configuration ──

export interface PlanConfig {
  plan: SubscriptionPlan;
  name: string;
  credits: number; // Monthly credits (1 credit = 1 EUR cent of AI cost)
  priceEur: number; // Monthly price in EUR
  stripePriceId: string; // Stripe Price ID (env var)
  features: string[];
}

export interface PlanDescription {
  short: string;
}

export const PLAN_DESCRIPTIONS: Record<SubscriptionPlan, PlanDescription> = {
  FREE: { short: "Zum Ausprobieren" },
  DEMO: { short: "Test-Zugang mit eigenen API-Keys (BYOK)" },
  STARTER: { short: "Freelancer & Solo-Agenturen" },
  GROWTH: { short: "Agenturen mit 2-10 Mitarbeitern" },
  PROFESSIONAL: { short: "Wachsende Agenturen" },
  AGENCY: { short: "Große Agenturen & Networks" },
};

export const PLAN_CONFIGS: Record<SubscriptionPlan, PlanConfig> = {
  FREE: {
    plan: "FREE" as SubscriptionPlan,
    name: "Free",
    credits: 0,
    priceEur: 0,
    stripePriceId: "",
    features: [
      "Dashboard-Zugang",
      "1 Kunde",
      "Keine KI-Features",
    ],
  },
  DEMO: {
    plan: "DEMO" as SubscriptionPlan,
    name: "Demo (BYOK)",
    credits: 0,
    priceEur: 0,
    stripePriceId: "",
    features: [
      "Eigene API-Keys (Gemini / NanoBanana / Vertex / OpenAI)",
      "Phase 1 (Analyse / Strategie) gesperrt",
      "Manuelle Brand-Eingabe verfügbar",
      "Kein Plattform-Budget",
    ],
  },
  STARTER: {
    plan: "STARTER" as SubscriptionPlan,
    name: "zovany Starter",
    credits: 1000,
    priceEur: 12,
    get stripePriceId() { return process.env.STRIPE_PRICE_STARTER || ""; },
    features: [
      "1.000 KI-Credits / Monat",
      "Bis zu 3 Kunden",
      "Markenanalyse & Styleguide",
      "Strategieerstellung",
      "Creative-Generierung",
    ],
  },
  GROWTH: {
    plan: "GROWTH" as SubscriptionPlan,
    name: "zovany Growth",
    credits: 5000,
    priceEur: 54,
    get stripePriceId() { return process.env.STRIPE_PRICE_GROWTH || ""; },
    features: [
      "5.000 KI-Credits / Monat",
      "Bis zu 10 Kunden",
      "Alles aus Starter",
      "Brain-Automatisierung",
      "Wöchentliche Insights",
      ...(CLIENT_PORTAL_ENABLED ? ["Whitelabel-Portal"] : []),
    ],
  },
  PROFESSIONAL: {
    plan: "PROFESSIONAL" as SubscriptionPlan,
    name: "zovany Professional",
    credits: 15000,
    priceEur: 159,
    get stripePriceId() { return process.env.STRIPE_PRICE_PROFESSIONAL || ""; },
    features: [
      "15.000 KI-Credits / Monat",
      "Bis zu 25 Kunden",
      "Alles aus Growth",
      "A/B-Testing",
      "Erweiterte Auswertungen",
      "Prioritäts-Support",
    ],
  },
  AGENCY: {
    plan: "AGENCY" as SubscriptionPlan,
    name: "zovany Agency",
    credits: 50000,
    priceEur: 499,
    get stripePriceId() { return process.env.STRIPE_PRICE_AGENCY || ""; },
    features: [
      "50.000 KI-Credits / Monat",
      "Unbegrenzte Kunden",
      "Alles aus Professional",
      "Dedizierter Account Manager",
      "Custom Onboarding",
      "API-Zugang",
    ],
  },
};

/** Get plan config by plan enum */
export function getPlanConfig(plan: SubscriptionPlan): PlanConfig {
  return PLAN_CONFIGS[plan];
}

/** Get plan config by Stripe Price ID */
export function getPlanByPriceId(priceId: string): PlanConfig | undefined {
  return Object.values(PLAN_CONFIGS).find((p) => p.stripePriceId === priceId);
}

/** Get credits for a plan */
export function getPlanCredits(plan: SubscriptionPlan): number {
  return PLAN_CONFIGS[plan].credits;
}

// ── Top-Up Packages (one-time credit purchases) ──

export interface TopUpPackage {
  id: string;
  credits: number;
  priceEur: number;
  label: string;
  description: string;
  discount: number; // percentage discount
  bestValue: boolean;
}

export const TOPUP_PACKAGES: TopUpPackage[] = [
  { id: "small", credits: 500, priceEur: 7, label: "Small", description: "500 Credits", discount: 0, bestValue: false },
  { id: "medium", credits: 1000, priceEur: 14, label: "Medium", description: "1.000 Credits", discount: 0, bestValue: false },
  { id: "large", credits: 2500, priceEur: 32, label: "Large", description: "2.500 Credits", discount: 0, bestValue: true },
  { id: "xl", credits: 5000, priceEur: 59, label: "XL", description: "5.000 Credits", discount: 0, bestValue: false },
];

export function getTopUpPackage(packageId: string): TopUpPackage | undefined {
  return TOPUP_PACKAGES.find((p) => p.id === packageId);
}

// Legacy alias
export const CREDIT_PACKAGES = TOPUP_PACKAGES.map((p) => ({
  id: p.id,
  amountCents: p.credits,
  label: `€${p.priceEur}`,
  description: p.description,
}));

// ── Stripe Helpers ──

/** Create or retrieve a Stripe customer for an agency */
export async function getOrCreateStripeCustomer(
  agencyId: string,
  agencyName: string,
  email: string,
  existingCustomerId?: string | null,
): Promise<string> {
  const stripe = getStripe();

  if (existingCustomerId) {
    // Verify the customer still exists
    try {
      await stripe.customers.retrieve(existingCustomerId);
      return existingCustomerId;
    } catch {
      // Customer was deleted, create a new one
    }
  }

  const customer = await stripe.customers.create({
    name: agencyName,
    email,
    metadata: { agencyId },
  });

  return customer.id;
}

/** Create a Stripe Checkout Session for a subscription */
export async function createCheckoutSession(params: {
  customerId: string;
  priceId: string;
  agencyId: string;
  successUrl: string;
  cancelUrl: string;
}): Promise<string> {
  const stripe = getStripe();

  const session = await stripe.checkout.sessions.create({
    customer: params.customerId,
    mode: "subscription",
    line_items: [{ price: params.priceId, quantity: 1 }],
    success_url: params.successUrl,
    cancel_url: params.cancelUrl,
    metadata: { agencyId: params.agencyId },
    subscription_data: {
      metadata: { agencyId: params.agencyId },
    },
    consent_collection: {
      terms_of_service: "required",
    },
    custom_text: {
      terms_of_service_acceptance: {
        message:
          "Ich verlange ausdrücklich, dass die Dienstleistung sofort nach Kaufabschluss beginnt. Mir ist bekannt, dass mein Widerrufsrecht mit Beginn der Leistungserbringung erlischt. Ich akzeptiere die [AGB](http://127.0.0.1:3194/agb) und [Widerrufsbelehrung](http://127.0.0.1:3194/widerruf).",
      },
    },
  });

  if (!session.url) throw new Error("Failed to create checkout session");
  return session.url;
}

/** Create a Stripe Customer Portal session */
export async function createPortalSession(params: {
  customerId: string;
  returnUrl: string;
}): Promise<string> {
  const stripe = getStripe();

  const session = await stripe.billingPortal.sessions.create({
    customer: params.customerId,
    return_url: params.returnUrl,
  });

  return session.url;
}

/** Verify Stripe webhook signature */
export function constructWebhookEvent(
  body: string,
  signature: string,
): Stripe.Event {
  const stripe = getStripe();
  const secret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!secret) {
    throw new Error("STRIPE_WEBHOOK_SECRET is not set");
  }

  return stripe.webhooks.constructEvent(body, signature, secret);
}
