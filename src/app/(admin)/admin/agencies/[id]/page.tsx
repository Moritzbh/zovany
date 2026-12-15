"use client";

import { useState, useEffect } from "react";
import { useParams } from "next/navigation";
import { toast } from "sonner";
import { PageHeader } from "@/components/admin/page-header";
import { DataTable, type Column } from "@/components/admin/data-table";
import { Building2 } from "lucide-react";

interface AgencyInfo {
  id: string;
  name: string;
  subscriptionPlan: string;
  balanceCents: number;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  monthlyCredits: number;
  onboardingCompleted: boolean;
  createdAt: string;
}

interface AgencyDetailResponse {
  agency: AgencyInfo;
  users: { id: string; name: string; email: string; role: string }[];
  clients: Record<string, unknown>[];
  transactions: Record<string, unknown>[];
  recentUsage: Record<string, unknown>[];
  monthlyAggregates: Record<string, unknown>[];
}

const planBadge: Record<string, string> = {
  FREE: "bg-slate-100 text-slate-700",
  STARTER: "bg-blue-50 text-blue-700",
  GROWTH: "bg-indigo-50 text-indigo-700",
  PROFESSIONAL: "bg-violet-50 text-violet-700",
  AGENCY: "bg-amber-50 text-amber-700",
};

const clientColumns: Column<Record<string, unknown>>[] = [
  { key: "name", label: "Name", sortable: true },
  { key: "industry", label: "Branche" },
  { key: "workflowStatus", label: "Status", render: (row) => {
    const s = row.workflowStatus as string;
    return (
      <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${s === "active" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
        {s}
      </span>
    );
  }},
];

const transactionColumns: Column<Record<string, unknown>>[] = [
  { key: "createdAt", label: "Zeitpunkt", sortable: true, render: (row) => new Date(row.createdAt as string).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) },
  { key: "type", label: "Typ" },
  { key: "amountCents", label: "Betrag", sortable: true, render: (row) => ((row.amountCents as number) / 100).toLocaleString("de-DE", { minimumFractionDigits: 2 }) + " €" },
  { key: "description", label: "Grund" },
];

const usageColumns: Column<Record<string, unknown>>[] = [
  { key: "createdAt", label: "Zeitpunkt", sortable: true, render: (row) => new Date(row.createdAt as string).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) },
  { key: "clientName", label: "Kunde" },
  { key: "provider", label: "Provider" },
  { key: "operationType", label: "Typ" },
  { key: "costCents", label: "Kosten", sortable: true, render: (row) => ((row.costCents as number) / 100).toLocaleString("de-DE", { minimumFractionDigits: 2 }) + " €" },
];

