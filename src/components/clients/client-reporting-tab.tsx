"use client";

import { useState, useEffect, useCallback } from "react";
import { ReportingDashboard } from "@/components/features/reporting-dashboard";
import { ReportingBrainSection } from "@/components/features/reporting-brain-section";
import { ReportingCampaignsSection } from "@/components/features/reporting-campaigns-section";
import { ReportingBudgetSection } from "@/components/features/reporting-budget-section";
import { ReportingAudiencesSection } from "@/components/features/reporting-audiences-section";
import { ReportingHypothesesSection } from "@/components/features/reporting-hypotheses-section";
import { ReportingStandupsSection } from "@/components/features/reporting-standups-section";
import { ReportingWeeklySection } from "@/components/features/reporting-weekly-section";
import { ReportingNextStepsSection } from "@/components/features/reporting-next-steps-section";
import { ActivityFeed } from "@/components/features/activity-feed";
import { AgencyNoteButton } from "@/components/features/agency-note-button";
import { AgencyNoteEditor } from "@/components/features/agency-note-editor";
import { AgencyNoteDisplay } from "@/components/features/agency-note-display";
import {
  BarChart3,
  Brain,
  Rocket,
  Banknote,
  Users,
  FlaskConical,
  Newspaper,
  CalendarCheck,
  ArrowRightCircle,
  Activity,
} from "lucide-react";

// ---------------------------------------------------------------------------
// Sub-tabs within the Auswertung section
// ---------------------------------------------------------------------------

type SubTab =
  | "performance"
  | "campaigns"
  | "budget"
  | "brain"
  | "audiences"
  | "activity"
  | "hypothesen"
  | "standups"
  | "weekly"
  | "next-steps";

const SUB_TABS: { key: SubTab; label: string; icon: typeof BarChart3 }[] = [
  { key: "performance", label: "Performance", icon: BarChart3 },
  { key: "campaigns", label: "Kampagnen", icon: Rocket },
  { key: "budget", label: "Budget", icon: Banknote },
  { key: "brain", label: "Brain", icon: Brain },
  { key: "audiences", label: "Audiences", icon: Users },
  { key: "activity", label: "Ereignisse", icon: Activity },
  { key: "hypothesen", label: "Hypothesen", icon: FlaskConical },
  { key: "standups", label: "Standups", icon: Newspaper },
  { key: "weekly", label: "Wochenberichte", icon: CalendarCheck },
  { key: "next-steps", label: "Naechste Schritte", icon: ArrowRightCircle },
];

// ---------------------------------------------------------------------------

interface ClientReportingTabProps {
  clientId: string;
  onTabChange?: (tab: string) => void;
}

export function ClientReportingTab({
  clientId,
  onTabChange,
}: ClientReportingTabProps) {
  const [activeSubTab, setActiveSubTab] = useState<SubTab>("performance");
  const [noteEditorOpen, setNoteEditorOpen] = useState(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [notes, setNotes] = useState<any[]>([]);

  const fetchNotes = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/clients/${clientId}/notes?context=REPORTING`
      );
      if (res.ok) {
        const data = await res.json();
        setNotes(data.notes ?? []);
      }
    } catch {
      // Ignore fetch errors
    }
  }, [clientId]);

  useEffect(() => {
    fetchNotes(); // eslint-disable-line react-hooks/set-state-in-effect
  }, [fetchNotes]);

  return (
    <div className="space-y-5 animate-app-fade-in">
      {/* Header row: Sub-tabs + Agency Note */}
      <div className="flex items-center justify-between gap-4">
        {/* Sub-navigation pills */}
        <div className="flex items-center gap-1 overflow-x-auto rounded-xl bg-slate-50/80 p-1">
          {SUB_TABS.map((tab) => {
            const isActive = activeSubTab === tab.key;
            return (
              <button
                key={tab.key}
                onClick={() => setActiveSubTab(tab.key)}
                className={`flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-[12px] font-medium transition-all ${
                  isActive
                    ? "bg-white text-slate-900 shadow-sm border border-slate-100"
                    : "text-slate-400 hover:text-slate-600 hover:bg-white/50"
                }`}
              >
                <tab.icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        <AgencyNoteButton
          onClick={() => setNoteEditorOpen(true)}
          noteCount={notes.length}
        />
      </div>

      <AgencyNoteEditor
        clientId={clientId}
        context="REPORTING"
        open={noteEditorOpen}
        onOpenChange={setNoteEditorOpen}
        onSaved={fetchNotes}
      />

      {/* Active sub-tab content */}
      <div>
        {activeSubTab === "performance" && (
          <ReportingDashboard clientId={clientId} />
        )}
        {activeSubTab === "campaigns" && (
          <ReportingCampaignsSection clientId={clientId} />
        )}
        {activeSubTab === "budget" && (
          <ReportingBudgetSection clientId={clientId} />
        )}
        {activeSubTab === "brain" && (
          <ReportingBrainSection clientId={clientId} />
        )}
        {activeSubTab === "audiences" && (
          <ReportingAudiencesSection clientId={clientId} />
        )}
        {activeSubTab === "activity" && (
          <ActivityFeed clientId={clientId} />
        )}
        {activeSubTab === "hypothesen" && (
          <ReportingHypothesesSection clientId={clientId} />
        )}
        {activeSubTab === "standups" && (
          <ReportingStandupsSection clientId={clientId} />
        )}
        {activeSubTab === "weekly" && (
          <ReportingWeeklySection clientId={clientId} />
        )}
        {activeSubTab === "next-steps" && (
          <ReportingNextStepsSection
            clientId={clientId}
            onNavigateToCreatives={() => onTabChange?.("creatives")}
          />
        )}
      </div>

      {/* Agency Notes */}
      {notes.length > 0 && (
        <AgencyNoteDisplay
          notes={notes}
          clientId={clientId}
          context="REPORTING"
          onNoteUpdated={fetchNotes}
        />
      )}
    </div>
  );
}
