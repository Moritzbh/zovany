"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/admin/page-header";
import { DataTable, type Column } from "@/components/admin/data-table";

interface Client {
  id: string;
  name: string;
  website: string;
  industry: string;
  workflowStatus: string;
  agency: { id: string; name: string };
  monthlySpend: number;
  createdAt: string;
  [key: string]: unknown;
}

const columns: Column<Client>[] = [
  { key: "name", label: "Name", sortable: true },
  {
    key: "agency",
    label: "Agentur",
    render: (row) => (row.agency as { name: string })?.name ?? "—",
  },
  { key: "industry", label: "Branche" },
  {
    key: "workflowStatus",
    label: "Status",
    render: (row) => {
      const s = row.workflowStatus as string;
      return (
        <span
          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
            s === "active"
              ? "bg-emerald-50 text-emerald-700"
              : "bg-slate-100 text-slate-600"
          }`}
        >
          {s}
        </span>
      );
    },
  },
  {
    key: "monthlySpend",
    label: "Verbrauch/Monat",
    sortable: true,
    render: (row) =>
      ((row.monthlySpend as number) / 100).toLocaleString("de-DE", {
        minimumFractionDigits: 2,
      }) + " €",
  },
  {
    key: "createdAt",
    label: "Erstellt",
    sortable: true,
    render: (row) =>
      new Date(row.createdAt as string).toLocaleDateString("de-DE"),
  },
];

export default function ClientsPage() {
  const [data, setData] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  useEffect(() => {
    fetch("/api/admin/clients")
      .then((res) => {
        if (!res.ok) throw new Error("Fehler beim Laden");
        return res.json();
      })
      .then((json) => setData(json.clients))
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
      <PageHeader title="Kunden" description="Alle Endkunden der Plattform" />
      <DataTable
        columns={columns}
        data={data}
        searchKey="name"
        emptyMessage="Keine Kunden vorhanden"
        onRowClick={(row) => router.push(`/admin/clients/${row.id}`)}
      />
    </div>
  );
}
