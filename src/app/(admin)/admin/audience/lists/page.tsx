"use client";

import { useState, useEffect } from "react";
import { PageHeader } from "@/components/admin/page-header";
import { DataTable, type Column } from "@/components/admin/data-table";
import { Plus, X } from "lucide-react";
import { toast } from "sonner";

interface ListItem {
  id: string;
  name: string;
  description: string | null;
  listType: string;
  memberCount: number;
  campaignCount: number;
  createdAt: string | null;
  isSystem: boolean;
  [key: string]: unknown;
}

const columns: Column<ListItem>[] = [
  { key: "name", label: "Name", sortable: true },
  { key: "description", label: "Beschreibung" },
  {
    key: "listType",
    label: "Typ",
    render: (row) => {
      if (row.isSystem) {
        return (
          <span className="inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold bg-indigo-50 text-indigo-700">
            System
          </span>
        );
      }
      return (
        <span
          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
            row.listType === "dynamic"
              ? "bg-indigo-50 text-indigo-700"
              : "bg-slate-100 text-slate-700"
          }`}
        >
          {row.listType === "dynamic" ? "Dynamisch" : "Statisch"}
        </span>
      );
    },
  },
  { key: "memberCount", label: "Kontakte", sortable: true },
  {
    key: "createdAt",
    label: "Erstellt",
    sortable: true,
    render: (row) =>
      row.createdAt
        ? new Date(row.createdAt as string).toLocaleDateString("de-DE")
        : "—",
  },
];

export default function ListsPage() {
  const [data, setData] = useState<ListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [creating, setCreating] = useState(false);
  const [formName, setFormName] = useState("");
  const [formDesc, setFormDesc] = useState("");
  const [formType, setFormType] = useState("static");

  const loadLists = () => {
    fetch("/api/admin/lists")
      .then((res) => {
        if (!res.ok) throw new Error("Fehler beim Laden");
        return res.json();
      })
      .then((json) => setData(json.lists))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => { loadLists(); }, []);

  const handleCreate = async () => {
    if (!formName.trim()) {
      toast.error("Name ist erforderlich");
      return;
    }
    setCreating(true);
    try {
      const res = await fetch("/api/admin/lists", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: formName.trim(),
          description: formDesc.trim() || null,
          listType: formType,
        }),
      });
      if (!res.ok) throw new Error("Fehler beim Erstellen");
      toast.success("Liste erstellt");
      setShowForm(false);
      setFormName("");
      setFormDesc("");
      setFormType("static");
      loadLists();
    } catch {
      toast.error("Liste konnte nicht erstellt werden");
    } finally {
      setCreating(false);
    }
  };

  if (loading) return <div className="flex items-center justify-center py-20 text-slate-400">Laden...</div>;
  if (error) return <div className="flex items-center justify-center py-20 text-red-500">{error}</div>;

  return (
    <div>
      <PageHeader
        title="Listen & Segmente"
        description="Kontaktlisten und dynamische Segmente"
        actions={
          <button
            onClick={() => setShowForm(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            Liste erstellen
          </button>
        }
      />

      {showForm && (
        <div className="mb-6 rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-slate-900">Neue Liste</h3>
            <button onClick={() => setShowForm(false)} className="text-slate-400 hover:text-slate-600">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Name *</label>
              <input
                type="text"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="z.B. Newsletter Abonnenten"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Beschreibung</label>
              <input
                type="text"
                value={formDesc}
                onChange={(e) => setFormDesc(e.target.value)}
                placeholder="Optional"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Typ</label>
              <select
                value={formType}
                onChange={(e) => setFormType(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              >
                <option value="static">Statisch</option>
                <option value="dynamic">Dynamisch</option>
              </select>
            </div>
          </div>
          <div className="mt-4 flex justify-end">
            <button
              onClick={handleCreate}
              disabled={creating}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {creating ? "Erstelle..." : "Liste erstellen"}
            </button>
          </div>
        </div>
      )}

      <DataTable
        columns={columns}
        data={data}
        searchKey="name"
        emptyMessage="Keine Listen vorhanden"
      />
    </div>
  );
}
