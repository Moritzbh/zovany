"use client";

/**
 * ANGLE-BILANZ: Welcher Angle trägt gerade? Gilt für die aktive Brand.
 * Inhalt und Ansichten liegen in `src/components/features/angle-analyse/`.
 */

import { Suspense } from "react";
import { AngleSeite } from "@/components/features/angle-analyse/angle-seite";
import { LadeZeile } from "@/components/features/werkzeuge/zustaende";

export default function AnglesPage() {
  return (
    <Suspense fallback={<LadeZeile />}>
      <AngleSeite />
    </Suspense>
  );
}
