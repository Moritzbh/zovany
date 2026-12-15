"use client";

/**
 * KAMPAGNEN-BOARD · Struktur: Funnel in groß. Jede Seite vom Einstieg bis zum Checkout als Handy-Screenshot (aus dem
 * automatischen Durchlauf, täglich per Cron oder über „Neu durchlaufen“), danach Schritte nach dem Kauf aus dem Plan
 * (eigenes Bild), darunter die Anzeigen, die dorthin führen.
 */

import { useState } from "react";
import { ArrowRight, ExternalLink, Loader2, Pencil, RefreshCw, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import type { FunnelAnsicht } from "@/types/kampagnen-board";
import { zeitpunkt } from "../format";
import { FunnelSchritteDialog, ScreenshotKnopf, SeitenBild } from "../funnel";
import { funnelZaehler, kurzUrl } from "../whiteboard/eintraege";
import { useBoard } from "../kontext";
import { NACH_DEM_KAUF, vorZeit, zielArt } from "./auswahl";
import { StatusPunkt } from "./teile";

export function FunnelDetail({ f, onSchliessen, onAnzeige }: { f: FunnelAnsicht | null; onSchliessen: () => void; onAnzeige: (key: string) => void }) {
  const [bearbeiten, setBearbeiten] = useState(false);
  const { board, clientId } = useBoard();
  const [laeuft, setLaeuft] = useState(false);
  const [zuletzt, setZuletzt] = useState<FunnelAnsicht | null>(null);
  if (f && f !== zuletzt) setZuletzt(f);
  const zeigen = f ?? zuletzt;
  const stufen = zeigen ? [{ id: "ziel", label: (zeigen.durchlauf?.ziel ?? zielArt(zeigen.url)), url: zeigen.url as string | null, bildUrl: zeigen.screenshotUrl, notiz: null as string | null }, ...zeigen.schritte] : [];
  const upsellFehlt = !!zeigen?.durchlauf && !zeigen.durchlauf.abbruch && !zeigen.schritte.some((x) => NACH_DEM_KAUF.test(x.label));

  async function durchlaufen(url: string) {
    setLaeuft(true);
    try {
      const res = await fetch(`/api/clients/${clientId}/kampagnen-board/funnel/durchlauf`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url }) });
      const d = (await res.json().catch(() => ({}))) as { error?: string; schritte?: number; abbruch?: string | null };
      if (!res.ok) toast.error(d.error ?? `Durchlauf fehlgeschlagen (${res.status}).`);
      else if (d.abbruch) toast.warning(`Funnel durchlaufen, ${d.schritte} Seiten. ${d.abbruch}`);
      else toast.success(`Funnel durchlaufen bis in den Checkout, ${d.schritte} Seiten`);
      await board.laden({ still: true });
    } catch {
      toast.error("Keine Verbindung. Der Funnel wurde nicht durchlaufen.");
    } finally {
      setLaeuft(false);
    }
  }
  const zaehler = zeigen ? funnelZaehler(zeigen.anzeigen) : null;
  // Dasselbe Creative in mehreren Ad Sets (ABO) nur einmal zeigen
  const creatives = zeigen ? [...new Map(zeigen.anzeigen.map((a) => [a.creativeKey ?? a.key, a])).values()] : [];

  return (
    <>
      <Sheet open={!!f && !bearbeiten} onOpenChange={(o) => !o && onSchliessen()}>
        <SheetContent side="right" showCloseButton={false} className="gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-2xl data-[side=right]:lg:max-w-4xl">
          {zeigen && (
            <>
              <header className="flex min-w-0 items-center gap-2 border-b px-4 py-2.5 sm:px-6">
                <div className="min-w-0 flex-1">
                  <SheetTitle className="truncate text-base font-semibold text-slate-900">Funnel {zeigen.label}</SheetTitle>
                  <SheetDescription className="truncate text-xs">{kurzUrl(zeigen.url)}</SheetDescription>
                </div>
                <Button type="button" size="sm" className="h-9" disabled={laeuft} aria-busy={laeuft || undefined} onClick={() => void durchlaufen(zeigen.url)}>
                  {laeuft ? <Loader2 className="animate-spin" /> : <RefreshCw />} {laeuft ? "Läuft, bis zu 3 Min." : "Neu durchlaufen"}
                </Button>
                <Button type="button" variant="outline" size="sm" className="h-9" onClick={() => setBearbeiten(true)}>
                  <Pencil /> Schritte
                </Button>
                <Button type="button" variant="ghost" size="icon-sm" aria-label="Schließen" onClick={onSchliessen} className="size-11 text-slate-600 sm:size-9">
                  <X />
                </Button>
              </header>
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-6 sm:px-6">
                <p className="mb-4 max-w-[75ch] text-xs text-slate-600">
                  {zeigen.durchlauf
                    ? `Durchlaufen ${vorZeit(zeigen.durchlauf.stand)} (${zeitpunkt(zeigen.durchlauf.stand)}): Seite für Seite wie ein Besucher bis in den Checkout, täglich neu. Bestellt wird nie, Pixel laden dabei nicht.`
                    : "Noch nicht durchlaufen. „Neu durchlaufen“ klickt sich wie ein Besucher bis in den Checkout und nimmt jede Seite auf."}
                  {zeigen.durchlauf?.abbruch && <span className="mt-1 block text-amber-800">Endet vor dem Checkout: {zeigen.durchlauf.abbruch}</span>}
                </p>
                <ol aria-label="Schritte bis zum Kauf" className="flex items-start gap-3 overflow-x-auto pb-2">
                  {stufen.map((s, i) => (
                    <li key={s.id} className="flex shrink-0 items-start gap-3">
                      {i > 0 && <ArrowRight className="mt-56 size-4 shrink-0 text-slate-400" aria-hidden />}
                      <figure className="w-60">
                        <GanzeSeite url={s.bildUrl} alt={`${s.label}, ganze Seite`} />
                        <figcaption className="mt-2 space-y-1">
                          <span className="block truncate text-sm font-medium text-slate-900">{s.label}</span>
                          {s.url && (
                            <a href={s.url} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-full items-center gap-1 truncate text-xs text-slate-600 underline-offset-2 hover:underline">
                              <span className="truncate">{kurzUrl(s.url)}</span> <ExternalLink className="size-3 shrink-0" aria-hidden />
                            </a>
                          )}
                          {s.notiz && <span className="block text-xs text-slate-600">{s.notiz}</span>}
                          {i === 0 && zeigen.screenshotStand && <span className="block text-[11px] text-slate-500">Screenshot {zeitpunkt(zeigen.screenshotStand)}</span>}
                        </figcaption>
                                {i === 0 && !zeigen.durchlauf && <ScreenshotKnopf url={zeigen.url} vorhanden={!!zeigen.screenshotUrl} className="mt-2 w-full" />}
                      </figure>
                    </li>
                  ))}
                  {upsellFehlt && (
                    <li className="flex shrink-0 items-start gap-3">
                      <ArrowRight className="mt-56 size-4 shrink-0 text-slate-300" aria-hidden />
                      <button type="button" onClick={() => setBearbeiten(true)} className="flex h-[34rem] w-60 items-center justify-center rounded-lg border border-dashed border-slate-300 px-6 text-center text-sm text-slate-600 hover:border-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500">
                        Nach dem Kauf (Post-Purchase-Upsell, Danke-Seite) kommt der Durchlauf nicht hin. Hier als Schritt mit Bild hinzufügen.
                      </button>
                    </li>
                  )}
                </ol>
                {!zeigen.schritte.length && !zeigen.durchlauf && <p className="mt-2 text-sm text-slate-600">Nach der Zielseite sind noch keine Schritte bekannt. „Neu durchlaufen“ nimmt sie auf.</p>}

                {zeigen.anzeigen.length > 0 && zaehler && (
                  <section aria-label="Anzeigen zu diesem Funnel" className="mt-8 border-t border-slate-200 pt-5">
                    <h3 className="text-sm font-medium text-slate-900">
                      {zaehler.zahl} {zaehler.text} führen hierher
                    </h3>
                    <ul className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-2">
                      {creatives.map((a) => (
                        <li key={a.key}>
                          <button type="button" onClick={() => onAnzeige(a.key)} className="flex w-full items-center gap-2 rounded-md p-1 text-left hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500">
                            <SeitenBild url={a.bildUrl} alt="" className="h-12 w-10 shrink-0 rounded" />
                            <span className="min-w-0">
                              <span className="block truncate text-xs text-slate-800">{a.name}</span>
                              <StatusPunkt status={a.status} mitText />
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
      {bearbeiten && zeigen && <FunnelSchritteDialog f={zeigen} onSchliessen={() => setBearbeiten(false)} />}
    </>
  );
}

/** Ganze Seite in einem Handy-Rahmen, in sich scrollbar (die Seite ist oft zehn Bildschirme lang) */
function GanzeSeite({ url, alt }: { url: string | null; alt: string }) {
  if (!url) return <SeitenBild url={null} alt={alt} className="h-[34rem] w-60 rounded-lg border" />;
  return (
    <div tabIndex={0} aria-label={`${alt}, scrollbar`} className="h-[34rem] w-60 overflow-y-auto overscroll-contain rounded-lg border border-slate-200 bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt={alt} loading="lazy" className="block h-auto w-full" />
    </div>
  );
}
