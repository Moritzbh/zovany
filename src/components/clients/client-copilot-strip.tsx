"use client";

import { useEffect, useState, useCallback } from "react";
import { Sparkles, ArrowRight, Loader2, ShieldCheck, TrendingDown, Rocket, AlertTriangle, Clock, Banknote, Globe } from "lucide-react";
import type { ClientData } from "@/components/clients/types";

interface ClientCopilotStripProps {
  client: ClientData;
  onNavigate: (phase: string) => void;
}

interface BrainContext {
  pendingActions: number;
  failedActions: number;
  pacingStatus: string | null;
  lastCycleAgo: string | null;
  activeCampaigns: number;
  recentEvent: string | null;
  // Extended context from other systems
  budgetPacing: {
    status: "on_track" | "underpacing" | "overpacing" | null;
    percentUsed: number;
    daysLeft: number;
  } | null;
  metaHealth: {
    connected: boolean;
    tokenStatus: string | null;
    errorsToday: number;
  } | null;
}

export function ClientCopilotStrip({ client, onNavigate }: ClientCopilotStripProps) {
  const [brainContext, setBrainContext] = useState<BrainContext | null>(null);

  const fetchBrainContext = useCallback(async () => {
    try {
      // Fetch brain dashboard, budget pacing, and meta health in parallel
      const [brainRes, budgetRes, metaRes] = await Promise.all([
        fetch(`/api/brain/dashboard?clientId=${client.id}`),
        fetch(`/api/clients/${client.id}/budget-pacing`).catch(() => null),
        fetch(`/api/clients/${client.id}/meta-health`).catch(() => null),
      ]);

      if (!brainRes.ok) return;
      const data = await brainRes.json();

      const pending = data.pendingActions?.length ?? 0;
      const failed = (data.recentActivity ?? []).filter(
        (a: { status: string }) => a.status === "FAILED"
      ).length;

      // Calculate how long ago last cycle was
      let lastCycleAgo: string | null = null;
      if (data.lastCycle?.completedAt) {
        const diff = Date.now() - new Date(data.lastCycle.completedAt).getTime();
        const hours = Math.floor(diff / (1000 * 60 * 60));
        if (hours < 1) lastCycleAgo = "vor wenigen Minuten";
        else if (hours < 24) lastCycleAgo = `vor ${hours} Std.`;
        else lastCycleAgo = `vor ${Math.floor(hours / 24)} Tagen`;
      }

      // Parse budget pacing
      let budgetPacing: BrainContext["budgetPacing"] = null;
      if (budgetRes?.ok) {
        const budgetData = await budgetRes.json();
        const monthlyBudget = Number(budgetData.monthlyBudget) || 0;
        const totalSpent = Number(budgetData.totalSpent) || 0;
        if (monthlyBudget > 0) {
          const today = new Date();
          const lastDay = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
          const rawPercent = Math.round((totalSpent / monthlyBudget) * 100);
          budgetPacing = {
            status: budgetData.pacingStatus ?? null,
            // Guard against NaN/Infinity when totalSpent is missing or budget is 0.
            percentUsed: Number.isFinite(rawPercent) ? rawPercent : 0,
            daysLeft: lastDay - today.getDate(),
          };
        }
      }

      // Parse meta health
      let metaHealth: BrainContext["metaHealth"] = null;
      if (metaRes?.ok) {
        const metaData = await metaRes.json();
        metaHealth = {
          connected: metaData.connected ?? false,
          tokenStatus: metaData.tokenStatus ?? metaData.tokenHealth ?? null,
          errorsToday: metaData.apiErrorsToday ?? 0,
        };
      }

      setBrainContext({
        pendingActions: pending,
        failedActions: failed,
        pacingStatus: budgetPacing?.status ?? null,
        lastCycleAgo,
        activeCampaigns: data.lastCycle?.activeAds ?? 0,
        recentEvent: data.lastCycle?.stateAnalysis ?? null,
        budgetPacing,
        metaHealth,
      });
    } catch {
      // Silent fail — copilot strip is non-critical
    }
  }, [client.id]);

  useEffect(() => {
    // Only fetch brain context if client has campaigns
    if (client.campaigns && client.campaigns.length > 0) {
      fetchBrainContext();
    }
  }, [client.campaigns?.length, fetchBrainContext]);

  const recommendation = getRecommendation(client, brainContext);

  return (
    <div className="relative overflow-hidden rounded-2xl border border-indigo-100/60 bg-gradient-to-r from-indigo-50/80 via-violet-50/60 to-indigo-50/80 p-4 sm:p-5">
      {/* Subtle glow background */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-indigo-200/20 via-violet-200/30 to-indigo-200/20 blur-2xl" />

      <div className="relative flex items-center gap-4 flex-wrap sm:flex-nowrap">
        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl shadow-sm ${recommendation.iconBg ?? "bg-gradient-to-br from-indigo-500 to-violet-500"}`}>
          {recommendation.Icon ? (
            <recommendation.Icon className="h-5 w-5 text-white" />
          ) : (
            <Sparkles className="h-5 w-5 text-white" />
          )}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <p className="text-[14px] font-semibold text-slate-800">
              {recommendation.title ?? "KI-Copilot Empfehlung"}
            </p>
            {recommendation.badge && (
              <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ${recommendation.badgeClass ?? "bg-indigo-100 text-indigo-700"}`}>
                {recommendation.badge}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-[13px] text-slate-600 leading-relaxed">
            {recommendation.message}
          </p>
        </div>

        {recommendation.cta && (
          <button
            onClick={() => onNavigate(recommendation.target!)}
            className="shrink-0 inline-flex items-center gap-2 rounded-xl bg-orange-500 px-5 py-2.5 text-[13px] font-semibold text-white shadow-sm transition-all hover:bg-orange-600 hover:shadow-md active:scale-[0.98]"
          >
            {recommendation.cta}
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        )}

        {recommendation.loading && (
          <div className="shrink-0 flex items-center gap-2 rounded-xl bg-indigo-100 px-5 py-2.5 text-[13px] font-medium text-indigo-600">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Bitte warten
          </div>
        )}
      </div>

      {recommendation.subtext && (
        <p className="relative mt-3 text-[11px] text-slate-400">
          {recommendation.subtext}
        </p>
      )}
    </div>
  );
}

