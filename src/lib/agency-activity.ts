/**
 * Agency Activity Logger — admin-side observability of what agencies do.
 *
 * Logs lightweight events into AgencyActivityLog so the platform admin
 * (Zovany team) can follow the funnel of every agency in /admin/agencies.
 *
 * Meta-specific actions still go into MetaAuditLog (long-form, per-client).
 * AI consumption goes into AiUsageLog. This table is the "human-readable
 * activity feed" — what did the user just do?
 *
 * Fire-and-forget: never throws to the caller, never blocks the request.
 */

import { prisma } from "@/lib/prisma";

export type ActivityType =
  | "CLIENT_CREATE"
  | "CRAWL_START"
  | "CRAWL_COMPLETE"
  | "STRATEGY_GENERATE"
  | "CREATIVE_GENERATE"
  | "CREATIVE_APPROVE"
  | "CREATIVE_DEPLOY"
  | "META_CONNECT"
  | "META_DISCONNECT"
  | "PAGE_VIEW"
  | "FEATURE_USE"
  // Shopify: Verbindung und jeder Lesezugriff auf Bestell- und Kundendaten (Zugriffsprotokoll für den Datenantrag)
  | "SHOPIFY_CONNECT"
  | "SHOPIFY_DISCONNECT"
  | "SHOPIFY_DATA_ACCESS"
  // Klaviyo: Verbindung und jeder Lesezugriff auf Kauf-Ereignisse (übernommen werden nur UTM-Werte)
  | "KLAVIYO_CONNECT"
  | "KLAVIYO_DISCONNECT"
  | "KLAVIYO_DATA_ACCESS"
  // PostHog: Verbindung für den Seiten-Funnel (nur lesend, übernommen werden Summen je Anzeige und Seite)
  | "POSTHOG_CONNECT"
  | "POSTHOG_DISCONNECT";

export interface LogActivityInput {
  agencyId: string;
  type: ActivityType;
  userId?: string | null;
  clientId?: string | null;
  surface?: string | null;
  metadata?: Record<string, unknown> | null;
}

/**
 * Best-effort log. Never throws — failures are swallowed and logged to console
 * because admin-observability must never break a user-facing request.
 */
export async function logAgencyActivity(input: LogActivityInput): Promise<void> {
  try {
    await prisma.agencyActivityLog.create({
      data: {
        agencyId: input.agencyId,
        userId: input.userId ?? null,
        clientId: input.clientId ?? null,
        type: input.type,
        surface: input.surface ?? null,
        metadata: input.metadata ? JSON.stringify(input.metadata).slice(0, 4000) : null,
      },
    });
  } catch (err) {
    console.warn("[AgencyActivity] log failed (non-fatal):", err);
  }
}
