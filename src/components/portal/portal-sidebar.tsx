"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { usePortal } from "./portal-provider";
import {
  Menu,
  X,
  LayoutDashboard,
  Search,
  Compass,
  Image,
  BarChart3,
  CalendarDays,
  CalendarCheck,
  Wallet,
} from "lucide-react";
import { useState, useMemo } from "react";

type NavStatus = "completed" | "active" | "pending" | "none";

export function PortalSidebar() {
  const pathname = usePathname();
  const { branding, logos, client, basePath } = usePortal();
  const [mobileOpen, setMobileOpen] = useState(false);

  // Compute section statuses from client data
  const sectionStatuses = useMemo<Record<string, NavStatus>>(() => {
    if (!client) {
      return {
        overview: "none",
        analyse: "none",
        strategie: "none",
        creatives: "none",
        auswertung: "none",
        tagesreport: "none",
      profitabilitaet: "none",
        kalender: "none",
      };
    }

    const hasStyleguide = !!client.styleguide;
    const hasStrategies = client.strategies.length > 0;

    const allCreatives = (
      client.creativeBatches as Array<{
        creatives: Array<{ status: string; approvalStatus?: string }>;
      }>
    ).flatMap((b) => b.creatives || []);
    const totalCreatives = allCreatives.length;
    const pendingCreatives = allCreatives.filter(
      (c) => c.approvalStatus === "pending_client" || c.status === "GENERATED"
    ).length;
    const approvedCreatives = allCreatives.filter(
      (c) => c.approvalStatus === "approved" || c.status === "APPROVED"
    ).length;

    const hasCampaigns = client.campaigns.length > 0;
    const hasPerformance = (client.adPerformances || []).length > 0;

    return {
      overview: "none",
      analyse: hasStyleguide
        ? "completed"
        : client.workflowStatus === "ANALYZING"
          ? "active"
          : "pending",
      strategie: hasStrategies ? "completed" : hasStyleguide ? "active" : "pending",
      creatives: pendingCreatives > 0
        ? "active"
        : totalCreatives > 0 && approvedCreatives === totalCreatives
          ? "completed"
          : totalCreatives > 0
            ? "active"
            : "pending",
      auswertung: hasPerformance ? "completed" : hasCampaigns ? "active" : "pending",
      tagesreport: "none",
      profitabilitaet: "none",
      kalender: "none",
    };
  }, [client]);

  // Whether creatives section has pending approvals (show orange badge)
  const creativesPendingCount = useMemo(() => {
    if (!client) return 0;
    return (
      client.creativeBatches as Array<{
        creatives: Array<{ status: string; approvalStatus?: string }>;
      }>
    )
      .flatMap((b) => b.creatives || [])
      .filter(
        (c) => c.approvalStatus === "pending_client" || c.status === "GENERATED"
      ).length;
  }, [client]);

  const navigation = [
    { name: "Übersicht", href: basePath, icon: LayoutDashboard, statusKey: "overview" },
    { name: "Analyse", href: `${basePath}/analyse`, icon: Search, statusKey: "analyse" },
    { name: "Strategie", href: `${basePath}/strategie`, icon: Compass, statusKey: "strategie" },
    { name: "Creatives", href: `${basePath}/creatives`, icon: Image, statusKey: "creatives" },
    { name: "Auswertung", href: `${basePath}/auswertung`, icon: BarChart3, statusKey: "auswertung" },
    { name: "Tagesreport", href: `${basePath}/tagesreport`, icon: CalendarCheck, statusKey: "tagesreport" },
    { name: "Profitabilität", href: `${basePath}/profitabilitaet`, icon: Wallet, statusKey: "profitabilitaet" },
    { name: "Kalender", href: `${basePath}/kalender`, icon: CalendarDays, statusKey: "kalender" },
  ];

  const sidebarContent = (
    <>
      {/* Agency logo — prominent, centered, with breathing room */}
      <div className="flex flex-col items-center justify-center px-6 pt-10 pb-8">
        {logos.dark ? (
          <img
            src={logos.dark.src}
            alt={branding?.name || ""}
            className={`h-16 w-auto max-w-[200px] object-contain${logos.dark.needsInvert ? " brightness-0 invert" : ""}`}
          />
        ) : (
          <span className="text-xl font-semibold tracking-tight text-white">
            {branding?.name || "Portal"}
          </span>
        )}
      </div>

      {/* Divider */}
      <div className="mx-8 h-px bg-white/[0.08]" />

      {/* Navigation */}
      <nav className="flex-1 space-y-1 px-4 pt-8">
        {navigation.map((item) => {
          const isActive =
            pathname === item.href ||
            (item.href !== basePath && pathname.startsWith(item.href));
          const Icon = item.icon;
          const status = sectionStatuses[item.statusKey];
          const hasPendingBadge =
            item.statusKey === "creatives" && creativesPendingCount > 0;

          // Dot color: green = completed, orange = active/pending-action, gray = pending, none = hidden
          const dotColor =
            status === "completed"
              ? "#10B981"
              : status === "active"
                ? "#F59E0B"
                : status === "pending"
                  ? "#94a3b8"
                  : null;

          return (
            <Link
              key={item.name}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={cn(
                "group relative flex items-center gap-3 rounded-xl px-4 py-2.5 text-[13px] font-medium tracking-wide transition-all duration-200",
                isActive
                  ? "text-white"
                  : "text-white/50 hover:text-white/80 hover:bg-white/[0.06]"
              )}
              style={
                isActive
                  ? {
                      backgroundColor: `var(--portal-primary)`,
                      boxShadow: `0 2px 12px color-mix(in srgb, var(--portal-primary) 35%, transparent)`,
                    }
                  : undefined
              }
            >
              {/* Left bar indicator for active state */}
              {isActive && (
                <div
                  className="absolute -left-4 top-1/2 -translate-y-1/2 h-5 w-[3px] rounded-r-full"
                  style={{ backgroundColor: "var(--portal-accent)" }}
                />
              )}

              <Icon
                className={cn(
                  "h-[18px] w-[18px] flex-shrink-0 transition-colors",
                  isActive
                    ? "text-white"
                    : "text-white/40 group-hover:text-white/70"
                )}
              />

              <span className="flex-1">{item.name}</span>

              {/* Status indicator dot / pending count badge */}
              {hasPendingBadge ? (
                <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-amber-500 px-1.5 text-[10px] font-bold text-white">
                  {creativesPendingCount}
                </span>
              ) : dotColor ? (
                <span
                  className="h-2 w-2 rounded-full shrink-0"
                  style={{ backgroundColor: dotColor }}
                />
              ) : null}
            </Link>
          );
        })}
      </nav>

      {/* Bottom branding — agency logo + label */}
      <div className="px-5 pb-6">
        <div className="flex flex-col items-center gap-2 rounded-xl border border-white/[0.06] bg-white/[0.03] px-4 py-4">
          {logos.dark ? (
            <img
              src={logos.dark.src}
              alt={branding?.name || ""}
              className={`h-6 w-auto max-w-[120px] object-contain opacity-50${logos.dark.needsInvert ? " brightness-0 invert" : ""}`}
            />
          ) : (
            <span className="text-[11px] font-medium text-white/50">
              {branding?.name || "Agentur"}
            </span>
          )}
          <p className="text-[10px] font-medium tracking-widest uppercase text-white/25">
            Ihr Partner
          </p>
        </div>
      </div>
    </>
  );

  return (
    <>
      {/* Mobile hamburger */}
      <button
        onClick={() => setMobileOpen(true)}
        className="fixed top-4 left-4 z-50 rounded-xl p-2.5 shadow-lg lg:hidden"
        style={{
          background: `var(--portal-secondary)`,
          color: "white",
        }}
      >
        <Menu className="h-5 w-5" />
      </button>

      {/* Mobile overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Mobile sidebar */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-[260px] flex-col transition-transform duration-300 ease-out lg:hidden",
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        )}
        style={{
          background: `linear-gradient(180deg, var(--portal-secondary) 0%, color-mix(in srgb, var(--portal-secondary) 90%, black) 100%)`,
        }}
      >
        <button
          onClick={() => setMobileOpen(false)}
          className="absolute top-5 right-4 rounded-lg p-1.5 text-white/40 hover:text-white hover:bg-white/10 transition-colors"
        >
          <X className="h-5 w-5" />
        </button>
        {sidebarContent}
      </aside>

      {/* Desktop sidebar */}
      <aside
        className="hidden lg:flex h-screen w-[260px] flex-col flex-shrink-0"
        style={{
          background: `linear-gradient(180deg, var(--portal-secondary) 0%, color-mix(in srgb, var(--portal-secondary) 92%, black) 100%)`,
        }}
      >
        {sidebarContent}
      </aside>
    </>
  );
}
