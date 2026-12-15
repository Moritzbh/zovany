"use client";

import { useState, useEffect, useCallback } from "react";
import { PageHeader } from "@/components/admin/page-header";
import { StatCard } from "@/components/admin/stat-card";
import { FilterBar } from "@/components/admin/filter-bar";
import { DataTable, type Column } from "@/components/admin/data-table";
import { Activity, Sparkles, Bot, Banana } from "lucide-react";

interface UsageData {
  logs: Record<string, unknown>[];
  summary: {
    totalCostCents: number;
    costByProvider: {
      gemini: number;
      manus: number;
      nanobanana: number;
    };
  };
  topAgencies: Record<string, unknown>[];
}

const columns: Column<Record<string, unknown>>[] = [
  {
    key: "createdAt",
    label: "Zeitpunkt",
    sortable: true,
    render: (row) =>
      new Date(row.createdAt as string).toLocaleDateString("de-DE", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }),
  },
  { key: "agencyName", label: "Agentur" },
  { key: "clientName", label: "Kunde" },
  { key: "provider", label: "Provider" },
  { key: "operationType", label: "Typ" },
  {
    key: "costCents",
    label: "Kosten",
    sortable: true,
    render: (row) =>
      ((row.costCents as number) / 100).toLocaleString("de-DE", {
        minimumFractionDigits: 2,
      }) + " €",
  },
  {
    key: "success",
    label: "Status",
    render: (row) => {
      const ok = row.success as boolean;
      return (
        <span
          className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${
            ok
              ? "bg-emerald-50 text-emerald-700"
              : "bg-red-50 text-red-700"
          }`}
        >
          {ok ? "Erfolg" : "Fehler"}
        </span>
      );
    },
  },
];

function formatCents(cents: number) {
  return (cents / 100).toLocaleString("de-DE", { minimumFractionDigits: 2 }) + " €";
}

export default function UsagePage() {
  const [data, setData] = useState<UsageData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [provider, setProvider] = useState("");
  const [agencySearch, setAgencySearch] = useState("");

  const fetchData = useCallback((signal?: AbortSignal) => {
    setLoading(true);
    const params = new URLSearchParams();
    if (dateFrom) params.set("from", dateFrom);
    if (dateTo) params.set("to", dateTo);
    if (provider) params.set("provider", provider);
    if (agencySearch) params.set("agency", agencySearch);

    fetch(`/api/admin/usage?${params.toString()}`, { signal })
      .then((res) => {
        if (!res.ok) throw new Error("Fehler beim Laden");
        return res.json();
      })
      .then((result) => {
        if (!signal?.aborted) setData(result);
      })
      .catch((err) => {
        if (!signal?.aborted) setError(err.message);
      })
      .finally(() => {
        if (!signal?.aborted) setLoading(false);
      });
  }, [dateFrom, dateTo, provider, agencySearch]);

  useEffect(() => {
    const controller = new AbortController();
    fetchData(controller.signal);
    return () => controller.abort();
  }, [fetchData]);

  if (loading && !data) {
    return <div className="flex items-center justify-center py-20 text-slate-400">Laden...</div>;
  }

  if (error) {
    return <div className="flex items-center justify-center py-20 text-red-500">{error}</div>;
  }

  return (
    <div>
      <PageHeader title="Verbrauch" description="AI-Nutzung über alle Agenturen" />

      <FilterBar onSearch={setAgencySearch} searchPlaceholder="Agentur suchen...">
        <input
          type="date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          className="rounded-lg border border-slate-200 bg-slate-50/50 px-3 py-2 text-sm text-slate-700 focus:border-indigo-300 focus:outline-none focus:ring-2 focus:ring-indigo-100"
        />
        <input
          type="date"
          value={dateTo}
          onChange={(e) => setDateTo(e.target.value)}
          className="rounded-lg border border-slate-200 bg-slate-50/50 px-3 py-2 text-sm text-slate-700 focus:border-indigo-300 focus:outline-none focus:ring-2 focus:ring-indigo-100"
        />
        <select
          value={provider}
          onChange={(e) => setProvider(e.target.value)}
          className="rounded-lg border border-slate-200 bg-slate-50/50 px-3 py-2 text-sm text-slate-700 focus:border-indigo-300 focus:outline-none focus:ring-2 focus:ring-indigo-100"
        >
          <option value="">Alle Provider</option>
          <option value="gemini">Gemini</option>
          <option value="manus">Manus</option>
          <option value="nano_banana">Nano Banana</option>
        </select>
      </FilterBar>

      {data && (
        <>
          <div className="grid grid-cols-4 gap-4 mb-6">
            <StatCard title="Gesamt" value={formatCents(data.summary.totalCostCents)} icon={Activity} />
            <StatCard title="Gemini" value={formatCents(data.summary.costByProvider.gemini)} icon={Sparkles} />
            <StatCard title="Manus" value={formatCents(data.summary.costByProvider.manus)} icon={Bot} />
            <StatCard title="Nano Banana" value={formatCents(data.summary.costByProvider.nanobanana)} icon={Banana} />
          </div>

          <DataTable columns={columns} data={data.logs} emptyMessage="Kein Verbrauch vorhanden" />
        </>
      )}
    </div>
  );
}
