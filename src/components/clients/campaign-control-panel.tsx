"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Loader2,
  Rocket,
  Pause,
  Play,
  TrendingUp,
  Wallet,
  Target,
  BarChart3,
  BookOpen,
  Zap,
  Brain,
  ChevronDown,
  ChevronUp,
  Eye,
  MousePointer,
  ShoppingCart,
  MapPin,
  Users,
  Layers,
  AlertTriangle,
  CheckCircle,
  Clock,
  RefreshCw,
  Inbox,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { CampaignDetailModal, type CampaignDetailData } from "@/components/features/campaign-detail-modal";

// ── Types ──

interface CampaignLifecycleItem {
  id: string;
  name: string;
  status: string;
  objective: string;
  metaCampaignId: string | null;
  funnelStage: string | null;
  phase: "learning" | "optimizing" | "scaling";
  daysSinceLaunch: number;
  monthlyBudget: number;
  dailyBudget: number;
  bidStrategy: string | null;
  spend7d: number;
  roas7d: number;
  cpa7d: number;
  conversions7d: number;
  impressions7d: number;
  adSets: {
    id: string;
    name: string;
    metaAdSetId: string | null;
    adCount: number;
    creatives: {
      id: string;
      headline: string | null;
      primaryText: string | null;
      imageUrl: string | null;
      callToAction: string | null;
      status: string;
      metaAdId: string | null;
    }[];
  }[];
  lastIntelligence: {
    reasoning: string;
    objective: string;
    targeting: Record<string, unknown>;
    campaignType: string;
    bidStrategy: string;
    createdAt: string;
  } | null;
  recentActions: {
    id: string;
    actionType: string;
    reasoning: string;
    status: string;
    riskLevel: string;
    createdAt: string;
  }[];
  createdAt: string;
}

interface CampaignControlPanelProps {
  clientId: string;
  clientName: string;
  clientLogo?: string | null;
  clientWebsite?: string | null;
}

// ── Labels & Config ──

const STATUS_CONFIG: Record<string, { label: string; dotColor: string; bgColor: string; textColor: string }> = {
  DEPLOYED: { label: "Bereit", dotColor: "bg-orange-500", bgColor: "bg-orange-50", textColor: "text-orange-700" },
  PUBLISHED: { label: "Aktiv", dotColor: "bg-emerald-500", bgColor: "bg-emerald-50", textColor: "text-emerald-700" },
  PAUSED: { label: "Pausiert", dotColor: "bg-amber-500", bgColor: "bg-amber-50", textColor: "text-amber-700" },
  PLANNED: { label: "Geplant", dotColor: "bg-slate-400", bgColor: "bg-slate-50", textColor: "text-slate-600" },
  DRAFT: { label: "Entwurf", dotColor: "bg-slate-300", bgColor: "bg-slate-50", textColor: "text-slate-500" },
};

const OBJECTIVE_LABELS: Record<string, string> = {
  OUTCOME_AWARENESS: "Reichweite",
  OUTCOME_TRAFFIC: "Traffic",
  OUTCOME_ENGAGEMENT: "Interaktion",
  OUTCOME_LEADS: "Leads",
  OUTCOME_SALES: "Conversions",
};

const FUNNEL_CONFIG: Record<string, { label: string; shortLabel: string; color: string }> = {
  TOFU: { label: "Top of Funnel", shortLabel: "TOFU", color: "bg-blue-50 text-blue-700" },
  MOFU: { label: "Mid of Funnel", shortLabel: "MOFU", color: "bg-violet-50 text-violet-700" },
  BOFU: { label: "Bottom of Funnel", shortLabel: "BOFU", color: "bg-emerald-50 text-emerald-700" },
};

const PHASE_CONFIG: Record<string, { label: string; icon: typeof BookOpen; color: string }> = {
  learning: { label: "Lernphase", icon: BookOpen, color: "text-blue-600" },
  optimizing: { label: "Optimierung", icon: Zap, color: "text-amber-600" },
  scaling: { label: "Skalierung", icon: TrendingUp, color: "text-emerald-600" },
};

