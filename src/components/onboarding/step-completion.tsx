"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  Loader2,
  Rocket,
  Users,
  Sparkles,
  BarChart3,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  Globe,
  Palette,
  FileText,
  AlertCircle,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { START_PFAD } from "@/components/onboarding/tour-definitions";

interface FileData {
  name: string;
  data: string;
  mimeType: string;
}

interface AgencyData {
  logo: FileData[];
  website: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  brandFont: string;
}

interface Props {
  onComplete: () => Promise<void>;
  onBack: () => void;
  agencyData: AgencyData;
  documentCount: number;
  saving: boolean;
  saveError: string | null;
}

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

export function StepCompletion({
  onComplete,
  onBack,
  agencyData,
  documentCount,
  saving,
  saveError,
}: Props) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function handleComplete() {
    setLoading(true);
    try {
      await onComplete();
      toast.success("Onboarding abgeschlossen!");
      router.push(START_PFAD);
    } catch {
      // Error is handled by parent via saveError prop
      setLoading(false);
    }
  }

  const nextSteps = [
    {
      icon: Users,
      label: "Kunden importieren",
      desc: "Website analysieren lassen",
      iconBg: "bg-indigo-50",
      iconColor: "text-indigo-600",
    },
    {
      icon: Sparkles,
      label: "Strategie erstellen",
      desc: "KI-gestützte Kampagnenplanung",
      iconBg: "bg-violet-50",
      iconColor: "text-violet-600",
    },
    {
      icon: BarChart3,
      label: "Creatives generieren",
      desc: "Automatisch nach Strategie",
      iconBg: "bg-emerald-50",
      iconColor: "text-emerald-600",
    },
  ];

  // Summary items
  const summaryItems = [
    {
      icon: Globe,
      label: "Website",
      value: agencyData.website || "Nicht angegeben",
      completed: !!agencyData.website,
    },
    {
      icon: Palette,
      label: "Brand Colors",
      value: "Konfiguriert",
      completed: true,
      colors: [agencyData.primaryColor, agencyData.secondaryColor, agencyData.accentColor],
    },
    {
      icon: FileText,
      label: "Dokumente",
      value:
        documentCount > 0
          ? `${documentCount} ${documentCount === 1 ? "Datei" : "Dateien"}`
          : "Keine hochgeladen",
      completed: documentCount > 0,
    },
  ];

  return (
    <div className="text-center animate-app-fade-in-up">
      {/* Animated checkmark with confetti */}
      <div className="relative mx-auto h-20 w-20">
        {/* Confetti pieces */}
        {confettiPieces.map((piece, i) => (
          <div
            key={i}
            className={`absolute left-1/2 top-1/2 h-2 w-2 rounded-full ${piece.color} animate-confetti`}
            style={
              {
                "--tx": piece.tx,
                "--ty": piece.ty,
                animationDelay: piece.delay,
              } as React.CSSProperties
            }
          />
        ))}

        {/* Checkmark circle */}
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

      <h2 className="mt-6 text-[26px] font-bold tracking-tight text-slate-900">
        Alles eingerichtet!{" "}
        <Sparkles className="inline h-5 w-5 text-amber-400" />
      </h2>
      <p className="mt-2 text-[14px] text-slate-500 max-w-sm mx-auto">
        Deine Agentur ist bereit. Hier ist eine Zusammenfassung.
      </p>

      {/* Summary card */}
      <div className="mt-8 surface-elevated rounded-xl p-5 text-left">
        <p className="text-[11px] font-medium text-slate-400 uppercase tracking-wider mb-4">
          Zusammenfassung
        </p>
        <div className="space-y-3">
          {summaryItems.map((item, i) => (
            <div
              key={i}
              className="flex items-center gap-3 rounded-lg border border-slate-100 px-3 py-2.5"
            >
              <div
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                  item.completed ? "bg-emerald-50" : "bg-slate-50"
                }`}
              >
                <item.icon
                  className={`h-4 w-4 ${
                    item.completed ? "text-emerald-500" : "text-slate-400"
                  }`}
                />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[12px] font-medium text-slate-700">
                  {item.label}
                </p>
                {item.colors ? (
                  <div className="flex items-center gap-1.5 mt-0.5">
                    {item.colors.map((c, ci) => (
                      <div
                        key={ci}
                        className="h-4 w-4 rounded-full border border-slate-200"
                        style={{ backgroundColor: c }}
                      />
                    ))}
                    <span className="text-[11px] text-slate-400 ml-1">
                      {agencyData.brandFont}
                    </span>
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-400 truncate">
                    {item.value}
                  </p>
                )}
              </div>
              <CheckCircle2
                className={`h-4 w-4 shrink-0 ${
                  item.completed ? "text-emerald-400" : "text-slate-200"
                }`}
              />
            </div>
          ))}
        </div>
      </div>

      {/* Next steps */}
      <p className="mt-8 text-[11px] font-medium text-slate-400 uppercase tracking-wider">
        Nächste Schritte
      </p>
      <div className="mt-3 grid grid-cols-3 gap-3 text-left">
        {nextSteps.map((step, i) => (
          <div
            key={i}
            className={`relative surface-elevated rounded-xl p-4 app-card-hover animate-app-fade-in-up app-stagger-${i + 1}`}
          >
            {/* Numbered badge */}
            <div className="absolute -top-2 -left-2 flex h-6 w-6 items-center justify-center rounded-full bg-indigo-600 text-[11px] font-bold text-white shadow-sm">
              {i + 1}
            </div>

            <div
              className={`flex h-9 w-9 items-center justify-center rounded-xl ${step.iconBg}`}
            >
              <step.icon
                className={`h-[18px] w-[18px] ${step.iconColor}`}
              />
            </div>
            <div className="mt-3 text-[13px] font-semibold text-slate-900">
              {step.label}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              {step.desc}
            </div>

            {/* Arrow icon bottom-right */}
            <ArrowRight className="absolute bottom-3 right-3 h-3.5 w-3.5 text-slate-300" />
          </div>
        ))}
      </div>

      {/* Error message */}
      {saveError && (
        <div className="mt-6 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-left">
          <AlertCircle className="h-4 w-4 text-red-500 shrink-0" />
          <div className="flex-1">
            <p className="text-[13px] font-medium text-red-700">
              Fehler beim Speichern
            </p>
            <p className="text-[12px] text-red-500 mt-0.5">{saveError}</p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={handleComplete}
            disabled={loading || saving}
            className="shrink-0 gap-1.5 border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Erneut versuchen
          </Button>
        </div>
      )}

      {/* Action buttons */}
      <div className="mt-8 flex gap-3">
        <Button
          variant="outline"
          onClick={onBack}
          disabled={loading || saving}
          className="gap-2 rounded-xl h-11"
        >
          <ArrowLeft className="h-4 w-4" />
          Zurück
        </Button>
        <Button
          onClick={handleComplete}
          disabled={loading || saving}
          className="flex-1 h-11 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white hover:opacity-90 transition-all animate-pulse-glow text-[14px] font-medium gap-2"
        >
          {loading || saving ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Rocket className="h-4 w-4" />
          )}
          {loading || saving ? "Wird gespeichert..." : "Zum Dashboard"}
        </Button>
      </div>
    </div>
  );
}
