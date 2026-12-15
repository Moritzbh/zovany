"use client";

import { useState, useEffect } from "react";
import { useParams } from "next/navigation";
import { PageHeader } from "@/components/admin/page-header";
import { DataTable, type Column } from "@/components/admin/data-table";
import Link from "next/link";
import { Users } from "lucide-react";

interface ClientDetailResponse {
  client: {
    id: string;
    name: string;
    website: string;
    industry: string;
    workflowStatus: string;
    businessType: string;
    targetAudience: string;
    createdAt: string;
  };
  agency: { id: string; name: string; subscriptionPlan: string };
  recentUsage: Record<string, unknown>[];
  monthlyBreakdown: Record<string, unknown>[];
}

const usageColumns: Column<Record<string, unknown>>[] = [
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
            ok ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"
          }`}
        >
          {ok ? "Erfolg" : "Fehler"}
        </span>
      );
    },
  },
];

export default function ClientDetailPage() {
  const params = useParams();
  const id = params.id as string;
  const [data, setData] = useState<ClientDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/admin/clients/${id}`)
      .then((res) => {
        if (!res.ok) throw new Error("Fehler beim Laden");
        return res.json();
      })
      .then(setData)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) return <div className="flex items-center justify-center py-20 text-slate-400">Laden...</div>;
  if (error || !data) return <div className="flex items-center justify-center py-20 text-red-500">{error || "Kunde nicht gefunden"}</div>;

  const client = data.client;
  const agency = data.agency;

  return (
    <div>
      <PageHeader
        title={client.name}
        breadcrumbs={[
          { label: "Kunden", href: "/admin/clients" },
          { label: client.name },
        ]}
      />

      {/* Info Section */}
      <div className="mb-6 rounded-xl border border-slate-200/60 bg-white p-5">
        <div className="flex items-center gap-3 mb-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100">
            <Users className="h-5 w-5 text-slate-600" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-900">{client.name}</h3>
            <p className="text-xs text-slate-500">{client.website || "—"}</p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4 text-sm">
          <div className="flex justify-between">
            <span className="text-slate-500">Branche</span>
            <span className="text-slate-700">{client.industry || "—"}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Status</span>
            <span
              className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold bg-slate-100 text-slate-600`}
            >
              {client.workflowStatus}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Agentur</span>
            <Link
              href={`/admin/agencies/${agency.id}`}
              className="text-indigo-600 hover:text-indigo-700 hover:underline"
            >
              {agency.name}
            </Link>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Erstellt</span>
            <span className="text-slate-700">
              {new Date(client.createdAt).toLocaleDateString("de-DE")}
            </span>
          </div>
        </div>
      </div>

      <h2 className="mb-3 text-lg font-semibold text-slate-900">Verbrauchshistorie</h2>
      <DataTable
        columns={usageColumns}
        data={data.recentUsage}
        emptyMessage="Kein Verbrauch vorhanden"
      />
    </div>
  );
}
