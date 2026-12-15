"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/admin/page-header";
import { DataTable, type Column } from "@/components/admin/data-table";

interface Agency {
  id: string;
  name: string;
  email: string;
  subscriptionPlan: string;
  subscriptionStatus: string;
  balanceCents: number;
  lifetimeSpendCents: number;
  monthlyUsage: number;
  clientCount: number;
  userCount: number;
  customerPeriods: { from: string; to: string | null }[];
  createdAt: string;
  [key: string]: unknown;
}

const planBadge: Record<string, string> = {
  FREE: "bg-slate-100 text-slate-700",
  STARTER: "bg-blue-50 text-blue-700",
  GROWTH: "bg-indigo-50 text-indigo-700",
  PROFESSIONAL: "bg-violet-50 text-violet-700",
  AGENCY: "bg-amber-50 text-amber-700",
};

const statusBadge: Record<string, { bg: string; label: string }> = {
  active: { bg: "bg-emerald-50 text-emerald-700", label: "Aktiv" },
  canceled: { bg: "bg-red-50 text-red-600", label: "Gekündigt" },
  past_due: { bg: "bg-amber-50 text-amber-700", label: "Überfällig" },
  trialing: { bg: "bg-blue-50 text-blue-700", label: "Trial" },
  none: { bg: "bg-slate-50 text-slate-500", label: "Kein Abo" },
};

const columns: Column<Agency>[] = [
  { key: "name", label: "Name", sortable: true },
  { key: "email", label: "Kontakt" },
  {
    key: "subscriptionPlan",
    label: "Plan",
    render: (row) => (
      <span
        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
          planBadge[row.subscriptionPlan as string] || planBadge.FREE
        }`}
      >
        {row.subscriptionPlan as string}
      </span>
    ),
  },
  {
    key: "subscriptionStatus",
    label: "Abo",
    render: (row) => {
      const s = statusBadge[row.subscriptionStatus as string] || statusBadge.none;
      return (
        <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${s.bg}`}>
          {s.label}
        </span>
      );
    },
  },
  {
    key: "balanceCents",
    label: "Guthaben",
    sortable: true,
    render: (row) => {
      const cents = row.balanceCents as number;
      const isLow = cents < 500;
      return (
        <span className={isLow ? "font-semibold text-red-600" : "text-slate-700"}>
          {(cents / 100).toLocaleString("de-DE", { minimumFractionDigits: 2 })} €
        </span>
      );
    },
  },
  {
    key: "lifetimeSpendCents",
    label: "Ausgaben gesamt",
    sortable: true,
    render: (row) =>
      ((row.lifetimeSpendCents as number) / 100).toLocaleString("de-DE", {
        minimumFractionDigits: 2,
      }) + " €",
  },
  {
    key: "monthlyUsage",
    label: "Verbrauch/Monat",
    sortable: true,
    render: (row) =>
      ((row.monthlyUsage as number) / 100).toLocaleString("de-DE", {
        minimumFractionDigits: 2,
      }) + " €",
  },
  { key: "clientCount", label: "Kunden", sortable: true },
  {
    key: "createdAt",
    label: "Kunde seit",
    sortable: true,
    render: (row) => {
      const periods = row.customerPeriods as { from: string; to: string | null }[];
      if (!periods || periods.length === 0) {
        return new Date(row.createdAt as string).toLocaleDateString("de-DE");
      }
      return (
        <div className="flex flex-col gap-0.5">
          {periods.map((p, i) => (
            <span key={i} className="text-[12px] text-slate-600">
              {p.from} – {p.to ?? "heute"}
            </span>
          ))}
        </div>
      );
    },
  },
];

export default function AgenciesPage() {
  const [data, setData] = useState<Agency[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  useEffect(() => {
    fetch("/api/admin/agencies")
      .then((res) => {
        if (!res.ok) throw new Error("Fehler beim Laden");
        return res.json();
      })
      .then((json) => setData(json.agencies))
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

  if (error) {
    return (
      <div className="flex items-center justify-center py-20 text-red-500">
        {error}
      </div>
    );
  }

  return (
    <div>
      <PageHeader title="Agenturen" description="Alle registrierten Agenturen" />
      <DataTable
        columns={columns}
        data={data}
        searchKey="name"
        emptyMessage="Keine Agenturen vorhanden"
        onRowClick={(row) => router.push(`/admin/agencies/${row.id}`)}
      />
    </div>
  );
}
