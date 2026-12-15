"use client";

import { useEffect, useRef, useState } from "react";
import { Sparkles, Star } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

type Props = {
  open: boolean;
  onClose: () => void;
  onSubmit: (rating: number, comment: string) => Promise<void> | void;
  // Trigger: which survey are we showing? "post-aha" or "day-seven"
  trigger: "post-aha" | "day-seven";
};

const POST_AHA_PROMPT = {
  badge: "Aha-Moment 🎉",
  title: "Dein erstes Creative ist live!",
  body: "Wie hilfreich war das Ergebnis? Eine ehrliche Einschätzung hilft uns, schnell besser zu werden.",
  ratingLabel: "Wie hilfreich war das?",
  commentPlaceholder: "Was war besonders gut — oder was hast du anders erwartet?",
};

const DAY_SEVEN_PROMPT = {
  badge: "7 Tage Zovany",
  title: "Wie läuft's bei dir?",
  body: "Du nutzt Zovany jetzt seit einer Woche. Was fehlt dir noch — und was läuft gut?",
  ratingLabel: "Wie zufrieden bist du gerade?",
  commentPlaceholder: "Erzähl kurz, was dir aufgefallen ist (auch Kleinigkeiten zählen).",
};

export function AhaSurveyModal({ open, onClose, onSubmit, trigger }: Props) {
  const [rating, setRating] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);

  const prompt = trigger === "post-aha" ? POST_AHA_PROMPT : DAY_SEVEN_PROMPT;

  useEffect(() => {
    if (!open) {
      // Reset on close so re-open starts clean
      setRating(null);
      setHover(null);
      setComment("");
      setSubmitting(false);
      setSubmitted(false);
    }
  }, [open]);

  // Trigger confetti for post-aha when modal opens
  useEffect(() => {
    if (!open || trigger !== "post-aha") return;
    let cancelled = false;
    void (async () => {
      try {
        const mod = await import("canvas-confetti");
        if (cancelled) return;
        const confetti = mod.default;
        const fire = (origin: { x: number; y: number }) =>
          confetti({
            particleCount: 80,
            spread: 70,
            startVelocity: 35,
            ticks: 200,
            origin,
            colors: ["#f97316", "#6366f1", "#7c3aed", "#3b82f6", "#fbbf24"],
            scalar: 0.95,
            gravity: 0.9,
          });
        fire({ x: 0.25, y: 0.5 });
        fire({ x: 0.75, y: 0.5 });
        setTimeout(() => fire({ x: 0.5, y: 0.4 }), 220);
      } catch {
        /* noop */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, trigger]);

  // Close on ESC
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  async function handleSubmit() {
    if (rating === null || submitting) return;
    setSubmitting(true);
    try {
      await onSubmit(rating, comment.trim());
      setSubmitted(true);
      setTimeout(onClose, 1400);
    } finally {
      setSubmitting(false);
    }
  }

  const stars = [1, 2, 3, 4, 5];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="aha-modal-title"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/55 px-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
      >
        {/* Header */}
        <div className="relative px-6 pt-6 pb-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-br from-indigo-500/10 via-violet-500/10 to-orange-500/10 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-indigo-700">
            <Sparkles className="size-3" strokeWidth={2.4} />
            {prompt.badge}
          </span>
          <h2
            id="aha-modal-title"
            className="mt-3 text-xl font-semibold tracking-tight text-slate-900"
          >
            {prompt.title}
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-slate-500">
            {prompt.body}
          </p>
        </div>

        {/* Body */}
        <div className="space-y-5 px-6 pt-4 pb-6">
          {!submitted ? (
            <>
              <div>
                <div className="mb-2 text-[12px] font-medium text-slate-700">
                  {prompt.ratingLabel}
                </div>
                <div className="flex items-center gap-1.5">
                  {stars.map((n) => {
                    const filled = (hover ?? rating ?? 0) >= n;
                    return (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setRating(n)}
                        onMouseEnter={() => setHover(n)}
                        onMouseLeave={() => setHover(null)}
                        aria-label={`${n} von 5`}
                        className={cn(
                          "inline-flex size-10 items-center justify-center rounded-xl border transition-all",
                          filled
                            ? "border-orange-200 bg-orange-50 text-orange-500"
                            : "border-slate-200 bg-white text-slate-300 hover:border-slate-300",
                        )}
                      >
                        <Star
                          className="size-5"
                          strokeWidth={filled ? 2.2 : 1.6}
                          fill={filled ? "currentColor" : "transparent"}
                        />
                      </button>
                    );
                  })}
                  <span className="ml-3 text-[12px] text-slate-400">
                    {rating ? `${rating} / 5` : "—"}
                  </span>
                </div>
              </div>

              <div>
                <label
                  htmlFor="aha-comment"
                  className="mb-1.5 block text-[12px] font-medium text-slate-700"
                >
                  Optionaler Kommentar
                </label>
                <textarea
                  id="aha-comment"
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder={prompt.commentPlaceholder}
                  rows={3}
                  maxLength={2000}
                  className="block w-full resize-none rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                />
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="text-[12px] font-medium text-slate-400 hover:text-slate-700"
                >
                  später
                </button>
                <Button
                  variant="primary"
                  size="lg"
                  disabled={rating === null || submitting}
                  onClick={handleSubmit}
                >
                  {submitting ? "Wird gesendet..." : "Feedback senden"}
                </Button>
              </div>
            </>
          ) : (
            <div className="flex items-center gap-3 rounded-xl border border-emerald-100 bg-emerald-50 px-4 py-4">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500 text-white">
                <Sparkles className="size-4" strokeWidth={2.2} />
              </div>
              <div>
                <div className="text-[13px] font-semibold text-emerald-900">
                  Danke!
                </div>
                <div className="text-[12px] text-emerald-700">
                  Dein Feedback ist beim Zovany-Team gelandet.
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
