"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  ArrowRight,
  ArrowLeft,
  Loader2,
  Sparkles,
  Calendar,
  CheckCircle2,
  Palette,
  Minus,
  Plus,
  AlertCircle,
  Image as ImageIcon,
  Wallet,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CreativeCard } from "./creative-card";
import { SingleCreativeCreator } from "./single-creative-creator";
import { BrainIntroDialog } from "./brain-intro-dialog";
import { AgencyNoteButton } from "@/components/features/agency-note-button";
import { AgencyNoteEditor } from "@/components/features/agency-note-editor";
import { AgencyNoteDisplay } from "@/components/features/agency-note-display";
import type { CreativeSuggestion, CreativeBatchData } from "@/types";

interface CreativeFlowProps {
  clientId: string;
  clientName: string;
  strategy: {
    id: string;
    status: string;
  } | null;
}

type Phase = "suggest" | "startDate" | "generating" | "review" | "calendar";

function getNextMonday(): string {
  const d = new Date();
  const dayOfWeek = d.getDay();
  const diff = dayOfWeek === 0 ? 1 : 8 - dayOfWeek;
  d.setDate(d.getDate() + diff);
  return d.toISOString().split("T")[0];
}

function getNextWeek(): string {
  const d = new Date();
  d.setDate(d.getDate() + 7);
  return d.toISOString().split("T")[0];
}

function getToday(): string {
  return new Date().toISOString().split("T")[0];
}

