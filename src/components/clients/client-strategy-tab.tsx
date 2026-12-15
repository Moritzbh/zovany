"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useSession } from "next-auth/react";
import { StrategyQuestionnaire } from "@/components/features/strategy-questionnaire";
import { StrategyResult } from "@/components/features/strategy-result";
import { DemoStrategyView } from "@/components/clients/demo-strategy-view";
import { ArrowRight, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AgencyNoteButton } from "@/components/features/agency-note-button";
import { AgencyNoteEditor } from "@/components/features/agency-note-editor";
import { AgencyNoteDisplay } from "@/components/features/agency-note-display";
import { StrategyCelebrationDialog } from "./strategy-celebration-dialog";
import type { ClientData } from "./types";

interface ClientStrategyTabProps {
  client: ClientData;
  onUpdate: () => void;
  onTabChange?: (tab: string) => void;
}

export function ClientStrategyTab({ client, onUpdate, onTabChange }: ClientStrategyTabProps) {
  const { data: session } = useSession();
  const subscriptionPlan = (session?.user as unknown as { subscriptionPlan?: string } | undefined)
    ?.subscriptionPlan;
  const isDemoPlan = subscriptionPlan === "DEMO";

  const [noteEditorOpen, setNoteEditorOpen] = useState(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [notes, setNotes] = useState<any[]>([]);
  const [celebrationOpen, setCelebrationOpen] = useState(false);
  const prevStrategyStatusRef = useRef<string | undefined>(undefined);

  const fetchNotes = useCallback(async () => {
    try {
      const res = await fetch(`/api/clients/${client.id}/notes?context=STRATEGY`);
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

  const activeStrategy = client.strategies.find(
    (s) => s.status === "COMPLETED" || s.status === "GENERATING"
  );
  const hasStrategy = !!activeStrategy;
  const isAnalysisComplete = client.styleguide?.status === "COMPLETED";
  const isAnalyzing = client.styleguide?.status === "GENERATING" || client.workflowStatus === "ANALYZING";

  // Trigger celebration when strategy transitions from GENERATING → COMPLETED
  useEffect(() => {
    const currentStatus = activeStrategy?.status;
    if (
      prevStrategyStatusRef.current === "GENERATING" &&
      currentStatus === "COMPLETED"
    ) {
      setCelebrationOpen(true);
    }
    prevStrategyStatusRef.current = currentStatus;
  }, [activeStrategy?.status]);

  // DEMO plan: replace the Manus-driven strategy view with a Gemini-BYOK
  // generated strategy, built from the manual brand data the user entered
  // in the Analyse tab.
  if (isDemoPlan) {
    return <DemoStrategyView clientId={client.id} onGenerated={onUpdate} />;
  }

  if (!hasStrategy && !isAnalysisComplete) {
    return (
      <div className="animate-app-fade-in">
        <div className="card-premium rounded-2xl">
          <div className="flex min-h-[360px] flex-col items-center justify-center px-6 py-16">
            {/* Minimal lock indicator — no standard icon */}
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 border border-slate-200/60">
              <div className="h-3 w-3 rounded-sm border-2 border-slate-400" />
            </div>

            <h2 className="mt-6 text-center text-[18px] font-semibold tracking-tight text-slate-900">
              Analyse zuerst abschließen
            </h2>
            <p className="mt-2 max-w-sm text-center text-[13px] text-slate-500 leading-relaxed">
              Die Strategie basiert auf deiner Analyse — Zielgruppe, Markeninfos und
              Plattformdaten werden automatisch übernommen.
            </p>

            {isAnalyzing ? (
              <div className="mt-6 flex items-center gap-2 rounded-lg bg-orange-50 border border-orange-100 px-4 py-2">
                <Loader2 className="h-3 w-3 animate-spin text-orange-500" />
                <span className="text-[11px] font-medium text-orange-700">
                  Analyse wird erstellt...
                </span>
              </div>
            ) : (
              <Button
                onClick={() => onTabChange?.("analyse")}
                className="mt-6 gap-2 rounded-xl text-[13px]"
                variant="outline"
              >
                Zur Analyse
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            )}

            {/* Flow indicator */}
            <div className="mt-10 flex items-center gap-2">
              {["Analyse", "Strategie", "Creatives"].map((label, i) => (
                <div key={label} className="flex items-center gap-2">
                  <div className={`h-1.5 w-1.5 rounded-full ${
                    i === 0 && isAnalyzing ? "bg-orange-500" : i === 0 ? "bg-slate-300" : "bg-slate-200"
                  }`} />
                  <span className={`text-[10px] font-medium ${
                    i === 0 ? "text-slate-500" : "text-slate-300"
                  }`}>{label}</span>
                  {i < 2 && <div className="h-px w-6 bg-slate-100" />}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!hasStrategy) {
    return <StrategyQuestionnaire clientId={client.id} onComplete={onUpdate} />;
  }

  const hasPortalUsers = (client.portalAccess?.users?.length ?? 0) > 0;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-end px-1">
        <AgencyNoteButton onClick={() => setNoteEditorOpen(true)} noteCount={notes.length} />
      </div>

      <AgencyNoteEditor
        clientId={client.id}
        context="STRATEGY"
        open={noteEditorOpen}
        onOpenChange={setNoteEditorOpen}
        onSaved={fetchNotes}
      />

      <StrategyResult clientId={client.id} strategy={activeStrategy || null} onUpdate={onUpdate} />

      {notes.length > 0 && (
        <AgencyNoteDisplay notes={notes} clientId={client.id} context="STRATEGY" onNoteUpdated={fetchNotes} />
      )}

      <StrategyCelebrationDialog
        open={celebrationOpen}
        onOpenChange={setCelebrationOpen}
        clientId={client.id}
        clientName={client.name}
        portalSubdomain={client.portalAccess?.subdomain ?? null}
        hasPortalUsers={hasPortalUsers}
      />
    </div>
  );
}
