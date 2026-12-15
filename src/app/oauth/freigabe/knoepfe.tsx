"use client";

/**
 * Freigabe-Knöpfe. Kein Formular-Submit: Zovany erlaubt per CSP `form-action 'self'`, und der Browser blockiert dann
 * die Weiterleitung eines Formulars zu Claude (claude.ai). Deshalb fragen die Knöpfe die Zieladresse per fetch ab und
 * navigieren direkt dorthin.
 */
import { useState } from "react";
import { Loader2 } from "lucide-react";

export function FreigabeKnoepfe({ anfrage }: { anfrage: string }) {
  const [laeuft, setLaeuft] = useState<"erlauben" | "ablehnen" | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);

  async function entscheide(entscheidung: "erlauben" | "ablehnen") {
    setLaeuft(entscheidung);
    setFehler(null);
    try {
      const r = await fetch("/api/oauth/freigabe", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ anfrage, entscheidung }) });
      const j = (await r.json().catch(() => ({}))) as { weiter?: string; error_description?: string };
      if (!j.weiter) throw new Error(j.error_description || "Freigabe fehlgeschlagen");
      window.location.assign(j.weiter);
    } catch (e) {
      setFehler(e instanceof Error ? e.message : "Freigabe fehlgeschlagen");
      setLaeuft(null);
    }
  }

  return (
    <div className="mt-7 space-y-3">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void entscheide("erlauben")}
          disabled={!!laeuft}
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2 disabled:opacity-70"
        >
          {laeuft === "erlauben" && <Loader2 className="size-4 animate-spin" aria-hidden />} Erlauben
        </button>
        <button
          type="button"
          onClick={() => void entscheide("ablehnen")}
          disabled={!!laeuft}
          className="inline-flex h-10 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2 disabled:opacity-70"
        >
          Ablehnen
        </button>
      </div>
      {laeuft === "erlauben" && (
        <p aria-live="polite" className="text-sm text-slate-600">
          Verbinde mit Claude …
        </p>
      )}
      {fehler && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          {fehler}
        </p>
      )}
    </div>
  );
}
