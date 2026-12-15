"use client";

import type { Creative } from "./content-calendar";
import { cn } from "@/lib/utils";
import { CLIENT_PORTAL_ENABLED } from "@/config/features";

const PLATFORM_COLORS: Record<string, { bg: string; text: string; dot: string }> = {
  Instagram: { bg: "bg-pink-50", text: "text-pink-600", dot: "bg-pink-500" },
  Facebook: { bg: "bg-blue-50", text: "text-blue-600", dot: "bg-blue-500" },
  TikTok: { bg: "bg-slate-100", text: "text-slate-600", dot: "bg-slate-500" },
  LinkedIn: { bg: "bg-sky-50", text: "text-sky-600", dot: "bg-sky-500" },
};

const STATUS_LABELS: Record<string, { label: string; color: string }> = {
  GENERATING: { label: "Generiert...", color: "bg-amber-100 text-amber-700" },
  GENERATED: { label: "Erstellt", color: "bg-indigo-100 text-indigo-700" },
  APPROVED: { label: "Freigegeben", color: "bg-emerald-100 text-emerald-700" },
  REJECTED: { label: "Abgelehnt", color: "bg-red-100 text-red-700" },
};

const APPROVAL_COLORS: Record<string, { label: string; color: string; border: string; icon: string }> = {
  approved: { label: "✅ Kunde freigegeben", color: "bg-emerald-100 text-emerald-700", border: "border-emerald-200", icon: "🟢" },
  pending_client: { label: CLIENT_PORTAL_ENABLED ? "🔶 Warte auf Kunde" : "🔶 Wartet auf Freigabe", color: "bg-orange-100 text-orange-700", border: "border-orange-200", icon: "🟠" },
  changes_requested: { label: "Änderungen gewünscht", color: "bg-amber-100 text-amber-700", border: "border-amber-200", icon: "🟡" },
  overdue: { label: "Überfällig", color: "bg-red-100 text-red-700", border: "border-red-200", icon: "🔴" },
  not_requested: { label: "Entwurf", color: "bg-slate-100 text-slate-600", border: "border-slate-200", icon: "⚪" },
};

interface CalendarCreativeCardProps {
  creative: Creative;
  onClick: () => void;
  compact?: boolean;
}

export function CalendarCreativeCard({
  creative,
  onClick,
  compact = false,
}: CalendarCreativeCardProps) {
  const platform = PLATFORM_COLORS[creative.platform] ?? {
    bg: "bg-slate-100",
    text: "text-slate-600",
    dot: "bg-slate-400",
  };
  // Prefer approval status over legacy status
  const approvalInfo = creative.approvalStatus
    ? (APPROVAL_COLORS[creative.approvalStatus] ?? APPROVAL_COLORS.not_requested)
    : null;
  const status = approvalInfo || (STATUS_LABELS[creative.status] ?? {
    label: creative.status,
    color: "bg-slate-100 text-slate-600",
  });

  if (compact) {
    return (
      <button
        onClick={onClick}
        className={cn(
          "flex w-full items-center gap-1 rounded px-1.5 py-0.5 text-left transition-colors hover:opacity-80",
          platform.bg
        )}
      >
        <span className={cn("size-1.5 shrink-0 rounded-full", platform.dot)} />
        <span className={cn("truncate text-[10px] font-medium", platform.text)}>
          {creative.platform}
        </span>
      </button>
    );
  }

  return (
    <button
      onClick={onClick}
      className="flex w-full items-start gap-3 rounded-lg border border-slate-100 bg-white p-3 text-left transition-all hover:border-slate-200 hover:shadow-sm"
    >
      {/* Plattform-Dot */}
      <span className={cn("mt-1 size-2 shrink-0 rounded-full", platform.dot)} />

      <div className="min-w-0 flex-1">
        {/* Plattform-Badge + Format */}
        <div className="mb-1 flex items-center gap-2">
          <span
            className={cn(
              "inline-flex rounded-md px-1.5 py-0.5 text-[10px] font-semibold",
              platform.bg,
              platform.text
            )}
          >
            {creative.platform}
          </span>
          <span className="text-[10px] text-slate-400">{creative.format}</span>
        </div>

        {/* Headline */}
        <p className="truncate text-sm font-medium text-slate-800">
          {creative.headline}
        </p>

        {/* Status-Badge — 3 Ebenen sichtbar */}
        <div className="mt-1.5 flex items-center gap-1.5">
          <span
            className={cn(
              "inline-flex rounded-md px-1.5 py-0.5 text-[10px] font-medium",
              status.color
            )}
          >
            {status.label}
          </span>
          {creative.approvalStatus === "approved" && (
            <span className="text-[9px] text-emerald-600 font-semibold">Bereit für Meta</span>
          )}
        </div>
      </div>
    </button>
  );
}
