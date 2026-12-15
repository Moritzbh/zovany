"use client";

import { useState } from "react";
import { ChevronRight, AlertTriangle, Rocket, Loader2, CheckCircle, Zap } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

// --- Types ---

export interface PipelineCreative {
  id: string;
  headline: string;
  platform: string;
  imageUrl: string | null;
  scheduledDate: string;
  approvalStatus: string;
}

export interface PipelineCampaign {
  id: string;
  name: string;
  status: string;
  metaCampaignId: string | null;
  objective: string;
  budget: number;
  funnelStage: string | null;
  adSetCount: number;
  adCount: number;
  createdAt: string;
}

export interface PipelineData {
  stages: {
    planned: { count: number; creatives: PipelineCreative[] };
    pending_client: { count: number; creatives: PipelineCreative[] };
    approved: { count: number; creatives: PipelineCreative[] };
  };
  campaigns: {
    deployed: { count: number; campaigns: PipelineCampaign[] };
    active: { count: number; campaigns: PipelineCampaign[] };
  };
  overdue: { count: number; creatives: PipelineCreative[] };
  totalScheduled: number;
}

export interface PublishingPipelineProps {
  data: PipelineData | null;
  loading: boolean;
  activeStage: string | null;
  onStageClick: (stage: string | null) => void;
  onCampaignActivated?: () => void;
  onCampaignClick?: (campaignId: string) => void;
}

// --- Stage config ---

const CREATIVE_STAGES = [
  { key: "planned", label: "Geplant", dotColor: "bg-slate-400", barColor: "bg-slate-400" },
  { key: "pending_client", label: "Warte auf Freigabe", dotColor: "bg-orange-500", barColor: "bg-orange-500" },
  { key: "approved", label: "Freigegeben", dotColor: "bg-emerald-500", barColor: "bg-emerald-500" },
] as const;

// --- Component ---

export function PublishingPipeline({
  data,
  loading,
  activeStage,
  onStageClick,
  onCampaignActivated,
  onCampaignClick,
}: PublishingPipelineProps) {
  if (loading) {
    return <PipelineSkeleton />;
  }

  if (!data) return null;

  const total = data.totalScheduled || 1;
  const deployedCount = data.campaigns?.deployed?.count || 0;
  const activeCount = data.campaigns?.active?.count || 0;

  return (
    <div className="space-y-4">
      {/* Creative Pipeline row */}
      <div className="flex items-center gap-2">
        {CREATIVE_STAGES.map((stage, idx) => {
          const stageData = data.stages[stage.key as keyof PipelineData["stages"]];
          const isActive = activeStage === stage.key;
          const progress = total > 0 ? (stageData.count / total) * 100 : 0;

          return (
            <div key={stage.key} className="flex items-center gap-2 flex-1 min-w-0">
              {/* Stage card */}
              <button
                onClick={() => onStageClick(isActive ? null : stage.key)}
                className={cn(
                  "flex-1 min-w-0 rounded-xl border bg-white p-4 transition-all duration-200",
                  "hover:shadow-[0_8px_32px_rgba(0,0,0,0.08)]",
                  isActive
                    ? "border-indigo-600 ring-2 ring-indigo-600/20 shadow-[0_8px_32px_rgba(0,0,0,0.08)]"
                    : "border-slate-200 shadow-[0_1px_3px_rgba(0,0,0,0.04)]"
                )}
              >
                {/* Dot */}
                <div className={cn("h-2.5 w-2.5 rounded-full mb-2.5", stage.dotColor)} />

                {/* Label */}
                <p className="text-[13px] text-slate-500 font-medium truncate mb-1">
                  {stage.label}
                </p>

                {/* Count */}
                <p className="text-xl font-bold text-slate-900 mb-3">
                  {stageData.count}
                </p>

                {/* Progress bar */}
                <div className="h-1 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className={cn("h-full rounded-full transition-all duration-500", stage.barColor)}
                    style={{ width: `${Math.min(progress, 100)}%` }}
                  />
                </div>
              </button>

              {/* Arrow between stages */}
              {idx < CREATIVE_STAGES.length - 1 && (
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
              )}
            </div>
          );
        })}
      </div>

      {/* Campaign Status Section — Deployed + Active */}
      {(deployedCount > 0 || activeCount > 0) && (
        <div className="grid grid-cols-2 gap-3">
          {/* Deployed = On Meta, paused, ready to activate */}
          {deployedCount > 0 && (
            <DeployedCampaignCard
              campaigns={data.campaigns.deployed.campaigns}
              onCampaignActivated={onCampaignActivated}
              onCampaignClick={onCampaignClick}
            />
          )}

          {/* Active = Live on Meta */}
          {activeCount > 0 && (
            <div className="rounded-xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-white p-4">
              <div className="flex items-center gap-2 mb-2">
                <div className="h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse" />
                <p className="text-[13px] text-emerald-700 font-semibold">
                  Live auf Meta
                </p>
              </div>
              <p className="text-2xl font-bold text-slate-900 mb-1">
                {activeCount}
              </p>
              <p className="text-[12px] text-slate-500">
                {activeCount === 1 ? "Kampagne" : "Kampagnen"} aktiv
              </p>
            </div>
          )}
        </div>
      )}

      {/* Overdue banner */}
      {data.overdue.count > 0 && (
        <div className="flex items-center gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>
            {data.overdue.count} Creative{data.overdue.count > 1 ? "s" : ""} überfällig
            — Freigabe ausstehend!
          </span>
        </div>
      )}
    </div>
  );
}