export function CreativeFlow({ clientId, clientName, strategy }: CreativeFlowProps) {
  const [phase, setPhase] = useState<Phase>("suggest");
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [, setDirection] = useState<"forward" | "backward">("forward");
  const [isLoadingExisting, setIsLoadingExisting] = useState(true);

  // Suggest phase
  const [suggestion, setSuggestion] = useState<CreativeSuggestion | null>(null);
  const [isLoadingSuggestion, setIsLoadingSuggestion] = useState(false);
  const [weeklyCount, setWeeklyCount] = useState<number>(5);
  const [suggestionError, setSuggestionError] = useState<string | null>(null);

  // Start date phase
  const [startDate, setStartDate] = useState(getToday());

  // Generating phase
  const [batchId, setBatchId] = useState<string | null>(null);
  const [batch, setBatch] = useState<CreativeBatchData | null>(null);
  const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Error
  const [error, setError] = useState<string | null>(null);

  // Single creative dialog
  const [singleCreativeOpen, setSingleCreativeOpen] = useState(false);

  // Brain intro dialog
  const [showBrainIntro, setShowBrainIntro] = useState(false);

  // Agency notes
  const [noteEditorOpen, setNoteEditorOpen] = useState(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [notes, setNotes] = useState<any[]>([]);

  const fetchNotes = useCallback(async () => {
    try {
      const res = await fetch(`/api/clients/${clientId}/notes?context=CREATIVES`);
      if (res.ok) {
        const data = await res.json();
        setNotes(data.notes ?? []);
      }
    } catch {
      // Ignore fetch errors
    }
  }, [clientId]);

  useEffect(() => {
    fetchNotes();
  }, [fetchNotes]);

  const animatePhase = useCallback(
    (next: Phase) => {
      if (isTransitioning) return;
      const phases: Phase[] = ["suggest", "startDate", "generating", "review", "calendar"];
      setDirection(phases.indexOf(next) > phases.indexOf(phase) ? "forward" : "backward");
      setIsTransitioning(true);
      setTimeout(() => {
        setPhase(next);
        setTimeout(() => setIsTransitioning(false), 50);
      }, 200);
    },
    [phase, isTransitioning]
  );

  // -- Load existing batch on mount --
  useEffect(() => {
    const loadExistingBatch = async () => {
      try {
        const res = await fetch(`/api/ai/creatives/latest?clientId=${clientId}`);
        if (!res.ok) return;
        const data = await res.json();

        if (data.batch) {
          setBatchId(data.batch.id);
          setBatch(data.batch);
          setWeeklyCount(data.batch.weeklyCount);

          if (data.batch.status === "COMPLETED" || data.batch.status === "IMAGES_PENDING") {
            const hasApproved = data.batch.creatives.some(
              (c: { status: string }) => c.status === "APPROVED"
            );
            setPhase(hasApproved ? "calendar" : "review");
          } else if (data.batch.status === "GENERATING") {
            setPhase("generating");
          } else if (data.batch.status === "FAILED") {
            // Failed batch — allow restart from suggest phase
            setPhase("suggest");
          }
        } else {
          // Check if brain intro should be shown
          const introSeen = localStorage.getItem(`zovany_brain_intro_${clientId}`);
          if (!introSeen) {
            setShowBrainIntro(true);
          }
        }
      } catch {
        // Ignore — just start fresh
      } finally {
        setIsLoadingExisting(false);
      }
    };

    loadExistingBatch();
  }, [clientId]);

  // -- Phase: suggest --
  useEffect(() => {
    if (isLoadingExisting) return;
    if (phase !== "suggest" || suggestion || isLoadingSuggestion || !strategy) return;

    const fetchSuggestion = async () => {
      setIsLoadingSuggestion(true);
      setSuggestionError(null);
      try {
        const res = await fetch("/api/ai/creatives/suggest", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ clientId, strategyId: strategy.id }),
        });
        if (!res.ok) throw new Error("Fehler beim Laden der Empfehlung");
        const data = await res.json();
        setSuggestion(data.suggestion);
        setWeeklyCount(data.suggestion.weeklyCount);
      } catch (err) {
        setSuggestionError(err instanceof Error ? err.message : "Unbekannter Fehler");
      } finally {
        setIsLoadingSuggestion(false);
      }
    };

    fetchSuggestion();
  }, [phase, suggestion, isLoadingSuggestion, strategy, clientId, isLoadingExisting]);

  // -- Phase: generating (polling) --
  useEffect(() => {
    if (phase !== "generating" || !batchId) return;

    const poll = async () => {
      try {
        const res = await fetch(`/api/ai/creatives/batch/${batchId}`);
        if (!res.ok) return;
        const data = await res.json();
        setBatch(data.batch);

        // Auto-check images for creatives that are generating and have a nanoBananaTaskId
        const generatingCreatives = (data.batch.creatives || []).filter(
          (c: { status: string; nanoBananaTaskId?: string; imageUrl?: string | null }) =>
            c.nanoBananaTaskId && !c.imageUrl
        );
        for (const c of generatingCreatives) {
          fetch("/api/ai/creatives/check-image", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ creativeId: c.id }),
          }).catch(() => {});
        }

        if (data.batch.status === "COMPLETED" || data.batch.status === "IMAGES_PENDING") {
          if (pollingRef.current) clearInterval(pollingRef.current);
          toast.success(data.batch.status === "IMAGES_PENDING"
            ? "Texte fertig! Bilder werden geladen..."
            : "Alle Creatives wurden generiert!");
          setTimeout(() => animatePhase("review"), 1000);
        } else if (data.batch.status === "FAILED") {
          if (pollingRef.current) clearInterval(pollingRef.current);
          toast.error("Creative-Generierung fehlgeschlagen");
          setError("Die Generierung ist fehlgeschlagen. Bitte versuche es erneut.");
        }
      } catch {
        // Ignore polling errors
      }
    };

    poll(); // Initial fetch
    pollingRef.current = setInterval(poll, 3000);

    return () => {
      if (pollingRef.current) clearInterval(pollingRef.current);
    };
  }, [phase, batchId, animatePhase]);

  // -- Start generation --
  const startGeneration = async () => {
    if (!strategy) return;
    setError(null);

    try {
      const res = await fetch("/api/ai/creatives/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientId,
          strategyId: strategy.id,
          weeklyCount,
          startDate,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        if (errData.code === "INSUFFICIENT_BALANCE" || res.status === 402) {
          setError("INSUFFICIENT_BALANCE");
          return;
        }
        throw new Error(errData.error || "Generierung konnte nicht gestartet werden");
      }
      const data = await res.json();
      setBatchId(data.batchId);
      animatePhase("generating");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unbekannter Fehler");
    }
  };

  // -- Batch refresh helper --
  const refreshBatch = useCallback(async () => {
    if (!batchId) return;
    try {
      const res = await fetch(`/api/ai/creatives/batch/${batchId}`);
      if (res.ok) {
        const data = await res.json();
        setBatch(data.batch);
      }
    } catch {
      // ignore
    }
  }, [batchId]);

  // -- Callback when any creative loads its image --
  const handleImageReady = useCallback(() => {
    // Re-fetch batch to get updated statuses
    refreshBatch();
  }, [refreshBatch]);

  // -- Review-phase polling: refresh if creatives still loading --
  useEffect(() => {
    if (phase !== "review" || !batch) return;
    const hasGenerating = batch.creatives.some(
      (c: { status: string }) => c.status === "GENERATING"
    );
    if (!hasGenerating) return;

    const interval = setInterval(refreshBatch, 10000);
    return () => clearInterval(interval);
  }, [phase, batch, refreshBatch]);

  // -- Actions --
  const handleApprove = async (creativeId: string) => {
    if (!batchId) return;
    try {
      await fetch(`/api/ai/creatives/batch/${batchId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ creativeId, action: "approve" }),
      });
      // Refresh batch
      const res = await fetch(`/api/ai/creatives/batch/${batchId}`);
      const data = await res.json();
      setBatch(data.batch);
    } catch {
      toast.error("Fehler beim Freigeben");
    }
  };

  const handleReject = async (creativeId: string) => {
    if (!batchId) return;
    try {
      await fetch(`/api/ai/creatives/batch/${batchId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ creativeId, action: "reject" }),
      });
      const res = await fetch(`/api/ai/creatives/batch/${batchId}`);
      const data = await res.json();
      setBatch(data.batch);
    } catch {
      toast.error("Fehler beim Ablehnen");
    }
  };

  const handleRegenerate = async (creativeId: string) => {
    try {
      await fetch("/api/ai/creatives/regenerate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ creativeId }),
      });
      toast.info("Creative wird neu generiert...");
      // Start polling again briefly
      if (batchId) {
        const pollRegen = setInterval(async () => {
          const res = await fetch(`/api/ai/creatives/batch/${batchId}`);
          const data = await res.json();
          setBatch(data.batch);
          const creative = data.batch.creatives.find((c: { id: string; status: string }) => c.id === creativeId);
          if (creative && creative.status !== "GENERATING") {
            clearInterval(pollRegen);
          }
        }, 3000);
        setTimeout(() => clearInterval(pollRegen), 60000);
      }
    } catch {
      toast.error("Fehler beim Neu-Generieren");
    }
  };

  const handleEdit = async (creativeId: string, fields: { headline?: string; primaryText?: string; callToAction?: string }) => {
    if (!batchId) return;
    try {
      await fetch(`/api/ai/creatives/batch/${batchId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ creativeId, action: "edit", editedFields: fields }),
      });
      const res = await fetch(`/api/ai/creatives/batch/${batchId}`);
      const data = await res.json();
      setBatch(data.batch);
      toast.success("Änderungen gespeichert");
    } catch {
      toast.error("Fehler beim Speichern");
    }
  };

  const handleApproveAll = async () => {
    if (!batch || !batchId) return;
    const unapproved = batch.creatives.filter(
      (c) => c.status === "GENERATED"
    );
    for (const c of unapproved) {
      await fetch(`/api/ai/creatives/batch/${batchId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ creativeId: c.id, action: "approve" }),
      });
    }
    const res = await fetch(`/api/ai/creatives/batch/${batchId}`);
    const data = await res.json();
    setBatch(data.batch);
    toast.success("Alle Creatives freigegeben!");
  };

  // Loading existing batch
  if (isLoadingExisting) {
    return (
      <div className="flex min-h-[400px] flex-col items-center justify-center px-6 py-12">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        <p className="mt-4 text-sm text-muted-foreground">Lade Creatives...</p>
      </div>
    );
  }

  // No strategy guard
  if (!strategy) {
    return (
      <div className="flex min-h-[400px] flex-col items-center justify-center px-6 py-12">
        <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-2xl bg-muted">
          <Palette className="h-6 w-6 text-muted-foreground" />
        </div>
        <h2 className="mt-4 text-center text-2xl font-semibold tracking-tight">
          Erstelle zuerst eine Strategie
        </h2>
        <p className="mt-2 text-center text-muted-foreground">
          Creatives basieren auf deiner Strategie. Gehe zurück zu Schritt 2.
        </p>
      </div>
    );
  }

  const transitionClasses = isTransitioning
    ? "opacity-0 translate-y-4"
    : "opacity-100 translate-y-0";

  const generatedCount = batch?.creatives.filter((c) => c.status !== "GENERATING").length ?? 0;
  const totalCount = batch?.creatives.length ?? weeklyCount;
  const approvedCount = batch?.creatives.filter((c) => c.status === "APPROVED").length ?? 0;

  return (
    <div className="flex flex-col items-center px-6 py-8">
      {/* Brain Intro Dialog */}
      <BrainIntroDialog
        open={showBrainIntro}
        onComplete={() => {
          localStorage.setItem(`zovany_brain_intro_${clientId}`, "true");
          setShowBrainIntro(false);
        }}
        clientName={clientName}
        brainSummary={suggestion?.brainSummary}
        dataSourcesUsed={suggestion?.dataSourcesUsed}
        isLoading={isLoadingSuggestion}
      />

      {/* Top action bar */}
      <div className="mb-6 flex w-full max-w-2xl justify-end gap-2">
        {phase === "review" && (
          <AgencyNoteButton onClick={() => setNoteEditorOpen(true)} noteCount={notes.length} />
        )}
        <Button
          variant="outline"
          size="sm"
          className="gap-1.5"
          onClick={() => setSingleCreativeOpen(true)}
        >
          <Plus className="h-3.5 w-3.5" />
          Einzelnes Creative
        </Button>
      </div>

      {/* Agency Note Editor */}
      <AgencyNoteEditor
        clientId={clientId}
        context="CREATIVES"
        open={noteEditorOpen}
        onOpenChange={setNoteEditorOpen}
        onSaved={fetchNotes}
      />

      {/* Single Creative Dialog */}
      <SingleCreativeCreator
        clientId={clientId}
        strategyId={strategy.id}
        open={singleCreativeOpen}
        onOpenChange={setSingleCreativeOpen}
        onCreated={() => {
          // Refresh batch if we have one
          if (batchId) {
            fetch(`/api/ai/creatives/batch/${batchId}`)
              .then((r) => r.json())
              .then((d) => setBatch(d.batch))
              .catch(() => {});
          }
        }}
      />

      {/* Phase progress dots */}
      <div className="mb-12 flex items-center gap-2.5">
        {(["suggest", "startDate", "generating", "review", "calendar"] as Phase[]).map((p, i) => (
          <div
            key={p}
            className={`h-2 w-2 rounded-full transition-all duration-300 ${
              (["suggest", "startDate", "generating", "review", "calendar"] as Phase[]).indexOf(phase) >= i
                ? "bg-foreground scale-110"
                : "bg-muted-foreground/25"
            }`}
          />
        ))}
      </div>

      {/* Phase content */}
      <div className={`w-full transition-all duration-300 ease-out ${transitionClasses}`}>
        {/* === SUGGEST PHASE === */}
        {phase === "suggest" && (
          <div className="mx-auto flex max-w-xl flex-col items-center">
            <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-2xl bg-muted">
              <Sparkles className="h-6 w-6 text-foreground" />
            </div>
            <h2 className="mt-4 text-center text-3xl font-semibold tracking-tight">
              Wie viele Creatives pro Woche?
            </h2>
            <p className="mt-2 text-center text-muted-foreground">
              Basierend auf deinem Ziel und Budget empfehlen wir:
            </p>

            {isLoadingSuggestion ? (
              <div className="mt-10 flex flex-col items-center gap-3">
                <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                <span className="text-sm text-muted-foreground">
                  AI analysiert deine Strategie...
                </span>
              </div>
            ) : suggestionError ? (
              <div className="mt-8 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50/50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
                <AlertCircle className="h-4 w-4 shrink-0" />
                {suggestionError}
              </div>
            ) : suggestion ? (
              <>
                {/* Count stepper */}
                <div className="mt-10 flex items-center gap-4">
                  <button
                    onClick={() => setWeeklyCount((c) => Math.max(1, c - 1))}
                    className="flex h-10 w-10 items-center justify-center rounded-full border border-border transition-colors hover:bg-muted"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <div className="flex flex-col items-center">
                    <span className="text-5xl font-bold tracking-tight">
                      {weeklyCount}
                    </span>
                    <span className="text-sm text-muted-foreground">
                      pro Woche
                    </span>
                  </div>
                  <button
                    onClick={() => setWeeklyCount((c) => Math.min(15, c + 1))}
                    className="flex h-10 w-10 items-center justify-center rounded-full border border-border transition-colors hover:bg-muted"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>

                {/* AI reasoning */}
                <div className="mt-6 w-full rounded-xl border border-border/60 bg-muted/30 px-5 py-4">
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    {suggestion.reasoning}
                  </p>
                </div>

                {/* Data sources */}
                {suggestion?.dataSourcesUsed && (
                  <div className="flex flex-wrap gap-1.5 mt-3">
                    {suggestion.dataSourcesUsed.filter(d => d.available).map((ds) => (
                      <span key={ds.name} className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 border border-indigo-100">
                        {ds.name}
                      </span>
                    ))}
                  </div>
                )}

                {/* Breakdown */}
                <div className="mt-4 flex w-full flex-wrap gap-2">
                  {suggestion.breakdown.map((b, i) => (
                    <div
                      key={i}
                      className="flex items-center gap-2 rounded-xl border border-border/60 px-4 py-2.5"
                    >
                      <span className="text-lg font-semibold">{b.count}x</span>
                      <div>
                        <p className="text-sm font-medium">{b.type}</p>
                        <p className="text-xs text-muted-foreground">
                          {b.description}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>

                <Button
                  onClick={() => animatePhase("startDate")}
                  className="mt-10 rounded-xl"
                >
                  Weiter
                  <ArrowRight className="ml-1.5 h-4 w-4" />
                </Button>
              </>
            ) : null}
          </div>
        )}

        {/* === START DATE PHASE === */}
        {phase === "startDate" && (
          <div className="mx-auto flex max-w-xl flex-col items-center">
            <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-2xl bg-muted">
              <Calendar className="h-6 w-6 text-foreground" />
            </div>
            <h2 className="mt-4 text-center text-3xl font-semibold tracking-tight">
              Wann soll es losgehen?
            </h2>
            <p className="mt-2 text-center text-muted-foreground">
              Wähle das Startdatum für deine Creatives
            </p>

            <div className="mt-10 w-full max-w-xs">
              <Input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                min={getToday()}
                className="rounded-xl text-center text-lg font-medium h-14"
              />
            </div>

            <div className="mt-6 flex flex-wrap justify-center gap-2">
              {[
                { label: "Ab heute", value: getToday() },
                { label: "Nächsten Montag", value: getNextMonday() },
                { label: "In einer Woche", value: getNextWeek() },
              ].map((chip) => (
                <button
                  key={chip.label}
                  onClick={() => setStartDate(chip.value)}
                  className={`rounded-full border px-4 py-1.5 text-sm font-medium transition-all duration-200 ${
                    startDate === chip.value
                      ? "border-foreground bg-foreground text-background"
                      : "border-border hover:border-foreground/30"
                  }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>

            {error === "INSUFFICIENT_BALANCE" ? (
              <BalanceErrorBanner />
            ) : error ? (
              <div className="mt-6 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50/50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
                <AlertCircle className="h-4 w-4 shrink-0" />
                {error}
              </div>
            ) : null}

            <div className="mt-10 flex items-center gap-3">
              <Button
                variant="outline"
                onClick={() => animatePhase("suggest")}
                className="rounded-xl"
              >
                <ArrowLeft className="mr-1.5 h-4 w-4" />
                Zurück
              </Button>
              <Button onClick={startGeneration} className="rounded-xl">
                <Sparkles className="mr-1.5 h-4 w-4" />
                Creatives generieren
              </Button>
            </div>
          </div>
        )}

        {/* === GENERATING PHASE === */}
        {phase === "generating" && (
          <div className="mx-auto flex max-w-4xl flex-col items-center">
            <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-2xl bg-muted">
              <Loader2 className="h-6 w-6 animate-spin text-foreground" />
            </div>
            <h2 className="mt-4 text-center text-3xl font-semibold tracking-tight">
              Creatives werden generiert
            </h2>
            <p className="mt-2 text-center text-muted-foreground">
              {generatedCount} von {totalCount} Creatives fertig
            </p>

            {/* Progress bar */}
            <div className="mt-6 h-2 w-full max-w-md overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-foreground transition-all duration-500 ease-out"
                style={{
                  width: `${totalCount > 0 ? (generatedCount / totalCount) * 100 : 0}%`,
                }}
              />
            </div>

            {/* Progressive grid */}
            {batch && batch.creatives.length > 0 && (
              <div className="mt-10 w-full columns-1 gap-4 sm:columns-2 lg:columns-3 [&>*]:mb-4 [&>*]:break-inside-avoid">
                {batch.creatives.map((creative) => (
                  <CreativeCard
                    key={creative.id}
                    creative={creative}
                    showActions={false}
                    onImageReady={handleImageReady}
                  />
                ))}
              </div>
            )}

            {error === "INSUFFICIENT_BALANCE" ? (
              <BalanceErrorBanner />
            ) : error ? (
              <div className="mt-6 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50/50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
                <AlertCircle className="h-4 w-4 shrink-0" />
                {error}
              </div>
            ) : null}
          </div>
        )}

        {/* === REVIEW PHASE === */}
        {phase === "review" && batch && (
          <div className="mx-auto flex max-w-5xl flex-col">
            <div className="mb-8 flex flex-col items-center">
              <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-2xl bg-muted">
                <CheckCircle2 className="h-6 w-6 text-foreground" />
              </div>
              <h2 className="mt-4 text-center text-3xl font-semibold tracking-tight">
                Creatives prüfen &amp; freigeben
              </h2>
              <p className="mt-2 text-center text-muted-foreground">
                {approvedCount} von {totalCount} freigegeben
              </p>

              {/* Bulk actions */}
              <div className="mt-6 flex items-center gap-3">
                <Button
                  onClick={handleApproveAll}
                  className="rounded-xl bg-emerald-600 hover:bg-emerald-700"
                >
                  <CheckCircle2 className="mr-1.5 h-4 w-4" />
                  Alle freigeben
                </Button>
                {approvedCount > 0 && (
                  <Button
                    variant="outline"
                    onClick={() => animatePhase("calendar")}
                    className="rounded-xl"
                  >
                    Zum Kalender
                    <ArrowRight className="ml-1.5 h-4 w-4" />
                  </Button>
                )}
              </div>
            </div>

            {/* Creative grid */}
            <div className="columns-1 gap-4 sm:columns-2 lg:columns-3 [&>*]:mb-4 [&>*]:break-inside-avoid">
              {batch.creatives.map((creative) => (
                <CreativeCard
                  key={creative.id}
                  creative={creative}
                  onApprove={handleApprove}
                  onReject={handleReject}
                  onRegenerate={handleRegenerate}
                  onEdit={handleEdit}
                  onImageReady={handleImageReady}
                />
              ))}
            </div>

            {/* Agency Notes */}
            {notes.length > 0 && (
              <div className="mt-8">
                <AgencyNoteDisplay notes={notes} clientId={clientId} context="CREATIVES" onNoteUpdated={fetchNotes} />
              </div>
            )}
          </div>
        )}

        {/* === CALENDAR PHASE === */}
        {phase === "calendar" && batch && (
          <div className="mx-auto flex max-w-5xl flex-col">
            <div className="mb-8 flex flex-col items-center">
              <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-2xl bg-muted">
                <Calendar className="h-6 w-6 text-foreground" />
              </div>
              <h2 className="mt-4 text-center text-3xl font-semibold tracking-tight">
                Dein Content-Kalender
              </h2>
              <p className="mt-2 text-center text-muted-foreground">
                {approvedCount} Creatives geplant
              </p>
            </div>

            {/* Week timeline */}
            <div className="space-y-4">
              {(() => {
                // Group creatives by week
                const approvedCreatives = batch.creatives
                  .filter((c) => c.status === "APPROVED")
                  .sort((a, b) => new Date(a.scheduledDate).getTime() - new Date(b.scheduledDate).getTime());

                const weeks: Map<string, typeof approvedCreatives> = new Map();
                approvedCreatives.forEach((c) => {
                  const date = new Date(c.scheduledDate);
                  const weekStart = new Date(date);
                  weekStart.setDate(date.getDate() - date.getDay() + 1); // Monday
                  const weekKey = weekStart.toISOString().split("T")[0];
                  if (!weeks.has(weekKey)) weeks.set(weekKey, []);
                  weeks.get(weekKey)!.push(c);
                });

                return Array.from(weeks.entries()).map(([weekKey, creatives]) => {
                  const weekStart = new Date(weekKey);
                  const weekEnd = new Date(weekStart);
                  weekEnd.setDate(weekStart.getDate() + 6);

                  return (
                    <div key={weekKey} className="rounded-2xl border border-border/60 p-5">
                      <h3 className="mb-4 text-sm font-medium text-muted-foreground">
                        {weekStart.toLocaleDateString("de-DE", { day: "2-digit", month: "long" })}
                        {" – "}
                        {weekEnd.toLocaleDateString("de-DE", { day: "2-digit", month: "long" })}
                      </h3>

                      <div className="grid grid-cols-7 gap-2">
                        {["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"].map((day, i) => {
                          const dayDate = new Date(weekStart);
                          dayDate.setDate(weekStart.getDate() + i);
                          const dayCreatives = creatives.filter((c) => {
                            const cDate = new Date(c.scheduledDate);
                            return cDate.toDateString() === dayDate.toDateString();
                          });

                          return (
                            <div key={day} className="min-h-[80px]">
                              <p className="mb-1.5 text-center text-[10px] font-medium text-muted-foreground uppercase">
                                {day}
                              </p>
                              <p className="mb-2 text-center text-xs text-muted-foreground">
                                {dayDate.getDate()}.
                              </p>
                              <div className="space-y-1.5">
                                {dayCreatives.map((c) => (
                                  <div
                                    key={c.id}
                                    className="group relative overflow-hidden rounded-lg border border-border/40 bg-card transition-all hover:shadow-sm cursor-pointer"
                                  >
                                    {c.imageUrl ? (
                                      <div className="aspect-square overflow-hidden">
                                        <img
                                          src={c.imageUrl}
                                          alt={c.headline}
                                          className="h-full w-full object-cover"
                                        />
                                      </div>
                                    ) : (
                                      <div className="flex aspect-square items-center justify-center bg-muted">
                                        <ImageIcon className="h-3 w-3 text-muted-foreground/30" />
                                      </div>
                                    )}
                                    <div className="p-1">
                                      <Badge
                                        variant="secondary"
                                        className="rounded text-[7px] px-1 py-0"
                                      >
                                        {c.platform}
                                      </Badge>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                });
              })()}
            </div>

            {/* Back to review */}
            <div className="mt-8 flex justify-center">
              <Button
                variant="outline"
                onClick={() => animatePhase("review")}
                className="rounded-xl"
              >
                <ArrowLeft className="mr-1.5 h-4 w-4" />
                Zurück zur Übersicht
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function BalanceErrorBanner() {
  const router = useRouter();
  return (
    <div className="mt-6 flex items-center justify-between gap-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-4">
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-100">
          <Wallet className="h-4.5 w-4.5 text-amber-600" />
        </div>
        <div>
          <p className="text-sm font-medium text-amber-900">Nicht genügend Credits</p>
          <p className="text-xs text-amber-700">Lade Credits auf, um die KI-Generierung zu starten.</p>
        </div>
      </div>
      <Button
        size="sm"
        onClick={() => router.push("/settings?tab=billing")}
        className="shrink-0 rounded-xl bg-amber-600 text-white hover:bg-amber-700"
      >
        Credits aufladen
      </Button>
    </div>
  );
}
