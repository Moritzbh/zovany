"use client";

import { useEffect, useState, useCallback, useRef, useMemo } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { ClientAnalysisTab } from "@/components/clients/client-analysis-tab";
import { ClientStrategyTab } from "@/components/clients/client-strategy-tab";
import { ClientCreativesTab } from "@/components/clients/client-creatives-tab";
import { ClientCalendarTab } from "@/components/clients/client-calendar-tab";
import { ClientCampaignsTab } from "@/components/clients/client-campaigns-tab";
import { ClientReportingTab } from "@/components/clients/client-reporting-tab";
import { ClientSettingsTab } from "@/components/clients/client-settings-tab";
import { HistorieAnsicht } from "@/components/features/historie/historie-ansicht";
import { ClientProductCatalogTab } from "@/components/clients/client-product-catalog-tab";
import { ClientCopilotStrip } from "@/components/clients/client-copilot-strip";
import { ClientPhaseSidebar } from "@/components/clients/client-phase-sidebar";
import { ClientPhaseDetail } from "@/components/clients/client-phase-detail";
import { MetaStatusBadge } from "@/components/features/meta-health-panel";
import { ActivityTicker } from "@/components/features/activity-ticker";
import type { ClientData } from "@/components/clients/types";
import {
  ArrowLeft,
  Globe,
  Loader2,
  Settings,
} from "lucide-react";
import { toast } from "sonner";

// ── Phase definitions ────────────────────────────────────────────────

interface Phase {
  key: string;
  label: string;
  color: string;
  status: "completed" | "active" | "pending";
}

function computePhases(client: ClientData, hasCatalog: boolean): Phase[] {
  const styleguideCompleted = client.styleguide?.status === "COMPLETED";
  const hasStrategies = (client.strategies?.length ?? 0) > 0;
  const hasCompletedStrategy = client.strategies?.some(
    (s) => s.status === "COMPLETED"
  );
  const hasCampaigns = (client.campaigns?.length ?? 0) > 0;
  const isAnalyzing = client.workflowStatus === "ANALYZING";
  const isStaleAnalysis = isAnalyzing && client.updatedAt
    ? Date.now() - new Date(client.updatedAt).getTime() > 45 * 60 * 1000
    : false;

  const analyseStatus: Phase["status"] = styleguideCompleted
    ? "completed"
    : (isAnalyzing && !isStaleAnalysis)
    ? "active"
    : "pending";

  const strategieStatus: Phase["status"] = hasCompletedStrategy
    ? "completed"
    : styleguideCompleted
    ? "active"
    : "pending";

  const creativesStatus: Phase["status"] = hasCampaigns
    ? "completed"
    : hasStrategies
    ? "active"
    : "pending";

  const deployStatus: Phase["status"] = hasCampaigns
    ? "completed"
    : hasCampaigns || (client.campaigns?.length ?? 0) > 0
    ? "active"
    : "pending";

  const auswertungStatus: Phase["status"] = hasCampaigns ? "active" : "pending";

  const phases: Phase[] = [
    { key: "analyse", label: "Analyse", color: "indigo", status: analyseStatus },
    { key: "strategie", label: "Strategie", color: "violet", status: strategieStatus },
  ];

  if (hasCatalog) {
    phases.push({
      key: "produktkatalog",
      label: "Katalog",
      color: "violet",
      status: styleguideCompleted ? "active" : "pending",
    });
  }

  const kampagnenStatus: Phase["status"] = hasCampaigns ? "active" : "pending";

  phases.push(
    { key: "creatives", label: "Creatives", color: "emerald", status: creativesStatus },
    { key: "deploy", label: "Kalender", color: "orange", status: deployStatus },
    { key: "kampagnen", label: "Kampagnen", color: "amber", status: kampagnenStatus },
    { key: "auswertung", label: "Auswertung", color: "blue", status: auswertungStatus }
  );

  return phases;
}

function getNextPhase(
  phases: Phase[],
  activePhase: string
): { label: string; key: string } | undefined {
  const idx = phases.findIndex((p) => p.key === activePhase);
  if (idx === -1 || idx >= phases.length - 1) return undefined;
  const next = phases[idx + 1];
  return { label: next.label, key: next.key };
}

// ── Skeleton ─────────────────────────────────────────────────────────

