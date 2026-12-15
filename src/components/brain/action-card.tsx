"use client";

import { useState } from "react";
import { CheckCircle2, XCircle, ChevronDown, ChevronUp } from "lucide-react";
import type { LucideIcon } from "lucide-react";

interface BrainActionData {
  id: string;
  actionType: string;
  targetType: string;
  targetId: string | null;
  targetName: string | null;
  reasoning: string;
  dataBasis: Record<string, number> | null;
  expectedEffect: string | null;
  riskLevel: string;
  confidenceScore: number;
  priority: string;
  proposedChange: Record<string, unknown> | null;
  status: string;
  autoApproved: boolean;
  createdAt: string;
}

interface ActionCardProps {
  action: BrainActionData;
  onApprove: () => void;
  onReject: () => void;
  isProcessing: boolean;
  actionIcons: Record<string, LucideIcon>;
  actionLabels: Record<string, string>;
  riskColors: Record<string, string>;
  riskLabels: Record<string, string>;
}

export function ActionCard({
  action,
  onApprove,
  onReject,
  isProcessing,
  actionIcons,
  actionLabels,
  riskColors,
  riskLabels,
}: ActionCardProps) {
  const [expanded, setExpanded] = useState(false);
  const Icon = actionIcons[action.actionType];
  const label = actionLabels[action.actionType] || action.actionType;
  const riskColor = riskColors[action.riskLevel] || riskColors.MEDIUM;
  const riskLabel = riskLabels[action.riskLevel] || action.riskLevel;

  const priorityColors: Record<string, string> = {
    HIGH: "border-l-red-400",
    MEDIUM: "border-l-amber-400",
    LOW: "border-l-slate-300",
  };

  return (
    <div className={`border-l-[3px] ${priorityColors[action.priority] || "border-l-slate-200"}`}>
      <div className="px-5 py-3">
        {/* Header */}
        <div className="flex items-start justify-between">
          <div className="flex items-start gap-3">
            {Icon && (
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-50 mt-0.5">
                <Icon className="h-4 w-4 text-slate-600" />
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-medium text-slate-900">{label}</span>
                <span className={`inline-flex items-center rounded-full border px-1.5 py-0.5 text-[10px] font-medium ${riskColor}`}>
                  {riskLabel}
                </span>
                <span className="text-[10px] text-slate-400">
                  Confidence: {action.confidenceScore}%
                </span>
              </div>
              {action.targetName && (
                <p className="text-xs text-slate-500 mt-0.5">{action.targetName}</p>
              )}
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">{action.reasoning}</p>
            </div>
          </div>

          {/* Actions */}
          <div className="flex items-center gap-1.5 ml-4 shrink-0">
            <button
              onClick={onApprove}
              disabled={isProcessing}
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100 transition-colors border border-emerald-200 disabled:opacity-50"
            >
              <CheckCircle2 className="h-3 w-3" />
              Freigeben
            </button>
            <button
              onClick={onReject}
              disabled={isProcessing}
              className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-50 transition-colors border border-slate-200 disabled:opacity-50"
            >
              <XCircle className="h-3 w-3" />
            </button>
            <button
              onClick={() => setExpanded(!expanded)}
              className="inline-flex items-center rounded-lg p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-50 transition-colors"
            >
              {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>

        {/* Expanded Details */}
        {expanded && (
          <div className="mt-3 ml-11 space-y-3">
            {/* Expected Effect */}
            {action.expectedEffect && (
              <div className="rounded-lg bg-indigo-50/50 p-3">
                <p className="text-[11px] font-medium text-indigo-600 mb-1">Erwarteter Effekt</p>
                <p className="text-xs text-slate-700">{action.expectedEffect}</p>
              </div>
            )}

            {/* Data Basis */}
            {action.dataBasis && Object.keys(action.dataBasis).length > 0 && (
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="text-[11px] font-medium text-slate-500 mb-2">Datenbasis</p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {Object.entries(action.dataBasis).map(([key, value]) => (
                    <div key={key}>
                      <p className="text-[10px] text-slate-400 uppercase">{formatMetricLabel(key)}</p>
                      <p className="text-xs font-medium text-slate-700">{formatMetricValue(key, value)}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Proposed Change */}
            {action.proposedChange && (
              <div className="rounded-lg bg-amber-50/50 p-3">
                <p className="text-[11px] font-medium text-amber-600 mb-1">Vorgeschlagene Änderung</p>
                <div className="space-y-1">
                  {Object.entries(action.proposedChange)
                    .filter(([key]) => !["targeting", "imageUrl"].includes(key))
                    .slice(0, 6)
                    .map(([key, value]) => (
                      <div key={key} className="flex justify-between text-xs">
                        <span className="text-slate-500">{key}</span>
                        <span className="text-slate-700 font-medium">{String(value).slice(0, 60)}</span>
                      </div>
                    ))}
                </div>
              </div>
            )}

            {/* Metadata */}
            <div className="flex items-center gap-4 text-[10px] text-slate-400">
              <span>Erstellt: {new Date(action.createdAt).toLocaleString("de-DE")}</span>
              <span>Target: {action.targetType}</span>
              {action.targetId && <span>ID: {action.targetId.slice(-8)}</span>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function formatMetricLabel(key: string): string {
  const labels: Record<string, string> = {
    roas: "ROAS",
    ctr: "CTR",
    cpm: "CPM",
    cpc: "CPC",
    spend: "Spend",
    impressions: "Impr.",
    clicks: "Clicks",
    frequency: "Freq.",
    thumbStopRate: "Hook Rate",
    conversions: "Conv.",
    revenue: "Revenue",
    confidence: "Confidence",
  };
  return labels[key] || key;
}

function formatMetricValue(key: string, value: number): string {
  if (key === "ctr" || key === "thumbStopRate" || key === "holdRate") {
    return `${(value * 100).toFixed(1)}%`;
  }
  if (key === "spend" || key === "revenue" || key === "cpm" || key === "cpc") {
    return `€${value.toFixed(2)}`;
  }
  if (key === "roas") {
    return value.toFixed(2);
  }
  if (key === "frequency") {
    return value.toFixed(1);
  }
  if (key === "confidence") {
    return `${value}%`;
  }
  return String(Math.round(value));
}
