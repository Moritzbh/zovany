"use client";

import { Button } from "@/components/ui/button";
import {
  Brain,
  TrendingUp,
  RefreshCw,
  Users,
  Globe,
  Server,
  Sparkles,
  ArrowRight,
} from "lucide-react";
import { CLIENT_PORTAL_ENABLED } from "@/config/features";

const features = [
  {
    icon: Globe,
    title: "Automatische Website-Analyse",
    desc: "Die Plattform analysiert die Website deines Kunden und erstellt automatisch einen Brand Styleguide.",
    iconBg: "bg-blue-50",
    iconColor: "text-blue-600",
    borderColor: "border-blue-200",
  },
  {
    icon: Brain,
    title: "Dediziertes Client Brain",
    desc: "Jeder Kunde bekommt ein eigenes AI-Gedächtnis — lernt aus Kampagnen, Creatives und Performance.",
    iconBg: "bg-indigo-50",
    iconColor: "text-indigo-600",
    borderColor: "border-indigo-200",
  },
  {
    icon: Server,
    title: "Zentrale KI-Infrastruktur",
    desc: "Alle KI-Dienste laufen über Zovany. Keine eigenen API-Keys, keine Extra-Kosten.",
    iconBg: "bg-violet-50",
    iconColor: "text-violet-600",
    borderColor: "border-violet-200",
  },
  {
    icon: TrendingUp,
    title: "Marken- & Trendanalyse",
    desc: "Automatische Recherche von Branchentrends, Hooks und Marktbewegungen.",
    iconBg: "bg-emerald-50",
    iconColor: "text-emerald-600",
    borderColor: "border-emerald-200",
  },
  {
    icon: RefreshCw,
    title: "Selbstlernender Creative-Cycle",
    desc: "Performance-Feedback fließt in jede neue Generation ein. Das System wird besser.",
    iconBg: "bg-amber-50",
    iconColor: "text-amber-600",
    borderColor: "border-amber-200",
  },
  {
    icon: Users,
    title: "Whitelabel-Kundenportal",
    desc: "Eigenes Portal für jeden Kunden — gebranded mit deiner Agentur-CI.",
    iconBg: "bg-rose-50",
    iconColor: "text-rose-600",
    borderColor: "border-rose-200",
  },
];

interface Props {
  onNext: () => void;
  userName?: string;
}

export function StepWelcome({ onNext, userName }: Props) {
  return (
    <div className="text-center animate-app-fade-in-up">
      {/* Large gradient icon with pulsing ring */}
      <div className="relative mx-auto h-20 w-20">
        <div className="absolute -inset-3 rounded-full bg-indigo-100/50 animate-pulse" />
        <div className="relative flex h-20 w-20 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-violet-600 shadow-lg shadow-indigo-200/50">
          <Sparkles className="h-10 w-10 text-white" />
        </div>
      </div>

      <h1 className="mt-6 text-[32px] font-bold tracking-tight text-slate-900">
        {userName ? `Willkommen, ${userName}` : "Willkommen bei Zovany"}
      </h1>
      <p className="mt-2 text-[14px] text-slate-500 max-w-md mx-auto">
        Richte deine Agentur ein, um loszulegen. Das dauert nur wenige Minuten.
      </p>

      <div className="mt-10 grid gap-3 sm:grid-cols-2 text-left">
        {features.filter((f) => CLIENT_PORTAL_ENABLED || f.title !== "Whitelabel-Kundenportal").map((f, i) => (
          <div
            key={i}
            className={`surface-elevated rounded-xl border-l-2 ${f.borderColor} p-5 app-card-hover animate-app-fade-in-up app-stagger-${i + 1}`}
          >
            <div
              className={`flex h-9 w-9 items-center justify-center rounded-xl ${f.iconBg}`}
            >
              <f.icon className={`h-[18px] w-[18px] ${f.iconColor}`} />
            </div>
            <h3 className="mt-3 text-[13px] font-semibold text-slate-900">
              {f.title}
            </h3>
            <p className="mt-1 text-[12px] leading-relaxed text-slate-500">
              {f.desc}
            </p>
          </div>
        ))}
      </div>

      <Button
        onClick={onNext}
        className="mt-10 h-11 w-full rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-sm shadow-indigo-200/50 hover:shadow-md transition-all text-[14px] font-medium gap-2"
      >
        Einrichtung starten
        <ArrowRight className="h-4 w-4" />
      </Button>
    </div>
  );
}
