"use client";

import { useState, useEffect, useCallback } from "react";
import { PageHeader } from "@/components/admin/page-header";
import {
  Shield,
  Clock,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Search,
  Eye,
  FileText,
  Trash2,
  Edit3,
  Download,
  Ban,
  Lock,
} from "lucide-react";

// ── Types ──

interface GdprRequestData {
  id: string;
  type: string;
  status: string;
  requesterEmail: string;
  requesterName: string | null;
  description: string | null;
  internalNotes: string | null;
  responseText: string | null;
  dueDate: string;
  completedAt: string | null;
  agency: { id: string; name: string } | null;
  user: { id: string; email: string; name: string | null } | null;
  completedBy: { id: string; name: string | null; email: string } | null;
  createdAt: string;
  updatedAt: string;
}

interface Stats {
  total: number;
  offen: number;
  inBearbeitung: number;
  erledigt: number;
  abgelehnt: number;
  overdue: number;
}

// ── Config ──

const TYPE_CONFIG: Record<string, { label: string; icon: typeof Eye; color: string }> = {
  AUSKUNFT: { label: "Auskunft (Art. 15)", icon: Eye, color: "text-blue-600 bg-blue-50" },
  BERICHTIGUNG: { label: "Berichtigung (Art. 16)", icon: Edit3, color: "text-amber-600 bg-amber-50" },
  LOESCHUNG: { label: "Löschung (Art. 17)", icon: Trash2, color: "text-red-600 bg-red-50" },
  EINSCHRAENKUNG: { label: "Einschränkung (Art. 18)", icon: Lock, color: "text-purple-600 bg-purple-50" },
  DATENEXPORT: { label: "Datenexport (Art. 20)", icon: Download, color: "text-emerald-600 bg-emerald-50" },
  WIDERSPRUCH: { label: "Widerspruch (Art. 21)", icon: Ban, color: "text-slate-600 bg-slate-50" },
};

const STATUS_CONFIG: Record<string, { label: string; color: string }> = {
  OFFEN: { label: "Offen", color: "bg-amber-100 text-amber-700" },
  IN_BEARBEITUNG: { label: "In Bearbeitung", color: "bg-blue-100 text-blue-700" },
  ERLEDIGT: { label: "Erledigt", color: "bg-emerald-100 text-emerald-700" },
  ABGELEHNT: { label: "Abgelehnt", color: "bg-red-100 text-red-700" },
};