// --- Deployed Campaign Card with Activate Button ---

function DeployedCampaignCard({
  campaigns,
  onCampaignActivated,
  onCampaignClick,
}: {
  campaigns: PipelineCampaign[];
  onCampaignActivated?: () => void;
  onCampaignClick?: (campaignId: string) => void;
}) {
  const [activatingId, setActivatingId] = useState<string | null>(null);
  const [bulkActivating, setBulkActivating] = useState(false);

  async function handleActivate(campaign: PipelineCampaign) {
    setActivatingId(campaign.id);
    try {
      const res = await fetch("/api/meta/campaign/activate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ campaignId: campaign.id }),
      });
      const data = await res.json();

      if (res.ok && data.success) {
        toast.success(`Kampagne "${campaign.name}" aktiviert!`);
        onCampaignActivated?.();
      } else {
        toast.error(data.error || "Aktivierung fehlgeschlagen");
      }
    } catch {
      toast.error("Netzwerkfehler bei Aktivierung");
    } finally {
      setActivatingId(null);
    }
  }

  async function handleBulkActivate() {
    setBulkActivating(true);
    try {
      const res = await fetch("/api/meta/campaign/bulk-activate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ campaignIds: campaigns.map((c) => c.id) }),
      });
      const data = await res.json();

      if (res.ok) {
        if (data.activated > 0) {
          toast.success(`${data.activated} Kampagne${data.activated > 1 ? "n" : ""} aktiviert!`);
        }
        if (data.failed > 0) {
          toast.error(`${data.failed} Kampagne${data.failed > 1 ? "n" : ""} fehlgeschlagen`);
        }
        onCampaignActivated?.();
      } else {
        toast.error(data.error || "Bulk-Aktivierung fehlgeschlagen");
      }
    } catch {
      toast.error("Netzwerkfehler bei Bulk-Aktivierung");
    } finally {
      setBulkActivating(false);
    }
  }

  return (
    <div className="rounded-xl border border-orange-200 bg-gradient-to-br from-orange-50 to-white p-4">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Rocket className="h-4 w-4 text-orange-600" />
          <p className="text-[13px] text-orange-700 font-semibold">
            Bereit zur Aktivierung
          </p>
        </div>

        {campaigns.length > 1 && (
          <button
            onClick={handleBulkActivate}
            disabled={bulkActivating || activatingId !== null}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-semibold transition-all",
              "bg-orange-600 text-white hover:bg-orange-700 active:scale-95",
              "disabled:opacity-50 disabled:cursor-not-allowed"
            )}
          >
            {bulkActivating ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Zap className="h-3 w-3" />
            )}
            Alle aktivieren
          </button>
        )}
      </div>

      <div className="space-y-2.5">
        {campaigns.map((campaign) => (
          <div
            key={campaign.id}
            className="flex items-center justify-between gap-3 rounded-lg border border-slate-100 bg-white px-3 py-2.5"
          >
            <button
              onClick={() => onCampaignClick?.(campaign.id)}
              className="min-w-0 flex-1 text-left hover:opacity-80 transition-opacity"
            >
              <p className="text-[13px] font-medium text-slate-900 truncate underline decoration-slate-300 underline-offset-2">
                {campaign.name}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {campaign.funnelStage || "—"} · {campaign.adCount} Ad{campaign.adCount !== 1 ? "s" : ""} · {campaign.budget}€/Monat
              </p>
            </button>

            <button
              onClick={() => handleActivate(campaign)}
              disabled={activatingId === campaign.id || bulkActivating}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-semibold transition-all",
                "bg-orange-600 text-white hover:bg-orange-700 active:scale-95",
                "disabled:opacity-50 disabled:cursor-not-allowed"
              )}
            >
              {activatingId === campaign.id ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <CheckCircle className="h-3 w-3" />
              )}
              Aktivieren
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

// --- Skeleton ---

function PipelineSkeleton() {
  return (
    <div className="flex items-center gap-2">
      {Array.from({ length: 3 }).map((_, idx) => (
        <div key={idx} className="flex items-center gap-2 flex-1 min-w-0">
          <div className="flex-1 min-w-0 rounded-xl border border-slate-100 bg-slate-100 animate-pulse p-4">
            <div className="h-2.5 w-2.5 rounded-full bg-slate-200 mb-2.5" />
            <div className="h-3 w-20 rounded bg-slate-200 mb-1" />
            <div className="h-6 w-8 rounded bg-slate-200 mb-3" />
            <div className="h-1 w-full rounded-full bg-slate-200" />
          </div>
          {idx < 2 && <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" />}
        </div>
      ))}
    </div>
  );
}
