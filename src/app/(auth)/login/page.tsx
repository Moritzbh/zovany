"use client";

import { Suspense, useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2, ArrowRight, CheckCircle2 } from "lucide-react";

export default function LoginPage() {
  return (
    <Suspense>
      <LoginContent />
    </Suspense>
  );
}

/** Lokale Vorschau: Passwort nicht nötig (Server prüft zusätzlich Dev-Modus und localhost, siehe lib/auth.ts) */
const LOKAL_OHNE_PASSWORT = process.env.NODE_ENV === "development" && process.env.NEXT_PUBLIC_LOKAL_OHNE_PASSWORT === "1";

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const verified = searchParams.get("verified");
  const invited = searchParams.get("invited");
  const reset = searchParams.get("reset");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    const result = await signIn("credentials", {
      email,
      password,
      redirect: false,
    });

    setLoading(false);

    if (result?.error) {
      setError("Ungültige E-Mail oder Passwort");
    } else {
      // Track login activity with IP + UserAgent
      fetch("/api/account/sessions/track", { method: "POST" }).catch(() => {});
      // Rücksprung, z. B. nach einer Shopify-Installation (/shopify/zuordnen?shop=…), nur eigene Pfade
      const cb = new URLSearchParams(window.location.search).get("callbackUrl") || "";
      // Backslash zählt im Browser wie ein Slash („/\\evil.com“ = fremde Domain)
      router.push(cb.startsWith("/") && !cb.startsWith("//") && !cb.includes("\\") ? cb : "/tagesreport");
    }
  }

  return (
    <div className="flex min-h-screen bg-white">
      {/* Left side — form */}
      <div className="flex flex-1 items-center justify-center px-6">
        <div className="w-full max-w-[380px] animate-app-fade-in">
          {/* Logo */}
          <div className="mb-12">
            <Link href="/" className="inline-flex items-center gap-2.5">
              <Image src="/orange.png" alt="Zovany" width={240} height={183} className="h-16 w-auto" />
            </Link>
          </div>

          {/* Heading */}
          <div className="mb-8">
            <h1 className="text-[28px] font-bold tracking-tight text-slate-900">
              Willkommen zurück
            </h1>
            <p className="mt-2 text-[15px] text-slate-500">
              Melde dich bei deinem Zovany-Konto an
            </p>
          </div>

          {/* Verification status */}
          {invited === "true" && (
            <div className="mb-6 animate-app-fade-in rounded-xl bg-emerald-50 border border-emerald-100 px-4 py-3 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
              <p className="text-sm text-emerald-700 font-medium">
                Konto erstellt! Melde dich jetzt mit deinen Zugangsdaten an.
              </p>
            </div>
          )}
          {reset === "true" && (
            <div className="mb-6 animate-app-fade-in rounded-xl bg-emerald-50 border border-emerald-100 px-4 py-3 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
              <p className="text-sm text-emerald-700 font-medium">
                Passwort geändert. Melde dich jetzt mit dem neuen Passwort an.
              </p>
            </div>
          )}
          {verified === "true" && (
            <div className="mb-6 animate-app-fade-in rounded-xl bg-emerald-50 border border-emerald-100 px-4 py-3 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
              <p className="text-sm text-emerald-700 font-medium">
                E-Mail erfolgreich bestätigt! Du kannst dich jetzt anmelden.
              </p>
            </div>
          )}
          {verified === "error" && (
            <div className="mb-6 animate-app-fade-in rounded-xl bg-red-50 border border-red-100 px-4 py-3 text-sm text-red-600">
              Ungültiger oder abgelaufener Bestätigungslink.
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-5">
            {error && (
              <div className="animate-app-fade-in rounded-xl bg-red-50 border border-red-100 px-4 py-3 text-sm text-red-600">
                {error}
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="email" className="text-[13px] font-medium text-slate-700">
                E-Mail
              </Label>
              <Input
                id="email"
                type="email"
                placeholder="name@agentur.de"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoFocus
                className="h-11 rounded-xl border-slate-200 bg-white px-4 text-[14px] placeholder:text-slate-400 focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
              />
            </div>
            <div className="space-y-2">
              <div className="flex items-baseline justify-between">
                <Label htmlFor="password" className="text-[13px] font-medium text-slate-700">
                  Passwort
                </Label>
                <Link
                  href="/forgot-password"
                  className="text-[12px] font-medium text-indigo-600 transition-colors hover:text-indigo-500"
                >
                  Passwort vergessen?
                </Link>
              </div>
              <Input
                id="password"
                type="password"
                placeholder={LOKAL_OHNE_PASSWORT ? "Lokal nicht nötig" : "Dein Passwort"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required={!LOKAL_OHNE_PASSWORT}
                className="h-11 rounded-xl border-slate-200 bg-white px-4 text-[14px] placeholder:text-slate-400 focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
              />
            </div>
            <Button
              type="submit"
              className="w-full h-11 rounded-xl bg-slate-900 text-white font-medium text-[14px] hover:bg-slate-800 transition-all duration-200"
              disabled={loading}
            >
              {loading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Wird angemeldet...
                </>
              ) : (
                <>
                  Anmelden
                  <ArrowRight className="ml-2 h-4 w-4" />
                </>
              )}
            </Button>
          </form>

          <p className="mt-8 text-center text-[13px] text-slate-500">
            Noch kein Konto?{" "}
            <Link
              href="/register"
              className="font-semibold text-indigo-600 hover:text-indigo-500 transition-colors"
            >
              Jetzt kostenlos starten
            </Link>
          </p>

          {/* Legal links */}
          <div className="mt-6 flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
            <Link href="/impressum" className="text-[11px] text-slate-300 hover:text-slate-400 transition-colors">
              Impressum
            </Link>
            <Link href="/datenschutz" className="text-[11px] text-slate-300 hover:text-slate-400 transition-colors">
              Datenschutz
            </Link>
            <Link href="/agb" className="text-[11px] text-slate-300 hover:text-slate-400 transition-colors">
              AGB
            </Link>
          </div>
        </div>
      </div>

      {/* Right side — premium visual */}
      <div className="hidden lg:flex lg:w-[520px] relative overflow-hidden">
        {/* Background */}
        <div className="absolute inset-0 bg-gradient-to-br from-slate-50 via-indigo-50/40 to-slate-50" />
        <div className="absolute inset-0 bg-dot-pattern opacity-40" />

        {/* Ambient glows */}
        <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-[300px] h-[300px] rounded-full bg-indigo-100/50 blur-[100px]" />
        <div className="absolute bottom-1/4 right-0 w-[200px] h-[200px] rounded-full bg-violet-100/40 blur-[80px]" />

        {/* Content */}
        <div className="relative z-10 flex flex-col items-center justify-center p-12 text-center">
          <div className="animate-app-fade-in-up">
            {/* Icon */}
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl gradient-brand shadow-lg shadow-indigo-200/50">
              <span className="text-2xl font-bold text-white">A</span>
            </div>

            <h2 className="mt-8 text-xl font-bold tracking-tight text-slate-900">
              Automatisiere deine Social Media Ads
            </h2>
            <p className="mt-3 max-w-[280px] text-sm leading-relaxed text-slate-500">
              Von der Markenanalyse bis zum fertigen Creative — alles KI-gesteuert in einer Plattform.
            </p>

            {/* Feature chips */}
            <div className="mt-8 flex flex-wrap justify-center gap-2">
              {["Markenanalyse", "KI-Strategien", "Creative Generation", "Auto-Optimierung"].map((feature) => (
                <span
                  key={feature}
                  className="rounded-full border border-slate-200 bg-white/80 px-3 py-1 text-[11px] font-medium text-slate-600"
                >
                  {feature}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
