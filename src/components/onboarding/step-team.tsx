"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ArrowLeft, ArrowRight, UserPlus, X, Mail, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";

interface Props {
  onNext: () => void;
  onBack: () => void;
}

export function StepTeam({ onNext, onBack }: Props) {
  const [email, setEmail] = useState("");
  const [invitedEmails, setInvitedEmails] = useState<string[]>([]);
  const [sending, setSending] = useState(false);

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    const normalized = email.toLowerCase().trim();
    if (!normalized || invitedEmails.includes(normalized)) return;

    setSending(true);
    try {
      const res = await fetch("/api/team", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: normalized }),
      });
      const data = await res.json();

      if (!res.ok) {
        toast.error(data.error || "Einladung fehlgeschlagen");
        return;
      }

      setInvitedEmails((prev) => [...prev, normalized]);
      setEmail("");
      toast.success(`Einladung an ${normalized} gesendet`);
    } catch {
      toast.error("Netzwerkfehler");
    } finally {
      setSending(false);
    }
  }

  function removeInvite(emailToRemove: string) {
    setInvitedEmails((prev) => prev.filter((e) => e !== emailToRemove));
  }

  return (
    <div className="mx-auto max-w-lg">
      {/* Header */}
      <div className="mb-8 text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-50 to-violet-50">
          <UserPlus className="h-6 w-6 text-indigo-600" />
        </div>
        <h2 className="text-2xl font-bold text-slate-900">Team einladen</h2>
        <p className="mt-2 text-sm text-slate-500 leading-relaxed">
          Lade Kolleg:innen ein, die mit dir auf Zovany arbeiten sollen.
          <br />
          <span className="text-slate-400">Du kannst das auch später in den Einstellungen machen.</span>
        </p>
      </div>

      {/* Invite form */}
      <div className="rounded-xl border border-slate-100 bg-white p-6 shadow-sm">
        <form onSubmit={handleInvite} className="flex gap-2">
          <div className="relative flex-1">
            <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="kollegin@agentur.de"
              className="w-full rounded-lg border border-slate-200 py-2.5 pl-10 pr-3 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>
          <Button
            type="submit"
            disabled={!email.trim() || sending}
            className="bg-indigo-600 hover:bg-indigo-700 text-white shrink-0"
          >
            {sending ? "..." : "Einladen"}
          </Button>
        </form>

        {/* Invited list */}
        {invitedEmails.length > 0 && (
          <div className="mt-4 space-y-2">
            {invitedEmails.map((invEmail) => (
              <div
                key={invEmail}
                className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/50 px-3 py-2"
              >
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                  <span className="text-sm text-slate-700">{invEmail}</span>
                </div>
                <button
                  type="button"
                  onClick={() => removeInvite(invEmail)}
                  className="rounded p-1 text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
            <p className="text-[11px] text-slate-400 text-center pt-1">
              {invitedEmails.length} Einladung{invitedEmails.length > 1 ? "en" : ""} versendet
            </p>
          </div>
        )}
      </div>

      {/* Navigation */}
      <div className="mt-8 flex items-center justify-between">
        <Button variant="ghost" onClick={onBack} className="text-slate-500">
          <ArrowLeft className="mr-2 h-4 w-4" /> Zurück
        </Button>
        <Button
          onClick={onNext}
          className="bg-gradient-to-r from-indigo-600 to-violet-600 text-white hover:from-indigo-700 hover:to-violet-700"
        >
          {invitedEmails.length > 0 ? "Weiter" : "Überspringen"} <ArrowRight className="ml-2 h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
