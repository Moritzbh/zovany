"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { AhaSurveyModal } from "@/components/onboarding/aha-survey-modal";

export function PlaygroundAhaLauncher({
  trigger,
}: {
  trigger: "post-aha" | "day-seven";
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button variant="primary" size="lg" onClick={() => setOpen(true)}>
        {trigger === "post-aha" ? "Aha-Modal öffnen" : "Day-7-Modal öffnen"}
      </Button>
      <AhaSurveyModal
        open={open}
        trigger={trigger}
        onClose={() => setOpen(false)}
        onSubmit={async (rating, comment) => {
          // Playground: just log, do not POST
          console.log("[playground-aha] submit", { trigger, rating, comment });
          await new Promise((r) => setTimeout(r, 400));
        }}
      />
    </>
  );
}
