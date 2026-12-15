"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2, ArrowRight, AlertTriangle, CheckCircle2 } from "lucide-react";

export default function ResetPasswordPage() {
  return (
    <Suspense>
      <ResetPasswordContent />
    </Suspense>
  );
}

function ResetPasswordContent() {
  const router = useRouter();
  const token = useSearchParams().get("token") || "";
  const [pruefung, setPruefung] = useState<"laeuft" | "gueltig" | "ungueltig">("laeuft");
  const [password, setPassword] = useState("");
  const [wiederholung, setWiederholung] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [fertig, setFertig] = useState(false);

  useEffect(() => {
    if (!token) {
      setPruefung("ungueltig");
      return;
    }
    fetch(`/api/auth/reset-password?token=${encodeURIComponent(token)}`)
      .then((r) => r.json())
      .then((d) => setPruefung(d.valid ? "gueltig" : "ungueltig"))
      .catch(() => setPruefung("ungueltig"));
  }, [token]);

  useEffect(() => {
    if (!fertig) return;
    const t = setTimeout(() => router.push("/login?reset=true"), 2500);
    return () => clearTimeout(t);
  }, [fertig, router]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (password !== wiederholung) {
      setError("Die beiden Passwörter stimmen nicht überein.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Das hat nicht geklappt.");
        return;
      }
      setFertig(true);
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

          {pruefung === "laeuft" && (
            <div className="flex items-center gap-2 text-[15px] text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              Link wird geprüft...
            </div>
          )}

          {pruefung === "ungueltig" && (
            <>
              <div className="mb-6 flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50">
                <AlertTriangle className="h-6 w-6 text-red-500" />
              </div>
              <h1 className="text-[28px] font-bold tracking-tight text-slate-900">Link nicht mehr gültig</h1>
              <p className="mt-2 text-[15px] leading-relaxed text-slate-500">
                Der Link ist abgelaufen oder wurde schon benutzt. Fordere einfach einen neuen an, das dauert
                eine Minute.
              </p>
              <Button
                onClick={() => router.push("/forgot-password")}
                className="mt-8 h-11 w-full rounded-xl bg-slate-900 text-[14px] font-medium text-white hover:bg-slate-800"
              >
                Neuen Link anfordern
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </>
          )}

          {pruefung === "gueltig" && fertig && (
            <>
              <div className="mb-6 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50">
                <CheckCircle2 className="h-6 w-6 text-emerald-500" />
              </div>
              <h1 className="text-[28px] font-bold tracking-tight text-slate-900">Passwort gespeichert</h1>
              <p className="mt-2 text-[15px] leading-relaxed text-slate-500">
                Du wirst zur Anmeldung weitergeleitet. Melde dich dort mit deinem neuen Passwort an.
              </p>
            </>
          )}

          {pruefung === "gueltig" && !fertig && (
            <>
              <div className="mb-8">
                <h1 className="text-[28px] font-bold tracking-tight text-slate-900">Neues Passwort</h1>
                <p className="mt-2 text-[15px] text-slate-500">
                  Mindestens 8 Zeichen. Danach bist du sofort wieder drin.
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-5">
                {error && (
                  <div className="animate-app-fade-in rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-600">
                    {error}
                  </div>
                )}
                <div className="space-y-2">
                  <Label htmlFor="password" className="text-[13px] font-medium text-slate-700">
                    Neues Passwort
                  </Label>
                  <Input
                    id="password"
                    type="password"
                    placeholder="Mindestens 8 Zeichen"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={8}
                    autoFocus
                    className="h-11 rounded-xl border-slate-200 bg-white px-4 text-[14px] placeholder:text-slate-400 focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="wiederholung" className="text-[13px] font-medium text-slate-700">
                    Wiederholen
                  </Label>
                  <Input
                    id="wiederholung"
                    type="password"
                    placeholder="Noch einmal eingeben"
                    value={wiederholung}
                    onChange={(e) => setWiederholung(e.target.value)}
                    required
                    minLength={8}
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
                      Wird gespeichert...
                    </>
                  ) : (
                    <>
                      Passwort speichern
                      <ArrowRight className="ml-2 h-4 w-4" />
                    </>
                  )}
                </Button>
              </form>
            </>
          )}

          <p className="mt-8 text-center text-[13px] text-slate-500">
            <Link href="/login" className="font-semibold text-indigo-600 transition-colors hover:text-indigo-500">
              Zurück zur Anmeldung
            </Link>
          </p>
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
            <h2 className="mt-8 text-xl font-bold tracking-tight text-slate-900">Sicher gespeichert</h2>
            <p className="mt-3 max-w-[280px] text-sm leading-relaxed text-slate-500">
              Passwörter liegen bei uns nur verschlüsselt. Nach dem Speichern werden offene Sitzungen beendet.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
