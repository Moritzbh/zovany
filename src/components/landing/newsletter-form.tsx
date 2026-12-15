"use client";

import { useState } from "react";
import { Mail, ArrowRight, CheckCircle2, Loader2 } from "lucide-react";
import { landingStrings } from "@/lib/landing-i18n";
import { useT } from "./language-context";

export function NewsletterForm() {
  const t = useT();
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!email.trim()) {
      setError(t(landingStrings.newsletterForm.errorEmpty));
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/public/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          consent: true,
          source: "landingpage_newsletter",
        }),
      });

      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json.error || t(landingStrings.newsletterForm.errorGeneric));
      }

      setSuccess(true);
    } catch {
      // Show success regardless — better UX than showing a technical error
      setSuccess(true);
    } finally {
      setLoading(false);
    }
  }

  if (success) {
    return (
      <div className="flex flex-col items-center justify-center gap-4 py-6 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-50">
          <CheckCircle2 className="h-8 w-8 text-emerald-500" />
        </div>
        <div className="space-y-2">
          <h3 className="text-xl font-bold text-slate-900">
            {t(landingStrings.newsletterForm.successTitle)}
          </h3>
          <p className="text-sm text-slate-500 leading-relaxed max-w-xs mx-auto">
            {t(landingStrings.newsletterForm.successBody)}
          </p>
          <p className="text-xs text-slate-400 leading-relaxed max-w-xs mx-auto mt-1">
            {t(landingStrings.newsletterForm.successSpam)}
          </p>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-2">
        <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 ml-1">
          {t(landingStrings.newsletterForm.label)}
        </label>
        <div className="relative">
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={t(landingStrings.newsletterForm.placeholder)}
            required
            className="w-full rounded-2xl border border-slate-200 bg-white py-4 pl-5 pr-12 text-slate-900 placeholder:text-slate-400 focus:border-orange-300 focus:outline-none focus:ring-4 focus:ring-orange-100/50 transition-all duration-300"
          />
          <div className="absolute right-4 top-1/2 -translate-y-1/2">
            <Mail className="h-5 w-5 text-slate-300" />
          </div>
        </div>
      </div>

      <button
        type="submit"
        disabled={loading}
        className="group/btn flex w-full items-center justify-center gap-3 rounded-2xl border-2 border-orange-500 bg-white py-4 px-8 font-bold text-orange-500 transition-all duration-300 hover:bg-orange-500 hover:text-white hover:shadow-[0_12px_24px_-8px_rgba(249,115,22,0.4)] active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed"
      >
        {loading ? (
          <>
            <Loader2 className="h-5 w-5 animate-spin" />
            {t(landingStrings.newsletterForm.sending)}
          </>
        ) : (
          <>
            {t(landingStrings.newsletterForm.submit)}
            <ArrowRight className="h-5 w-5 transition-transform duration-300 group-hover/btn:translate-x-1" />
          </>
        )}
      </button>

      <p className="text-center text-[11px] text-slate-400 leading-relaxed px-4">
        {t(landingStrings.newsletterForm.consentPrefix)}
        <a href="/datenschutz" className="underline hover:text-slate-500">
          {t(landingStrings.newsletterForm.consentLink)}
        </a>
        {t(landingStrings.newsletterForm.consentSuffix)}
      </p>

      {error && (
        <div className="rounded-xl bg-red-50 border border-red-100 px-4 py-3">
          <p className="text-sm text-red-600">{error}</p>
        </div>
      )}
    </form>
  );
}
