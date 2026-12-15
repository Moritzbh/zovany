"use client";

import { useEffect, useState, useCallback } from "react";
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";
import { ChevronLeft, ChevronRight, Cpu, Search, ImageIcon, Coins, Wallet, Clock, CheckCircle, XCircle, ArrowUpCircle, ArrowDownCircle, RefreshCw } from "lucide-react";
import { formatCostCents, PROVIDER_LABELS } from "@/config/ai-cost-config";

interface AgencyUsageData {
  year: number;
  month: number;
  totalCostCents: number;
  geminiTokens: number;
  geminiCostCents: number;
  geminiCallCount: number;
  manusTaskCount: number;
  manusCostCents: number;
  nanoBananaImages: number;
  nanobanaCostCents: number;
  clients: {
    clientId: string;
    clientName: string;
    totalCostCents: number;
    geminiCostCents: number;
    manusCostCents: number;
    nanobanaCostCents: number;
  }[];
}

interface UsageLog {
  id: string;
  clientName: string;
  provider: string;
  operationType: string;
  costCents: number;
  success: boolean;
  createdAt: string;
}

interface Transaction {
  id: string;
  type: string;
  amountCents: number;
  balanceAfter: number;
  description: string;
  createdAt: string;
}

interface HistoryEntry {
  year: number;
  month: number;
  totalCostCents: number;
  geminiCostCents: number;
  manusCostCents: number;
  nanobanaCostCents: number;
}

const MONTH_NAMES = [
  "", "Januar", "Februar", "März", "April", "Mai", "Juni",
  "Juli", "August", "September", "Oktober", "November", "Dezember",
];

