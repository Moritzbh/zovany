"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface PortalLoginFormProps {
  token: string;
  email: string;
  agencyName: string;
  onBack?: () => void;
  isSubdomain?: boolean;
}

export function PortalLoginForm({ token, email, agencyName: _agencyName, onBack, isSubdomain }: PortalLoginFormProps) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const res = await fetch("/api/portal/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, email, password, action: "login" }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "Anmeldung fehlgeschlagen");
        return;
      }

      router.push(isSubdomain ? "/dashboard" : `/portal/${token}/dashboard`);
    } catch {
      setError("Verbindungsfehler. Bitte versuchen Sie es erneut.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="space-y-2">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 text-[12px] tracking-wide text-slate-400 hover:text-slate-600 mb-3 transition-colors"
          >
            {/* Minimal back arrow shape */}
            <span
              className="h-[6px] w-[6px] rotate-45 border-b-[1.5px] border-l-[1.5px] flex-shrink-0"
              style={{ borderColor: "var(--portal-primary)" }}
            />
            Andere E-Mail
          </button>
        )}
        <h1 className="text-2xl font-semibold tracking-tight" style={{ color: "var(--portal-secondary)" }}>
          Willkommen zurück
        </h1>
        <p className="text-sm text-slate-500">
          Anmeldung als <span className="font-medium text-slate-700">{email}</span>
        </p>
      </div>

      <div className="space-y-2">
        <Label htmlFor="password" className="text-[12px] tracking-wide text-slate-500">
          Passwort
        </Label>
        <Input
          id="password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Ihr Passwort eingeben"
          required
          autoFocus
          className="h-11 rounded-lg border-slate-200 bg-slate-50/50 text-sm focus:border-[var(--portal-primary)] focus:ring-[var(--portal-primary)]/20"
        />
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-600">
          {/* Minimal error dot */}
          <span className="h-[6px] w-[6px] rounded-full bg-red-400 flex-shrink-0" />
          {error}
        </div>
      )}

      <Button
        type="submit"
        disabled={loading || !password}
        className="w-full h-11 rounded-lg text-[13px] font-medium tracking-wide text-white border-0 transition-all disabled:opacity-40"
        style={{
          background: `linear-gradient(135deg, var(--portal-primary), color-mix(in srgb, var(--portal-primary) 80%, var(--portal-accent)))`,
        }}
      >
        {loading ? "Anmelden..." : "Anmelden"}
      </Button>

      {/* Legal links */}
      <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 pt-2">
        <a href="/datenschutz" target="_blank" rel="noopener noreferrer" className="text-[10px] text-slate-400 hover:text-slate-500 transition-colors">
          Datenschutz
        </a>
        <a href="/impressum" target="_blank" rel="noopener noreferrer" className="text-[10px] text-slate-400 hover:text-slate-500 transition-colors">
          Impressum
        </a>
      </div>
    </form>
  );
}
