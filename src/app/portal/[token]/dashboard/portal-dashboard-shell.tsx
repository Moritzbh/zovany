"use client";

import { PortalProvider } from "@/components/portal/portal-provider";
import { PortalSidebar } from "@/components/portal/portal-sidebar";
import { PortalHeader } from "@/components/portal/portal-header";
import { PortalAnimatedBg } from "@/components/portal/portal-animated-bg";
import { PortalBgProvider, usePortalBg } from "@/components/portal/portal-bg-context";
import type { ReactNode } from "react";

function ShellInner({ children }: { children: ReactNode }) {
  const { colors } = usePortalBg();

  return (
    <div className="flex h-screen">
      <PortalSidebar />

      <div className="relative flex flex-1 flex-col overflow-hidden">
        {/* Background: solid base */}
        <div className="absolute inset-0 z-0 bg-slate-50" />

        {/* Animated orbs on top of base */}
        <div className="absolute inset-0 z-[1] overflow-hidden pointer-events-none">
          <PortalAnimatedBg colors={colors} />
        </div>

        {/* Header */}
        <header className="relative z-[2]">
          <PortalHeader />
        </header>

        {/* Content */}
        <main className="relative z-[2] flex-1 overflow-y-auto">
          <div className="mx-auto max-w-6xl px-6 py-8 lg:px-10">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}

export function PortalDashboardShell({
  children,
  token,
  isSubdomain = false,
}: {
  children: ReactNode;
  token: string;
  isSubdomain?: boolean;
}) {
  return (
    <PortalProvider token={token} isSubdomain={isSubdomain}>
      <PortalBgProvider>
        <ShellInner>{children}</ShellInner>
      </PortalBgProvider>
    </PortalProvider>
  );
}