export function AgencyUsageDashboard() {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [data, setData] = useState<AgencyUsageData | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [logs, setLogs] = useState<UsageLog[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [balanceCents, setBalanceCents] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [usageRes, historyRes, balanceRes, logsRes] = await Promise.all([
        fetch(`/api/usage/agency?year=${year}&month=${month}`),
        fetch(`/api/usage/agency/history?months=6`),
        fetch(`/api/billing/balance`),
        fetch(`/api/usage/agency/logs?year=${year}&month=${month}`),
      ]);
      if (usageRes.ok) {
        setData(await usageRes.json());
      }
      if (historyRes.ok) {
        const h = await historyRes.json();
        setHistory(h.history || []);
      }
      if (balanceRes.ok) {
        const b = await balanceRes.json();
        if (typeof b.balanceCents === "number") {
          setBalanceCents(b.balanceCents);
        }
        if (b.transactions) {
          setTransactions(b.transactions);
        }
      }
      if (logsRes.ok) {
        const l = await logsRes.json();
        setLogs(l.logs || []);
      }
    } catch {
      // silently fail
    } finally {
      setLoading(false);
    }
  }, [year, month]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  function goToPrevMonth() {
    if (month === 1) {
      setMonth(12);
      setYear(year - 1);
    } else {
      setMonth(month - 1);
    }
  }

  function goToNextMonth() {
    const n = new Date();
    const nextMonth = month === 12 ? 1 : month + 1;
    const nextYear = month === 12 ? year + 1 : year;
    if (nextYear > n.getFullYear() || (nextYear === n.getFullYear() && nextMonth > n.getMonth() + 1)) {
      return; // Don't go to future months
    }
    setMonth(nextMonth);
    setYear(nextYear);
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-indigo-200 border-t-indigo-600" />
      </div>
    );
  }

  // 1 cent = 1 credit — show raw values as credits
  const clientChartData = (data?.clients || []).map((c) => ({
    name: c.clientName.length > 15 ? c.clientName.slice(0, 15) + "..." : c.clientName,
    fullName: c.clientName,
    gemini: c.geminiCostCents,
    manus: c.manusCostCents,
    nanobanana: c.nanobanaCostCents,
  }));

  const historyChartData = history.map((h) => ({
    label: `${MONTH_NAMES[h.month]?.slice(0, 3)} ${h.year}`,
    gesamt: h.totalCostCents,
    gemini: h.geminiCostCents,
    manus: h.manusCostCents,
    nanobanana: h.nanobanaCostCents,
  }));

  return (
    <div className="space-y-6">
      {/* Month selector */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button
            onClick={goToPrevMonth}
            className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50 hover:text-slate-700 transition-colors"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="text-sm font-semibold text-slate-700 min-w-[140px] text-center">
            {MONTH_NAMES[month]} {year}
          </span>
          <button
            onClick={goToNextMonth}
            className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50 hover:text-slate-700 transition-colors"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Balance card */}
      {balanceCents !== null && (
        <div className="rounded-2xl border border-slate-200 bg-gradient-to-br from-indigo-50 to-violet-50 p-5">
          <div className="flex items-center gap-3 mb-3">
            <div className="rounded-xl p-2 bg-white/80">
              <Wallet className="h-5 w-5 text-indigo-600" />
            </div>
            <span className="text-xs font-medium text-slate-500 uppercase tracking-wider">Credits</span>
          </div>
          <p className={`text-2xl font-bold ${balanceCents > 500 ? "text-emerald-600" : balanceCents >= 100 ? "text-amber-600" : "text-red-600"}`}>
            {balanceCents.toLocaleString("de-DE")}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Wird bei jeder KI-Nutzung automatisch abgebucht
          </p>
        </div>
      )}

      {/* Stat cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Gesamtkosten"
          value={formatCostCents(data?.totalCostCents || 0)}
          icon={<Coins className="h-5 w-5 text-indigo-500" />}
          accent="indigo"
        />
        <StatCard
          title={PROVIDER_LABELS.gemini}
          value={formatCostCents(data?.geminiCostCents || 0)}
          subtitle={`${(data?.geminiCallCount || 0).toLocaleString("de-DE")} Aufrufe`}
          icon={<Cpu className="h-5 w-5 text-violet-500" />}
          accent="violet"
        />
        <StatCard
          title={PROVIDER_LABELS.manus}
          value={formatCostCents(data?.manusCostCents || 0)}
          subtitle={`${data?.manusTaskCount || 0} Aufgaben`}
          icon={<Search className="h-5 w-5 text-orange-500" />}
          accent="orange"
        />
        <StatCard
          title={PROVIDER_LABELS.nanobanana}
          value={formatCostCents(data?.nanobanaCostCents || 0)}
          subtitle={`${data?.nanoBananaImages || 0} Bilder`}
          icon={<ImageIcon className="h-5 w-5 text-emerald-500" />}
          accent="emerald"
        />
      </div>

      {/* Charts row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Client cost chart */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-slate-700 mb-4">Kosten pro Kunde</h3>
          {clientChartData.length > 0 ? (
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={clientChartData} layout="vertical" margin={{ left: 10, right: 10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis type="number" tickFormatter={(v) => `${Math.round(v)} Cr`} tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="name" tick={{ fontSize: 11 }} width={110} />
                <Tooltip
                  formatter={(value) => `${Math.round(Number(value))} Credits`}
                  contentStyle={{ borderRadius: 12, border: "1px solid #e2e8f0", fontSize: 12 }}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="gemini" name="KI-Analyse" fill="#8b5cf6" radius={[0, 4, 4, 0]} stackId="stack" />
                <Bar dataKey="manus" name="KI-Recherche" fill="#f97316" radius={[0, 4, 4, 0]} stackId="stack" />
                <Bar dataKey="nanobanana" name="Bildgenerierung" fill="#10b981" radius={[0, 4, 4, 0]} stackId="stack" />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex items-center justify-center h-[280px] text-sm text-slate-400">
              Keine Daten vorhanden
            </div>
          )}
        </div>

        {/* Trend chart */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-slate-700 mb-4">Kostenverlauf (6 Monate)</h3>
          {historyChartData.length > 0 ? (
            <ResponsiveContainer width="100%" height={280}>
              <LineChart data={historyChartData} margin={{ left: 10, right: 10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis tickFormatter={(v) => `${Math.round(v)} Cr`} tick={{ fontSize: 11 }} />
                <Tooltip
                  formatter={(value) => `${Math.round(Number(value))} Credits`}
                  contentStyle={{ borderRadius: 12, border: "1px solid #e2e8f0", fontSize: 12 }}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line type="monotone" dataKey="gesamt" name="Gesamt" stroke="#6366f1" strokeWidth={2} dot={{ r: 4 }} />
                <Line type="monotone" dataKey="gemini" name="KI-Analyse" stroke="#8b5cf6" strokeWidth={1.5} strokeDasharray="4 4" />
                <Line type="monotone" dataKey="manus" name="KI-Recherche" stroke="#f97316" strokeWidth={1.5} strokeDasharray="4 4" />
                <Line type="monotone" dataKey="nanobanana" name="Bildgenerierung" stroke="#10b981" strokeWidth={1.5} strokeDasharray="4 4" />
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex items-center justify-center h-[280px] text-sm text-slate-400">
              Keine historischen Daten vorhanden
            </div>
          )}
        </div>
      </div>

      {/* Detailed usage log */}
      {logs.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-slate-400" />
              <h3 className="text-sm font-semibold text-slate-700">Nutzungsprotokoll</h3>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/50">
                  <th className="px-5 py-3 text-left font-medium text-slate-500">Datum & Uhrzeit</th>
                  <th className="px-5 py-3 text-left font-medium text-slate-500">Kunde</th>
                  <th className="px-5 py-3 text-left font-medium text-slate-500">Anbieter</th>
                  <th className="px-5 py-3 text-left font-medium text-slate-500">Vorgang</th>
                  <th className="px-5 py-3 text-right font-medium text-slate-500">Credits</th>
                  <th className="px-5 py-3 text-center font-medium text-slate-500">Status</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => {
                  const date = new Date(log.createdAt);
                  const providerLabel = PROVIDER_LABELS[log.provider as keyof typeof PROVIDER_LABELS] || log.provider;
                  const opLabels: Record<string, string> = {
                    styleguide: "Markenanalyse",
                    strategy: "Strategie",
                    ad_texts: "Ad-Texte",
                    creative_brief: "Creative Brief",
                    image_generation: "Bildgenerierung",
                    market_analysis: "Marktanalyse",
                    competitor_analysis: "Wettbewerber",
                    creative_frequency: "Frequenz-Analyse",
                  };
                  return (
                    <tr key={log.id} className="border-b border-slate-50 hover:bg-slate-50/50 transition-colors">
                      <td className="px-5 py-3 text-slate-600 whitespace-nowrap">
                        <div className="text-[13px]">
                          {date.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" })}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {date.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
                        </div>
                      </td>
                      <td className="px-5 py-3 font-medium text-slate-700">{log.clientName}</td>
                      <td className="px-5 py-3 text-slate-600">{providerLabel}</td>
                      <td className="px-5 py-3 text-slate-600">{opLabels[log.operationType] || log.operationType}</td>
                      <td className="px-5 py-3 text-right font-semibold text-slate-900">{formatCostCents(log.costCents)}</td>
                      <td className="px-5 py-3 text-center">
                        {log.success ? (
                          <CheckCircle className="h-4 w-4 text-emerald-500 mx-auto" />
                        ) : (
                          <XCircle className="h-4 w-4 text-red-500 mx-auto" />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Client table */}
      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100">
          <h3 className="text-sm font-semibold text-slate-700">Kunden-Ranking nach KI-Kosten</h3>
        </div>
        {(data?.clients || []).length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/50">
                  <th className="px-5 py-3 text-left font-medium text-slate-500">#</th>
                  <th className="px-5 py-3 text-left font-medium text-slate-500">Kunde</th>
                  <th className="px-5 py-3 text-right font-medium text-slate-500">KI-Analyse</th>
                  <th className="px-5 py-3 text-right font-medium text-slate-500">KI-Recherche</th>
                  <th className="px-5 py-3 text-right font-medium text-slate-500">Bilder</th>
                  <th className="px-5 py-3 text-right font-medium text-slate-500">Gesamt</th>
                </tr>
              </thead>
              <tbody>
                {(data?.clients || []).map((client, idx) => (
                  <tr key={client.clientId} className="border-b border-slate-50 hover:bg-slate-50/50 transition-colors">
                    <td className="px-5 py-3 text-slate-400 font-medium">{idx + 1}</td>
                    <td className="px-5 py-3 font-medium text-slate-700">{client.clientName}</td>
                    <td className="px-5 py-3 text-right text-slate-600">{formatCostCents(client.geminiCostCents)}</td>
                    <td className="px-5 py-3 text-right text-slate-600">{formatCostCents(client.manusCostCents)}</td>
                    <td className="px-5 py-3 text-right text-slate-600">{formatCostCents(client.nanobanaCostCents)}</td>
                    <td className="px-5 py-3 text-right font-semibold text-slate-900">{formatCostCents(client.totalCostCents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="flex items-center justify-center py-12 text-sm text-slate-400">
            Keine Kunden-Daten vorhanden
          </div>
        )}
      </div>

      {/* Transaction history */}
      {transactions.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <RefreshCw className="h-4 w-4 text-emerald-500" />
              <div>
                <h3 className="text-sm font-semibold text-slate-700">Transaktionsverlauf</h3>
                <p className="text-[11px] text-slate-400">Letzte 50 Buchungen</p>
              </div>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/50">
                  <th className="px-5 py-3 text-left font-medium text-slate-500">Datum & Uhrzeit</th>
                  <th className="px-5 py-3 text-left font-medium text-slate-500">Beschreibung</th>
                  <th className="px-5 py-3 text-right font-medium text-slate-500">Betrag</th>
                  <th className="px-5 py-3 text-right font-medium text-slate-500">Saldo</th>
                </tr>
              </thead>
              <tbody>
                {transactions.map((tx) => {
                  const date = new Date(tx.createdAt);
                  return (
                    <tr key={tx.id} className="border-b border-slate-50 hover:bg-slate-50/50 transition-colors">
                      <td className="px-5 py-3 text-slate-500 whitespace-nowrap">
                        <div className="text-[13px]">
                          {date.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" })}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {date.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
                        </div>
                      </td>
                      <td className="px-5 py-3 text-[13px] text-slate-700">
                        <div className="flex items-center gap-2">
                          {tx.type === "TOPUP" || tx.type === "REFUND" ? (
                            <ArrowUpCircle className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                          ) : (
                            <ArrowDownCircle className="h-3.5 w-3.5 text-red-400 shrink-0" />
                          )}
                          {tx.description}
                        </div>
                      </td>
                      <td className={`px-5 py-3 text-right text-[13px] font-medium whitespace-nowrap ${tx.amountCents >= 0 ? "text-emerald-600" : "text-red-500"}`}>
                        {tx.amountCents >= 0 ? "+" : ""}{tx.amountCents.toLocaleString("de-DE")}
                      </td>
                      <td className="px-5 py-3 text-right text-[12px] text-slate-500 whitespace-nowrap">
                        {tx.balanceAfter.toLocaleString("de-DE")}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function StatCard({
  title,
  value,
  subtitle,
  icon,
  accent,
}: {
  title: string;
  value: string;
  subtitle?: string;
  icon: React.ReactNode;
  accent: string;
}) {
  const bgMap: Record<string, string> = {
    indigo: "bg-indigo-50",
    violet: "bg-violet-50",
    orange: "bg-orange-50",
    emerald: "bg-emerald-50",
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5">
      <div className="flex items-center gap-3 mb-3">
        <div className={`rounded-xl p-2 ${bgMap[accent] || "bg-slate-50"}`}>
          {icon}
        </div>
        <span className="text-xs font-medium text-slate-500 uppercase tracking-wider">{title}</span>
      </div>
      <p className="text-2xl font-bold text-slate-900">{value}</p>
      {subtitle && (
        <p className="mt-1 text-xs text-slate-400">{subtitle}</p>
      )}
    </div>
  );
}
