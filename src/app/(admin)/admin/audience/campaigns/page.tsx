"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/admin/page-header";
import { DataTable, type Column } from "@/components/admin/data-table";
import { Plus, X } from "lucide-react";
import { toast } from "sonner";

interface Campaign {
  id: string;
  name: string;
  subject: string;
  listName: string;
  status: string;
  createdAt: string;
  sentAt?: string;
  [key: string]: unknown;
}

interface ListOption {
  id: string;
  name: string;
}

const statusBadge: Record<string, string> = {
  draft: "bg-slate-100 text-slate-700",
  scheduled: "bg-blue-50 text-blue-700",
  sending: "bg-amber-50 text-amber-700",
  sent: "bg-emerald-50 text-emerald-700",
  failed: "bg-red-50 text-red-700",
};

const statusLabel: Record<string, string> = {
  draft: "Entwurf",
  scheduled: "Geplant",
  sending: "Wird gesendet",
  sent: "Gesendet",
  failed: "Fehlgeschlagen",
};

const columns: Column<Campaign>[] = [
  { key: "name", label: "Name", sortable: true },
  { key: "subject", label: "Betreff" },
  { key: "listName", label: "Zielgruppe" },
  {
    key: "status",
    label: "Status",
    render: (row) => {
      const s = row.status as string;
      return (
        <span
          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
            statusBadge[s] || statusBadge.draft
          }`}
        >
          {statusLabel[s] || s}
        </span>
      );
    },
  },
  {
    key: "createdAt",
    label: "Erstellt",
    sortable: true,
    render: (row) =>
      new Date(row.createdAt as string).toLocaleDateString("de-DE"),
  },
  {
    key: "sentAt",
    label: "Gesendet",
    render: (row) =>
      row.sentAt
        ? new Date(row.sentAt as string).toLocaleDateString("de-DE")
        : "—",
  },
];

export default function CampaignsPage() {
  const [data, setData] = useState<Campaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [creating, setCreating] = useState(false);
  const [lists, setLists] = useState<ListOption[]>([]);
  const [formName, setFormName] = useState("");
  const [formSubject, setFormSubject] = useState("");
  const [formPreview, setFormPreview] = useState("");
  const [formListId, setFormListId] = useState("");
  const router = useRouter();

  const loadCampaigns = () => {
    fetch("/api/admin/campaigns")
      .then((res) => {
        if (!res.ok) throw new Error("Fehler beim Laden");
        return res.json();
      })
      .then((json) => setData(json.campaigns))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadCampaigns();
    // Load lists for dropdown
    fetch("/api/admin/lists")
      .then((r) => r.json())
      .then((json) => setLists(json.lists?.map((l: { id: string; name: string }) => ({ id: l.id, name: l.name })) || []))
      .catch(() => {});
  }, []);

  const handleCreate = async () => {
    if (!formName.trim()) {
      toast.error("Name ist erforderlich");
      return;
    }
    setCreating(true);
    try {
      const res = await fetch("/api/admin/campaigns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: formName.trim(),
          subject: formSubject.trim() || null,
          previewText: formPreview.trim() || null,
          listId: formListId || null,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || "Fehler beim Erstellen");
      }
      const json = await res.json();
      toast.success("Kampagne erstellt");
      setShowForm(false);
      setFormName("");
      setFormSubject("");
      setFormPreview("");
      setFormListId("");
      // Navigate to the new campaign detail page
      router.push(`/admin/audience/campaigns/${json.campaign.id}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Kampagne konnte nicht erstellt werden");
    } finally {
      setCreating(false);
    }
  };

  if (loading) return <div className="flex items-center justify-center py-20 text-slate-400">Laden...</div>;
  if (error) return <div className="flex items-center justify-center py-20 text-red-500">{error}</div>;

  return (
    <div>
      <PageHeader
        title="E-Mail Kampagnen"
        description="Alle E-Mail-Kampagnen verwalten"
        actions={
          <button
            onClick={() => setShowForm(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            Kampagne erstellen
          </button>
        }
      />

      {showForm && (
        <div className="mb-6 rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-slate-900">Neue Kampagne</h3>
            <button onClick={() => setShowForm(false)} className="text-slate-400 hover:text-slate-600">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Name *</label>
              <input
                type="text"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="z.B. März Newsletter"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Betreff</label>
              <input
                type="text"
                value={formSubject}
                onChange={(e) => setFormSubject(e.target.value)}
                placeholder="E-Mail Betreffzeile"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Vorschautext</label>
              <input
                type="text"
                value={formPreview}
                onChange={(e) => setFormPreview(e.target.value)}
                placeholder="Wird unter dem Betreff angezeigt"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Zielgruppe</label>
              <select
                value={formListId}
                onChange={(e) => setFormListId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              >
                <option value="">Keine Liste gewählt</option>
                {lists.map((l) => (
                  <option key={l.id} value={l.id}>{l.name}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="mt-4 flex justify-end">
            <button
              onClick={handleCreate}
              disabled={creating}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {creating ? "Erstelle..." : "Kampagne erstellen"}
            </button>
          </div>
        </div>
      )}

      <DataTable
        columns={columns}
        data={data}
        searchKey="name"
        emptyMessage="Keine Kampagnen vorhanden"
        onRowClick={(row) => router.push(`/admin/audience/campaigns/${row.id}`)}
      />
    </div>
  );
}
