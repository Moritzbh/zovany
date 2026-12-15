/**
 * Campaign Type Labels & Configuration
 *
 * Centralized mapping for AI-classified campaign types.
 * Used across agency dashboard, portal, and calendar views.
 */

export type CampaignType =
  | "retargeting"
  | "prospecting"
  | "traffic"
  | "conversion"
  | "awareness";

export interface CampaignTypeConfig {
  /** German label for display */
  label: string;
  /** Short German description */
  description: string;
  /** Tailwind badge classes (agency dashboard) */
  badgeClass: string;
  /** Hex color for portal (no Tailwind dependency) */
  color: string;
  /** Default Meta objective for this campaign type */
  defaultObjective: string;
  /** Icon emoji for quick visual identification */
  icon: string;
}

export const CAMPAIGN_TYPE_CONFIG: Record<CampaignType, CampaignTypeConfig> = {
  retargeting: {
    label: "Retargeting",
    description: "Für Personen, die die Marke bereits kennen",
    badgeClass: "bg-violet-100 text-violet-700 border-violet-200",
    color: "#8B5CF6",
    defaultObjective: "OUTCOME_SALES",
    icon: "🎯",
  },
  prospecting: {
    label: "Prospecting",
    description: "Neue Zielgruppen erreichen (Cold Traffic)",
    badgeClass: "bg-blue-100 text-blue-700 border-blue-200",
    color: "#3B82F6",
    defaultObjective: "OUTCOME_AWARENESS",
    icon: "🔍",
  },
  traffic: {
    label: "Traffic",
    description: "Nutzer auf Website/Landingpage leiten",
    badgeClass: "bg-cyan-100 text-cyan-700 border-cyan-200",
    color: "#06B6D4",
    defaultObjective: "OUTCOME_TRAFFIC",
    icon: "🔗",
  },
  conversion: {
    label: "Conversion",
    description: "Direkte Handlung auslösen (Kauf, Anmeldung)",
    badgeClass: "bg-emerald-100 text-emerald-700 border-emerald-200",
    color: "#10B981",
    defaultObjective: "OUTCOME_SALES",
    icon: "💰",
  },
  awareness: {
    label: "Awareness",
    description: "Markenbekanntheit aufbauen",
    badgeClass: "bg-amber-100 text-amber-700 border-amber-200",
    color: "#F59E0B",
    defaultObjective: "OUTCOME_AWARENESS",
    icon: "📢",
  },
};

/**
 * Get campaign type config with fallback for unknown types
 */
export function getCampaignTypeConfig(
  type: string | null | undefined
): CampaignTypeConfig | null {
  if (!type) return null;
  return CAMPAIGN_TYPE_CONFIG[type as CampaignType] ?? null;
}
