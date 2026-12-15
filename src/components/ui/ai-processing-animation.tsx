"use client";

import { useState, useEffect, useRef } from "react";

/*
 * AiProcessingAnimation — Premium processing state.
 *
 * No standard AI icons. No generic spinners.
 * Clean, technical, brand-consistent.
 * Apple × Orange × Indigo vibe.
 */

interface AiProcessingAnimationProps {
  steps: { label: string; key: string }[];
  activeStep?: string;
  title: string;
  subtitle: string;
  estimatedTime?: string;
  returnMessage?: string;
}

export function AiProcessingAnimation({
  steps,
  activeStep,
  title,
  subtitle,
  estimatedTime = "~15 Minuten",
  returnMessage = "Du kannst diese Seite verlassen — wir benachrichtigen dich, wenn alles fertig ist.",
}: AiProcessingAnimationProps) {
  const [pulsePhase, setPulsePhase] = useState(0);
  const intervalRef = useRef<ReturnType<typeof setInterval>>(null);

  const activeStepIndex = activeStep
    ? steps.findIndex((s) => s.key === activeStep)
    : -1;

  useEffect(() => {
    intervalRef.current = setInterval(() => {
      setPulsePhase((prev) => prev + 1);
    }, 1200);
    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, []);

  return (
    <div className="animate-app-fade-in">
      <div className="relative overflow-hidden rounded-2xl border border-slate-100 bg-white">
        <div className="relative z-10 flex flex-col items-center px-8 py-16">

          {/* Minimal brand mark — no generic icons */}
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-500 to-orange-600 shadow-sm">
            <div className="h-3.5 w-3.5 rounded-sm bg-white/90" />
          </div>

          <h3 className="mt-6 text-[17px] font-semibold tracking-tight text-slate-900">
            {title}
          </h3>
          <p className="mt-2 max-w-md text-center text-[13px] text-slate-500 leading-relaxed">
            {subtitle}
          </p>

          {/* Processing indicator — subtle bar rhythm */}
          <div className="mt-10 flex items-end gap-[3px]">
            {Array.from({ length: 16 }).map((_, i) => {
              const wave = Math.sin((i * 0.6) + pulsePhase * 0.5) * 0.5 + 0.5;
              const height = 6 + wave * 14;
              return (
                <div
                  key={i}
                  className="rounded-full transition-all duration-700 ease-out"
                  style={{
                    width: "2.5px",
                    height: `${height}px`,
                    backgroundColor: i % 5 === 0
                      ? "rgb(249, 115, 22)"
                      : "rgb(203, 213, 225)",
                    opacity: 0.4 + wave * 0.5,
                  }}
                />
              );
            })}
          </div>

          {/* Timeline steps */}
          <div className="mt-10 w-full max-w-xs">
            {steps.map((step, i) => {
              const isActive = activeStepIndex >= 0 ? i === activeStepIndex : i === 0;
              const isCompleted = activeStepIndex >= 0 ? i < activeStepIndex : false;
              const isLast = i === steps.length - 1;

              return (
                <div key={step.key} className="flex items-start gap-3">
                  <div className="flex flex-col items-center">
                    <div
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-all duration-300 ${
                        isCompleted
                          ? "border-emerald-300 bg-emerald-50"
                          : isActive
                            ? "border-orange-300 bg-orange-50"
                            : "border-slate-200 bg-white"
                      }`}
                    >
                      {isCompleted ? (
                        <svg className="h-2.5 w-2.5 text-emerald-500" viewBox="0 0 12 12" fill="none">
                          <path d="M2 6l3 3 5-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      ) : isActive ? (
                        <div className="h-1.5 w-1.5 rounded-full bg-orange-500" />
                      ) : (
                        <div className="h-1 w-1 rounded-full bg-slate-300" />
                      )}
                    </div>
                    {!isLast && (
                      <div
                        className={`w-px transition-colors duration-300 ${
                          isCompleted ? "bg-emerald-200" : "bg-slate-100"
                        }`}
                        style={{ height: "16px" }}
                      />
                    )}
                  </div>

                  <div className="pb-4">
                    <span
                      className={`text-[12px] font-medium ${
                        isCompleted
                          ? "text-slate-500"
                          : isActive
                            ? "text-slate-900"
                            : "text-slate-400"
                      }`}
                    >
                      {step.label}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Time estimate */}
          <div className="mt-4 rounded-lg border border-slate-100 bg-slate-50/50 px-4 py-2">
            <span className="text-[11px] text-slate-400">
              Geschätzte Dauer: <span className="font-medium text-slate-600">{estimatedTime}</span>
            </span>
          </div>

          <p className="mt-5 max-w-sm text-center text-[11px] text-slate-400 leading-relaxed">
            {returnMessage}
          </p>
        </div>
      </div>
    </div>
  );
}

/*
 * DocumentViewer — Premium iframe wrapper.
 * Browser-chrome style matching landing page mockups.
 */

interface DocumentViewerProps {
  title: string;
  contentUrl: string;
  height?: string;
  actions?: React.ReactNode;
}

export function DocumentViewer({
  title,
  contentUrl,
  height = "85vh",
  actions,
}: DocumentViewerProps) {
  const [loaded, setLoaded] = useState(false);

  return (
    <div className="animate-app-fade-in space-y-3">
      {/* Actions bar above the document */}
      {actions && (
        <div className="flex flex-wrap items-center gap-2">
          {actions}
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xl shadow-slate-200/40">
        <div className="relative">
          {!loaded && (
            <div className="absolute inset-0 flex items-center justify-center bg-white" style={{ height }}>
              <div className="flex flex-col items-center gap-3">
                <div className="h-8 w-8 rounded-full border-2 border-slate-200 border-t-indigo-500 animate-spin" />
                <span className="text-[12px] text-slate-400">Dokument wird geladen…</span>
              </div>
            </div>
          )}
          <iframe
            src={contentUrl}
            className={`w-full border-0 transition-opacity duration-300 ${loaded ? "opacity-100" : "opacity-0"}`}
            style={{ height }}
            title={title}
            onLoad={() => setLoaded(true)}
          />
        </div>
      </div>
    </div>
  );
}
