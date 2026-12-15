"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  Bot,
  Brain as BrainIcon,
  CheckCircle2,
  CircleHelp,
  ListChecks,
  Megaphone,
  RefreshCw,
  Sparkles,
  UserPlus,
  Users,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useOnboardingProgress } from "@/hooks/use-onboarding-progress";
import { useTour } from "@/components/onboarding/tour-provider";
import { START_PFAD, TOURS, tourVerfuegbar, type TourId } from "@/components/onboarding/tour-definitions";

type TourMeta = {
  id: TourId;
  title: string;
  description: string;
  icon: LucideIcon;
  // Optional: where to navigate before firing (auto-fire tours need their pathname)
  fireAt?: string;
};

const ALLE_TOUREN: TourMeta[] = [
  {
    id: "dashboard-welcome",
    title: "Willkommen bei Zovany",
    description: "Was Zovany für dich tut + Orientierung in 30 Sek.",
    icon: Sparkles,
    fireAt: START_PFAD,
  },
  {
    id: "client-wizard-intro",
    title: "Ersten Kunden anlegen",
    description: "5-Schritte-Wizard: Erwartungen und Wizard-Logik.",
    icon: UserPlus,
    fireAt: "/clients/new",
  },
  {
    id: "client-detail-intro",
    title: "Kunden-Workspace",
    description: "Der 6-Phasen-Workflow: was wo passiert.",
    icon: Users,
  },
  {
    id: "creatives-intro",
    title: "Vom Briefing zum Creative",
    description: "Beta Studio vs. Bibliothek + Approval-Loop.",
    icon: Megaphone,
  },
  {
    id: "brain-intro",
    title: "Das Brain verstehen",
    description: "Autonomie, Approval-Queue, Decision-History.",
    icon: BrainIcon,
    fireAt: "/brain",
  },
  {
    id: "ai-panel-skills",
    title: "Der KI-Co-Pilot",
    description: "Wann er Zeit spart und was er sieht (oder nicht).",
    icon: Bot,
    fireAt: START_PFAD,
  },
];

// Nur Touren anbieten, deren Seiten es in der aktuellen Oberfläche gibt
const TOUR_META = ALLE_TOUREN.filter((t) => tourVerfuegbar(t.id));

export function HelpMenu() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const { progress, update, refresh } = useOnboardingProgress();
  const { fire } = useTour();

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  // Close on ESC
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const dismissedSet = new Set(progress?.dismissedTours ?? []);

  async function startTour(meta: TourMeta) {
    setOpen(false);
    // Step 1: Reset dismissal so the tour can re-fire
    await update({ action: "reset-tour", tourId: meta.id });
    await refresh();
    // Step 2: Navigate (if needed) — auto-fire tours pick it up via path match
    if (meta.fireAt) {
      router.push(meta.fireAt);
    } else {
      // For non-auto-fire surfaces (e.g. client-detail-intro), trigger imperatively
      fire(meta.id);
    }
  }

  async function resetAll() {
    await update({ action: "reset-all-tours" });
    await refresh();
    setOpen(false);
    router.push(START_PFAD);
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Hilfe & Touren"
        className={cn(
          "inline-flex size-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900",
          open && "bg-slate-100 text-slate-900",
        )}
      >
        <CircleHelp className="size-4" strokeWidth={1.8} />
      </button>

      {open ? (
        <div
          role="menu"
          className="absolute right-0 top-full z-50 mt-2 w-[380px] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl"
        >
          <div className="border-b border-slate-100 bg-slate-50 px-4 py-3">
            <div className="flex items-center gap-2">
              <ListChecks className="size-4 text-slate-700" />
              <h3 className="text-[14px] font-semibold text-slate-900">
                Hilfe & Touren
              </h3>
            </div>
            <p className="mt-1 text-[12px] leading-snug text-slate-500">
              Klick eine Tour an, um sie erneut anzusehen. Der Spotlight startet automatisch.
            </p>
          </div>

          <div className="max-h-[60vh] overflow-y-auto px-2 py-2">
            {TOUR_META.map((meta) => {
              const Icon = meta.icon;
              const seen = dismissedSet.has(meta.id);
              return (
                <button
                  key={meta.id}
                  type="button"
                  onClick={() => startTour(meta)}
                  className="group flex w-full items-start gap-3 rounded-xl border border-transparent px-2.5 py-2.5 text-left transition-colors hover:border-slate-200 hover:bg-slate-50"
                >
                  <div className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-white text-slate-600 shadow-sm ring-1 ring-slate-200 group-hover:text-slate-900">
                    <Icon className="size-4" strokeWidth={1.8} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[13px] font-semibold text-slate-900">
                        {meta.title}
                      </span>
                      {seen ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700">
                          <CheckCircle2 className="size-3" strokeWidth={2.2} />
                          gesehen
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-[12px] leading-snug text-slate-500">
                      {meta.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-slate-100 px-3 py-2.5">
            <span className="text-[11px] text-slate-400">
              {dismissedSet.size} / {TOUR_META.length} gesehen
            </span>
            <Button
              variant="ghost"
              size="xs"
              onClick={resetAll}
              disabled={dismissedSet.size === 0}
            >
              <RefreshCw className="size-3" />
              Alle zurücksetzen
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
