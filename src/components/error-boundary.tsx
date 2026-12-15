"use client";

import { Component, type ReactNode } from "react";
import { AlertTriangle, RefreshCcw } from "lucide-react";

interface ErrorBoundaryProps {
  children: ReactNode;
  fallback?: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

/**
 * Global React error boundary.
 * Catches unhandled JS errors in the component tree and shows a
 * friendly German error message instead of a blank screen.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error("ErrorBoundary caught:", error, info);
  }

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) return this.props.fallback;

      return (
        <div className="flex flex-col items-center justify-center py-20 animate-app-fade-in">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-red-50 border border-red-100">
            <AlertTriangle className="h-6 w-6 text-red-500" />
          </div>
          <h3 className="mt-5 text-[17px] font-semibold text-slate-900">
            Etwas ist schiefgelaufen
          </h3>
          <p className="mt-2 max-w-[320px] text-center text-[13px] text-slate-500 leading-relaxed">
            Ein unerwarteter Fehler ist aufgetreten. Bitte versuche es erneut
            oder lade die Seite neu.
          </p>
          <button
            onClick={() => this.setState({ hasError: false, error: null })}
            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-[13px] font-semibold text-white hover:bg-slate-800 transition-colors shadow-sm"
          >
            <RefreshCcw className="h-4 w-4" />
            Erneut versuchen
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}

/**
 * Reusable inline error state for pages that fail to load data.
 * Use this inside pages to show a friendly error with a retry button.
 */
export function PageErrorState({
  message,
  onRetry,
}: {
  message?: string;
  onRetry?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-[20px] border-2 border-dashed border-red-100 bg-red-50/30 py-16 animate-app-fade-in">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white border border-red-100 shadow-sm">
        <AlertTriangle className="h-6 w-6 text-red-400" />
      </div>
      <h3 className="mt-5 text-[17px] font-semibold text-slate-900">
        Fehler beim Laden
      </h3>
      <p className="mt-2 max-w-[320px] text-center text-[13px] text-slate-500 leading-relaxed">
        {message || "Die Daten konnten nicht geladen werden. Bitte versuche es erneut."}
      </p>
      {onRetry && (
        <button
          onClick={onRetry}
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-[13px] font-semibold text-white hover:bg-slate-800 transition-colors shadow-sm"
        >
          <RefreshCcw className="h-4 w-4" />
          Erneut versuchen
        </button>
      )}
    </div>
  );
}
