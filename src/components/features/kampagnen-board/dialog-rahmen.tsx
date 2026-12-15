"use client";

/**
 * KAMPAGNEN-BOARD · Rahmen für alle Bearbeiten-Dialoge: Titel, Formular, Fehler, Abbrechen und Speichern.
 * Auf dem Handy scrollt der Inhalt im Dialog, die Seite bleibt stehen.
 */

import { useState } from "react";
import { Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export function DialogRahmen({
  offen,
  onSchliessen,
  titel,
  beschreibung,
  speichernText = "Speichern",
  onSpeichern,
  breit = true,
  children,
}: {
  offen: boolean;
  onSchliessen: () => void;
  titel: string;
  beschreibung?: React.ReactNode;
  speichernText?: string;
  /** Gibt eine Fehlermeldung zurück (bleibt offen) oder nichts (schließt). Darf async sein. */
  onSpeichern: () => string | void | Promise<string | void>;
  breit?: boolean;
  children: React.ReactNode;
}) {
  const [fehler, setFehler] = useState<string | null>(null);
  const [laeuft, setLaeuft] = useState(false);

  async function absenden(e: React.FormEvent) {
    e.preventDefault();
    setFehler(null);
    setLaeuft(true);
    try {
      const r = await onSpeichern();
      if (typeof r === "string") setFehler(r);
      else onSchliessen();
    } catch (err) {
      setFehler(err instanceof Error ? err.message : "Das hat nicht geklappt.");
    } finally {
      setLaeuft(false);
    }
  }

  return (
    <Dialog open={offen} onOpenChange={(o) => !o && onSchliessen()}>
      <DialogContent showCloseButton={false} className={cn("max-h-[calc(100dvh-2rem)] gap-0 overflow-hidden p-0", breit ? "sm:max-w-2xl" : "sm:max-w-md")}>
        {/* Eigene Prüfung mit deutschen Meldungen statt der Browser-Blasen */}
        <form noValidate onSubmit={absenden} className="flex max-h-[calc(100dvh-2rem)] min-h-0 flex-col">
          <DialogHeader className="border-b px-5 pb-3 pt-5 pr-12">
            <DialogTitle className="text-base font-semibold">{titel}</DialogTitle>
            {beschreibung && <DialogDescription>{beschreibung}</DialogDescription>}
          </DialogHeader>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">{children}</div>
          {fehler && (
            <p role="alert" className="mx-5 mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              {fehler}
            </p>
          )}
          <DialogFooter className="mx-0 mb-0 rounded-b-xl px-5 py-3">
            <Button type="button" variant="ghost" onClick={onSchliessen} disabled={laeuft}>
              Abbrechen
            </Button>
            <Button type="submit" disabled={laeuft}>
              {laeuft && <Loader2 className="animate-spin" />} {speichernText}
            </Button>
          </DialogFooter>
        </form>
        {/* Nach dem Formular im DOM, damit der erste Fokus auf dem ersten Feld landet */}
        <Button type="button" variant="ghost" size="icon-sm" aria-label="Schließen" title="Schließen" onClick={onSchliessen} className="absolute right-2 top-2 z-10 size-11 sm:size-8">
          <X />
        </Button>
      </DialogContent>
    </Dialog>
  );
}
