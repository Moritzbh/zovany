"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
  Megaphone,
  Sparkles,
  ArrowUpRight,
  ArrowDownRight,
  ExternalLink,
  Activity,
  ChevronRight,
  Image as ImageIcon,
  LayoutGrid,
  Plus,
  Clock,
  Wallet,
  Loader2,
  Info,
  AlertTriangle,
  Rocket,
} from "lucide-react";
import { onClientChange } from "@/components/layout/header";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface ClientInfo {
  id: string;
  name: string;
  website?: string | null;
  metaConnected?: boolean;
  totalCreatives?: number;
  _count?: { campaigns?: number; strategies?: number; competitors?: number; creativeBatches?: number };
}

interface CampaignInfo {
  id: string;
  name: string;
  clientId: string;
  clientName: string;
  status: string;
  budget: number | null;
  creativeCount: number;
  createdAt: string;
}

interface StripeStatus {
  balanceCents: number;
  monthlyCredits: number;
  planName: string;
}

interface ActivityInfo {
  type: string;
  title: string;
  subtitle: string | null;
  timestamp: string;
  costCents?: number;
}

// ---------------------------------------------------------------------------
// Skeleton components
// ---------------------------------------------------------------------------

function KPISkeleton() {
  return (
    <div className="bg-white rounded-[24px] p-6 shadow-sm animate-pulse">
      <div className="flex items-center justify-between mb-4">
        <div className="h-10 w-10 rounded-2xl bg-slate-100" />
        <div className="h-5 w-16 rounded-full bg-slate-100" />
      </div>
      <div className="h-8 w-24 rounded bg-slate-100 mb-1" />
      <div className="h-4 w-32 rounded bg-slate-50" />
    </div>
  );
}

function TableSkeleton() {
  return (
    <div className="bg-white rounded-[24px] p-6 shadow-sm animate-pulse">
      <div className="h-6 w-40 rounded bg-slate-100 mb-6" />
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="flex items-center gap-4 py-4 border-b border-slate-50 last:border-0">
          <div className="h-10 w-10 rounded-xl bg-slate-100" />
          <div className="flex-1 space-y-2">
            <div className="h-4 w-32 rounded bg-slate-100" />
            <div className="h-3 w-20 rounded bg-slate-50" />
          </div>
          <div className="h-4 w-16 rounded bg-slate-100" />
        </div>
      ))}
    </div>
  );
}

