"use client";

import { useState, useEffect, useRef } from "react";
import { usePortal } from "@/components/portal/portal-provider";
import {
  Loader2,
  ArrowRight,
  TrendingUp,
  Eye,
  MousePointerClick,
  Percent,
  Wallet,
  Search,
  Compass,
  Image,
  Sparkles,
  CheckCircle2,
  Clock,
  AlertCircle,
  BarChart3,
  CalendarDays,
  Activity,
  ChevronRight,
  Zap,
  Rocket,
} from "lucide-react";
import Link from "next/link";

/* ------------------------------------------------------------------ */
/*  useCountUp – animated number                                       */
/* ------------------------------------------------------------------ */
function useCountUp(target: number, duration = 1000): number {
  const [value, setValue] = useState(0);
  const startRef = useRef<number | null>(null);
  const rafRef = useRef<number>(0);
  useEffect(() => {
    if (target === 0) {
      setValue(0);
      return;
    }
    startRef.current = null;
    function tick(ts: number) {
      if (startRef.current === null) startRef.current = ts;
      const elapsed = ts - startRef.current;
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setValue(Math.round(eased * target));
      if (progress < 1) rafRef.current = requestAnimationFrame(tick);
    }
    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [target, duration]);
  return value;
}

/* ------------------------------------------------------------------ */
/*  StatCard                                                           */
/* ------------------------------------------------------------------ */
function StatCard({
  label,
  value,
  color,
  icon: Icon,
}: {
  label: string;
  value: number;
  color: string;
  icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
}) {
  const animated = useCountUp(value);
  return (
    <div className="group relative overflow-hidden rounded-2xl border border-slate-100 bg-white p-6 transition-all duration-300 hover:shadow-lg hover:shadow-slate-200/50 hover:-translate-y-0.5">
      <div className="flex items-center justify-between mb-4">
        <div
          className="flex h-9 w-9 items-center justify-center rounded-xl"
          style={{
            backgroundColor: `color-mix(in srgb, ${color} 10%, transparent)`,
          }}
        >
          <Icon className="h-[18px] w-[18px]" style={{ color }} />
        </div>
      </div>
      <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
        {label}
      </p>
      <p className="mt-1.5 text-3xl font-bold text-slate-900 tracking-tight">
        {animated}
      </p>
      <div
        className="absolute bottom-0 left-0 right-0 h-[2px] opacity-0 group-hover:opacity-100 transition-opacity duration-300"
        style={{
          background: `linear-gradient(90deg, ${color}, transparent)`,
        }}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Progress Tracker (horizontal steps)                                */
/* ------------------------------------------------------------------ */
type StepStatus = "completed" | "active" | "pending";

interface ProgressStep {
  label: string;
  status: StepStatus;
  href: string;
  icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
}

function ProgressTracker({ steps }: { steps: ProgressStep[] }) {
  return (
    <div className="rounded-2xl border border-slate-100 bg-white p-6 lg:p-8">
      <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400 mb-6">
        Ihr Fortschritt
      </p>
      <div className="flex items-center justify-between relative">
        {/* Connecting line */}
        <div className="absolute top-5 left-[40px] right-[40px] h-[2px] bg-slate-100" />
        <div
          className="absolute top-5 left-[40px] h-[2px] transition-all duration-500"
          style={{
            width: (() => {
              const lastCompleted = steps.reduce(
                (acc, s, i) => (s.status === "completed" || s.status === "active" ? i : acc),
                0
              );
              const pct = steps.length > 1 ? (lastCompleted / (steps.length - 1)) * 100 : 0;
              return `calc(${pct}% - ${pct > 0 ? 0 : 0}px)`;
            })(),
            backgroundColor: "var(--portal-primary)",
          }}
        />

        {steps.map((step) => {
          const Icon = step.icon;
          const isCompleted = step.status === "completed";
          const isActive = step.status === "active";
          return (
            <Link
              key={step.label}
              href={step.href}
              className="relative flex flex-col items-center gap-2 z-10 group"
            >
              <div
                className="flex h-10 w-10 items-center justify-center rounded-full border-2 transition-all duration-300 group-hover:scale-110"
                style={{
                  borderColor: isCompleted || isActive
                    ? "var(--portal-primary)"
                    : "#e2e8f0",
                  backgroundColor: isCompleted
                    ? "var(--portal-primary)"
                    : isActive
                      ? "color-mix(in srgb, var(--portal-primary) 10%, white)"
                      : "white",
                }}
              >
                {isCompleted ? (
                  <CheckCircle2 className="h-5 w-5 text-white" />
                ) : (
                  <Icon
                    className="h-4 w-4"
                    style={{
                      color: isActive ? "var(--portal-primary)" : "#94a3b8",
                    }}
                  />
                )}
              </div>
              <span
                className="text-xs font-medium transition-colors"
                style={{
                  color: isCompleted || isActive
                    ? "var(--portal-primary)"
                    : "#94a3b8",
                }}
              >
                {step.label}
              </span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Status Strip                                                       */
/* ------------------------------------------------------------------ */
interface StatusMessage {
  text: string;
  icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
  color: string;
  href?: string;
}

function StatusStrip({ messages }: { messages: StatusMessage[] }) {
  if (messages.length === 0) return null;
  return (
    <div className="space-y-2">
      {messages.map((msg, i) => {
        const Icon = msg.icon;
        const content = (
          <div
            className="flex items-center gap-3 rounded-xl border px-4 py-3 transition-all duration-200 hover:shadow-sm"
            style={{
              borderColor: `color-mix(in srgb, ${msg.color} 20%, transparent)`,
              backgroundColor: `color-mix(in srgb, ${msg.color} 4%, white)`,
            }}
          >
            <div
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
              style={{
                backgroundColor: `color-mix(in srgb, ${msg.color} 12%, transparent)`,
              }}
            >
              <Icon className="h-4 w-4" style={{ color: msg.color }} />
            </div>
            <span className="text-sm font-medium text-slate-700 flex-1">
              {msg.text}
            </span>
            {msg.href && (
              <ChevronRight
                className="h-4 w-4 shrink-0"
                style={{ color: msg.color }}
              />
            )}
          </div>
        );
        return msg.href ? (
          <Link key={i} href={msg.href}>
            {content}
          </Link>
        ) : (
          <div key={i}>{content}</div>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Activity Item                                                      */
/* ------------------------------------------------------------------ */
function ActivityItem({
  text,
  date,
  icon: Icon,
  color,
}: {
  text: string;
  date: string;
  icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
  color: string;
}) {
  return (
    <div className="flex items-center gap-3 py-3">
      <div
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
        style={{
          backgroundColor: `color-mix(in srgb, ${color} 10%, transparent)`,
        }}
      >
        <Icon className="h-4 w-4" style={{ color }} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm text-slate-700 truncate">{text}</p>
      </div>
      <span className="text-xs text-slate-400 shrink-0">{date}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Main Page                                                          */
/* ------------------------------------------------------------------ */
export default function PortalOverviewPage() {
  const { client, branding, loading, basePath } = usePortal();

  // ---- Loading / Error states ----
  if (loading) {
    return (
      <div className="flex items-center justify-center py-32">
        <div className="flex flex-col items-center gap-3">
          <Loader2
            className="h-8 w-8 animate-spin"
            style={{ color: "var(--portal-primary)" }}
          />
          <p className="text-sm text-slate-400">Laden...</p>
        </div>
      </div>
    );
  }

  if (!client) {
    return (
      <div className="py-20 text-center text-slate-500">
        Daten konnten nicht geladen werden.
      </div>
    );
  }

  // basePath comes from PortalProvider context

  // ---- Computed data ----
  const allCreatives = (
    client.creativeBatches as Array<{
      creatives: Array<{ status: string; approvalStatus?: string }>;
      createdAt?: string;
      updatedAt?: string;
    }>
  ).flatMap((b) => b.creatives || []);

  const totalCreatives = allCreatives.length;
  const approvedCreatives = allCreatives.filter(
    (c) => c.approvalStatus === "approved" || c.status === "APPROVED"
  ).length;
  const pendingCreatives = allCreatives.filter(
    (c) => c.approvalStatus === "pending_client" || c.status === "GENERATED"
  ).length;
  const totalStrategies = client.strategies.length;

  const performances = client.adPerformances as Array<{
    impressions: number;
    clicks: number;
    spend: number;
  }>;
  const totalImpressions = performances.reduce(
    (sum, p) => sum + (p.impressions || 0),
    0
  );
  const totalClicks = performances.reduce(
    (sum, p) => sum + (p.clicks || 0),
    0
  );
  const totalSpend = performances.reduce(
    (sum, p) => sum + (p.spend || 0),
    0
  );
  const avgCtr =
    totalImpressions > 0
      ? ((totalClicks / totalImpressions) * 100).toFixed(2)
      : "0.00";

  const hasStyleguide = !!client.styleguide;
  const hasStrategies = totalStrategies > 0;
  const hasCreatives = totalCreatives > 0;
  const hasCampaigns = client.campaigns.length > 0;

  // Campaign deployment status
  const campaignsTyped = client.campaigns as Array<{
    status: string;
    name?: string;
    createdAt?: string;
  }>;
  const deployedCampaigns = campaignsTyped.filter((c) => c.status === "DEPLOYED");
  const activeCampaigns = campaignsTyped.filter((c) => c.status === "PUBLISHED");

  // ---- Status Strip messages ----
  const statusMessages: StatusMessage[] = [];

  if (pendingCreatives > 0) {
    statusMessages.push({
      text: `${pendingCreatives} Creative${pendingCreatives > 1 ? "s" : ""} warten auf Ihre Freigabe`,
      icon: AlertCircle,
      color: "#F59E0B",
      href: `${basePath}/creatives`,
    });
  }

  if (client.workflowStatus === "ANALYZING") {
    statusMessages.push({
      text: "Ihre Markenanalyse wird erstellt...",
      icon: Loader2,
      color: "var(--portal-primary)",
    });
  }

  if (deployedCampaigns.length > 0) {
    statusMessages.push({
      text: `${deployedCampaigns.length} Kampagne${deployedCampaigns.length > 1 ? "n" : ""} vorbereitet — wird in Kürze aktiviert`,
      icon: Rocket,
      color: "#F97316",
    });
  }

  if (activeCampaigns.length > 0 && performances.length > 0) {
    statusMessages.push({
      text: `${activeCampaigns.length} Kampagne${activeCampaigns.length > 1 ? "n" : ""} live — aktuelle Ergebnisse verfügbar`,
      icon: TrendingUp,
      color: "#10B981",
      href: `${basePath}/auswertung`,
    });
  } else if (activeCampaigns.length > 0) {
    statusMessages.push({
      text: `${activeCampaigns.length} Kampagne${activeCampaigns.length > 1 ? "n" : ""} live auf Meta`,
      icon: Zap,
      color: "#10B981",
    });
  } else if (hasCampaigns && performances.length > 0) {
    statusMessages.push({
      text: "Ihre Kampagnen laufen — aktuelle Ergebnisse verfügbar",
      icon: TrendingUp,
      color: "#10B981",
      href: `${basePath}/auswertung`,
    });
  } else if (hasCampaigns && deployedCampaigns.length === 0) {
    statusMessages.push({
      text: "Ihre Kampagnen sind aktiv",
      icon: Zap,
      color: "var(--portal-primary)",
    });
  }

  if (statusMessages.length === 0) {
    statusMessages.push({
      text: "Alles läuft nach Plan — keine offenen Aufgaben",
      icon: CheckCircle2,
      color: "#10B981",
    });
  }

  // ---- Progress Tracker ----
  const progressSteps: ProgressStep[] = [
    {
      label: "Analyse",
      status: hasStyleguide ? "completed" : client.workflowStatus === "ANALYZING" ? "active" : "pending",
      href: `${basePath}/analyse`,
      icon: Search,
    },
    {
      label: "Strategie",
      status: hasStrategies
        ? "completed"
        : hasStyleguide
          ? "active"
          : "pending",
      href: `${basePath}/strategie`,
      icon: Compass,
    },
    {
      label: "Creatives",
      status: hasCreatives
        ? approvedCreatives > 0
          ? "completed"
          : "active"
        : hasStrategies
          ? "active"
          : "pending",
      href: `${basePath}/creatives`,
      icon: Image,
    },
    {
      label: "Kampagne",
      status: activeCampaigns.length > 0
        ? "completed"
        : deployedCampaigns.length > 0
          ? "active"
          : hasCampaigns
            ? "completed"
            : hasCreatives && approvedCreatives > 0
              ? "active"
              : "pending",
      href: `${basePath}/auswertung`,
      icon: BarChart3,
    },
  ];

  // ---- "Was passiert gerade?" activity feed ----
  const activityItems: {
    text: string;
    date: string;
    icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
    color: string;
    timestamp: number;
  }[] = [];

  // Creative batches
  (
    client.creativeBatches as Array<{
      createdAt?: string;
      updatedAt?: string;
      creatives?: Array<{ status: string }>;
    }>
  ).forEach((batch) => {
    const d = batch.updatedAt || batch.createdAt;
    if (d) {
      activityItems.push({
        text: "Neue Creatives bereitgestellt",
        date: formatRelativeDate(d),
        icon: Image,
        color: "var(--portal-accent)",
        timestamp: new Date(d).getTime(),
      });
    }
  });

  // Strategies
  (
    client.strategies as Array<{
      createdAt?: string;
      updatedAt?: string;
      title?: string;
    }>
  ).forEach((s) => {
    const d = s.updatedAt || s.createdAt;
    if (d) {
      activityItems.push({
        text: s.title ? `Strategie aktualisiert: ${s.title}` : "Strategie aktualisiert",
        date: formatRelativeDate(d),
        icon: Compass,
        color: "var(--portal-primary)",
        timestamp: new Date(d).getTime(),
      });
    }
  });

  // Campaigns
  campaignsTyped.forEach((c) => {
    if (c.createdAt) {
      const isDeployed = c.status === "DEPLOYED";
      const isActive = c.status === "PUBLISHED";
      activityItems.push({
        text: isDeployed
          ? (c.name ? `Kampagne vorbereitet: ${c.name}` : "Kampagne vorbereitet")
          : isActive
            ? (c.name ? `Kampagne live: ${c.name}` : "Kampagne live")
            : (c.name ? `Kampagne gestartet: ${c.name}` : "Kampagne gestartet"),
        date: formatRelativeDate(c.createdAt),
        icon: isDeployed ? Rocket : Zap,
        color: isDeployed ? "#F97316" : "#10B981",
        timestamp: new Date(c.createdAt).getTime(),
      });
    }
  });

  // Styleguide
  if (client.styleguide && (client.styleguide as Record<string, unknown>).updatedAt) {
    const d = (client.styleguide as Record<string, unknown>).updatedAt as string;
    activityItems.push({
      text: "Markenanalyse abgeschlossen",
      date: formatRelativeDate(d),
      icon: Search,
      color: "var(--portal-primary)",
      timestamp: new Date(d).getTime(),
    });
  }

  const recentActivity = activityItems
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, 5);

  // ---- "Ihre nächsten Schritte" ----
  const nextSteps: { text: string; href: string; icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>; color: string }[] = [];

  if (pendingCreatives > 0) {
    nextSteps.push({
      text: "Creatives freigeben",
      href: `${basePath}/creatives`,
      icon: Image,
      color: "#F59E0B",
    });
  }

  if (hasStrategies && !hasCreatives) {
    nextSteps.push({
      text: "Strategie ansehen",
      href: `${basePath}/strategie`,
      icon: Compass,
      color: "var(--portal-primary)",
    });
  }

  if (performances.length > 0) {
    nextSteps.push({
      text: "Performance-Report ansehen",
      href: `${basePath}/auswertung`,
      icon: BarChart3,
      color: "#10B981",
    });
  }

  if (!hasStyleguide) {
    nextSteps.push({
      text: "Analyse-Ergebnis prüfen",
      href: `${basePath}/analyse`,
      icon: Search,
      color: "var(--portal-primary)",
    });
  }

  // ---- Stats ----
  const stats = [
    {
      label: "Creatives",
      value: totalCreatives,
      color: "var(--portal-primary)",
      icon: Image,
    },
    { label: "Freigegeben", value: approvedCreatives, color: "#10B981", icon: TrendingUp },
    { label: "Wartend", value: pendingCreatives, color: "#F59E0B", icon: Sparkles },
    {
      label: "Strategien",
      value: totalStrategies,
      color: "var(--portal-accent)",
      icon: Compass,
    },
  ];

  // ---- Performance stats ----
  const perfStats = [
    {
      label: "Impressionen",
      value: totalImpressions.toLocaleString("de-DE"),
      color: "var(--portal-primary)",
      icon: Eye,
    },
    {
      label: "Klicks",
      value: totalClicks.toLocaleString("de-DE"),
      color: "var(--portal-accent)",
      icon: MousePointerClick,
    },
    { label: "CTR", value: `${avgCtr}%`, color: "#10B981", icon: Percent },
    {
      label: "Ausgaben",
      value: totalSpend.toLocaleString("de-DE", {
        style: "currency",
        currency: "EUR",
      }),
      color: "#F59E0B",
      icon: Wallet,
    },
  ];

  // ---- Quick Actions (expanded) ----
  const quickActions = [
    {
      title: "Analyse",
      description: "Ihre Markenidentität und Styleguide",
      href: `${basePath}/analyse`,
      icon: Search,
      gradient:
        "linear-gradient(135deg, var(--portal-primary), color-mix(in srgb, var(--portal-primary) 70%, var(--portal-accent)))",
    },
    {
      title: "Strategie",
      description: "Social-Media-Strategien und Empfehlungen",
      href: `${basePath}/strategie`,
      icon: Compass,
      gradient:
        "linear-gradient(135deg, var(--portal-secondary), color-mix(in srgb, var(--portal-secondary) 80%, var(--portal-primary)))",
    },
    {
      title: "Creatives",
      description: "Ihre Anzeigen-Vorschläge freigeben",
      href: `${basePath}/creatives`,
      icon: Image,
      gradient:
        "linear-gradient(135deg, var(--portal-accent), color-mix(in srgb, var(--portal-accent) 70%, var(--portal-primary)))",
    },
    {
      title: "Auswertung",
      description: "Performance-Daten Ihrer Kampagnen",
      href: `${basePath}/auswertung`,
      icon: BarChart3,
      gradient:
        "linear-gradient(135deg, #10B981, color-mix(in srgb, #10B981 70%, var(--portal-primary)))",
    },
    {
      title: "Kalender",
      description: "Ihre Content-Planung im Überblick",
      href: `${basePath}/kalender`,
      icon: CalendarDays,
      gradient:
        "linear-gradient(135deg, var(--portal-primary), color-mix(in srgb, var(--portal-primary) 60%, #6366f1))",
    },
  ];

  // ================================================================
  //  RENDER
  // ================================================================
  return (
    <div className="space-y-8">
      {/* ---- Greeting + Status Strip ---- */}
      <div className="space-y-4">
        <div>
          <div className="flex items-center gap-3 mb-1">
            <h1 className="text-2xl lg:text-3xl font-bold text-slate-900 tracking-tight">
              Willkommen, {client.name}
            </h1>
            {branding && (
              <span className="text-sm text-slate-400 hidden sm:inline">
                betreut von {branding.name}
              </span>
            )}
          </div>
          <p className="text-sm text-slate-500">
            Hier sehen Sie den aktuellen Stand Ihres Projekts auf einen Blick.
          </p>
        </div>

        <StatusStrip messages={statusMessages} />
      </div>

      {/* ---- Progress Tracker ---- */}
      <ProgressTracker steps={progressSteps} />

      {/* ---- Stats Grid ---- */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {stats.map((stat) => (
          <StatCard
            key={stat.label}
            label={stat.label}
            value={stat.value}
            color={stat.color}
            icon={stat.icon}
          />
        ))}
      </div>

      {/* ---- Two-column: Activity + Next Steps ---- */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Was passiert gerade? */}
        {recentActivity.length > 0 && (
          <div className="rounded-2xl border border-slate-100 bg-white p-6">
            <div className="flex items-center gap-2 mb-4">
              <Activity
                className="h-4 w-4"
                style={{ color: "var(--portal-primary)" }}
              />
              <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
                Was passiert gerade?
              </p>
            </div>
            <div className="divide-y divide-slate-50">
              {recentActivity.map((item, i) => (
                <ActivityItem
                  key={i}
                  text={item.text}
                  date={item.date}
                  icon={item.icon}
                  color={item.color}
                />
              ))}
            </div>
          </div>
        )}

        {/* Ihre nächsten Schritte */}
        {nextSteps.length > 0 && (
          <div className="rounded-2xl border border-slate-100 bg-white p-6">
            <div className="flex items-center gap-2 mb-4">
              <Zap
                className="h-4 w-4"
                style={{ color: "var(--portal-accent)" }}
              />
              <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
                Ihre nächsten Schritte
              </p>
            </div>
            <div className="space-y-2">
              {nextSteps.map((step, i) => {
                const Icon = step.icon;
                return (
                  <Link
                    key={i}
                    href={step.href}
                    className="group flex items-center gap-3 rounded-xl border border-slate-100 px-4 py-3 transition-all duration-200 hover:bg-slate-50/80 hover:shadow-sm"
                  >
                    <div
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                      style={{
                        backgroundColor: `color-mix(in srgb, ${step.color} 10%, transparent)`,
                      }}
                    >
                      <Icon
                        className="h-4 w-4"
                        style={{ color: step.color }}
                      />
                    </div>
                    <span className="text-sm font-medium text-slate-700 flex-1">
                      {step.text}
                    </span>
                    <ArrowRight
                      className="h-4 w-4 text-slate-300 transition-all group-hover:translate-x-0.5 group-hover:text-slate-500"
                    />
                  </Link>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* ---- Performance Overview (compact) ---- */}
      {performances.length > 0 && (
        <div className="rounded-2xl border border-slate-100 bg-white p-6">
          <div className="flex items-center justify-between mb-6">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
                Performance
              </p>
              <p className="mt-1 text-sm text-slate-500">
                Gesamtübersicht Ihrer Kampagnen
              </p>
            </div>
            <Link
              href={`${basePath}/auswertung`}
              className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-all hover:bg-slate-50"
              style={{ color: "var(--portal-primary)" }}
            >
              Details
              <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {perfStats.map((stat) => {
              const Icon = stat.icon;
              return (
                <div key={stat.label} className="flex items-start gap-3">
                  <div
                    className="flex h-9 w-9 items-center justify-center rounded-xl shrink-0"
                    style={{
                      backgroundColor: `color-mix(in srgb, ${stat.color} 10%, transparent)`,
                    }}
                  >
                    <Icon
                      className="h-[16px] w-[16px]"
                      style={{ color: stat.color }}
                    />
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
                      {stat.label}
                    </p>
                    <p className="mt-0.5 text-lg font-bold text-slate-900 tracking-tight">
                      {stat.value}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ---- Quick Actions (5 items) ---- */}
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400 mb-4">
          Schnellzugriff
        </p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {quickActions.map((action) => {
            const Icon = action.icon;
            return (
              <Link
                key={action.title}
                href={action.href}
                className="group relative overflow-hidden rounded-2xl p-5 transition-all duration-300 hover:shadow-lg hover:-translate-y-0.5"
                style={{ background: action.gradient }}
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/15 backdrop-blur-sm mb-3">
                  <Icon className="h-[16px] w-[16px] text-white" />
                </div>
                <h3 className="text-sm font-semibold text-white">
                  {action.title}
                </h3>
                <p className="mt-0.5 text-[11px] text-white/60 line-clamp-1">
                  {action.description}
                </p>
                <ArrowRight className="absolute bottom-4 right-4 h-3.5 w-3.5 text-white/25 transition-all group-hover:translate-x-0.5 group-hover:text-white/50" />
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */
function formatRelativeDate(dateStr: string): string {
  try {
    const date = new Date(dateStr);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 1) return "Gerade eben";
    if (diffMins < 60) return `vor ${diffMins} Min.`;
    if (diffHours < 24) return `vor ${diffHours} Std.`;
    if (diffDays < 7) return `vor ${diffDays} Tag${diffDays > 1 ? "en" : ""}`;
    return date.toLocaleDateString("de-DE", {
      day: "numeric",
      month: "short",
    });
  } catch {
    return "";
  }
}