export default function GdprRequestsPage() {
  const [requests, setRequests] = useState<GdprRequestData[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [selectedRequest, setSelectedRequest] = useState<GdprRequestData | null>(null);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback((signal?: AbortSignal) => {
    const params = new URLSearchParams();
    if (filter !== "all") params.set("status", filter);
    if (search) params.set("search", search);

    fetch(`/api/admin/gdpr-requests?${params}`, { signal })
      .then((res) => {
        if (!res.ok) throw new Error("Fehler beim Laden");
        return res.json();
      })
      .then((json) => {
        if (!signal?.aborted) {
          setRequests(json.requests);
          setStats(json.stats);
        }
      })
      .catch((err) => {
        if (!signal?.aborted) setError(err.message);
      })
      .finally(() => {
        if (!signal?.aborted) setLoading(false);
      });
  }, [filter, search]);

  useEffect(() => {
    const controller = new AbortController();
    loadData(controller.signal);
    return () => controller.abort();
  }, [loadData]);

  async function updateRequest(id: string, data: Record<string, unknown>) {
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/gdpr-requests/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error("Fehler beim Speichern");
      const updated = await res.json();
      setRequests((prev) => prev.map((r) => (r.id === id ? updated : r)));
      setSelectedRequest(updated);
      loadData();
    } catch {
      alert("Fehler beim Speichern");
    } finally {
      setSaving(false);
    }
  }

  function isOverdue(request: GdprRequestData) {
    return (
      ["OFFEN", "IN_BEARBEITUNG"].includes(request.status) &&
      new Date(request.dueDate) < new Date()
    );
  }

  function daysUntilDue(request: GdprRequestData) {
    const diff = new Date(request.dueDate).getTime() - Date.now();
    return Math.ceil(diff / (1000 * 60 * 60 * 24));
  }

  if (loading) {
    return <div className="flex items-center justify-center py-20 text-slate-400">Laden...</div>;
  }
  if (error) {
    return <div className="flex items-center justify-center py-20 text-red-500">{error}</div>;
  }

  return (
    <div>
      <PageHeader
        title="DSGVO-Anfragen"
        description="Verwaltung von Betroffenenrechte-Anfragen (Art. 15–21 DSGVO)"
      />

      {/* Stats */}
      {stats && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-6">
          {[
            { label: "Gesamt", value: stats.total, icon: FileText, color: "text-slate-600" },
            { label: "Offen", value: stats.offen, icon: Clock, color: "text-amber-600" },
            { label: "In Bearbeitung", value: stats.inBearbeitung, icon: Shield, color: "text-blue-600" },
            { label: "Erledigt", value: stats.erledigt, icon: CheckCircle2, color: "text-emerald-600" },
            { label: "Abgelehnt", value: stats.abgelehnt, icon: XCircle, color: "text-red-600" },
            { label: "Überfällig", value: stats.overdue, icon: AlertTriangle, color: stats.overdue > 0 ? "text-red-600" : "text-slate-400" },
          ].map((stat) => (
            <div key={stat.label} className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="flex items-center gap-2 mb-1">
                <stat.icon className={`h-4 w-4 ${stat.color}`} />
                <span className="text-[11px] font-medium text-slate-500">{stat.label}</span>
              </div>
              <p className={`text-xl font-bold ${stat.color}`}>{stat.value}</p>
            </div>
          ))}
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            placeholder="E-Mail oder Name suchen..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 py-2 text-sm focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 outline-none"
          />
        </div>
        <div className="flex gap-1">
          {["all", "OFFEN", "IN_BEARBEITUNG", "ERLEDIGT", "ABGELEHNT"].map((s) => (
            <button
              key={s}
              onClick={() => setFilter(s)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                filter === s
                  ? "bg-slate-900 text-white"
                  : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              {s === "all" ? "Alle" : STATUS_CONFIG[s]?.label || s}
            </button>
          ))}
        </div>
      </div>

      {/* Request List + Detail */}
      <div className="flex gap-4">
        {/* List */}
        <div className={`space-y-2 ${selectedRequest ? "w-1/2" : "w-full"}`}>
          {requests.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-xl bg-emerald-50">
                <Shield className="h-7 w-7 text-emerald-500" />
              </div>
              <h3 className="text-base font-semibold text-slate-700">Keine Anfragen</h3>
              <p className="mt-1.5 text-sm text-slate-500">Es liegen keine DSGVO-Anfragen vor.</p>
            </div>
          ) : (
            requests.map((req) => {
              const typeConf = TYPE_CONFIG[req.type] || TYPE_CONFIG.AUSKUNFT;
              const statusConf = STATUS_CONFIG[req.status] || STATUS_CONFIG.OFFEN;
              const TypeIcon = typeConf.icon;
              const overdue = isOverdue(req);
              const days = daysUntilDue(req);

              return (
                <button
                  key={req.id}
                  onClick={() => setSelectedRequest(req)}
                  className={`w-full text-left rounded-xl border p-4 transition-all hover:shadow-sm ${
                    selectedRequest?.id === req.id
                      ? "border-indigo-300 bg-indigo-50/30 shadow-sm"
                      : overdue
                        ? "border-red-200 bg-red-50/30"
                        : "border-slate-200 bg-white hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${typeConf.color}`}>
                        <TypeIcon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-semibold text-slate-800">
                            {typeConf.label}
                          </span>
                          <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${statusConf.color}`}>
                            {statusConf.label}
                          </span>
                          {overdue && (
                            <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-semibold text-red-700">
                              Überfällig
                            </span>
                          )}
                        </div>
                        <p className="text-[13px] text-slate-600 truncate">{req.requesterEmail}</p>
                        {req.agency && (
                          <p className="text-[11px] text-slate-400">Agentur: {req.agency.name}</p>
                        )}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-[11px] text-slate-400">
                        {new Date(req.createdAt).toLocaleDateString("de-DE")}
                      </p>
                      {["OFFEN", "IN_BEARBEITUNG"].includes(req.status) && (
                        <p className={`text-[11px] font-medium ${overdue ? "text-red-600" : days <= 7 ? "text-amber-600" : "text-slate-400"}`}>
                          {overdue ? `${Math.abs(days)} Tage überfällig` : `${days} Tage verbleibend`}
                        </p>
                      )}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Detail Panel */}
        {selectedRequest && (
          <DetailPanel
            request={selectedRequest}
            onUpdate={updateRequest}
            onClose={() => setSelectedRequest(null)}
            saving={saving}
          />
        )}
      </div>
    </div>
  );
}

// ── Detail Panel ──

function DetailPanel({
  request,
  onUpdate,
  onClose,
  saving,
}: {
  request: GdprRequestData;
  onUpdate: (id: string, data: Record<string, unknown>) => void;
  onClose: () => void;
  saving: boolean;
}) {
  const [notes, setNotes] = useState(request.internalNotes || "");
  const [response, setResponse] = useState(request.responseText || "");
  const typeConf = TYPE_CONFIG[request.type] || TYPE_CONFIG.AUSKUNFT;
  const statusConf = STATUS_CONFIG[request.status] || STATUS_CONFIG.OFFEN;
  const TypeIcon = typeConf.icon;

  // Reset form when request changes
  useEffect(() => {
    setNotes(request.internalNotes || "");
    setResponse(request.responseText || "");
  }, [request.id, request.internalNotes, request.responseText]);

  const isOpen = ["OFFEN", "IN_BEARBEITUNG"].includes(request.status);

  return (
    <div className="w-1/2 rounded-xl border border-slate-200 bg-white p-5 sticky top-4 max-h-[calc(100vh-120px)] overflow-y-auto">
      {/* Header */}
      <div className="flex items-start justify-between mb-4">
        <div className="flex items-center gap-3">
          <div className={`flex h-10 w-10 items-center justify-center rounded-lg ${typeConf.color}`}>
            <TypeIcon className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">{typeConf.label}</h3>
            <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${statusConf.color}`}>
              {statusConf.label}
            </span>
          </div>
        </div>
        <button onClick={onClose} className="text-slate-400 hover:text-slate-600 text-lg">&times;</button>
      </div>

      {/* Info Grid */}
      <div className="grid grid-cols-2 gap-3 mb-5 text-[13px]">
        <div>
          <span className="text-slate-400">Anfragender</span>
          <p className="font-medium text-slate-800">{request.requesterEmail}</p>
          {request.requesterName && <p className="text-slate-500">{request.requesterName}</p>}
        </div>
        <div>
          <span className="text-slate-400">Agentur</span>
          <p className="font-medium text-slate-800">{request.agency?.name || "—"}</p>
        </div>
        <div>
          <span className="text-slate-400">Eingegangen</span>
          <p className="font-medium text-slate-800">
            {new Date(request.createdAt).toLocaleDateString("de-DE", {
              day: "2-digit",
              month: "2-digit",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </p>
        </div>
        <div>
          <span className="text-slate-400">Frist</span>
          <p className={`font-medium ${
            new Date(request.dueDate) < new Date() && isOpen ? "text-red-600" : "text-slate-800"
          }`}>
            {new Date(request.dueDate).toLocaleDateString("de-DE")}
          </p>
        </div>
        {request.completedAt && (
          <>
            <div>
              <span className="text-slate-400">Abgeschlossen</span>
              <p className="font-medium text-slate-800">
                {new Date(request.completedAt).toLocaleDateString("de-DE")}
              </p>
            </div>
            <div>
              <span className="text-slate-400">Bearbeitet von</span>
              <p className="font-medium text-slate-800">
                {request.completedBy?.name || request.completedBy?.email || "—"}
              </p>
            </div>
          </>
        )}
      </div>

      {/* Description */}
      {request.description && (
        <div className="mb-4">
          <label className="text-[12px] font-semibold text-slate-500 uppercase tracking-wider">
            Beschreibung des Anfragenden
          </label>
          <p className="mt-1 rounded-lg bg-slate-50 p-3 text-[13px] text-slate-700">
            {request.description}
          </p>
        </div>
      )}

      {/* Internal Notes */}
      <div className="mb-4">
        <label className="text-[12px] font-semibold text-slate-500 uppercase tracking-wider">
          Interne Notizen
        </label>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Notizen zur Bearbeitung (nur intern sichtbar)..."
          rows={3}
          className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-[13px] focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 outline-none resize-none"
        />
      </div>

      {/* Response Text */}
      <div className="mb-5">
        <label className="text-[12px] font-semibold text-slate-500 uppercase tracking-wider">
          Antwort an Anfragenden
        </label>
        <textarea
          value={response}
          onChange={(e) => setResponse(e.target.value)}
          placeholder="Antworttext für den Anfragenden..."
          rows={3}
          className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-[13px] focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 outline-none resize-none"
        />
      </div>

      {/* Action Buttons */}
      <div className="flex flex-wrap gap-2">
        {/* Save Notes */}
        <button
          onClick={() => onUpdate(request.id, { internalNotes: notes, responseText: response })}
          disabled={saving}
          className="rounded-lg bg-slate-100 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-200 transition-colors disabled:opacity-50"
        >
          Notizen speichern
        </button>

        {/* Status Actions */}
        {request.status === "OFFEN" && (
          <button
            onClick={() => onUpdate(request.id, { status: "IN_BEARBEITUNG", internalNotes: notes, responseText: response })}
            disabled={saving}
            className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-medium text-white hover:bg-blue-700 transition-colors disabled:opacity-50"
          >
            Bearbeitung starten
          </button>
        )}

        {isOpen && (
          <>
            <button
              onClick={() => onUpdate(request.id, { status: "ERLEDIGT", internalNotes: notes, responseText: response })}
              disabled={saving}
              className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-medium text-white hover:bg-emerald-700 transition-colors disabled:opacity-50"
            >
              Als erledigt markieren
            </button>
            <button
              onClick={() => {
                if (!response && !confirm("Ohne Antworttext ablehnen?")) return;
                onUpdate(request.id, { status: "ABGELEHNT", internalNotes: notes, responseText: response });
              }}
              disabled={saving}
              className="rounded-lg bg-red-600 px-3 py-2 text-xs font-medium text-white hover:bg-red-700 transition-colors disabled:opacity-50"
            >
              Ablehnen
            </button>
          </>
        )}
      </div>
    </div>
  );
}
