"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Search,
  Filter,
  Sparkles,
  Copy,
  Pencil,
  ChevronLeft,
  ChevronRight,
  Megaphone,
  TrendingUp,
  DollarSign,
  Zap,
  BarChart3,
  ExternalLink,
  X,
  ArrowRight,
  Users,
} from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ReportingDashboard } from "@/components/features/reporting-dashboard";

// ── Types ──

interface Campaign {
  id: string;
  name: string;
  clientId: string;
  clientName: string;
  status: string;
  objective: string;
  budget: number;
  startDate: string;
  endDate: string | null;
  metaCampaignId: string | null;
  adSetCount: number;
  creativeCount: number;
  createdAt: string;
}

interface ClientOption {
  id: string;
  name: string;
}

// ── Helpers ──

const STATUS_CONFIG: Record<string, { label: string; dotClass: string; bgClass: string }> = {
  PUBLISHED: {
    label: "Aktiv",
    dotClass: "bg-emerald-500",
    bgClass: "bg-emerald-50 text-emerald-700",
  },
  DRAFT: {
    label: "Entwurf",
    dotClass: "bg-slate-400",
    bgClass: "bg-slate-100 text-slate-600",
  },
  PAUSED: {
    label: "Pausiert",
    dotClass: "bg-amber-400",
    bgClass: "bg-amber-50 text-amber-700",
  },
  ARCHIVED: {
    label: "Archiviert",
    dotClass: "bg-red-400",
    bgClass: "bg-red-50 text-red-600",
  },
};

const OBJECTIVE_LABELS: Record<string, string> = {
  OUTCOME_TRAFFIC: "Traffic",
  OUTCOME_AWARENESS: "Bekanntheit",
  OUTCOME_ENGAGEMENT: "Interaktion",
  OUTCOME_LEADS: "Leads",
  OUTCOME_SALES: "Umsatz",
  OUTCOME_APP_PROMOTION: "App-Promotion",
};

