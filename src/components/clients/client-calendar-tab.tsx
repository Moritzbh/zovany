"use client";

import { useState, useEffect, useCallback } from "react";
import { ContentCalendar } from "@/components/calendar/content-calendar";
import { PublishingPipeline } from "@/components/calendar/publishing-pipeline";
import { UnscheduledSidebar } from "@/components/calendar/unscheduled-sidebar";
import { CampaignDetailModal } from "@/components/features/campaign-detail-modal";
import { DeploymentHistory } from "@/components/features/deployment-history";
import type { PipelineData } from "@/components/calendar/publishing-pipeline";
import type { CampaignDetailData } from "@/components/features/campaign-detail-modal";

interface ClientCalendarTabProps {
  clientId: string;
  clientName?: string;
  clientLogo?: string | null;
  clientWebsite?: string | null;
}

export function ClientCalendarTab({ clientId, clientName, clientLogo, clientWebsite }: ClientCalendarTabProps) {
  // Date is computed in useEffect to avoid hydration mismatches between
  // server-side timezone (UTC on Vercel) and client local timezone, which
  // can cause month/year boundary differences.
  const [month, setMonth] = useState<number>(() => new Date().getUTCMonth() + 1);
  const [year, setYear] = useState<number>(() => new Date().getUTCFullYear());
  useEffect(() => {
    const local = new Date();
    setMonth(local.getMonth() + 1);
    setYear(local.getFullYear());
  }, []);
  const [pipelineData, setPipelineData] = useState<PipelineData | null>(null);
  const [pipelineLoading, setPipelineLoading] = useState(true);
  const [activeStage, setActiveStage] = useState<string | null>(null);
  const [sidebarRefreshKey, setSidebarRefreshKey] = useState(0);

  // Campaign Detail Modal state
  const [lifecycleCampaigns, setLifecycleCampaigns] = useState<CampaignDetailData[]>([]);
  const [selectedCampaign, setSelectedCampaign] = useState<CampaignDetailData | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const fetchPipeline = useCallback(async () => {
    setPipelineLoading(true);
    try {
      const res = await fetch(
        `/api/clients/${clientId}/publishing-pipeline?month=${month}&year=${year}`
      );
      if (res.ok) {
        const data = await res.json();
        setPipelineData(data);
      }
    } catch {
      // ignore
    } finally {
      setPipelineLoading(false);
    }
  }, [clientId, month, year]);

  const fetchLifecycle = useCallback(async () => {
    try {
      const res = await fetch(`/api/clients/${clientId}/campaigns/lifecycle`);
      if (res.ok) {
        const data = await res.json();
        setLifecycleCampaigns(data);
      }
    } catch {
      // ignore
    }
  }, [clientId]);

  useEffect(() => {
    fetchPipeline();
    fetchLifecycle();
  }, [fetchPipeline, fetchLifecycle]);

  const handleCreativesLoaded = useCallback(() => {
    fetchPipeline();
    setSidebarRefreshKey((k) => k + 1);
  }, [fetchPipeline]);

  const handleMonthChange = useCallback((newMonth: number, newYear: number) => {
    setMonth(newMonth);
    setYear(newYear);
  }, []);

  const handleCampaignClick = useCallback((campaignId: string) => {
    const campaign = lifecycleCampaigns.find((c) => c.id === campaignId);
    if (campaign) {
      setSelectedCampaign(campaign);
      setModalOpen(true);
    }
  }, [lifecycleCampaigns]);

  const handleCampaignActivated = useCallback(() => {
    fetchPipeline();
    fetchLifecycle();
  }, [fetchPipeline, fetchLifecycle]);

  // Map pipeline stage to approvalStatus filter for the calendar
  const stageToFilter: Record<string, string> = {
    planned: "not_requested",
    pending_client: "pending_client",
    approved: "approved",
  };

  const filters: { approvalStatus?: string } = {};
  if (activeStage && stageToFilter[activeStage]) {
    filters.approvalStatus = stageToFilter[activeStage];
  }

  return (
    <div className="space-y-6">
      {/* Publishing Pipeline */}
      <PublishingPipeline
        data={pipelineData}
        loading={pipelineLoading}
        activeStage={activeStage}
        onStageClick={setActiveStage}
        onCampaignActivated={handleCampaignActivated}
        onCampaignClick={handleCampaignClick}
      />

      {/* Deployment History + Queue Status */}
      <DeploymentHistory clientId={clientId} />

      {/* Calendar + Unscheduled sidebar */}
      <div className="flex gap-6">
        <div className="flex-1 min-w-0">
          <ContentCalendar
            clientId={clientId}
            mode="publishing"
            onCreativesLoaded={handleCreativesLoaded}
            onMonthChange={handleMonthChange}
            filters={Object.keys(filters).length > 0 ? filters : undefined}
            clientName={clientName}
            clientLogo={clientLogo}
            clientWebsite={clientWebsite}
          />
        </div>
        <div className="w-72 shrink-0">
          <UnscheduledSidebar
            clientId={clientId}
            refreshKey={sidebarRefreshKey}
          />
        </div>
      </div>

      {/* Campaign Detail Modal */}
      <CampaignDetailModal
        campaign={selectedCampaign}
        open={modalOpen}
        onOpenChange={setModalOpen}
        clientName={clientName || "Kunde"}
        clientLogo={clientLogo}
        clientWebsite={clientWebsite}
        onCampaignActivated={handleCampaignActivated}
        onCampaignPaused={handleCampaignActivated}
      />
    </div>
  );
}
