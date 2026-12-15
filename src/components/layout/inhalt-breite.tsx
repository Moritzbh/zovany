"use client";

import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

/** Seiten, die die volle Breite brauchen (breite Tabellen, Boards). Alle anderen bleiben bei max-w-5xl. */
const BREIT = ["/kampagnen-board", "/seiten-analyse", "/creatives"];

export function InhaltBreite({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const breit = BREIT.some((p) => pathname === p || pathname.startsWith(p + "/"));
  return (
    // pb-32 lässt der schwebenden Setup-Checkliste Platz, ohne Speichern-Knöpfe zu verdecken
    <div className={cn("mx-auto px-4 pb-32 pt-6 sm:px-8 sm:pt-10", breit ? "max-w-[1400px]" : "max-w-5xl")}>{children}</div>
  );
}
