"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import {
  LayoutDashboard,
  Building2,
  Users,
  Activity,
  Wallet,
  CreditCard,
  Bell,
  FileText,
  Radar,
  Shield,
  Contact,
  ListFilter,
  Mail,
  FormInput,
  MessageSquare,
  MessageSquarePlus,
  Trophy,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

interface NavItem {
  name: string;
  href: string;
  icon: LucideIcon;
}

interface NavSection {
  label: string;
  items: NavItem[];
}

const sections: NavSection[] = [
  {
    label: "Platform",
    items: [
      { name: "Overview", href: "/admin", icon: LayoutDashboard },
      { name: "Track Record", href: "/admin/track-record", icon: Trophy },
    ],
  },
  {
    label: "Manage",
    items: [
      { name: "Agencies", href: "/admin/agencies", icon: Building2 },
      { name: "Clients", href: "/admin/clients", icon: Users },
    ],
  },
  {
    label: "Finance",
    items: [
      { name: "Usage", href: "/admin/usage", icon: Activity },
      { name: "Credits", href: "/admin/credits", icon: Wallet },
      { name: "Billing", href: "/admin/billing", icon: CreditCard },
    ],
  },
  {
    label: "Support",
    items: [
      { name: "Tickets", href: "/admin/support", icon: MessageSquare },
      { name: "Feedback", href: "/admin/feedback", icon: MessageSquarePlus },
    ],
  },
  {
    label: "System",
    items: [
      { name: "DSGVO-Anfragen", href: "/admin/gdpr-requests", icon: Shield },
      { name: "Alerts", href: "/admin/alerts", icon: Bell },
      { name: "Logs", href: "/admin/logs", icon: FileText },
      { name: "Meta API", href: "/admin/meta-api", icon: Radar },
    ],
  },
  {
    label: "Marketing",
    items: [
      { name: "Contacts", href: "/admin/audience/contacts", icon: Contact },
      { name: "Lists", href: "/admin/audience/lists", icon: ListFilter },
      { name: "Campaigns", href: "/admin/audience/campaigns", icon: Mail },
      { name: "Forms", href: "/admin/audience/forms", icon: FormInput },
    ],
  },
];

export function AdminSidebar() {
  const pathname = usePathname();

  function isActive(href: string) {
    if (href === "/admin") {
      return pathname === "/admin";
    }
    return pathname === href || pathname.startsWith(href + "/");
  }

  return (
    <aside className="flex h-screen w-[260px] flex-col bg-[#0F172A] border-r border-white/[0.04]">
      {/* Logo + Admin badge */}
      <div className="flex h-16 items-center justify-between px-5">
        <Link href="/admin" className="flex items-center gap-2.5">
          <Image
            src="/logo.png"
            alt="Zovany"
            width={120}
            height={32}
            className="h-8 w-auto"
          />
        </Link>
        <span className="rounded-md bg-indigo-500/20 px-2 py-0.5 text-[10px] font-semibold text-indigo-400">
          Admin
        </span>
      </div>

      {/* Divider */}
      <div className="mx-4 h-px bg-white/[0.06]" />

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 pt-4 pb-4">
        {sections.map((section) => (
          <div key={section.label} className="mb-5">
            <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.15em] text-slate-500">
              {section.label}
            </p>
            <div className="space-y-0.5">
              {section.items.map((item) => {
                const active = isActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={cn(
                      "group relative flex items-center gap-3 rounded-lg px-3 py-2 text-[13px] font-medium transition-all duration-200",
                      active
                        ? "bg-white/[0.08] text-indigo-400"
                        : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-200"
                    )}
                  >
                    {/* Active indicator bar */}
                    {active && (
                      <div className="absolute left-0 top-1/2 -translate-y-1/2 h-5 w-[3px] rounded-r-full bg-indigo-400" />
                    )}
                    <item.icon
                      className={cn(
                        "h-[18px] w-[18px] transition-colors duration-200",
                        active
                          ? "text-indigo-400"
                          : "text-slate-500 group-hover:text-slate-400"
                      )}
                    />
                    {item.name}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Bottom branding */}
      <div className="px-3 pb-4">
        <div className="rounded-xl border border-white/[0.06] bg-white/[0.03] px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="relative h-2 w-2">
              <div className="absolute inset-0 rounded-full bg-emerald-400" />
              <div className="absolute inset-0 rounded-full bg-emerald-400 animate-ping opacity-30" />
            </div>
            <p className="text-[12px] font-semibold text-slate-200">
              Zovany Admin
            </p>
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
            Platform Management
          </p>
        </div>
      </div>
    </aside>
  );
}
