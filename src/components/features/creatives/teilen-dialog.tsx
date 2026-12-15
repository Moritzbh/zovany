"use client";

/**
 * Teilen: die aktuelle Ansicht der Seite „Creatives“ als eingefrorenen Link (Snapshot). Wer den Link hat, sieht ihn ohne
 * Login und kann kommentieren. DB2 und Profit lassen sich ausblenden (für Freelancer und Partner ohne Einblick in
 * Margen). Darunter die bisherigen Links mit Kommentarzahl, jeder einzeln löschbar.
 */

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { tag } from "@/components/features/werkzeuge/format";
import type { Ansicht } from "@/lib/creative-ansicht";

interface Link {
  token: string;
  titel: string;
  ohneProfit: boolean;
  erstelltAm: string;
  kommentare: number;
}

const linkVon = (token: string) => `${window.location.origin}/geteilt/${token}`;

export function TeilenDialog({ offen, onOffen, clientId, brandName, ansicht, zeitraumText }: {
  offen: boolean;
  onOffen: (o: boolean) => void;
  clientId: string;
  brandName: string;
  ansicht: Ansicht;
  zeitraumText: string;
}) {
  const [titel, setTitel] = useState("");
  const [notiz, setNotiz] = useState("");
  const [ohneProfit, setOhneProfit] = useState(false);
  const [laeuft, setLaeuft] = useState(false);
  const [neu, setNeu] = useState<string | null>(null);
  const [links, setLinks] = useState<Link[] | null>(null);

  const ladeLinks = useCallback(async () => {
    const res = await fetch(`/api/clients/${clientId}/creatives/snapshot`);
    if (res.ok) setLinks(((await res.json()) as { links: Link[] }).links);
  }, [clientId]);

  useEffect(() => {
    if (offen) void ladeLinks();
  }, [offen, ladeLinks]);

  async function erstellen() {
    setLaeuft(true);
    try {
      const res = await fetch(`/api/clients/${clientId}/creatives/snapshot`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ansicht, titel: titel.trim() || `Creatives ${brandName}, ${zeitraumText}`, notiz, ohneProfit }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Link konnte nicht erstellt werden.");
      setNeu(d.token);
      await navigator.clipboard.writeText(linkVon(d.token)).then(
        () => toast.success("Link erstellt und kopiert"),
        () => toast.success("Link erstellt"),
      );
      void ladeLinks();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Link konnte nicht erstellt werden.");
    } finally {
      setLaeuft(false);
    }
  }

  async function loeschen(token: string) {
    const res = await fetch(`/api/clients/${clientId}/creatives/snapshot?token=${encodeURIComponent(token)}`, { method: "DELETE" });
    if (res.ok) {
      toast.success("Link gelöscht, er ist jetzt für alle ungültig");
      if (neu === token) setNeu(null);
      void ladeLinks();
    } else toast.error("Link konnte nicht gelöscht werden.");
  }

  return (
    <Dialog
      open={offen}
      onOpenChange={(o) => {
        onOffen(o);
        if (!o) setNeu(null);
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Ansicht teilen</DialogTitle>
          <DialogDescription>
            Ein Link auf den heutigen Stand ({zeitraumText}, mit den gewählten Filtern und der Sortierung). Wer ihn hat, sieht ihn ohne Login und kann
            kommentieren. Spätere Zahlen ändern ihn nicht. Anzeigen-IDs und Tracking-Parameter stehen nicht im Link.
          </DialogDescription>
        </DialogHeader>

        {neu ? (
          <div className="space-y-3">
            <Label htmlFor="neuer-link">Dein Link</Label>
            <div className="flex gap-2">
              <Input id="neuer-link" readOnly value={linkVon(neu)} onFocus={(e) => e.currentTarget.select()} />
              <Button
                type="button"
                variant="outline"
                onClick={() => navigator.clipboard.writeText(linkVon(neu)).then(() => toast.success("Kopiert"), () => toast.error("Kopieren nicht möglich"))}
              >
                Kopieren
              </Button>
            </div>
            <Button type="button" variant="ghost" className="px-0" onClick={() => setNeu(null)}>
              Noch einen Link erstellen
            </Button>
          </div>
        ) : (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void erstellen();
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="snapshot-titel">Titel</Label>
              <Input id="snapshot-titel" value={titel} maxLength={120} placeholder={`Creatives ${brandName}, ${zeitraumText}`} onChange={(e) => setTitel(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="snapshot-notiz">Notiz für die Leser, optional</Label>
              <Textarea id="snapshot-notiz" value={notiz} maxLength={1000} rows={3} placeholder="Was soll sich jemand ansehen?" onChange={(e) => setNotiz(e.target.value)} />
            </div>
            <label className="flex cursor-pointer items-start gap-2.5 text-[13px] text-slate-700">
              <input type="checkbox" checked={ohneProfit} onChange={(e) => setOhneProfit(e.target.checked)} className="mt-0.5 h-4 w-4 accent-slate-900" />
              <span>
                DB2 und Profit Score ausblenden
                <span className="block text-[12px] text-slate-500">Für Freelancer und Partner, die keine Margen sehen sollen.</span>
              </span>
            </label>
            <Button type="submit" disabled={laeuft}>
              {laeuft ? "Erstelle Link …" : "Link erstellen"}
            </Button>
          </form>
        )}

        {links && links.length > 0 && (
          <div className="border-t border-slate-100 pt-4">
            <p className="mb-2 text-[12px] font-medium text-slate-500">Geteilte Links</p>
            <ul className="max-h-48 space-y-2 overflow-y-auto">
              {links.map((l) => (
                <li key={l.token} className="flex items-center gap-3 text-[13px]">
                  <a href={`/geteilt/${l.token}`} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-slate-800 underline decoration-slate-300 underline-offset-4 hover:text-slate-950">
                    {l.titel}
                    <span className="sr-only"> (öffnet in neuem Tab)</span>
                  </a>
                  <span className="shrink-0 text-[12px] tabular-nums text-slate-500">
                    {tag(l.erstelltAm)}
                    {l.kommentare > 0 && `, ${l.kommentare} ${l.kommentare === 1 ? "Kommentar" : "Kommentare"}`}
                    {l.ohneProfit && ", ohne Profit"}
                  </span>
                  <Button type="button" variant="ghost" size="sm" onClick={() => void loeschen(l.token)} aria-label={`Link „${l.titel}“ löschen`}>
                    Löschen
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
