"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  Circle,
  ListChecks,
  Minus,
  Sparkles,
  X,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  type ChecklistItem,
  checklistItemsForPlan,
} from "@/components/onboarding/checklist-items";
import { useOnboardingProgress } from "@/hooks/use-onboarding-progress";

// Routes where the checklist should NOT render (onboarding, login, portal, legal).
const HIDDEN_PREFIXES = [
  "/onboarding",
  "/login",
  "/register",
  "/verify-email",
  "/portal",
  "/legal",
  "/terms",
  "/privacy",
];

function ItemRow({
  item,
  done,
  onSkip,
}: {
  item: ChecklistItem;
  done: boolean;
  onSkip: (id: string) => void;
}) {
  const Icon = done ? CheckCircle2 : Circle;
  const isBlocked = !done && !item.href && !!item.blockedHint;
  const inner = (
    <>
      <Icon
        className={cn(
          "mt-0.5 size-5 shrink-0 transition-colors",
          done
            ? "text-emerald-500"
            : isBlocked
              ? "text-slate-300"
              : "text-slate-300 group-hover:text-indigo-500",
        )}
        strokeWidth={done ? 2 : 1.6}
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <span
            className={cn(
              "text-[13px] font-semibold leading-tight",
              done
                ? "text-slate-400 line-through"
                : isBlocked
                  ? "text-slate-500"
                  : "text-slate-900",
            )}
          >
            {item.label}
          </span>
          {item.estimate && !done ? (
            <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500">
              {item.estimate}
            </span>
          ) : null}
        </div>
        <p
          className={cn(
            "mt-0.5 text-[12px] leading-snug",
            done ? "text-slate-400" : "text-slate-500",
          )}
        >
          {item.description}
        </p>
        {!done && isBlocked && item.blockedHint ? (
          <p className="mt-1.5 rounded-md bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-700">
            {item.blockedHint}
          </p>
        ) : null}
        {!done && item.skippable ? (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onSkip(item.id);
            }}
            className="mt-1.5 text-[11px] font-medium text-slate-400 underline-offset-2 hover:text-slate-600 hover:underline"
          >
            überspringen
          </button>
        ) : null}
      </div>
    </>
  );

  if (item.href && !done) {
    return (
      <Link
        href={item.href}
        target={item.href.startsWith("http") ? "_blank" : undefined}
        rel={item.href.startsWith("http") ? "noopener noreferrer" : undefined}
        className="group flex gap-2.5 rounded-xl border border-transparent px-2.5 py-2 transition-colors hover:border-slate-200 hover:bg-slate-50"
      >
        {inner}
      </Link>
    );
  }
  return (
    <div className="group flex gap-2.5 rounded-xl px-2.5 py-2">{inner}</div>
  );
}

