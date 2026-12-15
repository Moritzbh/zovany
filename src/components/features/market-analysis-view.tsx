"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  TrendingUp,
  TrendingDown,
  Lightbulb,
  AlertTriangle,
  Target,
  Download,
  BarChart3,
  ChevronDown,
  ChevronUp,
} from "lucide-react";

interface MarketAnalysisViewProps {
  clientId: string;
  competitors: {
    id: string;
    name: string;
    website: string;
    analysis: string;
    swotAnalysis: string | null;
    marketPosition: string | null;
    pricingStrategy: string | null;
    contentStrategy: string | null;
    socialMediaPresence: string | null;
  }[];
  marketAnalysis: {
    id: string;
    marketOverview: string;
    trends: string;
    opportunities: string;
    threats: string;
    targetSegments: string | null;
    recommendations: string | null;
    status: string;
  } | null;
}

function safeJsonParse<T>(str: string | null): T | null {
  if (!str) return null;
  try {
    return JSON.parse(str);
  } catch {
    return null;
  }
}

function relevanceBadge(relevance: string) {
  const map: Record<string, { label: string; className: string }> = {
    high: { label: "Hoch", className: "bg-red-50 text-red-700" },
    medium: { label: "Mittel", className: "bg-amber-50 text-amber-700" },
    low: { label: "Niedrig", className: "bg-emerald-50 text-emerald-700" },
  };
  const entry = map[relevance?.toLowerCase()] ?? map.medium;
  return (
    <span className={`${entry!.className} inline-flex items-center rounded-lg px-2 py-0.5 text-[10px] font-medium`}>
      {entry!.label}
    </span>
  );
}

function priorityBadge(priority: string) {
  return relevanceBadge(priority);
}

function severityBadge(severity: string) {
  return relevanceBadge(severity);
}

