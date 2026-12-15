"use client";

import { useCallback, useEffect, useState } from "react";

export type OnboardingProgressData = {
  dismissedTours: string[];
  completedItems: string[];
  checklistMinimized: boolean;
  ahaReachedAt: string | null;
  postAhaSurveySubmittedAt: string | null;
  welcomeShownAt: string | null;
  daySevenSurveyShownAt: string | null;
};

export type Plan =
  | "FREE"
  | "DEMO"
  | "STARTER"
  | "GROWTH"
  | "PROFESSIONAL"
  | "AGENCY";

export type OnboardingHints = {
  firstClientId: string | null;
};

type State = {
  progress: OnboardingProgressData | null;
  plan: Plan | null;
  role: string | null;
  hints: OnboardingHints;
  loading: boolean;
  error: string | null;
};

const initialState: State = {
  progress: null,
  plan: null,
  role: null,
  hints: { firstClientId: null },
  loading: true,
  error: null,
};

export type ProgressAction =
  | { action: "dismiss-tour"; tourId: string; surface?: string }
  | { action: "reset-tour"; tourId: string }
  | { action: "reset-all-tours" }
  | { action: "complete-item"; itemId: string }
  | { action: "uncomplete-item"; itemId: string }
  | { action: "minimize-checklist" }
  | { action: "expand-checklist" }
  | { action: "mark-welcome-shown" }
  | { action: "mark-aha"; clientName?: string }
  | { action: "mark-aha-survey" }
  | { action: "mark-day-seven-survey-shown" };

export function useOnboardingProgress() {
  const [state, setState] = useState<State>(initialState);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/onboarding/progress", { cache: "no-store" });
      if (!res.ok) {
        if (res.status === 401) {
          setState({ ...initialState, loading: false });
          return;
        }
        throw new Error(`HTTP ${res.status}`);
      }
      const data = await res.json();
      setState({
        progress: data.progress,
        plan: data.plan,
        role: data.role,
        hints: data.hints ?? { firstClientId: null },
        loading: false,
        error: null,
      });
    } catch (err) {
      setState({
        ...initialState,
        loading: false,
        error: err instanceof Error ? err.message : "Unknown error",
      });
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const update = useCallback(
    async (payload: ProgressAction) => {
      try {
        const res = await fetch("/api/onboarding/progress", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (data.progress) {
          setState((prev) => ({ ...prev, progress: data.progress }));
        }
      } catch (err) {
        // Silently swallow — UI is already updated optimistically by callers if needed.
        console.error("[onboarding] update failed", err);
      }
    },
    [],
  );

  return {
    ...state,
    refresh,
    update,
    isDemo: state.plan === "DEMO",
    isPaid:
      state.plan === "STARTER" ||
      state.plan === "GROWTH" ||
      state.plan === "PROFESSIONAL" ||
      state.plan === "AGENCY",
  };
}
