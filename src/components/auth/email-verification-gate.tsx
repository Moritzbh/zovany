"use client";

import { useState } from "react";
import { Mail, RefreshCw, CheckCircle2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

interface EmailVerificationGateProps {
  email: string;
}

export function EmailVerificationGate({ email }: EmailVerificationGateProps) {
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleResend() {
    setSending(true);
    setError(null);
    setSent(false);

    try {
      const res = await fetch("/api/auth/resend-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Fehler beim Senden");
      }

      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Fehler beim Senden");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50/50 px-6">
      <div className="w-full max-w-[440px] animate-app-fade-in text-center">
        <div className="rounded-2xl bg-white border border-slate-100 shadow-sm p-10">
          <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-orange-50 mb-6">
            <Mail className="h-10 w-10 text-orange-500" />
          </div>

          <h1 className="text-2xl font-bold tracking-tight text-slate-900 mb-3">
            E-Mail bestätigen
          </h1>
          <p className="text-[15px] text-slate-500 leading-relaxed mb-2">
            Bitte bestätige deine E-Mail-Adresse, um Zovany nutzen zu können.
          </p>
          <p className="text-sm text-slate-400 mb-6">
            Wir haben eine Bestätigungs-E-Mail an{" "}
            <span className="font-semibold text-slate-600">{email}</span>{" "}
            gesendet.
          </p>

          <div className="rounded-xl bg-amber-50 border border-amber-100 px-5 py-4 mb-6">
            <p className="text-sm text-amber-700 font-medium">
              Keine E-Mail erhalten? Schau bitte auch in deinem Spam-Ordner nach.
            </p>
          </div>

          {sent && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-100 px-5 py-3 mb-6 flex items-center justify-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              <p className="text-sm text-emerald-700 font-medium">
                Neue Bestätigungs-E-Mail wurde gesendet!
              </p>
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-red-50 border border-red-100 px-5 py-3 mb-6">
              <p className="text-sm text-red-600">{error}</p>
            </div>
          )}

          <div className="flex flex-col gap-3">
            <Button
              onClick={handleResend}
              disabled={sending}
              variant="outline"
              className="h-11 rounded-xl border-slate-200 text-[14px] font-medium hover:bg-slate-50 w-full"
            >
              {sending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Wird gesendet...
                </>
              ) : (
                <>
                  <RefreshCw className="mr-2 h-4 w-4" />
                  E-Mail erneut senden
                </>
              )}
            </Button>

            <Button
              onClick={() => window.location.reload()}
              className="h-11 rounded-xl bg-slate-900 text-white text-[14px] font-medium hover:bg-slate-800 w-full"
            >
              Ich habe bestätigt — Seite neu laden
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
