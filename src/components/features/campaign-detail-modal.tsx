"use client";

import { useState } from "react";
import {
  Rocket,
  Target,
  Wallet,
  MapPin,
  Users,
  Brain,
  Loader2,
  CheckCircle,
  ChevronDown,
  ChevronUp,
  Zap,
  TrendingUp,
  BookOpen,
  BarChart3,
  Pause,
  Play,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { MetaAdPreview } from "@/components/ui/meta-ad-preview";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

// ── Types ──

interface CampaignCreative {
  id: string;
  headline: string | null;
  primaryText: string | null;
  imageUrl: string | null;
  callToAction: string | null;
  status: string;
  metaAdId: string | null;
}

interface CampaignAdSet {
  id: string;
  name: string;
  metaAdSetId: string | null;
  adCount: number;
  creatives: CampaignCreative[];
}

interface CampaignIntelligence {
  reasoning: string;
  objective: string;
  targeting: Record<string, unknown>;
  campaignType: string;
  bidStrategy: string;
  createdAt: string;
}

export interface CampaignDetailData {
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
  adSets: CampaignAdSet[];
  lastIntelligence: CampaignIntelligence | null;
  createdAt: string;
}

interface CampaignDetailModalProps {
  campaign: CampaignDetailData | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  clientName: string;
  clientLogo?: string | null;
  clientWebsite?: string | null;
  onCampaignActivated?: () => void;
  onCampaignPaused?: () => void;
}

// ── Labels ──

const OBJECTIVE_LABELS: Record<string, string> = {
  OUTCOME_AWARENESS: "Reichweite",
  OUTCOME_TRAFFIC: "Traffic",
  OUTCOME_ENGAGEMENT: "Interaktion",
  OUTCOME_LEADS: "Leads",
  OUTCOME_SALES: "Conversions",
};

const FUNNEL_LABELS: Record<string, { label: string; color: string }> = {
  TOFU: { label: "Top of Funnel", color: "bg-blue-50 text-blue-700" },
  MOFU: { label: "Mid of Funnel", color: "bg-violet-50 text-violet-700" },
  BOFU: { label: "Bottom of Funnel", color: "bg-emerald-50 text-emerald-700" },
};

const BID_LABELS: Record<string, string> = {
  LOWEST_COST: "Niedrigste Kosten",
  COST_CAP: "Kosten-Limit",
  BID_CAP: "Gebots-Limit",
};

const PHASE_CONFIG: Record<string, { label: string; icon: typeof BookOpen; bgColor: string; iconColor: string }> = {
  learning: { label: "Lernphase", icon: BookOpen, bgColor: "bg-blue-50", iconColor: "text-blue-600" },
  optimizing: { label: "Optimierung", icon: Zap, bgColor: "bg-amber-50", iconColor: "text-amber-600" },
  scaling: { label: "Skalierung", icon: TrendingUp, bgColor: "bg-emerald-50", iconColor: "text-emerald-600" },
};

const STATUS_CONFIG: Record<string, { label: string; className: string }> = {
  DEPLOYED: { label: "Bereit zur Aktivierung", className: "bg-orange-50 text-orange-700 border-orange-200" },
  PUBLISHED: { label: "Aktiv", className: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  PAUSED: { label: "Pausiert", className: "bg-amber-50 text-amber-700 border-amber-200" },
  PLANNED: { label: "Geplant", className: "bg-slate-50 text-slate-600 border-slate-200" },
  DRAFT: { label: "Entwurf", className: "bg-slate-50 text-slate-500 border-slate-200" },
};

// ── Component ──

export function CampaignDetailModal({
  campaign,
  open,
  onOpenChange,
  clientName,
  clientLogo,
  clientWebsite,
  onCampaignActivated,
  onCampaignPaused,
}: CampaignDetailModalProps) {
  const [activating, setActivating] = useState(false);
  const [pausing, setPausing] = useState(false);
  const [intelligenceOpen, setIntelligenceOpen] = useState(false);

  if (!campaign) return null;

  const statusConf = STATUS_CONFIG[campaign.status] || STATUS_CONFIG.DRAFT;
  const phaseConf = PHASE_CONFIG[campaign.phase] || PHASE_CONFIG.learning;
  const PhaseIcon = phaseConf.icon;
  const funnelConf = campaign.funnelStage ? FUNNEL_LABELS[campaign.funnelStage] : null;
  const totalAds = campaign.adSets.reduce((sum, as) => sum + as.adCount, 0);
  const allCreatives = campaign.adSets.flatMap((as) => as.creatives);
  const isDeployed = campaign.status === "DEPLOYED";
  const isPublished = campaign.status === "PUBLISHED";
  const isPaused = campaign.status === "PAUSED";
  const targeting = campaign.lastIntelligence?.targeting;

  async function handleActivate() {
    setActivating(true);
    try {
      const res = await fetch("/api/meta/campaign/activate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ campaignId: campaign!.id }),
      });
      const data = await res.json();

      if (res.ok && data.success) {
        toast.success(`Kampagne "${campaign!.name}" aktiviert!`);
        onOpenChange(false);
        onCampaignActivated?.();
      } else {
        toast.error(data.error || "Aktivierung fehlgeschlagen");
      }
    } catch {
      toast.error("Netzwerkfehler bei Aktivierung");
    } finally {
      setActivating(false);
    }
  }

  async function handlePause() {
    setPausing(true);
    try {
      const res = await fetch("/api/meta/campaign/pause", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ campaignId: campaign!.id }),
      });
      const data = await res.json();

      if (res.ok && data.success) {
        toast.success(`Kampagne "${campaign!.name}" pausiert`);
        onOpenChange(false);
        onCampaignPaused?.();
      } else {
        toast.error(data.error || "Pausierung fehlgeschlagen");
      }
    } catch {
      toast.error("Netzwerkfehler bei Pausierung");
    } finally {
      setPausing(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className={cn("flex h-10 w-10 items-center justify-center rounded-xl", phaseConf.bgColor)}>
                <PhaseIcon className={cn("h-5 w-5", phaseConf.iconColor)} />
              </div>
              <div className="min-w-0">
                <DialogTitle className="text-base font-semibold text-slate-900 truncate">
                  {campaign.name}
                </DialogTitle>
                <p className="text-[13px] text-slate-500">
                  {OBJECTIVE_LABELS[campaign.objective] || campaign.objective}
                  {funnelConf && <> · {funnelConf.label}</>}
                  {" · "}{totalAds} Ad{totalAds !== 1 ? "s" : ""}
                </p>
              </div>
            </div>
            <span className={cn("shrink-0 inline-flex items-center rounded-lg border px-2.5 py-1 text-[12px] font-semibold", statusConf.className)}>
              {statusConf.label}
            </span>
          </div>
        </DialogHeader>

        <div className="space-y-5 mt-2">
          {/* ── KPI Grid ── */}
          <div className="grid grid-cols-4 gap-3">
            <KpiCard icon={Wallet} label="Budget" value={`${campaign.monthlyBudget}€`} sub={`${campaign.dailyBudget}€/Tag`} />
            <KpiCard icon={Target} label="Bidding" value={BID_LABELS[campaign.bidStrategy || ""] || campaign.bidStrategy || "—"} sub={campaign.lastIntelligence?.campaignType || "ABO"} />
            <KpiCard icon={BarChart3} label="Phase" value={phaseConf.label} sub={`Tag ${campaign.daysSinceLaunch}`} />
            <KpiCard
              icon={TrendingUp}
              label="7d Performance"
              value={campaign.spend7d > 0 ? `${campaign.roas7d}x ROAS` : "—"}
              sub={campaign.spend7d > 0 ? `${campaign.spend7d}€ Spend` : "Noch keine Daten"}
            />
          </div>

          {/* ── Targeting Summary ── */}
          {targeting && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
              <div className="flex items-center gap-2 mb-2.5">
                <MapPin className="h-4 w-4 text-slate-500" />
                <p className="text-[13px] font-semibold text-slate-700">Targeting</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {renderTargetingBadges(targeting)}
              </div>
            </div>
          )}

          {/* ── Ads Preview ── */}
          {allCreatives.length > 0 && (
            <div>
              <div className="flex items-center gap-2 mb-3">
                <Users className="h-4 w-4 text-slate-500" />
                <p className="text-[13px] font-semibold text-slate-700">
                  Werbeanzeigen ({allCreatives.length})
                </p>
              </div>
              <div className={cn(
                "grid gap-4",
                allCreatives.length === 1 ? "grid-cols-1 max-w-sm" : "grid-cols-2",
              )}>
                {allCreatives.map((creative) => (
                  <MetaAdPreview
                    key={creative.id}
                    creative={{
                      headline: creative.headline || "",
                      primaryText: creative.primaryText || "",
                      imageUrl: creative.imageUrl,
                      platform: "Facebook",
                      format: "SINGLE_IMAGE",
                      callToAction: creative.callToAction,
                    }}
                    pageName={clientName}
                    pageLogo={clientLogo}
                    fallbackWebsiteUrl={clientWebsite}
                    hideEngagement
                    className="rounded-xl border border-slate-200"
                  />
                ))}
              </div>
            </div>
          )}

          {/* ── Intelligence Reasoning (Collapsible) ── */}
          {campaign.lastIntelligence?.reasoning && (
            <button
              onClick={() => setIntelligenceOpen(!intelligenceOpen)}
              className="w-full rounded-xl border border-indigo-100 bg-gradient-to-br from-indigo-50/50 to-white p-4 text-left transition-all hover:shadow-[0_4px_16px_rgba(0,0,0,0.06)]"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Brain className="h-4 w-4 text-indigo-600" />
                  <p className="text-[13px] font-semibold text-slate-700">Campaign Intelligence</p>
                </div>
                {intelligenceOpen ? (
                  <ChevronUp className="h-4 w-4 text-slate-400" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-slate-400" />
                )}
              </div>
              {intelligenceOpen && (
                <p className="mt-3 text-[13px] leading-relaxed text-slate-600">
                  {campaign.lastIntelligence.reasoning}
                </p>
              )}
            </button>
          )}

          {/* ── Activate CTA (DEPLOYED or PAUSED) ── */}
          {(isDeployed || isPaused) && (
            <div className={cn(
              "rounded-xl border p-5",
              isPaused
                ? "border-emerald-200 bg-gradient-to-r from-emerald-50 to-white"
                : "border-orange-200 bg-gradient-to-r from-orange-50 to-white",
            )}>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-[14px] font-semibold text-slate-900">
                    {isPaused ? "Kampagne wieder aktivieren" : "Kampagne auf Meta aktivieren"}
                  </p>
                  <p className="text-[13px] text-slate-500 mt-0.5">
                    {isPaused
                      ? "Die Kampagne ist pausiert. Klicke um die Auslieferung fortzusetzen."
                      : "Ad Sets und Ads sind bereit — nur die Kampagne muss noch aktiviert werden."}
                  </p>
                </div>
                <button
                  onClick={handleActivate}
                  disabled={activating}
                  className={cn(
                    "inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-[13px] font-semibold transition-all",
                    isPaused
                      ? "bg-gradient-to-r from-emerald-500 to-emerald-600 text-white hover:from-emerald-600 hover:to-emerald-700 shadow-[0_2px_8px_rgba(16,185,129,0.3)]"
                      : "bg-gradient-to-r from-orange-500 to-orange-600 text-white hover:from-orange-600 hover:to-orange-700 shadow-[0_2px_8px_rgba(249,115,22,0.3)]",
                    "active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed",
                  )}
                >
                  {activating ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : isPaused ? (
                    <Play className="h-4 w-4" />
                  ) : (
                    <Rocket className="h-4 w-4" />
                  )}
                  {isPaused ? "Wieder aktivieren" : "Jetzt aktivieren"}
                </button>
              </div>
            </div>
          )}

          {/* ── Pause CTA (PUBLISHED) ── */}
          {isPublished && (
            <div className="rounded-xl border border-amber-200 bg-gradient-to-r from-amber-50 to-white p-5">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-[14px] font-semibold text-slate-900">
                    Kampagne pausieren
                  </p>
                  <p className="text-[13px] text-slate-500 mt-0.5">
                    Die Auslieferung wird gestoppt. Du kannst jederzeit wieder aktivieren.
                  </p>
                </div>
                <button
                  onClick={handlePause}
                  disabled={pausing}
                  className={cn(
                    "inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-[13px] font-semibold transition-all",
                    "bg-gradient-to-r from-amber-500 to-amber-600 text-white",
                    "hover:from-amber-600 hover:to-amber-700 active:scale-95",
                    "shadow-[0_2px_8px_rgba(245,158,11,0.3)]",
                    "disabled:opacity-50 disabled:cursor-not-allowed",
                  )}
                >
                  {pausing ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Pause className="h-4 w-4" />
                  )}
                  Pausieren
                </button>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ── KPI Card ──

function KpiCard({ icon: Icon, label, value, sub }: {
  icon: typeof Wallet;
  label: string;
  value: string;
  sub: string;
}) {
  return (
    <div className="rounded-xl border border-slate-100 bg-white p-3">
      <div className="flex items-center gap-1.5 mb-1.5">
        <Icon className="h-3.5 w-3.5 text-slate-400" />
        <p className="text-[11px] font-medium text-slate-400 uppercase tracking-wider">{label}</p>
      </div>
      <p className="text-[15px] font-bold text-slate-900">{value}</p>
      <p className="text-[11px] text-slate-500 mt-0.5">{sub}</p>
    </div>
  );
}

// ── Targeting Badges ──

function renderTargetingBadges(targeting: Record<string, unknown>) {
  const badges: { label: string; icon?: typeof MapPin }[] = [];

  const geo = targeting.geoLocations as Record<string, unknown> | undefined;
  if (geo) {
    if (Array.isArray(geo.countries) && geo.countries.length > 0) {
      badges.push({ label: geo.countries.join(", "), icon: MapPin });
    }
    if (Array.isArray(geo.regions) && geo.regions.length > 0) {
      badges.push({ label: geo.regions.join(", ") });
    }
    if (Array.isArray(geo.cities) && geo.cities.length > 0) {
      const cityNames = geo.cities.map((c: Record<string, unknown>) => {
        const name = c.name as string || "Stadt";
        const radius = c.radius ? ` (${c.radius}km)` : "";
        return `${name}${radius}`;
      });
      badges.push({ label: cityNames.join(", ") });
    }
  }

  const ageMin = targeting.ageMin as number | undefined;
  const ageMax = targeting.ageMax as number | undefined;
  if (ageMin || ageMax) {
    badges.push({ label: `${ageMin || 18}–${ageMax || 65} Jahre`, icon: Users });
  }

  const interests = targeting.interests as Array<{ name: string }> | undefined;
  if (interests && interests.length > 0) {
    badges.push({ label: interests.map((i) => i.name).join(", ") });
  }

  const placements = targeting.placements;
  if (placements === "AUTOMATIC") {
    badges.push({ label: "Automatische Platzierungen" });
  }

  if (badges.length === 0) {
    badges.push({ label: "Broad Targeting" });
  }

  return badges.map((badge, i) => (
    <span
      key={i}
      className="inline-flex items-center gap-1 rounded-lg bg-white border border-slate-200 px-2.5 py-1 text-[12px] text-slate-600"
    >
      {badge.icon && <badge.icon className="h-3 w-3 text-slate-400" />}
      {badge.label}
    </span>
  ));
}