interface Recommendation {
  title?: string;
  message: string;
  cta?: string;
  target?: string;
  loading?: boolean;
  Icon?: React.ComponentType<{ className?: string }>;
  iconBg?: string;
  badge?: string;
  badgeClass?: string;
  subtext?: string;
}

function getRecommendation(client: ClientData, brain: BrainContext | null): Recommendation {
  // Phase 1: Still analyzing
  if (client.workflowStatus === "ANALYZING") {
    return {
      message: "Analyse läuft... bitte warten",
      loading: true,
      subtext: "Der Brand Style Guide wird erstellt.",
    };
  }

  // Phase 2: No styleguide yet
  if (client.styleguide?.status !== "COMPLETED") {
    return {
      message: "Meta und Shopify verbinden, dann das Markenprofil ableiten lassen. Ab dann läuft jeden Morgen der Morgenbrief.",
      cta: "Zu den Verbindungen",
      target: "einstellungen",
      subtext: "Keine Credits — regelbasierte Empfehlung",
    };
  }

  // Phase 3: No strategy
  if (!client.strategies || client.strategies.length === 0) {
    return {
      message: "Der Style Guide ist fertig. Erstelle jetzt eine Strategie für die nächste Kampagne.",
      cta: "Strategie erstellen",
      target: "strategie",
      subtext: "Keine Credits — regelbasierte Empfehlung",
    };
  }

  // Phase 4: No campaigns yet
  if (!client.campaigns || client.campaigns.length === 0) {
    return {
      message: "Die Strategie steht. Generiere deine ersten Creatives und starte durch.",
      cta: "Creatives generieren",
      target: "creatives",
      subtext: "Keine Credits — regelbasierte Empfehlung",
    };
  }

  // === From here: Client has campaigns — show brain-aware recommendations ===

  // Build context line for subtext
  const contextParts: string[] = [];
  if (brain?.lastCycleAgo) contextParts.push(`Brain: ${brain.lastCycleAgo}`);
  if (brain?.budgetPacing?.status === "overpacing") contextParts.push(`Budget: ${brain.budgetPacing.percentUsed}% verbraucht`);
  if (brain?.metaHealth?.errorsToday && brain.metaHealth.errorsToday > 0) contextParts.push(`${brain.metaHealth.errorsToday} Meta-Fehler heute`);
  const contextSubtext = contextParts.length > 0 ? contextParts.join(" · ") : undefined;

  // Priority 0: Meta disconnected or token expired — highest urgency
  if (brain?.metaHealth && !brain.metaHealth.connected) {
    return {
      title: "Meta nicht verbunden",
      message: "Ohne Meta-Verbindung können keine Kampagnen ausgespielt werden. Verbinde den Ad Account in den Einstellungen.",
      cta: "Einstellungen öffnen",
      target: "einstellungen",
      Icon: Globe,
      iconBg: "bg-gradient-to-br from-red-500 to-rose-500",
      badge: "Verbindung fehlt",
      badgeClass: "bg-red-100 text-red-700",
    };
  }

  if (brain?.metaHealth?.tokenStatus === "expired" || brain?.metaHealth?.tokenStatus === "deauthorized") {
    return {
      title: "Meta-Token abgelaufen",
      message: "Der Meta-Zugriffstoken ist abgelaufen. Verbinde den Account erneut, um Kampagnen weiter auszuspielen.",
      cta: "Neu verbinden",
      target: "einstellungen",
      Icon: Globe,
      iconBg: "bg-gradient-to-br from-red-500 to-orange-500",
      badge: "Token abgelaufen",
      badgeClass: "bg-red-100 text-red-700",
      subtext: contextSubtext,
    };
  }

  // Priority 1: Pending approvals
  if (brain && brain.pendingActions > 0) {
    return {
      title: "Freigaben ausstehend",
      message: `${brain.pendingActions} ${brain.pendingActions === 1 ? "Aktion wartet" : "Aktionen warten"} auf deine Freigabe. Prüfe und genehmige sie, damit das Brain weiterarbeiten kann.`,
      cta: "Freigaben prüfen",
      target: "kampagnen",
      Icon: ShieldCheck,
      iconBg: "bg-gradient-to-br from-amber-500 to-orange-500",
      badge: `${brain.pendingActions} ausstehend`,
      badgeClass: "bg-amber-100 text-amber-700",
      subtext: contextSubtext,
    };
  }

  // Priority 2: Failed actions
  if (brain && brain.failedActions > 0) {
    return {
      title: "Fehlgeschlagene Aktionen",
      message: `${brain.failedActions} ${brain.failedActions === 1 ? "Aktion ist" : "Aktionen sind"} fehlgeschlagen. Prüfe den Fehler im Brain-Dashboard.`,
      cta: "Details ansehen",
      target: "kampagnen",
      Icon: AlertTriangle,
      iconBg: "bg-gradient-to-br from-red-500 to-rose-500",
      badge: `${brain.failedActions} Fehler`,
      badgeClass: "bg-red-100 text-red-700",
      subtext: contextSubtext,
    };
  }

  // Priority 3: Budget overpacing — urgent financial issue
  if (brain?.budgetPacing?.status === "overpacing" && brain.budgetPacing.percentUsed > 80) {
    return {
      title: "Budget-Warnung",
      message: `Bereits ${brain.budgetPacing.percentUsed}% des Monatsbudgets verbraucht — noch ${brain.budgetPacing.daysLeft} Tage übrig. Prüfe das Budget-Pacing in der Auswertung.`,
      cta: "Budget prüfen",
      target: "auswertung",
      Icon: Banknote,
      iconBg: "bg-gradient-to-br from-amber-500 to-red-500",
      badge: `${brain.budgetPacing.percentUsed}% verbraucht`,
      badgeClass: "bg-amber-100 text-amber-700",
      subtext: contextSubtext,
    };
  }

  // Priority 4: Meta API errors accumulating
  if (brain?.metaHealth && brain.metaHealth.errorsToday >= 5) {
    return {
      title: "Meta API-Probleme",
      message: `${brain.metaHealth.errorsToday} API-Fehler heute. Prüfe die Meta-Verbindung und den Audit-Log in den Einstellungen.`,
      cta: "Status prüfen",
      target: "einstellungen",
      Icon: Globe,
      iconBg: "bg-gradient-to-br from-orange-500 to-amber-500",
      badge: `${brain.metaHealth.errorsToday} Fehler`,
      badgeClass: "bg-orange-100 text-orange-700",
      subtext: contextSubtext,
    };
  }

  // Priority 5: Token expiring soon
  if (brain?.metaHealth?.tokenStatus === "expiring_soon") {
    return {
      title: "Meta-Token läuft bald ab",
      message: "Der Meta-Zugriffstoken läuft bald ab. Erneuere die Verbindung rechtzeitig, um Unterbrechungen zu vermeiden.",
      cta: "Einstellungen öffnen",
      target: "einstellungen",
      Icon: Clock,
      iconBg: "bg-gradient-to-br from-amber-500 to-orange-500",
      badge: "Token-Warnung",
      badgeClass: "bg-amber-100 text-amber-700",
      subtext: contextSubtext,
    };
  }

  // Priority 6: Brain recently active — show status
  if (brain?.recentEvent) {
    const truncated = brain.recentEvent.length > 120
      ? brain.recentEvent.slice(0, 120) + "..."
      : brain.recentEvent;
    return {
      title: "Brain-Analyse",
      message: truncated,
      cta: "Auswertung ansehen",
      target: "auswertung",
      Icon: Sparkles,
      iconBg: "bg-gradient-to-br from-violet-500 to-indigo-500",
      badge: brain.activeCampaigns > 0 ? `${brain.activeCampaigns} aktive Ads` : undefined,
      badgeClass: "bg-violet-100 text-violet-700",
      subtext: contextSubtext,
    };
  }

  // Default: Check campaigns
  if (client.campaigns.length <= 3) {
    return {
      message: "Creatives sind da. Plane deine Kampagnen im Kalender und verwalte die Ausspielung.",
      cta: "Kalender öffnen",
      target: "deploy",
      subtext: contextSubtext ?? "Keine Credits — regelbasierte Empfehlung",
    };
  }

  return {
    message: "Prüfe die Auswertung deiner Kampagnen und optimiere den nächsten Zyklus.",
    cta: "Auswertung ansehen",
    target: "auswertung",
    subtext: contextSubtext ?? "Keine Credits — regelbasierte Empfehlung",
  };
}
