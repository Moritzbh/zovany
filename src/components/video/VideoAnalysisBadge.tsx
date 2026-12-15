"use client";

import { Sparkles, Target, Lightbulb } from "lucide-react";

interface VideoAnalysisResult {
  brandFitScore: number;
  hookStrength: number;
  contentDescription: string;
  audienceMatch: string;
  suggestedFormats: string[];
  improvements: string[];
  overallRating: "excellent" | "good" | "average" | "needs_work";
  adCopyRecommendation: string;
}

interface VideoAnalysisBadgeProps {
  analysis: VideoAnalysisResult;
  compact?: boolean;
}

const ratingLabels: Record<string, { label: string; color: string }> = {
  excellent: { label: "Exzellent", color: "#10B981" },
  good: { label: "Gut", color: "#3B82F6" },
  average: { label: "Durchschnittlich", color: "#F59E0B" },
  needs_work: { label: "Verbesserungsbedarf", color: "#EF4444" },
};

function ScoreBar({ score, label }: { score: number; label: string }) {
  const color =
    score >= 80 ? "#10B981" : score >= 60 ? "#3B82F6" : score >= 40 ? "#F59E0B" : "#EF4444";

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between">
        <span className="text-[11px] text-slate-500">{label}</span>
        <span className="text-[11px] font-semibold" style={{ color }}>
          {score}/100
        </span>
      </div>
      <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-500"
          style={{ width: `${score}%`, backgroundColor: color }}
        />
      </div>
    </div>
  );
}

export function VideoAnalysisBadge({
  analysis,
  compact = false,
}: VideoAnalysisBadgeProps) {
  const rating = ratingLabels[analysis.overallRating];

  if (compact) {
    return (
      <div className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-semibold text-white" style={{ backgroundColor: rating.color }}>
        <Sparkles className="h-2.5 w-2.5" />
        {rating.label}
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-slate-100 bg-white p-4 space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-orange-500" />
          <span className="text-xs font-semibold text-slate-700">
            KI-Analyse
          </span>
        </div>
        <div
          className="rounded-full px-2.5 py-0.5 text-[10px] font-semibold text-white"
          style={{ backgroundColor: rating.color }}
        >
          {rating.label}
        </div>
      </div>

      {/* Scores */}
      <div className="space-y-2.5">
        <ScoreBar score={analysis.brandFitScore} label="Brand-Fit" />
        <ScoreBar score={analysis.hookStrength} label="Hook-Stärke" />
      </div>

      {/* Content Description */}
      <div className="space-y-1.5">
        <div className="flex items-center gap-1.5">
          <Film className="h-3 w-3 text-slate-400" />
          <span className="text-[11px] font-medium text-slate-600">
            Inhalt
          </span>
        </div>
        <p className="text-xs text-slate-500 line-clamp-2">
          {analysis.contentDescription}
        </p>
      </div>

      {/* Audience Match */}
      <div className="space-y-1.5">
        <div className="flex items-center gap-1.5">
          <Target className="h-3 w-3 text-slate-400" />
          <span className="text-[11px] font-medium text-slate-600">
            Zielgruppe
          </span>
        </div>
        <p className="text-xs text-slate-500 line-clamp-2">
          {analysis.audienceMatch}
        </p>
      </div>

      {/* Suggested Formats */}
      {analysis.suggestedFormats.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {analysis.suggestedFormats.map((format) => (
            <span
              key={format}
              className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600"
            >
              {format}
            </span>
          ))}
        </div>
      )}

      {/* Top Improvements */}
      {analysis.improvements.length > 0 && (
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5">
            <Lightbulb className="h-3 w-3 text-orange-400" />
            <span className="text-[11px] font-medium text-slate-600">
              Verbesserungsvorschläge
            </span>
          </div>
          <ul className="space-y-1">
            {analysis.improvements.slice(0, 3).map((tip, i) => (
              <li key={i} className="text-[11px] text-slate-500 pl-3 relative">
                <span className="absolute left-0">·</span>
                {tip}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

// Missing import that's used in the component
function Film(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
      <line x1="7" x2="7" y1="3" y2="21" />
      <line x1="17" x2="17" y1="3" y2="21" />
      <line x1="3" x2="7" y1="7.5" y2="7.5" />
      <line x1="3" x2="7" y1="12" y2="12" />
      <line x1="3" x2="7" y1="16.5" y2="16.5" />
      <line x1="17" x2="21" y1="7.5" y2="7.5" />
      <line x1="17" x2="21" y1="12" y2="12" />
      <line x1="17" x2="21" y1="16.5" y2="16.5" />
    </svg>
  );
}