function InsightsSkeleton() {
  return (
    <div className="bg-gradient-to-br from-slate-900 to-slate-800 rounded-[24px] p-6 shadow-sm animate-pulse">
      <div className="h-6 w-40 rounded bg-slate-700 mb-6" />
      <div className="space-y-4">
        <div className="h-24 rounded-2xl bg-slate-700/50" />
        <div className="h-24 rounded-2xl bg-slate-700/50" />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// KPI Card
// ---------------------------------------------------------------------------

function KPICard({
  icon: Icon,
  iconBg,
  iconColor,
  label,
  value,
  trend,
  trendUp,
  subtitle,
  gradient,
  index,
  href,
}: {
  icon: React.ComponentType<{ className?: string }>;
  iconBg: string;
  iconColor: string;
  label: string;
  value: string;
  trend?: string;
  trendUp?: boolean;
  subtitle: string;
  gradient?: boolean;
  index: number;
  /** When set, the card becomes a clickable link to this URL. */
  href?: string;
}) {
  const cardClass = `rounded-[24px] p-6 shadow-sm transition-all duration-300 hover:shadow-md hover:-translate-y-0.5 ${
    gradient
      ? "bg-gradient-to-br from-orange-500 to-amber-500 text-white"
      : "bg-white"
  } ${href ? "cursor-pointer hover:ring-2 hover:ring-orange-100 focus-visible:ring-2 focus-visible:ring-orange-300 focus-visible:outline-none" : ""}`;

  const inner = (
    <div
      className={cardClass}
      style={{ animationDelay: `${index * 80}ms` }}
    >
      <div className="flex items-center justify-between mb-4">
        <div className={`flex h-10 w-10 items-center justify-center rounded-2xl ${gradient ? "bg-white/20" : iconBg}`}>
          <Icon className={`h-5 w-5 ${gradient ? "text-white" : iconColor}`} />
        </div>
        {trend && (
          <div
            className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
              gradient
                ? "bg-white/20 text-white"
                : trendUp
                  ? "bg-emerald-50 text-emerald-600"
                  : "bg-red-50 text-red-500"
            }`}
          >
            {trendUp ? (
              <ArrowUpRight className="h-3 w-3" />
            ) : (
              <ArrowDownRight className="h-3 w-3" />
            )}
            {trend}
          </div>
        )}
      </div>
      <p className={`text-[28px] font-bold tracking-tight ${gradient ? "text-white" : "text-slate-900"}`}>
        {value}
      </p>
      <p className={`mt-0.5 text-[12px] ${gradient ? "text-white/80" : "text-slate-400"}`}>
        {subtitle}
      </p>
      <p className={`mt-1 text-[11px] font-medium ${gradient ? "text-white/60" : "text-slate-300"}`}>
        {label}
      </p>
    </div>
  );

  if (href) {
    return (
      <Link href={href} className="block focus:outline-none">
        {inner}
      </Link>
    );
  }
  return inner;
}

// ---------------------------------------------------------------------------
// Activity Item
// ---------------------------------------------------------------------------

function ActivityItem({
  color,
  title,
  subtitle,
  time,
  cost,
}: {
  color: string;
  title: string;
  subtitle?: string | null;
  time: string;
  cost?: string;
}) {
  return (
    <div className="flex items-start gap-3 py-3 group">
      <div className="mt-1.5 relative">
        <div className={`h-2.5 w-2.5 rounded-full ${color}`} />
        <div className="absolute top-3 left-1/2 -translate-x-1/2 w-px h-full bg-slate-100 group-last:hidden" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-[13px] text-slate-700 leading-snug">{title}</p>
        {subtitle && (
          <p className="text-[11px] text-slate-400 mt-0.5">{subtitle}</p>
        )}
        <div className="flex items-center gap-2 mt-0.5">
          <p className="text-[11px] text-slate-400">{time}</p>
          {cost && (
            <span className="text-[10px] text-slate-300 font-medium">&middot; {cost}</span>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatRelativeTime(dateStr: string): string {
  const now = new Date();
  const date = new Date(dateStr);
  const diffMs = now.getTime() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMin < 1) return "Gerade eben";
  if (diffMin < 60) return `Vor ${diffMin} Min.`;
  if (diffHours < 24) return `Vor ${diffHours} Std.`;
  if (diffDays === 1) return "Gestern";
  if (diffDays < 7) return `Vor ${diffDays} Tagen`;
  return date.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
}

function getActivityColor(type: string): string {
  switch (type) {
    case "ai_usage":
      return "bg-orange-500";
    case "client_created":
      return "bg-emerald-500";
    case "campaign_created":
      return "bg-indigo-500";
    default:
      return "bg-slate-400";
  }
}

// ---------------------------------------------------------------------------
// Strategic Insights Types & Component
// ---------------------------------------------------------------------------

interface StrategicInsight {
  type: string;
  title: string;
  summary: string;
  reasoning: string;
  priority: string;
  confidence: number;
  recommendedAction: string;
  sourceBlocks: string[];
}

const INSIGHT_TYPE_COLORS: Record<string, { bg: string; text: string }> = {
  scaling_opportunity: { bg: "bg-orange-500/20", text: "text-orange-400" },
  creative_gap: { bg: "bg-violet-500/20", text: "text-violet-400" },
  weak_offer_signal: { bg: "bg-red-500/20", text: "text-red-400" },
  product_focus_opportunity: { bg: "bg-emerald-500/20", text: "text-emerald-400" },
  audience_mismatch: { bg: "bg-amber-500/20", text: "text-amber-400" },
  positioning_blur: { bg: "bg-blue-500/20", text: "text-blue-400" },
  no_meta_connection_blindspot: { bg: "bg-slate-500/20", text: "text-slate-400" },
  strategy_execution_gap: { bg: "bg-rose-500/20", text: "text-rose-400" },
};

const INSIGHT_TYPE_LABELS: Record<string, string> = {
  scaling_opportunity: "Skalierungschance",
  creative_gap: "Creative-Lücke",
  weak_offer_signal: "Schwaches Angebot",
  product_focus_opportunity: "Produktfokus",
  audience_mismatch: "Zielgruppen-Mismatch",
  positioning_blur: "Positionierungs-Unschärfe",
  no_meta_connection_blindspot: "Meta-Blindspot",
  strategy_execution_gap: "Strategie-Lücke",
};

function getPriorityBadge(priority: string) {
  switch (priority) {
    case "high":
      return { bg: "bg-red-500/20", text: "text-red-400", label: "Hoch" };
    case "medium":
      return { bg: "bg-amber-500/20", text: "text-amber-400", label: "Mittel" };
    case "low":
      return { bg: "bg-emerald-500/20", text: "text-emerald-400", label: "Niedrig" };
    default:
      return { bg: "bg-slate-500/20", text: "text-slate-400", label: priority };
  }
}

function StrategicInsightsPanel({ selectedClientId }: { selectedClientId: string | null }) {
  const [insights, setInsights] = useState<StrategicInsight[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasFetched, setHasFetched] = useState(false);

  // Try to load cached insights when client changes
  useEffect(() => {
    if (!selectedClientId) {
      setInsights([]);
      setHasFetched(false);
      return;
    }
    setLoading(true);
    setError(null);
    fetch(`/api/ai/strategic-insights?clientId=${selectedClientId}`)
      .then((res) => res.json())
      .then((data) => {
        if (data.insights && data.insights.length > 0) {
          setInsights(data.insights);
          setHasFetched(true);
        } else {
          setInsights([]);
          setHasFetched(false);
        }
        setLoading(false);
      })
      .catch(() => {
        setInsights([]);
        setHasFetched(false);
        setLoading(false);
      });
  }, [selectedClientId]);

  const generateInsights = async () => {
    if (!selectedClientId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/ai/strategic-insights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId: selectedClientId }),
      });
      const data = await res.json();
      if (data.error) {
        setError(data.error);
      } else if (data.insights) {
        setInsights(data.insights);
        setHasFetched(true);
      }
    } catch {
      setError("Fehler beim Generieren der Insights.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-gradient-to-br from-slate-900 to-slate-800 rounded-[24px] p-6 shadow-sm">
      <div className="flex items-center gap-2 mb-5">
        <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/10">
          <Sparkles className="h-4 w-4 text-orange-400" />
        </div>
        <h2 className="text-[15px] font-bold text-white">AI Strategic Insights</h2>
      </div>

      {!selectedClientId ? (
        <div className="flex flex-col items-center justify-center py-8 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/5 mb-3">
            <Info className="h-5 w-5 text-slate-500" />
          </div>
          <p className="text-[13px] font-medium text-slate-400">Wähle einen Kunden aus</p>
          <p className="text-[11px] text-slate-500 mt-1">
            Wähle oben einen Kunden, um strategische Insights zu generieren.
          </p>
        </div>
      ) : loading ? (
        <div className="flex flex-col items-center justify-center py-10">
          <Loader2 className="h-6 w-6 text-orange-400 animate-spin mb-3" />
          <p className="text-[13px] text-slate-400">Insights werden generiert...</p>
        </div>
      ) : error ? (
        <div className="rounded-2xl bg-red-500/10 border border-red-500/20 p-4 mb-4">
          <p className="text-[13px] text-red-400">{error}</p>
        </div>
      ) : insights.length > 0 ? (
        <div className="space-y-3">
          {insights.map((insight, i) => {
            const typeColor = INSIGHT_TYPE_COLORS[insight.type] || { bg: "bg-slate-500/20", text: "text-slate-400" };
            const typeLabel = INSIGHT_TYPE_LABELS[insight.type] || insight.type;
            const priority = getPriorityBadge(insight.priority);
            return (
              <div
                key={i}
                className="rounded-2xl bg-white/5 border border-white/10 p-4 hover:bg-white/10 transition-colors"
              >
                <div className="flex items-center gap-2 mb-2 flex-wrap">
                  <span className={`rounded-full ${typeColor.bg} px-2 py-0.5 text-[10px] font-semibold ${typeColor.text}`}>
                    {typeLabel}
                  </span>
                  <span className={`rounded-full ${priority.bg} px-2 py-0.5 text-[10px] font-semibold ${priority.text}`}>
                    {priority.label}
                  </span>
                  <span className="ml-auto text-[10px] text-slate-500">
                    {Math.round(insight.confidence * 100)}% Konfidenz
                  </span>
                </div>
                <p className="text-[13px] font-semibold text-white mb-1">{insight.title}</p>
                <p className="text-[12px] text-slate-400 leading-relaxed">{insight.summary}</p>
              </div>
            );
          })}
        </div>
      ) : null}

      {selectedClientId && !loading && (
        <button
          onClick={generateInsights}
          className="mt-5 w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 px-4 py-2.5 text-[13px] font-semibold text-white transition-all hover:shadow-lg hover:brightness-105"
        >
          <Sparkles className="h-4 w-4" />
          {hasFetched ? "Insights neu generieren" : "Insights generieren"}
          <span className="ml-1 text-[11px] text-white/70">(~2 Credits)</span>
        </button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main Dashboard
// ---------------------------------------------------------------------------

export default function DashboardPage() {
  const [clients, setClients] = useState<ClientInfo[]>([]);
  const [campaigns, setCampaigns] = useState<CampaignInfo[]>([]);
  const [stripeStatus, setStripeStatus] = useState<StripeStatus | null>(null);
  const [activities, setActivities] = useState<ActivityInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [campaignError, setCampaignError] = useState(false);
  const [activitiesLoading, setActivitiesLoading] = useState(true);
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [selectedClientName, setSelectedClientName] = useState<string>("Alle Kunden");

  // Listen to header client selector changes
  useEffect(() => {
    const unsub = onClientChange((clientId, clientName) => {
      setSelectedClientId(clientId);
      setSelectedClientName(clientName);
    });
    return unsub;
  }, []);

  // Fetch clients & stripe status on mount
  useEffect(() => {
    fetch("/api/clients")
      .then((res) => res.json())
      .then((data) => {
        if (data.clients) {
          setClients(data.clients);
        }
      })
      .catch(() => {});

    fetch("/api/stripe/status")
      .then((res) => res.json())
      .then((data) => {
        if (!data.error) {
          setStripeStatus({
            balanceCents: data.balanceCents,
            monthlyCredits: data.monthlyCredits,
            planName: data.planName,
          });
        }
      })
      .catch(() => {});

    fetch("/api/activity?limit=10")
      .then((res) => res.json())
      .then((data) => {
        if (data.activities) {
          setActivities(data.activities);
        }
        setActivitiesLoading(false);
      })
      .catch(() => setActivitiesLoading(false));
  }, []);

  // Fetch campaigns (re-fetch when client changes)
  const fetchCampaigns = useCallback(() => {
    setLoading(true);
    setCampaignError(false);
    const url = selectedClientId
      ? `/api/campaigns?clientId=${selectedClientId}`
      : "/api/campaigns";
    fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error("Fetch failed");
        return res.json();
      })
      .then((data) => {
        if (data.campaigns) {
          setCampaigns(data.campaigns);
        }
        setLoading(false);
      })
      .catch(() => {
        setCampaignError(true);
        setLoading(false);
      });
  }, [selectedClientId]);

  useEffect(() => {
    fetchCampaigns(); // eslint-disable-line react-hooks/set-state-in-effect
  }, [fetchCampaigns]);

  // Computed values
  const activeCampaigns = campaigns.filter((c) => c.status === "ACTIVE" || c.status === "RUNNING" || c.status === "PUBLISHED").length;
  const deployedCampaigns = campaigns.filter((c) => c.status === "DEPLOYED");
  const campaignCreatives = campaigns.reduce((sum, c) => sum + (c.creativeCount || 0), 0);
  const displayClients = selectedClientId
    ? clients.filter((c) => c.id === selectedClientId)
    : clients;

  // Total creatives: from API (manualCreatives + batch creatives) + campaign creatives
  const clientCreatives = displayClients.reduce((sum, c) => sum + (c.totalCreatives || 0), 0);
  const totalCreatives = clientCreatives + campaignCreatives;

  // Meta connection status across relevant clients
  const metaConnectedCount = displayClients.filter((c) => c.metaConnected).length;
  const hasAnyMetaConnection = metaConnectedCount > 0;
  const metaStatusLabel = hasAnyMetaConnection
    ? selectedClientId
      ? "Meta verbunden"
      : `${metaConnectedCount}/${displayClients.length} verbunden`
    : selectedClientId
      ? "Meta nicht verbunden"
      : "Kein Kunde verbunden";

  const pageTitle = selectedClientId
    ? `${selectedClientName} Dashboard`
    : "Agency Dashboard";

  // Format balance as credits (not euros)
  const balanceCredits = stripeStatus
    ? stripeStatus.balanceCents.toLocaleString("de-DE")
    : "0";

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      {/* ------------------------------------------------------------------ */}
      {/* Page Header with gradient */}
      {/* ------------------------------------------------------------------ */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#0F172A] via-[#1E293B] to-[#0F172A] p-6 lg:p-8">
        <div className="absolute top-0 right-0 w-64 h-64 rounded-full opacity-[0.08]" style={{ background: "radial-gradient(circle, #6366F1, transparent 70%)", transform: "translate(20%, -40%)" }} />
        <div className="absolute bottom-0 left-1/3 w-48 h-48 rounded-full opacity-[0.06]" style={{ background: "radial-gradient(circle, #F97316, transparent 70%)", transform: "translate(0, 40%)" }} />
        <div className="relative flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-white/40 mb-2">
              Übersicht
            </p>
            <h1 className="text-[26px] font-bold tracking-tight text-white">
              {pageTitle}
            </h1>
            <p className="mt-1 text-[13px] text-white/50">
              Deine Agentur auf einen Blick
            </p>
          </div>
        </div>
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* KPI Bento Grid */}
      {/* ------------------------------------------------------------------ */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {loading ? (
          Array.from({ length: 4 }).map((_, i) => <KPISkeleton key={i} />)
        ) : (
          <>
            {/* Card 1: Credit Balance — links to billing/upgrade */}
            <KPICard
              icon={Wallet}
              iconBg="bg-emerald-50"
              iconColor="text-emerald-600"
              label="Credits"
              value={`${balanceCredits}`}
              subtitle={stripeStatus ? `${stripeStatus.planName}-Plan` : "Wird geladen..."}
              index={0}
              href="/pricing"
            />

            {/* Card 2: Clients — links to client list */}
            <KPICard
              icon={LayoutGrid}
              iconBg="bg-indigo-50"
              iconColor="text-indigo-600"
              label="Kunden"
              value={String(clients.length)}
              subtitle={metaStatusLabel}
              index={1}
              href="/clients"
            />

            {/* Card 3: Campaigns — links to campaign list */}
            <KPICard
              icon={Megaphone}
              iconBg="bg-violet-50"
              iconColor="text-violet-600"
              label="Aktive Kampagnen"
              value={String(activeCampaigns)}
              trend={campaigns.length > 0 ? `${campaigns.length} gesamt` : undefined}
              trendUp
              subtitle={`${totalCreatives} Creatives`}
              index={2}
              href="/campaigns"
            />

            {/* Card 4: Total Creatives — links to campaigns where creatives live */}
            <KPICard
              icon={ImageIcon}
              iconBg="bg-orange-50"
              iconColor="text-orange-600"
              label="Creatives"
              value={String(totalCreatives)}
              subtitle={`${clientCreatives} generiert · ${campaignCreatives} in Kampagnen`}
              index={3}
              href="/campaigns"
            />
          </>
        )}
      </div>

      {/* ── Deployed Campaigns Banner ── */}
      {deployedCampaigns.length > 0 && (
        <div className="rounded-2xl border border-orange-200 bg-gradient-to-r from-orange-50 to-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-100">
                <Rocket className="h-5 w-5 text-orange-600" />
              </div>
              <div>
                <p className="text-[14px] font-semibold text-slate-900">
                  {deployedCampaigns.length} {deployedCampaigns.length === 1 ? "Kampagne" : "Kampagnen"} bereit zur Aktivierung
                </p>
                <p className="text-[12px] text-slate-500">
                  Auf Meta erstellt und pausiert — nur noch aktivieren.
                </p>
              </div>
            </div>
            <Link
              href={deployedCampaigns.length === 1
                ? `/clients/${deployedCampaigns[0].clientId}?tab=deploy`
                : "/campaigns"}
              className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2 text-[13px] font-semibold text-white hover:bg-orange-700 transition-colors"
            >
              Anzeigen
              <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* Two-Column Layout */}
      {/* ------------------------------------------------------------------ */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left Column (8/12) */}
        <div className="lg:col-span-8 space-y-6">
          {/* Top Campaigns Table */}
          {loading ? (
            <TableSkeleton />
          ) : campaignError ? (
            <div className="bg-white rounded-[24px] p-6 shadow-sm">
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 mb-3">
                  <AlertTriangle className="h-5 w-5 text-red-400" />
                </div>
                <p className="text-[14px] font-semibold text-slate-600">Kampagnen konnten nicht geladen werden</p>
                <p className="text-[12px] text-slate-400 mt-1">
                  Bitte versuche es erneut.
                </p>
                <button
                  onClick={fetchCampaigns}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-[13px] font-semibold text-white hover:bg-slate-800 transition-colors"
                >
                  Erneut versuchen
                </button>
              </div>
            </div>
          ) : (
            <div className="bg-white rounded-[24px] p-6 shadow-sm">
              <div className="flex items-center justify-between mb-5">
                <div className="flex items-center gap-2">
                  <LayoutGrid className="h-5 w-5 text-slate-400" />
                  <h2 className="text-[16px] font-bold text-slate-900">Top Kampagnen</h2>
                </div>
                {campaigns.length > 0 && (
                  <Link
                    href="/campaigns"
                    className="flex items-center gap-1 text-[12px] font-medium text-orange-500 hover:text-orange-600 transition-colors"
                  >
                    Alle Kampagnen
                    <ExternalLink className="h-3 w-3" />
                  </Link>
                )}
              </div>

              {/* Table Header */}
              {campaigns.length > 0 && (
                <div className="grid grid-cols-12 gap-4 px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400 border-b border-slate-100">
                  <div className="col-span-5">Kampagne</div>
                  <div className="col-span-2 text-right">Budget</div>
                  <div className="col-span-2 text-right">Creatives</div>
                  <div className="col-span-3 text-right">Status</div>
                </div>
              )}

              {/* Table Rows */}
              {campaigns.length > 0 ? (
                <div className="divide-y divide-slate-50">
                  {campaigns.slice(0, 6).map((campaign) => (
                    <Link
                      key={campaign.id}
                      href={`/campaigns/${campaign.id}`}
                      className="grid grid-cols-12 gap-4 px-3 py-3.5 items-center hover:bg-slate-50/50 rounded-xl transition-colors group"
                    >
                      <div className="col-span-5 flex items-center gap-3 min-w-0">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-100 to-violet-100 text-indigo-600">
                          <ImageIcon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-[13px] font-semibold text-slate-800 truncate group-hover:text-orange-600 transition-colors">
                            {campaign.name}
                          </p>
                          <p className="text-[11px] text-slate-400 truncate">
                            {campaign.clientName}
                          </p>
                        </div>
                      </div>
                      <div className="col-span-2 text-right text-[13px] font-medium text-slate-700">
                        {campaign.budget
                          ? `${(campaign.budget / 100).toLocaleString("de-DE")} €`
                          : "0 €"}
                      </div>
                      <div className="col-span-2 text-right text-[13px] text-slate-500">
                        {campaign.creativeCount}
                      </div>
                      <div className="col-span-3 flex justify-end">
                        <StatusBadge status={campaign.status} />
                      </div>
                    </Link>
                  ))}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-12 text-center">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-50 mb-4">
                    <Megaphone className="h-6 w-6 text-slate-300" />
                  </div>
                  <p className="text-[14px] font-semibold text-slate-600">Noch keine Kampagnen</p>
                  <p className="text-[12px] text-slate-400 mt-1 max-w-xs">
                    Erstelle deine erste Kampagne, um Performance-Daten hier zu sehen.
                  </p>
                  <Link
                    href="/campaigns"
                    className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 px-4 py-2 text-[13px] font-semibold text-white shadow-sm hover:shadow-md transition-all"
                  >
                    <Plus className="h-4 w-4" />
                    Erste Kampagne erstellen
                  </Link>
                </div>
              )}
            </div>
          )}

          {/* Activity Feed */}
          <div className="bg-white rounded-[24px] p-6 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Activity className="h-5 w-5 text-slate-400" />
                <h2 className="text-[16px] font-bold text-slate-900">Agentur-Aktivitäten</h2>
              </div>
              {activities.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-slate-400" />
                  <span className="text-[11px] font-medium text-slate-400">Aktuell</span>
                </div>
              )}
            </div>

            {activitiesLoading ? (
              <div className="space-y-4 animate-pulse">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="flex items-start gap-3 py-3">
                    <div className="mt-1.5 h-2.5 w-2.5 rounded-full bg-slate-100" />
                    <div className="flex-1 space-y-1.5">
                      <div className="h-3.5 w-48 rounded bg-slate-100" />
                      <div className="h-3 w-24 rounded bg-slate-50" />
                    </div>
                  </div>
                ))}
              </div>
            ) : activities.length > 0 ? (
              <div className="divide-y divide-transparent">
                {activities.map((activity, i) => (
                  <ActivityItem
                    key={i}
                    color={getActivityColor(activity.type)}
                    title={activity.title}
                    subtitle={activity.subtitle}
                    time={formatRelativeTime(activity.timestamp)}
                    cost={
                      activity.costCents
                        ? `${(activity.costCents / 100).toLocaleString("de-DE", { minimumFractionDigits: 2 })} €`
                        : undefined
                    }
                  />
                ))}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-50 mb-3">
                  <Activity className="h-5 w-5 text-slate-300" />
                </div>
                <p className="text-[13px] font-medium text-slate-500">Noch keine Aktivitäten</p>
                <p className="text-[11px] text-slate-400 mt-1">
                  Aktivitäten erscheinen hier, sobald du KI-Funktionen nutzt.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Right Column (4/12) */}
        <div className="lg:col-span-4 space-y-6">
          {/* AI Strategic Insights */}
          {loading ? (
            <InsightsSkeleton />
          ) : (
            <StrategicInsightsPanel selectedClientId={selectedClientId} />
          )}

          {/* Client Quick Switcher */}
          <div className="bg-white rounded-[24px] p-6 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-[15px] font-bold text-slate-900">Mandanten</h2>
              {clients.length > 0 && (
                <Link
                  href="/clients"
                  className="text-[11px] font-medium text-orange-500 hover:text-orange-600 transition-colors"
                >
                  Alle {clients.length} Mandanten anzeigen
                </Link>
              )}
            </div>

            {clients.length > 0 ? (
              <div className="space-y-1">
                {displayClients.slice(0, 5).map((client) => (
                  <Link
                    key={client.id}
                    href={`/clients/${client.id}`}
                    className="flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-slate-50 group"
                  >
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-violet-500 text-[11px] font-bold text-white">
                      {client.name
                        .split(" ")
                        .map((w) => w[0])
                        .join("")
                        .toUpperCase()
                        .slice(0, 2)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-[13px] font-semibold text-slate-800 truncate group-hover:text-orange-600 transition-colors">
                        {client.name}
                      </p>
                      <p className="text-[10px] text-slate-400">
                        {client._count?.campaigns || 0} Kampagnen
                      </p>
                    </div>
                    <ChevronRight className="h-4 w-4 text-slate-300 group-hover:text-orange-400 transition-colors" />
                  </Link>
                ))}
              </div>
            ) : (
              <div className="py-6 text-center">
                <p className="text-[12px] text-slate-400">Keine Mandanten vorhanden</p>
                <Link
                  href="/clients/new"
                  className="mt-2 inline-flex items-center gap-1 text-[12px] font-medium text-orange-500 hover:text-orange-600"
                >
                  Ersten Mandanten anlegen
                  <ChevronRight className="h-3 w-3" />
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Status Badge
// ---------------------------------------------------------------------------

function StatusBadge({ status }: { status: string }) {
  const config: Record<string, { bg: string; text: string; dot: string; label: string }> = {
    ACTIVE: { bg: "bg-emerald-50", text: "text-emerald-700", dot: "bg-emerald-500", label: "Aktiv" },
    RUNNING: { bg: "bg-emerald-50", text: "text-emerald-700", dot: "bg-emerald-500", label: "Läuft" },
    PAUSED: { bg: "bg-amber-50", text: "text-amber-700", dot: "bg-amber-500", label: "Pausiert" },
    DRAFT: { bg: "bg-slate-50", text: "text-slate-600", dot: "bg-slate-400", label: "Entwurf" },
    COMPLETED: { bg: "bg-blue-50", text: "text-blue-700", dot: "bg-blue-500", label: "Abgeschlossen" },
    FAILED: { bg: "bg-red-50", text: "text-red-700", dot: "bg-red-500", label: "Fehler" },
  };

  const c = config[status] || { bg: "bg-slate-50", text: "text-slate-600", dot: "bg-slate-400", label: status };

  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${c.bg} ${c.text}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${c.dot}`} />
      {c.label}
    </span>
  );
}
