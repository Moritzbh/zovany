"use client";

import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sparkles,
  Send,
  Loader2,
  CheckCircle2,
  Globe,
  Palette,
  Shield,
  ArrowRight,
  Copy,
  Check,
} from "lucide-react";
import { toast } from "sonner";
import { CLIENT_PORTAL_ENABLED } from "@/config/features";

const PORTAL_DOMAIN = process.env.NEXT_PUBLIC_PORTAL_DOMAIN || "app.example.invalid";

const confettiPieces = [
  { color: "bg-indigo-400", tx: "-30px", ty: "-40px", delay: "0s" },
  { color: "bg-violet-400", tx: "35px", ty: "-35px", delay: "0.1s" },
  { color: "bg-blue-400", tx: "-40px", ty: "10px", delay: "0.2s" },
  { color: "bg-emerald-400", tx: "40px", ty: "5px", delay: "0.15s" },
  { color: "bg-amber-400", tx: "-20px", ty: "-50px", delay: "0.05s" },
  { color: "bg-rose-400", tx: "25px", ty: "-45px", delay: "0.25s" },
  { color: "bg-indigo-300", tx: "-45px", ty: "-15px", delay: "0.3s" },
  { color: "bg-violet-300", tx: "45px", ty: "-20px", delay: "0.12s" },
];

interface StrategyCelebrationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  clientId: string;
  clientName: string;
  portalSubdomain: string | null;
  hasPortalUsers: boolean;
}

