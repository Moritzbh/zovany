"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Loader2,
  Search,
  Plus,
  TrendingUp,
  TrendingDown,
  Lightbulb,
  AlertCircle,
  Globe,
} from "lucide-react";

interface Competitor {
  id: string;
  name: string;
  website: string;
  analysis: string;
}

interface CompetitorAnalysisProps {
  clientId: string;
  competitors: Competitor[];
  onUpdate: () => void;
}

export function CompetitorAnalysis({
  clientId,
  competitors,
  onUpdate,
}: CompetitorAnalysisProps) {
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [website, setWebsite] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleAnalyze(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const res = await fetch("/api/ai/competitor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientId,
          competitorName: name,
          competitorWebsite: website,
        }),
      });

      if (res.ok) {
        setName("");
        setWebsite("");
        setShowForm(false);
        onUpdate();
      } else {
        const data = await res.json();
        setError(data.error || "Fehler bei der Konkurrenzanalyse");
      }
    } catch (err) {
      console.error("Error analyzing competitor:", err);
      setError("Verbindungsfehler. Bitte versuche es erneut.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="animate-app-fade-in rounded-xl border border-slate-100 bg-white">
      {/* Header */}
      <div className="px-6 py-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-50">
              <Search className="h-4 w-4 text-violet-600" />
            </div>
            <div>
              <h3 className="text-[15px] font-semibold text-slate-900">
                Konkurrenzanalyse
              </h3>
              <p className="text-[13px] text-slate-500">
                Analysiere Konkurrenten und finde Differenzierungspotenziale
              </p>
            </div>
          </div>
          {!showForm && competitors.length < 3 && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowForm(true)}
              className="gap-1.5 rounded-xl"
            >
              <Plus className="h-3.5 w-3.5" />
              Konkurrent
            </Button>
          )}
        </div>
      </div>

      {/* Content */}
      <div className="space-y-5 px-6 pb-6">
        {error && (
          <div className="flex items-start gap-2.5 rounded-xl bg-red-50 px-4 py-3 text-[13px] text-red-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            {error}
          </div>
        )}

        {showForm && (
          <form
            onSubmit={handleAnalyze}
            className="space-y-4 rounded-xl border border-slate-100 bg-slate-50/60 p-5"
          >
            <div className="space-y-2">
              <Label className="text-[13px] text-slate-700">Konkurrenzname</Label>
              <Input
                placeholder="z.B. Competitor GmbH"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="h-11 rounded-xl"
              />
            </div>
            <div className="space-y-2">
              <Label className="text-[13px] text-slate-700">Website</Label>
              <Input
                type="url"
                placeholder="https://www.competitor.de"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                required
                className="h-11 rounded-xl"
              />
            </div>
            <div className="flex gap-2">
              <Button type="submit" size="sm" disabled={loading} className="rounded-xl">
                {loading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Wird analysiert...
                  </>
                ) : (
                  "Analysieren"
                )}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowForm(false)}
                className="rounded-xl"
              >
                Abbrechen
              </Button>
            </div>
          </form>
        )}

        {competitors.length === 0 && !showForm && (
          <div className="flex flex-col items-center rounded-xl bg-slate-50/60 py-10">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100">
              <Search className="h-5 w-5 text-slate-400" />
            </div>
            <p className="mt-3 text-[13px] text-slate-500">
              Noch keine Konkurrenten analysiert
            </p>
            <Button
              variant="outline"
              size="sm"
              className="mt-4 gap-1.5 rounded-xl"
              onClick={() => setShowForm(true)}
            >
              <Plus className="h-3.5 w-3.5" />
              Ersten Konkurrenten hinzufügen
            </Button>
          </div>
        )}

        {competitors.map((competitor) => {
          const analysis = JSON.parse(competitor.analysis);
          return (
            <div
              key={competitor.id}
              className="app-card-hover rounded-xl border border-slate-100 bg-white p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h4 className="text-[15px] font-semibold text-slate-900">
                  {competitor.name}
                </h4>
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-500">
                  <Globe className="h-3 w-3" />
                  {competitor.website}
                </span>
              </div>
              {analysis.summary && (
                <p className="text-[13px] leading-relaxed text-slate-500">
                  {analysis.summary}
                </p>
              )}
              <div className="grid gap-3 md:grid-cols-3">
                <div className="rounded-xl bg-emerald-50 p-4">
                  <h5 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                    <TrendingUp className="h-3.5 w-3.5" />
                    Stärken
                  </h5>
                  <ul className="space-y-1.5">
                    {analysis.strengths?.map((s: string, i: number) => (
                      <li key={i} className="text-xs leading-relaxed text-slate-500">
                        {s}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-xl bg-red-50 p-4">
                  <h5 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-red-700">
                    <TrendingDown className="h-3.5 w-3.5" />
                    Schwächen
                  </h5>
                  <ul className="space-y-1.5">
                    {analysis.weaknesses?.map((w: string, i: number) => (
                      <li key={i} className="text-xs leading-relaxed text-slate-500">
                        {w}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-xl bg-blue-50 p-4">
                  <h5 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-blue-700">
                    <Lightbulb className="h-3.5 w-3.5" />
                    Differenzierung
                  </h5>
                  <ul className="space-y-1.5">
                    {analysis.differentiators?.map((d: string, i: number) => (
                      <li key={i} className="text-xs leading-relaxed text-slate-500">
                        {d}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
