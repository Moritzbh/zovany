"use client";

import { useState, useEffect } from "react";
import { StatCard } from "@/components/admin/stat-card";
import { DataTable, type Column } from "@/components/admin/data-table";
import { PageHeader } from "@/components/admin/page-header";
import {
  Building2,
  CheckCircle,
  Users,
  Wallet,
  ArrowUpRight,
  TrendingDown,
  AlertTriangle,
  XCircle,
} from "lucide-react";

interface OverviewData {
  totalAgencies: number;
  activeAgencies: number;
  totalClients: number;
  totalPlatformBalanceCents: number;
  monthlyTopUpsCents: number;
  monthlyUsageCents: number;
  lowBalanceAgencies: number;
  zeroBalanceAgencies: number;
  recentActivity: Record<string, unknown>[];
}

const activityColumns: Column<Record<string, unknown>>[] = [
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
];

export default function AdminOverviewPage() {
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/admin/overview")
      .then((res) => {
        if (!res.ok) throw new Error("Fehler beim Laden");
        return res.json();
      })
      .then(setData)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-slate-400">
        Laden...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex items-center justify-center py-20 text-red-500">
        {error || "Daten konnten nicht geladen werden"}
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Overview"
        description="Plattform-Übersicht und aktuelle Aktivitäten"
      />

      <div className="grid grid-cols-4 gap-4 mb-8">
        <StatCard
          title="Agenturen"
          value={data.totalAgencies}
          icon={Building2}
        />
        <StatCard
          title="Aktive Agenturen"
          value={data.activeAgencies}
          icon={CheckCircle}
          color="emerald"
        />
        <StatCard
          title="Kunden"
          value={data.totalClients}
          icon={Users}
        />
        <StatCard
          title="Plattform-Guthaben"
          value={
            (data.totalPlatformBalanceCents / 100).toLocaleString("de-DE", {
              minimumFractionDigits: 2,
            }) + " €"
          }
          icon={Wallet}
          color="emerald"
        />
        <StatCard
          title="Top-ups (Monat)"
          value={
            (data.monthlyTopUpsCents / 100).toLocaleString("de-DE", {
              minimumFractionDigits: 2,
            }) + " €"
          }
          icon={ArrowUpRight}
        />
        <StatCard
          title="Verbrauch (Monat)"
          value={
            (data.monthlyUsageCents / 100).toLocaleString("de-DE", {
              minimumFractionDigits: 2,
            }) + " €"
          }
          icon={TrendingDown}
        />
        <StatCard
          title="Niedriges Guthaben"
          value={data.lowBalanceAgencies}
          icon={AlertTriangle}
          color="amber"
        />
        <StatCard
          title="Kein Guthaben"
          value={data.zeroBalanceAgencies}
          icon={XCircle}
          color="red"
        />
      </div>

      <h2 className="mb-3 text-lg font-semibold text-slate-900">
        Letzte Aktivitäten
      </h2>
      <DataTable columns={activityColumns} data={data.recentActivity} />
    </div>
  );
}
