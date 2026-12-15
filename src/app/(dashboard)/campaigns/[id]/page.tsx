"use client";

import { useState, useEffect, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Megaphone,
  ExternalLink,
  Pause,
  Play,
  Archive,
  DollarSign,
  Calendar,
  Target,
  Layers,
  ImageIcon,
  Copy,
  Loader2,
  ChevronDown,
  ChevronRight,
} from "lucide-react";
import { toast } from "sonner";

// ── Types ──

interface Creative {
  id: string;
  imageUrl: string;
  headline: string;
  primaryText: string;
  callToAction: string;
  status: string;
  metaAdId: string | null;
  createdAt: string;
}

interface AdSet {
  id: string;
  name: string;
  metaAdSetId: string | null;
  targeting: string;
  creatives: Creative[];
}

interface CampaignDetail {
  id: string;
  name: string;
  status: string;
  objective: string;
  budget: number;
  startDate: string;
  endDate: string | null;
  metaCampaignId: string | null;
  createdAt: string;
  updatedAt: string;
  client: {
    id: string;
    name: string;
    industry: string | null;
  };
  adSets: AdSet[];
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
};

const OBJECTIVE_LABELS: Record<string, string> = {
  OUTCOME_TRAFFIC: "Traffic",
  OUTCOME_AWARENESS: "Bekanntheit",
  OUTCOME_ENGAGEMENT: "Interaktion",
  OUTCOME_LEADS: "Leads",
  OUTCOME_SALES: "Umsatz",
  OUTCOME_APP_PROMOTION: "App-Promotion",
};

const CREATIVE_STATUS: Record<string, { label: string; className: string }> = {
  GENERATED: { label: "Generiert", className: "bg-slate-100 text-slate-600" },
  EDITED: { label: "Bearbeitet", className: "bg-blue-50 text-blue-700" },
  APPROVED: { label: "Genehmigt", className: "bg-emerald-50 text-emerald-700" },
  PUBLISHED: { label: "Live", className: "bg-indigo-50 text-indigo-700" },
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

function formatDateTime(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString("de-DE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// ── Skeletons ──

function DetailSkeleton() {
  return (
    <div className="space-y-6 animate-app-fade-in">
      <div className="h-5 w-32 rounded bg-slate-100 animate-skeleton-pulse" />
      <div className="rounded-[24px] border border-slate-100 bg-white p-8">
        <div className="h-8 w-64 rounded bg-slate-100 animate-skeleton-pulse" />
        <div className="mt-3 h-4 w-40 rounded bg-slate-50 animate-skeleton-pulse" />
        <div className="mt-8 grid grid-cols-4 gap-6">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i}>
              <div className="h-3 w-16 rounded bg-slate-50 animate-skeleton-pulse" />
              <div className="mt-2 h-6 w-24 rounded bg-slate-100 animate-skeleton-pulse" />
            </div>
          ))}
        </div>
      </div>
      <div className="rounded-[24px] border border-slate-100 bg-white p-8">
        <div className="h-6 w-32 rounded bg-slate-100 animate-skeleton-pulse" />
        <div className="mt-6 space-y-4">
          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="h-20 rounded-xl bg-slate-50 animate-skeleton-pulse" />
          ))}
        </div>
      </div>
    </div>
  );
}

// ── Main Component ──

