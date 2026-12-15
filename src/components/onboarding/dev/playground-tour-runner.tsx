"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { driver, type Driver } from "driver.js";
import "driver.js/dist/driver.css";

import { TOURS, type TourId } from "@/components/onboarding/tour-definitions";
import type { Plan } from "@/hooks/use-onboarding-progress";
import { Button } from "@/components/ui/button";

type Props = {
  tourId: TourId;
  plan: Plan;
  // Optional auto-start the tour after this many ms on mount
  autoStartMs?: number;
};

export function PlaygroundTourRunner({ tourId, plan, autoStartMs }: Props) {
  const driverRef = useRef<Driver | null>(null);
  const [running, setRunning] = useState(false);

  const start = useCallback(() => {
    const tour = TOURS[tourId];
    if (!tour) return;
    const steps = tour.steps(plan);
    if (!steps || steps.length === 0) return;

    if (driverRef.current?.isActive()) {
      driverRef.current.destroy();
    }

    const drv = driver({
      showProgress: true,
      progressText: "{{current}} / {{total}}",
      nextBtnText: "Weiter",
      prevBtnText: "Zurück",
      doneBtnText: "Fertig",
      overlayColor: "rgba(15, 23, 42, 0.55)",
      smoothScroll: true,
      // Same as production tour-provider: backdrop-click + ESC don't close.
      allowClose: false,
      disableActiveInteraction: true,
      stagePadding: 6,
      stageRadius: 12,
      popoverClass: "zovany-driver-popover",
      onDestroyed: () => {
        setRunning(false);
        driverRef.current = null;
      },
      steps: steps.map((step) => ({
        element: step.center ? undefined : step.element,
        popover: {
          title: step.title,
          description: step.description,
          side: step.side,
          align: step.align,
        },
      })),
    });

    driverRef.current = drv;
    setRunning(true);
    drv.drive();
  }, [tourId, plan]);

  useEffect(() => {
    if (autoStartMs == null) return;
    const t = window.setTimeout(start, autoStartMs);
    return () => window.clearTimeout(t);
  }, [autoStartMs, start]);

  useEffect(() => {
    return () => {
      driverRef.current?.destroy();
      driverRef.current = null;
    };
  }, []);

  return (
    <Button variant="primary" size="lg" onClick={start} disabled={running}>
      {running ? "Tour läuft …" : "Tour starten"}
    </Button>
  );
}
