"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Loader2,
  Target,
  Calendar,
  DollarSign,
  Users,
  Brain,
  AlertCircle,
} from "lucide-react";

interface Strategy {
  id: string;
  title: string;
  description: string;
  targetAudience: string;
  budget: number;
  frequencyDays: number;
  aiRecommendation: string;
  status: string;
}

interface StrategyBuilderProps {
  clientId: string;
  strategies: Strategy[];
  hasStyleguide: boolean;
  onUpdate: () => void;
}

export function StrategyBuilder({
  clientId,
  strategies,
  hasStyleguide,
  onUpdate,
}: StrategyBuilderProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function generateStrategy() {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/ai/strategy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId }),
      });

      if (res.ok) {
        onUpdate();
      } else {
        const data = await res.json();
        setError(data.error || "Fehler bei der Strategieerstellung");
      }
    } catch (err) {
      console.error("Error generating strategy:", err);
      setError("Verbindungsfehler. Bitte versuche es erneut.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="animate-app-fade-in rounded-xl border border-slate-100 bg-white">
      <div className="p-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <Target className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-[15px] font-semibold text-slate-900">
                Kampagnenstrategie
              </h3>
              <p className="text-[13px] text-slate-500">
                KI-generierte Strategievorschläge basierend auf Styleguide und
                Konkurrenzanalyse
              </p>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={generateStrategy}
            disabled={loading || !hasStyleguide}
            className="gap-1.5 rounded-xl"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <>
                <Brain className="h-3.5 w-3.5" />
                Strategie generieren
              </>
            )}
          </Button>
        </div>
      </div>
      <div className="space-y-5 px-6 pb-6">
        {error && (
          <div className="flex items-start gap-2 rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            {error}
          </div>
        )}
        {!hasStyleguide && strategies.length === 0 && (
          <p className="text-[13px] text-slate-500">
            Erstelle zuerst einen Styleguide, um Strategien generieren zu
            können.
          </p>
        )}

        {strategies.length === 0 && hasStyleguide && (
          <div className="flex flex-col items-center py-12">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-50">
              <Target className="h-5 w-5 text-slate-400" />
            </div>
            <p className="mt-3 text-[13px] text-slate-500">
              Noch keine Strategie erstellt. Lass die KI einen Vorschlag
              generieren.
            </p>
          </div>
        )}

        {strategies.map((strategy) => (
          <div key={strategy.id} className="app-card-hover rounded-xl border border-slate-100 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-[15px] font-semibold text-slate-900">{strategy.title}</h4>
              <Badge
                className={
                  strategy.status === "ACTIVE"
                    ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-50"
                    : strategy.status === "DRAFT"
                    ? "bg-amber-50 text-amber-700 hover:bg-amber-50"
                    : "bg-slate-50 text-slate-700 hover:bg-slate-50"
                }
              >
                {strategy.status === "DRAFT"
                  ? "Entwurf"
                  : strategy.status === "ACTIVE"
                  ? "Aktiv"
                  : "Archiviert"}
              </Badge>
            </div>
            <p className="text-[13px] leading-relaxed text-slate-500">
              {strategy.description}
            </p>
            <div className="grid gap-3 md:grid-cols-3">
              <div className="flex items-center gap-3 rounded-xl bg-slate-50 px-4 py-3">
                <Users className="h-4 w-4 text-slate-400" />
                <div>
                  <p className="text-[11px] text-slate-400">Zielgruppe</p>
                  <p className="text-sm font-medium text-slate-900">
                    {strategy.targetAudience}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3 rounded-xl bg-slate-50 px-4 py-3">
                <DollarSign className="h-4 w-4 text-slate-400" />
                <div>
                  <p className="text-[11px] text-slate-400">
                    Monatsbudget
                  </p>
                  <p className="text-sm font-medium text-slate-900">
                    {strategy.budget.toLocaleString("de-DE")} €
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3 rounded-xl bg-slate-50 px-4 py-3">
                <Calendar className="h-4 w-4 text-slate-400" />
                <div>
                  <p className="text-[11px] text-slate-400">Frequenz</p>
                  <p className="text-sm font-medium text-slate-900">
                    Alle {strategy.frequencyDays} Tage
                  </p>
                </div>
              </div>
            </div>
            {strategy.aiRecommendation && (
              <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-4">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-indigo-600">
                  <Brain className="h-3.5 w-3.5" />
                  KI-Empfehlung
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
                  {strategy.aiRecommendation}
                </p>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
