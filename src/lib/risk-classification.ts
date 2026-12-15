/**
 * RISK CLASSIFICATION MATRIX
 *
 * Classifies every Brain action by risk level (LOW / MEDIUM / HIGH).
 * This matrix drives the approval logic: which actions can be auto-approved,
 * which require manual confirmation.
 */

export type RiskLevel = "LOW" | "MEDIUM" | "HIGH";

export type BrainActionType =
  | "PAUSE_AD"
  | "ACTIVATE_AD"
  | "SCALE_BUDGET_UP"
  | "SCALE_BUDGET_DOWN"
  | "DUPLICATE_ADSET"
  | "DEPLOY_CAMPAIGN"
  | "DEPLOY_CREATIVE"
  | "GENERATE_CREATIVE"
  | "RESTRUCTURE_CAMPAIGN"
  | "CREATE_AUDIENCE";

export interface RiskAssessment {
  level: RiskLevel;
  label: string;
  description: string;
  requiresApproval: boolean;
  autoApprovable: boolean;
}

// Static risk classification per action type
const BASE_RISK_MAP: Record<BrainActionType, RiskAssessment> = {
  PAUSE_AD: {
    level: "LOW",
    label: "Niedrig",
    description: "Einzelne Ad pausieren (stoppt Kosten, kein Datenverlust)",
    requiresApproval: false,
    autoApprovable: true,
  },
  SCALE_BUDGET_DOWN: {
    level: "LOW",
    label: "Niedrig",
    description: "Budget reduzieren (senkt Kosten)",
    requiresApproval: false,
    autoApprovable: true,
  },
  GENERATE_CREATIVE: {
    level: "LOW",
    label: "Niedrig",
    description: "Neues Creative generieren (keine Meta-Kosten)",
    requiresApproval: false,
    autoApprovable: true,
  },
  ACTIVATE_AD: {
    level: "MEDIUM",
    label: "Mittel",
    description: "Ad aktivieren (verursacht Kosten)",
    requiresApproval: true,
    autoApprovable: true,
  },
  SCALE_BUDGET_UP: {
    level: "MEDIUM",
    label: "Mittel",
    description: "Budget erhöhen (mehr Ausgaben)",
    requiresApproval: true,
    autoApprovable: true,
  },
  DUPLICATE_ADSET: {
    level: "MEDIUM",
    label: "Mittel",
    description: "AdSet duplizieren (verdoppelt potentiell Budget)",
    requiresApproval: true,
    autoApprovable: true,
  },
  DEPLOY_CREATIVE: {
    level: "MEDIUM",
    label: "Mittel",
    description: "Neues Creative auf Meta deployen",
    requiresApproval: true,
    autoApprovable: true,
  },
  DEPLOY_CAMPAIGN: {
    level: "HIGH",
    label: "Hoch",
    description: "Neue Kampagne erstellen und deployen",
    requiresApproval: true,
    autoApprovable: false,
  },
  RESTRUCTURE_CAMPAIGN: {
    level: "HIGH",
    label: "Hoch",
    description: "Strukturelle Kampagnenänderung",
    requiresApproval: true,
    autoApprovable: false,
  },
  CREATE_AUDIENCE: {
    level: "MEDIUM",
    label: "Mittel",
    description: "Custom Audience auf Meta erstellen (Retargeting)",
    requiresApproval: true,
    autoApprovable: true,
  },
};

/**
 * Get the base risk classification for an action type.
 */
export function getBaseRisk(actionType: BrainActionType): RiskAssessment {
  return BASE_RISK_MAP[actionType] || {
    level: "HIGH",
    label: "Hoch",
    description: "Unbekannte Aktion",
    requiresApproval: true,
    autoApprovable: false,
  };
}

/**
 * Dynamic risk assessment that considers context.
 * E.g. a budget increase of 5% is LOW risk, but 50% is HIGH risk.
 */
export function assessRisk(params: {
  actionType: BrainActionType;
  budgetChangePct?: number;
  currentDailySpend?: number;
  proposedDailySpend?: number;
  affectedAdsCount?: number;
  isMultiAction?: boolean;
}): RiskAssessment {
  const base = getBaseRisk(params.actionType);

  // Budget scaling: escalate risk based on magnitude
  if (params.actionType === "SCALE_BUDGET_UP" && params.budgetChangePct) {
    if (params.budgetChangePct > 50) {
      return {
        level: "HIGH",
        label: "Hoch",
        description: `Budget-Erhöhung um ${params.budgetChangePct}% — aggressive Skalierung`,
        requiresApproval: true,
        autoApprovable: false,
      };
    }
    if (params.budgetChangePct > 20) {
      return {
        level: "MEDIUM",
        label: "Mittel",
        description: `Budget-Erhöhung um ${params.budgetChangePct}% — moderate Skalierung`,
        requiresApproval: true,
        autoApprovable: true,
      };
    }
    // <= 20% stays LOW
    return {
      level: "LOW",
      label: "Niedrig",
      description: `Budget-Erhöhung um ${params.budgetChangePct}% — kleine Anpassung`,
      requiresApproval: false,
      autoApprovable: true,
    };
  }

  // Multiple pauses in one batch = elevated risk
  if (params.actionType === "PAUSE_AD" && (params.affectedAdsCount || 0) > 3) {
    return {
      level: "MEDIUM",
      label: "Mittel",
      description: `${params.affectedAdsCount} Ads gleichzeitig pausieren`,
      requiresApproval: true,
      autoApprovable: true,
    };
  }

  // High daily spend threshold
  if (params.proposedDailySpend && params.proposedDailySpend > 500) {
    if (base.level === "MEDIUM") {
      return {
        ...base,
        level: "HIGH",
        label: "Hoch",
        description: `${base.description} — hoher Tagesspend (€${params.proposedDailySpend})`,
        autoApprovable: false,
      };
    }
  }

  return base;
}

