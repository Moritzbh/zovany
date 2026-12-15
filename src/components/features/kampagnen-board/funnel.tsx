"use client";

/**
 * KAMPAGNEN-BOARD · Funnel je Zielseite: Screenshot der Seite, Folgeschritte aus dem Plan (`plan.funnels`) und die
 * Anzeigen, die dorthin führen. Hier liegen die Teile, die Board und Liste teilen: Screenshot-Knopf, Dialog für die
 * Folgeschritte, der kompakte Abschnitt im Reiter Liste und der kleine Funnel in der Detailansicht.
 */

import { useState } from "react";
import { ArrowRight, Camera, ExternalLink, ImageOff, Loader2, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { FunnelAnsicht, FunnelPlan, FunnelSchritt } from "@/types/kampagnen-board";
import { Abschnitt, BildFeld, Feld, LoeschenKnopf, ReihenfolgeKnoepfe } from "./bausteine";
import { DialogRahmen } from "./dialog-rahmen";
import { zeitpunkt } from "./format";
import { useBoard } from "./kontext";
import { bildUrlMerken, neueId, verschieben } from "./plan-ansicht";
import { funnelZaehler, kurzUrl, seitenSchluessel, type AnzeigeEintrag } from "./whiteboard/eintraege";

/** Funnel, zu dem eine Anzeige (oder Sammelkarte) führt: erst über die Anzeigen des Funnels, sonst über die Zielseite */
export function funnelFuer(funnels: FunnelAnsicht[] | undefined, keys: string[], url: string | null | undefined): FunnelAnsicht | null {
  const liste = funnels ?? [];
  const k = new Set(keys);
  const treffer = liste.find((f) => f.anzeigen.some((a) => k.has(a.key)));
  if (treffer) return treffer;
  const s = seitenSchluessel(url);
  return s ? liste.find((f) => seitenSchluessel(f.url) === s) ?? null : null;
}

export function eintragKeys(e: AnzeigeEintrag): string[] {
  return e.abo ? e.abo.mitglieder.map((m) => m.a.key) : [e.a.key];
}

// ─────────────── Screenshot ───────────────

/** Warenkorb und Checkout nimmt der Server nicht auf (der Aufruf legt einen Warenkorb an), dort braucht es ein eigenes Bild */
function istWarenkorb(url: string): boolean {
  try {
    const u = new URL(url);
    return /^\/cart(\/|$)/i.test(u.pathname) || /\/checkouts?(\/|$)/i.test(u.pathname) || /^checkout\./i.test(u.hostname);
  } catch {
    return false;
  }
}

/** Knopf „Screenshot aufnehmen“ bzw. „aktualisieren“; läuft bis zu einer Minute, der Zustand hängt an der URL */
export function ScreenshotKnopf({ url, vorhanden, className, board: brett = false }: { url: string; vorhanden: boolean; className?: string; board?: boolean }) {
  const { board } = useBoard();
  const laeuft = !!board.screenshotLaeuft[url];
  if (istWarenkorb(url)) return null;

  async function aufnehmen() {
    const r = await board.screenshotAufnehmen(url);
    if (r.ok) toast.success("Screenshot aufgenommen");
    else toast.error(r.meldung ?? "Screenshot fehlgeschlagen.");
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={laeuft}
      aria-busy={laeuft || undefined}
      onClick={() => void aufnehmen()}
      className={cn(brett && "nodrag nopan h-9 rounded-none border-(--wb-rand) bg-(--wb-karte)", className)}
    >
      {laeuft ? <Loader2 className="animate-spin" /> : <Camera />}
      {laeuft ? "Nimmt auf, bis zu 1 Minute" : vorhanden ? "Screenshot aktualisieren" : "Screenshot aufnehmen"}
    </Button>
  );
}

// ─────────────── Folgeschritte bearbeiten ───────────────

function planFunnel(funnels: FunnelPlan[] | undefined, f: FunnelAnsicht): FunnelPlan | null {
  return (funnels ?? []).find((p) => (f.planId && p.id === f.planId) || p.schluessel === f.schluessel) ?? null;
}

/**
 * Folgeschritte eines Funnels (nach der Zielseite, z. B. Produktseite, Checkout): hinzufügen, umbenennen, URL,
 * Reihenfolge, löschen, eigenes Bild. Speichert das ganze Plan-Dokument wie jede andere Plan-Änderung.
 */
export function FunnelSchritteDialog({ f, onSchliessen }: { f: FunnelAnsicht; onSchliessen: () => void }) {
  const { doc, aendernDialog, board } = useBoard();
  const vorhanden = planFunnel(doc.funnels, f);
  const [name, setName] = useState(vorhanden?.name ?? "");
  const [schritte, setSchritte] = useState<FunnelSchritt[]>(() => structuredClone(vorhanden?.schritte ?? []));
  const [bilder, setBilder] = useState<Record<string, string | null>>(() => Object.fromEntries(f.schritte.map((s) => [s.id, s.bildUrl])));
  const [neu, setNeu] = useState<string | null>(null);

  const aendernSchritt = (id: string, patch: Partial<FunnelSchritt>) => setSchritte((l) => l.map((s) => (s.id === id ? { ...s, ...patch } : s)));

  function hinzufuegen() {
    const id = neueId();
    setSchritte((l) => [...l, { id, label: "", url: null, bildId: null }]);
    setNeu(id);
  }

  return (
    <DialogRahmen
      offen
      onSchliessen={onSchliessen}
      titel="Funnel bearbeiten"
      beschreibung={
        <>
          Nach der Zielseite <span className="font-medium text-slate-700">{f.label}</span>. Ohne eigenes Bild zeigt das Board den Screenshot der Seite.
        </>
      }
      onSpeichern={() => {
        const fertig: FunnelSchritt[] = [];
        for (const [i, s] of schritte.entries()) {
          const label = s.label.trim();
          const url = (s.url ?? "").trim();
          if (!label) return `Schritt ${i + 1}: bitte einen Namen eintragen, z. B. Produktseite.`;
          if (url && !/^https?:\/\//i.test(url)) return `Schritt ${i + 1}: der Link muss mit https:// beginnen.`;
          fertig.push({ id: s.id, label, url: url || null, bildId: s.bildId || null, ...(s.notiz?.trim() ? { notiz: s.notiz.trim() } : {}) });
        }
        const plan: FunnelPlan = { id: vorhanden?.id ?? neueId(), schluessel: f.schluessel, ...(name.trim() ? { name: name.trim() } : {}), schritte: fertig };
        return aendernDialog(`Funnel ${plan.name || f.label} geändert`, (d) => {
          const liste = d.funnels ?? (d.funnels = []);
          const i = liste.findIndex((x) => x.id === plan.id || x.schluessel === plan.schluessel);
          if (i >= 0) liste[i] = plan;
          else liste.push(plan);
        });
      }}
    >
      <Feld label="Name des Funnels" hinweis="Leer lassen: der Name der Zielseite gilt.">
        {(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} placeholder={f.label} />}
      </Feld>

      <div className="space-y-2">
        <h3 className="text-sm font-semibold text-slate-900">Folgeschritte</h3>
        {schritte.length === 0 && <p className="rounded-lg border border-dashed px-3 py-3 text-sm text-muted-foreground">Noch kein Schritt nach der Zielseite.</p>}
        <ol className="space-y-3">
          {schritte.map((s, i) => (
            <li key={s.id} className="space-y-3 rounded-lg border bg-(--wb-karte) p-3">
              <div className="flex flex-wrap items-center gap-1">
                <span className="mr-auto text-sm font-semibold tabular-nums text-slate-900">Schritt {i + 1}</span>
                <ReihenfolgeKnoepfe
                  was={`Schritt ${i + 1}`}
                  erstes={i === 0}
                  letztes={i === schritte.length - 1}
                  onHoch={() => setSchritte((l) => { const n = [...l]; verschieben(n, s.id, -1); return n; })}
                  onRunter={() => setSchritte((l) => { const n = [...l]; verschieben(n, s.id, 1); return n; })}
                />
                <LoeschenKnopf was={`Schritt ${i + 1}`} onLoeschen={() => setSchritte((l) => l.filter((x) => x.id !== s.id))} />
              </div>
              <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
                <Feld label="Name">{(id) => <Input id={id} value={s.label} autoFocus={neu === s.id} onChange={(e) => aendernSchritt(s.id, { label: e.target.value })} placeholder="Produktseite" />}</Feld>
                <Feld label="Link">{(id) => <Input id={id} type="url" inputMode="url" value={s.url ?? ""} onChange={(e) => aendernSchritt(s.id, { url: e.target.value })} placeholder="https://" />}</Feld>
              </div>
              <BildFeld
                label="Eigenes Bild"
                url={s.bildId ? bilder[s.id] ?? null : null}
                hochladen={board.bildHochladen}
                onHochgeladen={({ bildId, url }) => {
                  bildUrlMerken(bildId, url);
                  setBilder((b) => ({ ...b, [s.id]: url }));
                  aendernSchritt(s.id, { bildId });
                }}
                onEntfernen={() => aendernSchritt(s.id, { bildId: null })}
              />
            </li>
          ))}
        </ol>
        <Button type="button" variant="outline" size="sm" onClick={hinzufuegen}>
          <Plus /> Schritt
        </Button>
      </div>
    </DialogRahmen>
  );
}

// ─────────────── Kleine Bilder ───────────────

/** Vorschau im Handy-Format, oben ausgerichtet (Screenshots sind oft länger als der Rahmen) */
export function SeitenBild({ url, alt, className, platzhalter, hoehe }: { url: string | null; alt: string; className?: string; platzhalter?: React.ReactNode; hoehe?: number }) {
  const [kaputt, setKaputt] = useState(false);
  if (!url || kaputt)
    return (
      <div className={cn("flex flex-col items-center justify-center gap-1 bg-slate-100 p-2 text-center text-xs text-slate-500", className)} style={hoehe ? { height: hoehe } : undefined}>
        {platzhalter ?? (
          <>
            <ImageOff className="size-4" aria-hidden />
            {url ? "Bild nicht erreichbar" : "kein Bild"}
          </>
        )}
      </div>
    );
  return (
    <div className={cn("overflow-hidden bg-slate-100", className)} style={hoehe ? { height: hoehe } : undefined}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt={alt} loading="lazy" draggable={false} onError={() => setKaputt(true)} className="block size-full object-cover object-top" />
    </div>
  );
}

/** Kleiner Funnel für die Detailansicht: Zielseite und Folgeschritte nebeneinander, scrollt in sich, nie die Seite */
export function FunnelMini({ f }: { f: FunnelAnsicht }) {
  const stufen = [{ id: "ziel", label: f.label, url: f.url, bildUrl: f.screenshotUrl }, ...f.schritte];
  return (
    <ol aria-label={`Funnel ${f.label}`} className="flex items-start gap-2 overflow-x-auto pb-1">
      {stufen.map((s, i) => (
        <li key={s.id} className="flex shrink-0 items-start gap-2">
          {i > 0 && <ArrowRight className="mt-14 size-4 shrink-0 text-slate-400" aria-hidden />}
          <figure className="w-20">
            <SeitenBild url={s.bildUrl} alt={`${s.label}, Screenshot`} className="h-36 w-20 rounded-md border" platzhalter={<ImageOff className="size-4" aria-label="kein Bild" />} />
            <figcaption className="mt-1 truncate text-xs text-slate-700" title={s.label}>
              {s.url ? (
                <a href={s.url} target="_blank" rel="noopener noreferrer" className="underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400">
                  {s.label}
                </a>
              ) : (
                s.label
              )}
            </figcaption>
          </figure>
        </li>
      ))}
    </ol>
  );
}

// ─────────────── Abschnitt im Reiter Liste ───────────────


/**
 * Reiter Liste: je Zielseite eine Zeile mit Screenshot, Link, Anzahl der Anzeigen und dem Weg bis zum Kauf.
 * Schritte bearbeiten nur im Modus „Plan bearbeiten“, Screenshots immer.
 */
export function FunnelAbschnitt({ onAnzeigen }: { onAnzeigen: (keys: string[]) => void }) {
  const { ansicht, planen } = useBoard();
  const [bearbeiten, setBearbeiten] = useState<FunnelAnsicht | null>(null);
  const funnels = ansicht.funnels ?? [];

  return (
    <Abschnitt
      id="funnel"
      titel="Funnel"
      aufklappbar
      oeffnen={planen}
      kurz={funnels.length ? `${funnels.length} ${funnels.length === 1 ? "Zielseite" : "Zielseiten"}` : "noch keine Zielseite"}
      beschreibung="Zielseiten der Anzeigen und der Weg danach bis zum Kauf."
    >
      {funnels.length === 0 ? (
        <p className="rounded-xl border border-dashed px-4 py-6 text-sm text-muted-foreground">Noch keine Zielseite. Sobald Anzeigen eine Zielseite haben, steht hier ihr Funnel.</p>
      ) : (
        <ul className="divide-y rounded-xl border bg-(--wb-karte)">
          {funnels.map((f) => {
            const live = f.anzeigen.filter((a) => a.status === "live").length;
            const zaehler = funnelZaehler(f.anzeigen);
            return (
              <li key={f.schluessel} className="flex flex-wrap items-start gap-x-4 gap-y-3 p-3 sm:flex-nowrap">
                <SeitenBild url={f.screenshotUrl} alt={`Zielseite ${f.label}, Screenshot`} className="h-32 w-16 shrink-0 rounded-md border" platzhalter={<Camera className="size-4" aria-hidden />} />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5">
                    <h3 className="min-w-0 font-semibold text-slate-900 [overflow-wrap:anywhere]">{f.label}</h3>
                    <a href={f.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-w-0 max-w-full items-center gap-1 text-sm font-medium text-indigo-700 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300">
                      <span className="truncate">{kurzUrl(f.url)}</span>
                      <ExternalLink className="size-3 shrink-0" aria-hidden />
                    </a>
                  </div>
                  <ol aria-label="Weg bis zum Kauf" className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-slate-700">
                    <li>Zielseite</li>
                    {f.schritte.map((s) => (
                      <li key={s.id} className="inline-flex items-center gap-1.5">
                        <ArrowRight className="size-3.5 text-slate-400" aria-hidden />
                        {s.url ? (
                          <a href={s.url} target="_blank" rel="noopener noreferrer" className="underline-offset-2 hover:underline">
                            {s.label}
                          </a>
                        ) : (
                          s.label
                        )}
                      </li>
                    ))}
                    {f.schritte.length === 0 && (
                      <li className="inline-flex items-center gap-1.5 text-muted-foreground">
                        <ArrowRight className="size-3.5 text-slate-400" aria-hidden />
                        noch kein Folgeschritt
                      </li>
                    )}
                  </ol>
                  <p className="text-xs text-muted-foreground">
                    {f.anzeigen.length > 0 ? (
                      <button type="button" onClick={() => onAnzeigen(f.anzeigen.map((a) => a.key))} className="font-medium text-slate-700 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400">
                        {`${zaehler.zahl} ${zaehler.text}`}
                        {live ? `, ${live} live` : ""}
                      </button>
                    ) : (
                      "keine Anzeige"
                    )}
                    {f.screenshotStand ? `. Screenshot vom ${zeitpunkt(f.screenshotStand)}` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 sm:flex-col sm:items-stretch">
                  <ScreenshotKnopf url={f.url} vorhanden={!!f.screenshotUrl} />
                  {planen && (
                    <Button type="button" variant="ghost" size="sm" onClick={() => setBearbeiten(f)}>
                      <Pencil /> Schritte bearbeiten
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {bearbeiten && <FunnelSchritteDialog f={bearbeiten} onSchliessen={() => setBearbeiten(null)} />}
    </Abschnitt>
  );
}
