"use client";

import { useEffect, useState, useCallback } from "react";
import {
  FlaskConical,
  Loader2,
  CheckCircle2,
  XCircle,
  HelpCircle,
  Clock,
} from "lucide-react";
import { toast } from "sonner";

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

interface Hypothesis {
  creativeId: string;
  headline: string;
  hypothesis: string;
  result: string | null;
  learning: string | null;
  funnelStage: string;
  performance: { roas: number; ctr: number } | null;
}

/* ------------------------------------------------------------------ */
/*  Constants                                                          */
/* ------------------------------------------------------------------ */

const RESULT_CONFIG: Record<string, { label: string; className: string; icon: typeof CheckCircle2 }> = {
  CONFIRMED: {
    label: "Bestätigt",
    className: "bg-emerald-50 text-emerald-700",
    icon: CheckCircle2,
  },
  REJECTED: {
    label: "Widerlegt",
    className: "bg-red-50 text-red-700",
    icon: XCircle,
  },
  INCONCLUSIVE: {
    label: "Unklar",
    className: "bg-amber-50 text-amber-700",
    icon: HelpCircle,
  },
};

const PENDING_CONFIG = {
  label: "Ausstehend",
  className: "bg-slate-50 text-slate-500",
  icon: Clock,
};

const FUNNEL_BADGES: Record<string, { label: string; className: string }> = {
  TOFU: { label: "TOFU", className: "bg-sky-50 text-sky-700" },
  MOFU: { label: "MOFU", className: "bg-violet-50 text-violet-700" },
  BOFU: { label: "BOFU", className: "bg-orange-50 text-orange-700" },
};

/* ------------------------------------------------------------------ */
/*  Component                                                          */
/* ------------------------------------------------------------------ */

export function ReportingHypothesesSection({ clientId }: { clientId: string }) {
  const [hypotheses, setHypotheses] = useState<Hypothesis[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchData = useCallback(async () => {
    try {
      const res = await fetch(`/api/auswertung?clientId=${clientId}`);
      if (res.ok) {
        const data = await res.json();
        setHypotheses(data.hypotheses ?? []);
      }
    } catch {
      toast.error("Fehler beim Laden der Hypothesen");
    } finally {
      setLoading(false);
    }
  }, [clientId]);

  useEffect(() => {
    setLoading(true);
    fetchData();
  }, [fetchData]);

  /* Loading */
  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
      </div>
    );
  }

  /* Empty state */
  if (hypotheses.length === 0) {
    return (
      <div className="animate-app-fade-in rounded-2xl border border-slate-100 bg-white p-8 text-center">
        <FlaskConical className="mx-auto mb-3 h-6 w-6 text-slate-300" />
        <p className="text-sm text-slate-500">
          Noch keine Hypothesen — Creatives mit Hypothesen werden hier getrackt.
        </p>
      </div>
    );
  }

  /* Summary stats */
  const total = hypotheses.length;
  const confirmed = hypotheses.filter((h) => h.result === "CONFIRMED").length;
  const rejected = hypotheses.filter((h) => h.result === "REJECTED").length;
  const pending = hypotheses.filter((h) => !h.result).length;
  const confirmedPct = total > 0 ? Math.round((confirmed / total) * 100) : 0;
  const rejectedPct = total > 0 ? Math.round((rejected / total) * 100) : 0;

  return (
    <div className="animate-app-fade-in space-y-6">
      {/* ── Summary Stats ── */}
      <div className="animate-app-fade-in-up grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-100 bg-white p-4 text-center">
          <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
            Gesamt
          </p>
          <p className="mt-1 text-[22px] font-bold text-slate-900">{total}</p>
        </div>
        <div className="rounded-2xl border border-slate-100 bg-white p-4 text-center">
          <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
            Bestätigt
          </p>
          <p className="mt-1 text-[22px] font-bold text-emerald-600">{confirmedPct}%</p>
        </div>
        <div className="rounded-2xl border border-slate-100 bg-white p-4 text-center">
          <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
            Widerlegt
          </p>
          <p className="mt-1 text-[22px] font-bold text-red-600">{rejectedPct}%</p>
        </div>
        <div className="rounded-2xl border border-slate-100 bg-white p-4 text-center">
          <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
            Ausstehend
          </p>
          <p className="mt-1 text-[22px] font-bold text-slate-600">{pending}</p>
        </div>
      </div>

      {/* ── Hypothesis Cards ── */}
      <div className="animate-app-fade-in-up space-y-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
          Hypothesen
        </p>
        <div className="space-y-3">
          {hypotheses.map((h) => {
            const resultConfig = h.result ? RESULT_CONFIG[h.result] : null;
            const badge = resultConfig ?? PENDING_CONFIG;
            const BadgeIcon = badge.icon;
            const funnelBadge = FUNNEL_BADGES[h.funnelStage];

            return (
              <div
                key={h.creativeId}
                className="rounded-2xl border border-slate-100 bg-white p-5"
              >
                {/* Header row: headline + badges */}
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-[13px] font-semibold text-slate-900">{h.headline}</p>
                  {funnelBadge && (
                    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ${funnelBadge.className}`}>
                      {funnelBadge.label}
                    </span>
                  )}
                  <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${badge.className}`}>
                    <BadgeIcon className="h-3 w-3" />
                    {badge.label}
                  </span>
                </div>

                {/* Hypothesis text */}
                <p className="mt-2 text-[12px] italic leading-relaxed text-slate-500">
                  &ldquo;{h.hypothesis}&rdquo;
                </p>

                {/* Learning */}
                {h.learning && (
                  <p className="mt-2 text-[12px] leading-relaxed text-slate-600">
                    {h.learning}
                  </p>
                )}

                {/* Performance metrics */}
                {h.performance && (
                  <div className="mt-3 flex gap-4">
                    <div className="rounded-lg bg-slate-50 px-3 py-1.5">
                      <span className="text-[10px] font-medium uppercase tracking-wider text-slate-400">ROAS</span>
                      <p className="text-[13px] font-semibold text-slate-800">
                        {h.performance.roas.toFixed(2)}x
                      </p>
                    </div>
                    <div className="rounded-lg bg-slate-50 px-3 py-1.5">
                      <span className="text-[10px] font-medium uppercase tracking-wider text-slate-400">CTR</span>
                      <p className="text-[13px] font-semibold text-slate-800">
                        {(h.performance.ctr * 100).toFixed(2)}%
                      </p>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
