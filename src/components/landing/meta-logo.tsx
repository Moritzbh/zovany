"use client";

/**
 * Meta-Logo (Infinity Mark + Wordmark)
 * Wird im Trust-Badge auf der Landing Page verwendet, um die offizielle
 * Meta-API-Integration und die bestandene Meta Business Verifizierung
 * zu kommunizieren.
 *
 * Implementierung:
 *  - Infinity-Mark als Inline-SVG mit Meta-Brand-Gradient (#0081FB → #0064E0)
 *  - "Meta" als HTML-Text in System-Font Bold (skaliert mit Container)
 *
 * Diese Trennung garantiert sauberes Rendering bei jeder Größe und
 * vermeidet verzerrte Pfade bei kleinen Höhen.
 */
export function MetaLogo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 ${className}`}>
      <svg
        viewBox="0 0 36 24"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label="Meta"
        className="h-[1em] w-auto"
      >
        <defs>
          <linearGradient
            id="meta-infinity-gradient"
            x1="0%"
            y1="50%"
            x2="100%"
            y2="50%"
          >
            <stop offset="0%" stopColor="#0081FB" />
            <stop offset="100%" stopColor="#0064E0" />
          </linearGradient>
        </defs>
        <path
          d="M2.5 12 C 2.5 7, 5.5 4, 9 4 C 13 4, 15 7, 18 12 C 21 17, 23 20, 27 20 C 30.5 20, 33.5 17, 33.5 12 C 33.5 7, 30.5 4, 27 4 C 23 4, 21 7, 18 12 C 15 17, 13 20, 9 20 C 5.5 20, 2.5 17, 2.5 12 Z"
          fill="none"
          stroke="url(#meta-infinity-gradient)"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span
        className="font-bold tracking-tight text-slate-900"
        style={{
          fontSize: "1.05em",
          fontFamily:
            'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
          letterSpacing: "-0.02em",
        }}
      >
        Meta
      </span>
    </span>
  );
}
