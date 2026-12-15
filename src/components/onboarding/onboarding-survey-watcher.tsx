"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { useOnboardingProgress } from "@/hooks/use-onboarding-progress";
import { AhaSurveyModal } from "@/components/onboarding/aha-survey-modal";
import { useTour } from "@/components/onboarding/tour-provider";

const HIDDEN_PREFIXES = [
  "/onboarding",
  "/login",
  "/register",
  "/verify-email",
  "/portal",
  "/legal",
];

type Active =
  | { kind: "post-aha" }
  | { kind: "day-seven" }
  | null;

export function OnboardingSurveyWatcher() {
  const pathname = usePathname() || "";
  const { progress, plan, loading, refresh, update } = useOnboardingProgress();
  const { active: tourActive } = useTour();
  const [active, setActive] = useState<Active>(null);
  const [closedForSession, setClosedForSession] = useState<{
    postAha: boolean;
    daySeven: boolean;
  }>({ postAha: false, daySeven: false });

  const hidden = HIDDEN_PREFIXES.some((p) => pathname.startsWith(p));

  // Decide which survey (if any) should be active.
  // Critical: never open while a driver.js tour is running — otherwise the
  // modal backdrop (with backdrop-blur) stacks over the tour spotlight and
  // the user sees an unreadable, blurred screen.
  useEffect(() => {
    if (loading || !progress || !plan || hidden || tourActive) {
      setActive(null);
      return;
    }
    // Post-aha takes priority
    if (
      progress.ahaReachedAt &&
      !progress.postAhaSurveySubmittedAt &&
      !closedForSession.postAha
    ) {
      setActive({ kind: "post-aha" });
      return;
    }
    // Day-seven only if backend has decided to show it AND user hasn't submitted
    if (
      progress.daySevenSurveyShownAt &&
      !progress.postAhaSurveySubmittedAt &&
      !closedForSession.daySeven
    ) {
      setActive({ kind: "day-seven" });
      return;
    }
    setActive(null);
  }, [loading, progress, plan, hidden, closedForSession, tourActive]);

  const handleSubmit = useCallback(
    async (rating: number, comment: string) => {
      if (!active) return;
      await fetch("/api/tour/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          trigger: active.kind,
          rating,
          comment: comment || undefined,
          context: { plan, pathname },
        }),
      });
      // Mark in-place so we don't re-show
      if (active.kind === "post-aha") {
        await update({ action: "mark-aha-survey" });
      }
      // Also mark feedback-given checklist item as completed
      await update({ action: "complete-item", itemId: "feedback-given" });
      await refresh();
    },
    [active, plan, pathname, update, refresh],
  );

  const handleClose = useCallback(() => {
    if (!active) return;
    if (active.kind === "post-aha") {
      setClosedForSession((s) => ({ ...s, postAha: true }));
    } else {
      setClosedForSession((s) => ({ ...s, daySeven: true }));
    }
  }, [active]);

  if (!active) return null;

  return (
    <AhaSurveyModal
      open
      trigger={active.kind}
      onClose={handleClose}
      onSubmit={handleSubmit}
    />
  );
}