const ACTION_LABELS: Record<string, string> = {
  PAUSE_AD: "Ad pausiert",
  ACTIVATE_AD: "Ad aktiviert",
  SCALE_BUDGET: "Budget skaliert",
  DUPLICATE_AD: "Ad dupliziert",
  DEPLOY_CREATIVE: "Creative deployed",
  CAMPAIGN_CREATE: "Kampagne erstellt",
};

const RISK_COLORS: Record<string, string> = {
  LOW: "text-emerald-600",
  MEDIUM: "text-amber-600",
  HIGH: "text-red-600",
};

// ── Main Component ──

export function CampaignControlPanel({
  clientId,
  clientName,
  clientLogo,
  clientWebsite,
}: CampaignControlPanelProps) {
  const [campaigns, setCampaigns] = useState<CampaignLifecycleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [expandedCampaign, setExpandedCampaign] = useState<string | null>(null);
  const [detailCampaign, setDetailCampaign] = useState<CampaignDetailData | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>("all");

  const fetchCampaigns = useCallback(async () => {
    try {
      const res = await fetch(`/api/clients/${clientId}/campaigns/lifecycle`);
      if (res.ok) {
        const data = await res.json();
        setCampaigns(Array.isArray(data) ? data : []);
      }
    } catch {
      // Silent fail
    } finally {
      setLoading(false);
    }
  }, [clientId]);

  useEffect(() => {
    fetchCampaigns();
  }, [fetchCampaigns]);

  // Auto-refresh every 30s
  useEffect(() => {
    const interval = setInterval(fetchCampaigns, 30_000);
    return () => clearInterval(interval);
  }, [fetchCampaigns]);

  // ── Actions ──

  async function handleActivate(campaignId: string, campaignName: string) {
    setActionLoading(campaignId);
    try {
      const res = await fetch("/api/meta/campaign/activate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ campaignId }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        toast.success(`"${campaignName}" aktiviert`);
        await fetchCampaigns();
      } else {
        toast.error(data.error || "Aktivierung fehlgeschlagen");
      }
    } catch {
      toast.error("Netzwerkfehler");
    } finally {
      setActionLoading(null);
    }
  }

  async function handlePause(campaignId: string, campaignName: string) {
    setActionLoading(campaignId);
    try {
      const res = await fetch("/api/meta/campaign/pause", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ campaignId }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        toast.success(`"${campaignName}" pausiert`);
        await fetchCampaigns();
      } else {
        toast.error(data.error || "Pausierung fehlgeschlagen");
      }
    } catch {
      toast.error("Netzwerkfehler");
    } finally {
      setActionLoading(null);
    }
  }

  function openDetail(campaign: CampaignLifecycleItem) {
    // CampaignLifecycleItem is a superset of CampaignDetailData — safe to pass
    const detailData: CampaignDetailData = {
      id: campaign.id,
      name: campaign.name,
      status: campaign.status,
      objective: campaign.objective,
      metaCampaignId: campaign.metaCampaignId,
      funnelStage: campaign.funnelStage,
      phase: campaign.phase,
      daysSinceLaunch: campaign.daysSinceLaunch,
      monthlyBudget: campaign.monthlyBudget,
      dailyBudget: campaign.dailyBudget,
      bidStrategy: campaign.bidStrategy,
      spend7d: campaign.spend7d,
      roas7d: campaign.roas7d,
      cpa7d: campaign.cpa7d,
      conversions7d: campaign.conversions7d,
      impressions7d: campaign.impressions7d,
      adSets: campaign.adSets,
      lastIntelligence: campaign.lastIntelligence,
      createdAt: campaign.createdAt,
    };
    setDetailCampaign(detailData);
    setDetailOpen(true);
  }

  // ── Stats ──

  const totalSpend7d = campaigns.reduce((sum, c) => sum + c.spend7d, 0);
  const activeCampaigns = campaigns.filter((c) => c.status === "PUBLISHED").length;
  const pausedCampaigns = campaigns.filter((c) => c.status === "PAUSED").length;
  const deployedCampaigns = campaigns.filter((c) => c.status === "DEPLOYED").length;
  const avgRoas = campaigns.filter((c) => c.roas7d > 0).length > 0
    ? campaigns.reduce((sum, c) => sum + c.roas7d, 0) / campaigns.filter((c) => c.roas7d > 0).length
    : 0;

  // Filter campaigns
  const filteredCampaigns = statusFilter === "all"
    ? campaigns
    : campaigns.filter((c) => c.status === statusFilter);

  // ── Render ──

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
      </div>
    );
  }

  if (campaigns.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-50 border border-slate-100">
          <Inbox className="h-6 w-6 text-slate-400" />
        </div>
        <h3 className="mt-4 text-[15px] font-semibold text-slate-900">
          Noch keine Kampagnen
        </h3>
        <p className="mt-1.5 max-w-[300px] text-[13px] text-slate-500 leading-relaxed">
          Sobald ein Creative auf Meta deployed wird, erscheinen die Kampagnen hier mit voller Steuerung.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* ── Summary KPIs ── */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <SummaryCard
          icon={Rocket}
          label="Aktiv"
          value={String(activeCampaigns)}
          accent="emerald"
        />
        <SummaryCard
          icon={Wallet}
          label="7d Spend"
          value={totalSpend7d > 0 ? `${totalSpend7d.toFixed(0)}€` : "—"}
          accent="indigo"
        />
        <SummaryCard
          icon={TrendingUp}
          label="Ø ROAS"
          value={avgRoas > 0 ? `${avgRoas.toFixed(1)}x` : "—"}
          accent="violet"
        />
        <SummaryCard
          icon={Target}
          label="Gesamt"
          value={String(campaigns.length)}
          sub={[
            pausedCampaigns > 0 ? `${pausedCampaigns} pausiert` : null,
            deployedCampaigns > 0 ? `${deployedCampaigns} bereit` : null,
          ].filter(Boolean).join(", ") || "Alle aktiv"}
          accent="slate"
        />
      </div>

      {/* ── Status Filter Pills ── */}
      <div className="flex items-center gap-2">
        <span className="text-[12px] font-medium text-slate-400 uppercase tracking-wider mr-1">
          Filter:
        </span>
        {[
          { key: "all", label: "Alle", count: campaigns.length },
          { key: "PUBLISHED", label: "Aktiv", count: activeCampaigns },
          { key: "DEPLOYED", label: "Bereit", count: deployedCampaigns },
          { key: "PAUSED", label: "Pausiert", count: pausedCampaigns },
        ].map((f) => (
          <button
            key={f.key}
            onClick={() => setStatusFilter(f.key)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium transition-colors",
              statusFilter === f.key
                ? "bg-slate-900 text-white"
                : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
            )}
          >
            {f.label}
            {f.count > 0 && (
              <span className={cn(
                "inline-flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[10px] font-bold",
                statusFilter === f.key
                  ? "bg-white/20 text-white"
                  : "bg-slate-100 text-slate-500"
              )}>
                {f.count}
              </span>
            )}
          </button>
        ))}

        <button
          onClick={() => { setLoading(true); fetchCampaigns(); }}
          className="ml-auto flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium text-slate-400 hover:text-slate-600 transition-colors"
        >
          <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
          Aktualisieren
        </button>
      </div>

      {/* ── Campaign Cards ── */}
      <div className="space-y-3">
        {filteredCampaigns.map((campaign) => (
          <CampaignCard
            key={campaign.id}
            campaign={campaign}
            isExpanded={expandedCampaign === campaign.id}
            isActionLoading={actionLoading === campaign.id}
            onToggleExpand={() =>
              setExpandedCampaign(expandedCampaign === campaign.id ? null : campaign.id)
            }
            onActivate={() => handleActivate(campaign.id, campaign.name)}
            onPause={() => handlePause(campaign.id, campaign.name)}
            onOpenDetail={() => openDetail(campaign)}
          />
        ))}
      </div>

      {filteredCampaigns.length === 0 && (
        <div className="flex items-center justify-center py-12 text-[13px] text-slate-400">
          Keine Kampagnen mit diesem Status
        </div>
      )}

      {/* Detail Modal */}
      <CampaignDetailModal
        campaign={detailCampaign}
        open={detailOpen}
        onOpenChange={setDetailOpen}
        clientName={clientName}
        clientLogo={clientLogo}
        clientWebsite={clientWebsite}
        onCampaignActivated={() => fetchCampaigns()}
        onCampaignPaused={() => fetchCampaigns()}
      />
    </div>
  );
}