export default function AgencyDetailPage() {
  const params = useParams();
  const id = params.id as string;
  const [data, setData] = useState<AgencyDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [adjustAmount, setAdjustAmount] = useState("");
  const [adjustReason, setAdjustReason] = useState("");
  const [adjusting, setAdjusting] = useState(false);
  const [activeTab, setActiveTab] = useState<"clients" | "transactions" | "usage">("clients");

  useEffect(() => {
    fetch(`/api/admin/agencies/${id}`)
      .then((res) => {
        if (!res.ok) throw new Error("Fehler beim Laden");
        return res.json();
      })
      .then(setData)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [id]);

  async function handleAdjust(e: React.FormEvent) {
    e.preventDefault();
    if (!adjustAmount || !adjustReason) return;
    setAdjusting(true);
    try {
      const res = await fetch(`/api/admin/agencies/${id}/adjust-balance`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amountCents: Math.round(parseFloat(adjustAmount) * 100),
          reason: adjustReason,
        }),
      });
      if (!res.ok) throw new Error("Fehler beim Anpassen");
      const updated = await res.json();
      setData((prev) => (prev ? { ...prev, agency: { ...prev.agency, balanceCents: updated.balanceCents } } : prev));
      setAdjustAmount("");
      setAdjustReason("");
      toast.success("Guthaben angepasst");
    } catch {
      toast.error("Fehler beim Anpassen des Guthabens");
    } finally {
      setAdjusting(false);
    }
  }

  if (loading) return <div className="flex items-center justify-center py-20 text-slate-400">Laden...</div>;
  if (error || !data) return <div className="flex items-center justify-center py-20 text-red-500">{error || "Daten nicht gefunden"}</div>;

  const agency = data.agency;
  const adminUser = data.users.find((u) => u.role === "ADMIN");

  const tabs = [
    { key: "clients" as const, label: "Kunden", count: data.clients.length },
    { key: "transactions" as const, label: "Transaktionen", count: data.transactions.length },
    { key: "usage" as const, label: "Verbrauch", count: data.recentUsage.length },
  ];

  return (
    <div>
      <PageHeader
        title={agency.name}
        breadcrumbs={[
          { label: "Agenturen", href: "/admin/agencies" },
          { label: agency.name },
        ]}
      />

      {/* Activity link */}
      <div className="mb-6">
        <a
          href={`/admin/agencies/${agency.id}/activity`}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 hover:border-slate-300 transition-colors"
        >
          📊 Aktivität & Funnel ansehen
        </a>
      </div>

      {/* Info Section */}
      <div className="mb-6 grid grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200/60 bg-white p-5">
          <div className="flex items-center gap-3 mb-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100">
              <Building2 className="h-5 w-5 text-slate-600" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">{agency.name}</h3>
              <p className="text-xs text-slate-500">{adminUser?.email ?? "—"}</p>
            </div>
          </div>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-500">Plan</span>
              <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${planBadge[agency.subscriptionPlan] || planBadge.FREE}`}>
                {agency.subscriptionPlan}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Erstellt</span>
              <span className="text-slate-700">{new Date(agency.createdAt).toLocaleDateString("de-DE")}</span>
            </div>
          </div>
        </div>

        {/* Balance + Adjustment */}
        <div className="rounded-xl border border-slate-200/60 bg-white p-5">
          <h3 className="text-sm font-semibold text-slate-700 mb-3">Guthaben</h3>
          <p className="text-3xl font-bold text-slate-900 mb-4">
            {(agency.balanceCents / 100).toLocaleString("de-DE", { minimumFractionDigits: 2 })} {"€"}
          </p>
          <form onSubmit={handleAdjust} className="space-y-3">
            <div className="flex gap-2">
              <input
                type="number"
                step="0.01"
                placeholder="Betrag in € (z.B. 50 oder -10)"
                value={adjustAmount}
                onChange={(e) => setAdjustAmount(e.target.value)}
                className="flex-1 rounded-lg border border-slate-200 bg-slate-50/50 px-3 py-2 text-sm text-slate-700 placeholder:text-slate-400 focus:border-indigo-300 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              />
            </div>
            <input
              type="text"
              placeholder="Grund"
              value={adjustReason}
              onChange={(e) => setAdjustReason(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50/50 px-3 py-2 text-sm text-slate-700 placeholder:text-slate-400 focus:border-indigo-300 focus:outline-none focus:ring-2 focus:ring-indigo-100"
            />
            <button
              type="submit"
              disabled={adjusting || !adjustAmount || !adjustReason}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {adjusting ? "Wird angepasst..." : "Guthaben anpassen"}
            </button>
          </form>
        </div>
      </div>

      {/* Tabs */}
      <div className="mb-4 flex gap-1 border-b border-slate-200">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`px-4 py-2.5 text-sm font-medium transition-colors ${
              activeTab === tab.key
                ? "border-b-2 border-indigo-600 text-indigo-600"
                : "text-slate-500 hover:text-slate-700"
            }`}
          >
            {tab.label} ({tab.count})
          </button>
        ))}
      </div>

      {activeTab === "clients" && <DataTable columns={clientColumns} data={data.clients} searchKey="name" emptyMessage="Keine Kunden" />}
      {activeTab === "transactions" && <DataTable columns={transactionColumns} data={data.transactions} emptyMessage="Keine Transaktionen" />}
      {activeTab === "usage" && <DataTable columns={usageColumns} data={data.recentUsage} emptyMessage="Kein Verbrauch" />}
    </div>
  );
}
