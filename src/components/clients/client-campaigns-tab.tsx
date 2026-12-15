"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { ShieldCheck, Gauge } from "lucide-react";
import { ClientApprovalTab } from "@/components/clients/client-approval-tab";
import { CampaignControlPanel } from "@/components/clients/campaign-control-panel";

interface ClientCampaignsTabProps {
  clientId: string;
  clientName: string;
  clientLogo?: string | null;
  clientWebsite?: string | null;
}

type SubTab = "steuerung" | "freigaben";

const SUB_TABS: { key: SubTab; label: string; icon: typeof Gauge }[] = [
  { key: "steuerung", label: "Steuerung", icon: Gauge },
  { key: "freigaben", label: "Freigaben", icon: ShieldCheck },
];

export function ClientCampaignsTab({
  clientId,
  clientName,
  clientLogo,
  clientWebsite,
}: ClientCampaignsTabProps) {
  const [activeSubTab, setActiveSubTab] = useState<SubTab>("steuerung");

  return (
    <div className="space-y-5">
      {/* Sub-tab Navigation */}
      <div className="flex items-center gap-1 rounded-xl border border-slate-100 bg-white p-1">
        {SUB_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeSubTab === tab.key;
          return (
            <button
              key={tab.key}
              onClick={() => setActiveSubTab(tab.key)}
              className={cn(
                "flex items-center gap-2 rounded-lg px-4 py-2.5 text-[13px] font-medium transition-all",
                isActive
                  ? "bg-slate-900 text-white shadow-sm"
                  : "text-slate-500 hover:bg-slate-50 hover:text-slate-700"
              )}
            >
              <Icon className={cn("h-4 w-4", isActive ? "text-white" : "text-slate-400")} />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Sub-tab Content */}
      {activeSubTab === "steuerung" && (
        <CampaignControlPanel
          clientId={clientId}
          clientName={clientName}
          clientLogo={clientLogo}
          clientWebsite={clientWebsite}
        />
      )}

      {activeSubTab === "freigaben" && (
        <ClientApprovalTab clientId={clientId} />
      )}
    </div>
  );
}
