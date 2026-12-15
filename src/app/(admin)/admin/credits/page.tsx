"use client";

import { useState, useEffect } from "react";
import { PageHeader } from "@/components/admin/page-header";
import { DataTable, type Column } from "@/components/admin/data-table";
import Link from "next/link";
import { AlertTriangle, XCircle } from "lucide-react";

interface CreditsData {
  lowBalance: { id: string; name: string; balanceCents: number; subscriptionPlan: string }[];
  zeroBalance: { id: string; name: string; balanceCents: number; subscriptionPlan: string }[];
  allAgencies: Record<string, unknown>[];
  recentTransactions: Record<string, unknown>[];
}

const agencyColumns: Column<Record<string, unknown>>[] = [
  {
    key: "name",
    label: "Agentur",
    sortable: true,
    render: (row) => (
      <Link
        href={`/admin/agencies/${row.id}`}
        className="text-indigo-600 hover:text-indigo-700 hover:underline"
      >
        {row.name as string}
      </Link>
    ),
  },
  { key: "subscriptionPlan", label: "Plan" },
  {
    key: "balanceCents",
    label: "Guthaben",
    sortable: true,
    render: (row) => {
      const cents = row.balanceCents as number;
      const isLow = cents < 500;
      return (
        <span className={isLow ? "font-semibold text-red-600" : "text-slate-700"}>
          {(cents / 100).toLocaleString("de-DE", { minimumFractionDigits: 2 })} {"€"}
        </span>
      );
    },
  },
];

const transactionColumns: Column<Record<string, unknown>>[] = [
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
  { key: "type", label: "Typ" },
  {
    key: "amountCents",
    label: "Betrag",
    sortable: true,
    render: (row) => {
      const cents = row.amountCents as number;
      return (
        <span className={cents >= 0 ? "text-emerald-600" : "text-red-600"}>
          {cents >= 0 ? "+" : ""}
          {(cents / 100).toLocaleString("de-DE", { minimumFractionDigits: 2 })} {"€"}
        </span>
      );
    },
  },
  { key: "description", label: "Grund" },
];

export default function CreditsPage() {
  const [data, setData] = useState<CreditsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/admin/credits")
      .then((res) => {
        if (!res.ok) throw new Error("Fehler beim Laden");
        return res.json();
      })
      .then(setData)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div className="flex items-center justify-center py-20 text-slate-400">Laden...</div>;
  if (error || !data) return <div className="flex items-center justify-center py-20 text-red-500">{error || "Fehler"}</div>;

  return (
    <div>
      <PageHeader title="Credits & Guthaben" description="Guthaben-Übersicht aller Agenturen" />

      {/* Warning cards */}
      {(data.zeroBalance.length > 0 || data.lowBalance.length > 0) && (
        <div className="grid grid-cols-2 gap-4 mb-6">
          {data.zeroBalance.length > 0 && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4">
              <div className="flex items-center gap-2 mb-2">
                <XCircle className="h-5 w-5 text-red-600" />
                <h3 className="text-sm font-semibold text-red-800">Kein Guthaben</h3>
              </div>
              <ul className="space-y-1 text-sm text-red-700">
                {data.zeroBalance.map((a) => (
                  <li key={a.id}>
                    <Link href={`/admin/agencies/${a.id}`} className="hover:underline">
                      {a.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {data.lowBalance.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
              <div className="flex items-center gap-2 mb-2">
                <AlertTriangle className="h-5 w-5 text-amber-600" />
                <h3 className="text-sm font-semibold text-amber-800">Niedriges Guthaben</h3>
              </div>
              <ul className="space-y-1 text-sm text-amber-700">
                {data.lowBalance.map((a) => (
                  <li key={a.id} className="flex justify-between">
                    <Link href={`/admin/agencies/${a.id}`} className="hover:underline">
                      {a.name}
                    </Link>
                    <span>{(a.balanceCents / 100).toLocaleString("de-DE", { minimumFractionDigits: 2 })} {"€"}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <h2 className="mb-3 text-lg font-semibold text-slate-900">Alle Agenturen</h2>
      <DataTable columns={agencyColumns} data={data.allAgencies} searchKey="name" emptyMessage="Keine Agenturen" />

      <h2 className="mb-3 mt-8 text-lg font-semibold text-slate-900">Letzte Transaktionen</h2>
      <DataTable columns={transactionColumns} data={data.recentTransactions} emptyMessage="Keine Transaktionen" />
    </div>
  );
}