/**
 * Check if an action can be auto-approved based on autonomy settings and risk.
 */
export function canAutoApprove(params: {
  actionType: BrainActionType;
  riskLevel: RiskLevel;
  autonomyMode: "MANUAL" | "SEMI_AUTO" | "CONTROLLED_AUTO";
  autoApproveSettings: {
    autoApprovePauseAd: boolean;
    autoApproveActivateAd: boolean;
    autoApproveScaleBudget: boolean;
    autoApproveDuplicate: boolean;
    autoApproveDeploy: boolean;
    autoApproveCreative: boolean;
  };
}): { canAutoApprove: boolean; rule: string } {
  const { actionType, riskLevel, autonomyMode, autoApproveSettings } = params;

  // MANUAL mode: nothing auto-approved
  if (autonomyMode === "MANUAL") {
    return { canAutoApprove: false, rule: "Manual mode — all actions require approval" };
  }

  // SEMI_AUTO: only LOW risk actions + explicitly enabled action types
  if (autonomyMode === "SEMI_AUTO") {
    if (riskLevel === "HIGH") {
      return { canAutoApprove: false, rule: "Semi-auto mode — high-risk actions require approval" };
    }

    // Check per-action settings
    switch (actionType) {
      case "PAUSE_AD":
        return autoApproveSettings.autoApprovePauseAd
          ? { canAutoApprove: true, rule: "Semi-auto: Pause auto-approved" }
          : { canAutoApprove: false, rule: "Semi-auto: Pause requires approval" };
      case "ACTIVATE_AD":
        return autoApproveSettings.autoApproveActivateAd
          ? { canAutoApprove: true, rule: "Semi-auto: Activate auto-approved" }
          : { canAutoApprove: false, rule: "Semi-auto: Activate requires approval" };
      case "SCALE_BUDGET_UP":
      case "SCALE_BUDGET_DOWN":
        return autoApproveSettings.autoApproveScaleBudget
          ? { canAutoApprove: true, rule: "Semi-auto: Budget scaling auto-approved" }
          : { canAutoApprove: false, rule: "Semi-auto: Budget scaling requires approval" };
      case "DUPLICATE_ADSET":
        return autoApproveSettings.autoApproveDuplicate
          ? { canAutoApprove: true, rule: "Semi-auto: Duplicate auto-approved" }
          : { canAutoApprove: false, rule: "Semi-auto: Duplicate requires approval" };
      case "DEPLOY_CREATIVE":
        return autoApproveSettings.autoApproveCreative
          ? { canAutoApprove: true, rule: "Semi-auto: Creative deploy auto-approved" }
          : { canAutoApprove: false, rule: "Semi-auto: Creative deploy requires approval" };
      case "GENERATE_CREATIVE":
        return { canAutoApprove: true, rule: "Semi-auto: Creative generation always auto-approved" };
      default:
        return { canAutoApprove: false, rule: "Semi-auto: Unknown action requires approval" };
    }
  }

  // CONTROLLED_AUTO: auto-approve within caps + settings, except HIGH risk
  if (autonomyMode === "CONTROLLED_AUTO") {
    if (riskLevel === "HIGH") {
      // HIGH risk: only if explicitly enabled for deploys
      if ((actionType === "DEPLOY_CAMPAIGN" || actionType === "DEPLOY_CREATIVE") && autoApproveSettings.autoApproveDeploy) {
        return { canAutoApprove: true, rule: "Controlled-auto: Deploy explicitly auto-approved" };
      }
      return { canAutoApprove: false, rule: "Controlled-auto: High-risk requires approval" };
    }

    // LOW + MEDIUM: auto-approve if action type is enabled
    switch (actionType) {
      case "PAUSE_AD":
        return { canAutoApprove: true, rule: "Controlled-auto: Pause always auto-approved" };
      case "SCALE_BUDGET_DOWN":
        return { canAutoApprove: true, rule: "Controlled-auto: Budget decrease always auto-approved" };
      case "GENERATE_CREATIVE":
        return { canAutoApprove: true, rule: "Controlled-auto: Creative generation always auto-approved" };
      default:
        // For MEDIUM risk actions, check per-action settings
        switch (actionType) {
          case "ACTIVATE_AD":
            return autoApproveSettings.autoApproveActivateAd
              ? { canAutoApprove: true, rule: "Controlled-auto: Activate auto-approved" }
              : { canAutoApprove: false, rule: "Controlled-auto: Activate requires approval" };
          case "SCALE_BUDGET_UP":
            return autoApproveSettings.autoApproveScaleBudget
              ? { canAutoApprove: true, rule: "Controlled-auto: Budget scaling auto-approved" }
              : { canAutoApprove: false, rule: "Controlled-auto: Budget scaling requires approval" };
          case "DUPLICATE_ADSET":
            return autoApproveSettings.autoApproveDuplicate
              ? { canAutoApprove: true, rule: "Controlled-auto: Duplicate auto-approved" }
              : { canAutoApprove: false, rule: "Controlled-auto: Duplicate requires approval" };
          case "DEPLOY_CREATIVE":
            return autoApproveSettings.autoApproveCreative
              ? { canAutoApprove: true, rule: "Controlled-auto: Creative deploy auto-approved" }
              : { canAutoApprove: false, rule: "Controlled-auto: Creative deploy requires approval" };
          default:
            return { canAutoApprove: false, rule: "Controlled-auto: Unknown action requires approval" };
        }
    }
  }

  return { canAutoApprove: false, rule: "Default: requires approval" };
}
