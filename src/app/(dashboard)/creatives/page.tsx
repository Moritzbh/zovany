"use client";

/**
 * CREATIVES: Welche Creatives tragen, welche nicht, und was ist neu? Gilt für die aktive Brand.
 * Inhalt in `src/components/features/creatives/`.
 */

import { Suspense } from "react";
import { CreativesSeite } from "@/components/features/creatives/creatives-seite";
import { LadeZeile } from "@/components/features/werkzeuge/zustaende";

export default function CreativesPage() {
  return (
    <Suspense fallback={<LadeZeile />}>
      <CreativesSeite />
    </Suspense>
  );
}
