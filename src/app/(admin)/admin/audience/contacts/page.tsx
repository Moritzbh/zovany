"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { PageHeader } from "@/components/admin/page-header";
import { FilterBar } from "@/components/admin/filter-bar";
import { DataTable, type Column } from "@/components/admin/data-table";
import { Plus, Check, X, RotateCw } from "lucide-react";
import { toast } from "sonner";

interface Contact {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  contactType: string;
  source: string;
  status: string;
  marketingConsent: boolean;
  emailVerified: boolean;
  createdAt: string;
  [key: string]: unknown;
}

export default function ContactsPage() {
  const [data, setData] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [contactType, setContactType] = useState("");
  const [source, setSource] = useState("");
  const [status, setStatus] = useState("");
  const [verified, setVerified] = useState("");
  const [resendingId, setResendingId] = useState<string | null>(null);
  const router = useRouter();

  const loadContacts = () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (contactType) params.set("contactType", contactType);
    if (source) params.set("source", source);
    if (status) params.set("status", status);
    if (verified) params.set("emailVerified", verified);

    fetch(`/api/admin/contacts?${params.toString()}`)
      .then((res) => {
        if (!res.ok) throw new Error("Fehler beim Laden");
        return res.json();
      })
      .then((json) => setData(json.contacts))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadContacts();
  }, [contactType, source, status, verified]);

  async function handleResendVerification(contactId: string, email: string) {
    setResendingId(contactId);
    try {
      const res = await fetch(`/api/admin/contacts/${contactId}/resend-verification`, {
        method: "POST",
      });
      if (!res.ok) {
        const json = await res.json();
        throw new Error(json.error || "Fehler beim Senden");
      }
      toast.success(`Bestätigung erneut gesendet an ${email}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Fehler beim Senden");
    } finally {
      setResendingId(null);
    }
  }

  const columns: Column<Contact>[] = [
    { key: "email", label: "E-Mail", sortable: true },
    {
      key: "firstName",
      label: "Name",
      render: (row) =>
        `${row.firstName || ""} ${row.lastName || ""}`.trim() || "\u2014",
    },
    { key: "contactType", label: "Typ" },
    { key: "source", label: "Quelle" },
    {
      key: "emailVerified",
      label: "Verifiziert",
      render: (row) => {
        if (row.emailVerified) {
          return <Check className="h-4 w-4 text-emerald-500" />;
        }
        return (
          <div className="flex items-center gap-2">
            <X className="h-4 w-4 text-red-400" />
            <button
              onClick={(e) => {
                e.stopPropagation();
                handleResendVerification(row.id, row.email);
              }}
              disabled={resendingId === row.id}
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-indigo-600 hover:bg-indigo-50 disabled:opacity-50"
              title="Bestätigung erneut senden"
            >
              <RotateCw className={`h-3 w-3 ${resendingId === row.id ? "animate-spin" : ""}`} />
              Erneut senden
            </button>
          </div>
        );
      },
    },
    {
      key: "status",
      label: "Status",
      render: (row) => {
        const s = row.status as string;
        return (
          <span
            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
              s === "active"
                ? "bg-emerald-50 text-emerald-700"
                : s === "unsubscribed"
                  ? "bg-red-50 text-red-700"
                  : "bg-slate-100 text-slate-600"
            }`}
          >
            {s}
          </span>
        );
      },
    },
    {
      key: "marketingConsent",
      label: "Consent",
      render: (row) =>
        row.marketingConsent ? (
          <span className="text-emerald-600 font-medium">Ja</span>
        ) : (
          <span className="text-red-500 font-medium">Nein</span>
        ),
    },
    {
      key: "createdAt",
      label: "Erstellt",
      sortable: true,
      render: (row) =>
        new Date(row.createdAt as string).toLocaleDateString("de-DE"),
    },
  ];

  if (loading) return <div className="flex items-center justify-center py-20 text-slate-400">Laden...</div>;
  if (error) return <div className="flex items-center justify-center py-20 text-red-500">{error}</div>;

  return (
    <div>
      <PageHeader
        title="Kontakte"
        description="Alle Kontakte der Plattform"
        actions={
          <Link
            href="/admin/audience/contacts/new"
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            Kontakt erstellen
          </Link>
        }
      />

      <FilterBar searchPlaceholder="Kontakt suchen...">
        <select
          value={contactType}
          onChange={(e) => setContactType(e.target.value)}
          className="rounded-lg border border-slate-200 bg-slate-50/50 px-3 py-2 text-sm text-slate-700 focus:border-indigo-300 focus:outline-none focus:ring-2 focus:ring-indigo-100"
        >
          <option value="">Alle Typen</option>
          <option value="lead">Lead</option>
          <option value="customer">Kunde</option>
          <option value="partner">Partner</option>
        </select>
        <select
          value={source}
          onChange={(e) => setSource(e.target.value)}
          className="rounded-lg border border-slate-200 bg-slate-50/50 px-3 py-2 text-sm text-slate-700 focus:border-indigo-300 focus:outline-none focus:ring-2 focus:ring-indigo-100"
        >
          <option value="">Alle Quellen</option>
          <option value="website">Website</option>
          <option value="form">Formular</option>
          <option value="import">Import</option>
          <option value="manual">Manuell</option>
        </select>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="rounded-lg border border-slate-200 bg-slate-50/50 px-3 py-2 text-sm text-slate-700 focus:border-indigo-300 focus:outline-none focus:ring-2 focus:ring-indigo-100"
        >
          <option value="">Alle Status</option>
          <option value="active">Aktiv</option>
          <option value="unsubscribed">Abgemeldet</option>
          <option value="bounced">Bounced</option>
        </select>
        <select
          value={verified}
          onChange={(e) => setVerified(e.target.value)}
          className="rounded-lg border border-slate-200 bg-slate-50/50 px-3 py-2 text-sm text-slate-700 focus:border-indigo-300 focus:outline-none focus:ring-2 focus:ring-indigo-100"
        >
          <option value="">Alle Verifizierungen</option>
          <option value="true">Verifiziert</option>
          <option value="false">Unbestätigt</option>
        </select>
      </FilterBar>

      <DataTable
        columns={columns}
        data={data}
        searchKey="email"
        emptyMessage="Keine Kontakte vorhanden"
        onRowClick={(row) => router.push(`/admin/audience/contacts/${row.id}`)}
      />
    </div>
  );
}