// ── Summary Card ──

function SummaryCard({ icon: Icon, label, value, sub, accent }: {
  icon: typeof Rocket;
  label: string;
  value: string;
  sub?: string;
  accent: string;
}) {
  const accents: Record<string, string> = {
    emerald: "bg-emerald-50 text-emerald-600",
    indigo: "bg-indigo-50 text-indigo-600",
    violet: "bg-violet-50 text-violet-600",
    slate: "bg-slate-50 text-slate-600",
  };

  return (
    <div className="rounded-xl border border-slate-100 bg-white p-4">
      <div className="flex items-center gap-2 mb-2">
        <div className={cn("flex h-7 w-7 items-center justify-center rounded-lg", accents[accent])}>
          <Icon className="h-3.5 w-3.5" />
        </div>
        <span className="text-[11px] font-medium text-slate-400 uppercase tracking-wider">
          {label}
        </span>
      </div>
      <p className="text-[20px] font-bold text-slate-900">{value}</p>
      {sub && <p className="text-[11px] text-slate-500 mt-0.5">{sub}</p>}
    </div>
  );
}

// ── Campaign Card ──

function CampaignCard({
  campaign,
  isExpanded,
  isActionLoading,
  onToggleExpand,
  onActivate,
  onPause,
  onOpenDetail,
}: {
  campaign: CampaignLifecycleItem;
  isExpanded: boolean;
  isActionLoading: boolean;
  onToggleExpand: () => void;
  onActivate: () => void;
  onPause: () => void;
  onOpenDetail: () => void;
}) {
  const status = STATUS_CONFIG[campaign.status] || STATUS_CONFIG.DRAFT;
  const phase = PHASE_CONFIG[campaign.phase] || PHASE_CONFIG.learning;
  const PhaseIcon = phase.icon;
  const funnel = campaign.funnelStage ? FUNNEL_CONFIG[campaign.funnelStage] : null;
  const totalAds = campaign.adSets.reduce((sum, as_) => sum + as_.adCount, 0);
  const isDeployed = campaign.status === "DEPLOYED";
  const isPublished = campaign.status === "PUBLISHED";
  const isPaused = campaign.status === "PAUSED";

  return (
    <div className={cn(
      "rounded-2xl border bg-white transition-all",
      isDeployed ? "border-orange-200" : isPublished ? "border-emerald-100" : "border-slate-100",
      isExpanded && "shadow-[0_4px_20px_rgba(0,0,0,0.06)]",
    )}>
      {/* Card Header */}
      <div className="flex items-center gap-3 px-5 py-4">
        {/* Status Dot */}
        <span className={cn("h-2.5 w-2.5 shrink-0 rounded-full", status.dotColor)} />

        {/* Campaign Info */}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <button
              onClick={onOpenDetail}
              className="text-[14px] font-semibold text-slate-900 truncate hover:text-indigo-600 transition-colors"
            >
              {campaign.name}
            </button>
          </div>
          <div className="flex items-center gap-2 mt-0.5 flex-wrap">
            <span className={cn("inline-flex items-center rounded-md px-1.5 py-0.5 text-[11px] font-medium", status.bgColor, status.textColor)}>
              {status.label}
            </span>
            <span className="text-[11px] text-slate-400">
              {OBJECTIVE_LABELS[campaign.objective] || campaign.objective}
            </span>
            {funnel && (
              <span className={cn("inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-semibold", funnel.color)}>
                {funnel.shortLabel}
              </span>
            )}
            <span className="flex items-center gap-1 text-[11px] text-slate-400">
              <PhaseIcon className={cn("h-3 w-3", phase.color)} />
              {phase.label}
            </span>
          </div>
        </div>

        {/* Mini KPIs */}
        <div className="hidden sm:flex items-center gap-4">
          {campaign.spend7d > 0 && (
            <>
              <MiniKpi icon={Wallet} label="Spend" value={`${campaign.spend7d.toFixed(0)}€`} />
              <MiniKpi icon={TrendingUp} label="ROAS" value={`${campaign.roas7d.toFixed(1)}x`} />
              {campaign.conversions7d > 0 && (
                <MiniKpi icon={ShoppingCart} label="Conv." value={String(campaign.conversions7d)} />
              )}
            </>
          )}
          <MiniKpi icon={Layers} label="Ads" value={String(totalAds)} />
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2">
          {isDeployed && (
            <button
              onClick={onActivate}
              disabled={isActionLoading}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[12px] font-semibold text-white transition-all",
                "bg-gradient-to-r from-orange-500 to-orange-600 hover:from-orange-600 hover:to-orange-700",
                "shadow-[0_2px_8px_rgba(249,115,22,0.25)] active:scale-95",
                "disabled:opacity-50 disabled:cursor-not-allowed",
              )}
            >
              {isActionLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Rocket className="h-3.5 w-3.5" />
              )}
              Aktivieren
            </button>
          )}

          {isPublished && (
            <button
              onClick={onPause}
              disabled={isActionLoading}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[12px] font-semibold transition-all",
                "bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100",
                "active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed",
              )}
            >
              {isActionLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Pause className="h-3.5 w-3.5" />
              )}
              Pausieren
            </button>
          )}

          {isPaused && (
            <button
              onClick={onActivate}
              disabled={isActionLoading}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[12px] font-semibold text-white transition-all",
                "bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-600 hover:to-emerald-700",
                "shadow-[0_2px_8px_rgba(16,185,129,0.25)] active:scale-95",
                "disabled:opacity-50 disabled:cursor-not-allowed",
              )}
            >
              {isActionLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              Aktivieren
            </button>
          )}

          {/* Expand Toggle */}
          <button
            onClick={onToggleExpand}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-50 hover:text-slate-600 transition-colors"
          >
            {isExpanded ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      {/* Expanded Content */}
      {isExpanded && (
        <div className="border-t border-slate-100 px-5 pb-5 pt-4 space-y-4">
          {/* Performance Grid */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
            <PerfCell label="7d Spend" value={`${campaign.spend7d.toFixed(2)}€`} />
            <PerfCell label="ROAS" value={campaign.roas7d > 0 ? `${campaign.roas7d.toFixed(2)}x` : "—"} />
            <PerfCell label="CPA" value={campaign.cpa7d > 0 ? `${campaign.cpa7d.toFixed(2)}€` : "—"} />
            <PerfCell label="Conversions" value={String(campaign.conversions7d)} />
            <PerfCell label="Impressions" value={campaign.impressions7d > 1000 ? `${(campaign.impressions7d / 1000).toFixed(1)}k` : String(campaign.impressions7d)} />
          </div>

          {/* Budget & Targeting Row */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-3">
              <div className="flex items-center gap-1.5 mb-1.5">
                <Wallet className="h-3.5 w-3.5 text-slate-400" />
                <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Budget</span>
              </div>
              <p className="text-[14px] font-bold text-slate-900">
                {campaign.dailyBudget.toFixed(2)}€<span className="text-[11px] font-normal text-slate-500">/Tag</span>
              </p>
              <p className="text-[11px] text-slate-500">
                {campaign.monthlyBudget.toFixed(0)}€/Monat · {campaign.bidStrategy || "LOWEST_COST"}
              </p>
            </div>

            <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-3">
              <div className="flex items-center gap-1.5 mb-1.5">
                <Target className="h-3.5 w-3.5 text-slate-400" />
                <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Struktur</span>
              </div>
              <p className="text-[14px] font-bold text-slate-900">
                {campaign.adSets.length} Ad Set{campaign.adSets.length !== 1 ? "s" : ""}
              </p>
              <p className="text-[11px] text-slate-500">
                {totalAds} Ad{totalAds !== 1 ? "s" : ""} · Tag {campaign.daysSinceLaunch}
              </p>
            </div>
          </div>

          {/* Ad Sets Breakdown */}
          {campaign.adSets.length > 0 && (
            <div>
              <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-2">Ad Sets</p>
              <div className="space-y-1.5">
                {campaign.adSets.map((adSet) => (
                  <div
                    key={adSet.id}
                    className="flex items-center justify-between rounded-lg border border-slate-100 bg-white px-3 py-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Layers className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                      <span className="text-[12px] font-medium text-slate-700 truncate">
                        {adSet.name}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-slate-400">
                        {adSet.adCount} Ad{adSet.adCount !== 1 ? "s" : ""}
                      </span>
                      {adSet.metaAdSetId && (
                        <span className="inline-flex h-4 items-center rounded bg-indigo-50 px-1 text-[9px] font-bold text-indigo-600">
                          META
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Intelligence Reasoning */}
          {campaign.lastIntelligence?.reasoning && (
            <div className="rounded-xl border border-indigo-100 bg-gradient-to-br from-indigo-50/50 to-white p-4">
              <div className="flex items-center gap-2 mb-2">
                <Brain className="h-4 w-4 text-indigo-600" />
                <p className="text-[12px] font-semibold text-slate-700">Campaign Intelligence</p>
              </div>
              <p className="text-[12px] leading-relaxed text-slate-600">
                {campaign.lastIntelligence.reasoning}
              </p>
            </div>
          )}

          {/* Recent Brain Actions */}
          {campaign.recentActions.length > 0 && (
            <div>
              <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-2">
                Letzte Brain-Aktionen
              </p>
              <div className="space-y-1.5">
                {campaign.recentActions.slice(0, 5).map((action) => (
                  <div
                    key={action.id}
                    className="flex items-center gap-2.5 rounded-lg border border-slate-100 bg-white px-3 py-2"
                  >
                    <ActionStatusIcon status={action.status} />
                    <div className="min-w-0 flex-1">
                      <p className="text-[12px] font-medium text-slate-700 truncate">
                        {ACTION_LABELS[action.actionType] || action.actionType}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {action.reasoning}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className={cn("text-[10px] font-semibold", RISK_COLORS[action.riskLevel] || "text-slate-500")}>
                        {action.riskLevel}
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {formatTimeAgo(action.createdAt)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* View Full Detail Button */}
          <button
            onClick={onOpenDetail}
            className="flex items-center gap-1.5 text-[12px] font-medium text-indigo-600 hover:text-indigo-700 transition-colors"
          >
            <Eye className="h-3.5 w-3.5" />
            Vollständige Details & Ads anzeigen
          </button>
        </div>
      )}
    </div>
  );
}

// ── Sub-components ──

function MiniKpi({ icon: Icon, label, value }: {
  icon: typeof Wallet;
  label: string;
  value: string;
}) {
  return (
    <div className="text-center">
      <p className="text-[10px] text-slate-400 uppercase tracking-wider">{label}</p>
      <p className="text-[13px] font-bold text-slate-800">{value}</p>
    </div>
  );
}

function PerfCell({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-slate-100 bg-white p-2.5 text-center">
      <p className="text-[10px] text-slate-400 uppercase tracking-wider">{label}</p>
      <p className="text-[14px] font-bold text-slate-900 mt-0.5">{value}</p>
    </div>
  );
}

function ActionStatusIcon({ status }: { status: string }) {
  if (status === "EXECUTED") return <CheckCircle className="h-3.5 w-3.5 text-emerald-500 shrink-0" />;
  if (status === "FAILED") return <AlertTriangle className="h-3.5 w-3.5 text-red-500 shrink-0" />;
  if (status === "PENDING" || status === "APPROVED") return <Clock className="h-3.5 w-3.5 text-amber-500 shrink-0" />;
  return <Zap className="h-3.5 w-3.5 text-slate-400 shrink-0" />;
}

function formatTimeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return "Gerade eben";
  if (mins < 60) return `vor ${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `vor ${hours}h`;
  const days = Math.floor(hours / 24);
  return `vor ${days}d`;
}
