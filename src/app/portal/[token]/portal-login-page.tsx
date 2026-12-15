"use client";

import { PortalLoginForm } from "@/components/portal/portal-login-form";
import { PortalSetPasswordForm } from "@/components/portal/portal-set-password-form";
import { useState } from "react";

interface PortalUser {
  email: string;
  hasPassword: boolean;
}

interface PortalLoginPageProps {
  token: string;
  portalUsers: PortalUser[];
  branding: {
    name: string;
    logo: string | null;
    logoNeedsInvert?: boolean;
    primaryColor: string;
    secondaryColor: string;
    accentColor: string;
  };
  isSubdomain?: boolean;
}

export function PortalLoginPage({
  token,
  portalUsers,
  branding,
  isSubdomain = false,
}: PortalLoginPageProps) {
  const [email, setEmail] = useState("");
  const [step, setStep] = useState<"email" | "login" | "set-password">("email");

  function handleEmailSubmit(e: React.FormEvent) {
    e.preventDefault();
    const normalizedEmail = email.toLowerCase().trim();
    const user = portalUsers.find((u) => u.email === normalizedEmail);
    if (user) {
      setStep(user.hasPassword ? "login" : "set-password");
    } else {
      setStep("login");
    }
  }

  return (
    <div
      className="flex min-h-screen items-center justify-center relative overflow-hidden"
      style={{
        ["--portal-primary" as string]: branding.primaryColor,
        ["--portal-secondary" as string]: branding.secondaryColor,
        ["--portal-accent" as string]: branding.accentColor,
      }}
    >
      {/* Background */}
      <div
        className="absolute inset-0"
        style={{
          background: `linear-gradient(135deg, ${branding.secondaryColor} 0%, color-mix(in srgb, ${branding.secondaryColor} 85%, ${branding.primaryColor}) 50%, ${branding.secondaryColor} 100%)`,
        }}
      />

      {/* Decorative orbs */}
      <div
        className="absolute top-[-20%] right-[-10%] h-[600px] w-[600px] rounded-full opacity-[0.07] blur-3xl"
        style={{ backgroundColor: branding.primaryColor }}
      />
      <div
        className="absolute bottom-[-20%] left-[-10%] h-[500px] w-[500px] rounded-full opacity-[0.05] blur-3xl"
        style={{ backgroundColor: branding.accentColor }}
      />

      {/* Grid pattern overlay */}
      <div
        className="absolute inset-0 opacity-[0.03]"
        style={{
          backgroundImage: `radial-gradient(circle, rgba(255,255,255,0.3) 1px, transparent 1px)`,
          backgroundSize: "30px 30px",
        }}
      />

      <div className="relative w-full max-w-[400px] mx-4">
        {/* Agency logo */}
        <div className="flex justify-center mb-10">
          {branding.logo ? (
            <img
              src={branding.logo}
              alt={branding.name}
              className={`h-20 w-auto max-w-[280px] object-contain${branding.logoNeedsInvert ? " brightness-0 invert" : ""}`}
            />
          ) : (
            <h2 className="text-3xl font-bold text-white tracking-tight">
              {branding.name}
            </h2>
          )}
        </div>

        {/* Card */}
        <div className="rounded-2xl border border-white/10 bg-white/[0.07] p-8 shadow-2xl backdrop-blur-xl">
          {/* Inner white card */}
          <div className="rounded-xl bg-white p-6 shadow-sm">
            {step === "email" ? (
              <form onSubmit={handleEmailSubmit} className="space-y-5">
                <div>
                  <h3 className="text-xl font-bold text-slate-900">
                    Willkommen
                  </h3>
                  <p className="text-sm text-slate-500 mt-1.5">
                    Melden Sie sich in Ihrem Portal an.
                  </p>
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="portal-email"
                    className="block text-sm font-medium text-slate-700"
                  >
                    E-Mail
                  </label>
                  <input
                    id="portal-email"
                    type="email"
                    required
                    autoFocus
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="ihre@email.de"
                    className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none transition-all focus:border-[var(--portal-primary)] focus:ring-2 focus:ring-[var(--portal-primary)]/20"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full rounded-xl px-4 py-3 text-sm font-semibold text-white transition-all hover:opacity-90 hover:shadow-lg active:scale-[0.98]"
                  style={{
                    background: `linear-gradient(135deg, ${branding.primaryColor}, color-mix(in srgb, ${branding.primaryColor} 80%, ${branding.accentColor}))`,
                    boxShadow: `0 4px 14px color-mix(in srgb, ${branding.primaryColor} 30%, transparent)`,
                  }}
                >
                  Weiter
                </button>
              </form>
            ) : step === "set-password" ? (
              <PortalSetPasswordForm
                token={token}
                email={email}
                agencyName={branding.name}
                onBack={() => setStep("email")}
                isSubdomain={isSubdomain}
              />
            ) : (
              <PortalLoginForm
                token={token}
                email={email}
                agencyName={branding.name}
                onBack={() => setStep("email")}
                isSubdomain={isSubdomain}
              />
            )}
          </div>
        </div>

        {/* Footer */}
        <p className="text-center text-[11px] text-white/30 mt-8">
          Bereitgestellt von {branding.name}
        </p>
      </div>
    </div>
  );
}
