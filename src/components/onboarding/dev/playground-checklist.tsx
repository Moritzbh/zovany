"use client";

/**
 * Playground rendering of the OnboardingChecklist using static mock state.
 * The real component reads from /api/onboarding/progress (auth-walled), so we
 * emulate the visual here with realistic plan + completion data.
 */

import { useMemo, useState } from "react";
import { CheckCircle2, ChevronDown, Circle, ListChecks, Minus, Sparkles, X } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { checklistItemsForPlan } from "@/components/onboarding/checklist-items";
import type { Plan } from "@/hooks/use-onboarding-progress";

export function PlaygroundChecklist({
  plan,
  initiallyCompleted = [],
}: {
  plan: Plan;
  initiallyCompleted?: string[];
}) {
  const items = useMemo(() => checklistItemsForPlan(plan), [plan]);
  const [completedSet, setCompletedSet] = useState<Set<string>>(
    new Set(initiallyCompleted),
  );
  const [open, setOpen] = useState(true);
  const [closed, setClosed] = useState(false);

  if (closed) {
    return (
      <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-center text-[12px] text-slate-500">
        Checkliste ausgeblendet. <button onClick={() => setClosed(false)} className="font-medium text-indigo-600">Wieder anzeigen</button>
      </div>
    );
  }

  const doneCount = items.filter((it) => completedSet.has(it.id)).length;
  const total = items.length;
  const pct = Math.round((doneCount / total) * 100);

  function toggle(id: string) {
    setCompletedSet((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div className="w-full max-w-sm overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl shadow-slate-900/10">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-3 border-b border-slate-100 bg-gradient-to-br from-indigo-50/60 via-white to-orange-50/40 px-4 py-3 text-left"
      >
        <div className="flex size-9 items-center justify-center rounded-xl bg-white text-indigo-600 shadow-sm ring-1 ring-slate-200">
          <ListChecks className="size-4" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-[13px] font-semibold text-slate-900">Setup-Checkliste</span>
            <span className="rounded-full bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold text-white">
              {doneCount}/{total}
            </span>
          </div>
          <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-gradient-to-r from-indigo-500 via-violet-500 to-orange-500 transition-all"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
        <span className="flex size-7 items-center justify-center rounded-lg text-slate-400">
          {open ? <Minus className="size-4" /> : <ChevronDown className="size-4 rotate-180" />}
        </span>
      </button>
      {open ? (
        <>
          <div className="max-h-[60vh] overflow-y-auto px-2 py-2">
            {items.map((item) => {
              const done = completedSet.has(item.id);
              const Icon = done ? CheckCircle2 : Circle;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => toggle(item.id)}
                  className="group flex w-full gap-2.5 rounded-xl border border-transparent px-2.5 py-2 text-left transition-colors hover:border-slate-200 hover:bg-slate-50"
                >
                  <Icon
                    className={cn(
                      "mt-0.5 size-5 shrink-0",
                      done ? "text-emerald-500" : "text-slate-300 group-hover:text-indigo-500",
                    )}
                    strokeWidth={done ? 2 : 1.6}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span
                        className={cn(
                          "text-[13px] font-semibold leading-tight",
                          done ? "text-slate-400 line-through" : "text-slate-900",
                        )}
                      >
                        {item.label}
                      </span>
                      {item.estimate && !done ? (
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500">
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
                    {!done && item.skippable ? (
                      <span className="mt-1.5 inline-block text-[11px] font-medium text-slate-400 underline-offset-2">
                        überspringen (klick als done)
                      </span>
                    ) : null}
                  </div>
                </button>
              );
            })}
          </div>
          <div className="flex items-center justify-between gap-2 border-t border-slate-100 px-3.5 py-3">
            {doneCount === total - 1 ? (
              <div className="flex items-center gap-1.5 text-[12px] font-medium text-orange-600">
                <Sparkles className="size-3.5" /> Letzter Schritt!
              </div>
            ) : (
              <div className="text-[11px] text-slate-400">{pct}% abgeschlossen</div>
            )}
            <Button variant="ghost" size="xs" onClick={() => setClosed(true)}>
              <X className="size-3" /> später
            </Button>
          </div>
        </>
      ) : null}
    </div>
  );
}
