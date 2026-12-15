"use client";

/**
 * VENON · Schlüssel zum Schreiben (Scope cost:write).
 * Nur für „In Venon übernehmen“ im Kosten-Check. Der Schlüssel wird live geprüft, verschlüsselt gespeichert und nie
 * wieder angezeigt; die Oberfläche kennt nur „hinterlegt“ oder „fehlt“.
 */

import { useState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function VenonKostenSchluessel({ clientId, vorhanden, onGespeichert }: { clientId: string; vorhanden: boolean; onGespeichert?: () => void }) {
  const [wert, setWert] = useState("");
  const [busy, setBusy] = useState(false);
  const [aendern, setAendern] = useState(false);

  async function senden(costKey: string | null) {
    setBusy(true);
    try {
      const res = await fetch(`/api/clients/${clientId}/venon`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ costKey }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || "Schlüssel konnte nicht gespeichert werden");
        return;
      }
      toast.success(costKey ? "Schlüssel zum Schreiben gespeichert" : "Schlüssel zum Schreiben entfernt");
      setWert("");
      setAendern(false);
      onGespeichert?.();
    } finally {
      setBusy(false);
    }
  }

  if (vorhanden && !aendern) {
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span className="inline-flex items-center gap-1.5 text-emerald-700">
          <CheckCircle2 className="h-4 w-4" aria-hidden /> Schlüssel zum Schreiben hinterlegt
        </span>
        <Button type="button" variant="ghost" size="sm" onClick={() => setAendern(true)}>Ersetzen</Button>
        <Button type="button" variant="ghost" size="sm" className="text-red-700" disabled={busy} onClick={() => senden(null)}>Entfernen</Button>
      </div>
    );
  }

  return (
    <form
      className="space-y-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        if (wert.trim()) senden(wert.trim());
      }}
    >
      <Label htmlFor={`venon-cost-key-${clientId}`}>Venon-Schlüssel zum Schreiben (Scope cost:write)</Label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          id={`venon-cost-key-${clientId}`}
          type="password"
          value={wert}
          onChange={(e) => setWert(e.target.value)}
          placeholder="vnon_…"
          autoComplete="off"
          className="sm:max-w-xs"
        />
        <Button type="submit" size="sm" className="h-9" disabled={busy || !wert.trim()}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Schlüssel speichern
        </Button>
        {aendern && (
          <Button type="button" variant="ghost" size="sm" className="h-9" onClick={() => setAendern(false)}>Abbrechen</Button>
        )}
      </div>
      <p className="text-[11px] text-muted-foreground">
        Nur für „In Venon übernehmen“ im Kosten-Check. Im Venon-Dashboard einen eigenen Schlüssel mit cost:write anlegen. Er wird live geprüft und verschlüsselt gespeichert.
      </p>
    </form>
  );
}