function formatBudget(budget: number): string {
  return new Intl.NumberFormat("de-DE", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(budget);
}

function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString("de-DE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

const PAGE_SIZE = 10;

// ── Skeletons ──

function StatCardSkeleton() {
  return (
    <div className="rounded-[20px] border border-slate-100 bg-white p-5">
      <div className="h-4 w-20 rounded-md bg-slate-100 animate-skeleton-pulse" />
      <div className="mt-3 h-8 w-14 rounded-md bg-slate-100 animate-skeleton-pulse" />
      <div className="mt-2 h-3 w-24 rounded-md bg-slate-50 animate-skeleton-pulse" />
    </div>
  );
}

function TableRowSkeleton() {
  return (
    <tr className="border-b border-slate-100">
      <td className="py-4 px-5">
        <div className="h-4 w-40 rounded-md bg-slate-100 animate-skeleton-pulse" />
        <div className="mt-1.5 h-3 w-20 rounded-md bg-slate-50 animate-skeleton-pulse" />
      </td>
      <td className="py-4 px-4"><div className="h-4 w-20 rounded-md bg-slate-100 animate-skeleton-pulse" /></td>
      <td className="py-4 px-4"><div className="h-5 w-16 rounded-full bg-slate-100 animate-skeleton-pulse" /></td>
      <td className="py-4 px-4"><div className="h-4 w-16 rounded-md bg-slate-100 animate-skeleton-pulse" /></td>
      <td className="py-4 px-4"><div className="h-4 w-12 rounded-md bg-slate-100 animate-skeleton-pulse" /></td>
      <td className="py-4 px-4"><div className="h-4 w-14 rounded-md bg-slate-100 animate-skeleton-pulse" /></td>
      <td className="py-4 px-4"><div className="h-4 w-10 rounded-md bg-slate-100 animate-skeleton-pulse" /></td>
    </tr>
  );
}

// ── Main Component ──

export default function CampaignsPage() {
  const router = useRouter();
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [clients, setClients] = useState<ClientOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedClientId, setSelectedClientId] = useState<string>("");
  const [selectedStatus, setSelectedStatus] = useState<string>("");
  const [currentPage, setCurrentPage] = useState(1);
  const [showFilters, setShowFilters] = useState(false);
  const [error, setError] = useState(false);

  // Fetch campaigns
  const fetchCampaigns = useCallback(() => {
    setError(false);
    const params = new URLSearchParams();
    if (selectedClientId) params.set("clientId", selectedClientId);
    if (searchQuery) params.set("search", searchQuery);

    fetch(`/api/campaigns?${params.toString()}`)
      .then((res) => {
        if (!res.ok) throw new Error("Fetch failed");
        return res.json();
      })
      .then((data) => {
        setCampaigns(data.campaigns || []);
        setLoading(false);
      })
      .catch(() => {
        setError(true);
        setLoading(false);
      });
  }, [selectedClientId, searchQuery]);

  // Fetch clients for filter dropdown
  useEffect(() => {
    fetch("/api/clients")
      .then((res) => res.json())
      .then((data) => {
        if (data.clients) {
          setClients(
            data.clients.map((c: { id: string; name: string }) => ({
              id: c.id,
              name: c.name,
            }))
          );
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true); // eslint-disable-line react-hooks/set-state-in-effect
    fetchCampaigns();
  }, [fetchCampaigns]);

  // Reset page when filters change
  useEffect(() => {
    setCurrentPage(1); // eslint-disable-line react-hooks/set-state-in-effect
  }, [searchQuery, selectedClientId, selectedStatus]);

  // Filtered + paginated campaigns
  const filteredCampaigns = campaigns.filter((c) => {
    if (selectedStatus && c.status !== selectedStatus) return false;
    return true;
  });

  const totalPages = Math.max(1, Math.ceil(filteredCampaigns.length / PAGE_SIZE));
  const paginatedCampaigns = filteredCampaigns.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE
  );

  // Stats
  const totalCampaigns = campaigns.length;
  const activeCampaigns = campaigns.filter((c) => c.status === "PUBLISHED").length;
  const totalBudget = campaigns.reduce((sum, c) => sum + c.budget, 0);
  const withMeta = campaigns.filter((c) => c.metaCampaignId).length;

  return (
    <div className="space-y-8 animate-app-fade-in">
      {/* Page Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-[26px] font-bold tracking-tight text-slate-900">Kampagnen</h1>
          <p className="mt-1.5 text-[14px] text-slate-500">
            Übersicht aller Meta Ads Kampagnen und Performance-Daten
          </p>
        </div>
      </div>

      <Tabs defaultValue="overview">
        <TabsList variant="line">
          <TabsTrigger value="overview" className="gap-1.5">
            <Megaphone className="h-3.5 w-3.5" />
            Übersicht
          </TabsTrigger>
          <TabsTrigger value="reporting" className="gap-1.5">
            <BarChart3 className="h-3.5 w-3.5" />
            Reporting
          </TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="mt-8 animate-app-fade-in">
          {loading ? (
            <div className="space-y-6">
              {/* Stat card skeletons */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <StatCardSkeleton key={i} />
                ))}
              </div>
              {/* Table skeletons */}
              <div className="rounded-[24px] border border-slate-100 bg-white overflow-hidden">
                <table className="w-full">
                  <tbody>
                    {Array.from({ length: 5 }).map((_, i) => (
                      <TableRowSkeleton key={i} />
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : error ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-red-100 bg-red-50/30 py-16 animate-app-fade-in">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white border border-red-100 shadow-sm">
                <Megaphone className="h-6 w-6 text-red-400" />
              </div>
              <h3 className="mt-5 text-[17px] font-semibold text-slate-900">
                Fehler beim Laden
              </h3>
              <p className="mt-2 max-w-[320px] text-center text-[13px] text-slate-500 leading-relaxed">
                Die Kampagnen konnten nicht geladen werden. Bitte versuche es erneut.
              </p>
              <button
                onClick={() => {
                  setLoading(true);
                  fetchCampaigns();
                }}
                className="mt-6 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-[13px] font-medium text-white hover:bg-slate-800 transition-colors shadow-sm"
              >
                Erneut versuchen
              </button>
            </div>
          ) : campaigns.length === 0 && !searchQuery && !selectedClientId ? (
            // Empty state
            <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/50">
              <div className="flex flex-col items-center justify-center py-20 px-6">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white border border-slate-100 shadow-sm">
                  <Megaphone className="h-6 w-6 text-slate-400" />
                </div>
                <h3 className="mt-5 text-[17px] font-semibold text-slate-900">
                  Noch keine Kampagnen
                </h3>
                <p className="mt-2 max-w-[320px] text-center text-[13px] text-slate-500 leading-relaxed">
                  Kampagnen werden direkt aus dem Kunden-Workflow heraus erstellt. Importiere einen Kunden, erstelle eine Strategie und generiere Creatives.
                </p>
                <div className="mt-8 flex items-center gap-3">
                  {[
                    { label: "Kunde importieren", icon: Users },
                    { label: "Creatives erstellen", icon: Megaphone },
                    { label: "Kampagne launchen", icon: BarChart3 },
                  ].map((step, i) => (
                    <div key={step.label} className="flex items-center gap-3">
                      {i > 0 && <ArrowRight className="h-3 w-3 text-slate-300" />}
                      <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2">
                        <step.icon className="h-3.5 w-3.5 text-slate-400" />
                        <span className="text-[12px] text-slate-600">{step.label}</span>
                      </div>
                    </div>
                  ))}
                </div>
                <Link href="/clients/new" className="mt-6">
                  <button className="gap-2 rounded-xl h-10 px-5 bg-slate-900 text-white hover:bg-slate-800 text-[13px] font-medium inline-flex items-center transition-colors">
                    <Users className="h-4 w-4" />
                    Kunden importieren
                  </button>
                </Link>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Stat Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {/* Total Campaigns */}
                <div className="rounded-[20px] border border-slate-100 bg-white p-5 transition-all duration-200 hover:shadow-[0_8px_32px_rgba(0,0,0,0.06)]">
                  <div className="flex items-center gap-2">
                    <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-50">
                      <Megaphone className="h-3.5 w-3.5 text-indigo-600" />
                    </div>
                    <span className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
                      Gesamt
                    </span>
                  </div>
                  <p className="mt-3 text-2xl font-extrabold text-slate-900">{totalCampaigns}</p>
                  <p className="mt-1 text-[11px] text-slate-400">
                    {totalCampaigns === 1 ? "Kampagne" : "Kampagnen"}
                  </p>
                </div>

                {/* Active */}
                <div className="rounded-[20px] border border-slate-100 bg-white p-5 transition-all duration-200 hover:shadow-[0_8px_32px_rgba(0,0,0,0.06)]">
                  <div className="flex items-center gap-2">
                    <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-50">
                      <Zap className="h-3.5 w-3.5 text-emerald-600" />
                    </div>
                    <span className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
                      Aktiv
                    </span>
                  </div>
                  <p className="mt-3 text-2xl font-extrabold text-slate-900">{activeCampaigns}</p>
                  <p className="mt-1 text-[11px] text-slate-400">
                    von {totalCampaigns} Kampagnen
                  </p>
                </div>

                {/* Total Budget */}
                <div className="rounded-[20px] border border-slate-100 bg-white p-5 transition-all duration-200 hover:shadow-[0_8px_32px_rgba(0,0,0,0.06)]">
                  <div className="flex items-center gap-2">
                    <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-orange-50">
                      <DollarSign className="h-3.5 w-3.5 text-orange-500" />
                    </div>
                    <span className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
                      Budget
                    </span>
                  </div>
                  <p className="mt-3 text-2xl font-extrabold text-slate-900">{formatBudget(totalBudget)}</p>
                  <p className="mt-1 text-[11px] text-slate-400">Gesamtbudget</p>
                </div>

                {/* Smart Audit Card */}
                <div className="rounded-[20px] border border-transparent bg-gradient-to-br from-indigo-600 to-violet-600 p-5 text-white transition-all duration-200 hover:shadow-[0_8px_32px_rgba(79,70,229,0.25)]">
                  <div className="flex items-center gap-2">
                    <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/20">
                      <Sparkles className="h-3.5 w-3.5 text-white" />
                    </div>
                    <span className="text-[10px] font-extrabold uppercase tracking-widest text-white/70">
                      Meta
                    </span>
                  </div>
                  <p className="mt-3 text-2xl font-extrabold">{withMeta}</p>
                  <p className="mt-1 text-[11px] text-white/60">Live auf Meta</p>
                </div>
              </div>

              {/* Filters Bar */}
              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
                {/* Search */}
                <div className="relative flex-1 w-full sm:max-w-xs">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Kampagne suchen..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full h-10 rounded-xl border border-slate-200 bg-white pl-10 pr-4 text-[13px] text-slate-900 placeholder:text-slate-400 focus:border-indigo-300 focus:ring-2 focus:ring-indigo-100 focus:outline-none transition-all duration-200"
                  />
                </div>

                {/* Client Filter */}
                <div className="relative">
                  <select
                    value={selectedClientId}
                    onChange={(e) => setSelectedClientId(e.target.value)}
                    className="h-10 appearance-none rounded-xl border border-slate-200 bg-white pl-4 pr-10 text-[13px] text-slate-700 focus:border-indigo-300 focus:ring-2 focus:ring-indigo-100 focus:outline-none transition-all duration-200 cursor-pointer"
                  >
                    <option value="">Alle Kunden</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                  <Users className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                </div>

                {/* Status Filter Toggle */}
                <button
                  onClick={() => setShowFilters(!showFilters)}
                  className={`h-10 inline-flex items-center gap-2 rounded-xl border px-4 text-[13px] font-medium transition-all duration-200 cursor-pointer ${
                    showFilters || selectedStatus
                      ? "border-indigo-200 bg-indigo-50 text-indigo-700"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  <Filter className="h-3.5 w-3.5" />
                  Filter
                  {selectedStatus && (
                    <span className="flex h-4 w-4 items-center justify-center rounded-full bg-indigo-600 text-[9px] text-white font-bold">
                      1
                    </span>
                  )}
                </button>

                {/* Active filter pills */}
                {(selectedClientId || selectedStatus) && (
                  <button
                    onClick={() => {
                      setSelectedClientId("");
                      setSelectedStatus("");
                      setShowFilters(false);
                    }}
                    className="h-10 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-[12px] text-slate-500 hover:bg-slate-50 transition-all duration-200 cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                    Zurücksetzen
                  </button>
                )}
              </div>

              {/* Status Filter Pills */}
              {showFilters && (
                <div className="flex items-center gap-2 animate-app-fade-in">
                  <span className="text-[11px] font-medium text-slate-400 uppercase tracking-wider mr-1">
                    Status:
                  </span>
                  {Object.entries(STATUS_CONFIG).map(([key, cfg]) => (
                    <button
                      key={key}
                      onClick={() => setSelectedStatus(selectedStatus === key ? "" : key)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium transition-all duration-200 cursor-pointer ${
                        selectedStatus === key
                          ? cfg.bgClass + " ring-1 ring-current/20"
                          : "bg-slate-100 text-slate-500 hover:bg-slate-200"
                      }`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${cfg.dotClass}`} />
                      {cfg.label}
                    </button>
                  ))}
                </div>
              )}

              {/* Data Table */}
              <div className="rounded-[24px] border border-slate-100 bg-white overflow-hidden shadow-[0_1px_3px_rgba(0,0,0,0.04)]">
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="border-b border-slate-100 bg-slate-50/50">
                        <th className="text-left py-3 px-5 text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
                          Kampagne
                        </th>
                        <th className="text-left py-3 px-4 text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
                          Kunde
                        </th>
                        <th className="text-left py-3 px-4 text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
                          Status
                        </th>
                        <th className="text-left py-3 px-4 text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
                          Budget
                        </th>
                        <th className="text-left py-3 px-4 text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
                          Ziel
                        </th>
                        <th className="text-left py-3 px-4 text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
                          Ad Sets
                        </th>
                        <th className="text-right py-3 px-5 text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
                          Erstellt
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {paginatedCampaigns.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-16 text-center">
                            <div className="flex flex-col items-center">
                              <Search className="h-5 w-5 text-slate-300" />
                              <p className="mt-3 text-[13px] text-slate-500">
                                Keine Kampagnen gefunden
                              </p>
                              {(searchQuery || selectedStatus || selectedClientId) && (
                                <button
                                  onClick={() => {
                                    setSearchQuery("");
                                    setSelectedStatus("");
                                    setSelectedClientId("");
                                  }}
                                  className="mt-2 text-[12px] text-indigo-600 hover:text-indigo-700 transition-colors cursor-pointer"
                                >
                                  Filter zurücksetzen
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ) : (
                        paginatedCampaigns.map((campaign) => {
                          const statusCfg = STATUS_CONFIG[campaign.status] ?? STATUS_CONFIG.DRAFT;

                          return (
                            <tr
                              key={campaign.id}
                              onClick={() => router.push(`/campaigns/${campaign.id}`)}
                              className="group border-b border-slate-100 last:border-b-0 hover:bg-slate-50/70 transition-colors duration-150 cursor-pointer"
                            >
                              {/* Campaign Name */}
                              <td className="py-4 px-5">
                                <div className="flex items-center gap-3">
                                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-50 group-hover:bg-indigo-100 transition-colors duration-150">
                                    <Megaphone className="h-4 w-4 text-indigo-600" />
                                  </div>
                                  <div className="min-w-0">
                                    <p className="truncate text-[13px] font-semibold text-slate-900">
                                      {campaign.name}
                                    </p>
                                    <p className="mt-0.5 text-[11px] text-slate-400 font-mono">
                                      {campaign.id.slice(0, 8)}...
                                      {campaign.metaCampaignId && (
                                        <span className="ml-1.5 inline-flex items-center gap-0.5 text-indigo-500">
                                          <ExternalLink className="h-2.5 w-2.5" />
                                          Meta
                                        </span>
                                      )}
                                    </p>
                                  </div>
                                </div>
                              </td>

                              {/* Client */}
                              <td className="py-4 px-4">
                                <span className="text-[13px] text-slate-600">{campaign.clientName}</span>
                              </td>

                              {/* Status */}
                              <td className="py-4 px-4">
                                <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${statusCfg.bgClass}`}>
                                  <span className={`h-1.5 w-1.5 rounded-full ${statusCfg.dotClass} ${campaign.status === "PUBLISHED" ? "animate-pulse" : ""}`} />
                                  {statusCfg.label}
                                </span>
                              </td>

                              {/* Budget */}
                              <td className="py-4 px-4">
                                <span className="text-[13px] font-medium text-slate-900">
                                  {formatBudget(campaign.budget)}
                                </span>
                                <span className="block text-[10px] text-slate-400">/Tag</span>
                              </td>

                              {/* Objective */}
                              <td className="py-4 px-4">
                                <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                                  <TrendingUp className="h-3 w-3" />
                                  {OBJECTIVE_LABELS[campaign.objective] || campaign.objective}
                                </span>
                              </td>

                              {/* Ad Sets / Creatives */}
                              <td className="py-4 px-4">
                                <div className="flex items-center gap-3">
                                  <span className="text-[13px] text-slate-600">
                                    <span className="font-semibold text-slate-900">{campaign.adSetCount}</span>
                                    <span className="text-[11px] text-slate-400 ml-1">Sets</span>
                                  </span>
                                  <span className="text-slate-200">|</span>
                                  <span className="text-[13px] text-slate-600">
                                    <span className="font-semibold text-slate-900">{campaign.creativeCount}</span>
                                    <span className="text-[11px] text-slate-400 ml-1">Ads</span>
                                  </span>
                                </div>
                              </td>

                              {/* Created + Hover Actions */}
                              <td className="py-4 px-5 text-right">
                                <div className="flex items-center justify-end gap-2">
                                  {/* Hover actions */}
                                  <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        router.push(`/campaigns/${campaign.id}`);
                                      }}
                                      title="Bearbeiten"
                                      className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-white hover:text-slate-700 hover:shadow-sm transition-all duration-150"
                                    >
                                      <Pencil className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        // Copy campaign name
                                        navigator.clipboard.writeText(campaign.name);
                                      }}
                                      title="Kopieren"
                                      className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-white hover:text-slate-700 hover:shadow-sm transition-all duration-150"
                                    >
                                      <Copy className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        // AI optimize placeholder
                                      }}
                                      title="KI-Optimierung"
                                      className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-indigo-50 hover:text-indigo-600 hover:shadow-sm transition-all duration-150"
                                    >
                                      <Sparkles className="h-3.5 w-3.5" />
                                    </button>
                                  </div>

                                  <span className="text-[12px] text-slate-400 whitespace-nowrap">
                                    {formatDate(campaign.createdAt)}
                                  </span>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Pagination */}
                {filteredCampaigns.length > PAGE_SIZE && (
                  <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 bg-slate-50/30">
                    <p className="text-[12px] text-slate-400">
                      {(currentPage - 1) * PAGE_SIZE + 1}–{Math.min(currentPage * PAGE_SIZE, filteredCampaigns.length)}{" "}
                      von {filteredCampaigns.length} Kampagnen
                    </p>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                        disabled={currentPage === 1}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-white hover:text-slate-700 hover:shadow-sm disabled:opacity-30 disabled:cursor-not-allowed transition-all duration-150 cursor-pointer"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      {Array.from({ length: totalPages }).map((_, i) => (
                        <button
                          key={i}
                          onClick={() => setCurrentPage(i + 1)}
                          className={`flex h-8 w-8 items-center justify-center rounded-lg text-[12px] font-medium transition-all duration-150 cursor-pointer ${
                            currentPage === i + 1
                              ? "bg-indigo-600 text-white shadow-sm"
                              : "text-slate-500 hover:bg-white hover:shadow-sm"
                          }`}
                        >
                          {i + 1}
                        </button>
                      ))}
                      <button
                        onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                        disabled={currentPage === totalPages}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-white hover:text-slate-700 hover:shadow-sm disabled:opacity-30 disabled:cursor-not-allowed transition-all duration-150 cursor-pointer"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </TabsContent>

        <TabsContent value="reporting" className="mt-8 animate-app-fade-in">
          <ReportingDashboard clientId={selectedClientId} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
