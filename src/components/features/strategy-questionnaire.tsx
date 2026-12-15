"use client";

import { useState, useCallback, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  ArrowRight,
  ArrowLeft,
  Loader2,
  Target,
  DollarSign,
  Lightbulb,
  Upload,
  AlertCircle,
  BarChart3,
  Wallet,
} from "lucide-react";
import { useRouter } from "next/navigation";

interface StrategyQuestionnaireProps {
  clientId: string;
  onComplete: () => void;
}

// ── Goal definitions ──

const GOALS = [
  { value: "lead_generation", label: "Leads generieren", icon: "🧲" },
  { value: "brand_awareness", label: "Brand Awareness", icon: "🎯" },
  { value: "revenue", label: "Umsatz steigern", icon: "📈" },
  { value: "engagement", label: "Engagement", icon: "💬" },
  { value: "other", label: "Anderes", icon: "✨" },
];

// ── Dynamic follow-up questions per goal ──

interface FollowUpOption {
  value: string;
  label: string;
}

interface FollowUpConfig {
  primaryQuestion: string;
  primaryOptions: FollowUpOption[];
  numericQuestion: string;
  numericSubtitle: string;
  numericPlaceholder: string;
}

const FOLLOW_UPS: Record<string, FollowUpConfig> = {
  lead_generation: {
    primaryQuestion: "Welche Art von Leads möchtest du generieren?",
    primaryOptions: [
      { value: "kontaktanfragen", label: "Kontaktanfragen" },
      { value: "terminbuchungen", label: "Terminbuchungen" },
      { value: "newsletter", label: "Newsletter-Anmeldungen" },
      { value: "downloads", label: "Downloads (E-Book, Whitepaper)" },
      { value: "andere", label: "Andere" },
    ],
    numericQuestion: "Wie viele Leads pro Monat?",
    numericSubtitle: "Gib dein Wunschziel an — das hilft bei der Budgetplanung",
    numericPlaceholder: "z.B. 50",
  },
  brand_awareness: {
    primaryQuestion: "Was willst du damit erreichen?",
    primaryOptions: [
      { value: "reichweite", label: "Mehr Reichweite" },
      { value: "markenbekanntheit", label: "Markenbekanntheit steigern" },
      { value: "community", label: "Community aufbauen" },
      { value: "follower", label: "Follower-Wachstum" },
      { value: "andere", label: "Andere" },
    ],
    numericQuestion: "Hast du ein konkretes Ziel?",
    numericSubtitle: "z.B. Impressions, Reichweite oder Follower pro Monat",
    numericPlaceholder: "z.B. 10.000 Impressions pro Monat",
  },
  revenue: {
    primaryQuestion: "Wie verkaufst du?",
    primaryOptions: [
      { value: "online_shop", label: "Online-Shop" },
      { value: "dienstleistung", label: "Dienstleistung" },
      { value: "beratung", label: "Beratung / Coaching" },
      { value: "physisch", label: "Physischer Laden" },
      { value: "andere", label: "Andere" },
    ],
    numericQuestion: "Wie viel Umsatz pro Monat?",
    numericSubtitle: "Dein Wunsch-Umsatzziel hilft bei der ROAS-Berechnung",
    numericPlaceholder: "z.B. 10.000€",
  },
  engagement: {
    primaryQuestion: "Welche Art von Engagement?",
    primaryOptions: [
      { value: "kommentare", label: "Kommentare & Diskussionen" },
      { value: "shares", label: "Shares & Empfehlungen" },
      { value: "saves", label: "Saves & Merkliste" },
      { value: "dms", label: "DMs & Direktnachrichten" },
      { value: "andere", label: "Andere" },
    ],
    numericQuestion: "Hast du ein konkretes Ziel?",
    numericSubtitle: "z.B. Engagement Rate oder Anzahl Interaktionen",
    numericPlaceholder: "z.B. 5% Engagement Rate",
  },
};

// ── Budget chips ──

