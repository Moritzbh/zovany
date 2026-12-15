"use client";

import { useState, useEffect } from "react";
import { useParams } from "next/navigation";
import { toast } from "sonner";
import { PageHeader } from "@/components/admin/page-header";
import Link from "next/link";
import { Contact, Tag, StickyNote } from "lucide-react";

interface ContactInfo {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  company: string;
  contactType: string;
  source: string;
  tags: string;
  status: string;
  marketingConsent: boolean;
  consentTimestamp: string | null;
  notes: string;
  agencyId?: string;
  agencyName?: string;
  createdAt: string;
  updatedAt: string;
}

interface ContactDetailResponse {
  contact: ContactInfo;
  lists: { listId: string; listName: string; addedAt: string }[];
  formSubmissions: Record<string, unknown>[];
}

export default function ContactDetailPage() {
  const params = useParams();
  const id = params.id as string;
  const [data, setData] = useState<ContactDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Editable fields
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [contactType, setContactType] = useState("");
  const [status, setStatus] = useState("");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    fetch(`/api/admin/contacts/${id}`)
      .then((res) => {
        if (!res.ok) throw new Error("Fehler beim Laden");
        return res.json();
      })
      .then((d: ContactDetailResponse) => {
        setData(d);
        setFirstName(d.contact.firstName || "");
        setLastName(d.contact.lastName || "");
        setContactType(d.contact.contactType || "");
        setStatus(d.contact.status || "");
        setNotes(d.contact.notes || "");
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [id]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/contacts/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ firstName, lastName, contactType, status, notes }),
      });
      if (!res.ok) throw new Error("Fehler beim Speichern");
      toast.success("Kontakt gespeichert");
    } catch {
      toast.error("Fehler beim Speichern");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="flex items-center justify-center py-20 text-slate-400">Laden...</div>;
  if (error || !data) return <div className="flex items-center justify-center py-20 text-red-500">{error || "Kontakt nicht gefunden"}</div>;

  const contact = data.contact;
  const parsedTags: string[] = contact.tags ? (typeof contact.tags === "string" ? (() => { try { return JSON.parse(contact.tags); } catch { return []; } })() : contact.tags) : [];

  return (
    <div>
      <PageHeader
        title={`${contact.firstName || ""} ${contact.lastName || ""}`.trim() || contact.email}
        breadcrumbs={[
          { label: "Kontakte", href: "/admin/audience/contacts" },
          { label: contact.email },
        ]}
      />

      <div className="grid grid-cols-3 gap-6">
        {/* Info + Edit Form */}
        <div className="col-span-2 rounded-xl border border-slate-200/60 bg-white p-5">
          <h3 className="text-sm font-semibold text-slate-700 mb-4">Kontakt bearbeiten</h3>
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Vorname</label>
                <input
                  type="text"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50/50 px-3 py-2 text-sm text-slate-700 focus:border-indigo-300 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Nachname</label>
                <input
                  type="text"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50/50 px-3 py-2 text-sm text-slate-700 focus:border-indigo-300 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">E-Mail</label>
              <input
                type="email"
                value={contact.email}
                disabled
                className="w-full rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-sm text-slate-500 cursor-not-allowed"
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Typ</label>
                <select
                  value={contactType}
                  onChange={(e) => setContactType(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50/50 px-3 py-2 text-sm text-slate-700 focus:border-indigo-300 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                >
                  <option value="lead">Lead</option>
                  <option value="customer">Kunde</option>
                  <option value="partner">Partner</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Status</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50/50 px-3 py-2 text-sm text-slate-700 focus:border-indigo-300 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                >
                  <option value="active">Aktiv</option>
                  <option value="unsubscribed">Abgemeldet</option>
                  <option value="bounced">Bounced</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Notizen</label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={4}
                className="w-full rounded-lg border border-slate-200 bg-slate-50/50 px-3 py-2 text-sm text-slate-700 focus:border-indigo-300 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {saving ? "Wird gespeichert..." : "Speichern"}
            </button>
          </form>
        </div>

        {/* Sidebar info */}
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200/60 bg-white p-5">
            <div className="flex items-center gap-2 mb-3">
              <Contact className="h-4 w-4 text-slate-500" />
              <h3 className="text-sm font-semibold text-slate-700">Details</h3>
            </div>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500">Quelle</span>
                <span className="text-slate-700">{contact.source}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Consent</span>
                <span className={contact.marketingConsent ? "text-emerald-600 font-medium" : "text-red-500 font-medium"}>
                  {contact.marketingConsent ? "Ja" : "Nein"}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Erstellt</span>
                <span className="text-slate-700">{new Date(contact.createdAt).toLocaleDateString("de-DE")}</span>
              </div>
              {contact.agencyName && contact.agencyId && (
                <div className="flex justify-between">
                  <span className="text-slate-500">Agentur</span>
                  <Link
                    href={`/admin/agencies/${contact.agencyId}`}
                    className="text-indigo-600 hover:text-indigo-700 hover:underline"
                  >
                    {contact.agencyName}
                  </Link>
                </div>
              )}
            </div>
          </div>

          {parsedTags.length > 0 && (
            <div className="rounded-xl border border-slate-200/60 bg-white p-5">
              <div className="flex items-center gap-2 mb-3">
                <Tag className="h-4 w-4 text-slate-500" />
                <h3 className="text-sm font-semibold text-slate-700">Tags</h3>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {parsedTags.map((tag: string) => (
                  <span
                    key={tag}
                    className="inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </div>
          )}

          {contact.notes && (
            <div className="rounded-xl border border-slate-200/60 bg-white p-5">
              <div className="flex items-center gap-2 mb-3">
                <StickyNote className="h-4 w-4 text-slate-500" />
                <h3 className="text-sm font-semibold text-slate-700">Notizen</h3>
              </div>
              <p className="text-sm text-slate-600 whitespace-pre-wrap">{contact.notes}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
