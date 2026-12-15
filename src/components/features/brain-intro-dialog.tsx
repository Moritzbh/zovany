"use client";

import { useState } from "react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  Brain,
  Check,
  Sparkles,
  Calendar,
  Image as ImageIcon,
  ArrowRight,
} from "lucide-react";
import type { BrainSummary, DataSourceUsed } from "@/types";

interface BrainIntroDialogProps {
  open: boolean;
  onComplete: () => void;
  clientName: string;
  brainSummary?: BrainSummary;
  dataSourcesUsed?: DataSourceUsed[];
  isLoading?: boolean;
}

export function BrainIntroDialog({
  open,
  onComplete,
  clientName,
  brainSummary,
  dataSourcesUsed,
  isLoading,
}: BrainIntroDialogProps) {
  const [step, setStep] = useState(0);
  const [isTransitioning, setIsTransitioning] = useState(false);

  const goToStep = (next: number) => {
    if (isTransitioning) return;
    setIsTransitioning(true);
    setTimeout(() => {
      setStep(next);
      setTimeout(() => setIsTransitioning(false), 50);
    }, 200);
  };

  const handleComplete = () => {
    onComplete();
    // Reset for next open
    setTimeout(() => setStep(0), 300);
  };

  const transitionClasses = isTransitioning
    ? "opacity-0 translate-y-3"
    : "opacity-100 translate-y-0";

  const processSteps = [
    {
      label: "Vorschlag",
      description: "Das Brain empfiehlt Creative-Anzahl und Formate",
      icon: Sparkles,
    },
    {
      label: "Startdatum",
      description: "Du wählst den Starttermin",
      icon: Calendar,
    },
    {
      label: "Generierung",
      description: "KI erstellt Texte, Bilder und Hooks",
      icon: ImageIcon,
    },
    {
      label: "Review",
      description: "Du prüfst und genehmigst jeden Creative",
      icon: Check,
    },
  ];

  return (
    <Dialog open={open}>
      <DialogContent className="sm:max-w-lg" showCloseButton={false}>
        <div
          className={`flex flex-col items-center transition-all duration-300 ease-out ${transitionClasses}`}
        >
          {/* Step 1 — Greeting */}
          {step === 0 && (
            <div className="flex flex-col items-center px-2 py-4">
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-indigo-600">
                <Brain className="h-8 w-8 text-white" />
              </div>
              <h2 className="mt-6 text-center text-xl font-semibold tracking-tight">
                Hi, ich bin das Client Brain
              </h2>
              <p className="mt-2 text-center text-sm text-muted-foreground">
                Ich wurde speziell für {clientName} trainiert und habe alle
                verfügbaren Daten analysiert.
              </p>
              <p className="mt-4 text-center text-sm text-muted-foreground leading-relaxed">
                Basierend auf Styleguide, Marktanalyse, Wettbewerbern und
                hochgeladenen Dokumenten erstelle ich gezielte
                Creative-Vorschläge.
              </p>
              <Button
                onClick={() => goToStep(1)}
                className="mt-8 rounded-xl bg-indigo-600 hover:bg-indigo-700"
              >
                Weiter
                <ArrowRight className="ml-1.5 h-4 w-4" />
              </Button>
            </div>
          )}

          {/* Step 2 — What the Brain knows */}
          {step === 1 && (
            <div className="flex w-full flex-col items-center px-2 py-4">
              <h2 className="text-center text-xl font-semibold tracking-tight">
                Das weiß ich über deinen Kunden
              </h2>

              {isLoading ? (
                <div className="mt-6 w-full space-y-3">
                  <div className="h-4 w-full animate-pulse rounded bg-slate-200" />
                  <div className="h-4 w-4/5 animate-pulse rounded bg-slate-200" />
                  <div className="h-4 w-3/5 animate-pulse rounded bg-slate-200" />
                </div>
              ) : !brainSummary ? (
                <div className="mt-6 w-full space-y-3">
                  <div className="flex items-start gap-2">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-600" />
                    <span className="text-xs text-muted-foreground">Website gecrawlt und Markenidentität erfasst</span>
                  </div>
                  <div className="flex items-start gap-2">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-600" />
                    <span className="text-xs text-muted-foreground">Styleguide und Tone of Voice analysiert</span>
                  </div>
                  <div className="flex items-start gap-2">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-600" />
                    <span className="text-xs text-muted-foreground">Wettbewerber und Marktumfeld recherchiert</span>
                  </div>
                  <div className="flex items-start gap-2">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-600" />
                    <span className="text-xs text-muted-foreground">Bereit für datenbasierte Creative-Vorschläge</span>
                  </div>
                </div>
              ) : (
                <>
                  {/* Summary cards */}
                  <div className="mt-6 grid w-full grid-cols-3 gap-2">
                    <div className="rounded-xl border border-border/60 bg-muted/30 px-3 py-3">
                      <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                        Persönlichkeit
                      </p>
                      <p className="mt-1 text-xs font-medium leading-snug">
                        {brainSummary.brandPersonality}
                      </p>
                    </div>
                    <div className="rounded-xl border border-border/60 bg-muted/30 px-3 py-3">
                      <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                        Zielgruppe
                      </p>
                      <p className="mt-1 text-xs font-medium leading-snug">
                        {brainSummary.targetAudience}
                      </p>
                    </div>
                    <div className="rounded-xl border border-border/60 bg-muted/30 px-3 py-3">
                      <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                        Marktposition
                      </p>
                      <p className="mt-1 text-xs font-medium leading-snug">
                        {brainSummary.marketPosition}
                      </p>
                    </div>
                  </div>

                  {/* Key insights */}
                  {brainSummary.keyInsights.length > 0 && (
                    <div className="mt-4 w-full space-y-2">
                      {brainSummary.keyInsights.map((insight, i) => (
                        <div key={i} className="flex items-start gap-2">
                          <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-600" />
                          <span className="text-xs text-muted-foreground leading-relaxed">
                            {insight}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}

              {/* Data sources */}
              {dataSourcesUsed && dataSourcesUsed.length > 0 && (
                <div className="mt-5 flex w-full flex-wrap gap-1.5">
                  {dataSourcesUsed.map((ds) => (
                    <span
                      key={ds.name}
                      className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                        ds.available
                          ? "border-indigo-200 bg-indigo-50 text-indigo-700"
                          : "border-slate-200 bg-slate-50 text-slate-400 line-through"
                      }`}
                    >
                      {ds.name}
                    </span>
                  ))}
                </div>
              )}

              <Button
                onClick={() => goToStep(2)}
                className="mt-8 rounded-xl bg-indigo-600 hover:bg-indigo-700"
              >
                Weiter
                <ArrowRight className="ml-1.5 h-4 w-4" />
              </Button>
            </div>
          )}

          {/* Step 3 — What happens next */}
          {step === 2 && (
            <div className="flex w-full flex-col items-center px-2 py-4">
              <h2 className="text-center text-xl font-semibold tracking-tight">
                So geht&apos;s weiter
              </h2>

              <div className="mt-6 w-full space-y-4">
                {processSteps.map((s, i) => (
                  <div key={i} className="flex items-start gap-3">
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-xs font-semibold text-white">
                      {i + 1}
                    </div>
                    <div>
                      <p className="text-sm font-medium">{s.label}</p>
                      <p className="text-xs text-muted-foreground">
                        {s.description}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              <p className="mt-5 text-center text-xs text-muted-foreground">
                Du kannst alles jederzeit anpassen.
              </p>

              <Button
                onClick={handleComplete}
                className="mt-6 rounded-xl bg-orange-500 hover:bg-orange-600"
              >
                Los geht&apos;s
                <ArrowRight className="ml-1.5 h-4 w-4" />
              </Button>

              <button
                onClick={handleComplete}
                className="mt-3 text-xs text-slate-400 transition-colors hover:text-slate-600"
              >
                Überspringen
              </button>
            </div>
          )}
        </div>

        {/* Step indicator dots */}
        <div className="flex items-center justify-center gap-2 pb-2">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className={`h-2 w-2 rounded-full transition-all duration-300 ${
                step === i ? "bg-indigo-600" : "bg-slate-200"
              }`}
            />
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
