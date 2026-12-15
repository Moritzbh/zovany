"use client";

import { usePathname } from "next/navigation";
import { flaecheFuer, weissFuer } from "@/components/flaeche/flaechen";

/**
 * Hauptfläche: setzt je Route die Fläche (Farben und Schrift kommen aus zovany-flaechen.css).
 * `relative` macht <main> zum Bezugsrahmen für absolut positionierte Kinder (sr-only-Labels, Badges),
 * sonst ragen sie aus dem Scrollbereich heraus und lassen das ganze Dokument scrollen.
 */
export function FlaechenMain({ children }: { children: React.ReactNode }) {
  const pfad = usePathname();
  return (
    <main data-flaeche={flaecheFuer(pfad)} data-weiss={weissFuer(pfad) || undefined} className="relative flex-1 overflow-y-auto overscroll-y-contain">
      {children}
    </main>
  );
}
