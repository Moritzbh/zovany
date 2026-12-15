"use client";

import { useState, useEffect, useCallback } from "react";
import { useSession } from "next-auth/react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { StyleguideView } from "@/components/features/styleguide-view";
import { AiProcessingAnimation } from "@/components/ui/ai-processing-animation";
import { AgencyNoteButton } from "@/components/features/agency-note-button";
import { AgencyNoteEditor } from "@/components/features/agency-note-editor";
import { AgencyNoteDisplay } from "@/components/features/agency-note-display";
import { ManualBrandForm } from "@/components/clients/manual-brand-form";
import { AlertTriangle, RefreshCw, Loader2, CheckCircle2, XCircle, Clock } from "lucide-react";
import { toast } from "sonner";
import type { ClientData } from "./types";

interface ClientAnalysisTabProps {
  client: ClientData;
  onUpdate: () => void;
}

const ANALYSIS_STEPS = [
  { key: "brand", label: "Markenanalyse" },
  { key: "competitors", label: "Wettbewerbsrecherche" },
  { key: "industry", label: "Branchenanalyse" },
  { key: "styleguide", label: "Style Guide erstellen" },
];

const STALE_THRESHOLD_MS = 50 * 60 * 1000;

type AnalysisState =
  | "idle"           // No analysis started
  | "analyzing"      // Actively running (inline or cron polling)
  | "stale"          // Stuck for > 45 min with no active task
  | "completed"      // Styleguide is done
  | "failed";        // Something went wrong

function deriveAnalysisState(client: ClientData): AnalysisState {
  const styleguideStatus = client.styleguide?.status;
  const workflowStatus = client.workflowStatus;
  const hasPendingTask = client.analysisInfo?.hasPendingTask === true;

  // Completed — styleguide exists and is done
  if (styleguideStatus === "COMPLETED") return "completed";

  // Failed — styleguide explicitly failed and nothing is running
  if (styleguideStatus === "FAILED" && workflowStatus !== "ANALYZING") return "failed";

  // Actively analyzing
  if (workflowStatus === "ANALYZING" || styleguideStatus === "GENERATING") {
    // Check if there's a pending Manus task (cron is polling)
    if (hasPendingTask) return "analyzing";

    // Check timestamp-based staleness
    if (client.updatedAt) {
      const age = Date.now() - new Date(client.updatedAt).getTime();
      if (age > STALE_THRESHOLD_MS) return "stale";
    }

    return "analyzing";
  }

  // Workflow is IDLE or READY but styleguide doesn't exist or failed
  if (!styleguideStatus || styleguideStatus === "FAILED") return "failed";

  return "idle";
}

function formatDuration(ms: number): string {
  const minutes = Math.floor(ms / 60000);
  if (minutes < 1) return "Gerade gestartet";
  if (minutes === 1) return "Seit 1 Minute";
  return `Seit ${minutes} Minuten`;
}