const BUDGET_CHIPS = [500, 1000, 2500, 5000, 10000];

// ── Form data ──

interface FormData {
  goal: string;
  customGoal: string;
  objectiveDetailPrimary: string;
  numericGoal: string;
  budget: number | null;
  additionalInfo: string;
}

// Steps: 0=Goal, 1=Follow-up detail, 2=Numeric goal, 3=Budget, 4=Additional Info
// For "other": skip steps 1+2 → 0, 3, 4
const TOTAL_STEPS = 5;

export function StrategyQuestionnaire({
  clientId,
  onComplete,
}: StrategyQuestionnaireProps) {
  const router = useRouter();
  const [currentStep, setCurrentStep] = useState(0);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);

  const [formData, setFormData] = useState<FormData>({
    goal: "",
    customGoal: "",
    objectiveDetailPrimary: "",
    numericGoal: "",
    budget: null,
    additionalInfo: "",
  });

  // For "other" goal, skip follow-up steps 1+2
  const hasFollowUp = formData.goal !== "" && formData.goal !== "other";

  // Visible steps count (for progress dots)
  const getTotalVisibleSteps = () => (hasFollowUp ? TOTAL_STEPS : TOTAL_STEPS - 2);

  // Map visible step index for dots
  const getVisibleStepIndex = (): number => {
    if (!hasFollowUp) {
      if (currentStep === 0) return 0;
      if (currentStep >= 3) return currentStep - 2;
    }
    return currentStep;
  };

  const animateStep = useCallback(
    (next: number) => {
      if (isTransitioning) return;
      setIsTransitioning(true);
      setTimeout(() => {
        setCurrentStep(next);
        setTimeout(() => setIsTransitioning(false), 50);
      }, 200);
    },
    [isTransitioning]
  );

  const goNext = useCallback(() => {
    if (currentStep === 0 && !hasFollowUp) {
      // Skip follow-up steps for "other" → jump to budget (step 3)
      animateStep(3);
    } else if (currentStep < TOTAL_STEPS - 1) {
      animateStep(currentStep + 1);
    }
  }, [currentStep, hasFollowUp, animateStep]);

  const goBack = useCallback(() => {
    if (currentStep === 3 && !hasFollowUp) {
      // Skip back over follow-up steps for "other"
      animateStep(0);
    } else if (currentStep > 0) {
      animateStep(currentStep - 1);
    }
  }, [currentStep, hasFollowUp, animateStep]);

  const handleSubmit = async () => {
    setIsSubmitting(true);
    setError(null);

    try {
      const goalLabel =
        formData.goal === "other"
          ? formData.customGoal
          : GOALS.find((g) => g.value === formData.goal)?.label || formData.goal;

      const response = await fetch("/api/ai/strategy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientId,
          userInputs: {
            goal: goalLabel,
            goalKey: formData.goal,
            budget: formData.budget,
            objectiveDetailPrimary: formData.objectiveDetailPrimary || undefined,
            numericGoal: formData.numericGoal || undefined,
            additionalInfo: formData.additionalInfo || undefined,
            platforms: ["Instagram", "Facebook"],
            targetAudience: "Automatisch aus Analyse",
          },
        }),
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        if (errData.code === "INSUFFICIENT_BALANCE" || response.status === 402) {
          setError("INSUFFICIENT_BALANCE");
          return;
        }
        throw new Error(errData.error || "Strategie konnte nicht erstellt werden.");
      }

      onComplete();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Ein unerwarteter Fehler ist aufgetreten."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleFileDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const files = Array.from(e.dataTransfer.files);
    setSelectedFiles((prev) => [...prev, ...files]);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const files = Array.from(e.target.files);
      setSelectedFiles((prev) => [...prev, ...files]);
    }
  };

  const removeFile = (index: number) => {
    setSelectedFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const canAdvance = (): boolean => {
    switch (currentStep) {
      case 0: // Goal
        return (
          formData.goal !== "" &&
          (formData.goal !== "other" || formData.customGoal.trim() !== "")
        );
      case 1: // Follow-up detail — primary selection required
        return formData.objectiveDetailPrimary !== "";
      case 2: // Numeric goal — optional, always can advance
        return true;
      case 3: // Budget
        return formData.budget !== null && formData.budget > 0;
      case 4: // Additional info — optional
        return true;
      default:
        return false;
    }
  };

  const transitionClasses = isTransitioning
    ? "opacity-0 translate-y-4"
    : "opacity-100 translate-y-0";

  const followUp = formData.goal ? FOLLOW_UPS[formData.goal] : null;

  return (
    <div className="flex min-h-[600px] flex-col items-center justify-center px-6 py-12">
      {/* Progress dots */}
      <div className="mb-16 flex items-center gap-2.5">
        {Array.from({ length: getTotalVisibleSteps() }).map((_, i) => (
          <div
            key={i}
            className={`h-2 w-2 rounded-full transition-all duration-300 ${
              i <= getVisibleStepIndex()
                ? "bg-foreground scale-110"
                : "bg-muted-foreground/25"
            }`}
          />
        ))}
      </div>

      {/* Step content */}
      <div
        className={`w-full max-w-xl transition-all duration-300 ease-out ${transitionClasses}`}
      >
        {/* Step 0: Goal */}
        {currentStep === 0 && (
          <div className="flex flex-col items-center">
            <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-2xl bg-muted">
              <Target className="h-6 w-6 text-foreground" />
            </div>
            <h2 className="mt-4 text-center text-3xl font-semibold tracking-tight">
              Was ist dein Ziel?
            </h2>
            <p className="mt-2 text-center text-muted-foreground">
              Wähle das Hauptziel für deine Meta Ads Strategie
            </p>

            <div className="mt-10 grid w-full grid-cols-1 gap-3 sm:grid-cols-2">
              {GOALS.map((g) => (
                <button
                  key={g.value}
                  onClick={() => {
                    setFormData((prev) => ({
                      ...prev,
                      goal: g.value,
                      objectiveDetailPrimary: "",
                      numericGoal: "",
                    }));
                    // Auto-advance for non-"other" goals
                    if (g.value !== "other") {
                      setTimeout(() => animateStep(1), 300);
                    }
                  }}
                  className={`group relative flex items-center gap-3 rounded-2xl border px-5 py-4 text-left transition-all duration-200 hover:shadow-sm ${
                    formData.goal === g.value
                      ? "border-foreground bg-foreground/5 shadow-sm"
                      : "border-border hover:border-foreground/30"
                  }`}
                >
                  <span className="text-xl">{g.icon}</span>
                  <span className="text-sm font-medium">{g.label}</span>
                </button>
              ))}
            </div>

            {formData.goal === "other" && (
              <div className="mt-4 w-full">
                <Input
                  placeholder="Beschreibe dein Ziel..."
                  value={formData.customGoal}
                  onChange={(e) =>
                    setFormData((prev) => ({
                      ...prev,
                      customGoal: e.target.value,
                    }))
                  }
                  className="rounded-xl"
                />
              </div>
            )}
          </div>
        )}

        {/* Step 1: Dynamic Follow-up — Type selection */}
        {currentStep === 1 && followUp && (
          <div className="flex flex-col items-center">
            <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-2xl bg-muted">
              <Target className="h-6 w-6 text-foreground" />
            </div>
            <h2 className="mt-4 text-center text-3xl font-semibold tracking-tight">
              {followUp.primaryQuestion}
            </h2>
            <p className="mt-2 text-center text-muted-foreground">
              Das hilft uns, die Strategie genau auf dich zuzuschneiden
            </p>

            <div className="mt-10 grid w-full grid-cols-1 gap-3 sm:grid-cols-2">
              {followUp.primaryOptions.map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => {
                    setFormData((prev) => ({
                      ...prev,
                      objectiveDetailPrimary: opt.value,
                    }));
                    setTimeout(() => animateStep(2), 300);
                  }}
                  className={`flex items-center gap-3 rounded-2xl border px-5 py-4 text-left transition-all duration-200 hover:shadow-sm ${
                    formData.objectiveDetailPrimary === opt.value
                      ? "border-foreground bg-foreground/5 shadow-sm"
                      : "border-border hover:border-foreground/30"
                  }`}
                >
                  <span className="text-sm font-medium">{opt.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Step 2: Numeric goal — own dedicated step */}
        {currentStep === 2 && followUp && (
          <div className="flex flex-col items-center">
            <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-2xl bg-muted">
              <BarChart3 className="h-6 w-6 text-foreground" />
            </div>
            <h2 className="mt-4 text-center text-3xl font-semibold tracking-tight">
              {followUp.numericQuestion}
            </h2>
            <p className="mt-2 text-center text-muted-foreground">
              {followUp.numericSubtitle}
            </p>

            <div className="relative mt-10 w-full max-w-sm">
              <Input
                placeholder={followUp.numericPlaceholder}
                value={formData.numericGoal}
                onChange={(e) =>
                  setFormData((prev) => ({
                    ...prev,
                    numericGoal: e.target.value,
                  }))
                }
                className="rounded-xl text-center text-lg font-medium h-14"
              />
            </div>

            <p className="mt-4 text-xs text-muted-foreground/60">
              Optional — du kannst diesen Schritt auch überspringen
            </p>
          </div>
        )}

        {/* Step 3: Budget */}
        {currentStep === 3 && (
          <div className="flex flex-col items-center">
            <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-2xl bg-muted">
              <DollarSign className="h-6 w-6 text-foreground" />
            </div>
            <h2 className="mt-4 text-center text-3xl font-semibold tracking-tight">
              Wie hoch ist dein monatliches Budget?
            </h2>
            <p className="mt-2 text-center text-muted-foreground">
              Gib dein geplantes Monatsbudget für Meta Ads an
            </p>

            <div className="relative mt-10 w-full max-w-xs">
              <span className="absolute left-4 top-1/2 -translate-y-1/2 text-lg font-medium text-muted-foreground">
                &euro;
              </span>
              <Input
                type="number"
                placeholder="0"
                value={formData.budget ?? ""}
                onChange={(e) =>
                  setFormData((prev) => ({
                    ...prev,
                    budget: e.target.value ? Number(e.target.value) : null,
                  }))
                }
                className="rounded-xl pl-10 text-center text-2xl font-semibold tracking-tight h-14"
              />
            </div>

            <div className="mt-6 flex flex-wrap justify-center gap-2">
              {BUDGET_CHIPS.map((amount) => (
                <button
                  key={amount}
                  onClick={() => {
                    setFormData((prev) => ({ ...prev, budget: amount }));
                    setTimeout(() => animateStep(4), 300);
                  }}
                  className={`rounded-full border px-4 py-1.5 text-sm font-medium transition-all duration-200 ${
                    formData.budget === amount
                      ? "border-foreground bg-foreground text-background"
                      : "border-border hover:border-foreground/30"
                  }`}
                >
                  {amount >= 10000
                    ? `${(amount / 1000).toFixed(0)}.000\u20AC+`
                    : `${amount.toLocaleString("de-DE")}\u20AC`}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Step 4: Additional Info */}
        {currentStep === 4 && (
          <div className="flex flex-col items-center">
            <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-2xl bg-muted">
              <Lightbulb className="h-6 w-6 text-foreground" />
            </div>
            <h2 className="mt-4 text-center text-3xl font-semibold tracking-tight">
              Hast du weitere Informationen?
            </h2>
            <p className="mt-2 text-center text-muted-foreground">
              Alles was bei der Strategieerstellung helfen könnte
            </p>

            <div className="mt-6 w-full rounded-xl border border-amber-200 bg-amber-50/50 px-4 py-3 dark:border-amber-900 dark:bg-amber-950/30">
              <div className="flex items-center gap-2">
                <Lightbulb className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <p className="text-sm text-amber-700 dark:text-amber-300">
                  Zielgruppe, Plattformen und Markeninfos werden automatisch aus
                  deiner Analyse übernommen
                </p>
              </div>
            </div>

            <div className="mt-4 w-full">
              <Textarea
                placeholder="z.B. bisherige Erfahrungen, Wettbewerber, besondere Wünsche..."
                value={formData.additionalInfo}
                onChange={(e) =>
                  setFormData((prev) => ({
                    ...prev,
                    additionalInfo: e.target.value,
                  }))
                }
                rows={4}
                className="rounded-xl resize-none"
              />
            </div>

            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={handleFileDrop}
              onClick={() => fileInputRef.current?.click()}
              className="mt-4 flex w-full cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-border px-6 py-8 transition-colors duration-200 hover:border-foreground/30 hover:bg-muted/50"
            >
              <Upload className="h-6 w-6 text-muted-foreground" />
              <p className="text-sm font-medium text-muted-foreground">
                Dateien hierher ziehen oder klicken
              </p>
              <p className="text-xs text-muted-foreground/60">
                PDF, Bilder, Dokumente
              </p>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                onChange={handleFileChange}
                className="hidden"
              />
            </div>

            {selectedFiles.length > 0 && (
              <div className="mt-3 flex w-full flex-col gap-1.5">
                {selectedFiles.map((file, i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between rounded-lg bg-muted px-3 py-2 text-sm"
                  >
                    <span className="truncate">{file.name}</span>
                    <button
                      onClick={() => removeFile(i)}
                      className="ml-2 shrink-0 text-muted-foreground hover:text-foreground"
                    >
                      &times;
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Error */}
      {error === "INSUFFICIENT_BALANCE" ? (
        <div className="mt-6 flex items-center justify-between gap-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-4">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-100">
              <Wallet className="h-4.5 w-4.5 text-amber-600" />
            </div>
            <div>
              <p className="text-sm font-medium text-amber-900">Nicht genügend Credits</p>
              <p className="text-xs text-amber-700">Lade Credits auf, um die Strategie zu erstellen.</p>
            </div>
          </div>
          <Button
            size="sm"
            onClick={() => router.push("/settings?tab=billing")}
            className="shrink-0 rounded-xl bg-amber-600 text-white hover:bg-amber-700"
          >
            Credits aufladen
          </Button>
        </div>
      ) : error ? (
        <div className="mt-6 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50/50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      ) : null}

      {/* Navigation */}
      <div className="mt-12 flex items-center gap-3">
        {currentStep > 0 && (
          <Button
            variant="outline"
            onClick={goBack}
            disabled={isSubmitting}
            className="rounded-xl"
          >
            <ArrowLeft className="mr-1.5 h-4 w-4" />
            Zurück
          </Button>
        )}

        {currentStep < TOTAL_STEPS - 1 ? (
          // Show "Weiter" only on steps that need it:
          // Step 0 only when "other" is selected (needs text input)
          // Step 1 auto-advances → no button
          // Step 2 always (numeric input / skip)
          // Step 3 only when custom budget typed (chips auto-advance)
          (currentStep === 0 && formData.goal === "other") ||
          currentStep === 2 ||
          (currentStep === 3 && formData.budget !== null && !BUDGET_CHIPS.includes(formData.budget)) ? (
          <Button
            onClick={goNext}
            disabled={!canAdvance() || isTransitioning}
            className="rounded-xl"
          >
            {currentStep === 2 && !formData.numericGoal ? "Überspringen" : "Weiter"}
            <ArrowRight className="ml-1.5 h-4 w-4" />
          </Button>
          ) : null
        ) : (
          <Button
            onClick={handleSubmit}
            disabled={isSubmitting}
            className="rounded-xl"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                Strategie wird erstellt...
              </>
            ) : (
              <>
                Strategie erstellen
                <ArrowRight className="ml-1.5 h-4 w-4" />
              </>
            )}
          </Button>
        )}
      </div>
    </div>
  );
}