export function MarketAnalysisView({
  clientId,
  competitors,
  marketAnalysis,
}: MarketAnalysisViewProps) {
  const [expandedCompetitors, setExpandedCompetitors] = useState<Record<string, boolean>>({});

  function toggleCompetitor(id: string) {
    setExpandedCompetitors((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  if (!marketAnalysis) {
    return (
      <div className="animate-app-fade-in rounded-xl border border-slate-100 bg-white">
        <div className="p-6">
          <div className="flex flex-col items-center py-12">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-50">
              <BarChart3 className="h-6 w-6 text-slate-300" />
            </div>
            <p className="mt-3 text-[13px] font-medium text-slate-500">Noch keine Marktanalyse</p>
            <p className="mt-1 text-[13px] text-slate-400">
              Die Marktanalyse wird erstellt, sobald ausreichend Daten vorliegen.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const trends = safeJsonParse<
    { title: string; description: string; relevance: string }[]
  >(marketAnalysis.trends);

  const opportunities = safeJsonParse<
    { title: string; description: string; priority: string }[]
  >(marketAnalysis.opportunities);

  const threats = safeJsonParse<
    { title: string; description: string; severity: string }[]
  >(marketAnalysis.threats);

  const recommendations = safeJsonParse<
    { title: string; description: string; category?: string }[]
  >(marketAnalysis.recommendations);

  const targetSegments = safeJsonParse<
    { name: string; description: string; size?: string }[]
  >(marketAnalysis.targetSegments);

  return (
    <div className="animate-app-fade-in rounded-xl border border-slate-100 bg-white">
      <div className="space-y-6 p-6">
        {/* Marktübersicht */}
        <div>
          <div className="mb-3 flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50">
              <BarChart3 className="h-4 w-4 text-indigo-600" />
            </div>
            <h4 className="text-[15px] font-semibold text-slate-900">
              Marktübersicht
            </h4>
          </div>
          <p className="text-[13px] leading-relaxed text-slate-500">
            {marketAnalysis.marketOverview}
          </p>
        </div>

        {/* Zielsegmente */}
        {targetSegments && targetSegments.length > 0 && (
          <div>
            <div className="mb-3 flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-50">
                <Target className="h-4 w-4 text-violet-600" />
              </div>
              <h4 className="text-[15px] font-semibold text-slate-900">
                Zielsegmente
              </h4>
            </div>
            <div className="grid gap-2 md:grid-cols-2">
              {targetSegments.map((segment, i) => (
                <div key={i} className="rounded-xl bg-slate-50 px-4 py-3">
                  <p className="text-[13px] font-semibold text-slate-900">{segment.name}</p>
                  <p className="mt-1 text-[13px] text-slate-500">{segment.description}</p>
                  {segment.size && (
                    <p className="mt-1 text-[11px] text-slate-400">{segment.size}</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Konkurrenten */}
        {competitors.length > 0 && (
          <div>
            <div className="mb-3 flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-50">
                <Target className="h-4 w-4 text-orange-600" />
              </div>
              <h4 className="text-[15px] font-semibold text-slate-900">
                Wettbewerber
              </h4>
            </div>
            <div className="space-y-3">
              {competitors.map((competitor) => {
                const analysis = safeJsonParse<{
                  summary?: string;
                  strengths?: string[];
                  weaknesses?: string[];
                  differentiators?: string[];
                }>(competitor.analysis);
                const swot = safeJsonParse<{
                  strengths?: string[];
                  weaknesses?: string[];
                  opportunities?: string[];
                  threats?: string[];
                }>(competitor.swotAnalysis);
                const marketPosition = safeJsonParse<{
                  position?: string;
                  marketShare?: string;
                  description?: string;
                }>(competitor.marketPosition);
                const pricingStrategy = safeJsonParse<{
                  model?: string;
                  range?: string;
                  description?: string;
                }>(competitor.pricingStrategy);
                const isExpanded = expandedCompetitors[competitor.id] ?? false;

                return (
                  <div
                    key={competitor.id}
                    className="rounded-xl border border-slate-100 bg-white p-5 space-y-4"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <h5 className="text-[15px] font-semibold text-slate-900">{competitor.name}</h5>
                        <p className="text-[11px] text-slate-400">{competitor.website}</p>
                      </div>
                      <button
                        onClick={() => toggleCompetitor(competitor.id)}
                        className="flex items-center gap-1 rounded-xl px-3 py-1.5 text-[13px] text-slate-500 transition-colors hover:bg-slate-50"
                      >
                        {isExpanded ? (
                          <>Weniger <ChevronUp className="h-3.5 w-3.5" /></>
                        ) : (
                          <>Details <ChevronDown className="h-3.5 w-3.5" /></>
                        )}
                      </button>
                    </div>

                    {analysis?.summary && (
                      <p className="text-[13px] leading-relaxed text-slate-500">
                        {analysis.summary}
                      </p>
                    )}

                    {/* Stärken / Schwächen / Differenzierung */}
                    {analysis && (
                      <div className="grid gap-3 md:grid-cols-3">
                        {analysis.strengths && analysis.strengths.length > 0 && (
                          <div className="rounded-xl bg-emerald-50 p-3">
                            <h6 className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700">
                              <TrendingUp className="h-3 w-3" /> Stärken
                            </h6>
                            <ul className="space-y-1">
                              {analysis.strengths.map((s, i) => (
                                <li key={i} className="text-[11px] leading-relaxed text-slate-500">{s}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {analysis.weaknesses && analysis.weaknesses.length > 0 && (
                          <div className="rounded-xl bg-red-50 p-3">
                            <h6 className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-red-700">
                              <TrendingDown className="h-3 w-3" /> Schwächen
                            </h6>
                            <ul className="space-y-1">
                              {analysis.weaknesses.map((w, i) => (
                                <li key={i} className="text-[11px] leading-relaxed text-slate-500">{w}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {analysis.differentiators && analysis.differentiators.length > 0 && (
                          <div className="rounded-xl bg-blue-50 p-3">
                            <h6 className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-blue-700">
                              <Lightbulb className="h-3 w-3" /> Differenzierung
                            </h6>
                            <ul className="space-y-1">
                              {analysis.differentiators.map((d, i) => (
                                <li key={i} className="text-[11px] leading-relaxed text-slate-500">{d}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    )}

                    {isExpanded && (
                      <div className="space-y-4">
                        {/* SWOT-Analyse */}
                        {swot && (
                          <div>
                            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                              SWOT-Analyse
                            </p>
                            <div className="grid grid-cols-2 gap-2">
                              <div className="rounded-xl bg-emerald-50 p-3">
                                <p className="mb-1 text-[10px] font-semibold text-emerald-700">Stärken</p>
                                <ul className="space-y-0.5">
                                  {swot.strengths?.map((s, i) => (
                                    <li key={i} className="text-[10px] text-slate-500">{s}</li>
                                  ))}
                                </ul>
                              </div>
                              <div className="rounded-xl bg-red-50 p-3">
                                <p className="mb-1 text-[10px] font-semibold text-red-700">Schwächen</p>
                                <ul className="space-y-0.5">
                                  {swot.weaknesses?.map((w, i) => (
                                    <li key={i} className="text-[10px] text-slate-500">{w}</li>
                                  ))}
                                </ul>
                              </div>
                              <div className="rounded-xl bg-blue-50 p-3">
                                <p className="mb-1 text-[10px] font-semibold text-blue-700">Chancen</p>
                                <ul className="space-y-0.5">
                                  {swot.opportunities?.map((o, i) => (
                                    <li key={i} className="text-[10px] text-slate-500">{o}</li>
                                  ))}
                                </ul>
                              </div>
                              <div className="rounded-xl bg-orange-50 p-3">
                                <p className="mb-1 text-[10px] font-semibold text-orange-700">Risiken</p>
                                <ul className="space-y-0.5">
                                  {swot.threats?.map((t, i) => (
                                    <li key={i} className="text-[10px] text-slate-500">{t}</li>
                                  ))}
                                </ul>
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Marktposition */}
                        {marketPosition && (
                          <div className="rounded-xl bg-slate-50 px-4 py-3">
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Marktposition</p>
                            {marketPosition.position && (
                              <p className="mt-1 text-[13px] font-medium text-slate-900">{marketPosition.position}</p>
                            )}
                            {marketPosition.marketShare && (
                              <p className="mt-0.5 text-[11px] text-slate-500">
                                Marktanteil: {marketPosition.marketShare}
                              </p>
                            )}
                            {marketPosition.description && (
                              <p className="mt-1 text-[13px] text-slate-500">{marketPosition.description}</p>
                            )}
                          </div>
                        )}

                        {/* Preisstrategie */}
                        {pricingStrategy && (
                          <div className="rounded-xl bg-slate-50 px-4 py-3">
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Preisstrategie</p>
                            {pricingStrategy.model && (
                              <p className="mt-1 text-[13px] font-medium text-slate-900">{pricingStrategy.model}</p>
                            )}
                            {pricingStrategy.range && (
                              <p className="mt-0.5 text-[11px] text-slate-500">
                                Preisspanne: {pricingStrategy.range}
                              </p>
                            )}
                            {pricingStrategy.description && (
                              <p className="mt-1 text-[13px] text-slate-500">{pricingStrategy.description}</p>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Markttrends */}
        {trends && trends.length > 0 && (
          <div>
            <div className="mb-3 flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50">
                <TrendingUp className="h-4 w-4 text-emerald-600" />
              </div>
              <h4 className="text-[15px] font-semibold text-slate-900">
                Markttrends
              </h4>
            </div>
            <div className="grid gap-2 md:grid-cols-2">
              {trends.map((trend, i) => (
                <div key={i} className="rounded-xl border border-slate-100 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-[13px] font-semibold text-slate-900">{trend.title}</p>
                    {relevanceBadge(trend.relevance)}
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
                    {trend.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Chancen */}
        {opportunities && opportunities.length > 0 && (
          <div>
            <div className="mb-3 flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50">
                <Lightbulb className="h-4 w-4 text-amber-600" />
              </div>
              <h4 className="text-[15px] font-semibold text-slate-900">
                Chancen
              </h4>
            </div>
            <div className="grid gap-2 md:grid-cols-2">
              {opportunities.map((opp, i) => (
                <div key={i} className="rounded-xl bg-emerald-50 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-[13px] font-semibold text-emerald-700">
                      {opp.title}
                    </p>
                    {priorityBadge(opp.priority)}
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
                    {opp.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Risiken */}
        {threats && threats.length > 0 && (
          <div>
            <div className="mb-3 flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-red-50">
                <AlertTriangle className="h-4 w-4 text-red-600" />
              </div>
              <h4 className="text-[15px] font-semibold text-slate-900">
                Risiken
              </h4>
            </div>
            <div className="grid gap-2 md:grid-cols-2">
              {threats.map((threat, i) => (
                <div key={i} className="rounded-xl bg-red-50 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-[13px] font-semibold text-red-700">
                      {threat.title}
                    </p>
                    {severityBadge(threat.severity)}
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
                    {threat.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Empfehlungen */}
        {recommendations && recommendations.length > 0 && (
          <div>
            <div className="mb-3 flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50">
                <Lightbulb className="h-4 w-4 text-sky-600" />
              </div>
              <h4 className="text-[15px] font-semibold text-slate-900">
                Empfehlungen
              </h4>
            </div>
            <div className="space-y-2">
              {recommendations.map((rec, i) => (
                <div key={i} className="rounded-xl bg-slate-50 px-4 py-3">
                  <div className="flex items-center gap-2">
                    <p className="text-[13px] font-semibold text-slate-900">{rec.title}</p>
                    {rec.category && (
                      <span className="inline-flex items-center rounded-lg bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                        {rec.category}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[13px] leading-relaxed text-slate-500">
                    {rec.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Aktionen */}
        <div className="flex items-center gap-2 border-t border-slate-100 pt-4">
          <Button
            variant="outline"
            size="sm"
            onClick={() => window.open(`/api/pdf/market-analysis?clientId=${clientId}`, "_blank")}
            className="gap-1.5 rounded-xl"
          >
            <Download className="h-3.5 w-3.5" />
            PDF Download
          </Button>
        </div>
      </div>
    </div>
  );
}
