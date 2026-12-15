"use client";

import { useEffect, useState } from "react";
import { formatCostCents, OPERATION_LABELS, PROVIDER_LABELS } from "@/config/ai-cost-config";
import { Cpu, Search, ImageIcon, CheckCircle2, XCircle } from "lucide-react";

interface ClientUsageData {
  client: { id: string; name: string };
  year: number;
  month: number;
  monthly: {
    totalCostCents: number;
    geminiTokens: number;
    geminiCostCents: number;
    geminiCallCount: number;
    manusTaskCount: number;
    manusCostCents: number;
    nanoBananaImages: number;
    nanobanaCostCents: number;
  };
  recentLogs: {
    id: string;
    operationType: string;
    provider: string;
    costCents: number;
    totalTokens: number | null;
    imageCount: number | null;
    taskCount: number | null;
    success: boolean;
    createdAt: string;
  }[];
}

export function ClientUsageCard({ clientId }: { clientId: string }) {
  const [data, setData] = useState<ClientUsageData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      try {
        const res = await fetch(`/api/usage/client/${clientId}`);
        if (res.ok) {
          setData(await res.json());
        }
      } catch {
        // silently fail
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [clientId]);

  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-5 animate-pulse">
        <div className="h-4 bg-slate-100 rounded w-32 mb-4" />
        <div className="h-8 bg-slate-100 rounded w-24" />
      </div>
    );
  }

  if (!data) return null;

  const { monthly, recentLogs } = data;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-100">
        <h3 className="text-sm font-semibold text-slate-700">KI-Kosten diesen Monat</h3>
        <p className="text-2xl font-bold text-slate-900 mt-1">{formatCostCents(monthly.totalCostCents)}</p>
      </div>

      {/* Provider breakdown */}
      <div className="grid grid-cols-3 divide-x divide-slate-100 border-b border-slate-100">
        <div className="px-4 py-3 text-center">
          <Cpu className="h-4 w-4 text-violet-500 mx-auto mb-1" />
          <p className="text-xs text-slate-500">{PROVIDER_LABELS.gemini}</p>
          <p className="text-sm font-semibold text-slate-700">{formatCostCents(monthly.geminiCostCents)}</p>
        </div>
        <div className="px-4 py-3 text-center">
          <Search className="h-4 w-4 text-orange-500 mx-auto mb-1" />
          <p className="text-xs text-slate-500">{PROVIDER_LABELS.manus}</p>
          <p className="text-sm font-semibold text-slate-700">{formatCostCents(monthly.manusCostCents)}</p>
        </div>
        <div className="px-4 py-3 text-center">
          <ImageIcon className="h-4 w-4 text-emerald-500 mx-auto mb-1" />
          <p className="text-xs text-slate-500">{PROVIDER_LABELS.nanobanana}</p>
          <p className="text-sm font-semibold text-slate-700">{formatCostCents(monthly.nanobanaCostCents)}</p>
        </div>
      </div>

      {/* Recent logs */}
      {recentLogs.length > 0 && (
        <div className="px-5 py-3">
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wider mb-2">Letzte KI-Operationen</p>
          <div className="space-y-2 max-h-[200px] overflow-y-auto">
            {recentLogs.slice(0, 10).map((log) => (
              <div key={log.id} className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  {log.success ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5 text-red-400 shrink-0" />
                  )}
                  <span className="text-slate-600 truncate">
                    {OPERATION_LABELS[log.operationType] || log.operationType}
                  </span>
                </div>
                <span className="text-slate-500 font-medium shrink-0 ml-2">
                  {formatCostCents(log.costCents)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
