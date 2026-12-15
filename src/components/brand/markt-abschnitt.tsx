"use client";

/**
 * MARKT der aktiven Brand: in welche Länder sie verkauft. Danach richtet sich der Event-Kalender.
 * Automatisch aus dem Meta-Spend je Land, von Hand festlegbar (PUT /api/clients/[id]/event-kalender).
 */

import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Hinweis } from "@/components/app/baukasten";
import { cn } from "@/lib/utils";
import type { EventKalender, Markt } from "@/types/event-kalender";
import { MARKT_LAENDER, landName } from "@/types/event-kalender";

const prozent = (x: number) => `${(x * 100).toFixed(0)} %`;

function quelleSatz(m: Markt): string {
  const namen = m.automatisch.map(landName).join(" und ");
  if (m.automatischQuelle === "meta") return `Erkannt aus dem Meta-Spend der letzten ${m.fensterTage} Tage: ${namen}.`;
  if (m.automatischQuelle === "shop") return `Erkannt aus dem Land des Shops: ${namen}. Meta liefert noch keine Zahlen je Land.`;
  return `Noch nichts erkannt, Ausgangswert ${namen}. Sobald Meta Zahlen je Land liefert, stellt sich der Markt selbst ein.`;
}

export function MarktAbschnitt({ clientId }: { clientId: string }) {
  const [markt, setMarkt] = useState<Markt | null>(null);
  const [fehler, setFehler] = useState(false);
  const [wahl, setWahl] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const laden = useCallback(async () => {
    setFehler(false);
    try {
      const res = await fetch(`/api/clients/${clientId}/event-kalender`);
      if (!res.ok) throw new Error();
      const k = (await res.json()) as EventKalender;
      setMarkt(k.markt);
      setWahl(k.markt.vonHand);
    } catch {
      setFehler(true);
    }
  }, [clientId]);

  useEffect(() => {
    void laden();
  }, [laden]);

  async function speichern(laender: string[]) {
    setBusy(true);
    try {
      const res = await fetch(`/api/clients/${clientId}/event-kalender`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ laender }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) throw new Error(d?.error);
      setMarkt(d.kalender.markt);
      setWahl(d.kalender.markt.vonHand);
      toast.success(laender.length ? "Markt festgelegt" : "Markt stellt sich wieder selbst ein");
    } catch (err) {
      toast.error(err instanceof Error && err.message ? err.message : "Speichern fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  }

  if (fehler)
    return (
      <Hinweis ton="fehler">
        Der Markt konnte nicht geladen werden.{" "}
        <button type="button" onClick={() => void laden()} className="font-medium underline underline-offset-4">
          Neu laden
        </button>
      </Hinweis>
    );
  if (!markt) return <p className="text-[13px] text-slate-400">Lade …</p>;

  const geaendert = wahl.join(",") !== markt.vonHand.join(",");
  // Länder aus der Erkennung, die keinen eigenen Katalog haben, bleiben wählbar
  const auswahl = [...new Set<string>([...MARKT_LAENDER, ...markt.vonHand])];

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <p className="text-[14px] text-slate-800">{quelleSatz(markt)}</p>
        {markt.anteile.length > 0 && (
          <p className="text-[12px] tabular-nums text-slate-500">{markt.anteile.map((a) => `${landName(a.land)} ${prozent(a.anteil)}`).join(", ")}</p>
        )}
      </div>

      <fieldset className="space-y-2">
        <legend className="text-[13px] font-medium text-slate-900">Von Hand festlegen</legend>
        <div className="flex flex-wrap gap-2">
          {auswahl.map((land) => {
            const an = wahl.includes(land);
            return (
              <label
                key={land}
                className={cn(
                  "inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border px-3 text-[13px] transition-colors motion-reduce:transition-none has-focus-visible:ring-2 has-focus-visible:ring-slate-300",
                  an ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 text-slate-700 hover:border-slate-400",
                )}
              >
                <input
                  type="checkbox"
                  className="sr-only"
                  checked={an}
                  onChange={() => setWahl((w) => (w.includes(land) ? w.filter((x) => x !== land) : [...w, land]))}
                />
                {landName(land)}
              </label>
            );
          })}
        </div>
        <Hinweis>
          Ohne Auswahl richtet sich der Kalender nach der Erkennung. Andere Länder bekommen die Anlässe, die überall gelten, zum Beispiel Black Friday und Weihnachten.
        </Hinweis>
      </fieldset>

      <div className="flex flex-wrap items-center gap-3">
        <Button size="sm" disabled={busy || !geaendert} onClick={() => void speichern(wahl)}>
          {busy && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden />} Speichern
        </Button>
        {markt.vonHand.length > 0 && (
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => void speichern([])}>
            Wieder automatisch
          </Button>
        )}
      </div>
    </div>
  );
}
