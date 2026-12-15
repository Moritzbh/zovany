"use client";

import { useState, useRef, useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  MessageSquarePlus,
  Bug,
  Lightbulb,
  Sparkles,
  Heart,
  HelpCircle,
  Star,
  Send,
  Loader2,
  CheckCircle2,
  ArrowLeft,
} from "lucide-react";
import { cn } from "@/lib/utils";

const CATEGORIES = [
  { key: "bug", label: "Bug melden", icon: Bug, color: "text-red-500 bg-red-50 border-red-200 hover:bg-red-100" },
  { key: "improvement", label: "Verbesserung", icon: Lightbulb, color: "text-amber-600 bg-amber-50 border-amber-200 hover:bg-amber-100" },
  { key: "feature_request", label: "Feature-Wunsch", icon: Sparkles, color: "text-indigo-600 bg-indigo-50 border-indigo-200 hover:bg-indigo-100" },
  { key: "praise", label: "Lob", icon: Heart, color: "text-emerald-600 bg-emerald-50 border-emerald-200 hover:bg-emerald-100" },
  { key: "other", label: "Sonstiges", icon: HelpCircle, color: "text-slate-500 bg-slate-50 border-slate-200 hover:bg-slate-100" },
];

export function FeedbackButton() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<"category" | "form" | "done">("category");
  const [category, setCategory] = useState("");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [rating, setRating] = useState(0);
  const [hoveredStar, setHoveredStar] = useState(0);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);

  // Open on `?openFeedback=1` (used by checklist + day-7 nudge to deep-link
  // straight into the feedback flow). After opening we strip the param so
  // a refresh doesn't re-open.
  useEffect(() => {
    if (searchParams?.get("openFeedback") === "1") {
      setOpen(true);
      const params = new URLSearchParams(searchParams.toString());
      params.delete("openFeedback");
      const qs = params.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname);
    }
  }, [searchParams, pathname, router]);

  function reset() {
    setStep("category");
    setCategory("");
    setTitle("");
    setBody("");
    setRating(0);
    setHoveredStar(0);
    setError("");
  }

  function handleClose() {
    setOpen(false);
    setTimeout(reset, 200);
  }

  function selectCategory(key: string) {
    setCategory(key);
    setStep("form");
  }

  // Close on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        handleClose();
      }
    }
    if (open) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => document.removeEventListener("mousedown", handleClickOutside);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  async function handleSubmit() {
    if (!title.trim() || !body.trim()) {
      setError("Bitte Titel und Beschreibung ausfüllen.");
      return;
    }

    setSending(true);
    setError("");

    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category,
          title: title.trim(),
          body: body.trim(),
          page: pathname,
          rating: rating || null,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        setError(data.error || "Fehler beim Senden.");
        return;
      }

      setStep("done");
    } catch {
      setError("Verbindungsfehler. Bitte versuche es erneut.");
    } finally {
      setSending(false);
    }
  }

  const selectedCat = CATEGORIES.find((c) => c.key === category);

  return (
    <div className="relative" ref={containerRef}>
      {/* Trigger Button */}
      <button
        onClick={() => {
          if (open) {
            handleClose();
          } else {
            reset();
            setOpen(true);
          }
        }}
        className={cn(
          "flex items-center justify-center rounded-lg p-2 transition-colors duration-200 outline-none",
          open
            ? "bg-indigo-50 text-indigo-600"
            : "text-slate-400 hover:bg-slate-50 hover:text-slate-600"
        )}
        title="Feedback geben"
      >
        <MessageSquarePlus className="h-[18px] w-[18px]" />
      </button>

      {/* Dropdown Panel */}
      {open && (
        <div className="absolute right-0 top-full mt-2 w-[340px] rounded-xl border border-slate-100 bg-white shadow-2xl z-50 animate-in fade-in slide-in-from-top-2 duration-200 overflow-hidden">
          {/* Header */}
          <div className="border-b border-slate-100 bg-slate-50/50 px-4 py-3">
            <h3 className="text-[13px] font-semibold text-slate-900">
              {step === "category" && "Feedback geben"}
              {step === "form" && selectedCat && (
                <span className="flex items-center gap-2">
                  <selectedCat.icon className="h-3.5 w-3.5" />
                  {selectedCat.label}
                </span>
              )}
              {step === "done" && "Vielen Dank!"}
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-400">
              {step === "category" && "Hilf uns, Zovany besser zu machen"}
              {step === "form" && "Beschreibe dein Anliegen"}
              {step === "done" && "Dein Feedback hilft uns weiter."}
            </p>
          </div>

          {/* Content */}
          <div className="p-4">
            {/* Step 1: Category Selection */}
            {step === "category" && (
              <div className="space-y-1.5">
                {CATEGORIES.map((cat) => (
                  <button
                    key={cat.key}
                    onClick={() => selectCategory(cat.key)}
                    className={`flex w-full items-center gap-3 rounded-lg border px-3.5 py-2.5 text-left text-[13px] font-medium transition-all ${cat.color}`}
                  >
                    <cat.icon className="h-4 w-4 shrink-0" />
                    {cat.label}
                  </button>
                ))}
              </div>
            )}

            {/* Step 2: Feedback Form */}
            {step === "form" && (
              <div className="space-y-3">
                {/* Back button */}
                <button
                  onClick={() => setStep("category")}
                  className="flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-600 transition-colors"
                >
                  <ArrowLeft className="h-3 w-3" />
                  Kategorie ändern
                </button>

                {/* Title */}
                <input
                  type="text"
                  placeholder="Kurzer Titel…"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={120}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-[13px] text-slate-900 placeholder:text-slate-400 outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-200 transition-all"
                />

                {/* Body */}
                <textarea
                  placeholder="Beschreibe dein Feedback im Detail…"
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  rows={3}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-[13px] text-slate-900 placeholder:text-slate-400 outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-200 transition-all resize-none"
                />

                {/* Rating */}
                <div className="flex items-center gap-3">
                  <span className="text-[11px] font-medium text-slate-400">
                    Zufriedenheit
                  </span>
                  <div className="flex gap-0.5">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        onMouseEnter={() => setHoveredStar(star)}
                        onMouseLeave={() => setHoveredStar(0)}
                        onClick={() => setRating(star === rating ? 0 : star)}
                        className="p-0.5 transition-transform hover:scale-110"
                      >
                        <Star
                          className={`h-4 w-4 transition-colors ${
                            star <= (hoveredStar || rating)
                              ? "fill-amber-400 text-amber-400"
                              : "text-slate-200"
                          }`}
                        />
                      </button>
                    ))}
                  </div>
                  <span className="text-[10px] text-slate-300 ml-auto">optional</span>
                </div>

                {/* Error */}
                {error && (
                  <p className="text-[11px] text-red-500">{error}</p>
                )}

                {/* Submit */}
                <button
                  onClick={handleSubmit}
                  disabled={sending || !title.trim() || !body.trim()}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-[13px] font-medium text-white hover:bg-indigo-700 disabled:opacity-40 transition-all"
                >
                  {sending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  Senden
                </button>

                {/* Page context */}
                <p className="text-[10px] text-slate-300 text-center">
                  Seite: {pathname}
                </p>
              </div>
            )}

            {/* Step 3: Success */}
            {step === "done" && (
              <div className="text-center py-3">
                <div className="mx-auto mb-2.5 flex h-10 w-10 items-center justify-center rounded-full bg-emerald-50">
                  <CheckCircle2 className="h-5 w-5 text-emerald-500" />
                </div>
                <p className="text-[13px] font-medium text-slate-900 mb-0.5">
                  Feedback erhalten!
                </p>
                <p className="text-[11px] text-slate-400 mb-4">
                  Wir schauen es uns an.
                </p>
                <div className="flex gap-2">
                  <button
                    onClick={() => reset()}
                    className="flex-1 rounded-lg border border-slate-200 px-3 py-1.5 text-[12px] font-medium text-slate-600 hover:bg-slate-50 transition-all"
                  >
                    Weiteres Feedback
                  </button>
                  <button
                    onClick={handleClose}
                    className="flex-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-[12px] font-medium text-white hover:bg-indigo-700 transition-all"
                  >
                    Fertig
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
