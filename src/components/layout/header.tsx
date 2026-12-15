"use client";

import { useSession, signOut } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import {
  Menu,
  UserCog,
  CreditCard,
  BarChart3,
  Gem,
  LogOut,
} from "lucide-react";
import { WorkflowHelp } from "@/components/layout/workflow-help";
import { NotificationBell } from "@/components/layout/notification-bell";
import { FeedbackButton } from "@/components/feedback/feedback-widget";
import { HelpMenu } from "@/components/onboarding/help-menu";
import { BrandSwitcher } from "@/components/layout/brand-switcher";
import { cn } from "@/lib/utils";
import { useMobileNav } from "@/components/layout/mobile-nav";
import { ThemeWahl } from "@/components/flaeche/theme-wahl";

interface SubscriptionInfo {
  plan: string;
  planName: string;
  balanceCents: number;
  monthlyCredits: number;
}


export { onBrandChange as onClientChange } from "@/components/layout/brand-provider";

export function Header() {
  const { data: session } = useSession();
  const router = useRouter();
  const { offen: navOffen, oeffnen: navOeffnen, knopfRef } = useMobileNav();
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [sub, setSub] = useState<SubscriptionInfo | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const userName = session?.user?.name || "";
  const userEmail = session?.user?.email || "";

  const initials = userName
    ? userName
        .split(" ")
        .map((n) => n[0])
        .join("")
        .toUpperCase()
    : "U";

  // Fetch subscription/credit data
  useEffect(() => {
    fetch("/api/stripe/status")
      .then((res) => res.json())
      .then((data) => {
        if (!data.error) {
          setSub({
            plan: data.plan,
            planName: data.planName,
            balanceCents: data.balanceCents,
            monthlyCredits: data.monthlyCredits,
          });
        }
      })
      .catch(() => {});
  }, []);

  // Close dropdowns on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setDropdownOpen(false);
    }
    if (dropdownOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      document.addEventListener("keydown", handleEscape);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [dropdownOpen]);

  // Credit percentage for ring
  const creditPercent =
    sub && sub.monthlyCredits > 0
      ? Math.min(1, Math.max(0, sub.balanceCents / sub.monthlyCredits))
      : 0;

  const ringColorClass =
    creditPercent > 0.5
      ? "text-emerald-500"
      : creditPercent > 0.2
        ? "text-orange-500"
        : "text-red-500";

  // Format balance as credits (raw cents = credits)
  const balanceCredits =
    sub ? sub.balanceCents.toLocaleString("de-DE") : "0";

  const planBadgeColor: Record<string, string> = {
    FREE: "bg-slate-100 text-slate-600",
    STARTER: "bg-indigo-50 text-indigo-600",
    GROWTH: "bg-violet-50 text-violet-600",
    PROFESSIONAL: "bg-amber-50 text-amber-600",
    AGENCY: "bg-slate-100 text-slate-700",
  };

  const circumference = 2 * Math.PI * 19; // ~119.38
  const strokeDasharray = `${creditPercent * circumference} ${circumference}`;

  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 sm:px-8">
      <div className="flex min-w-0 items-center gap-1.5">
        {/* Unter lg: Menü-Knopf öffnet die Sidebar als Schublade */}
        <button
          ref={knopfRef}
          onClick={navOeffnen}
          aria-label="Navigation öffnen"
          aria-expanded={navOffen}
          aria-controls="mobile-navigation"
          className="-ml-1.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 lg:hidden"
        >
          <Menu className="h-5 w-5" />
        </button>
        {/* Aktive Brand, gilt für die ganze App */}
        <BrandSwitcher />
      </div>

      {/* Right side */}
      <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
        <div className="hidden md:block">
          <WorkflowHelp />
        </div>

        {/* Tour & Help center */}
        <div className="hidden sm:block">
          <HelpMenu />
        </div>

        {/* Feedback */}
        <div data-tour="header-feedback" className="hidden sm:block">
          <FeedbackButton />
        </div>

        {/* Hell, Dunkel oder wie das System; am Handy im Konto-Menü, damit Brand und Glocke Platz behalten */}
        <div className="hidden sm:block">
          <ThemeWahl />
        </div>

        {/* Notifications bell */}
        <NotificationBell />

        <div className="hidden h-5 w-px bg-slate-200 sm:block" />

        {/* Profile with credits ring */}
        <div className="relative" ref={dropdownRef}>
          <button
            onClick={() => setDropdownOpen(!dropdownOpen)}
            aria-haspopup="menu"
            aria-expanded={dropdownOpen}
            aria-label="Konto-Menü"
            className="flex items-center gap-2.5 rounded-xl p-1 transition-all duration-200 hover:bg-slate-50 outline-none focus-visible:ring-2 focus-visible:ring-orange-400 lg:pr-3"
          >
            {/* Credits ring around avatar */}
            <div className="relative">
              <svg className="w-11 h-11 -rotate-90" viewBox="0 0 44 44">
                <circle
                  cx="22"
                  cy="22"
                  r="19"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  className="text-slate-200"
                />
                <circle
                  cx="22"
                  cy="22"
                  r="19"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  className={cn(ringColorClass, "transition-colors duration-500")}
                  strokeDasharray={strokeDasharray}
                  strokeLinecap="round"
                />
              </svg>
              {/* Avatar in center */}
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-800 text-[11px] font-semibold tracking-wide text-white">
                  {mounted ? initials : ""}
                </div>
              </div>
            </div>

            <span className="hidden max-w-[160px] truncate text-[13px] font-medium text-slate-700 lg:block">
              {mounted ? (userName || userEmail) : ""}
            </span>
          </button>

          {/* Dropdown menu */}
          {dropdownOpen && (
            <div
              className={cn(
                "absolute right-0 top-full z-50 mt-2 w-64 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl",
                "animate-in fade-in slide-in-from-top-2 duration-200"
              )}
            >
              {/* User info header */}
              <div className="px-3 py-2.5 mb-1">
                <p className="text-[13px] font-semibold text-slate-900 truncate">
                  {userName || "Benutzer"}
                </p>
                <p className="text-[11px] text-slate-500 truncate mt-0.5">
                  {userEmail}
                </p>
                <div className="flex items-center gap-2 mt-2">
                  {sub && (
                    <span
                      className={cn(
                        "text-[10px] font-semibold rounded-full px-2 py-0.5",
                        planBadgeColor[sub.plan] || planBadgeColor.FREE
                      )}
                    >
                      {sub.planName}
                    </span>
                  )}
                  {sub && (
                    <span className="text-[11px] text-slate-500 font-medium">
                      {balanceCredits} Credits
                    </span>
                  )}
                </div>
                {/* Credits progress bar */}
                {sub && (
                  <div className="mt-2.5">
                    <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={cn(
                          "h-full rounded-full transition-all duration-700",
                          creditPercent > 0.5
                            ? "bg-emerald-500"
                            : creditPercent > 0.2
                              ? "bg-orange-500"
                              : "bg-red-500"
                        )}
                        style={{ width: `${Math.max(2, creditPercent * 100)}%` }}
                      />
                    </div>
                    <p className="text-[10px] text-slate-400 mt-1">
                      {Math.round(creditPercent * 100)}% Credits verfügbar
                    </p>
                  </div>
                )}
              </div>

              {/* Darstellung: am Handy hier statt oben im Kopf */}
              <div className="flex items-center justify-between gap-3 px-3 pb-2.5 sm:hidden">
                <span className="text-[12px] text-slate-500">Darstellung</span>
                <ThemeWahl />
              </div>

              <div className="mx-2 h-px bg-slate-100" />

              {/* Menu items */}
              <div className="py-1">
                <DropdownItem
                  icon={UserCog}
                  label="Konto"
                  onClick={() => {
                    setDropdownOpen(false);
                    router.push("/settings");
                  }}
                />
                <DropdownItem
                  icon={CreditCard}
                  label="Zahlungen"
                  onClick={() => {
                    setDropdownOpen(false);
                    router.push("/settings#billing");
                  }}
                />
                <DropdownItem
                  icon={BarChart3}
                  label="KI-Kosten"
                  onClick={() => {
                    setDropdownOpen(false);
                    router.push("/usage");
                  }}
                />
                <DropdownItem
                  icon={Gem}
                  label="Abo & Preise"
                  onClick={() => {
                    setDropdownOpen(false);
                    router.push("/pricing");
                  }}
                />
              </div>

              <div className="mx-2 h-px bg-slate-100" />

              {/* Sign out */}
              <div className="py-1">
                <button
                  onClick={() => {
                    setDropdownOpen(false);
                    signOut({ callbackUrl: "/login" });
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] text-red-600 cursor-pointer transition-colors hover:bg-red-50"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Abmelden
                </button>
              </div>

              <div className="mx-2 h-px bg-slate-100" />

              {/* Rechtliches */}
              <div className="flex flex-wrap gap-x-3 gap-y-1 px-3 py-2 text-[11px] text-slate-400">
                {[
                  ["Impressum", "/impressum"],
                  ["Datenschutz", "/datenschutz"],
                  ["AGB", "/agb"],
                  ["Widerruf", "/widerruf"],
                ].map(([label, href]) => (
                  <Link key={href} href={href} onClick={() => setDropdownOpen(false)} className="hover:text-slate-700">
                    {label}
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

// Reusable dropdown item
function DropdownItem({
  icon: Icon,
  label,
  onClick,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] text-slate-700 cursor-pointer transition-colors hover:bg-slate-50"
    >
      <Icon className="h-3.5 w-3.5 text-slate-500" />
      {label}
    </button>
  );
}
