"use client";

import { usePathname, useSearchParams } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { driver, type Driver } from "driver.js";
import "driver.js/dist/driver.css";

import { useOnboardingProgress } from "@/hooks/use-onboarding-progress";
import {
  TOURS,
  type TourDefinition,
  type TourId,
  tourMatchesPath,
} from "@/components/onboarding/tour-definitions";

type TourCtxValue = {
  // Manually fire a specific tour (useful for "Show me again" buttons).
  fire: (id: TourId) => void;
  // Reactive: true while a tour is currently being driven. Other UI (modals,
  // survey overlays, etc.) MUST check this and defer opening until false to
  // avoid stacking backdrops over the tour spotlight.
  active: boolean;
};

const TourCtx = createContext<TourCtxValue>({ fire: () => {}, active: false });

function buildDriver(opts: {
  tour: TourDefinition;
  steps: NonNullable<ReturnType<TourDefinition["steps"]>>;
  onClose: (skipped: boolean) => void;
}): Driver {
  return driver({
    showProgress: true,
    progressText: "{{current}} / {{total}}",
    nextBtnText: "Weiter",
    prevBtnText: "Zurück",
    doneBtnText: "Fertig",
    overlayColor: "rgba(15, 23, 42, 0.55)",
    smoothScroll: true,
    // Backdrop-click + ESC NICHT mehr automatisch schließen — verhindert,
    // dass der User die Tour versehentlich verliert. X-Button im Popover
    // bleibt der einzige explizite Skip-Mechanismus.
    allowClose: false,
    // Verhindert versehentlichen Klick auf das Spotlight-Element selbst.
    disableActiveInteraction: true,
    stagePadding: 6,
    stageRadius: 12,
    popoverClass: "zovany-driver-popover",
    onCloseClick: () => {
      opts.onClose(true);
    },
    onDestroyed: () => {
      // Triggered after Done or programmatic destroy. We forward "not skipped"
      // here because explicit close handler above sets the skip flag itself.
      opts.onClose(false);
    },
    steps: opts.steps.map((step) => ({
      element: step.center ? undefined : step.element,
      popover: {
        title: step.title,
        description: step.description,
        side: step.side,
        align: step.align,
      },
    })),
  });
}

export function TourProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "";
  const searchParams = useSearchParams();
  const { progress, plan, loading, update } = useOnboardingProgress();
  const driverRef = useRef<Driver | null>(null);
  const closingRef = useRef(false);
  const lastFiredRef = useRef<string | null>(null);
  const [active, setActive] = useState(false);

  const dismissedSet = useMemo(
    () => new Set(progress?.dismissedTours ?? []),
    [progress?.dismissedTours],
  );

  const stop = useCallback(() => {
    if (driverRef.current?.isActive()) {
      closingRef.current = true;
      driverRef.current.destroy();
      driverRef.current = null;
      closingRef.current = false;
    }
    setActive(false);
  }, []);

  const start = useCallback(
    (tour: TourDefinition) => {
      if (!plan) return;
      const steps = tour.steps(plan);
      if (!steps || steps.length === 0) return;
      stop();
      const drv = buildDriver({
        tour,
        steps,
        onClose: (skipped) => {
          // We always persist a dismissal so the tour does not auto-fire again.
          // Skipped vs. completed only differs in admin-notification.
          if (skipped) {
            void update({
              action: "dismiss-tour",
              tourId: tour.id,
              surface: pathname,
            });
          } else {
            void update({ action: "dismiss-tour", tourId: tour.id, surface: pathname });
          }
          driverRef.current = null;
          setActive(false);
        },
      });
      driverRef.current = drv;
      setActive(true);
      drv.drive();
      lastFiredRef.current = tour.id;
    },
    [plan, pathname, stop, update],
  );

  // Auto-fire effect — runs whenever pathname, search params or progress change
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_ZOVANY_DEMO === "1" || loading || !progress || !plan) return;

    // Build a context for condition checks. URLSearchParams is a stable
    // structural copy so the tour-definitions don't get a live binding.
    const search = new URLSearchParams(searchParams?.toString() ?? "");
    const ctx = { pathname, search };

    // Find a tour matching the current path/search that is autoFire AND not
    // dismissed AND (if a condition is set) passes the condition.
    const candidate = (Object.values(TOURS) as TourDefinition[]).find(
      (t) =>
        t.autoFire &&
        tourMatchesPath(t, pathname) &&
        !dismissedSet.has(t.id) &&
        (t.condition ? t.condition(ctx) : true),
    );

    if (!candidate) return;
    if (lastFiredRef.current === candidate.id) return;

    // Slight delay so target elements have time to mount
    const timer = window.setTimeout(() => {
      // Ensure the target element exists (if any) before firing
      const steps = candidate.steps(plan);
      if (!steps) return;
      const firstStepWithEl = steps.find((s) => !s.center && s.element);
      if (firstStepWithEl?.element) {
        const el = document.querySelector(firstStepWithEl.element);
        if (!el) {
          // Target not in DOM — silently abort, do not fire so we can retry
          // when the user lands on the page after the element is rendered.
          return;
        }
      }
      start(candidate);
    }, 600);

    return () => window.clearTimeout(timer);
  }, [pathname, searchParams, dismissedSet, loading, plan, progress, start]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      driverRef.current?.destroy();
      driverRef.current = null;
    };
  }, []);

  const fire = useCallback(
    (id: TourId) => {
      const tour = TOURS[id];
      if (!tour) return;
      start(tour);
    },
    [start],
  );

  const value = useMemo<TourCtxValue>(
    () => ({ fire, active }),
    [fire, active],
  );

  return <TourCtx.Provider value={value}>{children}</TourCtx.Provider>;
}

export function useTour() {
  return useContext(TourCtx);
}
