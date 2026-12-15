"use client";

/**
 * SEITEN-ANALYSE (Agentur): was PostHog über das Verhalten auf den Seiten weiß, je Zielseite und je Anzeige.
 * Lage, Befunde und acht Fragen als Reiter, jede Zahl mit Quelle.
 */

import { Suspense } from "react";
import { SeitenAnalyseSeite } from "@/components/features/seiten-analyse/seiten-analyse-seite";

export default function SeitenAnalysePage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-muted-foreground">Lade …</div>}>
      <SeitenAnalyseSeite />
    </Suspense>
  );
}
