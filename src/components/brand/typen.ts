/** Status-Antworten der Verbindungs-APIs unter /api/clients/[id]/…, gemeinsam für Einstellungen und Tagesreport. */

import type { TagesreportSettings } from "@/types/tagesreport";

/** GET /api/clients/[id]/posthog (Seiten-Funnel), nie mit Schlüssel */
export type { PosthogVerbindungAnsicht as PosthogStatus } from "@/types/seiten-funnel";

export interface MetaStatus {
  connected: boolean;
  adAccountId: string | null;
  tokenHealth?: string;
  tokenHealthMessage?: string;
}

export interface ShopifyStatus {
  connected: boolean;
  connection: { status: string; shopDomain: string; shopName: string | null; lastSyncAt: string | null; lastError: string | null; installVia?: string; webhooksAt?: string | null } | null;
  scopesFehlend: string[];
  appKonfiguriert?: boolean;
  appScopes?: string[];
}

export interface VenonStatus {
  connected: boolean;
  connection: { status: string; shopHandle: string | null; lastSyncAt: string | null; lastError: string | null } | null;
  settings: TagesreportSettings;
  defaults: TagesreportSettings;
  /** Schlüssel mit cost:write hinterlegt (Kosten-Check, „In Venon übernehmen“) */
  hasCostKey?: boolean;
}

export interface SellerboardStatus {
  connected: boolean;
  connection: { status: string; lastSyncAt: string | null; lastError: string | null; connectedAt: string } | null;
  tage: number;
}

export interface KlaviyoStatus {
  connected: boolean;
  connection: { status: string; lastSyncAt: string | null; lastError: string | null; connectedAt: string } | null;
}

/** GET /api/clients/[id]/slack, nie mit der Adresse selbst */
export type { SlackStatus } from "@/services/slack-service";

export function kurzZeit(iso: string): string {
  return new Date(iso).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}
