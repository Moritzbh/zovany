"use client";

import { useEffect, useState, useCallback } from "react";
import {
  MessageSquare,
  Search,
  Clock,
  CheckCircle2,
  AlertCircle,
  Send,
  ArrowLeft,
  User,
  Shield,
  ChevronDown,
  Loader2,
} from "lucide-react";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface TicketListItem {
  id: string;
  ticketNumber: string;
  subject: string;
  category: string;
  priority: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  user: { name: string | null; email: string };
  agency: { name: string } | null;
  _count: { messages: number };
}

interface Message {
  id: string;
  senderType: string;
  senderName: string;
  senderEmail: string;
  body: string;
  createdAt: string;
}

interface TicketDetail {
  id: string;
  ticketNumber: string;
  subject: string;
  category: string;
  priority: string;
  status: string;
  createdAt: string;
  user: { name: string | null; email: string };
  agency: { name: string } | null;
  messages: Message[];
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const CATEGORY_LABELS: Record<string, string> = {
  technical: "Technisch",
  billing: "Abrechnung",
  meta: "Meta",
  creatives: "Creatives",
  brain: "Brain",
  campaigns: "Kampagnen",
  feature: "Feature",
  other: "Sonstiges",
};

const STATUS_CONFIG: Record<string, { label: string; color: string; bg: string }> = {
  open: { label: "Offen", color: "text-amber-600", bg: "bg-amber-50 border-amber-200" },
  in_progress: { label: "In Bearbeitung", color: "text-blue-600", bg: "bg-blue-50 border-blue-200" },
  resolved: { label: "Gelöst", color: "text-emerald-600", bg: "bg-emerald-50 border-emerald-200" },
  closed: { label: "Geschlossen", color: "text-slate-500", bg: "bg-slate-50 border-slate-200" },
};

function timeAgo(dateStr: string): string {
  const now = new Date();
  const date = new Date(dateStr);
  const diffMs = now.getTime() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return "gerade eben";
  if (diffMin < 60) return `vor ${diffMin}m`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `vor ${diffH}h`;
  const diffD = Math.floor(diffH / 24);
  if (diffD < 7) return `vor ${diffD}d`;
  return date.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "2-digit" });
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default function AdminSupportPage() {
  const [tickets, setTickets] = useState<TicketListItem[]>([]);
  const [statusCounts, setStatusCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedTicket, setSelectedTicket] = useState<TicketDetail | null>(null);
  const [replyText, setReplyText] = useState("");
  const [sending, setSending] = useState(false);
  const [statusChanging, setStatusChanging] = useState(false);

  const fetchTickets = useCallback(async (signal?: AbortSignal) => {
    const params = new URLSearchParams();
    if (filterStatus !== "all") params.set("status", filterStatus);
    if (searchQuery) params.set("search", searchQuery);
    try {
      const res = await fetch(`/api/admin/support?${params}`, { signal });
      const data = await res.json();
      if (!signal?.aborted) {
        setTickets(data.tickets || []);
        setStatusCounts(data.statusCounts || {});
        setLoading(false);
      }
    } catch {
      // Ignore abort errors
    }
  }, [filterStatus, searchQuery]);

  useEffect(() => {
    const controller = new AbortController();
    fetchTickets(controller.signal);
    return () => controller.abort();
  }, [fetchTickets]);

  const openTicket = async (id: string) => {
    const res = await fetch(`/api/admin/support/${id}`);
    const data = await res.json();
    setSelectedTicket(data);
  };

  const sendReply = async () => {
    if (!selectedTicket || !replyText.trim()) return;
    setSending(true);
    const res = await fetch(`/api/admin/support/${selectedTicket.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reply: replyText }),
    });
    const updated = await res.json();
    setSelectedTicket(updated);
    setReplyText("");
    setSending(false);
    fetchTickets();
  };

  const changeStatus = async (newStatus: string) => {
    if (!selectedTicket) return;
    setStatusChanging(true);
    const res = await fetch(`/api/admin/support/${selectedTicket.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: newStatus }),
    });
    const updated = await res.json();
    setSelectedTicket(updated);
    setStatusChanging(false);
    fetchTickets();
  };

  const totalOpen = (statusCounts.open || 0) + (statusCounts.in_progress || 0);

  // ─── Ticket Detail View ──────────────────────────────────────────────────
  if (selectedTicket) {
    const st = STATUS_CONFIG[selectedTicket.status] || STATUS_CONFIG.open;
    return (
      <div className="max-w-4xl">
        {/* Back button */}
        <button
          onClick={() => { setSelectedTicket(null); fetchTickets(); }}
          className="mb-5 flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800 transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Zurück zur Übersicht
        </button>

        {/* Ticket header */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 mb-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="text-xs font-mono text-slate-400">{selectedTicket.ticketNumber}</span>
                <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${st.bg} ${st.color}`}>
                  {st.label}
                </span>
                {selectedTicket.priority === "high" && (
                  <span className="inline-flex items-center rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-600">
                    Dringend
                  </span>
                )}
              </div>
              <h1 className="text-lg font-semibold text-slate-900">{selectedTicket.subject}</h1>
              <div className="flex items-center gap-3 mt-2 text-xs text-slate-400">
                <span>{selectedTicket.user.name || selectedTicket.user.email}</span>
                {selectedTicket.agency && <span>({selectedTicket.agency.name})</span>}
                <span>{CATEGORY_LABELS[selectedTicket.category] || selectedTicket.category}</span>
                <span>{timeAgo(selectedTicket.createdAt)}</span>
              </div>
            </div>

            {/* Status dropdown */}
            <div className="relative">
              <select
                value={selectedTicket.status}
                onChange={(e) => changeStatus(e.target.value)}
                disabled={statusChanging}
                className="appearance-none rounded-lg border border-slate-200 bg-white px-3 py-1.5 pr-8 text-xs font-medium text-slate-700 outline-none focus:border-indigo-300 cursor-pointer"
              >
                <option value="open">Offen</option>
                <option value="in_progress">In Bearbeitung</option>
                <option value="resolved">Gelöst</option>
                <option value="closed">Geschlossen</option>
              </select>
              <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 h-3 w-3 text-slate-400 pointer-events-none" />
            </div>
          </div>
        </div>

        {/* Messages */}
        <div className="space-y-3 mb-4">
          {selectedTicket.messages.map((msg) => {
            const isAdmin = msg.senderType === "admin";
            return (
              <div
                key={msg.id}
                className={`rounded-2xl border p-5 ${
                  isAdmin
                    ? "border-indigo-100 bg-indigo-50/30 ml-8"
                    : "border-slate-200 bg-white mr-8"
                }`}
              >
                <div className="flex items-center gap-2 mb-2">
                  <div className={`flex h-6 w-6 items-center justify-center rounded-full ${
                    isAdmin ? "bg-indigo-100" : "bg-slate-100"
                  }`}>
                    {isAdmin ? (
                      <Shield className="h-3 w-3 text-indigo-600" />
                    ) : (
                      <User className="h-3 w-3 text-slate-500" />
                    )}
                  </div>
                  <span className="text-xs font-medium text-slate-700">{msg.senderName}</span>
                  <span className="text-[11px] text-slate-400">{timeAgo(msg.createdAt)}</span>
                  {isAdmin && (
                    <span className="text-[10px] font-medium text-indigo-500">Support</span>
                  )}
                </div>
                <div className="text-sm leading-relaxed text-slate-600 whitespace-pre-wrap pl-8">
                  {msg.body}
                </div>
              </div>
            );
          })}
        </div>

        {/* Reply box */}
        {selectedTicket.status !== "closed" && (
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <textarea
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              placeholder="Antwort schreiben…"
              rows={4}
              className="w-full rounded-lg border border-slate-200 bg-slate-50/50 px-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-indigo-300 focus:ring-2 focus:ring-indigo-100 transition-all resize-none"
            />
            <div className="flex items-center justify-between mt-3">
              <p className="text-[11px] text-slate-400">
                Antwort wird per E-Mail an {selectedTicket.user.email} gesendet
              </p>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    sendReply();
                    changeStatus("resolved");
                  }}
                  disabled={!replyText.trim() || sending}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-40 transition-all"
                >
                  Antworten & Schließen
                </button>
                <button
                  onClick={sendReply}
                  disabled={!replyText.trim() || sending}
                  className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-40 transition-all"
                >
                  {sending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  Antworten
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ─── Ticket List View ────────────────────────────────────────────────────
  return (
    <div>
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <div className="flex items-center gap-3 mb-1">
            <MessageSquare className="h-5 w-5 text-indigo-500" />
            <h1 className="text-2xl font-semibold text-slate-900">Support-Tickets</h1>
            {totalOpen > 0 && (
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-700">
                {totalOpen} offen
              </span>
            )}
          </div>
          <p className="text-sm text-slate-500">Alle Support-Anfragen verwalten und beantworten.</p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex items-center gap-3 mb-6">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            placeholder="Tickets durchsuchen…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-indigo-300 focus:ring-2 focus:ring-indigo-100 transition-all"
          />
        </div>
        <div className="flex rounded-xl border border-slate-200 bg-white overflow-hidden">
          {[
            { key: "all", label: "Alle" },
            { key: "open", label: "Offen" },
            { key: "in_progress", label: "Bearbeitung" },
            { key: "resolved", label: "Gelöst" },
            { key: "closed", label: "Geschlossen" },
          ].map((f) => (
            <button
              key={f.key}
              onClick={() => setFilterStatus(f.key)}
              className={`px-3.5 py-2 text-xs font-medium transition-all ${
                filterStatus === f.key
                  ? "bg-indigo-50 text-indigo-700"
                  : "text-slate-500 hover:text-slate-700 hover:bg-slate-50"
              }`}
            >
              {f.label}
              {statusCounts[f.key] ? (
                <span className="ml-1 text-[10px] opacity-60">({statusCounts[f.key]})</span>
              ) : null}
            </button>
          ))}
        </div>
      </div>

      {/* Ticket List */}
      {loading ? (
        <div className="py-20 text-center">
          <Loader2 className="mx-auto h-5 w-5 animate-spin text-slate-300" />
        </div>
      ) : tickets.length === 0 ? (
        <div className="rounded-xl border border-slate-100 bg-slate-50/50 py-16 text-center">
          <CheckCircle2 className="mx-auto h-6 w-6 text-emerald-300 mb-2" />
          <p className="text-sm text-slate-500">Keine Tickets gefunden</p>
        </div>
      ) : (
        <div className="space-y-2">
          {tickets.map((ticket) => {
            const st = STATUS_CONFIG[ticket.status] || STATUS_CONFIG.open;
            return (
              <button
                key={ticket.id}
                onClick={() => openTicket(ticket.id)}
                className="group w-full flex items-center gap-4 rounded-xl border border-slate-100 bg-white px-5 py-4 text-left hover:border-slate-200 hover:shadow-sm transition-all"
              >
                {/* Status dot */}
                <div className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                  ticket.status === "open" ? "bg-amber-400" :
                  ticket.status === "in_progress" ? "bg-blue-400" :
                  ticket.status === "resolved" ? "bg-emerald-400" : "bg-slate-300"
                }`} />

                {/* Content */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-0.5">
                    <span className="text-[11px] font-mono text-slate-400">{ticket.ticketNumber}</span>
                    {ticket.priority === "high" && (
                      <AlertCircle className="h-3 w-3 text-red-400" />
                    )}
                  </div>
                  <p className="text-sm font-medium text-slate-800 truncate group-hover:text-indigo-600 transition-colors">
                    {ticket.subject}
                  </p>
                  <div className="flex items-center gap-2 mt-1 text-[11px] text-slate-400">
                    <span>{ticket.user.name || ticket.user.email}</span>
                    {ticket.agency && <span>· {ticket.agency.name}</span>}
                    <span>· {CATEGORY_LABELS[ticket.category] || ticket.category}</span>
                  </div>
                </div>

                {/* Meta */}
                <div className="flex items-center gap-4 shrink-0">
                  <div className="flex items-center gap-1 text-[11px] text-slate-400">
                    <MessageSquare className="h-3 w-3" />
                    {ticket._count.messages}
                  </div>
                  <div className="flex items-center gap-1 text-[11px] text-slate-400">
                    <Clock className="h-3 w-3" />
                    {timeAgo(ticket.createdAt)}
                  </div>
                  <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${st.bg} ${st.color}`}>
                    {st.label}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
