"use client";

import { useRouter } from "next/navigation";
import { usePortal } from "./portal-provider";
import { Button } from "@/components/ui/button";

export function PortalHeader() {
  const router = useRouter();
  const { branding, logos, client, token, isSubdomain } = usePortal();

  const handleLogout = async () => {
    await fetch("/api/portal/auth", { method: "DELETE" });
    router.push(isSubdomain ? "/" : `/portal/${token}`);
  };

  return (
    <header className="relative">
      {/* Gradient accent line */}
      <div
        className="h-[2px] w-full"
        style={{
          background: `linear-gradient(90deg, var(--portal-primary), var(--portal-accent), var(--portal-primary))`,
        }}
      />
      <div className="flex h-[58px] items-center justify-between border-b border-slate-100/80 bg-white/80 backdrop-blur-sm px-6 lg:px-8">
        <div className="flex items-center gap-3 pl-10 lg:pl-0">
          {logos.light ? (
            <img
              src={logos.light.src}
              alt={branding?.name || ""}
              className={`h-9 w-auto lg:hidden${logos.light.needsInvert ? " brightness-0 invert" : ""}`}
            />
          ) : null}
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              {client?.name || "Portal"}
            </h2>
            <p className="text-[11px] text-slate-400 font-medium">Kundenportal</p>
          </div>
        </div>

        <Button
          variant="ghost"
          size="sm"
          onClick={handleLogout}
          className="text-slate-400 hover:text-slate-600 text-xs tracking-wide"
        >
          Abmelden
        </Button>
      </div>
    </header>
  );
}
