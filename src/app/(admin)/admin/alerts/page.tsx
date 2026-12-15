"use client";

import { useState, useEffect } from "react";
import { PageHeader } from "@/components/admin/page-header";
import Link from "next/link";
import {
  AlertTriangle,
  AlertCircle,
  XCircle,
  Wallet,
  Activity,
  ShieldAlert,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

interface Alert {
  id: string;
  severity: "critical" | "warning" | "info";
  type: string;
  message: string;
  agencyId?: string;
  agencyName?: string;
  value?: string;
  createdAt: string;
}

const severityConfig: Record<
  string,
  { bg: string; border: string; text: string; icon: LucideIcon }
> = {
  critical: {
    bg: "bg-red-50",
    border: "border-red-200",
    text: "text-red-700",
    icon: XCircle,
  },
  warning: {
    bg: "bg-amber-50",
    border: "border-amber-200",
    text: "text-amber-700",
    icon: AlertTriangle,
  },
  info: {
    bg: "bg-blue-50",
    border: "border-blue-200",
    text: "text-blue-700",
    icon: AlertCircle,
  },
};

const typeIcons: Record<string, LucideIcon> = {
  lowBalance: Wallet,
  zeroBalance: XCircle,
  costSpike: Activity,
  security: ShieldAlert,
};

export default function AlertsPage() {
  const [data, setData] = useState<Alert[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/admin/alerts")
      .then((res) => {
        if (!res.ok) throw new Error("Fehler beim Laden");
        return res.json();
      })
      .then((json) => setData(json.alerts))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div className="flex items-center justify-center py-20 text-slate-400">Laden...</div>;
  if (error) return <div className="flex items-center justify-center py-20 text-red-500">{error}</div>;

  return (
    <div>
      <PageHeader title="Alerts & Warnungen" description="Systemwarnungen und kritische Hinweise" />

      {data.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-xl bg-emerald-50">
            <AlertCircle className="h-7 w-7 text-emerald-500" />
          </div>
          <h3 className="text-base font-semibold text-slate-700">Keine Alerts</h3>
          <p className="mt-1.5 text-sm text-slate-500">Alles in Ordnung!</p>
        </div>
      ) : (
        <div className="space-y-3">
          {data.map((alert) => {
            const config = severityConfig[alert.severity] || severityConfig.info;
            const SeverityIcon = config.icon;
            const TypeIcon = typeIcons[alert.type] || AlertCircle;

            return (
              <div
                key={alert.id}
                className={`rounded-xl border ${config.border} ${config.bg} p-4`}
              >
                <div className="flex items-start gap-3">
                  <div className="flex-shrink-0 mt-0.5">
                    <TypeIcon className={`h-5 w-5 ${config.text}`} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${config.text} ${config.bg}`}
                      >
                        <SeverityIcon className="h-3 w-3" />
                        {alert.severity === "critical" ? "Kritisch" : alert.severity === "warning" ? "Warnung" : "Info"}
                      </span>
                      {alert.agencyName && alert.agencyId && (
                        <Link
                          href={`/admin/agencies/${alert.agencyId}`}
                          className="text-sm font-medium text-indigo-600 hover:text-indigo-700 hover:underline"
                        >
                          {alert.agencyName}
                        </Link>
                      )}
                    </div>
                    <p className={`text-sm ${config.text}`}>{alert.message}</p>
                    {alert.value && (
                      <p className={`mt-1 text-xs font-medium ${config.text}`}>
                        Wert: {alert.value}
                      </p>
                    )}
                  </div>
                  <div className="flex-shrink-0 text-xs text-slate-400">
                    {new Date(alert.createdAt).toLocaleDateString("de-DE", {
                      day: "2-digit",
                      month: "2-digit",
                      year: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
