"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface PortalSetPasswordFormProps {
  token: string;
  email: string;
  agencyName: string;
  onBack?: () => void;
  isSubdomain?: boolean;
}

export function PortalSetPasswordForm({ token, email, agencyName: _agencyName, onBack, isSubdomain }: PortalSetPasswordFormProps) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (password.length < 8) {
      setError("Passwort muss mindestens 8 Zeichen lang sein");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwörter stimmen nicht überein");
      return;
    }

    setLoading(true);

    try {
      const res = await fetch("/api/portal/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, email, password, action: "set-password" }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "Fehler beim Setzen des Passworts");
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
          Passwort erstellen
        </h1>
        <p className="text-sm text-slate-500">
          Erstellen Sie ein Passwort für <span className="font-medium text-slate-700">{email}</span>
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
          placeholder="Mindestens 8 Zeichen"
          required
          autoFocus
          className="h-11 rounded-lg border-slate-200 bg-slate-50/50 text-sm focus:border-[var(--portal-primary)] focus:ring-[var(--portal-primary)]/20"
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="confirm-password" className="text-[12px] tracking-wide text-slate-500">
          Passwort bestätigen
        </Label>
        <Input
          id="confirm-password"
          type="password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          placeholder="Passwort wiederholen"
          required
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
        disabled={loading || !password || !confirmPassword}
        className="w-full h-11 rounded-lg text-[13px] font-medium tracking-wide text-white border-0 transition-all disabled:opacity-40"
        style={{
          background: `linear-gradient(135deg, var(--portal-primary), color-mix(in srgb, var(--portal-primary) 80%, var(--portal-accent)))`,
        }}
      >
        {loading ? "Wird gespeichert..." : "Passwort festlegen & anmelden"}
      </Button>
    </form>
  );
}
