"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useSession } from "next-auth/react";
import { Check } from "lucide-react";
import { StepWelcome } from "./step-welcome";
import { StepAgencyInfo } from "./step-agency-info";
import { StepDocuments } from "./step-documents";
import { StepTeam } from "./step-team";
import { StepMetaInfo } from "./step-meta-info";
import { StepApiKeys } from "./step-api-keys";
import { StepCompletion } from "./step-completion";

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

const STORAGE_KEY = "zovany_agency_onboarding";

const ALL_STEPS = ["welcome", "agency", "documents", "team", "meta", "api-keys", "completion"] as const;
type Step = (typeof ALL_STEPS)[number];

const STEP_LABELS_DEMO = ["Agentur", "Dokumente", "Team", "Meta", "API-Keys"];
const STEP_LABELS_PAID = ["Agentur", "Dokumente", "Team", "Meta"];

export function OnboardingWizard() {
  const { data: session } = useSession();
  const userName = session?.user?.name?.split(" ")[0] || "";
  const subscriptionPlan = (session?.user as unknown as { subscriptionPlan?: string } | undefined)
    ?.subscriptionPlan;
  const isDemoPlan = subscriptionPlan === "DEMO";

  // Demo users get the api-keys step inserted before completion.
  const steps = isDemoPlan
    ? (["welcome", "agency", "documents", "team", "meta", "api-keys", "completion"] as const)
    : (["welcome", "agency", "documents", "team", "meta", "completion"] as const);
  const stepLabels = isDemoPlan ? STEP_LABELS_DEMO : STEP_LABELS_PAID;

  const [currentStep, setCurrentStep] = useState<Step>("welcome");
  const [agencyData, setAgencyData] = useState<AgencyData>({
    logo: [],
    website: "",
    primaryColor: "#6366F1",
    secondaryColor: "#475569",
    accentColor: "#8B5CF6",
    brandFont: "Inter",
  });
  const [documents, setDocuments] = useState<FileData[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const initializedRef = useRef(false);

  // ── SessionStorage: Restore ──
  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;

    try {
      const stored = sessionStorage.getItem(STORAGE_KEY);
      if (!stored) return;
      const parsed = JSON.parse(stored);
      if (parsed.step) setCurrentStep(parsed.step);
      if (parsed.agencyData) setAgencyData(parsed.agencyData);
      if (parsed.documents) setDocuments(parsed.documents);
    } catch {
      // Ignore parse errors
    }
  }, []);

  // ── SessionStorage: Persist ──
  useEffect(() => {
    if (!initializedRef.current) return;
    try {
      sessionStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          step: currentStep,
          agencyData,
          documents,
        })
      );
    } catch {
      // Storage full — ignore
    }
  }, [currentStep, agencyData, documents]);

  const stepIndex = (steps as readonly Step[]).indexOf(currentStep);
  const next = useCallback(() => setCurrentStep(steps[stepIndex + 1] as Step), [stepIndex, steps]);
  const back = useCallback(() => {
    if (stepIndex > 0) setCurrentStep(steps[stepIndex - 1] as Step);
  }, [stepIndex, steps]);

  async function saveAndComplete() {
    setSaving(true);
    setSaveError(null);

    const body: Record<string, unknown> = {
      website: agencyData.website || null,
      primaryColor: agencyData.primaryColor || null,
      secondaryColor: agencyData.secondaryColor || null,
      accentColor: agencyData.accentColor || null,
      brandFont: agencyData.brandFont || null,
      onboardingCompleted: true,
    };

    if (agencyData.logo.length > 0) {
      body.logo = agencyData.logo[0].data;
    }

    if (documents.length > 0) {
      body.documents = JSON.stringify(
        documents.map(({ name, data, mimeType }) => ({ name, data, mimeType }))
      );
    }

    try {
      const res = await fetch("/api/agency/onboarding", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => null);
        throw new Error(errorData?.error || `Fehler ${res.status}`);
      }

      // Clear session storage on success
      sessionStorage.removeItem(STORAGE_KEY);
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : "Fehler beim Speichern. Bitte versuche es erneut."
      );
      setSaving(false);
      throw err;
    }
  }

  // Middle steps (between welcome and completion) for the progress indicator
  const middleSteps = (steps as readonly Step[]).slice(1, -1);
  const middleIndex = middleSteps.indexOf(currentStep);

  return (
    <div>
      {/* Progress indicator */}
      {currentStep !== "welcome" && currentStep !== "completion" && (
        <div className="mb-10 animate-app-fade-in">
          <div className="flex items-center justify-center gap-3">
            {stepLabels.map((label, i) => {
              const isCompleted = i < middleIndex;
              const isCurrent = i === middleIndex;

              return (
                <div key={label} className="flex items-center gap-3">
                  {i > 0 && (
                    <div
                      className={`h-px w-12 transition-all duration-500 ${
                        isCompleted
                          ? "bg-indigo-400"
                          : isCurrent
                          ? "bg-indigo-200"
                          : "bg-slate-200"
                      }`}
                    />
                  )}
                  <div className="flex items-center gap-2">
                    <div
                      className={`flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-bold transition-all duration-300 ${
                        isCurrent
                          ? "bg-gradient-to-br from-indigo-500 to-violet-500 text-white shadow-sm shadow-indigo-200"
                          : isCompleted
                          ? "bg-indigo-600 text-white"
                          : "bg-slate-100 text-slate-400"
                      }`}
                    >
                      {isCompleted ? <Check className="h-3.5 w-3.5" /> : i + 1}
                    </div>
                    <span
                      className={`text-[13px] font-medium transition-colors duration-300 ${
                        isCurrent
                          ? "text-slate-900"
                          : isCompleted
                          ? "text-slate-600"
                          : "text-slate-400"
                      }`}
                    >
                      {label}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="animate-app-fade-in">
        {currentStep === "welcome" && (
          <StepWelcome onNext={next} userName={userName} />
        )}
        {currentStep === "agency" && (
          <StepAgencyInfo
            data={agencyData}
            onChange={setAgencyData}
            onNext={next}
            onBack={back}
          />
        )}
        {currentStep === "documents" && (
          <StepDocuments
            documents={documents}
            onChange={setDocuments}
            onNext={next}
            onBack={back}
          />
        )}
        {currentStep === "team" && <StepTeam onNext={next} onBack={back} />}
        {currentStep === "meta" && <StepMetaInfo onNext={next} onBack={back} />}
        {currentStep === "api-keys" && <StepApiKeys onNext={next} onBack={back} />}
        {currentStep === "completion" && (
          <StepCompletion
            onComplete={saveAndComplete}
            onBack={back}
            agencyData={agencyData}
            documentCount={documents.length}
            saving={saving}
            saveError={saveError}
          />
        )}
      </div>
    </div>
  );
}
