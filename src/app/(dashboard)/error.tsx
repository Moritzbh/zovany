"use client";

import { useEffect } from "react";
import { AlertTriangle, RefreshCcw } from "lucide-react";

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Dashboard error:", error);
  }, [error]);

  return (
    <div className="flex flex-col items-center justify-center py-20 animate-app-fade-in">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-red-50 border border-red-100">
        <AlertTriangle className="h-6 w-6 text-red-500" />
      </div>
      <h3 className="mt-5 text-[17px] font-semibold text-slate-900">
        Etwas ist schiefgelaufen
      </h3>
      <p className="mt-2 max-w-[320px] text-center text-[13px] text-slate-500 leading-relaxed">
        Ein unerwarteter Fehler ist aufgetreten. Bitte versuche es erneut oder
        lade die Seite neu.
      </p>
      <button
        onClick={reset}
        className="mt-6 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-[13px] font-semibold text-white hover:bg-slate-800 transition-colors shadow-sm"
      >
        <RefreshCcw className="h-4 w-4" />
        Erneut versuchen
      </button>
    </div>
  );
}