export function ClientAnalysisTab({ client, onUpdate }: ClientAnalysisTabProps) {
  const { data: session } = useSession();
  const subscriptionPlan = (session?.user as unknown as { subscriptionPlan?: string } | undefined)
    ?.subscriptionPlan;
  const isDemoPlan = subscriptionPlan === "DEMO";

  const [noteEditorOpen, setNoteEditorOpen] = useState(false);
  const [retrying, setRetrying] = useState(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [notes, setNotes] = useState<any[]>([]);

  const fetchNotes = useCallback(async () => {
    try {
      const res = await fetch(`/api/clients/${client.id}/notes?context=ANALYSIS`);
      if (res.ok) {
        const data = await res.json();
        setNotes(data.notes ?? []);
      }
    } catch {
      // Ignore fetch errors
    }
  }, [client.id]);

  useEffect(() => {
    fetchNotes(); // eslint-disable-line react-hooks/set-state-in-effect
  }, [fetchNotes]);

  // DEMO plan: Phase 1 (Manus) is server-blocked. Show the manual brand form
  // here so the rest of the workflow has the same data shape it expects.
  // Placed after all hooks to comply with rules-of-hooks.
  if (isDemoPlan) {
    return (
      <div className="animate-app-fade-in">
        <ManualBrandForm clientId={client.id} onSaved={onUpdate} />
      </div>
    );
  }

  const analysisState = deriveAnalysisState(client);

  async function handleRetry() {
    setRetrying(true);
    try {
      const res = await fetch("/api/ai/styleguide", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId: client.id }),
      });
      if (res.ok) {
        toast.success("Analyse neu gestartet", {
          description: "Das kann bis zu 15 Minuten dauern.",
        });
        onUpdate();
      } else {
        const data = await res.json();
        if (res.status === 409) {
          toast.info("Analyse läuft bereits");
          onUpdate();
        } else {
          toast.error(data.error || "Fehler beim Neustart der Analyse");
        }
      }
    } catch {
      toast.error("Verbindungsfehler. Bitte versuche es erneut.");
    } finally {
      setRetrying(false);
    }
  }

  // ── State: Analyzing (loading animation) ──
  if (analysisState === "analyzing") {
    const pendingAge = client.analysisInfo?.pendingTaskAge;
    const progressHint = pendingAge ? formatDuration(pendingAge) : undefined;

    return (
      <div className="animate-app-fade-in">
        <AiProcessingAnimation
          steps={ANALYSIS_STEPS}
          activeStep={client.styleguide?.status === "GENERATING" ? "styleguide" : "brand"}
          title="Brand Style Guide wird erstellt"
          subtitle="Website, Branche und Wettbewerber werden analysiert."
          estimatedTime="~15 Minuten"
        />
        {progressHint && (
          <div className="mt-4 flex items-center justify-center gap-2 text-[12px] text-slate-400">
            <Clock className="h-3.5 w-3.5" />
            {progressHint}
            {client.analysisInfo?.hasPendingTask && (
              <span className="text-emerald-500 font-medium">— Wird aktiv verarbeitet</span>
            )}
          </div>
        )}
      </div>
    );
  }

  // ── State: Stale (stuck, no active task) ──
  if (analysisState === "stale") {
    return (
      <div className="animate-app-fade-in">
        <div className="rounded-2xl border border-amber-200/60 bg-gradient-to-br from-amber-50/80 to-orange-50/40 p-8">
          <div className="flex items-start gap-5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-100">
              <AlertTriangle className="h-5 w-5 text-amber-600" />
            </div>
            <div className="flex-1">
              <h3 className="text-[15px] font-semibold tracking-tight text-slate-900">
                Analyse unterbrochen
              </h3>
              <p className="mt-1.5 text-[13px] text-slate-500 leading-relaxed max-w-lg">
                Die Analyse konnte nicht vollständig abgeschlossen werden. Das kann bei komplexen Websites oder temporären Verbindungsproblemen vorkommen. Starte die Analyse einfach erneut.
              </p>
              <div className="mt-5 flex items-center gap-3">
                <Button
                  onClick={handleRetry}
                  disabled={retrying}
                  className="gap-2 rounded-xl bg-slate-900 text-white hover:bg-slate-800 text-[13px]"
                >
                  {retrying ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                  Analyse erneut starten
                </Button>
                <span className="text-[11px] text-slate-400">ca. 15 Minuten</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ── State: Failed ──
  if (analysisState === "failed") {
    return (
      <div className="animate-app-fade-in">
        <div className="rounded-2xl border border-red-100 bg-gradient-to-br from-red-50/50 to-rose-50/30 p-8">
          <div className="flex items-start gap-5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-red-100">
              <XCircle className="h-5 w-5 text-red-500" />
            </div>
            <div className="flex-1">
              <h3 className="text-[15px] font-semibold tracking-tight text-slate-900">
                Analyse fehlgeschlagen
              </h3>
              <p className="mt-1.5 text-[13px] text-slate-500 leading-relaxed max-w-lg">
                Bei der Erstellung des Brand Style Guides ist ein Fehler aufgetreten. Keine Sorge — du kannst es einfach erneut versuchen.
              </p>
              <div className="mt-5 flex items-center gap-3">
                <Button
                  onClick={handleRetry}
                  disabled={retrying}
                  className="gap-2 rounded-xl bg-slate-900 text-white hover:bg-slate-800 text-[13px]"
                >
                  {retrying ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                  Erneut versuchen
                </Button>
                <span className="text-[11px] text-slate-400">ca. 15 Minuten</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ── State: Completed — show the styleguide ──
  return (
    <div className="space-y-1 animate-app-fade-in">
      <div className="flex items-center gap-2 px-1 mb-1">
        <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">Brand Style Guide</p>
        {client.styleguide?.status === "COMPLETED" && (
          <Badge variant="secondary" className="bg-emerald-50 text-emerald-700 text-[10px] border-emerald-200">
            <CheckCircle2 className="h-3 w-3 mr-1" />
            Fertig
          </Badge>
        )}
        <div className="ml-auto">
          <AgencyNoteButton onClick={() => setNoteEditorOpen(true)} noteCount={notes.length} />
        </div>
      </div>

      <AgencyNoteEditor
        clientId={client.id}
        context="ANALYSIS"
        open={noteEditorOpen}
        onOpenChange={setNoteEditorOpen}
        onSaved={fetchNotes}
      />

      <StyleguideView clientId={client.id} styleguide={client.styleguide} onUpdate={onUpdate} />

      {notes.length > 0 && (
        <AgencyNoteDisplay notes={notes} clientId={client.id} context="ANALYSIS" onNoteUpdated={fetchNotes} />
      )}
    </div>
  );
}
