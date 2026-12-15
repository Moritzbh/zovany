"use client";

import Link from "next/link";
import { AlertTriangle, ArrowRight, Info, AlertCircle, XCircle } from "lucide-react";

interface CreditWarningProps {
  balanceCents: number;
  monthlyCredits: number;
  plan: string;
}

type WarningLevel = "info" | "attention" | "urgent" | "blocked";

function getWarningLevel(balanceCents: number, monthlyCredits: number): WarningLevel | null {
  if (balanceCents <= 0) return "blocked";

  const percentUsed = ((monthlyCredits - balanceCents) / monthlyCredits) * 100;

  if (percentUsed >= 95) return "urgent";
  if (percentUsed >= 80) return "attention";
  if (percentUsed >= 50) return "info";
  return null;
}

const warningConfig: Record<WarningLevel, {
  icon: typeof Info;
  containerClass: string;
  iconClass: string;
  titleClass: string;
  textClass: string;
  linkClass: string;
  title: string;
  message: string;
  linkText: string;
}> = {
  info: {
    icon: Info,
    containerClass: "border-blue-100 bg-blue-50",
    iconClass: "text-blue-400",
    titleClass: "text-blue-700",
    textClass: "text-blue-500",
    linkClass: "text-blue-600 hover:text-blue-700",
    title: "Credits-Hinweis",
    message: "Tipp: Über 50% deiner Credits verbraucht. Erwäge ein Upgrade.",
    linkText: "Credits aufstocken",
  },
  attention: {
    icon: AlertTriangle,
    containerClass: "border-amber-200 bg-amber-50",
    iconClass: "text-amber-500",
    titleClass: "text-amber-700",
    textClass: "text-amber-600",
    linkClass: "text-amber-700 hover:text-amber-800",
    title: "Credits werden knapp",
    message: "Achtung: 80% deiner Credits verbraucht. Jetzt aufstocken.",
    linkText: "Jetzt aufstocken",
  },
  urgent: {
    icon: AlertCircle,
    containerClass: "border-red-200 bg-red-50",
    iconClass: "text-red-500",
    titleClass: "text-red-700",
    textClass: "text-red-600",
    linkClass: "text-red-700 hover:text-red-800",
    title: "Kaum noch Credits",
    message: "Dringend: Nur noch wenige Credits übrig. Sofort aufladen!",
    linkText: "Sofort aufladen",
  },
  blocked: {
    icon: XCircle,
    containerClass: "border-red-300 bg-red-50",
    iconClass: "text-red-600",
    titleClass: "text-red-800",
    textClass: "text-red-700",
    linkClass: "text-red-800 hover:text-red-900",
    title: "Keine Credits mehr",
    message: "Upgrade deinen Plan oder kaufe zusätzliche Credits, um KI-Features weiter zu nutzen.",
    linkText: "Plan upgraden",
  },
};

export function CreditWarning({ balanceCents, monthlyCredits, plan }: CreditWarningProps) {
  // Don't show for FREE plan (they have a different paywall)
  if (plan === "FREE" || monthlyCredits <= 0) return null;

  const level = getWarningLevel(balanceCents, monthlyCredits);
  if (!level) return null;

  const config = warningConfig[level];
  const IconComponent = config.icon;
  const creditsLeft = Math.max(0, balanceCents);

  return (
    <div className={`rounded-xl border px-4 py-3 ${config.containerClass}`}>
      <div className="flex items-start gap-3">
        <IconComponent className={`h-4 w-4 mt-0.5 shrink-0 ${config.iconClass}`} />
        <div className="flex-1 min-w-0">
          <p className={`text-[13px] font-semibold ${config.titleClass}`}>
            {config.title}
          </p>
          <p className={`mt-0.5 text-[12px] ${config.textClass}`}>
            {level === "blocked"
              ? config.message
              : `${config.message} (${creditsLeft.toLocaleString("de-DE")} von ${monthlyCredits.toLocaleString("de-DE")} Credits übrig)`}
          </p>
          <Link
            href="/pricing"
            className={`mt-2 inline-flex items-center gap-1 text-[12px] font-semibold transition-colors ${config.linkClass}`}
          >
            {config.linkText}
            <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
      </div>
    </div>
  );
}
