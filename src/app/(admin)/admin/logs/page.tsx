"use client";

import { useState, useEffect } from "react";
import { PageHeader } from "@/components/admin/page-header";
import { DataTable, type Column } from "@/components/admin/data-table";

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
  { key: "adminName", label: "Admin" },
  { key: "action", label: "Aktion" },
  {
    key: "targetType",
    label: "Ziel",
    render: (row) => `${row.targetType ?? ""}${row.targetId ? ` (${row.targetId})` : ""}`,
  },
  {
    key: "details",
    label: "Details",
    render: (row) => (
      <span className="max-w-xs truncate text-slate-500">
        {row.details as string}
      </span>
    ),
  },
];

export default function LogsPage() {
  const [data, setData] = useState<Record<string, unknown>[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/admin/logs")
      .then((res) => {
        if (!res.ok) throw new Error("Fehler beim Laden");
        return res.json();
      })
      .then((json) => setData(json.logs))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div className="flex items-center justify-center py-20 text-slate-400">Laden...</div>;
  if (error) return <div className="flex items-center justify-center py-20 text-red-500">{error}</div>;

  return (
    <div>
      <PageHeader title="Audit Log" description="Alle Admin-Aktionen" />
      <DataTable
        columns={columns}
        data={data}
        searchKey="action"
        emptyMessage="Keine Log-Einträge vorhanden"
      />
    </div>
  );
}