function DetailSkeleton() {
  return (
    <div className="space-y-8 animate-app-fade-in">
      <div>
        <div className="h-4 w-20 rounded-md bg-slate-100 animate-skeleton-pulse" />
        <div className="mt-4 h-7 w-48 rounded-md bg-slate-100 animate-skeleton-pulse" />
        <div className="mt-3 flex gap-2">
          <div className="h-6 w-32 rounded-md bg-slate-50 animate-skeleton-pulse" />
          <div className="h-6 w-20 rounded-md bg-slate-50 animate-skeleton-pulse" />
        </div>
      </div>
      <div className="h-10 rounded-lg bg-slate-50 animate-skeleton-pulse" />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="h-32 rounded-xl border border-slate-100 bg-white animate-skeleton-pulse" />
        <div className="h-32 rounded-xl border border-slate-100 bg-white animate-skeleton-pulse" />
      </div>
    </div>
  );
}

// ── Main Page ────────────────────────────────────────────────────────

export default function ClientDetailPage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [client, setClient] = useState<ClientData | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState(false);
  const [activePhase, setActivePhase] = useState("analyse");
  const prevStatusRef = useRef<string>("IDLE");

  // Sync activePhase with ?tab= URL parameter
  // Supports: analyse, strategie, creatives, deploy, freigaben, auswertung, einstellungen, produktkatalog
  // Also maps "settings" → "einstellungen" for backward compatibility (Meta OAuth callback).
  useEffect(() => {
    const tabParam = searchParams.get("tab");
    if (!tabParam) return;
    const validPhases = new Set([
      "analyse",
      "strategie",
      "produktkatalog",
      "creatives",
      "deploy",
      "kampagnen",
      "freigaben",
      "auswertung",
      "historie",
      "einstellungen",
    ]);
    const mapped = tabParam === "settings" ? "einstellungen"
      : tabParam === "freigaben" ? "kampagnen"
      : tabParam;
    if (validPhases.has(mapped)) {
      setActivePhase(mapped);
    }
  }, [searchParams]);

  const fetchClient = useCallback(async () => {
    try {
      setFetchError(false);
      const res = await fetch(`/api/clients/${params.id}`);
      if (!res.ok) throw new Error("Fetch failed");
      const data = await res.json();
      // Merge analysisInfo into client data for the frontend
      const clientWithInfo = data.client ? {
        ...data.client,
        analysisInfo: data.analysisInfo,
      } : null;
      setClient(clientWithInfo);

      if (
        clientWithInfo &&
        prevStatusRef.current === "ANALYZING" &&
        clientWithInfo.workflowStatus !== "ANALYZING"
      ) {
        if (clientWithInfo.workflowStatus === "READY" && clientWithInfo.styleguide?.status === "COMPLETED") {
          toast.success("Analyse abgeschlossen", {
            description: "Brand Style Guide ist fertig!",
          });
        } else if (clientWithInfo.styleguide?.status === "FAILED") {
          toast.error("Analyse fehlgeschlagen", {
            description: "Versuche es erneut.",
          });
        }
      }
      if (clientWithInfo) {
        prevStatusRef.current = clientWithInfo.workflowStatus;
      }
    } catch (error) {
      console.error("Error fetching client:", error);
      setFetchError(true);
    } finally {
      setLoading(false);
    }
  }, [params.id]);

  useEffect(() => {
    fetchClient();
  }, [fetchClient]);

  // Polling while ANALYZING or styleguide is GENERATING
  useEffect(() => {
    const isActive = client?.workflowStatus === "ANALYZING" || client?.styleguide?.status === "GENERATING";
    if (!client || !isActive) return;
    const interval = setInterval(fetchClient, 5000);
    return () => clearInterval(interval);
  }, [client?.workflowStatus, client?.styleguide?.status, fetchClient]);

  // Landing-Page-Katalog ist seit v2 universell verfügbar (Products, Services, Portfolio, Pricing, Contact etc.)
  // Voraussetzung: Kunde hat eine Website hinterlegt, aus der gecrawlt werden kann.
  const hasCatalog = useMemo(() => {
    if (!client) return false;
    return Boolean(client.website);
  }, [client?.website]);

  // Compute phases
  const phases = useMemo(() => {
    if (!client) return [];
    return computePhases(client, hasCatalog);
  }, [client, hasCatalog]);

  // Current phase config
  const currentPhaseConfig = useMemo(() => {
    // Settings and produktkatalog are not in the main cycle
    if (activePhase === "einstellungen") {
      return { key: "einstellungen", label: "Einstellungen", color: "indigo", status: "active" as const };
    }
    if (activePhase === "historie") {
      return { key: "historie", label: "Historie", color: "slate", status: "completed" as const };
    }
    return phases.find((p) => p.key === activePhase) ?? phases[0];
  }, [phases, activePhase]);

  const nextPhase = useMemo(() => {
    if (activePhase === "einstellungen" || activePhase === "produktkatalog" || activePhase === "historie") return undefined;
    return getNextPhase(phases, activePhase);
  }, [phases, activePhase]);

  // Navigation handler (used by copilot strip, reporting tab, etc.)
  const handleNavigate = useCallback((phase: string) => {
    // Map old tab names to new phase keys
    const mapping: Record<string, string> = {
      kalender: "deploy",
      creatives: "creatives",
      strategie: "strategie",
      analyse: "analyse",
      kampagnen: "kampagnen",
      freigaben: "kampagnen",
      auswertung: "auswertung",
      einstellungen: "einstellungen",
      settings: "einstellungen",
      historie: "historie",
      produktkatalog: "produktkatalog",
      deploy: "deploy",
    };
    setActivePhase(mapping[phase] ?? phase);
  }, []);

  // ── Loading / Error states (preserved 1:1) ────────────────────────

  if (loading) {
    return <DetailSkeleton />;
  }

  if (fetchError) {
    return (
      <div className="flex flex-col items-center justify-center py-20 animate-app-fade-in">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-red-50 border border-red-100">
          <Globe className="h-6 w-6 text-red-400" />
        </div>
        <h3 className="mt-5 text-[17px] font-semibold text-slate-900">
          Fehler beim Laden
        </h3>
        <p className="mt-2 max-w-[280px] text-center text-[13px] text-slate-500 leading-relaxed">
          Die Kundendaten konnten nicht geladen werden. Bitte versuche es erneut.
        </p>
        <button
          onClick={() => {
            setLoading(true);
            fetchClient();
          }}
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-[13px] font-semibold text-white hover:bg-slate-800 transition-colors shadow-sm"
        >
          Erneut versuchen
        </button>
        <button
          onClick={() => router.push("/clients")}
          className="mt-3 text-[13px] font-medium text-slate-400 hover:text-slate-600 transition-colors"
        >
          Zurück zu allen Kunden
        </button>
      </div>
    );
  }

  if (!client) {
    return (
      <div className="flex flex-col items-center justify-center py-20 animate-app-fade-in">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-50 border border-slate-100">
          <Globe className="h-6 w-6 text-slate-400" />
        </div>
        <p className="mt-4 text-[14px] text-slate-500">Kunde nicht gefunden</p>
        <button
          onClick={() => router.push("/clients")}
          className="mt-3 text-[13px] font-medium text-indigo-600 hover:text-indigo-500 transition-colors"
        >
          Zurück zu allen Kunden
        </button>
      </div>
    );
  }

  const isAnalyzing = client.workflowStatus === "ANALYZING";

  // ── Render ─────────────────────────────────────────────────────────

  return (
    <div className="space-y-6 animate-app-fade-in">
      {/* Client Header (preserved 1:1) */}
      <div>
        <button
          onClick={() => router.push("/clients")}
          className="mb-4 inline-flex items-center gap-1.5 text-[13px] font-medium text-slate-400 hover:text-slate-700 transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Alle Kunden
        </button>
        <div className="flex items-center justify-between">
          <h1 className="text-[26px] font-bold tracking-tight text-slate-900">
            {client.name}
          </h1>
          {/* Settings shortcut in header */}
          <button
            onClick={() => setActivePhase("einstellungen")}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-100 bg-white text-slate-400 transition-colors hover:bg-slate-50 hover:text-slate-600"
            title="Einstellungen"
          >
            <Settings className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-3 flex items-center gap-2.5 flex-wrap">
          {client.website && (
            <a
              href={client.website}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 rounded-lg bg-slate-50 px-3 py-1.5 text-[12px] text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700"
            >
              <Globe className="h-3 w-3" />
              {client.website.replace(/^https?:\/\//, "")}
            </a>
          )}
          {client.industry && (
            <Badge
              variant="secondary"
              className="text-[11px] bg-slate-100 text-slate-600"
            >
              {client.industry}
            </Badge>
          )}
          {client.niche && (
            <Badge
              variant="secondary"
              className="text-[11px] bg-indigo-50 text-indigo-600"
            >
              {client.niche}
            </Badge>
          )}
          {client.subNiche && (
            <Badge
              variant="secondary"
              className="text-[11px] bg-violet-50 text-violet-600"
            >
              {client.subNiche}
            </Badge>
          )}
          <MetaStatusBadge clientId={client.id} />
          {isAnalyzing && (
            <Badge
              variant="outline"
              className="gap-1.5 text-[11px] border-indigo-200 bg-indigo-50 text-indigo-700"
            >
              <Loader2 className="h-3 w-3 animate-spin" />
              Wird analysiert...
            </Badge>
          )}
        </div>
      </div>

      {/* AI Copilot Strip */}
      <ClientCopilotStrip client={client} onNavigate={handleNavigate} />

      {/* Activity Ticker — always visible once client has meaningful activity */}
      {((client.strategies && client.strategies.length > 0) ||
        (client.campaigns && client.campaigns.length > 0) ||
        client.styleguide?.status === "COMPLETED") && (
        <ActivityTicker clientId={client.id} onNavigate={handleNavigate} />
      )}

      {/* Mission Control Grid: Sidebar | Phase Detail */}
      {/* minmax(0,1fr) prevents the right column from blowing out the grid
          when its content has a min-width larger than the available space
          (e.g. wide tables, KPI rows, button groups). */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
        {/* Left Sidebar */}
        <div className="hidden lg:block" data-tour="client-tabs">
          <ClientPhaseSidebar
            client={client}
            phases={phases}
            activePhase={activePhase}
            onPhaseClick={handleNavigate}
          />
        </div>

        {/* Mobile phase selector (visible on < lg) */}
        <div className="lg:hidden">
          <div className="flex gap-1.5 overflow-x-auto rounded-xl border border-slate-100 bg-white p-1.5">
            {phases.map((phase) => (
              <button
                key={phase.key}
                onClick={() => handleNavigate(phase.key)}
                className={`shrink-0 rounded-lg px-3 py-2 text-[12px] font-medium transition-colors ${
                  activePhase === phase.key
                    ? "bg-orange-50 text-orange-700"
                    : "text-slate-500 hover:text-slate-700 hover:bg-slate-50"
                }`}
              >
                {phase.label}
              </button>
            ))}
            <button
              onClick={() => handleNavigate("historie")}
              className={`shrink-0 rounded-lg px-3 py-2 text-[12px] font-medium transition-colors ${
                activePhase === "historie"
                  ? "bg-orange-50 text-orange-700"
                  : "text-slate-500 hover:text-slate-700 hover:bg-slate-50"
              }`}
            >
              Historie
            </button>
            <button
              onClick={() => handleNavigate("einstellungen")}
              className={`shrink-0 rounded-lg px-3 py-2 text-[12px] font-medium transition-colors ${
                activePhase === "einstellungen"
                  ? "bg-orange-50 text-orange-700"
                  : "text-slate-500 hover:text-slate-700 hover:bg-slate-50"
              }`}
            >
              <Settings className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Right Content */}
        <ClientPhaseDetail
          activePhase={activePhase}
          phaseConfig={currentPhaseConfig}
          nextPhase={nextPhase}
          onNavigate={handleNavigate}
          showCycleLoop={activePhase === "auswertung"}
        >
          {activePhase === "analyse" && (
            <ClientAnalysisTab client={client} onUpdate={fetchClient} />
          )}

          {activePhase === "strategie" && (
            <ClientStrategyTab
              client={client}
              onUpdate={fetchClient}
              onTabChange={(tab) => handleNavigate(tab)}
            />
          )}

          {activePhase === "produktkatalog" && hasCatalog && (
            <ClientProductCatalogTab
              clientId={client.id}
              clientName={client.name}
              website={client.website}
            />
          )}

          {activePhase === "creatives" && (
            <ClientCreativesTab client={client} />
          )}

          {activePhase === "deploy" && (
            <ClientCalendarTab
              clientId={client.id}
              clientName={client.name}
              clientLogo={client.logoUrl}
              clientWebsite={client.website}
            />
          )}

          {activePhase === "kampagnen" && (
            <ClientCampaignsTab
              clientId={client.id}
              clientName={client.name}
              clientLogo={client.logoUrl}
              clientWebsite={client.website}
            />
          )}

          {activePhase === "auswertung" && (
            <ClientReportingTab
              clientId={client.id}
              onTabChange={(tab) => handleNavigate(tab)}
            />
          )}

          {activePhase === "historie" && <HistorieAnsicht brandId={client.id} kopf={false} />}

          {activePhase === "einstellungen" && (
            <ClientSettingsTab client={client} onUpdate={fetchClient} />
          )}
        </ClientPhaseDetail>
      </div>
    </div>
  );
}