export function OnboardingChecklist() {
  const pathname = usePathname();
  const { progress, plan, hints, loading, update } = useOnboardingProgress();
  const [open, setOpen] = useState(true);
  const [closedForSession, setClosedForSession] = useState(false);
  // When the user scrolls near the bottom of any scroll container, the
  // checklist fades + becomes click-through so it never sits on top of a
  // page-level Save / Submit button. Restores when the user scrolls up.
  const [nearBottom, setNearBottom] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    function check() {
      // Two scroll containers can apply: the dashboard <main> uses
      // overflow-y-auto, and other surfaces fall back to window scroll.
      const main = document.querySelector("main");
      const FADE_DISTANCE = 200; // px
      let near = false;
      if (main && main.scrollHeight > main.clientHeight) {
        near = main.scrollTop + main.clientHeight >= main.scrollHeight - FADE_DISTANCE;
      } else {
        near = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - FADE_DISTANCE;
      }
      setNearBottom(near);
    }

    check();
    window.addEventListener("scroll", check, { passive: true });
    document.querySelector("main")?.addEventListener("scroll", check, { passive: true });
    window.addEventListener("resize", check, { passive: true });
    return () => {
      window.removeEventListener("scroll", check);
      document.querySelector("main")?.removeEventListener("scroll", check);
      window.removeEventListener("resize", check);
    };
  }, [pathname]);

  const items = useMemo<ChecklistItem[]>(() => {
    if (!plan) return [];
    return checklistItemsForPlan(plan, hints);
  }, [plan, hints]);

  const completedSet = useMemo(
    () => new Set(progress?.completedItems ?? []),
    [progress?.completedItems],
  );

  // Hide checklist on onboarding/login/portal/legal pages
  const hidden = HIDDEN_PREFIXES.some((p) => pathname?.startsWith(p));

  // Hide once everything is done OR user closed it for the session
  const allDone =
    items.length > 0 && items.every((it) => completedSet.has(it.id));

  if (
    loading ||
    !progress ||
    !plan ||
    items.length === 0 ||
    hidden ||
    closedForSession ||
    allDone
  ) {
    return null;
  }

  const doneCount = items.filter((it) => completedSet.has(it.id)).length;
  const totalCount = items.length;
  const progressPct = Math.round((doneCount / totalCount) * 100);
  const minimized = progress.checklistMinimized || !open;

  async function handleSkip(itemId: string) {
    // Mark as completed locally + push skip-feedback to API
    await update({ action: "complete-item", itemId });
    void fetch("/api/tour/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        trigger: "checklist-skip",
        context: { itemId, plan, pathname },
      }),
    });
  }

  async function toggleMinimize() {
    if (minimized) {
      setOpen(true);
      await update({ action: "expand-checklist" });
    } else {
      setOpen(false);
      await update({ action: "minimize-checklist" });
    }
  }

  return (
    <div
      className={cn(
        "pointer-events-none fixed inset-x-0 bottom-24 z-40 flex justify-end px-4 sm:bottom-28 sm:px-6 transition-opacity duration-200",
        nearBottom && "opacity-0",
      )}
      aria-hidden={nearBottom}
    >
      <div
        className={cn(
          "w-full overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl transition-all",
          minimized ? "max-w-xs" : "max-w-sm",
          // When faded out, also disable interactions on the inner card so it
          // never blocks clicks on form buttons sitting underneath.
          nearBottom ? "pointer-events-none" : "pointer-events-auto",
        )}
      >
        {/* Header — always visible */}
        <button
          type="button"
          onClick={toggleMinimize}
          aria-expanded={!minimized}
          data-tour="checklist-trigger"
          className="flex w-full items-center gap-3 border-b border-slate-100 bg-slate-50 px-4 py-3 text-left transition-colors hover:bg-slate-100"
        >
          <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-white text-slate-700 shadow-sm ring-1 ring-slate-200">
            <ListChecks className="size-4.5" strokeWidth={1.8} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="truncate text-[13px] font-semibold text-slate-900">
                Setup-Checkliste
              </span>
              <span className="rounded-full bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold text-white">
                {doneCount}/{totalCount}
              </span>
            </div>
            <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-slate-700 transition-all"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
          <span className="ml-1 flex size-7 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700">
            {minimized ? (
              <ChevronDown className="size-4 rotate-180" strokeWidth={1.8} />
            ) : (
              <Minus className="size-4" strokeWidth={1.8} />
            )}
          </span>
        </button>

        {/* Body — only when expanded */}
        {!minimized ? (
          <div className="max-h-[60vh] overflow-y-auto px-2 py-2">
            {items.map((item) => (
              <ItemRow
                key={item.id}
                item={item}
                done={completedSet.has(item.id)}
                onSkip={handleSkip}
              />
            ))}

            {/* Footer */}
            <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-100 px-2.5 pt-3 pb-1">
              {doneCount === totalCount - 1 ? (
                <div className="flex items-center gap-1.5 text-[12px] font-medium text-orange-600">
                  <Sparkles className="size-3.5" strokeWidth={2} />
                  Letzter Schritt!
                </div>
              ) : (
                <div className="text-[11px] text-slate-400">
                  {progressPct}% deines Setups abgeschlossen
                </div>
              )}
              <Button
                variant="ghost"
                size="xs"
                onClick={() => setClosedForSession(true)}
                aria-label="Checkliste für diese Session ausblenden"
              >
                <X className="size-3" />
                später
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
