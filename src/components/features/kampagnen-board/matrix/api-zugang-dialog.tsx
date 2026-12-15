"use client";

/**
 * CREATIVE-MATRIX · API-Zugang: Schlüssel der Agentur anlegen und widerrufen, dazu ein fertiges Beispiel für diesen
 * Kunden. Der Schlüssel wird genau einmal gezeigt; gespeichert ist nur sein Hash.
 */

import { useEffect, useId, useState } from "react";
import { Check, Copy, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { ApiSchluesselAnsicht } from "@/lib/api-schluessel";
import { zeitpunkt } from "../format";
import { LoeschenKnopf } from "../bausteine";

export function ApiZugangDialog({ clientId, onSchliessen }: { clientId: string; onSchliessen: () => void }) {
  const [liste, setListe] = useState<ApiSchluesselAnsicht[] | null>(null);
  const [darf, setDarf] = useState(false);
  const [name, setName] = useState("");
  const [laeuft, setLaeuft] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  const [neu, setNeu] = useState<string | null>(null);
  const nameId = useId();
  const origin = typeof window === "undefined" ? "" : window.location.origin;

  const [stand, setStand] = useState(0);
  const laden = () => setStand((x) => x + 1);
  useEffect(() => {
    let aktiv = true;
    fetch("/api/agency/api-schluessel", { cache: "no-store" })
      .then(async (r) => {
        const j = (await r.json().catch(() => ({}))) as {
          schluessel?: ApiSchluesselAnsicht[];
          darfVerwalten?: boolean;
          error?: string;
        };
        if (!aktiv) return;
        if (!r.ok) return setFehler(j.error || "Schlüssel konnten nicht geladen werden");
        setListe(j.schluessel ?? []);
        setDarf(!!j.darfVerwalten);
      })
      .catch(() => aktiv && setFehler("Schlüssel konnten nicht geladen werden"));
    return () => {
      aktiv = false;
    };
  }, [stand]);

  async function anlegen(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setFehler("Gib dem Schlüssel einen Namen, z. B. „Claude Max“.");
    setLaeuft(true);
    setFehler(null);
    const r = await fetch("/api/agency/api-schluessel", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name }),
    });
    const j = (await r.json().catch(() => ({}))) as {
      klartext?: string;
      error?: string;
    };
    setLaeuft(false);
    if (!r.ok || !j.klartext) return setFehler(j.error || "Schlüssel nicht angelegt");
    setNeu(j.klartext);
    setName("");
    laden();
  }

  async function widerrufen(id: string) {
    const r = await fetch(`/api/agency/api-schluessel/${id}`, {
      method: "DELETE",
    });
    if (!r.ok) toast.error(((await r.json().catch(() => ({}))) as { error?: string }).error || "Nicht widerrufen");
    else toast.success("Schlüssel widerrufen, er funktioniert ab sofort nicht mehr");
    laden();
  }

  const beispiel = `curl -s ${origin}/api/clients/${clientId}/creative-matrix \\\n  -H "Authorization: Bearer ${neu ?? "zv_…"}"`;
  const aktiv = (liste ?? []).filter((s) => !s.widerrufenAm);
  const alt = (liste ?? []).filter((s) => s.widerrufenAm);

  return (
    <Dialog open onOpenChange={(o) => !o && onSchliessen()}>
      <DialogContent showCloseButton={false} className="max-h-[calc(100dvh-2rem)] gap-0 overflow-hidden p-0 sm:max-w-2xl">
        <div className="flex max-h-[calc(100dvh-2rem)] min-h-0 flex-col">
          <DialogHeader className="border-b px-5 pb-3 pt-5 pr-12">
            <DialogTitle className="text-base font-semibold">Mit Claude verbinden</DialogTitle>
            <DialogDescription>
              Als Connector liest und füllt Claude die Creative-Matrix aller Brands der Agentur direkt im Chat, über dein Claude-Abo. Ein Anthropic-Schlüssel in Zovany ist dafür nicht nötig.
            </DialogDescription>
          </DialogHeader>
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
            {neu && (
              <div role="status" className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3">
                <p className="text-sm font-medium text-emerald-900">Neuer Schlüssel. Er wird nur jetzt angezeigt, kopiere ihn an einen sicheren Ort.</p>
                <KopierFeld wert={neu} label="API-Schlüssel" />
              </div>
            )}

            <section aria-labelledby="connector-titel" className="space-y-2.5">
              <h3 id="connector-titel" className="text-sm font-semibold text-slate-900">
                Als Connector in Claude
              </h3>
              <KopierFeld wert={`${origin}/api/mcp`} label="Connector-Adresse" />
              <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-700">
                <li>In Claude: Einstellungen, Connectors, „Eigenen Connector hinzufügen“.</li>
                <li>Name „Zovany“, als Adresse die Zeile oben einfügen, hinzufügen.</li>
                <li>„Verbinden“ klicken, bei Zovany anmelden und „Erlauben“ wählen.</li>
                <li>Im Chat zum Beispiel: „Fülle die Creative-Matrix von {`<Brand>`} in Zovany aus.“</li>
              </ol>
              <p className="text-xs text-muted-foreground">Die Verbindung erscheint unten als „Claude-Connector“ und lässt sich dort jederzeit trennen.</p>
            </section>

            <details className="group rounded-lg border border-slate-200 bg-white px-3 py-2">
              <summary className="cursor-pointer text-sm font-medium text-slate-700 marker:text-slate-400">Für Skripte: API-Schlüssel</summary>
              <div className="mt-3 space-y-1.5">
                <p className="text-xs font-medium text-slate-600">Beispiel für diese Brand</p>
                <KopierFeld wert={beispiel} label="Beispielaufruf" mehrzeilig />
                <p className="text-xs text-muted-foreground">
                  Alle Endpunkte liefert <code className="font-mono">GET /api/creative-matrix</code>. Werte lassen sich per Spalten- und Optionsname setzen, z. B.{" "}
                  <code className="font-mono">{`{"werte":{"Performance":"Winner"}}`}</code>.
                </p>
              </div>
            </details>

            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-600">Aktive Verbindungen und Schlüssel</p>
              {liste === null && !fehler && (
                <p className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" aria-hidden /> Lade …
                </p>
              )}
              {liste !== null && aktiv.length === 0 && <p className="text-sm text-muted-foreground">Noch keine Verbindung.</p>}
              {aktiv.length > 0 && (
                <ul className="divide-y rounded-lg border bg-white">
                  {aktiv.map((s) => (
                    <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm">
                      <span className="font-medium text-slate-900">{s.name}</span>
                      <code className="font-mono text-xs text-slate-500">{s.praefix}…</code>
                      <span className="min-w-0 flex-1 text-xs text-muted-foreground">
                        angelegt {zeitpunkt(s.createdAt)}
                        {s.erstelltVon ? ` von ${s.erstelltVon}` : ""}, {s.zuletztGenutzt ? `zuletzt genutzt ${zeitpunkt(s.zuletztGenutzt)}` : "noch nie genutzt"}
                      </span>
                      {darf && <LoeschenKnopf was={`Schlüssel ${s.name}`} frage="Widerrufen?" onLoeschen={() => void widerrufen(s.id)} />}
                    </li>
                  ))}
                </ul>
              )}
              {alt.length > 0 && <p className="text-xs text-muted-foreground">{alt.length} widerrufen.</p>}
            </div>

            {darf ? (
              <form onSubmit={anlegen} noValidate className="flex flex-wrap items-end gap-2">
                <div className="min-w-[220px] flex-1 space-y-1">
                  <label htmlFor={nameId} className="block text-xs font-medium text-slate-600">
                    Neuer API-Schlüssel für Skripte (für Claude nicht nötig)
                  </label>
                  <Input id={nameId} value={name} onChange={(e) => setName(e.target.value)} placeholder="z. B. Claude Max" className="h-10 bg-white" maxLength={80} />
                </div>
                <Button type="submit" disabled={laeuft} className="h-10">
                  {laeuft && <Loader2 className="animate-spin" />} Schlüssel anlegen
                </Button>
              </form>
            ) : (
              liste !== null && <p className="text-sm text-muted-foreground">Schlüssel anlegen und widerrufen kann nur der Inhaber der Agentur.</p>
            )}
            {fehler && (
              <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
                {fehler}
              </p>
            )}
          </div>
        </div>
        <Button type="button" variant="ghost" size="icon-sm" aria-label="Schließen" title="Schließen" onClick={onSchliessen} className="absolute right-2 top-2 z-10 size-11 sm:size-8">
          <X />
        </Button>
      </DialogContent>
    </Dialog>
  );
}

function KopierFeld({ wert, label, mehrzeilig = false }: { wert: string; label: string; mehrzeilig?: boolean }) {
  const [kopiert, setKopiert] = useState(false);
  async function kopieren() {
    try {
      await navigator.clipboard.writeText(wert);
      setKopiert(true);
      setTimeout(() => setKopiert(false), 1800);
    } catch {
      toast.error("Kopieren nicht möglich, bitte markieren und kopieren");
    }
  }
  return (
    <div className="flex items-start gap-2">
      <pre
        aria-label={label}
        className={`min-w-0 flex-1 overflow-x-auto rounded-md border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-800 ${mehrzeilig ? "whitespace-pre" : "whitespace-nowrap"}`}
      >
        {wert}
      </pre>
      <Button type="button" variant="outline" size="sm" onClick={kopieren} className="h-9 shrink-0" aria-label={`${label} kopieren`}>
        {kopiert ? <Check /> : <Copy />} {kopiert ? "Kopiert" : "Kopieren"}
      </Button>
    </div>
  );
}
