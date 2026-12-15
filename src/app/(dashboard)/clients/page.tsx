"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Plus,
  Globe,
  Loader2,
  Trash2,
  Search,
  SlidersHorizontal,
  FileDown,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

interface Client {
  id: string;
  name: string;
  website: string | null;
  industry: string | null;
  workflowStatus: string;
  updatedAt: string;
  styleguide: { id: string; status: string } | null;
  _count: {
    campaigns: number;
    strategies: number;
    competitors: number;
    creativeBatches: number;
  };
}

const WORKFLOW_CONFIG: Record<
  string,
  { label: string; bg: string; text: string; dot: string }
> = {
  COMPLETE: {
    label: "Abgeschlossen",
    bg: "bg-emerald-50",
    text: "text-emerald-700",
    dot: "bg-emerald-500",
  },
  READY: {
    label: "Bereit",
    bg: "bg-blue-50",
    text: "text-blue-700",
    dot: "bg-blue-500",
  },
  ANALYZING: {
    label: "Analyse läuft",
    bg: "bg-orange-50",
    text: "text-orange-700",
    dot: "bg-orange-500",
  },
  STRATEGY_PENDING: {
    label: "Strategie ausstehend",
    bg: "bg-amber-50",
    text: "text-amber-700",
    dot: "bg-amber-500",
  },
  IDLE: {
    label: "Inaktiv",
    bg: "bg-slate-50",
    text: "text-slate-500",
    dot: "bg-slate-400",
  },
};

function getRelativeTime(dateStr: string): string {
  const now = new Date();
  const date = new Date(dateStr);
  const diffMs = now.getTime() - date.getTime();
  const diffSeconds = Math.floor(diffMs / 1000);
  const diffMinutes = Math.floor(diffSeconds / 60);
  const diffHours = Math.floor(diffMinutes / 60);
  const diffDays = Math.floor(diffHours / 24);
  const diffWeeks = Math.floor(diffDays / 7);
  const diffMonths = Math.floor(diffDays / 30);

  if (diffMinutes < 1) return "gerade eben";
  if (diffMinutes < 60)
    return `vor ${diffMinutes} Minute${diffMinutes > 1 ? "n" : ""}`;
  if (diffHours < 24)
    return `vor ${diffHours} Stunde${diffHours > 1 ? "n" : ""}`;
  if (diffDays === 1) return "vor 1 Tag";
  if (diffDays < 7) return `vor ${diffDays} Tagen`;
  if (diffWeeks === 1) return "vor 1 Woche";
  if (diffWeeks < 5) return `vor ${diffWeeks} Wochen`;
  if (diffMonths === 1) return "vor 1 Monat";
  return `vor ${diffMonths} Monaten`;
}

