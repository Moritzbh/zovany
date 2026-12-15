/**
 * PLAN GATING — feature access by subscription plan.
 *
 * The DEMO plan exists for hand-picked test users who:
 *   - bring their own AI keys (BYOK)
 *   - cannot reach platform-paid AI (Manus) — Phase-1 analysis is blocked
 *   - get full Phase-2 access (creative generation, Meta upload)
 *
 * Routes call assertPlanCanUseFeature() at the top to short-circuit DEMO
 * users with a clean 403-style response. The frontend mirrors the same
 * decision via isFeatureAllowed() to render lock icons in the workflow UI.
 */

import { prisma } from "@/lib/prisma";
import type { SubscriptionPlan } from "@prisma/client";

export type GatedFeature =
  /** Phase 1: website crawl, brand styleguide, competitor + market analysis, strategy */
  | "phase1_analysis"
  /** Phase 3: insights, weekly summaries, daily standup, auto-optimize, hypothesis runs */
  | "phase3_insights"
  /** Brain conversations / agent autonomous actions (Manus-driven) */
  | "agent_autonomy";

const DEMO_BLOCKED: GatedFeature[] = [
  "phase1_analysis",
  "phase3_insights",
  "agent_autonomy",
];

export interface FeatureCheck {
  allowed: boolean;
  reason?: string;
  upsellPlan?: SubscriptionPlan;
}

export function isFeatureAllowed(plan: SubscriptionPlan, feature: GatedFeature): FeatureCheck {
  if (plan === "DEMO" && DEMO_BLOCKED.includes(feature)) {
    return {
      allowed: false,
      reason:
        "Diese Funktion ist im Demo-Plan nicht verfügbar — sie wird zentral über die Zovany-Plattform abgerechnet.",
      upsellPlan: "STARTER",
    };
  }
  return { allowed: true };
}

/**
 * Server-side guard. Throws PlanGateError on denial.
 * Routes catch it and return 403 with the message.
 */
export class PlanGateError extends Error {
  status = 403;
  constructor(public feature: GatedFeature, public agencyId: string, public plan: SubscriptionPlan, message: string) {
    super(message);
    this.name = "PlanGateError";
  }
}

export async function assertPlanCanUseFeature(
  agencyId: string,
  feature: GatedFeature,
): Promise<void> {
  const agency = await prisma.agency.findUnique({
    where: { id: agencyId },
    select: { subscriptionPlan: true, pendingActivation: true },
  });
  if (!agency) {
    throw new PlanGateError(feature, agencyId, "FREE", "Agentur nicht gefunden");
  }
  // pendingActivation gate applies only to DEMO plan (admin-curated test access).
  // Paid plans use Stripe / FreePlanError elsewhere — preserving existing behavior.
  if (agency.pendingActivation && agency.subscriptionPlan === "DEMO") {
    throw new PlanGateError(
      feature,
      agencyId,
      agency.subscriptionPlan,
      "Demo-Konto wartet auf Freischaltung. Bitte kontaktiere uns.",
    );
  }
  const check = isFeatureAllowed(agency.subscriptionPlan, feature);
  if (!check.allowed) {
    throw new PlanGateError(feature, agencyId, agency.subscriptionPlan, check.reason ?? "Nicht verfügbar");
  }
}

/**
 * NextResponse-friendly error mapper. Use in route try/catch.
 * Returns null when err is not a PlanGateError (let the caller re-throw).
 */
export function planGateResponse(err: unknown): { status: number; body: Record<string, unknown> } | null {
  if (err instanceof PlanGateError) {
    return {
      status: err.status,
      body: {
        error: err.message,
        code: "PLAN_GATE_BLOCKED",
        feature: err.feature,
        plan: err.plan,
      },
    };
  }
  return null;
}
