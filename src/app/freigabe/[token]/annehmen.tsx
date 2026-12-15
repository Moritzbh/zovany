"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";

export function Annehmen({ token }: { token: string }) {
  const [laeuft, setLaeuft] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);

  async function annehmen() {
    setLaeuft(true);
    setFehler(null);
    try {
      const res = await fetch("/api/freigabe/annehmen", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) });
      const d = (await res.json().catch(() => ({}))) as { brandId?: string; error?: string };
      if (!res.ok || !d.brandId) {
        setFehler(d.error ?? "Die Einladung konnte nicht angenommen werden.");
        setLaeuft(false);
        return;
      }
      window.location.href = `/api/aktive-brand?brand=${encodeURIComponent(d.brandId)}&weiter=${encodeURIComponent("/kampagnen-board")}`;
    } catch {
      setFehler("Keine Verbindung. Bitte nochmal versuchen.");
      setLaeuft(false);
    }
  }

  return (
    <div className="mt-6">
      <button type="button" onClick={() => void annehmen()} disabled={laeuft} className="inline-flex h-10 items-center gap-2 rounded-lg bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60">
        {laeuft && <Loader2 className="size-4 animate-spin" aria-hidden />} Einladung annehmen
      </button>
      {fehler && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {fehler}
        </p>
      )}
    </div>
  );
}