function getInitials(name: string): string {
  return name
    .split(" ")
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

function StatusBadge({ status }: { status: string }) {
  const config = WORKFLOW_CONFIG[status] ?? WORKFLOW_CONFIG.IDLE;
  const isSpinning = status === "ANALYZING";

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold ${config.bg} ${config.text}`}
    >
      {isSpinning ? (
        <Loader2 className="h-3 w-3 animate-spin" />
      ) : (
        <span className={`h-1.5 w-1.5 rounded-full ${config.dot}`} />
      )}
      {config.label}
    </span>
  );
}

function CardSkeleton() {
  return (
    <div className="bg-white p-6 rounded-[20px] animate-pulse">
      <div className="flex items-start gap-4 mb-4">
        <div className="w-12 h-12 rounded-xl bg-slate-100" />
        <div className="flex-1">
          <div className="h-5 w-32 rounded-md bg-slate-100 mb-2" />
          <div className="h-3 w-20 rounded-md bg-slate-50" />
        </div>
        <div className="h-6 w-20 rounded-full bg-slate-100" />
      </div>
      <div className="h-4 w-48 rounded-md bg-slate-50 mb-6" />
      <div className="grid grid-cols-3 gap-4 border-t border-slate-50 pt-4">
        <div>
          <div className="h-2.5 w-14 rounded bg-slate-50 mb-2" />
          <div className="h-5 w-6 rounded bg-slate-100" />
        </div>
        <div>
          <div className="h-2.5 w-16 rounded bg-slate-50 mb-2" />
          <div className="h-5 w-6 rounded bg-slate-100" />
        </div>
        <div>
          <div className="h-2.5 w-12 rounded bg-slate-50 mb-2" />
          <div className="h-5 w-6 rounded bg-slate-100" />
        </div>
      </div>
    </div>
  );
}

type StatusFilter = "ALL" | "READY" | "COMPLETE" | "ANALYZING" | "STRATEGY_PENDING" | "IDLE";

const STATUS_FILTER_LABELS: Record<StatusFilter, string> = {
  ALL: "Alle Status",
  READY: "Bereit",
  COMPLETE: "Abgeschlossen",
  ANALYZING: "Analyse läuft",
  STRATEGY_PENDING: "Strategie ausstehend",
  IDLE: "Inaktiv",
};

export default function ClientsPage() {
  const router = useRouter();
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [filterOpen, setFilterOpen] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [error, setError] = useState(false);

  const fetchClients = useCallback(() => {
    setError(false);
    fetch("/api/clients")
      .then((res) => {
        if (!res.ok) throw new Error("Fetch failed");
        return res.json();
      })
      .then((data) => {
        setClients(data.clients || []);
        setLoading(false);
      })
      .catch(() => {
        setError(true);
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    fetchClients();
  }, [fetchClients]);

  const handleDelete = async (clientId: string) => {
    setDeletingId(clientId);
    try {
      const res = await fetch(`/api/clients/${clientId}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Löschen fehlgeschlagen");
      setClients((prev) => prev.filter((c) => c.id !== clientId));
      toast.success("Kunde gelöscht");
    } catch {
      toast.error("Kunde konnte nicht gelöscht werden");
    } finally {
      setDeletingId(null);
      setConfirmDeleteId(null);
    }
  };

  const filteredClients = clients.filter((c) => {
    const matchesSearch =
      c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (c.industry &&
        c.industry.toLowerCase().includes(searchQuery.toLowerCase()));
    if (!matchesSearch) return false;
    if (statusFilter === "ALL") return true;
    return c.workflowStatus === statusFilter;
  });

  const statusCounts = clients.reduce<Record<StatusFilter, number>>(
    (acc, c) => {
      acc.ALL++;
      const k = (c.workflowStatus as StatusFilter) || "IDLE";
      if (k in acc) acc[k]++;
      return acc;
    },
    { ALL: 0, READY: 0, COMPLETE: 0, ANALYZING: 0, STRATEGY_PENDING: 0, IDLE: 0 }
  );

  const totalCampaigns = clients.reduce(
    (sum, c) => sum + c._count.campaigns,
    0
  );
  const totalBatches = clients.reduce(
    (sum, c) => sum + c._count.creativeBatches,
    0
  );

  return (
    <div className="space-y-8 pb-24 animate-app-fade-in">
      {/* Page Header */}
      <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-4xl font-extrabold tracking-tight text-slate-900">
            Aktives Portfolio
          </h1>
          <p className="mt-2 text-[14px] text-slate-500">
            {loading
              ? "Lade Kunden..."
              : `Übersicht aller ${clients.length} aktiven Kunden. Daten werden in Echtzeit synchronisiert.`}
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <div className="relative">
            <button
              onClick={() => setFilterOpen((v) => !v)}
              className={`inline-flex items-center gap-2 rounded-xl border bg-white px-4 py-2.5 text-[13px] font-medium transition-colors ${
                statusFilter !== "ALL"
                  ? "border-orange-200 text-orange-600 bg-orange-50"
                  : "border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              <SlidersHorizontal className="h-4 w-4" />
              {statusFilter === "ALL" ? "Filter" : STATUS_FILTER_LABELS[statusFilter]}
              {statusFilter !== "ALL" && (
                <span className="ml-1 rounded-full bg-white px-1.5 py-0.5 text-[10px] font-bold text-orange-600 border border-orange-200">
                  {statusCounts[statusFilter]}
                </span>
              )}
            </button>
            {filterOpen && (
              <>
                <button
                  type="button"
                  onClick={() => setFilterOpen(false)}
                  aria-hidden="true"
                  className="fixed inset-0 z-30 cursor-default"
                />
                <div className="absolute right-0 top-full mt-2 z-40 w-56 rounded-xl border border-slate-100 bg-white shadow-lg overflow-hidden">
                  {(Object.keys(STATUS_FILTER_LABELS) as StatusFilter[]).map((key) => (
                    <button
                      key={key}
                      onClick={() => {
                        setStatusFilter(key);
                        setFilterOpen(false);
                      }}
                      className={`w-full flex items-center justify-between px-4 py-2.5 text-[13px] hover:bg-slate-50 ${
                        statusFilter === key ? "bg-orange-50 text-orange-600 font-semibold" : "text-slate-700"
                      }`}
                    >
                      <span>{STATUS_FILTER_LABELS[key]}</span>
                      <span className="text-[11px] text-slate-400">{statusCounts[key]}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
          <Link href="/clients/new">
            <button className="inline-flex items-center gap-2 rounded-xl bg-orange-500 px-5 py-2.5 text-[13px] font-bold text-white hover:bg-orange-600 transition-colors shadow-sm">
              <Plus className="h-4 w-4" />
              Kunde importieren
            </button>
          </Link>
        </div>
      </div>

      {/* Search */}
      {!loading && clients.length > 0 && (
        <div className="relative animate-app-fade-in">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            placeholder="Kunden durchsuchen..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full h-11 rounded-xl border border-slate-200 bg-white pl-11 pr-4 text-[13px] text-slate-900 placeholder:text-slate-400 focus:border-orange-300 focus:ring-2 focus:ring-orange-100 focus:outline-none transition-all duration-200"
          />
        </div>
      )}

      {/* Content */}
      {loading ? (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <CardSkeleton key={i} />
          ))}
        </div>
      ) : error ? (
        <div className="flex flex-col items-center justify-center rounded-[20px] border-2 border-dashed border-red-100 bg-red-50/30 py-16 animate-app-fade-in">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white border border-red-100 shadow-sm">
            <Globe className="h-6 w-6 text-red-400" />
          </div>
          <h3 className="mt-5 text-[17px] font-semibold text-slate-900">
            Fehler beim Laden
          </h3>
          <p className="mt-2 max-w-[280px] text-center text-[13px] text-slate-500 leading-relaxed">
            Die Kundenliste konnte nicht geladen werden. Bitte versuche es erneut.
          </p>
          <button
            onClick={() => {
              setLoading(true);
              fetchClients();
            }}
            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-[13px] font-bold text-white hover:bg-slate-800 transition-colors shadow-sm"
          >
            Erneut versuchen
          </button>
        </div>
      ) : clients.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-[20px] border-2 border-dashed border-slate-200 bg-slate-50/50 py-20 animate-app-fade-in-up">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white border border-slate-100 shadow-sm">
            <Globe className="h-6 w-6 text-slate-400" />
          </div>
          <h3 className="mt-5 text-[17px] font-semibold text-slate-900">
            Noch keine Kunden
          </h3>
          <p className="mt-2 max-w-[280px] text-center text-[13px] text-slate-500 leading-relaxed">
            Importiere deinen ersten Kunden, um mit der automatisierten
            Ad-Erstellung zu starten.
          </p>
          <Link href="/clients/new" className="mt-6">
            <button className="inline-flex items-center gap-2 rounded-xl bg-orange-500 px-5 py-2.5 text-[13px] font-bold text-white hover:bg-orange-600 transition-colors shadow-sm">
              <Plus className="h-4 w-4" />
              Ersten Kunden importieren
            </button>
          </Link>
        </div>
      ) : (
        <>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {filteredClients.map((client, i) => (
              <div
                key={client.id}
                onClick={() => router.push(`/clients/${client.id}`)}
                className={`bg-white p-6 rounded-[20px] relative overflow-hidden group hover:shadow-2xl transition-all duration-300 cursor-pointer animate-app-fade-in-up app-stagger-${Math.min(i + 1, 6)}`}
              >
                {/* Top: Client name + industry + status badge */}
                <div className="flex justify-between items-start mb-4">
                  <div className="flex items-center gap-4 min-w-0">
                    <div className="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center text-slate-500 font-bold text-lg shrink-0">
                      {getInitials(client.name)}
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-bold text-lg text-slate-900 truncate">
                        {client.name}
                      </h3>
                      <span className="text-[10px] uppercase tracking-widest font-bold text-slate-400">
                        {client.industry || "Kunde"}
                      </span>
                    </div>
                  </div>
                  <StatusBadge status={client.workflowStatus} />
                </div>

                {/* Description or website */}
                <p className="text-sm text-slate-500 mb-6 truncate">
                  {client.website || "Kein Website hinterlegt"}
                </p>

                {/* Stats grid */}
                <div className="grid grid-cols-3 gap-4 border-t border-slate-50 pt-4">
                  <div>
                    <p className="text-[10px] text-slate-400 font-bold uppercase mb-1">
                      Strategien
                    </p>
                    <p className="font-bold text-slate-900">
                      {client._count.strategies}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-400 font-bold uppercase mb-1">
                      Kampagnen
                    </p>
                    <p className="font-bold text-slate-900">
                      {client._count.campaigns}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-400 font-bold uppercase mb-1">
                      Batches
                    </p>
                    <p className="font-bold text-slate-900">
                      {client._count.creativeBatches}
                    </p>
                  </div>
                </div>

                {/* Styleguide badge + last updated */}
                {client.styleguide && (
                  <div className="mt-3 flex items-center justify-between">
                    <span className="text-[10px] font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-full">
                      Styleguide
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {getRelativeTime(client.updatedAt)}
                    </span>
                  </div>
                )}

                {/* Delete button — hover only */}
                <button
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setConfirmDeleteId(client.id);
                  }}
                  className="absolute right-4 top-4 rounded-lg p-1.5 text-slate-300 opacity-0 group-hover:opacity-100 transition-all duration-200 hover:bg-red-50 hover:text-red-500"
                  title="Kunde löschen"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}

            {/* Add New Client Placeholder Card */}
            <Link href="/clients/new">
              <div className="bg-white p-6 rounded-[20px] border-2 border-dashed border-slate-100 flex flex-col items-center justify-center text-center group cursor-pointer hover:border-orange-300 transition-all min-h-[240px]">
                <div className="w-12 h-12 rounded-full bg-slate-50 flex items-center justify-center mb-4 group-hover:bg-orange-50 transition-colors">
                  <Plus className="h-5 w-5 text-slate-400 group-hover:text-orange-500" />
                </div>
                <h3 className="font-bold text-slate-400 group-hover:text-orange-500 transition-colors">
                  Neuen Kunden importieren
                </h3>
                <p className="text-xs text-slate-300 mt-1">
                  Tracking und Budget einrichten
                </p>
              </div>
            </Link>
          </div>

          {/* No search results */}
          {filteredClients.length === 0 && searchQuery && (
            <div className="flex flex-col items-center justify-center py-16 animate-app-fade-in">
              <Search className="h-6 w-6 text-slate-300" />
              <p className="mt-3 text-[14px] text-slate-500">
                Keine Kunden für &ldquo;{searchQuery}&rdquo; gefunden
              </p>
            </div>
          )}
        </>
      )}

      {/* Bottom Summary Bar (fixed) */}
      {!loading && clients.length > 0 && (
        <footer className="fixed bottom-0 left-[240px] right-0 bg-white/90 backdrop-blur-md px-8 py-4 flex items-center justify-between border-t border-slate-100 z-30">
          <div className="flex items-center gap-8">
            <div>
              <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">
                Kunden Gesamt
              </p>
              <p className="text-xl font-extrabold text-slate-900">
                {clients.length}
              </p>
            </div>
            <div className="h-10 w-px bg-slate-100" />
            <div>
              <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">
                Aktive Kampagnen
              </p>
              <p className="text-xl font-extrabold text-indigo-600">
                {totalCampaigns}
              </p>
            </div>
            <div className="h-10 w-px bg-slate-100" />
            <div>
              <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">
                Creatives
              </p>
              <p className="text-xl font-extrabold text-violet-600">
                {totalBatches}
              </p>
            </div>
          </div>
          <button className="inline-flex items-center gap-2 bg-slate-900 text-white px-6 py-2 rounded-xl text-sm font-bold hover:bg-slate-800 transition-colors">
            <FileDown className="h-4 w-4" />
            Report exportieren
          </button>
        </footer>
      )}

      {/* Delete confirmation modal */}
      {confirmDeleteId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm animate-app-fade-in">
          <div className="mx-4 w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl animate-app-scale-in">
            <h3 className="text-[17px] font-semibold text-slate-900">
              Kunde löschen?
            </h3>
            <p className="mt-2 text-[13px] text-slate-500 leading-relaxed">
              Alle Daten dieses Kunden werden unwiderruflich gelöscht —
              Styleguide, Strategien, Kampagnen und Creatives.
            </p>
            <div className="mt-6 flex items-center justify-end gap-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setConfirmDeleteId(null)}
                disabled={!!deletingId}
                className="rounded-xl"
              >
                Abbrechen
              </Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={() => handleDelete(confirmDeleteId)}
                disabled={!!deletingId}
                className="gap-1.5 rounded-xl"
              >
                {deletingId === confirmDeleteId ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Wird gelöscht...
                  </>
                ) : (
                  <>
                    <Trash2 className="h-3.5 w-3.5" />
                    Endgültig löschen
                  </>
                )}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
