"use client";

import { useRouter } from "next/navigation";
import { ShieldAlert, ArrowRight, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";

interface PaywallModalProps {
  open: boolean;
  onClose: () => void;
  plan: string;
  nextResetAt?: string | null;
}

export function PaywallModal({ open, onClose, plan, nextResetAt }: PaywallModalProps) {
  const router = useRouter();

  if (!open) return null;

  const isFree = plan === "FREE";
  const resetDate = nextResetAt ? new Date(nextResetAt) : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/40 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Modal */}
      <div className="relative w-full max-w-md mx-4 rounded-2xl border border-slate-200 bg-white p-8 shadow-xl animate-app-fade-in">
        {/* Icon */}
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-red-50 mx-auto mb-5">
          <ShieldAlert className="h-7 w-7 text-red-500" />
        </div>

        {/* Content */}
        <div className="text-center">
          <h2 className="text-[20px] font-bold text-slate-900">
            Keine Credits mehr
          </h2>
          <p className="mt-2 text-[14px] text-slate-500 leading-relaxed">
            {isFree
              ? "Im Free-Plan sind keine KI-Credits enthalten. Upgrade auf einen kostenpflichtigen Plan, um KI-Features zu nutzen."
              : "Dein monatliches Credit-Kontingent ist aufgebraucht. Upgrade deinen Plan für mehr Credits oder warte auf das monatliche Reset."}
          </p>

          {/* Reset info */}
          {!isFree && resetDate && (
            <div className="mt-4 flex items-center justify-center gap-2 rounded-lg bg-slate-50 px-4 py-2.5">
              <Clock className="h-4 w-4 text-slate-400" />
              <span className="text-[13px] text-slate-600">
                Credits werden am{" "}
                <span className="font-semibold text-slate-800">
                  {resetDate.toLocaleDateString("de-DE", {
                    day: "2-digit",
                    month: "long",
                    year: "numeric",
                  })}
                </span>{" "}
                zurückgesetzt
              </span>
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="mt-6 space-y-3">
          <Button
            className="w-full rounded-xl h-11 text-[13px] font-medium bg-indigo-600 hover:bg-indigo-700 text-white"
            onClick={() => {
              onClose();
              router.push("/pricing");
            }}
          >
            Plan upgraden
            <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
          </Button>

          {!isFree && (
            <Button
              variant="outline"
              className="w-full rounded-xl h-11 text-[13px] font-medium"
              onClick={onClose}
            >
              Auf Reset warten
            </Button>
          )}

          {isFree && (
            <Button
              variant="ghost"
              className="w-full rounded-xl h-11 text-[13px] text-slate-400"
              onClick={onClose}
            >
              Später
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
