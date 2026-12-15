"use client";

import { Button } from "@/components/ui/button";
import {
  BarChart3,
  Zap,
  LineChart,
  ArrowLeft,
  ArrowRight,
  ExternalLink,
  Info,
} from "lucide-react";

interface StepMetaInfoProps {
  onNext: () => void;
  onBack: () => void;
}

const benefits = [
  {
    icon: BarChart3,
    title: "Performance-Daten",
    desc: "Zugriff auf echte Kampagnen-Metriken deiner Kunden",
  },
  {
    icon: Zap,
    title: "Automatische Kampagnen",
    desc: "KI erstellt und optimiert Anzeigen direkt über Meta",
  },
  {
    icon: LineChart,
    title: "Live-Reporting",
    desc: "Echtzeit-Auswertungen für dich und deine Kunden",
  },
];

export function StepMetaInfo({ onNext, onBack }: StepMetaInfoProps) {
  return (
    <div className="text-center animate-app-fade-in-up">
      {/* Meta icon */}
      <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-500 to-blue-600 shadow-lg shadow-blue-200/50">
        <svg
          viewBox="0 0 24 24"
          className="h-8 w-8 text-white"
          fill="currentColor"
        >
          <path d="M12 2.04c-5.5 0-10 4.49-10 10.02 0 5 3.66 9.15 8.44 9.9v-7H7.9v-2.9h2.54V9.85c0-2.51 1.49-3.89 3.78-3.89 1.09 0 2.23.19 2.23.19v2.47h-1.26c-1.24 0-1.63.77-1.63 1.56v1.88h2.78l-.45 2.9h-2.33v7a10 10 0 0 0 8.44-9.9c0-5.53-4.5-10.02-10-10.02z" />
        </svg>
      </div>

      <h2 className="mt-6 text-[26px] font-bold tracking-tight text-slate-900">
        Meta-Integration
      </h2>
      <p className="mt-2 text-[14px] text-slate-500 max-w-md mx-auto">
        Verbinde Meta, um Kampagnen automatisch zu schalten und Performance-Daten
        zu nutzen.
      </p>

      {/* Benefit cards */}
      <div className="mt-10 grid grid-cols-3 gap-3 text-left">
        {benefits.map((b, i) => (
          <div
            key={i}
            className={`surface-elevated rounded-xl p-4 animate-app-fade-in-up app-stagger-${i + 1}`}
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50">
              <b.icon className="h-[18px] w-[18px] text-blue-600" />
            </div>
            <h3 className="mt-3 text-[13px] font-semibold text-slate-900">
              {b.title}
            </h3>
            <p className="mt-1 text-[12px] leading-relaxed text-slate-500">
              {b.desc}
            </p>
          </div>
        ))}
      </div>

      {/* Meta connect CTA */}
      <div className="mt-8 surface-elevated rounded-xl p-5 text-left">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50">
            <Info className="h-[18px] w-[18px] text-blue-600" />
          </div>
          <div className="flex-1">
            <p className="text-[13px] font-semibold text-slate-900">
              Meta wird pro Kunde verbunden
            </p>
            <p className="mt-1 text-[12px] text-slate-500 leading-relaxed">
              Die Meta-Verbindung erfolgt beim Kunden-Onboarding — dort verbindest du den
              jeweiligen Ad Account direkt mit dem Kunden. So bleibt alles sauber getrennt.
            </p>
            <a
              href="https://developers.facebook.com/docs/marketing-apis/"
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-flex items-center gap-1.5 text-[12px] font-medium text-blue-600 hover:text-blue-700 transition-colors"
            >
              Mehr über die Meta Marketing API
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>
      </div>

      {/* Navigation */}
      <div className="mt-10 flex gap-3">
        <Button
          variant="outline"
          onClick={onBack}
          className="gap-2 rounded-xl h-11"
        >
          <ArrowLeft className="h-4 w-4" />
          Zurück
        </Button>
        <Button
          onClick={onNext}
          className="flex-1 gap-2 rounded-xl h-11 bg-gradient-to-r from-indigo-600 to-violet-600 text-white hover:opacity-90 transition-opacity"
        >
          Weiter
          <ArrowRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
