"use client";

import { useEffect } from "react";

export default function PortalDashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Portal dashboard error:", error);
  }, [error]);

  return (
    <div className="flex flex-col items-center justify-center py-20">
      <div className="mx-auto max-w-sm text-center">
        <div
          className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl mb-5"
          style={{
            backgroundColor:
              "color-mix(in srgb, var(--portal-primary, #6366F1) 10%, transparent)",
          }}
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            className="h-6 w-6"
            style={{ color: "var(--portal-primary, #6366F1)" }}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" />
            <path d="M12 9v4" />
            <path d="M12 17h.01" />
          </svg>
        </div>
        <h2 className="text-lg font-semibold text-slate-900">
          Etwas ist schiefgelaufen
        </h2>
        <p className="mt-2 text-sm text-slate-500">
          Ein unerwarteter Fehler ist aufgetreten. Bitte versuchen Sie es
          erneut.
        </p>
        <button
          onClick={reset}
          className="mt-6 inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-medium text-white transition-all hover:opacity-90"
          style={{ backgroundColor: "var(--portal-primary, #6366F1)" }}
        >
          Erneut versuchen
        </button>
      </div>
    </div>
  );
}
