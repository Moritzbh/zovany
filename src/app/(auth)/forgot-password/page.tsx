"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2, ArrowRight, ArrowLeft, MailCheck } from "lucide-react";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Das hat nicht geklappt. Bitte später noch einmal versuchen.");
        return;
      }
      setSent(true);
    } catch {
      setError("Keine Verbindung zum Server. Bitte später noch einmal versuchen.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen bg-white">
      <div className="flex flex-1 items-center justify-center px-6">
        <div className="w-full max-w-[380px] animate-app-fade-in">
          <div className="mb-12">
            <Link href="/" className="inline-flex items-center gap-2.5">
              <Image src="/orange.png" alt="Zovany" width={240} height={183} className="h-16 w-auto" />
            </Link>
          </div>

          {sent ? (
            <>
              <div className="mb-6 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50">
                <MailCheck className="h-6 w-6 text-emerald-500" />
              </div>
              <h1 className="text-[28px] font-bold tracking-tight text-slate-900">E-Mail ist unterwegs</h1>
              <p className="mt-2 text-[15px] leading-relaxed text-slate-500">
                Wenn es ein Konto mit dieser Adresse gibt, liegt der Link gleich im Postfach. Er gilt eine
                Stunde und lässt sich einmal verwenden. Schau auch im Spam-Ordner nach.
              </p>
              <Button
                onClick={() => {
                  setSent(false);
                  setEmail("");
                }}
                variant="outline"
                className="mt-8 h-11 w-full rounded-xl text-[14px] font-medium"
              >
                Andere Adresse versuchen
              </Button>
            </>
          ) : (
            <>
              <div className="mb-8">
                <h1 className="text-[28px] font-bold tracking-tight text-slate-900">Passwort vergessen</h1>
                <p className="mt-2 text-[15px] text-slate-500">
                  Trag deine E-Mail-Adresse ein, dann schicken wir dir einen Link zum Zurücksetzen.
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-5">
                {error && (
                  <div className="animate-app-fade-in rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-600">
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
                <Button
                  type="submit"
                  className="h-11 w-full rounded-xl bg-slate-900 text-[14px] font-medium text-white transition-all duration-200 hover:bg-slate-800"
                  disabled={loading}
                >
                  {loading ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Wird gesendet...
                    </>
                  ) : (
                    <>
                      Link anfordern
                      <ArrowRight className="ml-2 h-4 w-4" />
                    </>
                  )}
                </Button>
              </form>
            </>
          )}

          <p className="mt-8 text-center text-[13px] text-slate-500">
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 font-semibold text-indigo-600 transition-colors hover:text-indigo-500"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Zurück zur Anmeldung
            </Link>
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
            <Link href="/impressum" className="text-[11px] text-slate-300 transition-colors hover:text-slate-400">
              Impressum
            </Link>
            <Link href="/datenschutz" className="text-[11px] text-slate-300 transition-colors hover:text-slate-400">
              Datenschutz
            </Link>
            <Link href="/agb" className="text-[11px] text-slate-300 transition-colors hover:text-slate-400">
              AGB
            </Link>
          </div>
        </div>
      </div>

      <div className="relative hidden overflow-hidden lg:flex lg:w-[520px]">
        <div className="absolute inset-0 bg-gradient-to-br from-slate-50 via-indigo-50/40 to-slate-50" />
        <div className="bg-dot-pattern absolute inset-0 opacity-40" />
        <div className="absolute top-1/4 left-1/2 h-[300px] w-[300px] -translate-x-1/2 rounded-full bg-indigo-100/50 blur-[100px]" />
        <div className="absolute right-0 bottom-1/4 h-[200px] w-[200px] rounded-full bg-violet-100/40 blur-[80px]" />
        <div className="relative z-10 flex flex-col items-center justify-center p-12 text-center">
          <div className="animate-app-fade-in-up">
            <div className="gradient-brand mx-auto flex h-16 w-16 items-center justify-center rounded-2xl shadow-lg shadow-indigo-200/50">
              <span className="text-2xl font-bold text-white">A</span>
            </div>
            <h2 className="mt-8 text-xl font-bold tracking-tight text-slate-900">Gleich wieder drin</h2>
            <p className="mt-3 max-w-[280px] text-sm leading-relaxed text-slate-500">
              Der Link führt dich direkt zu einem neuen Passwort. Deine Kunden, Kampagnen und Auswertungen
              bleiben unverändert.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
