"use client";

import { useState, useEffect } from "react";
import { useParams } from "next/navigation";
import { toast } from "sonner";
import { PageHeader } from "@/components/admin/page-header";
import { Save, Clock, Send, Mail } from "lucide-react";

interface CampaignInfo {
  id: string;
  name: string;
  subject: string;
  previewText: string;
  content: string;
  listId: string | null;
  listName: string | null;
  listMemberCount: number;
  status: string;
  recipientCount: number;
  scheduledAt: string | null;
  sentAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface CampaignDetailResponse {
  campaign: CampaignInfo;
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

export default function CampaignDetailPage() {
  const params = useParams();
  const id = params.id as string;
  const [data, setData] = useState<CampaignDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);
  const [testSending, setTestSending] = useState(false);
  const [showSendConfirm, setShowSendConfirm] = useState(false);
  const [showTestDialog, setShowTestDialog] = useState(false);
  const [testEmail, setTestEmail] = useState("");

  const [subject, setSubject] = useState("");
  const [previewText, setPreviewText] = useState("");
  const [content, setContent] = useState("");
  const [listId, setListId] = useState("");

  useEffect(() => {
    fetch(`/api/admin/campaigns/${id}`)
      .then((res) => {
        if (!res.ok) throw new Error("Fehler beim Laden");
        return res.json();
      })
      .then((d: CampaignDetailResponse) => {
        setData(d);
        setSubject(d.campaign.subject || "");
        setPreviewText(d.campaign.previewText || "");
        setContent(d.campaign.content || "");
        setListId(d.campaign.listId || "");
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [id]);

  async function handleSave() {
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/campaigns/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subject, previewText, content, listId: listId || null }),
      });
      if (!res.ok) throw new Error("Fehler beim Speichern");
      toast.success("Kampagne gespeichert");
    } catch {
      toast.error("Fehler beim Speichern");
    } finally {
      setSaving(false);
    }
  }

  async function handleSchedule() {
    toast.info("Planung wird in einer späteren Version verfügbar sein");
  }

  async function handleSend() {
    setSending(true);
    try {
      const res = await fetch(`/api/admin/campaigns/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "send" }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Fehler beim Senden");
      toast.success(json.message || "Kampagne wurde gesendet");
      // Reload campaign data
      const refreshRes = await fetch(`/api/admin/campaigns/${id}`);
      if (refreshRes.ok) {
        const refreshData = await refreshRes.json();
        setData(refreshData);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Fehler beim Senden");
    } finally {
      setSending(false);
      setShowSendConfirm(false);
    }
  }

  async function handleTestSend() {
    if (!testEmail.trim()) {
      toast.error("Bitte E-Mail-Adresse eingeben");
      return;
    }
    setTestSending(true);
    try {
      const res = await fetch(`/api/admin/campaigns/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "test", testEmail: testEmail.trim() }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Fehler beim Senden der Test-E-Mail");
      toast.success(json.message || "Test-E-Mail gesendet");
      setShowTestDialog(false);
      setTestEmail("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Fehler beim Senden");
    } finally {
      setTestSending(false);
    }
  }

  if (loading) return <div className="flex items-center justify-center py-20 text-slate-400">Laden...</div>;
  if (error || !data) return <div className="flex items-center justify-center py-20 text-red-500">{error || "Kampagne nicht gefunden"}</div>;

  const campaign = data.campaign;
  const isDraft = campaign.status === "draft";
  const isSent = campaign.status === "sent";

  return (
    <div>
      <PageHeader
        title={campaign.name}
        breadcrumbs={[
          { label: "Kampagnen", href: "/admin/audience/campaigns" },
          { label: campaign.name },
        ]}
        actions={
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                statusBadge[campaign.status] || statusBadge.draft
              }`}
            >
              {statusLabel[campaign.status] || campaign.status}
            </span>
          </div>
        }
      />

      <div className="rounded-xl border border-slate-200/60 bg-white p-6">
        <div className="space-y-5">
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Betreff</label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              disabled={isSent}
              className="w-full rounded-lg border border-slate-200 bg-slate-50/50 px-3 py-2 text-sm text-slate-700 focus:border-indigo-300 focus:outline-none focus:ring-2 focus:ring-indigo-100 disabled:bg-slate-100 disabled:cursor-not-allowed"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Preview Text</label>
            <input
              type="text"
              value={previewText}
              onChange={(e) => setPreviewText(e.target.value)}
              disabled={isSent}
              className="w-full rounded-lg border border-slate-200 bg-slate-50/50 px-3 py-2 text-sm text-slate-700 focus:border-indigo-300 focus:outline-none focus:ring-2 focus:ring-indigo-100 disabled:bg-slate-100 disabled:cursor-not-allowed"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Inhalt</label>
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              rows={12}
              disabled={isSent}
              className="w-full rounded-lg border border-slate-200 bg-slate-50/50 px-3 py-2 text-sm text-slate-700 font-mono focus:border-indigo-300 focus:outline-none focus:ring-2 focus:ring-indigo-100 disabled:bg-slate-100 disabled:cursor-not-allowed"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Zielgruppe (Liste)</label>
            <div className="text-sm text-slate-700">
              {campaign.listName ? (
                <span>
                  {campaign.listName}{" "}
                  <span className="text-slate-400">
                    ({campaign.listMemberCount} Kontakte)
                  </span>
                </span>
              ) : (
                <span className="text-slate-400">Keine Liste zugewiesen</span>
              )}
            </div>
          </div>

          {/* Recipient count for sent campaigns */}
          {isSent && campaign.recipientCount > 0 && (
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Empfänger</label>
              <div className="text-sm text-emerald-600 font-medium">
                {campaign.recipientCount} E-Mails gesendet
                {campaign.sentAt && (
                  <span className="text-slate-400 font-normal">
                    {" "}am {new Date(campaign.sentAt).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Action buttons */}
          {!isSent && (
            <div className="flex items-center gap-3 pt-2 border-t border-slate-100">
              {isDraft && (
                <>
                  <button
                    onClick={handleSave}
                    disabled={saving}
                    className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
                  >
                    <Save className="h-4 w-4" />
                    {saving ? "Wird gespeichert..." : "Entwurf speichern"}
                  </button>
                  <button
                    onClick={() => setShowTestDialog(true)}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Mail className="h-4 w-4" />
                    Test senden
                  </button>
                  <button
                    onClick={handleSchedule}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Clock className="h-4 w-4" />
                    Planen
                  </button>
                  <button
                    onClick={() => setShowSendConfirm(true)}
                    disabled={sending}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <Send className="h-4 w-4" />
                    {sending ? "Wird gesendet..." : "Kampagne senden"}
                  </button>
                </>
              )}
              {campaign.status === "scheduled" && (
                <button
                  onClick={handleSave}
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  <Save className="h-4 w-4" />
                  {saving ? "Wird gespeichert..." : "Speichern"}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Send confirmation dialog */}
      {showSendConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-semibold text-slate-900 mb-2">Kampagne senden?</h3>
            <p className="text-sm text-slate-600 mb-1">
              Die Kampagne <strong>{campaign.name}</strong> wird jetzt an alle berechtigten Empfänger der Liste gesendet.
            </p>
            {campaign.listName && (
              <p className="text-sm text-slate-500 mb-4">
                Liste: {campaign.listName} ({campaign.listMemberCount} Kontakte)
              </p>
            )}
            <p className="text-xs text-amber-600 mb-4">
              Dieser Vorgang kann nicht rückgängig gemacht werden.
            </p>
            <div className="flex justify-end gap-3">
              <button
                onClick={() => setShowSendConfirm(false)}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Abbrechen
              </button>
              <button
                onClick={handleSend}
                disabled={sending}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {sending ? "Wird gesendet..." : "Jetzt senden"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Test email dialog */}
      {showTestDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-semibold text-slate-900 mb-2">Test-E-Mail senden</h3>
            <p className="text-sm text-slate-600 mb-4">
              Sende eine Test-E-Mail um die Kampagne vor dem Versand zu prüfen.
            </p>
            <div className="mb-4">
              <label className="block text-xs font-medium text-slate-600 mb-1">E-Mail-Adresse</label>
              <input
                type="email"
                value={testEmail}
                onChange={(e) => setTestEmail(e.target.value)}
                placeholder="test@example.com"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleTestSend();
                }}
              />
            </div>
            <div className="flex justify-end gap-3">
              <button
                onClick={() => { setShowTestDialog(false); setTestEmail(""); }}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Abbrechen
              </button>
              <button
                onClick={handleTestSend}
                disabled={testSending}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {testSending ? "Wird gesendet..." : "Test senden"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
