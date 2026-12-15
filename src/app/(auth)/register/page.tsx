"use client";

import { useEffect, useState } from "react";
import { signIn } from "next-auth/react";
import Link from "next/link";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2, ArrowRight, Check } from "lucide-react";

export default function RegisterPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [agencyName, setAgencyName] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [consent, setConsent] = useState(false);

  const passwordValid = password.length >= 8;

  // Aus einer Brand-Freigabe: E-Mail vorbelegen, nach der Registrierung zurück zur Einladung (nur eigene Pfade)
  const [weiter, setWeiter] = useState<string | null>(null);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const cb = q.get("callbackUrl") || "";
    if (cb.startsWith("/freigabe/") && !cb.includes("\\") && !cb.startsWith("//")) setWeiter(cb);
    const mail = q.get("email");
    if (mail) setEmail(mail);
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, name, agencyName }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "Registrierung fehlgeschlagen");
        setLoading(false);
        return;
      }

      // Auto-login and redirect to onboarding
      // Email verification happens after onboarding is complete
      await signIn("credentials", {
        email,
        password,
        callbackUrl: weiter ?? "/onboarding",
      });
    } catch {
      setError("Ein Fehler ist aufgetreten");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen bg-white">
      {/* Left side — premium visual */}
      <div className="hidden lg:flex lg:w-[520px] relative overflow-hidden">
        {/* Background */}
        <div className="absolute inset-0 bg-gradient-to-br from-slate-50 via-indigo-50/40 to-slate-50" />
        <div className="absolute inset-0 bg-dot-pattern opacity-40" />

        {/* Ambient glows */}
        <div className="absolute top-1/3 left-1/2 -translate-x-1/2 w-[300px] h-[300px] rounded-full bg-indigo-100/50 blur-[100px]" />
        <div className="absolute bottom-1/4 left-0 w-[200px] h-[200px] rounded-full bg-violet-100/40 blur-[80px]" />

        {/* Content */}
        <div className="relative z-10 flex flex-col items-center justify-center p-12 text-center">
          <div className="animate-app-fade-in-up">
            <Image src="/white.png" alt="Zovany" width={240} height={183} className="mx-auto h-20 w-auto" />

            <h2 className="mt-8 text-xl font-bold tracking-tight text-slate-900">
              Starte in unter 2 Minuten
            </h2>
            <p className="mt-3 max-w-[280px] text-sm leading-relaxed text-slate-500">
              Erstelle dein Konto, verbinde deine API Keys und automatisiere deinen ersten Ad-Workflow.
            </p>

            {/* Steps preview */}
            <div className="mt-10 space-y-3 text-left max-w-[260px] mx-auto">
              {[
                "Konto erstellen",
                "Agentur einrichten",
                "Ersten Kunden importieren",
              ].map((step, i) => (
                <div key={step} className="flex items-center gap-3">
                  <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-[11px] font-semibold text-slate-500">
                    {i + 1}
                  </div>
                  <span className="text-[13px] text-slate-600">{step}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Right side — form */}
      <div className="flex flex-1 items-center justify-center px-6">
        <div className="w-full max-w-[380px] animate-app-fade-in">
          {/* Logo (mobile) */}
          <div className="mb-12">
            <Link href="/" className="inline-flex items-center gap-2.5">
              <Image src="/orange.png" alt="Zovany" width={200} height={153} className="h-14 w-auto" />
            </Link>
          </div>

          {/* Heading */}
          <div className="mb-8">
            <h1 className="text-[28px] font-bold tracking-tight text-slate-900">
              Konto erstellen
            </h1>
            <p className="mt-2 text-[15px] text-slate-500">
              Starte jetzt mit Zovany und automatisiere deine Ads
            </p>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-5">
            {error && (
              <div className="animate-app-fade-in rounded-xl bg-red-50 border border-red-100 px-4 py-3 text-sm text-red-600">
                {error}
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="agencyName" className="text-[13px] font-medium text-slate-700">
                Agenturname
              </Label>
              <Input
                id="agencyName"
                placeholder="Meine Agentur GmbH"
                value={agencyName}
                onChange={(e) => setAgencyName(e.target.value)}
                required
                autoFocus
                className="h-11 rounded-xl border-slate-200 bg-white px-4 text-[14px] placeholder:text-slate-400 focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="name" className="text-[13px] font-medium text-slate-700">
                Dein Name
              </Label>
              <Input
                id="name"
                placeholder="Max Mustermann"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="h-11 rounded-xl border-slate-200 bg-white px-4 text-[14px] placeholder:text-slate-400 focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
              />
            </div>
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
                className="h-11 rounded-xl border-slate-200 bg-white px-4 text-[14px] placeholder:text-slate-400 focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password" className="text-[13px] font-medium text-slate-700">
                Passwort
              </Label>
              <Input
                id="password"
                type="password"
                placeholder="Mindestens 8 Zeichen"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={8}
                required
                className="h-11 rounded-xl border-slate-200 bg-white px-4 text-[14px] placeholder:text-slate-400 focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
              />
              {password.length > 0 && (
                <div className="flex items-center gap-1.5 mt-1.5">
                  <div className={`h-1 flex-1 rounded-full transition-colors ${passwordValid ? "bg-emerald-400" : "bg-slate-200"}`} />
                  <div className={`h-1 flex-1 rounded-full transition-colors ${password.length >= 10 ? "bg-emerald-400" : "bg-slate-200"}`} />
                  <div className={`h-1 flex-1 rounded-full transition-colors ${password.length >= 12 ? "bg-emerald-400" : "bg-slate-200"}`} />
                  <span className="ml-1.5 text-[11px] text-slate-400 flex items-center gap-1">
                    {passwordValid && <Check className="h-3 w-3 text-emerald-500" />}
                    {passwordValid ? "Sicher" : "Min. 8 Zeichen"}
                  </span>
                </div>
              )}
            </div>
            {/* AGB + Datenschutz Checkbox */}
            <label className="flex items-start gap-2.5 cursor-pointer group">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-500 focus:ring-indigo-500 cursor-pointer"
                required
              />
              <span className="text-[11px] leading-relaxed text-slate-400 group-hover:text-slate-500 transition-colors">
                Ich akzeptiere die{" "}
                <Link href="/agb" target="_blank" className="text-indigo-500 hover:text-indigo-400 transition-colors">
                  AGB
                </Link>
                {" "}und bestätige, dass ich die{" "}
                <Link href="/datenschutz" target="_blank" className="text-indigo-500 hover:text-indigo-400 transition-colors">
                  Datenschutzerklärung
                </Link>
                {" "}gelesen habe.
              </span>
            </label>

            <Button
              type="submit"
              className="w-full h-11 rounded-xl bg-slate-900 text-white font-medium text-[14px] hover:bg-slate-800 transition-all duration-200"
              disabled={loading || !consent}
            >
              {loading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Wird erstellt...
                </>
              ) : (
                <>
                  Konto erstellen
                  <ArrowRight className="ml-2 h-4 w-4" />
                </>
              )}
            </Button>
          </form>

          <p className="mt-8 text-center text-[13px] text-slate-500">
            Bereits ein Konto?{" "}
            <Link
              href="/login"
              className="font-semibold text-indigo-600 hover:text-indigo-500 transition-colors"
            >
              Anmelden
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
    </div>
  );
}