export default function CampaignDetailPage() {
  const { id } = useParams<{ id: string }>();
  const _router = useRouter();
  const [campaign, setCampaign] = useState<CampaignDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [expandedAdSets, setExpandedAdSets] = useState<Set<string>>(new Set());

  const fetchCampaign = useCallback(() => {
    fetch(`/api/campaigns/${id}`)
      .then((res) => {
        if (!res.ok) throw new Error("Not found");
        return res.json();
      })
      .then((data) => {
        setCampaign(data.campaign);
        // Expand all ad sets by default
        if (data.campaign?.adSets) {
          setExpandedAdSets(new Set(data.campaign.adSets.map((a: AdSet) => a.id)));
        }
        setLoading(false);
      })
      .catch(() => {
        setLoading(false);
      });
  }, [id]);

  useEffect(() => {
    fetchCampaign();
  }, [fetchCampaign]);

  const updateStatus = async (newStatus: string) => {
    if (!campaign) return;
    setUpdating(true);
    try {
      const res = await fetch(`/api/campaigns/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      if (!res.ok) throw new Error("Update failed");
      const data = await res.json();
      setCampaign((prev) => prev ? { ...prev, status: data.campaign.status } : prev);
      toast.success(
        newStatus === "PUBLISHED"
          ? "Kampagne aktiviert"
          : newStatus === "PAUSED"
          ? "Kampagne pausiert"
          : "Status aktualisiert"
      );
    } catch {
      toast.error("Status konnte nicht aktualisiert werden");
    } finally {
      setUpdating(false);
    }
  };

  const toggleAdSet = (adSetId: string) => {
    setExpandedAdSets((prev) => {
      const next = new Set(prev);
      if (next.has(adSetId)) {
        next.delete(adSetId);
      } else {
        next.add(adSetId);
      }
      return next;
    });
  };

  if (loading) {
    return (
      <div className="space-y-6 animate-app-fade-in">
        <DetailSkeleton />
      </div>
    );
  }

  if (!campaign) {
    return (
      <div className="space-y-6 animate-app-fade-in">
        <Link
          href="/campaigns"
          className="inline-flex items-center gap-1.5 text-[13px] text-slate-500 hover:text-slate-700 transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Zurück zu Kampagnen
        </Link>
        <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 py-20">
          <div className="flex flex-col items-center">
            <Megaphone className="h-6 w-6 text-slate-300" />
            <p className="mt-3 text-[14px] text-slate-500">Kampagne nicht gefunden</p>
            <Link href="/campaigns" className="mt-3 text-[13px] text-indigo-600 hover:text-indigo-700">
              Zur Übersicht
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const statusCfg = STATUS_CONFIG[campaign.status] ?? STATUS_CONFIG.DRAFT;
  const totalCreatives = campaign.adSets.reduce((sum, as_) => sum + as_.creatives.length, 0);

  return (
    <div className="space-y-6 animate-app-fade-in">
      {/* Back Link */}
      <Link
        href="/campaigns"
        className="inline-flex items-center gap-1.5 text-[13px] text-slate-500 hover:text-slate-700 transition-colors"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Zurück zu Kampagnen
      </Link>

      {/* Campaign Header Card */}
      <div className="rounded-[24px] border border-slate-100 bg-white overflow-hidden shadow-[0_1px_3px_rgba(0,0,0,0.04)]">
        <div className="p-8">
          {/* Top row: Name + Actions */}
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
            <div className="flex items-start gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-indigo-50">
                <Megaphone className="h-5 w-5 text-indigo-600" />
              </div>
              <div>
                <h1 className="text-[22px] font-bold tracking-tight text-slate-900">
                  {campaign.name}
                </h1>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${statusCfg.bgClass}`}>
                    <span className={`h-1.5 w-1.5 rounded-full ${statusCfg.dotClass} ${campaign.status === "PUBLISHED" ? "animate-pulse" : ""}`} />
                    {statusCfg.label}
                  </span>
                  <Link
                    href={`/clients/${campaign.client.id}`}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-200 transition-colors"
                  >
                    {campaign.client.name}
                    {campaign.client.industry && (
                      <span className="text-slate-400 ml-1">{campaign.client.industry}</span>
                    )}
                  </Link>
                  {campaign.metaCampaignId && (
                    <span className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1 text-[11px] font-medium text-indigo-600">
                      <ExternalLink className="h-3 w-3" />
                      Meta #{campaign.metaCampaignId.slice(0, 10)}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex items-center gap-2 shrink-0">
              {campaign.status === "PUBLISHED" ? (
                <button
                  onClick={() => updateStatus("PAUSED")}
                  disabled={updating}
                  className="inline-flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-[13px] font-medium text-amber-700 hover:bg-amber-100 transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {updating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Pause className="h-3.5 w-3.5" />}
                  Pausieren
                </button>
              ) : (
                <button
                  onClick={() => updateStatus("PUBLISHED")}
                  disabled={updating}
                  className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-[13px] font-medium text-emerald-700 hover:bg-emerald-100 transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {updating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                  Aktivieren
                </button>
              )}
              <button
                onClick={() => updateStatus("DRAFT")}
                disabled={updating || campaign.status === "DRAFT"}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-[13px] font-medium text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-30 cursor-pointer"
              >
                <Archive className="h-3.5 w-3.5" />
                Archivieren
              </button>
            </div>
          </div>

          {/* Stats Grid */}
          <div className="mt-8 grid grid-cols-2 sm:grid-cols-4 gap-6 pt-6 border-t border-slate-100">
            <div>
              <div className="flex items-center gap-1.5">
                <DollarSign className="h-3 w-3 text-slate-400" />
                <span className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400">Budget</span>
              </div>
              <p className="mt-1.5 text-[18px] font-bold text-slate-900">{formatBudget(campaign.budget)}</p>
              <p className="mt-0.5 text-[11px] text-slate-400">/Tag</p>
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <Target className="h-3 w-3 text-slate-400" />
                <span className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400">Ziel</span>
              </div>
              <p className="mt-1.5 text-[18px] font-bold text-slate-900">
                {OBJECTIVE_LABELS[campaign.objective] || campaign.objective}
              </p>
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <Calendar className="h-3 w-3 text-slate-400" />
                <span className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400">Zeitraum</span>
              </div>
              <p className="mt-1.5 text-[14px] font-semibold text-slate-900">
                {formatDate(campaign.startDate)}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                {campaign.endDate ? `bis ${formatDate(campaign.endDate)}` : "Kein Enddatum"}
              </p>
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <Layers className="h-3 w-3 text-slate-400" />
                <span className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400">Struktur</span>
              </div>
              <p className="mt-1.5 text-[18px] font-bold text-slate-900">{campaign.adSets.length}</p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Ad Sets, {totalCreatives} Creatives
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Ad Sets */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-[17px] font-semibold text-slate-900">Ad Sets & Creatives</h2>
          <span className="text-[12px] text-slate-400">
            {campaign.adSets.length} {campaign.adSets.length === 1 ? "Ad Set" : "Ad Sets"}
          </span>
        </div>

        {campaign.adSets.length === 0 ? (
          <div className="rounded-[20px] border border-dashed border-slate-200 bg-slate-50/50 py-16">
            <div className="flex flex-col items-center">
              <Layers className="h-5 w-5 text-slate-300" />
              <p className="mt-3 text-[13px] text-slate-500">Keine Ad Sets vorhanden</p>
              <p className="mt-1 text-[12px] text-slate-400">
                Ad Sets werden beim Kampagnen-Launch erstellt
              </p>
            </div>
          </div>
        ) : (
          campaign.adSets.map((adSet) => {
            const isExpanded = expandedAdSets.has(adSet.id);
            let targeting: Record<string, unknown> = {};
            try {
              targeting = JSON.parse(adSet.targeting);
            } catch {
              // ignore
            }

            return (
              <div
                key={adSet.id}
                className="rounded-[20px] border border-slate-100 bg-white overflow-hidden shadow-[0_1px_3px_rgba(0,0,0,0.04)] transition-all duration-200"
              >
                {/* Ad Set Header */}
                <button
                  onClick={() => toggleAdSet(adSet.id)}
                  className="w-full flex items-center justify-between px-6 py-4 hover:bg-slate-50/50 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-50">
                      <Layers className="h-4 w-4 text-violet-600" />
                    </div>
                    <div className="text-left">
                      <p className="text-[14px] font-semibold text-slate-900">{adSet.name}</p>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="text-[11px] text-slate-400">
                          {adSet.creatives.length} {adSet.creatives.length === 1 ? "Creative" : "Creatives"}
                        </span>
                        {adSet.metaAdSetId && (
                          <span className="inline-flex items-center gap-0.5 text-[11px] text-indigo-500">
                            <ExternalLink className="h-2.5 w-2.5" />
                            Meta
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    {/* Targeting summary */}
                    {targeting.age_min != null && (
                      <span className="hidden sm:inline-flex items-center rounded-lg bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500">
                        {String(targeting.age_min)}–{String(targeting.age_max || "65+")} J.
                      </span>
                    )}
                    {isExpanded ? (
                      <ChevronDown className="h-4 w-4 text-slate-400 transition-transform" />
                    ) : (
                      <ChevronRight className="h-4 w-4 text-slate-400 transition-transform" />
                    )}
                  </div>
                </button>

                {/* Creatives List */}
                {isExpanded && (
                  <div className="border-t border-slate-100 animate-app-fade-in">
                    {adSet.creatives.length === 0 ? (
                      <div className="py-10 text-center">
                        <ImageIcon className="mx-auto h-5 w-5 text-slate-300" />
                        <p className="mt-2 text-[12px] text-slate-400">Keine Creatives</p>
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {adSet.creatives.map((creative) => {
                          const creativeSt = CREATIVE_STATUS[creative.status] ?? CREATIVE_STATUS.GENERATED;

                          return (
                            <div
                              key={creative.id}
                              className="group flex items-center gap-4 px-6 py-4 hover:bg-slate-50/50 transition-colors"
                            >
                              {/* Thumbnail */}
                              <div className="h-14 w-14 shrink-0 rounded-xl bg-slate-100 overflow-hidden border border-slate-200">
                                {creative.imageUrl ? (
                                  <img
                                    src={creative.imageUrl}
                                    alt={creative.headline}
                                    className="h-full w-full object-cover"
                                  />
                                ) : (
                                  <div className="flex h-full w-full items-center justify-center">
                                    <ImageIcon className="h-5 w-5 text-slate-300" />
                                  </div>
                                )}
                              </div>

                              {/* Content */}
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-[13px] font-semibold text-slate-900">
                                  {creative.headline}
                                </p>
                                <p className="mt-0.5 truncate text-[12px] text-slate-500">
                                  {creative.primaryText.slice(0, 80)}{creative.primaryText.length > 80 ? "..." : ""}
                                </p>
                              </div>

                              {/* CTA */}
                              <span className="hidden sm:inline-flex shrink-0 items-center rounded-lg bg-orange-50 px-2 py-0.5 text-[10px] font-semibold text-orange-600">
                                {creative.callToAction}
                              </span>

                              {/* Status */}
                              <span className={`shrink-0 inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${creativeSt.className}`}>
                                {creativeSt.label}
                              </span>

                              {/* Meta link */}
                              {creative.metaAdId && (
                                <span className="shrink-0 text-[10px] text-indigo-500 font-mono">
                                  #{creative.metaAdId.slice(0, 8)}
                                </span>
                              )}

                              {/* Hover actions */}
                              <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                                <button
                                  onClick={() => navigator.clipboard.writeText(creative.headline)}
                                  title="Headline kopieren"
                                  className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-white hover:text-slate-700 hover:shadow-sm transition-all duration-150"
                                >
                                  <Copy className="h-3 w-3" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Campaign Meta Info */}
      <div className="rounded-[20px] border border-slate-100 bg-slate-50/50 p-6">
        <div className="flex flex-wrap items-center gap-6 text-[11px] text-slate-400">
          <span>
            Erstellt: <span className="font-medium text-slate-500">{formatDateTime(campaign.createdAt)}</span>
          </span>
          <span>
            Aktualisiert: <span className="font-medium text-slate-500">{formatDateTime(campaign.updatedAt)}</span>
          </span>
          <span className="font-mono">
            ID: {campaign.id}
          </span>
        </div>
      </div>
    </div>
  );
}
