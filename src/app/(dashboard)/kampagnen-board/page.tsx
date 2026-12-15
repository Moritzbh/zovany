"use client";

/**
 * KAMPAGNEN-BOARD (Agentur): alles, was im Meta-Konto läuft, und alles, was ansteht, für die aktive Brand.
 * Plan (Entwürfe, geplante Kampagnen, Einstellungen, Checkliste, Vorbilder) neben dem Konto (live, pausiert, Archiv).
 */

import { Suspense } from "react";
import { KampagnenBoardSeite } from "@/components/features/kampagnen-board/kampagnen-board-seite";

export default function KampagnenBoardPage() {
  return (
    <Suspense fallback={<div className="text-sm text-muted-foreground">Lade …</div>}>
      <KampagnenBoardSeite />
    </Suspense>
  );
}
