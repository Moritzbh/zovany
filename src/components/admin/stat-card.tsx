import { cn } from "@/lib/utils";
import type { LucideIcon } from "lucide-react";

interface StatCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  trend?: { value: number; label: string };
  icon?: LucideIcon;
  color?: "default" | "emerald" | "amber" | "red";
}

const colorMap = {
  default: {
    bg: "bg-slate-100",
    icon: "text-slate-600",
  },
  emerald: {
    bg: "bg-emerald-50",
    icon: "text-emerald-600",
  },
  amber: {
    bg: "bg-amber-50",
    icon: "text-amber-600",
  },
  red: {
    bg: "bg-red-50",
    icon: "text-red-600",
  },
};

export function StatCard({
  title,
  value,
  subtitle,
  trend,
  icon: Icon,
  color = "default",
}: StatCardProps) {
  const colors = colorMap[color];

  return (
    <div className="rounded-xl border border-slate-200/60 bg-white p-5">
      <div className="flex items-start justify-between">
        {Icon && (
          <div
            className={cn(
              "flex h-10 w-10 items-center justify-center rounded-lg",
              colors.bg
            )}
          >
            <Icon className={cn("h-5 w-5", colors.icon)} />
          </div>
        )}
        {trend && (
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold",
              trend.value >= 0
                ? "bg-emerald-50 text-emerald-700"
                : "bg-red-50 text-red-700"
            )}
          >
            {trend.value >= 0 ? "\u2191" : "\u2193"}
            {Math.abs(trend.value)}%
            <span className="font-normal text-slate-500">{trend.label}</span>
          </span>
        )}
      </div>
      <div className="mt-4">
        <p className="text-2xl font-bold text-slate-900">{value}</p>
        <p className="mt-0.5 text-sm text-slate-500">{title}</p>
        {subtitle && (
          <p className="mt-1 text-xs text-slate-400">{subtitle}</p>
        )}
      </div>
    </div>
  );
}