export function StrategyCelebrationDialog({
  open,
  onOpenChange,
  clientId,
  clientName,
  portalSubdomain,
  hasPortalUsers,
}: StrategyCelebrationDialogProps) {
  const [step, setStep] = useState<"celebrate" | "invite" | "done">("celebrate");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [sending, setSending] = useState(false);
  const [copied, setCopied] = useState(false);

  const portalUrl = portalSubdomain
    ? `https://${portalSubdomain}.${PORTAL_DOMAIN}`
    : null;

  async function handleInvite() {
    if (!email.trim()) return;
    setSending(true);
    try {
      const res = await fetch(`/api/clients/${clientId}/portal/users`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), name: name.trim() || undefined }),
      });
      if (!res.ok) {
        const data = await res.json();
        toast.error(data.error || "Einladung fehlgeschlagen");
        setSending(false);
        return;
      }
      setStep("done");
    } catch {
      toast.error("Einladung fehlgeschlagen");
    } finally {
      setSending(false);
    }
  }

  function handleCopyLink() {
    if (!portalUrl) return;
    navigator.clipboard.writeText(portalUrl);
    setCopied(true);
    toast.success("Portal-Link kopiert");
    setTimeout(() => setCopied(false), 2000);
  }

  function handleClose() {
    onOpenChange(false);
    setTimeout(() => {
      setStep("celebrate");
      setEmail("");
      setName("");
    }, 300);
  }

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-md" showCloseButton={step !== "done"}>
        {step === "celebrate" && (
          <div className="text-center animate-app-fade-in-up py-2">
            {/* Confetti checkmark */}
            <div className="relative mx-auto h-20 w-20">
              {confettiPieces.map((piece, i) => (
                <div
                  key={i}
                  className={`absolute left-1/2 top-1/2 h-2 w-2 rounded-full ${piece.color} animate-confetti`}
                  style={{
                    "--tx": piece.tx,
                    "--ty": piece.ty,
                    animationDelay: piece.delay,
                  } as React.CSSProperties}
                />
              ))}
              <div className="relative flex h-20 w-20 items-center justify-center rounded-full bg-gradient-to-br from-emerald-400 to-emerald-600 shadow-lg shadow-emerald-200/50">
                <svg viewBox="0 0 24 24" className="h-10 w-10">
                  <path
                    d="M5 13l4 4L19 7"
                    fill="none"
                    stroke="white"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="animate-draw-check"
                  />
                </svg>
              </div>
            </div>

            <DialogHeader className="mt-6 items-center">
              <DialogTitle className="text-[22px] font-bold tracking-tight">
                Strategie fertig!{" "}
                <Sparkles className="inline h-5 w-5 text-amber-400" />
              </DialogTitle>
            </DialogHeader>

            <p className="mt-2 text-[13px] text-slate-500 leading-relaxed max-w-sm mx-auto">
              Die Meta Ads Strategie für <strong className="text-slate-700">{clientName}</strong> ist
              fertig{CLIENT_PORTAL_ENABLED ? " — bereit zum Teilen mit deinem Kunden" : ""}.
            </p>

            {/* Portal benefits */}
            {CLIENT_PORTAL_ENABLED && (
              <div className="mt-6 space-y-2.5 text-left">
                <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider px-1">
                  Dein White-Label Kundenportal
                </p>
                {[
                  {
                    icon: Palette,
                    title: "100% dein Branding",
                    desc: "Logo, Farben und Schrift — dein Kunde sieht nur deine Marke",
                    color: "text-violet-500",
                    bg: "bg-violet-50",
                  },
                  {
                    icon: Globe,
                    title: "Eigene Portal-Domain",
                    desc: portalUrl || "Automatisch generiert für jeden Kunden",
                    color: "text-indigo-500",
                    bg: "bg-indigo-50",
                  },
                  {
                    icon: Shield,
                    title: "Professioneller Kundenzugang",
                    desc: "Strategie, Creatives, Kalender & Auswertung — alles an einem Ort",
                    color: "text-emerald-500",
                    bg: "bg-emerald-50",
                  },
                ].map((item, i) => (
                  <div
                    key={i}
                    className="flex items-start gap-3 rounded-xl border border-slate-100 bg-slate-50/50 px-3.5 py-2.5"
                  >
                    <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${item.bg}`}>
                      <item.icon className={`h-4 w-4 ${item.color}`} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[12px] font-semibold text-slate-800">{item.title}</p>
                      <p className="text-[11px] text-slate-400 leading-relaxed truncate">{item.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-6 flex gap-2">
              <Button
                variant="outline"
                onClick={handleClose}
                className="flex-1 h-11 rounded-xl text-[13px]"
              >
                {CLIENT_PORTAL_ENABLED ? "Später" : "Schließen"}
              </Button>
              {CLIENT_PORTAL_ENABLED && (
                <Button
                  onClick={() => setStep("invite")}
                  className="flex-1 h-11 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white hover:opacity-90 text-[13px] font-medium gap-2"
                >
                  Kunden einladen
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          </div>
        )}

        {step === "invite" && (
          <div className="animate-app-fade-in py-2">
            <DialogHeader>
              <DialogTitle className="text-[18px] font-bold tracking-tight">
                Kunden einladen
              </DialogTitle>
            </DialogHeader>

            <p className="mt-2 text-[13px] text-slate-500 leading-relaxed">
              Dein Kunde erhält eine E-Mail mit Zugang zum Portal.
              Dort kann er die Strategie einsehen, Creatives freigeben und den Fortschritt verfolgen.
            </p>

            {portalUrl && (
              <div className="mt-4 flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                <Globe className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                <span className="flex-1 text-[11px] text-slate-500 truncate font-mono">
                  {portalUrl}
                </span>
                <button
                  onClick={handleCopyLink}
                  className="shrink-0 text-slate-400 hover:text-slate-600 transition-colors"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            )}

            <div className="mt-4 space-y-3">
              <div>
                <label className="text-[12px] font-medium text-slate-700">
                  E-Mail-Adresse <span className="text-red-400">*</span>
                </label>
                <Input
                  type="email"
                  placeholder="kunde@firma.de"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1 rounded-lg"
                  autoFocus
                />
              </div>
              <div>
                <label className="text-[12px] font-medium text-slate-700">
                  Name <span className="text-slate-400">(optional)</span>
                </label>
                <Input
                  type="text"
                  placeholder="Max Mustermann"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="mt-1 rounded-lg"
                />
              </div>
            </div>

            <div className="mt-6 flex gap-2">
              <Button
                variant="outline"
                onClick={() => setStep("celebrate")}
                className="h-10 rounded-xl text-[13px]"
              >
                Zurück
              </Button>
              <Button
                onClick={handleInvite}
                disabled={!email.trim() || sending}
                className="flex-1 h-10 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white hover:opacity-90 text-[13px] font-medium gap-2"
              >
                {sending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                {sending ? "Wird gesendet..." : "Einladung senden"}
              </Button>
            </div>
          </div>
        )}

        {step === "done" && (
          <div className="text-center animate-app-fade-in-up py-4">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-50">
              <CheckCircle2 className="h-8 w-8 text-emerald-500" />
            </div>

            <DialogHeader className="mt-5 items-center">
              <DialogTitle className="text-[18px] font-bold tracking-tight">
                Einladung versendet!
              </DialogTitle>
            </DialogHeader>

            <p className="mt-2 text-[13px] text-slate-500 leading-relaxed max-w-xs mx-auto">
              <strong className="text-slate-700">{email}</strong> hat soeben eine E-Mail
              mit dem Zugang zum Portal erhalten.
            </p>

            <div className="mt-4 rounded-xl border border-emerald-100 bg-emerald-50/50 px-4 py-3 text-left">
              <p className="text-[12px] font-medium text-emerald-800">Was passiert jetzt?</p>
              <ul className="mt-1.5 space-y-1">
                {[
                  "Dein Kunde öffnet die E-Mail und klickt auf den Portal-Link",
                  "Er erstellt sein persönliches Passwort",
                  "Ab sofort hat er Zugriff auf Strategie, Creatives & mehr",
                ].map((text, i) => (
                  <li key={i} className="flex items-start gap-2 text-[11px] text-emerald-700">
                    <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-200/60 text-[9px] font-bold text-emerald-700">
                      {i + 1}
                    </span>
                    {text}
                  </li>
                ))}
              </ul>
            </div>

            <Button
              onClick={handleClose}
              className="mt-6 w-full h-11 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white hover:opacity-90 text-[13px] font-medium"
            >
              Weiter arbeiten
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
