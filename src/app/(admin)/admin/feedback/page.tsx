"use client";

import { useEffect, useState, useCallback } from "react";
import {
  MessageSquarePlus,
  Search,
  Bug,
  Lightbulb,
  Sparkles,
  Heart,
  HelpCircle,
  Star,
  Clock,
  CheckCircle2,
  Eye,
  CalendarClock,
  XCircle,
  ArrowLeft,
  Loader2,
  Trash2,
  ChevronDown,
  StickyNote,
} from "lucide-react";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface FeedbackItem {
  id: string;
  category: string;
  title: string;
  body: string;
  page: string | null;
  rating: number | null;
  status: string;
  adminNotes: string | null;
  createdAt: string;
  updatedAt: string;
  user: { name: string | null; email: string };
  agency: { name: string } | null;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const CATEGORY_CONFIG: Record<string, { label: string; icon: typeof Bug; color: string; bg: string }> = {
  bug: { label: "Bug", icon: Bug, color: "text-red-600", bg: "bg-red-50 border-red-200" },
  improvement: { label: "Verbesserung", icon: Lightbulb, color: "text-amber-600", bg: "bg-amber-50 border-amber-200" },
  feature_request: { label: "Feature-Wunsch", icon: Sparkles, color: "text-indigo-600", bg: "bg-indigo-50 border-indigo-200" },
  praise: { label: "Lob", icon: Heart, color: "text-emerald-600", bg: "bg-emerald-50 border-emerald-200" },
  other: { label: "Sonstiges", icon: HelpCircle, color: "text-slate-500", bg: "bg-slate-50 border-slate-200" },
};

const STATUS_CONFIG: Record<string, { label: string; color: string; bg: string; icon: typeof Eye }> = {
  new: { label: "Neu", color: "text-amber-600", bg: "bg-amber-50 border-amber-200", icon: Clock },
  reviewed: { label: "Gesehen", color: "text-blue-600", bg: "bg-blue-50 border-blue-200", icon: Eye },
  planned: { label: "Geplant", color: "text-indigo-600", bg: "bg-indigo-50 border-indigo-200", icon: CalendarClock },
  done: { label: "Erledigt", color: "text-emerald-600", bg: "bg-emerald-50 border-emerald-200", icon: CheckCircle2 },
  dismissed: { label: "Abgelehnt", color: "text-slate-500", bg: "bg-slate-50 border-slate-200", icon: XCircle },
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

function StarRating({ rating }: { rating: number | null }) {
  if (!rating) return null;
  return (
    <div className="flex gap-0.5">
      {[1, 2, 3, 4, 5].map((s) => (
        <Star
          key={s}
          className={`h-3 w-3 ${s <= rating ? "fill-amber-400 text-amber-400" : "text-slate-200"}`}
        />
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default function AdminFeedbackPage() {
  const [feedbacks, setFeedbacks] = useState<FeedbackItem[]>([]);
  const [statusCounts, setStatusCounts] = useState<Record<string, number>>({});
  const [categoryCounts, setCategoryCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState("all");
  const [filterCategory, setFilterCategory] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selected, setSelected] = useState<FeedbackItem | null>(null);
  const [adminNotes, setAdminNotes] = useState("");
  const [saving, setSaving] = useState(false);

  const fetchFeedbacks = useCallback(async (signal?: AbortSignal) => {
    const params = new URLSearchParams();
    if (filterStatus !== "all") params.set("status", filterStatus);
    if (filterCategory !== "all") params.set("category", filterCategory);
    if (searchQuery) params.set("search", searchQuery);
    try {
      const res = await fetch(`/api/admin/feedback?${params}`, { signal });
      const data = await res.json();
      if (!signal?.aborted) {
        setFeedbacks(data.feedbacks || []);
        setStatusCounts(data.statusCounts || {});
        setCategoryCounts(data.categoryCounts || {});
        setLoading(false);
      }
    } catch {
      // Ignore abort
    }
  }, [filterStatus, filterCategory, searchQuery]);

  useEffect(() => {
    const controller = new AbortController();
    fetchFeedbacks(controller.signal);
    return () => controller.abort();
  }, [fetchFeedbacks]);

  function openDetail(item: FeedbackItem) {
    setSelected(item);
    setAdminNotes(item.adminNotes || "");
  }

  async function changeStatus(newStatus: string) {
    if (!selected) return;
    setSaving(true);
    const res = await fetch(`/api/admin/feedback/${selected.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: newStatus }),
    });
    const updated = await res.json();
    setSelected(updated);
    setSaving(false);
    fetchFeedbacks();
  }

  async function saveNotes() {
    if (!selected) return;
    setSaving(true);
    const res = await fetch(`/api/admin/feedback/${selected.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ adminNotes }),
    });
    const updated = await res.json();
    setSelected(updated);
    setSaving(false);
  }

  async function deleteFeedback() {
    if (!selected) return;
    if (!confirm("Feedback wirklich löschen?")) return;
    await fetch(`/api/admin/feedback/${selected.id}`, { method: "DELETE" });
    setSelected(null);
    fetchFeedbacks();
  }

  const totalNew = statusCounts.new || 0;

  // ─── Detail View ───────────────────────────────────────────────────────────
  if (selected) {
    const cat = CATEGORY_CONFIG[selected.category] || CATEGORY_CONFIG.other;
    const st = STATUS_CONFIG[selected.status] || STATUS_CONFIG.new;
    const CatIcon = cat.icon;

    return (
      <div className="max-w-3xl">
        <button
          onClick={() => { setSelected(null); fetchFeedbacks(); }}
          className="mb-5 flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800 transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Zurück zur Übersicht
        </button>

        {/* Header Card */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 mb-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 mb-2">
                <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${cat.bg} ${cat.color}`}>
                  <CatIcon className="h-3 w-3" />
                  {cat.label}
                </span>
                <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${st.bg} ${st.color}`}>
                  {st.label}
                </span>
                <StarRating rating={selected.rating} />
              </div>
              <h1 className="text-lg font-semibold text-slate-900">{selected.title}</h1>
              <div className="flex items-center gap-3 mt-2 text-xs text-slate-400">
                <span>{selected.user.name || selected.user.email}</span>
                {selected.agency && <span>({selected.agency.name})</span>}
                <span>{timeAgo(selected.createdAt)}</span>
                {selected.page && <span className="font-mono text-[11px]">{selected.page}</span>}
              </div>
            </div>

            <div className="flex items-center gap-2">
              {/* Status Dropdown */}
              <div className="relative">
                <select
                  value={selected.status}
                  onChange={(e) => changeStatus(e.target.value)}
                  disabled={saving}
                  className="appearance-none rounded-lg border border-slate-200 bg-white px-3 py-1.5 pr-8 text-xs font-medium text-slate-700 outline-none focus:border-indigo-300 cursor-pointer"
                >
                  <option value="new">Neu</option>
                  <option value="reviewed">Gesehen</option>
                  <option value="planned">Geplant</option>
                  <option value="done">Erledigt</option>
                  <option value="dismissed">Abgelehnt</option>
                </select>
                <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 h-3 w-3 text-slate-400 pointer-events-none" />
              </div>

              {/* Delete */}
              <button
                onClick={deleteFeedback}
                className="rounded-lg border border-slate-200 p-1.5 text-slate-400 hover:text-red-500 hover:border-red-200 transition-all"
                title="Löschen"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 mb-4">
          <p className="text-sm leading-relaxed text-slate-700 whitespace-pre-wrap">
            {selected.body}
          </p>
        </div>

        {/* Admin Notes */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6">
          <div className="flex items-center gap-2 mb-3">
            <StickyNote className="h-4 w-4 text-slate-400" />
            <h2 className="text-sm font-semibold text-slate-700">Interne Notizen</h2>
          </div>
          <textarea
            value={adminNotes}
            onChange={(e) => setAdminNotes(e.target.value)}
            placeholder="Notizen zu diesem Feedback…"
            rows={3}
            className="w-full rounded-lg border border-slate-200 bg-slate-50/50 px-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-indigo-300 focus:ring-2 focus:ring-indigo-100 transition-all resize-none"
          />
          <div className="flex justify-end mt-3">
            <button
              onClick={saveNotes}
              disabled={saving}
              className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-40 transition-all"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Notizen speichern
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ─── List View ─────────────────────────────────────────────────────────────
  return (
    <div>
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <div className="flex items-center gap-3 mb-1">
            <MessageSquarePlus className="h-5 w-5 text-indigo-500" />
            <h1 className="text-2xl font-semibold text-slate-900">User-Feedback</h1>
            {totalNew > 0 && (
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-700">
                {totalNew} neu
              </span>
            )}
          </div>
          <p className="text-sm text-slate-500">
            Feedback, Verbesserungsvorschläge und Feature-Wünsche deiner User.
          </p>
        </div>
      </div>

      {/* Category Quick Stats */}
      <div className="grid grid-cols-5 gap-3 mb-6">
        {Object.entries(CATEGORY_CONFIG).map(([key, cat]) => {
          const CIcon = cat.icon;
          const count = categoryCounts[key] || 0;
          return (
            <button
              key={key}
              onClick={() => setFilterCategory(filterCategory === key ? "all" : key)}
              className={`rounded-xl border p-3 text-center transition-all ${
                filterCategory === key
                  ? `${cat.bg} ${cat.color}`
                  : "border-slate-100 bg-white text-slate-500 hover:border-slate-200"
              }`}
            >
              <CIcon className="h-4 w-4 mx-auto mb-1" />
              <p className="text-[11px] font-medium">{cat.label}</p>
              <p className="text-lg font-semibold mt-0.5">{count}</p>
            </button>
          );
        })}
      </div>

      {/* Filters */}
      <div className="flex items-center gap-3 mb-6">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            placeholder="Feedback durchsuchen…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-indigo-300 focus:ring-2 focus:ring-indigo-100 transition-all"
          />
        </div>
        <div className="flex rounded-xl border border-slate-200 bg-white overflow-hidden">
          {[
            { key: "all", label: "Alle" },
            { key: "new", label: "Neu" },
            { key: "reviewed", label: "Gesehen" },
            { key: "planned", label: "Geplant" },
            { key: "done", label: "Erledigt" },
            { key: "dismissed", label: "Abgelehnt" },
          ].map((f) => (
            <button
              key={f.key}
              onClick={() => setFilterStatus(f.key)}
              className={`px-3 py-2 text-xs font-medium transition-all ${
                filterStatus === f.key
                  ? "bg-indigo-50 text-indigo-700"
                  : "text-slate-500 hover:text-slate-700 hover:bg-slate-50"
              }`}
            >
              {f.label}
              {f.key !== "all" && statusCounts[f.key] ? (
                <span className="ml-1 text-[10px] opacity-60">({statusCounts[f.key]})</span>
              ) : null}
            </button>
          ))}
        </div>
      </div>

      {/* Feedback List */}
      {loading ? (
        <div className="py-20 text-center">
          <Loader2 className="mx-auto h-5 w-5 animate-spin text-slate-300" />
        </div>
      ) : feedbacks.length === 0 ? (
        <div className="rounded-xl border border-slate-100 bg-slate-50/50 py-16 text-center">
          <CheckCircle2 className="mx-auto h-6 w-6 text-emerald-300 mb-2" />
          <p className="text-sm text-slate-500">Kein Feedback gefunden</p>
        </div>
      ) : (
        <div className="space-y-2">
          {feedbacks.map((item) => {
            const cat = CATEGORY_CONFIG[item.category] || CATEGORY_CONFIG.other;
            const st = STATUS_CONFIG[item.status] || STATUS_CONFIG.new;
            const CatIcon = cat.icon;

            return (
              <button
                key={item.id}
                onClick={() => openDetail(item)}
                className="group w-full flex items-center gap-4 rounded-xl border border-slate-100 bg-white px-5 py-4 text-left hover:border-slate-200 hover:shadow-sm transition-all"
              >
                {/* Category Icon */}
                <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${cat.bg}`}>
                  <CatIcon className={`h-4 w-4 ${cat.color}`} />
                </div>

                {/* Content */}
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-slate-800 truncate group-hover:text-indigo-600 transition-colors">
                    {item.title}
                  </p>
                  <div className="flex items-center gap-2 mt-1 text-[11px] text-slate-400">
                    <span>{item.user.name || item.user.email}</span>
                    {item.agency && <span>· {item.agency.name}</span>}
                    {item.page && <span className="font-mono">· {item.page}</span>}
                  </div>
                </div>

                {/* Meta */}
                <div className="flex items-center gap-3 shrink-0">
                  <StarRating rating={item.rating} />
                  <div className="flex items-center gap-1 text-[11px] text-slate-400">
                    <Clock className="h-3 w-3" />
                    {timeAgo(item.createdAt)}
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
