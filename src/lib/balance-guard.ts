import { prisma } from "@/lib/prisma";
import { SubscriptionPlan } from "@prisma/client";
import { getPlanConfig } from "@/lib/stripe";
import { claudeCostCents } from "@/config/ai-cost-config";

export class InsufficientBalanceError extends Error {
  constructor(public balanceCents: number, public requiredCents: number) {
    super(`Insufficient balance: ${balanceCents} cents available, ${requiredCents} cents required`);
    this.name = "InsufficientBalanceError";
  }
}

export class FreePlanError extends Error {
  constructor() {
    super("Free plan does not include AI features. Please upgrade to use AI.");
    this.name = "FreePlanError";
  }
}

// Estimated costs for pre-check (before actual cost is known)
export const ESTIMATED_COSTS = {
  gemini: 1,        // Gemini is practically free (~0.01 cents per call)
  manus: 125,       // ~$1.25 average per task
  nanobanana: 13,   // $0.134 per image
  claude: 30,       // Opus 5, 8000 output tokens plus ~20k input (see estimateClaudeCents)
} as const;

/**
 * Conservative pre-check estimate for one Claude call: the full max_tokens as
 * output plus an assumed 20k input tokens, priced by model. Falls back to
 * ESTIMATED_COSTS.claude when the inputs are missing.
 */
export function estimateClaudeCents(maxTokens?: number, model?: string): number {
  if (!maxTokens || maxTokens <= 0 || !model) return ESTIMATED_COSTS.claude;
  const cents = claudeCostCents({
    model,
    inputTokens: 20_000,
    outputTokens: maxTokens,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
  });
  return Math.max(1, cents);
}

export async function getBalance(agencyId: string): Promise<number> {
  const agency = await prisma.agency.findUnique({
    where: { id: agencyId },
    select: { balanceCents: true },
  });
  return agency?.balanceCents ?? 0;
}

/** Get full subscription status for an agency */
export async function getSubscriptionStatus(agencyId: string) {
  const agency = await prisma.agency.findUnique({
    where: { id: agencyId },
    select: {
      subscriptionPlan: true,
      balanceCents: true,
      monthlyCredits: true,
      creditsResetAt: true,
      stripeSubscriptionId: true,
    },
  });

  if (!agency) return null;

  const planConfig = getPlanConfig(agency.subscriptionPlan);

  let nextResetAt: Date | null = null;
  if (agency.creditsResetAt) {
    nextResetAt = new Date(agency.creditsResetAt);
    nextResetAt.setDate(nextResetAt.getDate() + 30);
  }

  return {
    plan: agency.subscriptionPlan,
    planName: planConfig.name,
    balanceCents: agency.balanceCents,
    monthlyCredits: agency.monthlyCredits,
    creditsResetAt: agency.creditsResetAt,
    nextResetAt,
    isFree: agency.subscriptionPlan === ("FREE" as SubscriptionPlan),
    hasCredits: agency.balanceCents > 0,
    hasSubscription: !!agency.stripeSubscriptionId,
  };
}

/**
 * STRICT PREPAID CHECK — must be called BEFORE any AI API call.
 * No exceptions, no overdraft, no soft caps.
 * The user MUST have credits BEFORE any AI call executes.
 */
export async function checkBalance(agencyId: string, estimatedCostCents: number): Promise<void> {
  const agency = await prisma.agency.findUnique({
    where: { id: agencyId },
    select: { subscriptionPlan: true, balanceCents: true },
  });

  // Block AI calls for FREE plan — no exceptions
  if (!agency || agency.subscriptionPlan === ("FREE" as SubscriptionPlan)) {
    throw new FreePlanError();
  }

  // DEMO plan uses BYOK — no platform balance, no platform debit. Skip the
  // balance check entirely. Plan-Gate already blocks Manus / Phase 1 calls.
  if (agency.subscriptionPlan === ("DEMO" as SubscriptionPlan)) {
    return;
  }

  // STRICTLY prepaid: balance must be > 0 AND sufficient for the estimated cost
  // No overdraft allowed under any circumstances
  if (agency.balanceCents <= 0) {
    throw new InsufficientBalanceError(agency.balanceCents, estimatedCostCents);
  }

  if (agency.balanceCents < estimatedCostCents) {
    throw new InsufficientBalanceError(agency.balanceCents, estimatedCostCents);
  }
}

export async function debitBalance(
  agencyId: string,
  costCents: number,
  description: string,
  relatedUsageLogId?: string
): Promise<number> {
  // DEMO plan uses BYOK — never debit platform balance.
  const planRow = await prisma.agency.findUnique({
    where: { id: agencyId },
    select: { subscriptionPlan: true, balanceCents: true },
  });
  if (planRow?.subscriptionPlan === ("DEMO" as SubscriptionPlan)) {
    return planRow.balanceCents;
  }

  // Final pre-debit check: refuse to debit if balance is insufficient
  // This guards against race conditions where checkBalance passed but balance changed since
  const currentAgency = planRow;
  if (!currentAgency || currentAgency.balanceCents < costCents) {
    throw new InsufficientBalanceError(
      currentAgency?.balanceCents ?? 0,
      costCents,
    );
  }

  // Atomic decrement + create transaction in a single DB transaction
  const [agency, tx] = await prisma.$transaction([
    prisma.agency.update({
      where: { id: agencyId },
      data: { balanceCents: { decrement: costCents } },
      select: { balanceCents: true },
    }),
    prisma.balanceTransaction.create({
      data: {
        agencyId,
        type: "DEBIT",
        amountCents: -costCents,
        balanceAfter: 0, // Will be updated below
        description,
        relatedUsageLogId,
      },
    }),
  ]);

  // Update with the correct balanceAfter using the transaction ID
  await prisma.balanceTransaction.update({
    where: { id: tx.id },
    data: { balanceAfter: agency.balanceCents },
  });

  return agency.balanceCents;
}

export async function topUpBalance(
  agencyId: string,
  amountCents: number,
  description: string,
  stripePaymentId?: string
): Promise<number> {
  const [agency, tx] = await prisma.$transaction([
    prisma.agency.update({
      where: { id: agencyId },
      data: { balanceCents: { increment: amountCents } },
      select: { balanceCents: true },
    }),
    prisma.balanceTransaction.create({
      data: {
        agencyId,
        type: "TOPUP",
        amountCents,
        balanceAfter: 0,
        description,
        stripePaymentId,
      },
    }),
  ]);

  // Update with the correct balanceAfter using the transaction ID
  await prisma.balanceTransaction.update({
    where: { id: tx.id },
    data: { balanceAfter: agency.balanceCents },
  });

  return agency.balanceCents;
}
