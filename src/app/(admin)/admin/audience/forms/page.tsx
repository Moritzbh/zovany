"use client";

import { useState, useEffect } from "react";
import { PageHeader } from "@/components/admin/page-header";
import { DataTable, type Column } from "@/components/admin/data-table";
import { FormInput, Inbox } from "lucide-react";

interface FormSourceItem {
  formSource: string;
  count: number;
  recentEntries: Record<string, unknown>[];
}

interface FormsApiResponse {
  formSources: FormSourceItem[];
}

const submissionColumns: Column<Record<string, unknown>>[] = [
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
  { key: "email", label: "E-Mail" },
  { key: "name", label: "Name" },
  { key: "contactName", label: "Kontakt" },
];

export default function FormsPage() {
  const [formSources, setFormSources] = useState<FormSourceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/admin/forms")
      .then((res) => {
        if (!res.ok) throw new Error("Fehler beim Laden");
        return res.json();
      })
      .then((json: FormsApiResponse) => setFormSources(json.formSources))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div className="flex items-center justify-center py-20 text-slate-400">Laden...</div>;
  if (error) return <div className="flex items-center justify-center py-20 text-red-500">{error || "Fehler"}</div>;

  // Collect all recent entries across all sources for the table
  const allRecentEntries: Record<string, unknown>[] = formSources.flatMap((fs) =>
    fs.recentEntries.map((entry) => ({ ...entry, formSource: fs.formSource }))
  );
  allRecentEntries.sort((a, b) =>
    new Date(String(b["createdAt"] ?? 0)).getTime() - new Date(String(a["createdAt"] ?? 0)).getTime()
  );

  return (
    <div>
      <PageHeader
        title="Formulare & Lead Capture"
        description="Formularquellen und eingehende Submissions"
      />

      {/* Form source cards */}
      <div className="grid grid-cols-3 gap-4 mb-8">
        {formSources.length === 0 ? (
          <div className="col-span-3 flex flex-col items-center justify-center py-12 text-center">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-xl bg-slate-100">
              <FormInput className="h-7 w-7 text-slate-400" />
            </div>
            <h3 className="text-base font-semibold text-slate-700">Keine Formulare</h3>
            <p className="mt-1.5 text-sm text-slate-500">
              Noch keine Formularquellen konfiguriert
            </p>
          </div>
        ) : (
          formSources.map((fs) => (
            <div
              key={fs.formSource}
              className="rounded-xl border border-slate-200/60 bg-white p-5"
            >
              <div className="flex items-center gap-3 mb-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-50">
                  <Inbox className="h-5 w-5 text-indigo-600" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    {fs.formSource}
                  </h3>
                </div>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-slate-500">Submissions</span>
                <span className="font-semibold text-slate-900">
                  {fs.count}
                </span>
              </div>
              {fs.recentEntries.length > 0 && (
                <div className="mt-3 space-y-1.5 border-t border-slate-100 pt-3">
                  <p className="text-xs font-medium text-slate-500">
                    Letzte Einträge
                  </p>
                  {fs.recentEntries.slice(0, 3).map((sub, i) => (
                    <div
                      key={i}
                      className="flex items-center justify-between text-xs text-slate-600"
                    >
                      <span className="truncate max-w-[140px]">
                        {sub.email as string}
                      </span>
                      <span className="text-slate-400">
                        {new Date(sub.createdAt as string).toLocaleDateString(
                          "de-DE"
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))
        )}
      </div>

      <h2 className="mb-3 text-lg font-semibold text-slate-900">
        Letzte Submissions
      </h2>
      <DataTable
        columns={submissionColumns}
        data={allRecentEntries}
        searchKey="email"
        emptyMessage="Keine Submissions vorhanden"
      />
    </div>
  );
}
