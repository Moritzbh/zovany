"use client";

import { useEffect, useState } from "react";
import { onClientChange } from "@/components/layout/header";
import {
  FileText,
  Loader2,
  Sparkles,
  TrendingUp,
  AlertTriangle,
  Lightbulb,
  ShieldAlert,
  ListChecks,
  Palette,
  Gauge,
} from "lucide-react";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface ClientInfo {
  id: string;
  name: string;
}

interface Report {
  summary: string;
  keyFindings: string[];
  opportunities: string[];
  risks: string[];
  recommendedNextSteps: string[];
  creativeRecommendations: string[];
  dataLimitations: string[];
  confidence: number;
}

// ---------------------------------------------------------------------------
// Skeleton
// ---------------------------------------------------------------------------

function ReportSkeleton() {
  return (
    <div className="space-y-4 animate-pulse">
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="bg-white rounded-[24px] p-6 shadow-sm">
          <div className="flex items-center gap-3 mb-4">
            <div className="h-10 w-10 rounded-2xl bg-slate-100" />
            <div className="h-5 w-40 rounded bg-slate-100" />
          </div>
          <div className="space-y-2">
            <div className="h-4 w-full rounded bg-slate-50" />
            <div className="h-4 w-3/4 rounded bg-slate-50" />
            <div className="h-4 w-1/2 rounded bg-slate-50" />
          </div>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Report Section Card
// ---------------------------------------------------------------------------

function ReportSection({
  icon: Icon,
  iconBg,
  iconColor,
  title,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  iconBg: string;
  iconColor: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="bg-white rounded-[24px] p-6 shadow-sm">
      <div className="flex items-center gap-3 mb-4">
        <div className={`flex h-10 w-10 items-center justify-center rounded-2xl ${iconBg}`}>
          <Icon className={`h-5 w-5 ${iconColor}`} />
        </div>
        <h3 className="text-[15px] font-bold text-slate-900">{title}</h3>
      </div>
      {children}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main Page
// ---------------------------------------------------------------------------

export default function ReportPage() {
  const [clients, setClients] = useState<ClientInfo[]>([]);
  const [selectedClientId, setSelectedClientId] = useState<string>("");
  const [, setSelectedClientName] = useState<string>("");
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Listen to header client selector changes
  useEffect(() => {
    const unsub = onClientChange((clientId, clientName) => {
      if (clientId) {
        setSelectedClientId(clientId);
        setSelectedClientName(clientName);
      }
    });
    return unsub;
  }, []);

  // Fetch clients on mount
  useEffect(() => {
    fetch("/api/clients")
      .then((res) => res.json())
      .then((data) => {
        if (data.clients) setClients(data.clients);
      })
      .catch(() => {});
  }, []);

  // Try to load cached report when client changes
  useEffect(() => {
    if (!selectedClientId) {
      setReport(null);
      return;
    }
    fetch(`/api/ai/report?clientId=${selectedClientId}`)
      .then((res) => res.json())
      .then((data) => {
        if (data.summary) {
          setReport(data);
        } else {
          setReport(null);
        }
      })
      .catch(() => setReport(null));
  }, [selectedClientId]);

  const generateReport = async () => {
    if (!selectedClientId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/ai/report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId: selectedClientId, timeRange: "30d" }),
      });
      const data = await res.json();
      if (data.error) {
        setError(data.error);
      } else if (data.summary) {
        setReport(data);
      }
    } catch {
      setError("Fehler beim Generieren des Reports.");
    } finally {
      setLoading(false);
    }
  };

  const _selectedClient = clients.find((c) => c.id === selectedClientId);

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      {/* Page Header */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#0F172A] via-[#1E293B] to-[#0F172A] p-6 lg:p-8">
        <div
          className="absolute top-0 right-0 w-64 h-64 rounded-full opacity-[0.08]"
          style={{ background: "radial-gradient(circle, #6366F1, transparent 70%)", transform: "translate(20%, -40%)" }}
        />
        <div
          className="absolute bottom-0 left-1/3 w-48 h-48 rounded-full opacity-[0.06]"
          style={{ background: "radial-gradient(circle, #F97316, transparent 70%)", transform: "translate(0, 40%)" }}
        />
        <div className="relative flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-white/40 mb-2">
              KI-Report
            </p>
            <h1 className="text-[26px] font-bold tracking-tight text-white">
              Strategischer KI-Report
            </h1>
            <p className="mt-1 text-[13px] text-white/50">
              Umfassende Analyse mit KI-gestützten Empfehlungen
            </p>
          </div>
        </div>
      </div>

      {/* Controls */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
        {/* Client Selector — syncs with header or manual select */}
        <select
          value={selectedClientId}
          onChange={(e) => {
            setSelectedClientId(e.target.value);
            const c = clients.find((cl) => cl.id === e.target.value);
            if (c) setSelectedClientName(c.name);
          }}
          className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-[13px] font-medium text-slate-700 shadow-sm hover:bg-slate-50 transition-colors min-w-[220px] cursor-pointer"
        >
          <option value="">Kunde auswählen...</option>
          {clients.map((client) => (
            <option key={client.id} value={client.id}>
              {client.name}
            </option>
          ))}
        </select>

        {/* Generate Button */}
        <button
          onClick={generateReport}
          disabled={!selectedClientId || loading}
          className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 px-5 py-2.5 text-[13px] font-semibold text-white shadow-sm transition-all hover:shadow-md hover:brightness-105 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {loading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Sparkles className="h-4 w-4" />
          )}
          Report generieren
          <span className="text-[11px] text-white/70">(~4 Credits)</span>
        </button>
      </div>

      {/* Error */}
      {error && (
        <div className="rounded-[24px] bg-red-50 border border-red-200 p-4">
          <p className="text-[13px] text-red-600">{error}</p>
        </div>
      )}

      {/* Loading */}
      {loading && <ReportSkeleton />}

      {/* No client selected */}
      {!selectedClientId && !loading && (
        <div className="bg-white rounded-[24px] p-12 shadow-sm text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-50 mx-auto mb-4">
            <FileText className="h-6 w-6 text-slate-300" />
          </div>
          <p className="text-[14px] font-semibold text-slate-600">Kunde auswählen</p>
          <p className="text-[12px] text-slate-400 mt-1 max-w-xs mx-auto">
            Wähle einen Kunden aus, um einen umfassenden KI-Report zu generieren.
          </p>
        </div>
      )}

      {/* Report Content */}
      {report && !loading && (
        <div className="space-y-4">
          {/* Confidence Meter */}
          <div className="bg-white rounded-[24px] p-6 shadow-sm">
            <div className="flex items-center gap-3 mb-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-indigo-50">
                <Gauge className="h-5 w-5 text-indigo-600" />
              </div>
              <div>
                <h3 className="text-[15px] font-bold text-slate-900">Report-Konfidenz</h3>
                <p className="text-[11px] text-slate-400">Basierend auf verfügbaren Daten</p>
              </div>
              <span className="ml-auto text-[24px] font-bold text-indigo-600">
                {Math.round(report.confidence * 100)}%
              </span>
            </div>
            <div className="h-2 rounded-full bg-slate-100">
              <div
                className="h-2 rounded-full bg-gradient-to-r from-indigo-500 to-violet-500 transition-all duration-700"
                style={{ width: `${Math.round(report.confidence * 100)}%` }}
              />
            </div>
          </div>

          {/* Summary */}
          <ReportSection icon={FileText} iconBg="bg-slate-100" iconColor="text-slate-600" title="Zusammenfassung">
            <p className="text-[13px] text-slate-600 leading-relaxed">{report.summary}</p>
          </ReportSection>

          {/* Key Findings */}
          {report.keyFindings?.length > 0 && (
            <ReportSection icon={TrendingUp} iconBg="bg-indigo-50" iconColor="text-indigo-600" title="Zentrale Erkenntnisse">
              <ul className="space-y-2">
                {report.keyFindings.map((finding, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <div className="mt-1.5 h-1.5 w-1.5 rounded-full bg-indigo-400 shrink-0" />
                    <p className="text-[13px] text-slate-600 leading-relaxed">{finding}</p>
                  </li>
                ))}
              </ul>
            </ReportSection>
          )}

          {/* Opportunities */}
          {report.opportunities?.length > 0 && (
            <ReportSection icon={Lightbulb} iconBg="bg-emerald-50" iconColor="text-emerald-600" title="Chancen">
              <ul className="space-y-2">
                {report.opportunities.map((item, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <div className="mt-1.5 h-1.5 w-1.5 rounded-full bg-emerald-400 shrink-0" />
                    <p className="text-[13px] text-slate-600 leading-relaxed">{item}</p>
                  </li>
                ))}
              </ul>
            </ReportSection>
          )}

          {/* Risks */}
          {report.risks?.length > 0 && (
            <ReportSection icon={ShieldAlert} iconBg="bg-red-50" iconColor="text-red-600" title="Risiken">
              <ul className="space-y-2">
                {report.risks.map((item, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <div className="mt-1.5 h-1.5 w-1.5 rounded-full bg-red-400 shrink-0" />
                    <p className="text-[13px] text-slate-600 leading-relaxed">{item}</p>
                  </li>
                ))}
              </ul>
            </ReportSection>
          )}

          {/* Next Steps */}
          {report.recommendedNextSteps?.length > 0 && (
            <ReportSection icon={ListChecks} iconBg="bg-violet-50" iconColor="text-violet-600" title="Empfohlene nächste Schritte">
              <ul className="space-y-2">
                {report.recommendedNextSteps.map((item, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <div className="mt-1.5 h-1.5 w-1.5 rounded-full bg-violet-400 shrink-0" />
                    <p className="text-[13px] text-slate-600 leading-relaxed">{item}</p>
                  </li>
                ))}
              </ul>
            </ReportSection>
          )}

          {/* Creative Recommendations */}
          {report.creativeRecommendations?.length > 0 && (
            <ReportSection icon={Palette} iconBg="bg-orange-50" iconColor="text-orange-600" title="Creative-Empfehlungen">
              <ul className="space-y-2">
                {report.creativeRecommendations.map((item, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <div className="mt-1.5 h-1.5 w-1.5 rounded-full bg-orange-400 shrink-0" />
                    <p className="text-[13px] text-slate-600 leading-relaxed">{item}</p>
                  </li>
                ))}
              </ul>
            </ReportSection>
          )}

          {/* Data Limitations */}
          {report.dataLimitations?.length > 0 && (
            <ReportSection icon={AlertTriangle} iconBg="bg-amber-50" iconColor="text-amber-600" title="Daten-Einschränkungen">
              <ul className="space-y-2">
                {report.dataLimitations.map((item, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <div className="mt-1.5 h-1.5 w-1.5 rounded-full bg-amber-400 shrink-0" />
                    <p className="text-[13px] text-slate-400 leading-relaxed">{item}</p>
                  </li>
                ))}
              </ul>
            </ReportSection>
          )}
        </div>
      )}
    </div>
  );
}
